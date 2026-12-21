"""Local object rechecks, without network access or model weights."""
from dataclasses import replace
from unittest import TestCase
from unittest.mock import Mock, patch

import numpy as np

from acquisition import acquire, check_exchange, cycle_events, feature, hand_views, recover_hand, tilted_cycle, tone, zoom
from object_motion import Marker
from person_props import Grip
from vessel_review import BOTTLE, CUP, PHONE, Detection, supplement


class AcquisitionTests(TestCase):
    def setUp(self):
        self.seed = Detection(BOTTLE, .7, (.4, .3, .2, .3))
        self.image = np.zeros((100, 160, 3), dtype=np.uint8)

    def test_crop_remaps_to_full_image_and_requires_one_object(self):
        detect = Mock(return_value=[replace(self.seed, box=(.3, .2, .4, .6))])
        result = zoom(self.image, self.seed, .5, detect)
        self.assertEqual(result.box, self.seed.box)
        self.assertEqual(detect.call_args.args[0].shape, (50, 50, 3))
        for row in ([], [self.seed, self.seed], [replace(self.seed, category=CUP)],
                    [replace(self.seed, box=(0, 0, .4, .6))]):
            detect.return_value = row
            self.assertIsNone(zoom(self.image, self.seed, .5, detect))

    def test_neighbor_requires_two_views_and_preserves_original(self):
        frames = [dict(cut=False), dict(cut=False)]
        images = [self.image, self.image+1]
        boxes = [[self.seed], []]
        with patch("acquisition.zoom", return_value=self.seed) as crop:
            fresh = acquire(frames, images, boxes, {BOTTLE}, None)
            self.assertEqual(fresh, [[self.seed], [self.seed]])
            self.assertEqual(boxes[1], [])
            self.assertIsNone(acquire(frames, [self.image]*2, boxes, {BOTTLE}, None))
            self.assertEqual([call.args[2] for call in crop.call_args_list], [.75, .6])
            for other in (None, replace(self.seed, score=.39), replace(self.seed, box=(.45, .3, .2, .3))):
                crop.side_effect = [self.seed, other]
                self.assertIsNone(acquire(frames, images, boxes, {BOTTLE}, None))

    def test_no_neighbor_across_cut_or_competing_detection(self):
        def run(first, second, cut=False):
            return acquire([dict(cut=False), dict(cut=cut)], [self.image, self.image+1],
                           [first, second], {BOTTLE, CUP}, None)
        with patch("acquisition.zoom") as crop:
            self.assertIsNone(run([self.seed], [], True))
            self.assertIsNone(run([], [self.seed], True))
            self.assertIsNone(run([replace(self.seed, score=.5)], []))
            for other in (self.seed, replace(self.seed, category=CUP, score=.2),
                          replace(self.seed, category=PHONE, score=.25)):
                self.assertIsNone(run([self.seed], [other]))
                self.assertIsNone(run([self.seed, replace(other)], []))
            crop.assert_not_called()

    @patch("vessel_review.supported_markers", return_value=[])
    @patch("vessel_review.held_vessels", return_value=[])
    @patch("vessel_review.load_model")
    @patch("vessel_review.detect", return_value=[])
    def test_skip_if_answered_and_degrade_on_timeout(self, *_):
        question = dict(kind="toward_mouth", before=0, focus=1, after=2, gap=True)
        args = ([], [dict(mouth=None)]*3, [0, 120, 240], [self.image]*3, {})
        with patch("person_props.review", return_value=[question]) as review, \
                patch("acquisition.acquire", side_effect=TimeoutError) as retry:
            self.assertEqual(supplement(*args), [question])
            retry.assert_not_called()
            review.return_value = []
            self.assertEqual(supplement(*args), [])
            retry.assert_called_once()

    @patch("vessel_review.supported_markers", return_value=[])
    @patch("vessel_review.held_vessels", return_value=[])
    @patch("vessel_review.load_model")
    @patch("vessel_review.detect", return_value=[])
    @patch("person_props.review", return_value=[])
    @patch("acquisition.acquire", return_value=None)
    @patch("acquisition.exchange")
    @patch("vessel_review.time")
    def test_deadlines_skip_late_work_and_discard_late_questions(self, clock, exchange, acquire, review, *_):
        args = ([], [dict(mouth=None)]*3, [0, 120, 240], [self.image]*3, {})
        def delayed_review(*args):
            clock.monotonic.return_value = 16
            return []

        def delayed_exchange(*args):
            clock.monotonic.return_value = 7
            return [dict(kind="possible_handoff", before=0, focus=1, after=2, gap=True)]

        clock.monotonic.return_value = 0
        review.side_effect = delayed_review
        self.assertEqual(supplement(*args), [])
        acquire.assert_not_called()

        clock.monotonic.return_value = 0
        review.side_effect = None
        exchange.side_effect = delayed_exchange
        self.assertEqual(supplement(*args), [])
        exchange.assert_called_once()
        self.assertEqual(args[-1]["association"]["acquisitionMs"], 7000)


