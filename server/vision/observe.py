"""Offline motion hints. Only sampled frame indices and controlled labels leave this process."""
import json
import math
import sys
from dataclasses import dataclass

import cv2
import numpy as np

cv2.setNumThreads(1)


@dataclass
class Anchor:
    x: float
    y: float
    span: float


@dataclass
class Face(Anchor):
    turn: float
    brow: float
    eyes: float
    corners: float
    width: float
    pitch: float = 0
    patch: object = None
    contrast: float = 0


def brow_patch(gray, mid, axis):
    # Normalize scale and roll to 100 pixels between the outer eye corners.
    # A dark line above a bright upper lid should become more distinct when
    # the eye opens wide. Check both sides independently of the mesh height.
    rot = np.array([[axis[0], axis[1]], [-axis[1], axis[0]]]) * 100 / (axis @ axis)
    patch = cv2.warpAffine(gray, np.c_[rot, [70, 50] - rot @ mid], (140, 70))
    bands = []
    for col in (19, 84):
        band = cv2.GaussianBlur(patch[:47, col:col+37].astype(np.float32), (3, 5), 1.3)
        ridge = (band[:-14] + band[14:]) / 2 - band[7:-7]
        bands.append(np.median(ridge.max(axis=0)))
    return patch, float(sum(bands)) / max(8, patch.mean())


def brow_rise(a, b):
    if abs(b.pitch - a.pitch) > .075 or min(a.eyes, b.eyes) < .055:
        return False
    if a.patch is None or b.patch is None:
        return b.brow - a.brow >= .055
    if b.contrast < a.contrast * 1.24 or b.contrast - a.contrast < .04:
        return False
    shifts = []
    for col in (19, 84):
        template = a.patch[12:27, col:col+37]
        if template.std() < 3:
            return False
        matches = cv2.matchTemplate(b.patch[:34, col-4:col+41], template, cv2.TM_CCOEFF_NORMED)
        _, corr, _, (_, y) = cv2.minMaxLoc(matches)
        if corr < .83:
            return False
        shifts.append(12 - y)
    return min(shifts) >= 2 and sum(shifts) >= 6 and abs(shifts[0] - shifts[1]) <= 6


def face_measures(points, w, h, turns_only=False, gray=None):
    # Work in the face's coordinate system so a tilt or push-in alone won't
    # raise an eyebrow. Ignore very small and heavily foreshortened faces.
    xy = np.array([(p.x * w, p.y * h) for p in points])
    left, right = xy[33], xy[263]
    axis = right - left
    span = np.linalg.norm(axis)
    if span < 36 or axis[0] < span * .75:
        return None
    mid = (right + left) / 2
    local = (xy - mid) @ np.array([[axis[0], -axis[1]], [axis[1], axis[0]]]) / (span * span)
    x, y = local.T
    # A moderately foreshortened face can confirm rotation in the dense
    # pass. Never use those profile landmarks to suggest an expression.
    if abs(x[1]) > (.68 if turns_only else .54):
        return None
    patch, contrast = (None, 0) if turns_only or gray is None else brow_patch(gray, mid, axis)
    return Face(*mid, span, x[1], -np.mean(y[[105, 334]]),
                ((y[145] - y[159]) + (y[374] - y[386])) / 2,
                np.mean(y[[13, 14]]) - np.mean(y[[61, 291]]), x[291] - x[61],
                y[1], patch, contrast)


def continuous(a, b):
    return (.74 < b.span / a.span < 1.35 and
            math.hypot(b.x - a.x, b.y - a.y) < .55 * a.span)


def expressions(a, b):
    if abs(a.turn - b.turn) >= .23:
        yield "turn_right" if b.turn > a.turn else "turn_left"
        return
    if max(abs(a.turn), abs(b.turn)) > .29 or abs(a.turn - b.turn) > .09:
        return
    if brow_rise(a, b):
        yield "brows_up"
    if a.eyes > .07 and b.eyes < .032:
        yield "eyes_close"
    if b.corners - a.corners > .04 and b.width - a.width > .035:
        yield "smile"
    if a.corners - b.corners > .04 and a.width - b.width > .035:
        yield "smile_fades"


