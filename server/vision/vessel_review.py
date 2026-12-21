"""Optional YOLOX-Tiny support for object review. No object names leave this worker."""
from dataclasses import dataclass
from hashlib import sha256
from math import dist, hypot
from pathlib import Path
import sys
import time

import cv2
import numpy as np

from object_motion import tracks


MODEL = Path(sys.prefix) / "yolox_tiny.onnx"
DIGEST = "427cc366d34e27ff7a03e2899b5e3671425c262ea2291f88bb942bc1cc70b0f7"
SIZE = 416
# COCO class indices. A phone can disqualify an ambiguous association.
BOTTLE, GLASS, CUP, PHONE = 39, 40, 41, 67


@dataclass(frozen=True)
class Detection:
    category: int
    score: float
    box: tuple

    def distance(self, point):
        x, y, w, h = self.box
        u, v = point
        return hypot(max(x-u, u-x-w, 0), max(y-v, v-y-h, 0))


def load_model():
    if MODEL.stat().st_size != 20219662:
        raise ValueError("Unexpected local detector size")
    data = MODEL.read_bytes()
    if sha256(data).hexdigest() != DIGEST:
        raise ValueError("Unexpected local detector digest")
    return cv2.dnn.readNetFromONNX(np.frombuffer(data, dtype=np.uint8))


