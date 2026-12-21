"""The temporal retry asks for pixels only after an unresolved withdrawal."""
from contextlib import redirect_stderr
from dataclasses import replace
from io import BytesIO, StringIO
from unittest import TestCase
from unittest.mock import Mock, patch

from observe import read_burst
from person_props import confirms_burst, reinspect
from test_adaptive_review import cycle
from vessel_review import BOTTLE, CUP


class TemporalChecks(TestCase):
    def setUp(self):
        self.track = cycle()
        self.center = self.track[11]
        self.clock = [i*150 for i in self.track]
        self.frames = [(1617, "left"), (1683, "right")]

    def confirm(self, measure=None, rotated=None, frames=None, deadline=float("inf")):
        return confirms_burst(self.center, self.clock[10:13], BOTTLE,
                              self.frames if frames is None else frames,
                              measure or (lambda _: self.center),
                              rotated or (lambda *_: True), deadline)

    def test_straddles_original_sample_with_two_real_matches(self):
        self.assertTrue(self.confirm())
        for frames in ([], self.frames[:1], self.frames[::-1], [(1600, "a"), (1630, "b")],
                       [(1650, "a"), (1680, "b")], [(1499, "a"), (1680, "b")]):
            self.assertFalse(self.confirm(frames=frames))
        for match in ("left", "right"):
            self.assertFalse(self.confirm(rotated=lambda img, *_: img == match))

    def test_both_frames_must_keep_the_same_person_grip_and_feature(self):
        g = self.center
        for bad in (False, None, replace(g, anchor=CUP), replace(g, mouth=(.8, .4)),
                    replace(g, palm=(.62, .49)), replace(g, patches=()),
                    replace(g, patches=g.patches * 2)):
            self.assertFalse(self.confirm(measure=lambda image: g if image == "left" else bad))

    def test_deadline_covers_inference(self):
        with patch("person_props.time.monotonic", side_effect=[0, .1, 6]):
            self.assertFalse(self.confirm(deadline=5))

    def test_one_request_after_failed_angles_preserves_original_indices(self):
        def retry(track, rotated, temporal):
            return reinspect(track, self.clock, {"after": 5}, lambda *_: None, rotated,
                             dict(rotations=0, handChecks=0), temporal)
        yes = Mock(return_value=True)
        no = Mock(return_value=False)
        known = retry(self.track, yes, no)
        self.assertEqual(known["kind"], "away_from_mouth")
        no.assert_not_called()
        burst = Mock(return_value=True)
        self.assertEqual(retry(self.track, no, burst), known)
        burst.assert_called_once()
        self.assertEqual(burst.call_args.args[1], BOTTLE)
        self.assertTrue(known["gap"])
        self.assertIsNone(retry(self.track, no, lambda *_: False))
        for track in ({**self.track, 9: False}, {i: replace(g, patches=()) for i, g in self.track.items()}):
            self.assertIsNone(retry(track, no, burst))
        burst.assert_called_once()

    def test_pipe_is_bounded_to_two_new_source_times_and_exact_rgb_bytes(self):
        def read(data):
            with redirect_stderr(StringIO()) as signals:
                result = read_burst(1, [0, 150, 300], (1, 1, 3), BytesIO(data))
            self.assertEqual(signals.getvalue(), "prop-burst=1\n")
            return result
        views = read(b'[117,183]\nabcdef')
        self.assertEqual([(t, img.tobytes()) for t, img in views], [(117, b"abc"), (183, b"def")])
        for invalid in (b'[]', b'[150,183]', b'[117,117]', b'[10,183]', b'[117,121,183]',
                        b'[117,130]', b'[117,"183"]', b'[true,183]'):
            self.assertEqual(read(invalid+b'\n'), [])
        with self.assertRaises(ValueError):
            read(b'[117,183]\nabc')
