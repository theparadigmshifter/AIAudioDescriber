"""Offline checks. Fabricated landmarks exercise the rules, not model accuracy."""
import unittest
from dataclasses import replace

import numpy as np
from observe import Anchor, Face, background_motion, interpret, refinement_index, verify_motion, changed_pixels, palm_samples

NEUTRAL = Face(100, 100, 60, 0, .25, .10, 0, .5)


def frame(*faces, arms=None, cut=False, motion=None):
    return dict(faces=faces, arms=arms, cut=cut, motion=motion)


def kinds(frames):
    return [hint["kind"] for hint in interpret(frames, [i * 125 for i in range(len(frames))])]


class ReviewChecks(unittest.TestCase):
    def test_two_end_samples_and_shot_continuity(self):
        start = frame(NEUTRAL)
        end = frame(replace(NEUTRAL, brow=.34))
        self.assertEqual(kinds([start, start, end, end]), ["brows_up"])
        self.assertEqual(kinds([start, start, start, end]), [])
        self.assertEqual(kinds([start, frame(), end, end]), [])
        self.assertEqual(kinds([start, start, dict(end, cut=True), end]), [])
        self.assertEqual(kinds([start, frame(replace(NEUTRAL, x=450)), end, end]), [])

    def test_expression_and_orientation(self):
        for change, label in [(dict(eyes=.01), "eyes_close"), (dict(turn=.33), "turn_right"),
                              (dict(turn=-.31), "turn_left"), (dict(corners=.06, width=.57), "smile")]:
            new = frame(replace(NEUTRAL, **change))
            self.assertEqual(kinds([frame(NEUTRAL)] * 2 + [new] * 2), [label])
        self.assertEqual(kinds([new] * 2 + [frame(NEUTRAL)] * 2), ["smile_fades"])
        profile = frame(replace(NEUTRAL, turn=.38, eyes=.01, brow=.4))
        self.assertEqual(kinds([frame(NEUTRAL)] * 2 + [profile] * 2), ["turn_right"])

    def test_interaction_requires_both_turns(self):
        a, b = NEUTRAL, replace(NEUTRAL, x=400)
        start = frame(a, b)
        left, right = replace(a, turn=.21), replace(b, turn=-.21)
        self.assertEqual(kinds([start] * 2 + [frame(left, right)] * 2), ["face_each_other"])
        self.assertEqual(kinds([start] * 2 + [frame(left, b)] * 2), [])
        self.assertEqual(kinds([start, frame(a), frame(left, right), frame(left, right)]), [])

    def test_staggered_pair_replaces_only_the_inward_turns(self):
        a, b = NEUTRAL, replace(NEUTRAL, x=400)
        left, right = replace(a, turn=.32), replace(b, turn=-.32)
        frames = [frame(a, b)] * 2 + [frame(a, right)] * 3 + [frame(left, right)] * 2
        self.assertEqual(kinds(frames[:5]), ["turn_left"])
        self.assertEqual(kinds(frames), ["face_each_other"])
        self.assertEqual(kinds(frames[:5] + [frame(a, right, cut=True)] + frames[-2:]), ["turn_left"])
        self.assertNotIn("face_each_other", kinds(frames[:4] + [frame(a)] + frames[-2:]))
        self.assertEqual(kinds([frame(left, right)] * 2 + [frame(a, b)] * 2), ["turn_left", "turn_right"])
        self.assertEqual(kinds([frame(a, b)] * 2 + [frame(left, b)] * 2), ["turn_right"])

    def test_refinement_requires_continuity_and_a_material_change(self):
        start = frame(NEUTRAL)
        turn = frame(replace(NEUTRAL, turn=.22))
        times = [0, 125, 250, 375]
        self.assertEqual(refinement_index([start, start, turn, turn], times), 2)
        for middle in [frame(), frame(replace(NEUTRAL, x=300)), dict(turn, cut=True)]:
            self.assertIsNone(refinement_index([start, start, middle, turn], times))
        self.assertIsNone(refinement_index([start] * 3 + [frame(replace(NEUTRAL, turn=.08))], times))
        self.assertIsNone(refinement_index([start, turn], [0, 550]))

    def test_after_frame_follows_supported_motion_until_it_stops(self):
        frames = [frame(replace(NEUTRAL, turn=t)) for t in [0, .04, .25, .28, .36, .48, .49, .48]]
        hint = interpret(frames, [125 * i for i in range(len(frames))])[0]
        self.assertEqual((hint["kind"], hint["before"], hint["after"]), ("turn_right", 0, 5))
        frames[4]["cut"] = True
        self.assertEqual(interpret(frames, [125 * i for i in range(len(frames))])[0]["after"], 3)

    def test_gestures_require_visible_wrist(self):
        def wrist(y):
            return frame(arms=(Anchor(100, 100, 90), (y, None)))
        self.assertEqual(kinds(list(map(wrist, [-.4, 0, .2, .3]))), ["hand_up"])
        self.assertEqual(kinds(list(map(wrist, [.3, 0, -.4, -.5]))), ["hand_down"])
        self.assertEqual(kinds(list(map(wrist, [.3, None, -.4, -.5]))), [])

    def test_subtle_brows_require_both_sides_contrast_and_stable_pitch(self):
        # A small bilateral shift visible in texture even with a static mesh.
        patch = np.random.default_rng(9).integers(70, 130, (70, 140), dtype=np.uint8)
        before = replace(NEUTRAL, patch=patch, contrast=.16)
        after = replace(before, patch=np.roll(patch, -5, axis=0), contrast=.26)
        def compare_brows(end):
            return kinds([frame(before)] * 2 + [frame(end)] * 2)
        self.assertEqual(compare_brows(after), ["brows_up"])
        one_side = after.patch.copy()
        one_side[:, 70:] = patch[:, 70:]
        for change in [dict(patch=one_side), dict(pitch=.10), dict(contrast=.16),
                       dict(patch=patch + 16), dict(eyes=.04), dict(turn=.16)]:
            self.assertEqual(compare_brows(replace(after, **change)), [])

    def test_side_view_requires_unambiguous_palm_and_separate_wrist_support(self):
        center = Anchor(120, 100, 64)
        def point(y, agrees=True):
            return dict(frame(), palms=(center, [(124, y, agrees)]))
        trace = [point(161), point(133), point(107), point(82), point(76, False)]
        self.assertEqual(kinds(trace), ["hand_up"])
        self.assertEqual(kinds(trace[::-1]), ["hand_down"])
        for bad in (frame(), dict(point(107), cut=True),
                    dict(frame(), palms=(center, [(124, 107, True), (130, 105, True)])),
                    dict(frame(), palms=(replace(center, x=280), [(124, 107, True)]))):
            self.assertEqual(kinds(trace[:2] + [bad] + trace[3:]), [])
        self.assertEqual(kinds([point(161, False), point(133, False)] + trace[2:]), [])
        self.assertEqual(kinds([dict(f, faces=[NEUTRAL, replace(NEUTRAL, x=300)]) for f in trace]), [])

    def test_cropped_hand_coordinates_are_projected_back_on_both_sides(self):
        from types import SimpleNamespace
        from unittest.mock import Mock
        rgb = np.zeros((400, 720, 3), np.uint8)
        def point(x):
            return SimpleNamespace(x=x/720, y=.5, visibility=1)
        for sign in (-1, 1):
            points = [point(360)] * 17
            points[0] = point(360 + sign * 45)
            points[11:13] = [point(335), point(385)]
            points[15] = point(360 + sign * 46)
            detector = Mock()
            detector.process.return_value.multi_hand_landmarks = [
                SimpleNamespace(landmark=[SimpleNamespace(x=.5, y=.5)] * 21)]
            center, hands = palm_samples(points, rgb, detector)
            self.assertAlmostEqual(center.span, 50)
            self.assertEqual(len(hands), 1)
            self.assertAlmostEqual(hands[0][0], 360 + sign * 46, delta=1)
            self.assertTrue(hands[0][2])

    def test_pixel_qc_rejects_exposure_changes_and_checks_each_person(self):
        still = np.full((220, 400), 60, np.uint8)
        self.assertFalse(changed_pixels(still, still + 30))
        a, b = NEUTRAL, replace(NEUTRAL, x=300)
        half = still.copy()
        half[60:90, 60:120] += 40
        both = half.copy()
        both[60:90, 260:320] += 40
        start = dict(frame(a, b), gray=still)
        end = dict(frame(replace(a, turn=.22), replace(b, turn=-.22)), gray=both)
        times = [125*i for i in range(6)]
        hint = dict(kind="face_each_other", region="pair", before=1, after=4)
        def verify(middle, last):
            return verify_motion([start]*3 + [middle, end, last], times, [hint])
        self.assertEqual(verify(dict(end, gray=half), end), [])
        self.assertEqual(verify(end, end), [dict(hint, earlier=True, later=True)])
        self.assertEqual(verify(end, dict(end, cut=True)), [dict(hint, earlier=True, later=False)])

    def test_motion_requires_consistency_and_is_grouped(self):
        for axis, positive, negative in [(0, "pan_left", "pan_right"), (1, "tilt_up", "tilt_down"), (2, "tighten", "widen")]:
            v = np.eye(3)[axis] * .02
            self.assertEqual(kinds([frame(motion=v)] * 28), [positive])
            self.assertEqual(kinds([frame(motion=-v)] * 7), [negative])
            self.assertEqual(kinds([frame(motion=v), frame(motion=-v)] * 3), [])

    def test_small_moving_foreground_cannot_imply_camera_motion(self):
        image = np.zeros((360, 640), np.uint8)
        image[100:200, 120:240] = np.random.default_rng(2).integers(0, 256, (100, 120), dtype=np.uint8)
        self.assertIsNone(background_motion(image, np.roll(image, 5, axis=1), []))

    def test_local_models_on_a_static_packaged_portrait(self):
        import cv2
        from mediapipe import solutions as mp
        from matplotlib import cbook
        from observe import observe, face_measures
        sample = cbook.get_sample_data("grace_hopper.jpg", asfileobj=False)
        rgb = cv2.cvtColor(cv2.imread(str(sample)), cv2.COLOR_BGR2RGB)
        with mp.face_mesh.FaceMesh(static_image_mode=True, min_detection_confidence=.65) as mesh:
            faces = mesh.process(rgb).multi_face_landmarks
            self.assertEqual(len(faces), 1)
            self.assertIsNotNone(face_measures(faces[0].landmark, rgb.shape[1], rgb.shape[0]))
        with mp.pose.Pose(static_image_mode=True, model_complexity=1) as model:
            self.assertIsNotNone(model.process(rgb).pose_landmarks)
        self.assertEqual(observe([rgb] * 4, [0, 125, 250, 375], [False] * 4), ([], None))