def decode(raw, left, top):
    # Official YOLOX ONNX export uses three feature strides and raw box offsets.
    if raw.shape != (3549, 85) or not np.isfinite(raw).all():
        raise ValueError("Invalid detector output")
    labels = raw[:, 5:].argmax(axis=1)
    scores = raw[:, 4] * raw[:, 5:].max(axis=1)
    ids = np.flatnonzero((scores >= .13) & np.isin(labels, [BOTTLE, GLASS, CUP, PHONE]))
    if not len(ids) or len(ids) > 256:
        return []
    stride = np.where(ids < 52**2, 8, np.where(ids < 52**2 + 26**2, 16, 32))
    index = ids - np.where(stride == 8, 0, np.where(stride == 16, 52**2, 52**2 + 26**2))
    row, col = np.divmod(index, SIZE // stride)
    scale = stride[:, None] / SIZE
    centers = (raw[ids, :2] + np.column_stack((col, row))) * scale
    sizes = np.exp(raw[ids, 2:4].clip(-10, 10)) * scale
    boxes = np.hstack((centers - sizes / 2, sizes))
    detections = []
    for i in cv2.dnn.NMSBoxes(boxes.tolist(), scores[ids].tolist(), .13, .45):
        x, y, w, h = boxes[i]
        if min(x, y) <= 0 or x+w >= 1 or y+h >= 1 or not .06 <= h <= .65:
            continue
        detections.append(Detection(int(labels[ids[i]]), float(scores[ids[i]]),
                                    (x+left, y+top, w, h)))
    return detections


def detect(net, image, mouth):
    h, w = image.shape[:2]
    side = min(h, w)
    # Keep the center crop stable until the mouth approaches an outer edge.
    left, top = (w-side)//2, (h-side)//2
    if mouth:
        for axis, offset in enumerate((left, top)):
            if not .15 < mouth[axis] - offset/side < .85:
                offset = round((mouth[axis]-.5)*side)
                if axis == 0:
                    left = max(0, min(w-side, offset))
                else:
                    top = max(0, min(h-side, offset))
    crop = image[top:top+side, left:left+side]
    net.setInput(cv2.dnn.blobFromImage(crop, size=(SIZE, SIZE), swapRB=True))
    return decode(net.forward()[0], left/side, top/side)


def paired_boxes(boxes, indices, points, margin, threshold):
    pair = []
    for i, p in zip(indices[:2], points[:2]):
        near = [d for d in boxes[i] if d.distance(p) <= margin]
        if len(near) != 1 or near[0].category == PHONE:
            return False
        pair.append(near[0])
    a, b = pair
    return (a.category == b.category and max(a.score, b.score) >= threshold
            and .5 < a.box[3]/b.box[3] < 2 and dist(a.box[:2], b.box[:2]) < .15)


def palm_paths(frames, indices, side):
    # Follow an actual detected palm near the rim, even when tilt obscures
    # the vessel. Never extrapolate a missing palm or pick between two hands.
    palms = [[(x/side, y/side) for x, y, _ in frames[i]["palms"][1]]
             if frames[i]["palms"] else [] for i in indices]
    for first in palms[0]:
        path = [first]
        for candidates in palms[1:]:
            close = [p for p in candidates if dist(p, path[-1]) < .085]
            if len(close) != 1:
                break
            path.append(close[0])
        if len(path) == 4:
            yield path


def held_vessels(frames, boxes, side):
    for start in range(len(frames)-3):
        if any(f["cut"] for f in frames[start+1:start+4]):
            continue
        for step in (1, -1):
            indices = list(range(start, start+4))[::step]
            mouths = [frames[i]["mouth"] for i in indices]
            if not all(mouths) or max(dist(mouths[0], m) for m in mouths) > .045:
                continue
            for path in palm_paths(frames, indices, side):
                if not paired_boxes(boxes, indices, path, .06, .55):
                    continue
                distances = [dist(p, m) for p, m in zip(path, mouths)]
                if (distances[0] < .065 or max(distances[-2:]) > .035 or
                        distances[1] >= distances[0] or dist(path[0], path[3]) < .05):
                    continue
                yield dict(kind="toward_mouth" if step == 1 else "away_from_mouth",
                           before=start, focus=indices[2], after=start+3, gap=True)


def supported_markers(frames, boxes, times):
    # A continuous marker plus two matching vessel boxes can bridge lost
    # mouth landmarks. Both near samples and both far samples must be visible.
    for track in tracks(frames):
        if track[0].large or len(track) < 5:
            continue
        for step in (1, -1):
            path = track[::step]
            for start in range(len(path)-4):
                run = path[start:start+10]
                if not paired_boxes(boxes, [m.index for m in run], [m.center for m in run], .025, .4):
                    continue
                for end in range(4, len(run)):
                    part = run[:end+1]
                    a, b = sorted((part[0].index, part[-1].index))
                    if b-a != end or times[b]-times[a] > 1500:
                        break
                    # The unbroken marker must move progressively toward the
                    # observed mouth, even if the intervening pose is unreliable.
                    mouths = [frames[m.index]["mouth"] for m in part]
                    if not all(mouths[:2]+mouths[-2:]):
                        continue
                    target = mouths[-1]
                    if max(dist(target, p) for p in mouths[:2]+mouths[-2:]) > .055:
                        continue
                    distances = [dist(m.center, target) for m in part]
                    if (min(distances[:2]) < .11 or max(distances[-2:]) > .05 or
                            dist(part[-2].center, mouths[-2]) > .05 or
                            any(y-x > .015 for x, y in zip(distances, distances[1:])) or
                            sum(x-y > .01 for x, y in zip(distances, distances[1:])) < 3):
                        continue
                    yield dict(kind="toward_mouth" if step == 1 else "away_from_mouth",
                               before=a, focus=part[-2].index, after=b, gap=True)
                    break


def merge(original, extra, times):
    result = list(original)
    for event in extra:
        if len(result) >= 4:
            break
        if times[event["after"]] - times[event["before"]] > 1800:
            continue
        if any((e["kind"] == event["kind"] and abs(times[e["focus"]]-times[event["focus"]]) < 1500)
               or (e["before"] < event["after"] and event["before"] < e["after"]) for e in result):
            continue
        result.append(event)
    return sorted(result, key=lambda e: e["focus"])


def supplement(original, frames, times, images, profile, burst=None):
    started = time.monotonic()
    net = load_model()
    boxes = []
    for frame, image in zip(frames, images):
        if time.monotonic() - started > 10:
            raise TimeoutError("Local object review exceeded its budget")
        boxes.append(detect(net, image, frame["mouth"]))
    side = min(images[0].shape[:2])
    extra = [*held_vessels(frames, boxes, side), *supported_markers(frames, boxes, times)]
    previous = merge(original, extra, times)
    profile["previous"] = previous
    stats = profile["association"] = dict(gripChecks=0, reacquired=False, tilted=False, acquisitionMs=0)
    shots = []
    vessels = {BOTTLE, CUP, GLASS}
    def inspect(view):
        return detect(net, view, None)
    detector_start = started
    import person_props
    started = time.monotonic()
    try:
        retries = []
        proposals = person_props.review(frames, times, images, boxes, vessels,
                                        stats, inspect, retries, burst, shots)
    except (OSError, ValueError, cv2.error):
        # A failed crop pass cannot erase earlier detector results.
        profile["association"] = None
        return previous
    profile["association"]["elapsedMs"] = round((time.monotonic()-started)*1000)
    profile["firstPass"] = merge(previous, proposals, times)
    existing = merge(profile["firstPass"], retries, times)
    if existing or time.monotonic()-detector_start > 15:
        return existing

    # Keep earlier scoring stages intact. Only an empty result can request
    # one more acquisition pass. The new checks cannot request a second burst.
    import acquisition
    started = time.monotonic()
    try:
        candidates = []
        if not shots:
            expanded = acquisition.acquire(frames, images, boxes, vessels, inspect)
            if expanded:
                stats["reacquired"] = True
                extra = []
                candidates = person_props.review(frames, times, images, expanded, vessels,
                                                  stats, inspect, extra)
                candidates.extend(extra)
        elif len(shots) == 1:
            samples, faces = shots[0]
            candidates = acquisition.tilted_cycle(samples, frames, times, images, boxes, faces, inspect)
            stats["tilted"] = bool(candidates)
        if not candidates and time.monotonic()-started < 3:
            candidates = acquisition.exchange(frames, images, boxes, vessels, stats)
        if time.monotonic()-started <= 6:
            return merge(existing, candidates, times)
    except (OSError, ValueError, cv2.error):
        pass
    finally:
        stats["acquisitionMs"] = round((time.monotonic()-started)*1000)
    return existing
