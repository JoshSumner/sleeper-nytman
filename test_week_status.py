import json
import pathlib
import tempfile
import unittest
from unittest import mock

import collect_week_status as ws


def row(player, week, status="ACT", team="PHI", code="A01", sleeper=True, **more):
    return {"gsis_id": f"g{player}", "sleeper_id": player if sleeper else "", "rotowire_id": "", "week": str(week), "game_type": "REG",
            "team": team, "status": status, "status_description_abbr": code, **more}


def report(player, week, status="Out"):
    return {"gsis_id": f"g{player}", "week": str(week), "game_type": "REG", "report_status": status}


def game(week, home="PHI", away="LAR", status="complete"):
    return {"week": week, "home": home, "away": away, "status": status}


# Week 1: PHI-LAR and DAL-NYG; Week 2: DAL and NYG only; Week 3 not played.
SCHEDULE = [game(1), game(1, "DAL", "NYG"), game(2, "DAL", "NYG"), game(3, status="pre_game")]
# One inactive player for each team that plays.
INACTIVE = [row(f"x{w}{t}", w, "INA", t) for w, teams in ((1, ("PHI", "LA", "DAL", "NYG")), (2, ("DAL", "NYG"))) for t in teams]
REPORTS = [report("xx", 1), report("xx", 2)]


