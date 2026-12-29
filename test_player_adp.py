import json
import pathlib
import tempfile
import unittest
from unittest import mock

import collect_market_trades as collect
import collect_player_adp as adp

NOW = 1799000000              # 2027-01-03


def projections(count=150):
    return {str(i): {"adp_dynasty_2qb": i + .04, "adp_2qb": 999, "adp_ppr": 999.0} for i in range(1, count + 1)}


class DraftPositions(unittest.TestCase):
    def test_the_season_whose_drafts_are_held(self):
        self.assertEqual(adp.season_of({"season": "2026", "league_season": "2026", "league_create_season": "2027"}), "2027")
        self.assertEqual(adp.season_of({"season": "2027", "league_create_season": None}), "2027")

    def test_no_position_is_left_out_not_saved_as_999(self):
        raw = {"a": {"adp_ppr": 12.34}, "b": {"adp_ppr": 999}, "c": {}, "d": None, "e": {"adp_ppr": 401}, "f": {"adp_ppr": 0},
               "g": {"adp_ppr": "7"}, "h": {"adp_ppr": True}, "i": {"adp_ppr": 1}, "j": {"adp_ppr": float("nan")}}
        self.assertEqual(adp.positions(raw, "adp_ppr"), {"i": 1, "a": 12.3})

    def test_a_line_names_only_formats_with_positions(self):
        line = adp.day_line(projections(), "2027", NOW)
        self.assertEqual([line["date"], line["season"], list(line["values"])], ["2027-01-03", "2027", ["adp_dynasty_2qb"]])
        for broken in (None, [], {}, projections(99)):
            with self.assertRaises(RuntimeError):
                adp.day_line(broken, "2027", NOW)

    def test_a_night_adds_a_day_and_a_bad_night_changes_nothing(self):
        answers = {"/state/nfl": {"season": "2026", "league_create_season": "2027"}, "/projections/nfl/regular/2027": projections()}

        class Api:
            def get(self, path):
                return answers.get(path)
        with tempfile.TemporaryDirectory() as folder, mock.patch("sys.argv", ["adp", "--dir", folder]), mock.patch("builtins.print"), \
                mock.patch.object(collect, "Sleeper", Api), mock.patch.object(adp.time, "time", return_value=NOW) as clock:
            path = pathlib.Path(folder) / adp.HISTORY
            adp.main()
            adp.main()        # the same day again
            clock.return_value = NOW + 86400
            adp.main()
            self.assertEqual([day["date"] for day in collect.read_history(path)], ["2027-01-03", "2027-01-04"])
            saved = path.read_text()
            for missing in ("/projections/nfl/regular/2027", "/state/nfl"):
                answers.pop(missing)
                with self.assertRaises(RuntimeError):
                    adp.main()
            self.assertEqual(path.read_text(), saved)

    def test_saved_history(self):
        path = pathlib.Path(__file__).with_name(adp.HISTORY)
        for day in collect.read_history(path):
            self.assertRegex(day["date"], r"^\d{4}-\d\d-\d\d$")
            self.assertGreaterEqual(len(day["values"][adp.FORMATS[0]]), adp.MIN_PLAYERS)
            for name, found in day["values"].items():
                self.assertIn(name, adp.FORMATS)
                self.assertTrue(all(0 < value <= adp.LAST for value in found.values()))
        self.assertNotIn("999", json.dumps([list(found.values()) for found in day["values"].values()]))


if __name__ == "__main__":
    unittest.main()
