#!/usr/bin/env python3
"""Regression tests for the shared Sleeper schedule reader."""

import copy
import json
import tempfile
import unittest

from pathlib import Path
from unittest.mock import patch

import nfl_sleeper_schedule_reader as reader
import nfl_sleeper_schedule_bridge as bridge

from test_nfl_sleeper_schedule_bridge import (
    fixtures,
    historical_snapshot
)


PERIOD = {
    "season": 2026,
    "week": 13,
    "season_type": "REG"
}


class SharedScheduleReaderTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        payload = fixtures()

        cls.previous = historical_snapshot(
            payload
        )

        with patch(
            "nfl_sleeper_schedule_bridge."
            "fetch_sleeper_schedule",
            return_value=payload
        ):
            cls.valid_collection = (
                bridge.get_validated_sleeper_schedule(
                    2026,
                    13,
                    "REG",
                    previous_snapshot=cls.previous
                )
            )

    def setUp(self):
        self.collection = copy.deepcopy(
            self.valid_collection
        )

        temporary = tempfile.TemporaryDirectory()

        self.addCleanup(temporary.cleanup)

        self.path = (
            Path(temporary.name)
            / "nfl_schedule_collection.json"
        )

    def write_collection(self):
        self.path.write_text(
            json.dumps(self.collection),
            encoding="utf-8"
        )

    def read(self, expected_period=PERIOD):
        self.write_collection()

        return reader.get_shared_operational_schedule(
            self.path,
            expected_period=expected_period
        )

    def assert_rejected(self, message):
        with self.assertRaisesRegex(
            reader.SleeperScheduleReadError,
            message
        ):
            self.read()

    def test_loads_valid_collection(self):
        self.write_collection()

        result = reader.load_schedule_collection(
            self.path
        )

        self.assertEqual(
            result,
            self.collection
        )

    def test_rejects_missing_collection_file(self):
        with self.assertRaisesRegex(
            reader.SleeperScheduleReadError,
            "Shared Sleeper schedule is unavailable"
        ):
            reader.load_schedule_collection(
                self.path
            )

    def test_rejects_malformed_json(self):
        self.path.write_text(
            "not valid JSON",
            encoding="utf-8"
        )

        with self.assertRaisesRegex(
            reader.SleeperScheduleReadError,
            "Unable to read shared Sleeper schedule"
        ):
            reader.load_schedule_collection(
                self.path
            )

    def test_rejects_nonobject_collection(self):
        self.collection = []

        self.assert_rejected(
            "Schedule collection must be a JSON object"
        )

    def test_rejects_unvalidated_collection(self):
        self.collection["valid"] = False

        self.assert_rejected(
            "has not passed validation"
        )

    def test_rejects_collection_containing_errors(self):
        self.collection["error_count"] = 1

        self.collection["errors"] = [
            {"code": "EXAMPLE_ERROR"}
        ]

        self.assert_rejected(
            "has not passed validation"
        )

    def test_rejects_missing_collection_sections(self):
        for field in [
            "schedule",
            "enrichment",
            "diagnostics",
            "collection",
            "transition",
            "consistency"
        ]:
            with self.subTest(field=field):
                self.collection = copy.deepcopy(
                    self.valid_collection
                )

                del self.collection[field]

                self.assert_rejected(
                    f"missing valid {field}"
                )

    def test_rejects_missing_identity_mappings(self):
        del self.collection["identities"]

        self.assert_rejected(
            "missing identity mappings"
        )

    def test_returns_existing_backend_schedule_contract(self):
        result = self.read()

        self.assertEqual(
            set(result),
            {
                "season",
                "week",
                "season_type",
                "schedule_source",
                "game_count",
                "scheduled_team_count",
                "teams_without_games",
                "games"
            }
        )

        self.assertEqual(
            result["schedule_source"],
            "Sleeper"
        )

        self.assertEqual(
            result["game_count"],
            16
        )

        self.assertEqual(
            result["scheduled_team_count"],
            32
        )

        self.assertEqual(
            result["teams_without_games"],
            []
        )

    def test_preserves_seven_field_operational_game_contract(self):
        result = self.read()

        raw_by_id = {
            game["game_id"]: game
            for game in self.collection[
                "diagnostics"
            ]["raw_weekly_scores"]
        }

        identity_by_id = {
            identity["operational_game_id"]: identity
            for identity in self.collection["identities"]
        }

        for game in result["games"]:
            with self.subTest(game_id=game["game_id"]):
                self.assertEqual(
                    set(game),
                    {
                        "game_id",
                        "home_team",
                        "away_team",
                        "kickoff",
                        "game_state",
                        "source_status",
                        "sleeper_game_id"
                    }
                )

                identity = identity_by_id[
                    game["game_id"]
                ]

                self.assertEqual(
                    game["sleeper_game_id"],
                    identity["sleeper_game_id"]
                )

                self.assertIn(
                    game["sleeper_game_id"],
                    raw_by_id
                )
    def test_preserves_all_historical_game_ids(self):
        result = self.read()

        expected = {
            game["game_id"]
            for game in self.previous["games"]
        }

        actual = {
            game["game_id"]
            for game in result["games"]
        }

        self.assertEqual(
            actual,
            expected
        )

    def test_preserves_raw_source_status(self):
        result = self.read()

        raw_by_id = {
            game["game_id"]: game
            for game in self.collection[
                "diagnostics"
            ]["raw_weekly_scores"]
        }

        identity_by_id = {
            identity["operational_game_id"]: identity
            for identity in self.collection["identities"]
        }

        for game in result["games"]:
            identity = identity_by_id[
                game["game_id"]
            ]

            raw = raw_by_id[
                identity["sleeper_game_id"]
            ]

            self.assertEqual(
                game["source_status"],
                raw["status"]
            )

    def test_rejects_unexpected_schedule_provider(self):
        self.collection["schedule"]["source"] = (
            "Unknown"
        )

        self.assert_rejected(
            "Unexpected shared schedule provider"
        )

    def test_rejects_invalid_reporting_period(self):
        self.collection["schedule"]["week"] = 19

        self.assert_rejected(
            "Invalid shared schedule reporting period"
        )

    def test_rejects_expected_period_mismatch(self):
        with self.assertRaisesRegex(
            reader.SleeperScheduleReadError,
            "Shared schedule reporting period mismatch"
        ):
            self.read(
                expected_period={
                    **PERIOD,
                    "week": 14
                }
            )

    def test_accepts_collection_without_expected_period(self):
        result = self.read(
            expected_period=None
        )

        self.assertEqual(
            result["week"],
            13
        )

    def test_rejects_unsafe_transition_flags(self):
        for field in [
            "publication_authorized",
            "carry_forward_practice_events"
        ]:
            with self.subTest(field=field):
                self.collection = copy.deepcopy(
                    self.valid_collection
                )

                self.collection["transition"][
                    field
                ] = True

                self.assert_rejected(
                    "Invalid schedule transition safeguards"
                )

    def test_rejects_incorrect_transition_period(self):
        self.collection["transition"][
            "current_period"
        ]["week"] = 14

        self.assert_rejected(
            "Invalid schedule transition safeguards"
        )

    def test_rejects_incorrect_game_count(self):
        self.collection["schedule"][
            "game_count"
        ] = 15

        self.assert_rejected(
            "Invalid shared schedule game count"
        )

    def test_rejects_incorrect_identity_mapping_count(self):
        self.collection["identities"].pop()

        self.assert_rejected(
            "Game identity mapping count mismatch"
        )

    def test_rejects_duplicate_operational_game_ids(self):
        games = self.collection["schedule"]["games"]

        games[1]["game_id"] = games[0]["game_id"]

        self.assert_rejected(
            "Missing or duplicate operational game identity"
        )

    def test_rejects_duplicate_sleeper_game_ids(self):
        games = self.collection["schedule"]["games"]

        games[1]["sleeper_game_id"] = (
            games[0]["sleeper_game_id"]
        )

        self.assert_rejected(
            "Missing or duplicate operational game identity"
        )

    def test_rejects_invalid_canonical_game_identity(self):
        self.collection["schedule"]["games"][0][
            "canonical_game_id"
        ] = "incorrect"

        self.assert_rejected(
            "Canonical game identity mismatch"
        )

    def test_rejects_inconsistent_identity_mapping(self):
        self.collection["identities"][0][
            "operational_game_id"
        ] = "incorrect"

        self.assert_rejected(
            "Game identity mapping mismatch"
        )

    def test_rejects_invalid_nfl_matchup(self):
        self.collection["schedule"]["games"][0][
            "home_team"
        ] = "UNKNOWN"

        self.assert_rejected(
            "Invalid or duplicate NFL matchup"
        )

    def test_rejects_unverified_or_canceled_games(self):
        for field, value in [
            ("game_state", "UNKNOWN"),
            ("canceled", True)
        ]:
            with self.subTest(field=field):
                self.collection = copy.deepcopy(
                    self.valid_collection
                )

                self.collection["schedule"]["games"][0][
                    field
                ] = value

                self.assert_rejected(
                    "Unverified NFL game state"
                )

    def test_rejects_invalid_kickoff_timestamp(self):
        self.collection["schedule"]["games"][0][
            "kickoff"
        ] = "invalid-timestamp"

        self.assert_rejected(
            "Invalid kickoff timestamp"
        )

    def test_rejects_incorrect_team_coverage(self):
        for field, value, message in [
            (
                "active_teams",
                [],
                "active team coverage mismatch"
            ),
            (
                "teams_without_games",
                ["BUF"],
                "bye team coverage mismatch"
            )
        ]:
            with self.subTest(field=field):
                self.collection = copy.deepcopy(
                    self.valid_collection
                )

                self.collection["schedule"][
                    field
                ] = value

                self.assert_rejected(message)

    def test_rejects_incomplete_raw_weekly_diagnostics(self):
        self.collection["diagnostics"][
            "raw_weekly_scores"
        ].pop()

        self.assert_rejected(
            "Raw weekly schedule diagnostics are incomplete"
        )

    def test_preserves_original_collection_and_file(self):
        original = copy.deepcopy(
            self.collection
        )

        self.write_collection()

        original_bytes = self.path.read_bytes()

        reader.read_operational_schedule(
            self.collection,
            expected_period=PERIOD
        )

        reader.get_shared_operational_schedule(
            self.path,
            expected_period=PERIOD
        )

        self.assertEqual(
            self.collection,
            original
        )

        self.assertEqual(
            self.path.read_bytes(),
            original_bytes
        )


if __name__ == "__main__":
    unittest.main()