class WeekStatus(unittest.TestCase):
    def build(self, rows, injuries=(), stats=None, schedule=SCHEDULE, live=True, directory=(), inactive=INACTIVE):
        rows = inactive + rows
        known = {r["sleeper_id"]: {} for r in rows if r["sleeper_id"]} | dict(directory)
        with mock.patch.object(ws, "MIN_PLAYED", 0):
            return ws.build("2026", schedule, rows, REPORTS + list(injuries), lambda week: (stats or {}).get(week, {}), known, live)

    def test_a_letter_for_every_reason(self):
        result = self.build([
            row("1", 1), row("1", 2, team="DAL"), row("2", 1), row("3", 1, "INA"), row("4", 1, "INA"), row("5", 1, "INA"),
            row("6", 1, "RES", code="R01"), row("6", 2, "RES", "DAL", "R04"), row("7", 1, "DEV"), row("7", 2, "CUT"), row("8", 2, team="DAL"),
            row("9", 1, "CUT"), row("10", 1, "NEW"), row("11", 1), row("11", 2, team="DAL")],
            [report("3", 1), report("4", 1, "Questionable"), report("3", 2), report("11", 1, "Doubtful"), report("11", 2, "")])
        self.assertEqual({player: weeks for player, weeks in result["players"].items() if player.isdigit()},
                         {"1": "AA", "2": "AB", "3": "OB", "4": "LB", "5": "LB", "6": "IU", "7": "PN", "8": "NA", "9": "NN", "10": "?B", "11": "QA"})
        self.assertEqual([result["players"][team] for team in ("PHI", "LAR", "DAL")], ["AB", "AB", "AA"])
        self.assertEqual((result["season"], result["through"]), (2026, 2))

    def test_who_played_could_play_whatever_the_roster_says_later(self):
        # Hurt in the game and put on injured reserve; "active" in Sleeper is no game played.
        stats = {1: {"1": {"gp": 1}, "2": {"gms_active": 1}, "3": {"st_snp": 4}}}
        players = self.build([row("1", 1, "RES", code="R01"), row("2", 1, "RES", code="R01"), row("3", 1, "DEV")], stats=stats)["players"]
        self.assertEqual([players[i][0] for i in "123"], ["A", "I", "A"])

    def test_a_week_counts_only_when_it_is_complete(self):
        self.assertEqual(self.build([])["through"], 2)
        # One game left, no inactives of one team yet, or no injury report yet.
        self.assertEqual(self.build([], schedule=SCHEDULE[:2] + [game(2, "DAL", "NYG", "in_game")])["through"], 1)
        self.assertEqual(self.build([], inactive=INACTIVE[:-1])["through"], 1)
        self.assertIsNone(self.build([], inactive=INACTIVE[1:]))
        with mock.patch(f"{__name__}.REPORTS", REPORTS[:1]):
            self.assertEqual(self.build([])["through"], 1)
        with self.assertRaises(RuntimeError):
            ws.build("2026", SCHEDULE, INACTIVE, REPORTS, lambda week: None, {}, True)

    def test_players_without_a_sleeper_id_are_matched_only_when_it_is_certain(self):
        rows = [row("1", 1, "DEV", sleeper=False, rotowire_id="55"), row("2", 1, "DEV", sleeper=False, rotowire_id="66"), row("3", 1, "DEV", sleeper=False)]
        directory = {"a": {"rotowire_id": 55}, "b": {"rotowire_id": 66}, "c": {"rotowire_id": 66}, "d": {}}
        self.assertEqual({i for i in self.build(rows, directory=directory)["players"] if i in "abcd"}, {"a"})
        # Known from games only: the other weeks stay unknown.
        self.assertEqual(self.build([], directory=directory, stats={2: {"d": {"gp": 1}}})["players"]["d"], "?A")

    def test_the_practice_squads_of_today_only_while_the_season_is_on(self):
        rows = [row("1", 1, "DEV"), row("2", 1, "DEV"), row("2", 3), row("3", 3, "DEV")]
        self.assertEqual(self.build(rows)["squad"], ["3"])
        self.assertEqual(self.build(rows, live=False)["squad"], [])

    def test_a_practice_squad_player_who_is_called_up_every_week_is_left_out(self):
        # Played Week 1, then on bye; the other one was not called up.
        rows = [row(i, w, "DEV") for i in "12" for w in (1, 3)]
        result = self.build(rows, stats={1: {"1": {"gp": 1}}})
        self.assertEqual([result["players"]["1"], result["squad"]], ["AB", ["2"]])

    def test_the_file_is_kept_outside_the_season_and_never_goes_back(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch("sys.argv", ["ws", "--dir", folder]), mock.patch("builtins.print"):
            path = pathlib.Path(folder) / ws.FILE
            old = json.dumps({"season": 2026, "through": 9})
            path.write_text(old)
            state = {"season_type": "off", "season": "2027"}
            with mock.patch.object(ws, "get_json", return_value=state), mock.patch.object(ws, "get_rows", return_value=None) as rows:
                ws.main()
                rows.assert_not_called()
                state["season_type"] = "regular"      # no roster file yet
                ws.main()
                self.assertEqual(path.read_text(), old)
                rows.return_value = [1]
                with mock.patch.object(ws, "build", return_value={"season": 2026, "through": 8, "players": {}}), self.assertRaises(RuntimeError):
                    ws.main()
                self.assertEqual(path.read_text(), old)
                with mock.patch.object(ws, "build", return_value={"season": 2026, "through": 10, "players": {"1": "A"}}):
                    ws.main()
                self.assertEqual(json.loads(path.read_text())["through"], 10)

    def test_every_reserve_list_has_its_letter(self):
        codes = {"1": "R01", "2": "R48", "3": "R04", "4": "R05", "5": "R27", "6": "R49", "7": "R06", "8": ""}
        players = self.build([row(i, 1, "RES", code=code) for i, code in codes.items()])["players"]
        self.assertEqual("".join(players[i][0] for i in codes), "IIUUUURR")

    def test_a_season_that_is_over_needs_no_inactives_of_every_team(self):
        with mock.patch.object(ws, "MIN_PLAYED", 0):
            result = ws.build("2022", SCHEDULE[:3], INACTIVE[1:] + [row("1", 1)], [], lambda week: {}, {"1": {}}, False, True)
        self.assertEqual((result["through"], result["players"]["1"], result["squad"]), (2, "AB", []))

    def test_last_season_stays_under_its_year_when_the_new_one_has_its_first_week(self):
        directory = {"1": {"position": "WR"}, "2": {"position": "LB"}, "3": {"position": "CB", "fantasy_positions": ["CB", "WR"]}, "PHI": {"position": "DEF"}}
        old = {"schemaVersion": 1, "season": 2026, "through": 18, "source": "x", "squad": ["1"], "players": {"1": "A", "2": "A", "3": "I", "PHI": "B", "9": "A"}}
        new = {"schemaVersion": 1, "season": 2027, "through": 1, "source": "x", "squad": [], "players": {"1": "I"}}
        answers = lambda url: {"season_type": "regular", "season": "2027"} if url.endswith("state/nfl") else directory
        with tempfile.TemporaryDirectory() as folder, mock.patch("sys.argv", ["ws", "--dir", folder]), mock.patch("builtins.print"), \
                mock.patch.object(ws, "get_json", side_effect=answers), mock.patch.object(ws, "get_rows", return_value=[1]):
            path, kept = pathlib.Path(folder) / ws.FILE, pathlib.Path(folder) / "player_week_status_2026.json"
            path.write_text(json.dumps(old))
            with mock.patch.object(ws, "build", return_value=None):
                ws.main()
            self.assertFalse(kept.exists())
            with mock.patch.object(ws, "build", return_value=new):
                ws.main()
                ws.main()
            self.assertEqual(json.loads(path.read_text()), new)
            self.assertEqual(json.loads(kept.read_text()), {**old, "squad": [], "players": {"1": "A", "3": "I", "PHI": "B"}})

    def test_an_old_season_has_reports_without_gzip(self):
        with mock.patch.object(ws, "fetch", side_effect=lambda url: None if url.endswith(".gz") else b"week,team\n1,PHI\n"):
            self.assertEqual(ws.get_rows("injuries", "injuries_2022"), [{"week": "1", "team": "PHI"}])
        with mock.patch.object(ws, "fetch", return_value=None):
            self.assertIsNone(ws.get_rows("injuries", "injuries_2030"))


if __name__ == "__main__":
    unittest.main()