class ObjectEvidence(unittest.TestCase):
    def scene(self, positions, color=(0, 50, 240)):
        from object_motion import markers
        frames = []
        for i, x in enumerate(positions):
            rgb = np.zeros((400, 400, 3), np.uint8)
            if x:
                rgb[194:206, x-6:x+6] = color
            frames.append(dict(cut=False, markers=list(markers(rgb, i)), mouth=(.5, .5),
                               hands=[(.58, .52)]))
        return frames

    def detect(self, frames, hands=None):
        from object_motion import events
        return events(frames, [i * 150 for i in range(len(frames))], lambda i: hands[i] if hands else [])

    def test_marker_motion_and_reversal(self):
        for color in [(0, 80, 230), (50, 190, 40), (180, 40, 220)]:
            frames = self.scene([264, 240, 215, 209], color)
            self.assertEqual(self.detect(frames), [dict(kind="toward_mouth", before=0,
                                                         focus=2, after=3, gap=False)])
            reverse = self.detect(self.scene([209, 215, 240, 264], color))
            self.assertEqual(reverse[0]["kind"], "away_from_mouth")

    def test_bounded_occlusion_and_cuts(self):
        frames = self.scene([264, None, 240, 215, 209])
        self.assertTrue(self.detect(frames)[0]["gap"])
        frames[1]["cut"] = True
        self.assertEqual(self.detect(frames), [])
        self.assertEqual(self.detect(self.scene([264, None, None, 240, 215, 209])), [])
        self.assertEqual(self.detect(self.scene([264, 240, 215, None, 209])), [])

    def test_abstain_on_incidental_motion_and_competing_markers(self):
        frames = self.scene([264, 240, 215, 209])
        frames[1]["markers"] *= 2
        self.assertEqual(self.detect(frames), [])
        self.assertEqual(self.detect(self.scene([212] * 6)), [])
        self.assertEqual(self.detect(self.scene([264, 240, 215, 209], (180, 180, 180))), [])
        for changes in (dict(hands=[]), dict(mouth=None)):
            self.assertEqual(self.detect([dict(f, **changes) for f in self.scene([264, 240, 215, 209])]), [])

    def test_exchange_needs_overlap_and_visible_release(self):
        from object_motion import Marker
        frames = [dict(cut=False, markers=[
            Marker(i, 87, (.43+i*.025, .50), (.36+i*.025, .30, .14, .4), .04, True)])
                  for i in range(5)]
        a, b = (.4, .35), (.52, .65)
        hands = [[a], [a, b], [a, b], [(.30, .35), b], [b]]
        self.assertEqual(self.detect(frames, hands), [dict(kind="possible_handoff", before=0,
                                                         focus=2, after=4, gap=False)])
        for j, replacement in [(0, [a, b]), (1, [a]), (3, [b]), (3, [a, b]), (4, [])]:
            self.assertEqual(self.detect(frames, hands[:j] + [replacement] + hands[j+1:]), [])
        frames[2]["cut"] = True
        self.assertEqual(self.detect(frames, hands), [])


if __name__ == "__main__":
    unittest.main()
