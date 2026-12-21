"""Shot-local association for small held props. All distances use the short frame edge."""
from dataclasses import dataclass
from math import atan2, degrees, dist
import time

import cv2
import numpy as np


@dataclass(frozen=True)
class Grip:
    index: int
    mouth: tuple
    palm: tuple
    patches: tuple
    anchor: int | None

    @property
    def height(self):
        return self.palm[1] - self.mouth[1]


def regions(boxes, vessel_classes):
    # Recheck only a shot with repeated evidence of a vessel. Merge adjacent
    # proposals for the same crop, keeping separate regions for distant people.
    seeds = []
    for i, detections in enumerate(boxes):
        for d in detections:
            if d.category not in vessel_classes or d.score < .4:
                continue
            x, y, w, h = d.box
            if max(w, h) > .38:
                continue
            if any(other.category == d.category and dist(other.box[:2], d.box[:2]) < .16
                   for row in boxes[max(0, i-2):i] + boxes[i+1:i+3] for other in row):
                seeds.append((x+w/2, y+h/2))
    centers = []
    while seeds and len(centers) < 2:
        group = [p for p in seeds if dist(p, seeds[0]) <= .35]
        centers.append(tuple(np.median(group, axis=0)))
        seeds = [p for p in seeds if p not in group]
    return centers


def patches(crop, mouth, palm):
    # Look only beyond the hand, away from the face. Hue is measured per
    # component and compared circularly, so reds can cross the 179/0 seam.
    side = crop.shape[0]
    radius = round(.11*side)
    x, y = (round(v*side) for v in palm)
    left, top = max(0, x-radius), max(0, y-radius)
    hsv = cv2.cvtColor(crop[top:y+radius, left:x+radius], cv2.COLOR_RGB2HSV)
    mask = cv2.inRange(hsv, (0, 136, 71), (179, 255, 255))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    count, labels, stats, centers = cv2.connectedComponentsWithStats(mask)
    if count > 48:
        return
    for k in range(1, count):
        area = stats[k, 4]/side**2
        if not .00014 <= area <= .004:
            continue
        cx, cy = centers[k]
        point = ((cx+left)/side, (cy+top)/side)
        if not .032 <= dist(point, palm) <= .102 or dist(point, mouth) < dist(palm, mouth)+.018:
            continue
        angles = hsv[labels == k, 0] * (np.pi / 90)
        mean = np.exp(1j*angles).mean()
        if abs(mean) >= .8:
            yield point, float(np.angle(mean)*90/np.pi)


def follows(a, b):
    return dist(a[0], b[0]) <= .085 and abs((a[1]-b[1]+90) % 180-90) <= 12


def prop_motion(path):
    # Require an actual moving patch on the outside of the grip. Reject
    # competing patches and never carry an unseen endpoint into the result.
    for patch in path[-1].patches:
        end = patch[0]
        current = patch
        length = 1
        for grip in reversed(path[:-1]):
            matches = [p for p in grip.patches if follows(current, p)]
            if len(matches) != 1:
                break
            current = matches[0]
            length += 1
            if length >= 3 and current[0][1]-end[1] >= .04:
                return True
    return False


def trajectories(samples, times):
    run = []
    for s in samples:
        if s is False:  # explicit conflict, never bridge it
            if run:
                yield run
            run = []
            continue
        if run:
            prev = run[-1]
            if (s.index-prev.index > 2 or times[s.index]-times[prev.index] > 360 or
                    dist(prev.mouth, s.mouth) > .07 or dist(prev.palm, s.palm) > .105):
                yield run
                run = []
        run.append(s)
    if run:
        yield run


