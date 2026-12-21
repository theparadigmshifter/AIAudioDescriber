"""Synthetic evidence tests. Accuracy is measured separately on real footage."""
from unittest import TestCase, main
from unittest.mock import patch

import numpy as np

from object_motion import Marker
from vessel_review import (BOTTLE, CUP, PHONE, Detection, decode, held_vessels,
                           load_model, merge, supported_markers)


def vessel(x=.52, category=BOTTLE, score=.72):
    return Detection(category, score, (x, .45, .1, .27))


def palm_scene():
    return [dict(cut=False, palms=(None, [(x, 50, True)]), mouth=(.5, .5))
            for x in (60, 57, 53, 52)]


def marker_scene():
    return [dict(cut=False, markers=[Marker(i, 90, (x, .5), (x-.01, .49, .02, .02), .0004, False)],
                 mouth=None if i in (2, 3) else (.5, .5))
            for i, x in enumerate((.70, .64, .60, .57, .53, .52))]


class VesselChecks(TestCase):
    def test_palm_support_in_both_directions(self):
        frames = palm_scene()
        boxes = [[vessel()], [vessel()], [], []]
        self.assertEqual(list(held_vessels(frames, boxes, 100)),
                         [dict(kind="toward_mouth", before=0, focus=2, after=3, gap=True)])
        self.assertEqual(list(held_vessels(frames[::-1], boxes[::-1], 100)),
                         [dict(kind="away_from_mouth", before=0, focus=1, after=3, gap=True)])

    def test_abstain_on_ambiguous_or_weak_evidence(self):
        for first in ([], [vessel(), vessel(category=PHONE)], [vessel(category=PHONE)],
                      [vessel(category=CUP)], [vessel(x=.8)], [vessel(score=.3)]):
            boxes = [first, [vessel(score=.4)], [], []]
            self.assertEqual(list(held_vessels(palm_scene(), boxes, 100)), [])
        for change in (dict(cut=True), dict(mouth=None), dict(palms=None),
                       dict(palms=(None, [(52, 50, True), (53, 51, True)])), dict(mouth=(.62, .5))):
            frames = palm_scene()
            frames[2].update(change)
            self.assertEqual(list(held_vessels(frames, [[vessel()]]*4, 100)), [])

    def test_continuous_marker_can_bridge_intermediate_pose_loss(self):
        frames = marker_scene()
        boxes = [[vessel(.64)], [vessel(.60)], [], [], [], []]
        times = [i*140 for i in range(6)]
        self.assertEqual(list(supported_markers(frames, boxes, times)),
                         [dict(kind="toward_mouth", before=0, focus=4, after=5, gap=True)])
        self.assertEqual(list(supported_markers(frames, boxes, [i*330 for i in range(6)])), [])
        for i, change in ((3, dict(cut=True)), (2, dict(markers=[])), (4, dict(mouth=None)),
                          (5, dict(mouth=(.6, .5)))):
            frames = marker_scene()
            frames[i].update(change)
            self.assertEqual(list(supported_markers(frames, boxes, times)), [])

    def test_model_cannot_displace_legacy_evidence_or_create_duplicates(self):
        times = [i*150 for i in range(32)]
        original = [dict(kind="toward_mouth", before=1, focus=2, after=4, gap=False)]
        duplicate = dict(original[0], before=5, focus=6, after=8, gap=True)
        overlapping = dict(original[0], kind="away_from_mouth", gap=True)
        self.assertEqual(merge(original, [duplicate, overlapping], times), original)
        many = [dict(original[0], before=i, focus=i+1, after=i+3) for i in (0, 10, 20, 27)]
        self.assertEqual(merge(many, [overlapping], times), many)

    def test_decode_coco_stride_and_crop_coordinates(self):
        raw = np.zeros((3549, 85), np.float32)
        for offset, side in ((0, 52), (2704, 26), (3380, 13)):
            i = offset + (side//2)*side + side//2
            raw[i, :2] = (side % 2)/2
            raw[i, 2:4] = np.log([side*.1, side*.2])
            raw[i, 4] = .9
            raw[i, 5+BOTTLE] = .8
        found = decode(raw, .2, 0)
        self.assertEqual(len(found), 1)
        np.testing.assert_allclose(found[0].box, [.65, .4, .1, .2], atol=.0001)
        self.assertAlmostEqual(found[0].score, .72, places=5)
        self.assertRaises(ValueError, decode, raw[:100], 0, 0)
        raw[0, 0] = np.nan
        self.assertRaises(ValueError, decode, raw, 0, 0)

    @patch("vessel_review.supplement", side_effect=FileNotFoundError)
    @patch("object_motion.detect")
    def test_worker_preserves_baseline_without_model(self, baseline, supplement):
        from observe import observe
        baseline.return_value = [dict(kind="possible_handoff", before=0, focus=2, after=3, gap=True)]
        images = np.zeros((4, 96, 96, 3), np.uint8)
        for profile in (None, {}):
            objects = []
            observe(images, [0, 125, 250, 375], [False]*4, object_results=objects, detector=profile)
            self.assertEqual(objects, baseline.return_value)
            if profile is None:
                supplement.assert_not_called()
            else:
                supplement.assert_called_once()
                self.assertFalse(profile["completed"])
                self.assertEqual(profile["baseline"], objects)

    @patch("vessel_review.cv2.dnn.readNetFromONNX")
    @patch("vessel_review.MODEL")
    def test_reject_changed_model_before_opencv(self, model, reader):
        model.stat.return_value.st_size = 20219662
        model.read_bytes.return_value = b"mismatched detector"
        self.assertRaises(ValueError, load_model)
        reader.assert_not_called()


if __name__ == "__main__":
    main()
