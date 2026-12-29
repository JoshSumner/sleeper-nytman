import contextlib
import io
import pathlib
import re
import unittest
from unittest import mock

import nfl_season_gate as gate


class SeasonGate(unittest.TestCase):
    def test_rests_only_when_sleeper_clearly_says_so(self):
        for kind in ("post", "off", "pre", " POST "):
            self.assertFalse(gate.is_live({"season": "2026", "season_type": kind, "week": 1}), kind)
        for state in ({"season_type": "regular", "week": 18}, {"season_type": "summer"}, {"season_type": None}, {}, None, []):
            self.assertTrue(gate.is_live(state), state)

    def test_an_unreadable_answer_keeps_the_jobs_running(self):
        for answer, expected in (({"season_type": "off"}, "live=false\n"), (OSError("down"), "live=true\n")):
            out = io.StringIO()
            with mock.patch.object(gate.nfl_schedule, "fetch_json", side_effect=[answer]), \
                    contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
                gate.main()
            self.assertEqual(out.getvalue(), expected)

    def test_every_live_step_waits_for_the_gate(self):
        text = (pathlib.Path(__file__).parent / ".github/workflows/test-nfl-reporting-calendar.yml").read_text(encoding="utf-8")
        job = text.split("\n  test-reporting-calendar:\n")[1].split("\n  feature-live-acceptance:\n")[0]
        steps = re.split(r"\n      - name: ", job)
        for script in ("retrieve_nfl_sleeper_schedule_assets.py \\", "python -u collect_nfl_sleeper_schedule.py", "python nfl_schedule.py",
                       "python discover_nfl_injury_sources.py", "python diagnose_nfl", "python capture_nfl_report_evidence.py",
                       "build_nfl_injury_staging.js\",", "nfl-publication"):
            for step in steps:
                if script in step:
                    self.assertIn("if: needs.season.outputs.live == 'true' && ", step, script)
        self.assertIn("python nfl_schedule.py", job)


if __name__ == "__main__":
    unittest.main()
