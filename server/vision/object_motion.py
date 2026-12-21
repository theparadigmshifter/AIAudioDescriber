"""Review-only trajectories of colored regions. All lengths use the short frame edge."""
from dataclasses import dataclass
from functools import lru_cache
from math import dist, hypot

import cv2
import numpy as np


@dataclass(frozen=True)
class Marker:
    index: int
    band: int
    center: tuple
    box: tuple
    area: float
    large: bool

    def distance(self, point):
        x, y, w, h = self.box
        a, b = point
        return hypot(max(x-a, a-x-w, 0), max(y-b, b-y-h, 0))


def markers(rgb, index):
    # Split adjacent colours before closing holes. Skip warm skin tones and
    # neutral regions. These markers cannot establish object class or identity.
    scale = min(rgb.shape[:2])
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    kernel = np.ones((2 * round(scale / 200) + 1,) * 2, np.uint8)
    for low, high in ((28, 54), (55, 86), (87, 118), (119, 153)):
        mask = cv2.inRange(hsv, (low, 66, 50), (high, 255, 255))
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
        _, _, stats, centers = cv2.connectedComponentsWithStats(mask)
        ids = np.flatnonzero(stats[:, 4] >= .0002 * scale**2)
        if len(ids) > 65:  # crowded texture
            continue
        for k in ids:
            if not k:
                continue
            x, y, w, h, area = stats[k] / scale
            area /= scale
            size = max(w, h)
            small = size <= .125 and area <= .005 and area > .23*w*h
            large = .23 <= size <= .7 and .007 <= area <= .11 and area > .18*w*h
            if small or large:
                yield Marker(index, low, tuple(centers[k] / scale), (x, y, w, h), area, bool(large))


def tracks(frames):
    active = []
    for i, frame in enumerate(frames):
        if frame["cut"]:
            yield from active
            active = []
        current = frame["markers"]
        # Mutual nearest neighbours only. Reject near ties in either direction.
        edges = []
        nearest_track = {}
        nearest_marker = {}
        for j, track in enumerate(active):
            prev = track[-1]
            for k, marker in enumerate(current):
                if prev.band != marker.band or prev.large != marker.large:
                    continue
                if not .33 < marker.area / prev.area < 3:
                    continue
                delta = dist(prev.center, marker.center)
                if delta < .14:
                    edges.append((delta, j, k))
                    nearest_track.setdefault(k, []).append(delta)
                    nearest_marker.setdefault(j, []).append(delta)
        used = set()
        keep = []
        for delta, j, k in edges:
            if any(sum(d <= delta + .015 for d in group) != 1
                   for group in (nearest_track[k], nearest_marker[j])):
                continue
            active[j].append(current[k])
            used.add(k)
        for index, track in enumerate(active):
            # Never bridge an ambiguous match as if the marker simply vanished.
            if i - track[-1].index > 1 or (track[-1].index != i and index in nearest_marker):
                yield track
            else:
                keep.append(track)
        active = keep + [[m] for k, m in enumerate(current) if k not in used]
    yield from active


def mouth_events(track, frames):
    # Test approach in both time directions. Require two adjacent near
    # samples, a moving marker, a stable mouth and independent hand support.
    for reverse in (False, True):
        path = track[::-1] if reverse else track
        for end in range(3, len(path)):
            for start in range(end-3, max(-1, end-10), -1):
                run = path[start:end+1]
                if abs(run[-1].index-run[-2].index) != 1:
                    continue
                mouths = [frames[m.index]["mouth"] for m in run]
                missing = abs(run[-1].index-run[0].index)+1-len(run) + mouths.count(None)
                if missing > 1 or not mouths[0] or not all(mouths[-2:]):
                    continue
                if any(dist(p, mouths[0]) > .048 for p in mouths if p):
                    continue
                distances = [dist(m.center, p) for m, p in zip(run, mouths) if p]
                if distances[0] < .095 or max(distances[-2:]) > .045:
                    continue
                steps = [a-b for a, b in zip(distances, distances[1:])]
                if (dist(run[0].center, run[-1].center) < .065 or min(steps) < -.016 or
                        sum(step > .008 for step in steps) < 2):
                    continue
                if sum(any(dist(m.center, p) < .17 for p in frames[m.index]["hands"]) for m in run) < 2:
                    continue
                a, b = sorted((run[0].index, run[-1].index))
                yield dict(kind="away_from_mouth" if reverse else "toward_mouth",
                           before=a, focus=run[-2].index, after=b, gap=bool(missing))
                break


