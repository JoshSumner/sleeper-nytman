import copy
import unittest

from datetime import datetime, timezone
from unittest.mock import patch

from nfl_schedule import (
    normalize_team,
    normalize_period,
    schedule_url,
    parse_schedule,
    build_team_calendars,
    get_current_schedule,
)


class TestNFLSchedule(unittest.TestCase):

    def setUp(self):
        self.state = {
            "season": "2026",
            "week": 13,
            "season_type": "regular"
        }

        self.period = normalize_period(
            self.state
        )

        self.event = {
            "id": "test-game-1",
            "date": "2026-12-06T18:00:00Z",
            "season": {
                "year": 2026,
                "type": 2
            },
            "week": {
                "number": 13
            },
            "competitions": [{
                "competitors": [
                    {
                        "homeAway": "home",
                        "team": {
                            "abbreviation": "PHI"
                        }
                    },
                    {
                        "homeAway": "away",
                        "team": {
                            "abbreviation": "WSH"
                        }
                    }
                ]
            }],
            "status": {
                "type": {
                    "state": "pre",
                    "completed": False,
                    "name": "STATUS_SCHEDULED"
                }
            }
        }

        self.data = {
            "events": [self.event]
        }

    def test_normalize_team_aliases(self):
        cases = {
            "WSH": "WAS",
            "JAC": "JAX",
            "LA": "LAR",
            "phi": "PHI"
        }

        for raw, expected in cases.items():
            with self.subTest(team=raw):
                self.assertEqual(
                    normalize_team(raw),
                    expected
                )

    def test_regular_season_period(self):
        self.assertEqual(
            self.period,
            {
                "season": 2026,
                "week": 13,
                "season_type": "REG",
                "espn_season_type": 2
            }
        )

    def test_postseason_period(self):
        period = normalize_period({
            "season": "2026",
            "week": 1,
            "season_type": "post"
        })

        self.assertEqual(
            period["season_type"], "POST"
        )

        self.assertEqual(
            period["espn_season_type"], 3
        )

    def test_invalid_period(self):
        cases = [
            {},
            {
                "season": "2026",
                "week": 0,
                "season_type": "regular"
            },
            {
                "season": "2026",
                "week": 19,
                "season_type": "regular"
            },
            {
                "season": "2026",
                "week": 13,
                "season_type": "offseason"
            }
        ]

        for state in cases:
            with self.subTest(state=state):
                with self.assertRaises(ValueError):
                    normalize_period(state)

    def test_schedule_url(self):
        url = schedule_url(self.period)

        self.assertIn("dates=2026", url)
        self.assertIn("seasontype=2", url)
        self.assertIn("week=13", url)

    def test_valid_schedule(self):
        games = parse_schedule(
            self.data,
            self.period
        )

        self.assertEqual(len(games), 1)

        game = games[0]

        self.assertEqual(
            game["home_team"], "PHI"
        )

        self.assertEqual(
            game["away_team"], "WAS"
        )

        self.assertEqual(
            game["game_state"], "SCHEDULED"
        )

    def test_wrong_reporting_week(self):
        self.event["week"]["number"] = 12

        with self.assertRaises(ValueError):
            parse_schedule(
                self.data,
                self.period
            )

    def test_wrong_reporting_season(self):
        self.event["season"]["year"] = 2025

        with self.assertRaises(ValueError):
            parse_schedule(
                self.data,
                self.period
            )

    def test_wrong_season_type(self):
        self.event["season"]["type"] = 3

        with self.assertRaises(ValueError):
            parse_schedule(
                self.data,
                self.period
            )

    def test_empty_schedule(self):
        with self.assertRaises(ValueError):
            parse_schedule(
                {"events": []},
                self.period
            )

    def test_duplicate_game(self):
        self.data["events"].append(
            copy.deepcopy(self.event)
        )

        with self.assertRaises(ValueError):
            parse_schedule(
                self.data,
                self.period
            )

    def test_duplicate_team(self):
        second = copy.deepcopy(self.event)
        second["id"] = "test-game-2"

        second["competitions"][0][
            "competitors"
        ][1]["team"]["abbreviation"] = "DAL"

        self.data["events"].append(second)

        with self.assertRaises(ValueError):
            parse_schedule(
                self.data,
                self.period
            )

    def test_unknown_team(self):
        self.event["competitions"][0][
            "competitors"
        ][0]["team"]["abbreviation"] = "XYZ"

        with self.assertRaises(ValueError):
            parse_schedule(
                self.data,
                self.period
            )

    def test_invalid_kickoff(self):
        self.event["date"] = "invalid"

        with self.assertRaises(ValueError):
            parse_schedule(
                self.data,
                self.period
            )

    def test_team_calendars(self):
        games = parse_schedule(
            self.data,
            self.period
        )

        now = datetime(
            2026, 12, 2, 23, 0,
            tzinfo=timezone.utc
        )

        teams = build_team_calendars(
            games,
            now=now
        )

        self.assertEqual(
            set(teams), {"PHI", "WAS"}
        )

        self.assertEqual(
            teams["PHI"]["opponent"], "WAS"
        )

        self.assertEqual(
            teams["WAS"]["opponent"], "PHI"
        )

        self.assertEqual(
            [
                report["day"]
                for report in teams["PHI"]["reports"]
            ],
            ["wednesday", "thursday", "friday"]
        )

        self.assertEqual(
            [
                report["window_status"]
                for report in teams["PHI"]["reports"]
            ],
            ["DUE", "UPCOMING", "UPCOMING"]
        )

    def test_postponed_game(self):
        self.event["status"]["type"][
            "name"
        ] = "STATUS_POSTPONED"

        games = parse_schedule(
            self.data,
            self.period
        )

        teams = build_team_calendars(games)

        self.assertEqual(
            teams["PHI"]["calendar_status"],
            "UNVERIFIED"
        )

        self.assertEqual(
            teams["PHI"]["reports"], []
        )

    @patch("nfl_schedule.fetch_json")
    def test_current_schedule(self, mock_fetch):
        mock_fetch.side_effect = [
            self.state,
            self.data
        ]

        result = get_current_schedule()

        self.assertEqual(result["season"], 2026)
        self.assertEqual(result["week"], 13)
        self.assertEqual(result["game_count"], 1)

        self.assertEqual(
            result["scheduled_team_count"], 2
        )

        self.assertEqual(
            len(result["teams_without_games"]),
            30
        )

        self.assertNotIn(
            "PHI",
            result["teams_without_games"]
        )

        self.assertEqual(
            mock_fetch.call_count, 2
        )

    @patch("nfl_schedule.fetch_json")
    def test_api_failure(self, mock_fetch):
        mock_fetch.side_effect = RuntimeError(
            "Source unavailable"
        )

        with self.assertRaises(RuntimeError):
            get_current_schedule()


if __name__ == "__main__":
    unittest.main()