def arms(points, w, h):
    # Vertical position of each wrist relative to that shoulder, in shoulder widths.
    if not points or min(points[k].visibility for k in (11, 12)) < .75:
        return None
    left, right = points[11], points[12]
    span = abs(left.x - right.x) * w
    if span < 65:
        return None
    heights = tuple((points[i].y - points[i + 4].y) * h / span
                    if min(points[i + 2].visibility, points[i + 4].visibility) >= .72 else None
                    for i in (11, 12))
    return Anchor((left.x + right.x) * w / 2, (left.y + right.y) * h / 2, span), heights


def palm_samples(points, rgb, detector):
    # Keep the pose model's shoulders as the reference but re-detect the
    # palm when foreshortening or occlusion can confuse its wrist estimate.
    h, w = rgb.shape[:2]
    a, b = points[11:13]
    span = abs(a.x - b.x) * w
    if min(a.visibility, b.visibility) < .8 or not 40 <= span <= w * .4:
        return None
    center = Anchor((a.x + b.x) * w / 2, (a.y + b.y) * h / 2, span)
    # Side views compress the shoulders. Focus the hand model on the upper
    # body, leaving space on the side the nose projects toward. Transform
    # every detection back to the source before comparing different crops.
    radius = min(int(span * 2.3), w // 2, h // 2)
    offset = points[0].x * w - center.x
    shift = math.copysign(.4 * radius, offset) if abs(offset) > .12 * span else 0
    size = radius * 2
    left = min(max(0, int(center.x + shift - radius)), w - size)
    top = min(max(0, int(center.y - radius)), h - size)
    crop = np.ascontiguousarray(rgb[top:top+size, left:left+size])
    samples = []
    for hand in detector.process(crop).multi_hand_landmarks or []:
        wrist, palm = hand.landmark[0], hand.landmark[9]
        x, y = left + palm.x * size, top + palm.y * size
        wx, wy = left + wrist.x * size, top + wrist.y * size
        if not (0 < x < w and 0 < y < h and abs(x - center.x) < 2.5 * span):
            continue
        agrees = any(p.visibility >= .72 and math.hypot(p.x * w - wx, p.y * h - wy) < .35 * span
                     for p in points[15:17])
        samples.append((x, y, agrees))
    return center, samples


def palm_move(run):
    # Follow one unambiguous hand, in shoulder-relative coordinates. A
    # detector gap is never interpolated. Require separate pose support
    # during the trajectory, even when it loses the wrist at the cheek.
    if not all(f.get("palms") for f in run):
        return
    centers, hands = zip(*(f["palms"] for f in run))
    scale = float(np.median([c.span for c in centers]))
    if any(math.hypot(c.x - centers[0].x, c.y - centers[0].y) > .40 * scale for c in centers):
        return
    for first in hands[0]:
        trace = [first]
        for options in hands[1:]:
            x, y, _ = trace[-1]
            near = [p for p in options if math.hypot(x - p[0], y - p[1]) < .70 * scale]
            if len(near) != 1:
                break
            trace.append(near[0])
        if len(trace) != len(run) or sum(p[2] for p in trace) < 3:
            continue
        shoulder = float(np.median([c.y for c in centers]))
        heights = [(shoulder - p[1]) / scale for p in trace]
        for sign, kind in ((1, "hand_up"), (-1, "hand_down")):
            track = np.array(heights) * sign
            if (track[0] < -.25 and min(track[-2:]) > .18 and track[-1] - track[0] > .75
                    and min(np.diff(track)) > -.22 and sum(np.diff(track) > .10) >= 2):
                yield kind, "frame"


def background_motion(prev, now, faces):
    # Require matched features spanning the picture. A moving foreground
    # patch or a talking face alone cannot establish camera motion.
    h, w = prev.shape
    mask = np.full_like(prev, 255)
    for face in faces:
        cv2.circle(mask, (round(face.x), round(face.y)), round(face.span * 1.35), 0, -1)
    pts = cv2.goodFeaturesToTrack(prev, 200, .015, 12, mask=mask)
    if pts is None or len(pts) < 18:
        return None
    dest, status, error = cv2.calcOpticalFlowPyrLK(prev, now, pts, None)
    keep = (status.ravel() > 0) & (error.ravel() < 15)
    if keep.sum() < max(18, .52 * len(pts)):
        return None
    source = pts[keep].reshape(-1, 2)
    warp, inliers = cv2.estimateAffinePartial2D(source, dest[keep].reshape(-1, 2), ransacReprojThreshold=2)
    if warp is None or inliers.mean() < .75:
        return None
    spread = np.ptp(source[inliers.ravel() > 0], axis=0)
    if spread[0] < w * .55 or spread[1] < h * .48:
        return None
    center = np.array([w, h]) / 2
    shift = (warp @ np.append(center, 1) - center) / [w, h]
    scale = math.hypot(*warp[0, :2])
    if not .87 < scale < 1.15 or abs(warp[1, 0]) > .05:
        return None
    return np.array([*shift, math.log(scale)])


def camera(steps):
    if not steps or any(step is None for step in steps):
        return None
    movement = np.array(steps)
    total = movement.sum(axis=0)
    dominant = np.argmax(abs(total))
    if abs(total[dominant]) < .045:
        return None
    direction = movement[:, dominant] * np.sign(total[dominant])
    if min(direction) < -.004 or sum(direction > .003) < 2:
        return None
    # Features moving to the left reveal the right side of the scene.
    return (("pan_right", "pan_left"), ("tilt_down", "tilt_up"),
            ("widen", "tighten"))[dominant][int(total[dominant] > 0)]


def compare(frames, start, end):
    """Require two supporting end samples, no cut, no tracking gap."""
    run = frames[start:end + 1]
    if any(frame["cut"] for frame in run[1:]):
        return
    motion = camera([f["motion"] for f in run[1:]])
    if motion:
        yield motion, "frame"
    if all(len(f["faces"]) <= 1 for f in run):
        yield from palm_move(run)
    count = len(run[0]["faces"])
    if not all(len(f["faces"]) == count for f in run):
        return
    if count <= 1 and all(f["arms"] for f in run):
        poses = [f["arms"] for f in run]
        if all(continuous(a[0], b[0]) for a, b in zip(poses, poses[1:])):
            for side in (0, 1):
                heights = [p[1][side] for p in poses]
                if None in heights:
                    continue
                if heights[0] < -.24 and min(heights[-2:]) > .15:
                    yield "hand_up", "frame"
                if heights[0] > .15 and max(heights[-2:]) < -.24:
                    yield "hand_down", "frame"
    if count not in (1, 2):
        return
    tracks = list(zip(*(f["faces"] for f in run)))
    if not all(continuous(a, b) for track in tracks for a, b in zip(track, track[1:])):
        return
    if count == 2:
        # Only describe orientation. No inference of eye contact, speech or intent.
        left, right = tracks
        if any(r.x - l.x < max(l.span, r.span) for l, r in zip(left, right)):
            return
        if (min(f.turn for f in left[-2:]) > .17 and max(f.turn for f in right[-2:]) < -.17
                and left[0].turn < .06 and right[0].turn > -.06):
            yield "face_each_other", "pair"
            return
    for index, track in enumerate(tracks):
        region = "frame" if count == 1 else ("left" if index == 0 else "right")
        for kind in expressions(track[0], track[-1]):
            if kind in expressions(track[0], track[-2]):
                yield kind, region


TURNS = {"turn_left", "turn_right"}
INWARD = {("turn_right", "left"), ("turn_left", "right")}


def refinement_index(frames, times):
    """Pick one short change of orientation for closer inspection."""
    best = .16
    index = None
    for end, current in enumerate(frames):
        count = len(current["faces"])
        if count not in (1, 2):
            continue
        for start in range(end - 1, max(-1, end - 4), -1):
            if times[end] - times[start] > 500 or frames[start + 1]["cut"]:
                break
            a, b = frames[start]["faces"], frames[start + 1]["faces"]
            if len(a) != count or not all(continuous(x, y) for x, y in zip(a, b)):
                break
            change = max(abs(x.turn - y.turn) for x, y in zip(a, current["faces"]))
            if change > best:
                best, index = change, end
    return index


def finish_turn(frames, times, hint):
    # Keep the before frame. Move the after frame forward only while the
    # same track continues turning and the original evidence still holds.
    start, end = hint["before"], hint["after"]
    side = 1 if hint["region"] == "right" else 0
    sign = 1 if hint["kind"] == "turn_right" else -1
    peak = frames[end]["faces"][side].turn
    for i in range(end + 1, len(times)):
        if times[i] - times[end] > 400 or times[i] - times[start] > 1100:
            break
        if (hint["kind"], hint["region"]) not in compare(frames, start, i):
            break
        turn = frames[i]["faces"][side].turn
        if sign * (turn - peak) < -.04:
            break
        if sign * (turn - peak) > .03:
            peak, hint["after"] = turn, i


def interpret(frames, times, *, turns_only=False):
    hints = []
    last = {}
    for end in range(3, len(times)):
        if frames[end]["cut"]:
            last.clear()
        for start in range(end - 3, -1, -1):
            if times[end] - times[start] > 1100:
                break
            for kind, region in compare(frames, start, end):
                if turns_only and kind not in TURNS and kind != "face_each_other":
                    continue
                previous = last.get((kind, region), -5000)
                if times[end] - previous < 1400:
                    # A continuing move is one suggestion, even on a long pan.
                    last[kind, region] = times[end]
                    continue
                hints.append(dict(kind=kind, region=region, before=start, after=end))
                last[kind, region] = times[end]
    for hint in hints:
        if hint["kind"] in TURNS:
            finish_turn(frames, times, hint)
    # The early part of a paired action often looks like two single turns.
    # Suppress only the inward components with overlapping evidence.
    pairs = [h for h in hints if h["kind"] == "face_each_other"]
    hints = [h for h in hints if not (
        (h["kind"], h["region"]) in INWARD and any(
            h["before"] < pair["after"] and pair["before"] < h["after"] for pair in pairs))]
    # Prefer performance over camera details in a busy shot.
    return sorted(hints, key=lambda hint: hint["kind"] in CAMERA)[:8]


CAMERA = {"pan_right", "pan_left", "tilt_down", "tilt_up", "widen", "tighten"}


def changed_pixels(first, last, face=None):
    # An independent check on image content, without reusing mesh distances.
    # Removing the median shift rejects a uniform change in exposure.
    if face is not None:
        x, y, radius = round(face.x), round(face.y), round(face.span * .8)
        area = np.s_[max(0, y-radius):y+radius, max(0, x-radius):x+radius]
        first, last = first[area], last[area]
    if first.size == 0:
        return False
    delta = last.astype(np.int16) - first
    return np.mean(np.abs(delta - np.median(delta)) >= 8) >= .025


def verify_motion(frames, times, hints):
    verified = []
    for hint in hints:
        start, end = hint["before"], hint["after"]
        key = hint["kind"], hint["region"]
        faces = frames[start]["faces"]
        if key[0] in CAMERA or key[0] in ("hand_up", "hand_down"):
            regions = [None]
        elif key[1] == "pair":
            regions = faces
        else:
            regions = [faces[int(key[1] == "right")]]
        # Check both end samples, and both people in a paired action.
        if not all(changed_pixels(frames[start]["gray"], frames[i]["gray"], region)
                   for i in (end - 1, end) for region in regions):
            continue
        # Stress-test the observation with different endpoints. Lack of
        # context at a cut/window edge cannot earn an extra point.
        earlier = (start > 0 and times[end] - times[start - 1] <= 1100
                   and key in compare(frames, start - 1, end))
        later = (end + 1 < len(frames) and times[end + 1] - times[start] <= 1100
                 and key in compare(frames, start, end + 1))
        verified.append(dict(hint, earlier=earlier, later=later))
    return verified


def observe(images, times, cuts, *, turns_only=False, selective=False, object_results=None, detector=None, burst=None):
    if object_results is not None:
        import object_motion
    from contextlib import nullcontext
    from mediapipe import solutions as mp
    # Static mode re-detects people on each frame. The full pose model and
    # face mesh ship inside the wheel. No runtime downloads or identity vectors.
    frames = []
    prev = None
    with mp.face_mesh.FaceMesh(static_image_mode=True, max_num_faces=3, min_detection_confidence=.65) as mesh, \
            (nullcontext() if turns_only else mp.pose.Pose(static_image_mode=True, model_complexity=1,
                                                          min_detection_confidence=.65)) as pose, \
            (nullcontext() if turns_only else mp.hands.Hands(static_image_mode=True, max_num_hands=2,
                                                             min_detection_confidence=.5)) as hands:
        for i, rgb in enumerate(images):
            h, w = rgb.shape[:2]
            now = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
            meshes = mesh.process(rgb).multi_face_landmarks or []
            faces = [face_measures(m.landmark, w, h, turns_only, now) for m in meshes]
            faces = sorted((f for f in faces if f is not None), key=lambda f: f.x)
            # A partially lost pair must not become an unrelated single track.
            if len(faces) != len(meshes):
                faces = []
            body = pose.process(rgb).pose_landmarks if pose and len(meshes) < 2 else None
            cut = cuts[i] or (i > 0 and times[i] - times[i - 1] > 360)
            motion = None
            if prev is not None and not cut:
                motion = background_motion(prev, now, frames[-1]["faces"])
                if motion is None and np.mean(cv2.absdiff(prev, now)) > 45:
                    cut = True
            frames.append(dict(gray=now, faces=faces, arms=arms(body.landmark, w, h) if body else None,
                               palms=palm_samples(body.landmark, rgb, hands) if body else None,
                               cut=cut, motion=motion))
            if object_results is not None:
                object_motion.add_geometry(frames[-1], rgb, i, body.landmark if body else [])
            prev = now
    if object_results is not None:
        baseline = object_motion.detect(frames, times, images, mp)
        if detector is not None:
            import vessel_review
            import time
            started = time.monotonic()
            detector["baseline"] = baseline
            try:
                baseline = vessel_review.supplement(baseline, frames, times, images, detector, burst)
                detector["completed"] = True
            except (OSError, ValueError, cv2.error):
                # Preserve the existing review if the optional model is unavailable.
                detector["completed"] = False
            detector["elapsedMs"] = round((time.monotonic() - started)*1000)
        object_results.extend(baseline)
    hints = interpret(frames, times, turns_only=turns_only)
    return verify_motion(frames, times, hints), refinement_index(frames, times) if selective else None


def read_burst(index, times, shape, stream):
    # The parent owns the media. Request one source index and accept only
    # tightly bounded, distinct, time-stamped pixels from the same window.
    print(f"prop-burst={index}", file=sys.stderr, flush=True)
    stamps = json.loads(stream.readline(256))
    if (not isinstance(stamps, list) or len(stamps) != 2 or
            any(type(t) is not int or abs(t-times[index]) > 110 or t in times or
                not times[0] < t < times[-1] for t in stamps) or
            not stamps[0] < times[index] < stamps[1]):
        return []
    size = math.prod(shape) * len(stamps)
    data = np.frombuffer(stream.read(size), dtype=np.uint8).reshape(len(stamps), *shape)
    return list(zip(stamps, data))


if __name__ == "__main__":
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    header = json.loads(sys.stdin.buffer.readline(8192))
    times, cuts = header["times"], header["cuts"]
    shape = (len(times), header["height"], header["width"], 3)
    images = np.frombuffer(sys.stdin.buffer.read(math.prod(shape)), dtype=np.uint8).reshape(shape)
    objects = [] if header.get("objects") else None
    detector = {} if objects is not None and header.get("detector") else None
    burst = None
    if header.get("temporal") and detector is not None:
        def burst(i):
            return read_burst(i, times, shape[1:], sys.stdin.buffer)
    hints, index = observe(images, times, cuts, turns_only=header.get("turnsOnly", False),
                           selective=header.get("selective", False), object_results=objects, detector=detector, burst=burst)
    payload = {"hints": hints, "refineAt": index, "objects": objects or []}
    if detector is not None and header.get("profile"):
        payload["detector"] = detector
    print(json.dumps(payload))
    if header.get("profile") and sys.platform == "linux":
        import resource
        print(f"worker-peak-kib={resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}", file=sys.stderr)
