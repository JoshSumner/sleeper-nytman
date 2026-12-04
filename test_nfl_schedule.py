import unittest

from datetime import datetime, timezone
from unittest.mock import patch

from nfl_schedule import (
    normalize_team,
    normalize_period,
    fetch_current_period,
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

        self.games = [
            {
                "game_id": "test-game-1",
                "home_team": "PHI",
                "away_team": "WAS",
                "kickoff": "2026-12-06T18:00:00+00:00",
                "game_state": "SCHEDULED",
                "source_status": "scheduled"
            }
        ]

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
                "season_type": "REG"
            }
        )

    def test_postseason_period(self):
        period = normalize_period({
            "season": "2026",
            "week": 1,
            "season_type": "post"
        })

        self.assertEqual(
            period,
            {
                "season": 2026,
                "week": 1,
                "season_type": "POST"
            }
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

    @patch("nfl_schedule.fetch_json")
    def test_fetch_current_period_uses_sleeper(self, mock_fetch):
        mock_fetch.return_value = self.state

        result = fetch_current_period()

        self.assertEqual(
            result,
            self.period
        )

        mock_fetch.assert_called_once_with(
            "https://api.sleeper.app/v1/state/nfl"
        )

    def test_team_calendars(self):
        now = datetime(
            2026, 12, 2, 23, 0,
            tzinfo=timezone.utc
        )

        teams = build_team_calendars(
            self.games,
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

    def test_unverified_game_suppresses_reporting_windows(self):
        self.games[0]["game_state"] = "UNVERIFIED"
        self.games[0]["source_status"] = "postponed"

        teams = build_team_calendars(
            self.games
        )

        for team in ("PHI", "WAS"):
            with self.subTest(team=team):
                self.assertEqual(
                    teams[team]["calendar_status"],
                    "UNVERIFIED"
                )

                self.assertEqual(
                    teams[team]["reports"],
                    []
                )

    @patch("nfl_schedule.get_shared_operational_schedule")
    def test_current_schedule(self, mock_reader):
        mock_reader.return_value = {
            **self.period,
            "schedule_source": "Sleeper",
            "games": self.games
        }

        result = get_current_schedule()

        self.assertEqual(result["season"], 2026)
        self.assertEqual(result["week"], 13)
        self.assertEqual(result["game_count"], 1)

        self.assertEqual(
            result["schedule_source"],
            "Sleeper"
        )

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

        self.assertNotIn(
            "WAS",
            result["teams_without_games"]
        )

        mock_reader.assert_called_once_with()

    @patch("nfl_schedule.get_shared_operational_schedule")
    def test_shared_schedule_failure(self, mock_reader):
        mock_reader.side_effect = RuntimeError(
            "Shared schedule unavailable"
        )

        with self.assertRaisesRegex(
            RuntimeError,
            "Shared schedule unavailable"
        ):
            get_current_schedule()
class SleeperBackendIntegrationTests(unittest.TestCase):

    def setUp(self):
        import os
        import copy
        import tempfile
        import json

        from pathlib import Path

        import nfl_schedule
        import nfl_sleeper_schedule_reader as reader
        import nfl_sleeper_schedule_bridge as bridge

        from test_nfl_sleeper_schedule_bridge import (
            fixtures,
            historical_snapshot
        )

        self.backend = nfl_schedule
        self.reader = reader
        self.copy = copy.deepcopy
        self.json = json

        payload = fixtures()

        self.previous = historical_snapshot(
            payload
        )

        with patch(
            "nfl_sleeper_schedule_bridge."
            "fetch_sleeper_schedule",
            return_value=payload
        ):
            self.collection = (
                bridge.get_validated_sleeper_schedule(
                    2026,
                    13,
                    "REG",
                    previous_snapshot=self.previous
                )
            )

        temporary = tempfile.TemporaryDirectory()

        self.addCleanup(temporary.cleanup)

        self.path = (
            Path(temporary.name)
            / "nfl_schedule_collection.json"
        )

        self.write_collection()

        reader_patcher = patch(
            "nfl_schedule.get_shared_operational_schedule",
            side_effect=self.read_collection
        )

        self.shared_reader = reader_patcher.start()

        self.addCleanup(reader_patcher.stop)

        network_patcher = patch(
            "nfl_schedule.fetch_json",
            side_effect=AssertionError(
                "Unexpected network request"
            )
        )

        self.network = network_patcher.start()

        self.addCleanup(network_patcher.stop)

    def write_collection(self):
        self.path.write_text(
            self.json.dumps(self.collection),
            encoding="utf-8"
        )

    def read_collection(self):
        return self.reader.get_shared_operational_schedule(
            self.path
        )

    def evaluate(self):
        return self.backend.get_current_schedule()

    def test_uses_shared_sleeper_schedule(self):
        result = self.evaluate()

        self.assertEqual(
            result["schedule_source"],
            "Sleeper"
        )

        self.shared_reader.assert_called_once_with()

    def test_preserves_reporting_period(self):
        result = self.evaluate()

        self.assertEqual(result["season"], 2026)
        self.assertEqual(result["week"], 13)
        self.assertEqual(result["season_type"], "REG")

    def test_preserves_backend_output_contract(self):
        result = self.evaluate()

        self.assertEqual(
            set(result),
            {
                "season",
                "week",
                "season_type",
                "generated_at",
                "schedule_source",
                "game_count",
                "scheduled_team_count",
                "teams_without_games",
                "games",
                "teams"
            }
        )

    def test_preserves_historical_operational_game_ids(self):
        result = self.evaluate()

        expected = {
            game["game_id"]
            for game in self.previous["games"]
        }

        actual = {
            game["game_id"]
            for game in result["games"]
        }

        self.assertEqual(actual, expected)

    def test_builds_calendars_for_all_scheduled_teams(self):
        result = self.evaluate()

        self.assertEqual(
            result["game_count"],
            16
        )

        self.assertEqual(
            result["scheduled_team_count"],
            32
        )

        self.assertEqual(
            len(result["teams"]),
            32
        )

    def test_preserves_team_opponents_and_game_references(self):
        result = self.evaluate()

        for game in result["games"]:
            home = result["teams"][
                game["home_team"]
            ]

            away = result["teams"][
                game["away_team"]
            ]

            self.assertEqual(
                home["opponent"],
                game["away_team"]
            )

            self.assertEqual(
                away["opponent"],
                game["home_team"]
            )

            self.assertEqual(
                home["game_id"],
                game["game_id"]
            )

            self.assertEqual(
                away["game_id"],
                game["game_id"]
            )

            self.assertTrue(home["home"])
            self.assertFalse(away["home"])

    def test_builds_sunday_practice_reporting_windows(self):
        result = self.evaluate()

        for team in result["teams"].values():
            self.assertEqual(
                [
                    report["day"]
                    for report in team["reports"]
                ],
                [
                    "wednesday",
                    "thursday",
                    "friday"
                ]
            )

    def test_builds_thursday_and_monday_reporting_windows(self):
        for kickoff, expected in [
            (
                "2026-12-04T01:15:00Z",
                ["monday", "tuesday", "wednesday"]
            ),
            (
                "2026-12-08T01:15:00Z",
                ["thursday", "friday", "saturday"]
            )
        ]:
            with self.subTest(kickoff=kickoff):
                schedule = self.read_collection()

                schedule["games"][0]["kickoff"] = kickoff

                with patch(
                    "nfl_schedule."
                    "get_shared_operational_schedule",
                    return_value=schedule
                ):
                    result = self.evaluate()

                game = schedule["games"][0]

                for name in [
                    game["home_team"],
                    game["away_team"]
                ]:
                    self.assertEqual(
                        [
                            report["day"]
                            for report in
                            result["teams"][name]["reports"]
                        ],
                        expected
                    )

    def test_identifies_bye_teams_dynamically(self):
        schedule = self.read_collection()

        removed = schedule["games"][:2]

        expected_byes = sorted({
            team
            for game in removed
            for team in [
                game["home_team"],
                game["away_team"]
            ]
        })

        schedule["games"] = schedule["games"][2:]

        schedule["game_count"] = 14
        schedule["scheduled_team_count"] = 28
        schedule["teams_without_games"] = expected_byes

        with patch(
            "nfl_schedule.get_shared_operational_schedule",
            return_value=schedule
        ):
            result = self.evaluate()

        self.assertEqual(
            result["game_count"],
            14
        )

        self.assertEqual(
            result["scheduled_team_count"],
            28
        )

        self.assertEqual(
            result["teams_without_games"],
            expected_byes
        )

        for team in expected_byes:
            self.assertNotIn(
                team,
                result["teams"]
            )

    def test_rejects_missing_shared_collection(self):
        self.path.unlink()

        with self.assertRaisesRegex(
            self.reader.SleeperScheduleReadError,
            "Shared Sleeper schedule is unavailable"
        ):
            self.evaluate()

        self.network.assert_not_called()

    def test_rejects_invalid_shared_collection(self):
        self.collection["valid"] = False

        self.write_collection()

        with self.assertRaisesRegex(
            self.reader.SleeperScheduleReadError,
            "has not passed validation"
        ):
            self.evaluate()

        self.network.assert_not_called()

    def test_legacy_provider_setting_cannot_activate_espn(self):
        import os

        for provider in ["ESPN", "Unknown"]:
            with self.subTest(provider=provider):
                with patch.dict(
                    os.environ,
                    {"NFL_SCHEDULE_PROVIDER": provider}
                ):
                    result = self.evaluate()

                    self.assertEqual(
                        result["schedule_source"],
                        "Sleeper"
                    )

        self.assertEqual(
            self.shared_reader.call_count,
            2
        )

        self.network.assert_not_called()
        
    def test_sleeper_path_makes_no_network_requests(self):
        with patch(
            "nfl_schedule.fetch_current_period",
            side_effect=AssertionError(
                "Unexpected State API request"
            )
        ) as state:
            self.evaluate()

        state.assert_not_called()
        self.network.assert_not_called()

    def test_does_not_fall_back_to_espn(self):
        with patch(
            "nfl_schedule.get_shared_operational_schedule",
            side_effect=self.reader.SleeperScheduleReadError(
                "Collection unavailable"
            )
        ):
            with patch(
                "nfl_schedule.fetch_current_period",
                side_effect=AssertionError(
                    "Unexpected State API request"
                )
            ) as state:
                with self.assertRaisesRegex(
                    self.reader.SleeperScheduleReadError,
                    "Collection unavailable"
                ):
                    self.evaluate()

        state.assert_not_called()
        self.network.assert_not_called()

        self.assertFalse(
            hasattr(self.backend, "schedule_url")
        )

        self.assertFalse(
            hasattr(self.backend, "parse_schedule")
        )

        self.assertFalse(
            hasattr(self.backend, "ESPN_SCOREBOARD_URL")
        )

    def test_preserves_shared_collection_file(self):
        original = self.path.read_bytes()

        first = self.evaluate()
        second = self.evaluate()

        self.assertEqual(
            first["games"],
            second["games"]
        )

        self.assertEqual(
            self.path.read_bytes(),
            original
        )

        self.network.assert_not_called()


if __name__ == "__main__":
    unittest.main()