def changes(run, times, verify=None, stats=None):
    # A single continuing grip can support both directions after the vessel
    # tilts out of recognition. Do not reuse evidence across a broken track.
    anchors = [s for s in run if s.anchor is not None]
    if not any(b.index-a.index <= 2 and a.anchor == b.anchor for a, b in zip(anchors, anchors[1:])):
        return
    for direction in (1, -1):
        path = run[::direction]
        for end in range(4, len(path)):
            near = path[end-1:end+1]
            if abs(near[0].index-near[1].index) != 1 or any(
                    abs(s.height) > .066 or dist(s.mouth, s.palm) > .125 for s in near):
                continue
            for start in range(end-4, max(-1, end-10), -1):
                segment = path[start:end+1]
                first, last = segment[0], segment[-1]
                a, b = sorted((first.index, last.index))
                if times[b]-times[a] > 1800 or b-a > len(segment):
                    break
                if (first.height < .105 or first.height-last.height < .045 or
                        first.palm[1]-last.palm[1] < .06 or
                        dist(first.mouth, last.mouth) > .075 or
                        any(y.height-x.height > .024 for x, y in zip(segment, segment[1:]))):
                    continue
                if not prop_motion(segment):
                    if stats is not None:
                        stats["weakMotion"] += 1
                    continue
                if not any(a-2 <= s.index <= b+2 for s in anchors) and not (
                        direction == -1 and verify and verify(segment, anchors)):
                    if stats is not None:
                        stats["lostVessel"] += 1
                    continue
                focus = next(s.index for s in segment[1:-1] if s.height <= .09)
                yield dict(kind="toward_mouth" if direction == 1 else "away_from_mouth",
                           before=a, focus=focus, after=b, gap=True)
                break


def unique_palm(mouth, palms, faces):
    options = sorted((dist(p, mouth), p) for p in palms if dist(p, mouth) < .255)
    if not options:
        return None
    if len(options) > 1 and options[1][0]-options[0][0] < .05:
        return False
    distance, palm = options[0]
    if (sum(dist(mouth, f) <= .08 for f in faces) > 1 or
            any(dist(mouth, f) > .08 and dist(f, palm) <= distance+.06 for f in faces)):
        return False
    return palm