class ExchangeTests(TestCase):
    def setUp(self):
        self.track = [Marker(i, 55, (x+.16, .4), (x, .2, .32, .4), .08, True)
                      for i, x in enumerate((.15, .16, .18, .35, .36))]
        self.donor, self.receiver = (.2, .32), (.45, .45)
        self.both = [self.donor, self.receiver]
        self.points = [[self.donor], self.both, self.both, [self.receiver], [self.receiver]]

    def run_check(self, track=None, count=0):
        return list(check_exchange(track or self.track, self.points.__getitem__,
                                   lambda m: [self.both]*2, dict(gripChecks=count)))

    @patch("acquisition.hands_in_view")
    def test_edge_crop_cannot_confirm_itself(self, measure):
        image = np.zeros((100, 160, 3), dtype=np.uint8)
        self.assertEqual(list(hand_views(None, image, self.track[0])), [])
        measure.assert_not_called()
        self.assertEqual(len(list(hand_views(None, image, self.track[-1]))), 2)
        self.assertEqual(len({call.args[2] for call in measure.call_args_list}), 2)

    def test_release_requires_continuing_receiver_and_consecutive_frames(self):
        self.assertEqual(self.run_check(), [
            dict(kind="possible_handoff", before=0, focus=2, after=4, gap=True)])
        self.assertEqual(self.run_check(count=3), [])
        self.assertEqual(self.run_check(self.track[:3]+self.track[4:]), [])
        self.points[-1] = []
        self.assertEqual(self.run_check(), [])

    def test_no_release_when_other_grip_is_still_close(self):
        self.track[3] = replace(self.track[3], box=(.22, .2, .32, .4))
        self.assertEqual(self.run_check(), [])

    def test_reject_missing_inconsistent_and_third_hand(self):
        for second in ([self.receiver], [self.receiver, (.24, .32)],
                       [self.receiver, (.22, .31), self.donor], [self.donor, (.5, .45)]):
            self.assertIsNone(recover_hand(self.track[3], self.receiver, self.both,
                                           [self.both, second]))
        self.assertIsNone(recover_hand(self.track[3], self.receiver, self.both, [self.both]))


class TiltTests(TestCase):
    def setUp(self):
        self.path = [(i, (.4, .3), (.51, .42), (.6, .3+y), .04)
                     for i, y in enumerate((.34, .27, .17, .08, .05, .04, .05, .08, .17, .27, .34))]
        self.times = [i*130 for i in range(len(self.path))]

    def test_visible_colored_body_required(self):
        rgb = np.zeros((200, 240, 3), dtype=np.uint8)
        mouth = (.45, .3)
        box = (.43, .3, .05, .25)
        for color in ((30, 180, 30), (30, 30, 200)):
            rgb[60:110, 86:96] = color
            hue = tone(rgb, box)
            self.assertIsNotNone(hue)
            body, tip, near = feature(rgb, mouth, hue)
            self.assertGreater(tip[1], body[1])
            self.assertLess(near, .04)
            self.assertIsNone(feature(rgb, mouth, hue+25))
        for color in ((214, 130, 60), (125, 125, 125)):
            rgb[60:110, 86:96] = color
            self.assertIsNone(tone(rgb, box))
        rgb[:] = (30, 180, 30)
        self.assertIsNone(feature(rgb, mouth, 65))

    def test_both_directions_required_with_warning(self):
        self.assertEqual(cycle_events(self.path, self.times), [
            dict(kind="toward_mouth", before=0, focus=2, after=4, gap=True),
            dict(kind="away_from_mouth", before=6, focus=8, after=10, gap=True)])
        self.assertEqual(cycle_events(self.path[:7], self.times), [])
        self.assertEqual(cycle_events(self.path[:4]+self.path[7:], self.times), [])
        self.assertEqual(cycle_events(self.path, [0]*len(self.path)), [])
        self.path[4] = (4, (.5, .3), *self.path[4][2:])
        self.assertEqual(cycle_events(self.path, self.times), [])

    def test_tilt_requires_clear_shot_faces_grips_and_consistent_endpoints(self):
        samples = {i: Grip(i, mouth, body, (), BOTTLE) for i, mouth, body, *_ in self.path}
        frames = [dict(mouth=p[1], cut=False) for p in self.path]
        boxes = [[Detection(BOTTLE, .7, (.4, .3, .2, .3))] for _ in frames]
        faces = [[] for _ in frames]

        def check():
            with patch("acquisition.tone", return_value=65), \
                    patch("acquisition.feature", side_effect=[p[2:] for p in self.path]):
                return tilted_cycle(samples, frames, self.times, [None]*len(frames), boxes, faces, None)

        self.assertEqual(len(check()), 2)
        for seq, value in ((frames, dict(mouth=(.4, .3), cut=True)), (faces, [(.9, .3)]),
                           (faces, [(.4, .3)]*2), (boxes, [replace(boxes[0][0], category=PHONE)]),
                           (samples, False), (samples, replace(samples[5], anchor=CUP))):
            old, seq[5] = seq[5], value
            self.assertEqual(check(), [])
            seq[5] = old
