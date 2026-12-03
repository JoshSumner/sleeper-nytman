import copy
import json
import unittest

from unittest.mock import patch

from discover_nfl_injury_sources import (
    DIRECTORY,
    validate_directory,
    load_directory,
    build_source_candidates,
    discover_current_sources,
)


class TestNFLInjurySourceDiscovery(unittest.TestCase):

    def setUp(self):
        self.directory = load_directory()

        self.schedule = {
            "season": 2026,
            "week": 13,
            "season_type": "REG",
            "games": [{
                "game_id": "test-game-1",
                "home_team": "ARI",
                "away_team": "PHI",
                "kickoff":
                    "2026-12-06T16:05:00-05:00",
                "game_state": "SCHEDULED"
            }]
        }

    def test_directory_contains_all_teams(self):
        self.assertEqual(
            len(self.directory), 32
        )

    def test_missing_team_rejected(self):
        data = json.loads(
            DIRECTORY.read_text(encoding="utf-8")
        )

        del data["teams"]["PHI"]

        with self.assertRaises(ValueError):
            validate_directory(data)

    def test_invalid_domain_rejected(self):
        data = json.loads(
            DIRECTORY.read_text(encoding="utf-8")
        )

        data["teams"]["PHI"]["domain"] = (
            "http://example.com"
        )

        with self.assertRaises(ValueError):
            validate_directory(data)

    def test_duplicate_domain_rejected(self):
        data = json.loads(
            DIRECTORY.read_text(encoding="utf-8")
        )

        data["teams"]["PHI"]["domain"] = (
            data["teams"]["ARI"]["domain"]
        )

        with self.assertRaises(ValueError):
            validate_directory(data)

    def test_matchup_candidate_count(self):
        result = build_source_candidates(
            self.schedule,
            self.directory
        )

        self.assertEqual(
            result["matchup_count"], 1
        )

        self.assertEqual(
            result["candidate_count"], 6
        )

    def test_candidates_use_both_teams(self):
        result = build_source_candidates(
            self.schedule,
            self.directory
        )

        candidates = result["matchups"][0][
            "candidates"
        ]

        self.assertEqual(
            {
                item["host_team"]
                for item in candidates
            },
            {"ARI", "PHI"}
        )

    def test_candidates_remain_unverified(self):
        result = build_source_candidates(
            self.schedule,
            self.directory
        )

        self.assertEqual(
            result["discovery_status"],
            "CANDIDATES_ONLY"
        )

        for item in result["matchups"][0][
            "candidates"
        ]:
            self.assertEqual(
                item["verification_status"],
                "UNVERIFIED"
            )

    def test_candidate_priority(self):
        result = build_source_candidates(
            self.schedule,
            self.directory
        )

        candidates = result["matchups"][0][
            "candidates"
        ]

        self.assertEqual(
            [
                item["priority"]
                for item in candidates
            ],
            [1, 1, 2, 2, 3, 3]
        )

    def test_week_rollover(self):
        self.schedule["week"] = 14

        result = build_source_candidates(
            self.schedule,
            self.directory
        )

        candidates = result["matchups"][0][
            "candidates"
        ]

        explicit = [
            item["url"]
            for item in candidates
            if item["source_type"]
                == "EXPLICIT_WEEK_PAGE"
        ]

        self.assertEqual(len(explicit), 2)

        self.assertTrue(
            all(
                url.endswith("/REG-14")
                for url in explicit
            )
        )

    def test_opponent_change(self):
        self.schedule["games"][0][
            "away_team"
        ] = "DAL"

        result = build_source_candidates(
            self.schedule,
            self.directory
        )

        candidates = result["matchups"][0][
            "candidates"
        ]

        self.assertEqual(
            {
                item["host_team"]
                for item in candidates
            },
            {"ARI", "DAL"}
        )

    def test_postseason_candidates(self):
        self.schedule["season_type"] = "POST"
        self.schedule["week"] = 1

        result = build_source_candidates(
            self.schedule,
            self.directory
        )

        candidates = result["matchups"][0][
            "candidates"
        ]

        explicit = [
            item["url"]
            for item in candidates
            if item["source_type"]
                == "EXPLICIT_WEEK_PAGE"
        ]

        self.assertTrue(
            all(
                url.endswith("/POST-1")
                for url in explicit
            )
        )

    def test_new_season(self):
        self.schedule["season"] = 2027
        self.schedule["week"] = 1

        result = build_source_candidates(
            self.schedule,
            self.directory
        )

        self.assertEqual(result["season"], 2027)
        self.assertEqual(result["week"], 1)

    def test_teams_without_games(self):
        result = build_source_candidates(
            self.schedule,
            self.directory
        )

        self.assertEqual(
            len(result["teams_without_games"]),
            30
        )

        self.assertNotIn(
            "PHI",
            result["teams_without_games"]
        )

    def test_unverified_game_skipped(self):
        self.schedule["games"][0][
            "game_state"
        ] = "UNVERIFIED"

        result = build_source_candidates(
            self.schedule,
            self.directory
        )

        self.assertEqual(
            result["candidate_count"], 0
        )

        self.assertEqual(
            len(result["skipped_games"]), 1
        )

    def test_duplicate_game_rejected(self):
        self.schedule["games"].append(
            copy.deepcopy(
                self.schedule["games"][0]
            )
        )

        with self.assertRaises(ValueError):
            build_source_candidates(
                self.schedule,
                self.directory
            )

    def test_unknown_team_rejected(self):
        self.schedule["games"][0][
            "away_team"
        ] = "XYZ"

        with self.assertRaises(ValueError):
            build_source_candidates(
                self.schedule,
                self.directory
            )

    def test_empty_schedule_rejected(self):
        self.schedule["games"] = []

        with self.assertRaises(ValueError):
            build_source_candidates(
                self.schedule,
                self.directory
            )

    @patch(
        "discover_nfl_injury_sources."
        "get_current_schedule"
    )
    def test_current_source_discovery(
        self, mock_schedule
    ):
        mock_schedule.return_value = (
            self.schedule
        )

        result = discover_current_sources()

        self.assertEqual(result["season"], 2026)
        self.assertEqual(result["week"], 13)

        self.assertEqual(
            result["candidate_count"], 6
        )

        mock_schedule.assert_called_once()


if __name__ == "__main__":
    unittest.main()