def handoff(track, grips):
    # Look for one grip, two separated grips, then visible separation of
    # the original hand while the other stays near for two samples.
    for start in range(len(track)-4):
        run = track[start:start+8]
        first = run[0]
        if max(dist(first.center, m.center) for m in run) < .065:
            continue
        def near(m):
            return [p for p in grips(m.index) if m.distance(p) < .075]

        initial = near(first)
        if len(initial) != 1:
            continue
        original = initial[0]
        second = None
        joint = 0
        for j, marker in enumerate(run[1:-1], 1):
            close = sorted(near(marker), key=lambda p: dist(p, original))
            if len(close) == 2:
                a, b = close
                if (dist(a, original) > .12 or dist(a, b) < .18 or
                        (second and dist(b, second) > .12)):
                    break
                original, second = a, b
                joint += 1
                focus = marker.index
                continue
            if joint < 2:
                break
            following = run[j+1]
            # Allow up to two uncertain grip frames after the overlap.
            # The marker may disappear for just one of those samples.
            missed_markers = following.index - first.index - (j + 1)
            missing = marker.index - focus - 1
            if focus - first.index != joint or missing > 2 or missed_markers > 1:
                break
            if len(close) != 1 or dist(close[0], second) > .14:
                continue
            separated = any(marker.distance(p) > .12 and dist(p, original) < .14
                            for p in grips(marker.index))
            if (separated and following.index == marker.index + 1 and
                    dist(first.center, following.center) >= .065 and
                    any(dist(p, close[0]) < .12 for p in near(following))):
                yield dict(kind="possible_handoff", before=first.index, focus=focus,
                           after=following.index, gap=bool(missing))
                return


def events(frames, times, grips):
    candidates = []
    for track in tracks(frames):
        if len(track) < 4:
            continue
        for event in (handoff(track, grips) if track[0].large else mouth_events(track, frames)):
            if times[event["after"]] - times[event["before"]] <= 1800:
                candidates.append(event)
    result = []
    for event in sorted(candidates, key=lambda e: (e["gap"], e["after"] - e["before"], e["focus"])):
        if not any(e["kind"] == event["kind"] and abs(times[event["focus"]] - times[e["focus"]]) < 1500
                   for e in result):
            result.append(event)
    return sorted(result[:4], key=lambda e: e["focus"])


def add_geometry(frame, rgb, i, points):
    h, w = rgb.shape[:2]
    scale = min(h, w)
    mouth = [p for p in points[9:11] if p.visibility >= .5]
    frame["mouth"] = (sum(p.x*w for p in mouth)/(2*scale),
                      sum(p.y*h for p in mouth)/(2*scale)) if len(mouth) == 2 else None
    frame["hands"] = [(p.x*w/scale, p.y*h/scale) for p in points[15:17] if p.visibility >= .35]
    if frame["palms"]:
        frame["hands"].extend((x/scale, y/scale) for x, y, _ in frame["palms"][1])
    frame["markers"] = list(markers(rgb, i))


def detect(frames, times, images, mp):
    from contextlib import ExitStack
    with ExitStack() as stack:
        detector = None

        @lru_cache(maxsize=48)
        def grips(i):
            nonlocal detector
            if detector is None:
                detector = stack.enter_context(mp.hands.Hands(static_image_mode=True, max_num_hands=4,
                                                               min_detection_confidence=.35))
            h, w = images[i].shape[:2]
            scale = 5 * min(h, w)
            return [(sum(hand.landmark[k].x*w for k in (0, 5, 9, 13, 17))/scale,
                     sum(hand.landmark[k].y*h for k in (0, 5, 9, 13, 17))/scale)
                    for hand in detector.process(images[i]).multi_hand_landmarks or []]

        return events(frames, times, grips)
