"""Controlled cases for the optional shot-local prop pass. No model files required."""
from dataclasses import replace
from unittest import TestCase, main
from unittest.mock import patch

import numpy as np

from person_props import Grip, changes, follows, patches, regions, review, trajectories, unique_palm
from vessel_review import BOTTLE, CUP, PHONE, Detection, supplement


def path():
    return [Grip(i, (.45, .4), (.51, y), (((.565, y+.02), 95),), BOTTLE if i < 2 else None)
            for i, y in enumerate((.57, .55, .52, .48, .46, .44))]


def events(samples, times=tuple(range(0, 900, 150))):
    return [e for run in trajectories(samples, times) for e in changes(run, times)]


class PersonPropChecks(TestCase):
    def test_direction_and_focus_are_source_indices(self):
        self.assertEqual(events(path()), [dict(kind="toward_mouth", before=1, focus=3, after=5, gap=True)])
        reverse = [replace(s, index=i) for i, s in enumerate(reversed(path()))]
        self.assertEqual(events(reverse), [dict(kind="away_from_mouth", before=0, focus=2, after=4, gap=True)])

    def test_short_occlusion_is_distinct_from_conflict(self):
        samples = path()
        self.assertEqual(len(events(samples[:2]+samples[3:])), 1)
        self.assertEqual(events(samples[:2]+[False]+samples[3:]), [])
        self.assertEqual(events(samples[:2]+samples[4:]), [])
        self.assertEqual(events(samples[:2]+samples[3:], [0, 120, 300, 490, 600, 750]), [])

    def test_reject_person_switch_and_competing_grips(self):
        a, b = (.2, .3), (.5, .3)
        self.assertEqual(unique_palm(a, [(.24, .35), (.56, .35)], [a, b]), (.24, .35))
        self.assertIs(unique_palm(a, [(.33, .35)], [a, b]), False)
        self.assertIs(unique_palm(a, [(.22, .35), (.23, .35)], [a, b]), False)
        self.assertIs(unique_palm(a, [(.24, .35)], [a, (.23, .29)]), False)
        samples = path()
        for key in ("mouth", "palm"):
            self.assertEqual(events(samples[:3]+[replace(s, **{key: (.75, .6)}) for s in samples[3:]]), [])

    def test_matching_category_and_moving_feature_required(self):
        samples = path()
        for category in (None, CUP):
            self.assertEqual(events([samples[0], replace(samples[1], anchor=category), *samples[2:]]), [])
        for features in ((), (((.56, .48), 100),)):
            self.assertEqual(events([replace(s, patches=features) for s in samples]), [])
        self.assertEqual(events([replace(s, palm=(.52, .44)) for s in samples]), [])

    def test_colour_continuity_without_specific_prop_colour(self):
        self.assertTrue(follows(((.52, .41), 179), ((.52, .4), 1)))
        self.assertFalse(follows(((.52, .41), 40), ((.52, .4), 105)))
        for rgb in ((225, 10, 25), (10, 170, 45), (5, 40, 200)):
            crop = np.zeros((400, 400, 3), np.uint8)
            crop[198:207, 223:232] = rgb
            self.assertEqual(len(list(patches(crop, (.4, .5), (.5, .5)))), 1)
            self.assertEqual(list(patches(crop, (.65, .5), (.5, .5))), [])

    def test_proposals_bound_crops_and_do_not_cross_cuts(self):
        left = Detection(BOTTLE, .75, (.2, .3, .1, .25))
        right = replace(left, box=(1.05, .3, .1, .25))
        self.assertEqual(len(regions([[left, right]]*2, {BOTTLE})), 2)
        self.assertEqual(regions([[left], [replace(left, category=PHONE)]], {BOTTLE}), [])
        frames = [dict(cut=i == 5) for i in range(10)]
        boxes = [[left] if i in (4, 5) else [] for i in range(10)]
        stats = {}
        self.assertEqual(review(frames, list(range(10)), np.zeros((10, 80, 120, 3)), boxes, {BOTTLE}, stats), [])
        self.assertEqual(stats["crops"], 0)

    @patch("person_props.review", side_effect=TimeoutError)
    @patch("vessel_review.detect", return_value=[])
    @patch("vessel_review.load_model")
    def test_failed_retry_keeps_existing_results(self, load, detect, retry):
        previous = [dict(kind="possible_handoff", before=0, focus=2, after=4, gap=True)]
        frames = [dict(mouth=None, cut=False, palms=None, markers=[]) for _ in range(5)]
        profile = {}
        self.assertEqual(supplement(previous, frames, list(range(5)), np.zeros((5, 80, 80, 3)), profile),
                         previous)
        self.assertIsNone(profile["association"])
        self.assertEqual(profile["previous"], previous)


if __name__ == "__main__":
    main()
