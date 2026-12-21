"""Offline retry checks. No recordings, model weights or network access required."""
from dataclasses import replace
from itertools import chain, repeat
from types import SimpleNamespace
from unittest import TestCase, main
from unittest.mock import Mock, patch

import numpy as np

from person_props import Grip, changes, reinspect, review, rotated_match, sample, zoom_palm
from vessel_review import BOTTLE, CUP, PHONE, Detection, merge


def cycle():
    # Early vessel evidence, then an unrecognized tilted object.
    heights = [.57, .55, .52, .48, .46, .44, .44, .44, .44, .44, .46, .48, .52, .55, .57]
    return {i: Grip(i, (.45, .4), (.51, y), (((.565, y+.02), 95),),
                    BOTTLE if i < 2 else None) for i, y in enumerate(heights)}


def hand_at(x, y):
    return SimpleNamespace(landmark=[SimpleNamespace(x=x, y=y)]*10)


def hands(*points):
    return SimpleNamespace(multi_hand_landmarks=[hand_at(*p) for p in points])


class AdaptiveChecks(TestCase):
    def setUp(self):
        self.track = cycle()
        self.times = [i*150 for i in self.track]
        self.approach = next(changes(list(self.track.values()), self.times))
        self.stats = dict(handChecks=0, rotations=0)
        self.image = np.zeros((400, 400, 3), np.uint8)

    def retry(self, match=True, resample=lambda *_: None):
        return reinspect(self.track, self.times, self.approach, resample,
                         lambda g, category: match and category == BOTTLE, self.stats)

    def test_rotation_needs_fresh_support_and_keeps_existing_questions(self):
        first = list(changes(list(self.track.values()), self.times))
        self.assertTrue(all(e["kind"] == "toward_mouth" for e in first))
        extra = self.retry()
        self.assertEqual(extra["kind"], "away_from_mouth")
        self.assertTrue(extra["gap"])
        self.assertGreaterEqual(extra["before"], self.approach["after"])
        self.assertEqual(merge([self.approach], [extra, extra], self.times), [self.approach, extra])
        self.assertEqual(self.stats, dict(handChecks=0, rotations=1))

    def test_limit_unique_views_and_reject_late_evidence(self):
        self.assertIsNone(self.retry(match=False))
        self.assertTrue(0 < self.stats["rotations"] <= 4)
        with patch("person_props.time.monotonic", side_effect=chain([0, .1], repeat(2.1))):
            self.assertIsNone(self.retry())

    def test_no_transfer_across_a_broken_track(self):
        for gap in (None, False):
            self.track = cycle()
            self.track[7] = gap
            self.track[8] = gap
            self.assertIsNone(self.retry())
        self.track = cycle()
        self.track[8] = False
        self.assertIsNone(self.retry())
        self.track = cycle()
        self.track[8] = replace(self.track[8], mouth=(.6, .4))
        self.assertIsNone(self.retry())

    def test_hand_reinspection_does_not_fill_in_a_missing_result(self):
        real = self.track[10]
        self.track[10] = False
        failed = Mock(return_value=None)
        self.assertIsNone(self.retry(resample=failed))
        failed.assert_called_once_with(10, (self.track[9], self.track[11]))
        self.assertEqual(self.retry(resample=lambda *_: real)["kind"], "away_from_mouth")
        self.assertIs(self.track[10], False)

    def test_no_prop_motion_or_no_paired_vessels_prevents_retry(self):
        original = cycle()
        for change in (dict(patches=()), dict(anchor=None)):
            self.track = {i: replace(g, **change) for i, g in original.items()}
            self.assertIsNone(self.retry())
            self.assertEqual(self.stats["rotations"], 0)

    def review_shot(self, detect, cut=None):
        from mediapipe import solutions as mp
        frames = [dict(cut=i == cut) for i in self.track]
        boxes = [[Detection(BOTTLE, .65, (.45, .44, .1, .2))]]*len(frames)
        retries, profile = [], {}
        with patch.object(mp.pose, "Pose"), patch.object(mp.hands, "Hands"), \
                patch.object(mp.face_detection, "FaceDetection") as face, \
                patch("person_props.sample", side_effect=lambda i, *_: self.track[i]):
            face.return_value.__enter__.return_value.process.return_value.detections = []
            first = review(frames, self.times, [self.image]*len(frames), boxes,
                           {BOTTLE}, profile, detect, retries)
        self.assertIn(self.approach, first)
        return profile, retries

    def test_retry_failure_retains_first_pass_and_diagnostics(self):
        detect = Mock(side_effect=TimeoutError)
        profile, retries = self.review_shot(detect)
        self.assertEqual(retries, [])
        self.assertEqual(profile["rotations"], 1)
        self.assertGreater(profile["lostVessel"], 0)
        detect.assert_called_once()

    def test_real_shot_boundary_suppresses_retry(self):
        detect = Mock()
        _, retries = self.review_shot(detect, cut=8)
        self.assertEqual(retries, [])
        detect.assert_not_called()

    def test_wrong_class_competition_confidence_and_location(self):
        grip = self.track[11]
        good = Detection(BOTTLE, .6, (.45, .44, .1, .2))
        for boxes in ([], [replace(good, category=CUP)], [replace(good, score=.2)],
                      [replace(good, box=(.2, .1, .1, .1))], [good, good],
                      [good, replace(good, category=PHONE)]):
            self.assertFalse(rotated_match(self.image, (0, 0), grip, BOTTLE, lambda _: boxes))
        self.assertTrue(rotated_match(self.image, (0, 0), grip, BOTTLE, lambda _: [good]))

    def test_two_measured_palms_must_agree_without_competing_faces(self):
        neighbors = (self.track[9], self.track[11])
        def measure(outputs, faces=()):
            model = Mock()
            model.process.side_effect = outputs
            return zoom_palm(self.image, model, (.45, .4), faces, neighbors)
        a, b = hands((.5, .26)), hands((.5, .375))
        np.testing.assert_allclose(measure([a, b]), (.51, .46), atol=.001)
        self.assertIsNone(measure([a, hands(), hands()]))
        self.assertIsNone(measure([a, hands((.54, .375))]))
        self.assertIsNone(measure([a, b], [(.45, .4), (.51, .47)]))
        self.assertIsNone(measure([hands((.5, .26), (.52, .27)), b]))

    def test_same_view_competition_and_phone_are_hard_stops(self):
        pose, model = Mock(), Mock()
        lip = SimpleNamespace(x=.45, y=.4, visibility=.99)
        pose.process.return_value.pose_landmarks.landmark = [lip]*11
        def observe(boxes):
            return sample(10, self.image, {"palms": None}, boxes, [], (0, 0), (pose, model),
                          {BOTTLE}, (self.track[9], self.track[11]))
        model.process.return_value = hands((.51, .46), (.52, .47))
        self.assertIs(observe([]), False)
        model.process.assert_called_once()
        model.process.return_value = hands((.51, .46))
        self.assertIs(observe([Detection(PHONE, .9, (.45, .44, .1, .2))]), False)


if __name__ == "__main__":
    main()
