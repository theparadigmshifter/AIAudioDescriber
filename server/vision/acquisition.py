"""Bounded, shot-local rechecks for vessels that are difficult to acquire."""
from dataclasses import replace
from math import dist

import cv2
import numpy as np

from object_motion import tracks, handoff


def center(box):
    x, y, w, h = box
    return x+w/2, y+h/2


def zoom(image, seed, fraction, detect):
    """Map a fresh detection in a square crop back to short-edge coordinates."""
    height, width = image.shape[:2]
    side = min(height, width)
    size = round(side*fraction)
    x, y = [max(0, min(bound-size, round(v*side)-size//2))
            for v, bound in zip(center(seed.box), (width, height))]
    detections = detect(image[y:y+size, x:x+size])
    if len(detections) != 1 or detections[0].category != seed.category:
        return None
    d = detections[0]
    a, b, w, h = d.box
    box = ((a*size+x)/side, (b*size+y)/side, w*size/side, h*size/side)
    if (dist(center(box), center(seed.box)) > .085 or
            not .55 < box[3]/seed.box[3] < 1.65):
        return None
    return replace(d, box=box)


def acquire(frames, images, boxes, vessels, detect):
    # One strong observation can nominate its neighbors for inspection. It
    # cannot itself count twice. Never discard a credible competing class.
    seeds = [(i, d) for i, row in enumerate(boxes) for d in row
             if d.category in vessels and d.score >= .55 and max(d.box[2:]) <= .38]
    if len(seeds) != 1:
        return
    i, seed = seeds[0]
    if any(d is not seed and (d.category in vessels or d.score >= .25) for d in boxes[i]):
        return
    for j in (i-1, i+1):
        if j < 0 or j >= len(frames) or frames[max(i, j)]["cut"]:
            continue
        if any(d.score >= .25 or d.category in vessels for d in boxes[j]):
            continue
        if np.array_equal(images[i], images[j]):
            continue
        a = zoom(images[j], seed, .75, detect)
        if not a or a.score < .4:
            continue
        b = zoom(images[j], seed, .6, detect)
        if b and b.score >= .4 and dist(center(a.box), center(b.box)) < .04:
            updated = list(boxes)
            updated[j] = [a]
            return updated


def hands_in_view(model, image, x, width):
    height = image.shape[0]
    crop = np.ascontiguousarray(image[:, x:x+width])
    return [((x+np.mean([hand.landmark[k].x for k in (0, 5, 9, 13, 17)])*width)/height,
             np.mean([hand.landmark[k].y for k in (0, 5, 9, 13, 17)]))
            for hand in model.process(crop).multi_hand_landmarks or []]


def hand_views(model, image, marker):
    height, width = image.shape[:2]
    x = round(marker.center[0]*height)
    offsets = [max(0, min(width-height, x-round(height*bias))) for bias in (.6, .4)]
    # Both crops can clamp to the same edge. One view cannot corroborate itself.
    if offsets[0] != offsets[1]:
        for left in offsets:
            yield hands_in_view(model, image, left, height)


def recover_hand(marker, remaining, previous, views):
    # Check continuity of BOTH hands. A tie or an unexpected third grip
    # around the object leaves the frame unresolved.
    old = sorted(previous, key=lambda p: dist(p, remaining))
    if dist(old[0], remaining) > .1 or dist(old[1], remaining) < .16:
        return
    missing = []
    for view in views:
        close = [p for p in view if marker.distance(p) < .075 or dist(p, old[1]) < .1]
        if len(close) != 2:
            return
        a, b = sorted(close, key=lambda p: dist(p, remaining))
        if dist(a, remaining) > .04 or dist(b, old[1]) > .1 or dist(a, b) < .18:
            return
        missing.append(b)
    if len(missing) == 2 and dist(*missing) < .025:
        return missing[0]


def check_exchange(track, measure, views, stats):
    if any(b.index != a.index+1 for a, b in zip(track, track[1:])):
        return
    grips = {}
    recovered = set()
    for m in track:
        points = measure(m.index)
        close = [p for p in points if m.distance(p) < .075]
        if len(close) > 2:
            return
        prev = grips.get(m.index-1, [])
        if (len(points) == 1 and close and len(prev) == 2 and stats["gripChecks"] < 3
                and dist(*prev) >= .18):
            stats["gripChecks"] += 1
            other = recover_hand(m, close[0], prev, views(m))
            if other:
                points = [*points, other]
                recovered.add(m.index)
        grips[m.index] = points
    if recovered:
        for event in handoff(track, grips.get):
            if any(event["before"] < i < event["after"] for i in recovered):
                yield {**event, "gap": True}


def exchange(frames, images, boxes, vessels, stats):
    # Reinspect just one moving, repeatedly recognized large object.
    from mediapipe import solutions as mp
    h, w = images[0].shape[:2]
    if w < 1.25*h:
        return []
    for track in tracks(frames):
        if not track[0].large or not 6 <= len(track) <= 16:
            continue
        if max(dist(m.center, track[0].center) for m in track) < .15:
            continue
        anchors = []
        for m in track:
            row = [d for d in boxes[m.index] if d.distance(m.center) < .05 and d.score >= .35]
            if len(row) > 1 or (row and row[0].category not in vessels):
                break
            if row:
                anchors.append((m.index, row[0].category))
        else:
            if len({category for _, category in anchors}) != 1:
                continue
            if not any(b-a == 1 for (a, _), (b, _) in zip(anchors, anchors[1:])):
                continue
            with mp.hands.Hands(static_image_mode=True, max_num_hands=4,
                                min_detection_confidence=.35) as model:
                return list(check_exchange(
                    track, lambda i: hands_in_view(model, images[i], 0, w),
                    lambda m: hand_views(model, images[m.index], m), stats))
    return []


def tone(image, box):
    # Learn the strongest non-skin hue from each upright detection.
    x, y, w, h = (round(v*min(image.shape[:2])) for v in box)
    if min(w, h) < 2:
        return
    hsv = cv2.cvtColor(image[y:y+h, x:x+w], cv2.COLOR_RGB2HSV)
    values = hsv[(hsv[:, :, 1] >= 70) & (hsv[:, :, 2] >= 45), 0]
    bins = np.bincount(values // 10, minlength=18)
    band = int(bins[3:15].argmax())+3
    if bins[band] >= .15*w*h:
        return band*10+5


def feature(image, mouth, hue):
    side = min(image.shape[:2])
    x, y = (round(v*side) for v in mouth)
    r = round(.4*side)
    left, top = max(x-r, 0), max(y-r, 0)
    hsv = cv2.cvtColor(image[top:y+r, left:x+r], cv2.COLOR_RGB2HSV)
    mask = cv2.inRange(hsv, (hue-13, 70, 45), (hue+13, 255, 255))
    ys, xs = np.where(mask)
    points = np.column_stack((xs+left, ys+top))/side
    radii = np.linalg.norm(points-mouth, axis=1)
    points = points[radii <= .4]
    if not .004 <= len(points)/side**2 <= .024:
        return
    radii = radii[radii <= .4]
    near, outer, extent = np.percentile(radii, [3, 75, 95])
    tip = points[radii >= outer].mean(axis=0)
    if extent-near < .15 or np.linalg.norm(tip-mouth) < extent-.055:
        return
    return points.mean(axis=0), tip, near


def cycle_events(path, times):
    # Follow a vessel body through a tilt. A hand can hide behind the
    # container, so neither limb interpolation nor ownership is inferred.
    for a, b in zip(path, path[1:]):
        if (dist(a[1], b[1]) > .055 or dist(a[2], b[2]) > .16 or
                dist(a[3], b[3]) > .17 or not 0 < times[b[0]]-times[a[0]] <= 360):
            return []
    events = []
    for step in (1, -1):
        seq = path[::step]
        start = seq[0][0]
        heights = [tip[1]-mouth[1] for _, mouth, _, tip, _ in seq]
        if heights[0] < .22:
            return []
        for j in range(3, len(seq)):
            if abs(times[start]-times[seq[j][0]]) > 1800:
                return []
            if heights[j]-heights[j-1] > .04:
                return []
            if max(heights[j-1:j+1]) <= .09 and max(seq[j][4], seq[j-1][4]) < .075:
                focus = next(k for k in range(1, j) if heights[k] < .245)
                a, b = sorted([start, seq[j][0]])
                events.append(dict(kind="toward_mouth" if step == 1 else "away_from_mouth",
                                   before=a, focus=seq[focus][0], after=b, gap=True))
                break
    return events if len(events) == 2 and events[0]["after"] <= events[1]["before"] else []


def tilted_cycle(samples, frames, times, images, boxes, faces, detect):
    if any(g is False for g in samples.values()):
        return []
    grips = [g for g in samples.values() if g and g.anchor is not None]
    if len(grips) < 3:
        return []
    first, last = grips[0], grips[-1]
    a, b = first.index, last.index
    if (not 8 <= b-a <= 28 or len({g.anchor for g in grips}) != 1 or
            not any(y.index-x.index == 1 for x, y in zip(grips, grips[1:]))):
        return []
    hues = []
    for i in (a, b):
        if len(boxes[i]) != 1 or not .18 <= boxes[i][0].box[3] <= .38:
            return []
        box = boxes[i][0]
        if box.score < .4:
            box = zoom(images[i], box, .5, detect)
            if not box or box.score < .35:
                return []
        hue = tone(images[i], box.box)
        if hue is None:
            return []
        hues.append(hue)
    if abs(hues[0]-hues[1]) > 10:
        return []
    path = []
    for i in range(a, b+1):
        mouth = frames[i]["mouth"]
        if (not mouth or frames[i]["cut"] or len(faces[i]) > 1 or
                any(dist(mouth, f) > .1 for f in faces[i]) or
                sum(d.category == first.anchor for d in boxes[i]) > 1 or
                any(d.score >= .4 and d.category != first.anchor for d in boxes[i])):
            return []
        point = feature(images[i], mouth, sum(hues)//2)
        if not point:
            return []
        body, tip, near = point
        if i in (a, b) and boxes[i][0].distance(body) > .03:
            return []
        path.append((i, mouth, body, tip, near))
    return cycle_events(path, times)