def zoom_palm(crop, hands, mouth, faces, neighbors):
    # Neighbors locate search regions only. Two scales must give a new, unique
    # measurement in this frame. Never interpolate a missing observation.
    side = len(crop)
    center = np.mean([g.palm for g in neighbors], axis=0)
    center[1] += .1  # Include the wrist below the grip.
    estimates = []
    for ratio in (.42, .8, .6):
        size = round(side*ratio)
        x, y = np.clip(np.rint(center*side).astype(int)-size//2, 0, side-size)
        view = np.ascontiguousarray(crop[y:y+size, x:x+size])
        palms = [((x+h.landmark[9].x*size)/side, (y+h.landmark[9].y*size)/side)
                 for h in hands.process(view).multi_hand_landmarks or []]
        palm = unique_palm(mouth, palms, faces)
        if palm is None:
            continue
        if not palm or any(dist(palm, g.palm) > .075 for g in neighbors):
            return
        estimates.append(palm)
        if len(estimates) == 2:
            break
    if len(estimates) == 2 and dist(*estimates) <= .02:
        return estimates[0]


def sample(i, image, frame, detections, faces, origin, models, vessel_classes, neighbors=None):
    pose, hands = models
    side = min(image.shape[:2])
    x, y = origin
    crop = np.ascontiguousarray(image[y:y+side, x:x+side])
    body = pose.process(crop).pose_landmarks
    if not body:
        return
    lips = body.landmark[9:11]
    if min(p.visibility for p in lips) < .6:
        return
    mouth = tuple(sum(getattr(p, axis) for p in lips)/2 for axis in ("x", "y"))
    local = [(a-x/side, b-y/side) for a, b in faces]
    palms = [(h.landmark[9].x, h.landmark[9].y)
             for h in hands.process(crop).multi_hand_landmarks or []]
    cropped = list(palms)
    if frame["palms"]:
        for u, v, _ in frame["palms"][1]:
            p = ((u-x)/side, (v-y)/side)
            if not any(dist(p, q) < .04 for q in palms):
                palms.append(p)
    palm = unique_palm(mouth, palms, local)
    if neighbors and not palm:
        # Only reconsider a missing hand or disagreement BETWEEN views.
        # Two hands in one view or a competing face remain a hard stop.
        if (len(cropped) > 1 or len(palms)-len(cropped) > 1 or
                unique_palm(mouth, cropped, local) is False or
                unique_palm(mouth, palms[len(cropped):], local) is False):
            return False
        measured = zoom_palm(crop, hands, mouth, local, neighbors)
        if measured and (not cropped or dist(cropped[0], measured) <= .02):
            palm = measured
    if palm is False:
        return False
    if palm is None or not all(0 < v < 1 for v in (*palm, *mouth)):
        return
    global_palm = (palm[0]+x/side, palm[1]+y/side)
    nearby = [d for d in detections if d.distance(global_palm) < .06]
    if (sum(d.category in vessel_classes for d in nearby) > 1 or
            any(d.category not in vessel_classes and d.score >= .55 for d in nearby)):
        return False
    anchor = nearby[0].category if len(nearby) == 1 and nearby[0].category in vessel_classes else None
    return Grip(i, mouth, palm, tuple(patches(crop, mouth, palm)), anchor)


def rotated_match(image, origin, grip, category, detect):
    # Put the mouth-to-hand axis upright for a second view of a tilted prop.
    side = min(image.shape[:2])
    center = tuple(o+v*side for o, v in zip(origin, grip.palm))
    angle = degrees(atan2(grip.height, grip.palm[0]-grip.mouth[0]))-90
    matrix = cv2.getRotationMatrix2D(center, angle, 416/round(.65*side))
    matrix[:, 2] += [208-center[0], 208-center[1]]
    view = cv2.warpAffine(image, matrix, (416, 416))
    close = [d for d in detect(view) if d.score >= .3 and d.distance((.5, .5)) <= .08]
    return len(close) == 1 and close[0].category == category


def confirms_burst(center, neighbors, category, frames, measure, rotated, deadline):
    # Additional frames can corroborate a missing vessel. They can never
    # become an endpoint or supply a missing approach or motion track.
    if (len(frames) != 2 or not neighbors[0] < frames[0][0] < neighbors[1] <
            frames[1][0] < neighbors[2]):
        return False
    for _, image in frames:
        if time.monotonic() >= deadline:
            return False
        current = measure(image)
        if (not current or (current.anchor is not None and current.anchor != category) or
                dist(current.mouth, center.mouth) > .045 or
                dist(current.palm, center.palm) > .06):
            return False
        if not any(sum(follows(p, q) for q in current.patches) == 1 for p in center.patches):
            return False
        if not rotated(image, current, category):
            return False
    return time.monotonic() < deadline


def reinspect(samples, times, approach, resample, rotated, stats, temporal=None):
    # One shot, one isolated hand gap and at most four distinct prop views.
    # A retry must still pass all original movement and continuity tests.
    deadline = time.monotonic()+2
    seen = {}
    candidates = []

    def verify(segment, anchors):
        category = next(a.anchor for a, b in zip(anchors, anchors[1:])
                        if b.index-a.index <= 2 and a.anchor == b.anchor)
        for j, grip in enumerate(segment[1:-1], 1):
            if not grip.patches or grip.height < .05:
                continue
            if grip.index not in seen:
                if len(seen) >= 4 or time.monotonic() >= deadline:
                    return False
                stats["rotations"] += 1
                seen[grip.index] = rotated(grip, category)
                if (not seen[grip.index] and segment[j-1].index == grip.index+1 and
                        segment[j+1].index == grip.index-1):
                    candidates.append((grip, category))
            if seen[grip.index]:
                return True
        return False

    track = dict(samples)
    for i, grip in track.items():
        if i <= approach["after"] or grip:
            continue
        left, right = track.get(i-1), track.get(i+1)
        if not left or not right or times[i+1]-times[i-1] > 600:
            continue
        if dist(left.mouth, right.mouth) > .07 or dist(left.palm, right.palm) > .105:
            continue
        stats["handChecks"] += 1
        candidate = resample(i, (left, right))
        if candidate:
            track[i] = candidate
        break
    for run in trajectories([g for g in track.values() if g is not None], times):
        if not any(g.index == approach["after"] for g in run):
            continue
        for event in changes(run, times, verify):
            if (event["kind"] == "away_from_mouth" and event["before"] >= approach["after"]
                    and time.monotonic() < deadline):
                return event
        if temporal and candidates and time.monotonic() < deadline:
            center, category = candidates[0]
            def supported(segment, _anchors):
                return center in segment[1:-1]
            pending = next((e for e in changes(run, times, supported)
                            if e["kind"] == "away_from_mouth" and e["before"] >= approach["after"]
                            and e["before"] < center.index < e["after"]), None)
            if pending and temporal(center, category):
                return pending


def review(frames, times, images, boxes, vessel_classes, stats, detect=None, retries=None, burst=None, shots=None):
    from mediapipe import solutions as mp
    stats.update(trackStarts=0, regions=0, crops=0, associated=0, anchored=0, patches=0, multiple=0)
    stats.update(handChecks=0, rotations=0, retryMs=0, conflicts=0, breaks=0,
                 weakMotion=0, lostVessel=0, burstFrames=0, burstMs=0, confirmed=False)
    h, w = images[0].shape[:2]
    side = min(h, w)
    boundaries = [0] + [i for i, f in enumerate(frames) if i and f["cut"]] + [len(frames)]
    jobs = []
    for a, b in zip(boundaries, boundaries[1:]):
        if b-a < 5:
            continue
        for cx, cy in regions(boxes[a:b], vessel_classes):
            origin = (max(0, min(w-side, round((cx-.5)*side))),
                      max(0, min(h-side, round((cy-.5)*side))))
            if (a, b, origin) not in jobs:
                jobs.append((a, b, origin))
    stats["regions"] = len(jobs)
    if not jobs:
        return []
    started = time.monotonic()
    events = []
    retry_seconds = 0
    with mp.pose.Pose(static_image_mode=True, model_complexity=1, min_detection_confidence=.55) as pose, \
            mp.hands.Hands(static_image_mode=True, max_num_hands=3, min_detection_confidence=.4) as hands, \
            mp.face_detection.FaceDetection(model_selection=1, min_detection_confidence=.45) as face:
        for a, b, origin in jobs:
            samples, face_points = {}, {}
            def measure(i, neighbors=None):
                return sample(i, images[i], frames[i], boxes[i], face_points[i], origin,
                              (pose, hands), vessel_classes, neighbors)

            for i in range(a, b):
                if stats["crops"] >= 48 or time.monotonic()-started-retry_seconds > 6:
                    raise TimeoutError("Person review exceeded its budget")
                faces = [d.location_data.relative_keypoints[3] for d in face.process(images[i]).detections or []]
                mouths = [(m.x*w/side, m.y*h/side) for m in faces]
                stats["multiple"] += int(len(faces) > 1)
                stats["crops"] += 1
                face_points[i] = mouths
                samples[i] = s = measure(i)
                if s is False:
                    stats["conflicts"] += 1
                if s:
                    stats["associated"] += 1
                    stats["anchored"] += int(s.anchor is not None)
                    stats["patches"] += int(bool(s.patches))
            runs = list(trajectories([g for g in samples.values() if g is not None], times))
            if shots is not None:
                shots.append((samples, face_points))
            stats["trackStarts"] += len(runs)
            stats["breaks"] += max(0, len(runs)-1)
            found = [event for run in runs for event in changes(run, times, stats=stats)]
            events.extend(found)
            if (detect and retries is not None and not retries and found and
                    all(e["kind"] == "toward_mouth" for e in found) and
                    not stats["handChecks"] and not stats["rotations"]):
                def rotated(grip, category):
                    return rotated_match(images[grip.index], origin, grip, category, detect)
                def temporal(center, category):
                    start = time.monotonic()
                    try:
                        i = center.index
                        window = times[i-1:i+2]
                        fresh = [(t, img) for t, img in burst(i) if window[0] < t < window[2]]
                        stats["burstFrames"] = len(fresh)
                        if len(fresh) != 2 or any(np.array_equal(img, images[i]) for _, img in fresh):
                            return False

                        def measure_new(img):
                            faces = [d.location_data.relative_keypoints[3]
                                     for d in face.process(img).detections or []]
                            mouths = [(m.x*w/side, m.y*h/side) for m in faces]
                            return sample(i, img, {"palms": None}, detect(img), mouths, origin,
                                          (pose, hands), vessel_classes)

                        stats["confirmed"] = confirms_burst(
                            center, window, category, fresh, measure_new,
                            lambda img, g, c: rotated_match(img, origin, g, c, detect), start+5)
                        return stats["confirmed"]
                    finally:
                        stats["burstMs"] = round((time.monotonic()-start)*1000)

                retry_start = time.monotonic()
                try:
                    extra = reinspect(samples, times, found[0], measure, rotated, stats,
                                      temporal if burst else None)
                    if extra:
                        retries.append(extra)
                except (OSError, ValueError, cv2.error):
                    pass  # Optional views must preserve first-pass questions.
                retry_seconds += time.monotonic()-retry_start
                stats["retryMs"] = round(retry_seconds*1000)
    return events
