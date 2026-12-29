"""
Scale-to-zero Modal.com wrapper for NarrateCue's isolated Python scene & object vision worker.

Design invariants (Sprint 13 anti-hallucination & privacy contract):
- Scales to 0 containers when idle (`min_containers=0`, `scaledown_window=60`) so idle GPU/CPU cost is $0.
- The Node.js API keeps `WORKER_ENABLED=false` by default; scene timing & editor remain 100% usable offline.
- Accepts ONLY frame dimensions, integer millisecond sample timestamps, cut booleans, and raw RGB24 bytes.
- Never receives script text, customer PII, storage credentials, or permanent media URLs.
- Returns strictly bounded movement & object hints (`reviewRequired: true` enforced by caller).

Deploy (when authorized):
  modal secret create narratecue-vision-auth WORKER_AUTH_TOKEN=<strong-random-token>
  modal deploy worker/modal_app.py
"""
from __future__ import annotations

import base64
import hmac
import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any

import modal

REPO_ROOT = Path(__file__).resolve().parents[1]
VISION_DIR = REPO_ROOT / "server" / "vision"
REQUIREMENTS_PATH = VISION_DIR / "requirements.txt"

MAX_FRAMES = 48
MAX_DIMENSION = 960
MAX_RAW_BYTES = MAX_FRAMES * 960 * 720 * 3

app = modal.App("narratecue-vision-worker")

vision_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("libgl1", "libglib2.0-0")
    .pip_install("fastapi[standard]>=0.115.0")
    .pip_install_from_requirements(str(REQUIREMENTS_PATH))
    .add_local_dir(str(VISION_DIR), remote_path="/root/vision")
)


def _verify_bearer_token(auth_header: str | None) -> bool:
    expected = os.environ.get("WORKER_AUTH_TOKEN", "").strip()
    if not expected or not auth_header or not auth_header.startswith("Bearer "):
        return False
    supplied = auth_header[len("Bearer ") :].strip()
    return bool(supplied) and hmac.compare_digest(supplied, expected)


def _validate_header(header: dict[str, Any], raw_len: int) -> dict[str, Any]:
    width = int(header.get("width", 0))
    height = int(header.get("height", 0))
    times = header.get("times")
    cuts = header.get("cuts")
    if (
        width <= 0
        or height <= 0
        or width > MAX_DIMENSION
        or height > MAX_DIMENSION
        or not isinstance(times, list)
        or not isinstance(cuts, list)
        or len(times) == 0
        or len(times) > MAX_FRAMES
        or len(times) != len(cuts)
    ):
        raise ValueError("Invalid frame header bounds")

    expected_bytes = width * height * 3 * len(times)
    if raw_len != expected_bytes or raw_len > MAX_RAW_BYTES:
        raise ValueError("Raw RGB24 payload byte count mismatch")

    return {
        "width": width,
        "height": height,
        "times": [int(t) for t in times],
        "cuts": [bool(c) for c in cuts],
        "detector": bool(header.get("detector", False)),
        "objects": bool(header.get("objects", False)),
        "profile": bool(header.get("profile", False)),
        "turnsOnly": bool(header.get("turnsOnly", False)),
        "selective": bool(header.get("selective", True)),
        "temporal": False,
    }


def _run_observe_subprocess(clean_header: dict[str, Any], raw_rgb: bytes) -> dict[str, Any]:
    observe_script = "/root/vision/observe.py"
    stdin_payload = (json.dumps(clean_header) + "\n").encode("utf-8") + raw_rgb
    proc = subprocess.run(
        ["python3", "-I", "-B", observe_script],
        input=stdin_payload,
        capture_output=True,
        timeout=28,
        check=False,
        env={
            "PATH": "/usr/local/bin:/usr/bin:/bin",
            "OPENBLAS_NUM_THREADS": "1",
            "OMP_NUM_THREADS": "1",
            "MPLBACKEND": "Agg",
            "MPLCONFIGDIR": "/tmp/mpl-cache",
        },
    )
    if proc.returncode != 0:
        raise RuntimeError("Isolated observe.py worker exited non-zero")

    parsed = json.loads(proc.stdout.decode("utf-8"))
    stderr_text = proc.stderr.decode("utf-8", errors="replace")
    peak_match = re.search(r"^worker-peak-kib=(\d+)$", stderr_text, flags=re.MULTILINE)
    if peak_match:
        parsed["peakKiB"] = int(peak_match.group(1))
    return parsed


@app.function(
    image=vision_image,
    cpu=2.0,
    memory=2048,
    timeout=45,
    min_containers=0,
    scaledown_window=60,
    max_containers=4,
    secrets=[modal.Secret.from_name("narratecue-vision-auth", required_keys=["WORKER_AUTH_TOKEN"])],
)
@modal.fastapi_endpoint(method="POST")
def infer_frames(payload: dict[str, Any], request: Any) -> Any:
    from fastapi import HTTPException

    auth_header = request.headers.get("authorization") if hasattr(request, "headers") else None
    if not _verify_bearer_token(auth_header):
        raise HTTPException(status_code=401, detail="Unauthorized vision worker request")

    header = payload.get("header")
    raw_b64 = payload.get("rawBase64")
    if not isinstance(header, dict) or not isinstance(raw_b64, str):
        raise HTTPException(status_code=400, detail="Expected { header, rawBase64 }")

    try:
        raw_rgb = base64.b64decode(raw_b64, validate=True)
        clean_header = _validate_header(header, len(raw_rgb))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        return _run_observe_subprocess(clean_header, raw_rgb)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Visual analysis unavailable") from exc
