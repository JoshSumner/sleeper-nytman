#!/usr/bin/env python3
"""Regression tests for the Sleeper schedule execution bridge."""

import copy
import json
import subprocess
import unittest

from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import nfl_sleeper_schedule_bridge as bridge


TEAMS = [
    "ARI", "ATL", "BAL", "BUF",
    "CAR", "CHI", "CIN", "CLE",
    "DAL", "DEN", "DET", "GB",
    "HOU", "IND", "JAX", "KC",
    "LAC", "LAR", "LV", "MIA",
    "MIN", "NE", "NO", "NYG",
    "NYJ", "PHI", "PIT", "SEA",
    "SF", "TB", "TEN", "WAS"
]


def fixtures():
    """Build deterministic season and weekly responses."""

    season = []
    weekly = []

    first_date = datetime(
        2026, 9, 13, 17, 0,
        tzinfo=timezone.utc
    )

    for week in range(1, 19):
        kickoff = first_date + timedelta(
            weeks=week - 1
        )

        date = kickoff.date().isoformat()

        for index in range(16):
            if (
                (week == 5 and index < 8)
                or (week == 6 and index >= 8)
            ):
                continue

            game_id = f"2026-{week}-{index}"

            home = TEAMS[index * 2]
            away = TEAMS[index * 2 + 1]

            season.append({
                "game_id": game_id,
                "week": week,
                "home": home,
                "away": away,
                "date": date,
                "status": "pre_game"
            })

            if week != 13:
                continue

            weekly.append({
                "game_id": game_id,
                "provider_id": f"provider-{game_id}",
                "season": "2026",
                "week": week,
                "season_type": "regular",
                "sport": "nfl",
                "date": date,
                "status": "pre_game",
                "start_time": int(
                    kickoff.timestamp() * 1000
                ),

                "metadata": {
                    "game_key": game_id,
                    "season": 2026,
                    "week": week,
                    "season_type": 1,
                    "home_team": home,
                    "away_team": away,
                    "day": date,
                    "date_time": kickoff.isoformat(),
                    "status": "scheduled",
                    "canceled": False,
                    "has_started": False,
                    "is_in_progress": False,
                    "is_over": False,

                    "channel": "FOX",
                    "event_name": "Sunday Football",

                    "stadium_details": {
                        "name": "Example Stadium",
                        "playing_surface": "grass"
                    },

                    "forecast_description": "Clear",
                    "forecast_temp_high": 60,
                    "forecast_temp_low": 45,
                    "forecast_wind_speed": 10,

                    "home_record": "7-5-0",
                    "away_record": "6-6-0",

                    "future_metadata": {
                        "nested": [1, 2, 3]
                    }
                },

                "reactions": {
                    "heart": 100
                },

                "total_views": 1000
            })

    return {
        "source": "Sleeper",

        "expected_period": {
            "season": 2026,
            "week": 13,
            "season_type": "REG"
        },

        "collection": {
            "started_at":
                "2026-12-04T14:00:00.000Z",

            "completed_at":
                "2026-12-04T14:00:02.000Z",

            "season_schedule": {
                "url":
                    "https://api.sleeper.app/"
                    "schedule/nfl/regular/2026",

                "retrieved_at":
                    "2026-12-04T14:00:01.000Z",

                "record_count": len(season)
            },

            "weekly_scores": {
                "url":
                    "https://api.sleeper.app/"
                    "scores/nfl/regular/2026/13",

                "retrieved_at":
                    "2026-12-04T14:00:02.000Z",

                "record_count": len(weekly)
            }
        },

        "season_schedule": season,
        "weekly_scores": weekly
    }


def success_response():
    """Build a valid bridge response envelope."""

    return {
        "valid": True,
        "error_count": 0,
        "errors": [],
        "schedule": {},
        "enrichment": {},
        "diagnostics": {},
        "collection": {}
    }


def failure_response():
    """Build a rejected bridge response envelope."""

    return {
        "valid": False,
        "error_count": 1,
        "errors": [{
            "code": "EXAMPLE_ERROR",
            "path": "weeklyScores",
            "message": "Example validation failure"
        }],
        "schedule": None,
        "enrichment": None,
        "diagnostics": None,
        "collection": None
    }


def completed_process(
    payload,
    returncode=0,
    stderr=""
):
    """Build a mocked subprocess response."""

    return subprocess.CompletedProcess(
        args=["node", str(bridge.BRIDGE_PATH)],
        returncode=returncode,
        stdout=json.dumps(payload),
        stderr=stderr
    )


class BridgeExecutionTests(unittest.TestCase):

    def test_executes_actual_javascript_adapter(self):
        result = bridge.validate_sleeper_collection(
            fixtures()
        )

        self.assertTrue(result["valid"])
        self.assertEqual(result["error_count"], 0)
        self.assertEqual(result["errors"], [])

        schedule = result["schedule"]

        self.assertEqual(schedule["source"], "Sleeper")
        self.assertEqual(schedule["season"], 2026)
        self.assertEqual(schedule["week"], 13)
        self.assertEqual(schedule["season_type"], "REG")
        self.assertEqual(schedule["game_count"], 16)

    def test_returns_complete_team_coverage(self):
        result = bridge.validate_sleeper_collection(
            fixtures()
        )

        schedule = result["schedule"]

        self.assertEqual(
            len(schedule["active_teams"]),
            32
        )

        self.assertEqual(
            schedule["teams_without_games"],
            []
        )

    def test_preserves_canonical_game_identity(self):
        result = bridge.validate_sleeper_collection(
            fixtures()
        )

        for game in result["schedule"]["games"]:
            expected = (
                f"2026:REG:13:"
                f"{game['away_team']}:"
                f"{game['home_team']}"
            )

            self.assertEqual(
                game["canonical_game_id"],
                expected
            )

    def test_preserves_broadcast_metadata(self):
        result = bridge.validate_sleeper_collection(
            fixtures()
        )

        for game in result["enrichment"]["games"]:
            self.assertEqual(
                game["broadcast"]["channel"],
                "FOX"
            )

    def test_preserves_weather_and_stadium(self):
        result = bridge.validate_sleeper_collection(
            fixtures()
        )

        game = result["enrichment"]["games"][0]

        self.assertEqual(
            game["weather"]["wind_speed"],
            10
        )

        self.assertEqual(
            game["venue"]["stadium_details"]["name"],
            "Example Stadium"
        )

    def test_preserves_complete_raw_responses(self):
        payload = fixtures()

        result = bridge.validate_sleeper_collection(
            payload
        )

        self.assertEqual(
            result["diagnostics"]["raw_season_schedule"],
            payload["season_schedule"]
        )

        self.assertEqual(
            result["diagnostics"]["raw_weekly_scores"],
            payload["weekly_scores"]
        )

    def test_preserves_collection_metadata(self):
        payload = fixtures()

        result = bridge.validate_sleeper_collection(
            payload
        )

        self.assertEqual(
            result["collection"],
            payload["collection"]
        )

    def test_does_not_modify_original_payload(self):
        payload = fixtures()
        original = copy.deepcopy(payload)

        bridge.validate_sleeper_collection(payload)

        self.assertEqual(payload, original)

    def test_accepts_missing_optional_metadata(self):
        payload = fixtures()

        for game in payload["weekly_scores"]:
            game["metadata"].pop("channel")
            game["metadata"].pop("stadium_details")
            game["metadata"].pop("forecast_wind_speed")

        result = bridge.validate_sleeper_collection(
            payload
        )

        self.assertTrue(result["valid"])

        game = result["enrichment"]["games"][0]

        self.assertIsNone(game["broadcast"]["channel"])
        self.assertIsNone(
            game["venue"]["stadium_details"]
        )
        self.assertIsNone(
            game["weather"]["wind_speed"]
        )

    def test_rejects_incomplete_weekly_schedule(self):
        payload = fixtures()
        payload["weekly_scores"].pop()

        with self.assertRaises(
            bridge.SleeperScheduleValidationError
        ) as context:
            bridge.validate_sleeper_collection(
                payload
            )

        codes = {
            error["code"]
            for error in context.exception.errors
        }

        self.assertIn(
            "WEEKLY_GAME_COUNT_MISMATCH",
            codes
        )

        self.assertIn(
            "MISSING_WEEKLY_GAME",
            codes
        )

    def test_rejects_incomplete_season_schedule(self):
        payload = fixtures()
        payload["season_schedule"].pop()

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "INVALID_SEASON_GAME_COUNT"
        ):
            bridge.validate_sleeper_collection(
                payload
            )

    def test_rejects_conflicting_kickoff(self):
        payload = fixtures()

        payload["weekly_scores"][0][
            "start_time"
        ] += 60000

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "KICKOFF_TIMESTAMP_MISMATCH"
        ):
            bridge.validate_sleeper_collection(
                payload
            )

    def test_rejects_unexpected_source(self):
        payload = fixtures()
        payload["source"] = "Unknown"

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "INVALID_BRIDGE_SOURCE"
        ):
            bridge.validate_sleeper_collection(
                payload
            )

    def test_rejects_missing_collection_metadata(self):
        payload = fixtures()
        del payload["collection"]

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "INVALID_COLLECTION_METADATA"
        ):
            bridge.validate_sleeper_collection(
                payload
            )

    def test_javascript_rejects_malformed_json(self):
        completed = subprocess.run(
            ["node", str(bridge.BRIDGE_PATH)],
            input="not valid JSON",
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=15,
            check=False
        )

        result = json.loads(completed.stdout)

        self.assertEqual(completed.returncode, 1)
        self.assertFalse(result["valid"])

        self.assertEqual(
            result["errors"][0]["code"],
            "INVALID_BRIDGE_JSON"
        )

    def test_javascript_rejects_nonobject_payload(self):
        completed = subprocess.run(
            ["node", str(bridge.BRIDGE_PATH)],
            input="[]",
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=15,
            check=False
        )

        result = json.loads(completed.stdout)

        self.assertEqual(completed.returncode, 1)

        self.assertEqual(
            result["errors"][0]["code"],
            "INVALID_BRIDGE_PAYLOAD"
        )


class BridgeResponseTests(unittest.TestCase):

    def test_accepts_valid_response_envelope(self):
        result = success_response()

        self.assertEqual(
            bridge.validate_bridge_result(result, 0),
            result
        )

    def test_preserves_structured_validation_errors(self):
        result = failure_response()

        with self.assertRaises(
            bridge.SleeperScheduleValidationError
        ) as context:
            bridge.validate_bridge_result(result, 1)

        self.assertEqual(
            context.exception.errors,
            result["errors"]
        )

    def test_rejects_nonobject_response(self):
        with self.assertRaises(
            bridge.SleeperScheduleBridgeError
        ):
            bridge.validate_bridge_result([], 0)

    def test_rejects_invalid_validation_status(self):
        result = success_response()
        result["valid"] = "true"

        with self.assertRaises(
            bridge.SleeperScheduleBridgeError
        ):
            bridge.validate_bridge_result(result, 0)

    def test_rejects_invalid_error_count(self):
        result = success_response()
        result["error_count"] = 1

        with self.assertRaises(
            bridge.SleeperScheduleBridgeError
        ):
            bridge.validate_bridge_result(result, 0)

    def test_rejects_malformed_error_information(self):
        result = failure_response()
        result["errors"] = ["invalid error"]

        with self.assertRaises(
            bridge.SleeperScheduleBridgeError
        ):
            bridge.validate_bridge_result(result, 1)

    def test_rejects_failure_without_errors(self):
        result = failure_response()
        result["errors"] = []
        result["error_count"] = 0

        with self.assertRaises(
            bridge.SleeperScheduleBridgeError
        ):
            bridge.validate_bridge_result(result, 1)

    def test_rejects_success_with_nonzero_exit_code(self):
        with self.assertRaises(
            bridge.SleeperScheduleBridgeError
        ):
            bridge.validate_bridge_result(
                success_response(), 1
            )

    def test_rejects_failure_with_zero_exit_code(self):
        with self.assertRaises(
            bridge.SleeperScheduleBridgeError
        ):
            bridge.validate_bridge_result(
                failure_response(), 0
            )

    def test_rejects_success_containing_errors(self):
        result = success_response()
        result["errors"] = [{"code": "ERROR"}]
        result["error_count"] = 1

        with self.assertRaises(
            bridge.SleeperScheduleBridgeError
        ):
            bridge.validate_bridge_result(result, 0)

    def test_rejects_missing_success_output(self):
        for field in [
            "schedule",
            "enrichment",
            "diagnostics",
            "collection"
        ]:
            with self.subTest(field=field):
                result = success_response()
                del result[field]

                with self.assertRaises(
                    bridge.SleeperScheduleBridgeError
                ):
                    bridge.validate_bridge_result(
                        result, 0
                    )

    def test_rejects_failure_containing_usable_output(self):
        for field in [
            "schedule",
            "enrichment",
            "diagnostics",
            "collection"
        ]:
            with self.subTest(field=field):
                result = failure_response()
                result[field] = {}

                with self.assertRaisesRegex(
                    bridge.SleeperScheduleBridgeError,
                    "unexpected"
                ):
                    bridge.validate_bridge_result(
                        result, 1
                    )


class BridgeProcessTests(unittest.TestCase):

    @patch(
        "nfl_sleeper_schedule_bridge.subprocess.run"
    )
    def test_uses_configured_process_timeout(self, run):
        run.return_value = completed_process(
            success_response()
        )

        bridge.validate_sleeper_collection(fixtures())

        self.assertEqual(
            run.call_args.kwargs["timeout"],
            bridge.BRIDGE_TIMEOUT
        )

        self.assertEqual(
            run.call_args.args[0],
            ["node", str(bridge.BRIDGE_PATH)]
        )

    @patch(
        "nfl_sleeper_schedule_bridge.subprocess.run"
    )
    def test_handles_missing_node_runtime(self, run):
        run.side_effect = FileNotFoundError("node")

        with self.assertRaisesRegex(
            bridge.SleeperScheduleBridgeError,
            "Node.js is required"
        ):
            bridge.validate_sleeper_collection(
                fixtures()
            )

    @patch(
        "nfl_sleeper_schedule_bridge.subprocess.run"
    )
    def test_handles_process_timeout(self, run):
        run.side_effect = subprocess.TimeoutExpired(
            cmd=["node"],
            timeout=15
        )

        with self.assertRaisesRegex(
            bridge.SleeperScheduleBridgeError,
            "exceeded"
        ):
            bridge.validate_sleeper_collection(
                fixtures()
            )

    @patch(
        "nfl_sleeper_schedule_bridge.subprocess.run"
    )
    def test_handles_process_execution_error(self, run):
        run.side_effect = OSError(
            "Execution unavailable"
        )

        with self.assertRaisesRegex(
            bridge.SleeperScheduleBridgeError,
            "Unable to execute"
        ):
            bridge.validate_sleeper_collection(
                fixtures()
            )

    @patch(
        "nfl_sleeper_schedule_bridge.subprocess.run"
    )
    def test_rejects_invalid_process_json(self, run):
        run.return_value = subprocess.CompletedProcess(
            args=["node"],
            returncode=1,
            stdout="not valid JSON",
            stderr="Example diagnostic"
        )

        with self.assertRaisesRegex(
            bridge.SleeperScheduleBridgeError,
            "invalid JSON"
        ):
            bridge.validate_sleeper_collection(
                fixtures()
            )

    @patch(
        "nfl_sleeper_schedule_bridge.subprocess.run"
    )
    def test_rejects_nonserializable_payload(self, run):
        payload = fixtures()
        payload["invalid"] = object()

        with self.assertRaisesRegex(
            bridge.SleeperScheduleBridgeError,
            "Unable to serialize"
        ):
            bridge.validate_sleeper_collection(
                payload
            )

        run.assert_not_called()

    @patch(
        "nfl_sleeper_schedule_bridge.subprocess.run"
    )
    def test_rejects_nonfinite_json_values(self, run):
        payload = fixtures()
        payload["invalid"] = float("nan")

        with self.assertRaises(
            bridge.SleeperScheduleBridgeError
        ):
            bridge.validate_sleeper_collection(
                payload
            )

        run.assert_not_called()

    @patch(
        "nfl_sleeper_schedule_bridge.subprocess.run"
    )
    def test_rejects_nonobject_input(self, run):
        with self.assertRaises(
            bridge.SleeperScheduleBridgeError
        ):
            bridge.validate_sleeper_collection([])

        run.assert_not_called()

    @patch(
        "nfl_sleeper_schedule_bridge.BRIDGE_PATH"
    )
    def test_handles_missing_bridge_file(self, path):
        path.is_file.return_value = False

        with self.assertRaisesRegex(
            bridge.SleeperScheduleBridgeError,
            "JavaScript bridge not found"
        ):
            bridge.validate_sleeper_collection(
                fixtures()
            )

    @patch(
        "nfl_sleeper_schedule_bridge."
        "fetch_sleeper_schedule"
    )
    def test_connects_retrieval_to_actual_adapter(self, fetch):
        fetch.return_value = fixtures()

        result = bridge.get_validated_sleeper_schedule(
            2026, 13, "REG"
        )

        fetch.assert_called_once_with(
            2026, 13, "REG"
        )

        self.assertTrue(result["valid"])
        self.assertEqual(
            result["schedule"]["game_count"],
            16
        )

    @patch(
        "nfl_sleeper_schedule_bridge."
        "fetch_sleeper_schedule"
    )
    def test_propagates_retrieval_failure(self, fetch):
        fetch.side_effect = RuntimeError(
            "Sleeper unavailable"
        )

        with self.assertRaisesRegex(
            RuntimeError,
            "Sleeper unavailable"
        ):
            bridge.get_validated_sleeper_schedule(
                2026, 13, "REG"
            )


def historical_snapshot(payload):
    """Build a compatible historical schedule fixture."""

    games = []

    for index, game in enumerate(
        payload["weekly_scores"]
    ):
        metadata = game["metadata"]

        games.append({
            "game_id": f"legacy-{index}",
            "home_team": metadata["home_team"],
            "away_team": metadata["away_team"],
            "kickoff": metadata["date_time"],
            "game_state": "SCHEDULED"
        })

    return {
        **payload["expected_period"],

        "games": games,

        "events": [
            {
                "game_id": game["game_id"],
                "team": game["away_team"],
                "practice_date": "2026-12-02",
                "status": "LP"
            }
            for game in games
        ]
    }


class HistoricalIdentityIntegrationTests(
    unittest.TestCase
):

    def setUp(self):
        self.payload = fixtures()

        self.previous = historical_snapshot(
            self.payload
        )

    def evaluate(self):
        with patch(
            "nfl_sleeper_schedule_bridge."
            "fetch_sleeper_schedule",
            return_value=self.payload
        ):
            return bridge.get_validated_sleeper_schedule(
                2026,
                13,
                "REG",
                previous_snapshot=self.previous
            )

    def test_integrates_historical_identity_mapping(self):
        result = self.evaluate()

        self.assertTrue(result["valid"])

        self.assertEqual(
            len(result["identities"]),
            16
        )

        self.assertEqual(
            len(result["schedule"]["games"]),
            16
        )

    def test_preserves_all_operational_game_ids(self):
        result = self.evaluate()

        expected = {
            game["game_id"]
            for game in self.previous["games"]
        }

        actual = {
            game["game_id"]
            for game in result["schedule"]["games"]
        }

        self.assertEqual(actual, expected)

    def test_preserves_sleeper_game_ids(self):
        result = self.evaluate()

        expected = {
            game["game_id"]
            for game in self.payload["weekly_scores"]
        }

        actual = {
            game["sleeper_game_id"]
            for game in result["schedule"]["games"]
        }

        self.assertEqual(actual, expected)

    def test_preserves_canonical_identity_mappings(self):
        result = self.evaluate()

        games = {
            game["canonical_game_id"]: game
            for game in result["schedule"]["games"]
        }

        for identity in result["identities"]:
            game = games[
                identity["canonical_game_id"]
            ]

            self.assertEqual(
                identity["operational_game_id"],
                game["game_id"]
            )

            self.assertEqual(
                identity["sleeper_game_id"],
                game["sleeper_game_id"]
            )

            self.assertEqual(
                identity["legacy_game_id"],
                game["game_id"]
            )

    def test_retains_historical_event_references(self):
        result = self.evaluate()

        operational_ids = {
            game["game_id"]
            for game in result["schedule"]["games"]
        }

        for event in self.previous["events"]:
            self.assertIn(
                event["game_id"],
                operational_ids
            )

        self.assertEqual(
            len(self.previous["events"]),
            16
        )

    def test_preserves_enrichment_during_migration(self):
        original = bridge.validate_sleeper_collection(
            self.payload
        )

        migrated = self.evaluate()

        self.assertEqual(
            migrated["enrichment"],
            original["enrichment"]
        )

    def test_preserves_diagnostics_and_collection(self):
        original = bridge.validate_sleeper_collection(
            self.payload
        )

        migrated = self.evaluate()

        self.assertEqual(
            migrated["diagnostics"],
            original["diagnostics"]
        )

        self.assertEqual(
            migrated["collection"],
            original["collection"]
        )

    def test_does_not_modify_historical_or_source_data(self):
        original_payload = copy.deepcopy(
            self.payload
        )

        original_previous = copy.deepcopy(
            self.previous
        )

        self.evaluate()

        self.assertEqual(
            self.payload,
            original_payload
        )

        self.assertEqual(
            self.previous,
            original_previous
        )

    def test_supports_repeated_identity_migration(self):
        first = self.evaluate()

        self.previous["games"] = copy.deepcopy(
            first["schedule"]["games"]
        )

        second = self.evaluate()

        self.assertEqual(
            first["schedule"],
            second["schedule"]
        )

        self.assertEqual(
            first["identities"],
            second["identities"]
        )

    def test_rejects_missing_historical_game(self):
        self.previous["games"].pop()

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "UNMAPPED_SLEEPER_GAME"
        ):
            self.evaluate()

    def test_rejects_conflicting_historical_sleeper_id(self):
        self.previous["games"][0][
            "sleeper_game_id"
        ] = "conflicting-id"

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "CONFLICTING_SLEEPER_GAME_ID"
        ):
            self.evaluate()
    def test_accepts_verified_kickoff_rescheduling(self):
        original = self.payload["weekly_scores"][0]
        previous = self.previous["games"][0]

        previous["sleeper_game_id"] = original["game_id"]

        updated_kickoff = datetime.fromisoformat(
            original["metadata"]["date_time"]
        ) + timedelta(hours=3)

        original["start_time"] = int(
            updated_kickoff.timestamp() * 1000
        )

        original["metadata"]["date_time"] = (
            updated_kickoff.isoformat()
        )

        result = self.evaluate()

        self.assertTrue(result["valid"])

        game = next(
            item
            for item in result["schedule"]["games"]
            if item["sleeper_game_id"]
            == original["game_id"]
        )

        self.assertEqual(
            game["game_id"],
            previous["game_id"]
        )

        self.assertEqual(
            game["sleeper_game_id"],
            original["game_id"]
        )

        self.assertEqual(
            datetime.fromisoformat(
                game["kickoff"].replace("Z", "+00:00")
            ),
            updated_kickoff
        )

        self.assertEqual(
            result["transition"]["type"],
            "SAME_PERIOD"
        )

        self.assertEqual(
            result["consistency"]["retry_count"],
            0
        )

    def test_preserves_event_references_during_rescheduling(self):
        original = self.payload["weekly_scores"][0]

        self.previous["games"][0]["sleeper_game_id"] = (
            original["game_id"]
        )

        updated_kickoff = datetime.fromisoformat(
            original["metadata"]["date_time"]
        ) + timedelta(hours=3)

        original["start_time"] = int(
            updated_kickoff.timestamp() * 1000
        )

        original["metadata"]["date_time"] = (
            updated_kickoff.isoformat()
        )

        original_previous = copy.deepcopy(
            self.previous
        )

        result = self.evaluate()

        operational_ids = {
            game["game_id"]
            for game in result["schedule"]["games"]
        }

        for event in self.previous["events"]:
            self.assertIn(
                event["game_id"],
                operational_ids
            )

        self.assertEqual(
            self.previous,
            original_previous
        )

        self.assertFalse(
            result["transition"][
                "publication_authorized"
            ]
        )

        self.assertFalse(
            result["transition"][
                "carry_forward_practice_events"
            ]
        )

    def test_rejects_rescheduling_with_conflicting_sleeper_id(self):
        original = self.payload["weekly_scores"][0]

        self.previous["games"][0]["sleeper_game_id"] = (
            "conflicting-id"
        )

        updated_kickoff = datetime.fromisoformat(
            original["metadata"]["date_time"]
        ) + timedelta(hours=3)

        original["start_time"] = int(
            updated_kickoff.timestamp() * 1000
        )

        original["metadata"]["date_time"] = (
            updated_kickoff.isoformat()
        )

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "CONFLICTING_SLEEPER_GAME_ID"
        ):
            self.evaluate()

    def test_rejects_rescheduling_after_previous_game_started(self):
        original = self.payload["weekly_scores"][0]
        previous = self.previous["games"][0]

        previous["sleeper_game_id"] = original["game_id"]
        previous["game_state"] = "LIVE"

        updated_kickoff = datetime.fromisoformat(
            original["metadata"]["date_time"]
        ) + timedelta(hours=3)

        original["start_time"] = int(
            updated_kickoff.timestamp() * 1000
        )

        original["metadata"]["date_time"] = (
            updated_kickoff.isoformat()
        )

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "IDENTITY_KICKOFF_MISMATCH"
        ):
            self.evaluate()

    def test_supports_repeated_collection_after_rescheduling(self):
        original = self.payload["weekly_scores"][0]

        self.previous["games"][0]["sleeper_game_id"] = (
            original["game_id"]
        )

        updated_kickoff = datetime.fromisoformat(
            original["metadata"]["date_time"]
        ) + timedelta(hours=3)

        original["start_time"] = int(
            updated_kickoff.timestamp() * 1000
        )

        original["metadata"]["date_time"] = (
            updated_kickoff.isoformat()
        )

        first = self.evaluate()

        self.previous["games"] = copy.deepcopy(
            first["schedule"]["games"]
        )

        second = self.evaluate()

        self.assertEqual(
            first["schedule"],
            second["schedule"]
        )

        self.assertEqual(
            first["identities"],
            second["identities"]
        )
    def test_rejects_changed_historical_kickoff(self):
        self.previous["games"][0][
            "kickoff"
        ] = "2026-12-06T23:00:00Z"

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "IDENTITY_KICKOFF_MISMATCH"
        ):
            self.evaluate()

    def test_rejects_historical_period_mismatch(self):
        self.previous["week"] = 14

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "BACKWARD_REPORTING_PERIOD"
        ):
            self.evaluate()

    def test_rejects_invalid_snapshot_before_retrieval(self):
        with patch(
            "nfl_sleeper_schedule_bridge."
            "fetch_sleeper_schedule"
        ) as fetch:

            with self.assertRaisesRegex(
                bridge.SleeperScheduleBridgeError,
                "Previous snapshot must be a JSON object"
            ):
                bridge.get_validated_sleeper_schedule(
                    2026,
                    13,
                    "REG",
                    previous_snapshot=[]
                )

            fetch.assert_not_called()

    def test_rejects_missing_identity_output(self):
        result = bridge.validate_sleeper_collection(
            self.payload
        )

        result.pop("identities", None)

        with patch(
            "nfl_sleeper_schedule_bridge."
            "fetch_sleeper_schedule",
            return_value=self.payload
        ), patch(
            "nfl_sleeper_schedule_bridge."
            "validate_sleeper_collection",
            return_value=result
        ):
            with self.assertRaisesRegex(
                bridge.SleeperScheduleBridgeError,
                "historical game identity mappings"
            ):
                bridge.get_validated_sleeper_schedule(
                    2026,
                    13,
                    "REG",
                    previous_snapshot=self.previous
                )


class ConsistencyRetryTests(unittest.TestCase):

    def setUp(self):
        self.payload = fixtures()

        fetch_patcher = patch(
            "nfl_sleeper_schedule_bridge."
            "fetch_sleeper_schedule"
        )

        sleep_patcher = patch(
            "nfl_sleeper_schedule_bridge.consistency_sleep"
        )

        self.fetch = fetch_patcher.start()
        self.sleep = sleep_patcher.start()

        self.addCleanup(fetch_patcher.stop)
        self.addCleanup(sleep_patcher.stop)

        self.fetch.return_value = self.payload

    def evaluate(self, previous_snapshot=None):
        return bridge.get_validated_sleeper_schedule(
            2026,
            13,
            "REG",
            previous_snapshot=previous_snapshot
        )

    def status_mismatch(self):
        payload = copy.deepcopy(self.payload)

        game = payload["weekly_scores"][0]

        game["status"] = "complete"

        game["metadata"].update({
            "status": "closed",
            "has_started": True,
            "is_in_progress": False,
            "is_over": True
        })

        return payload

    def missing_weekly_game(self):
        payload = copy.deepcopy(self.payload)

        payload["weekly_scores"].pop()

        return payload

    def kickoff_mismatch(self):
        payload = copy.deepcopy(self.payload)

        payload["weekly_scores"][0][
            "start_time"
        ] += 60000

        return payload

    def test_accepts_consistent_schedule_without_retry(self):
        result = self.evaluate()

        self.assertTrue(result["valid"])

        self.assertEqual(
            result["consistency"],
            {
                "attempt_count": 1,
                "retry_count": 0,
                "recovered": False,
                "retry_history": []
            }
        )

        self.fetch.assert_called_once_with(
            2026, 13, "REG"
        )

        self.sleep.assert_not_called()

    def test_recovers_from_temporary_status_mismatch(self):
        self.fetch.side_effect = [
            self.status_mismatch(),
            self.payload
        ]

        result = self.evaluate()

        self.assertTrue(result["valid"])

        self.assertEqual(
            result["consistency"]["attempt_count"],
            2
        )

        self.assertTrue(
            result["consistency"]["recovered"]
        )

        self.assertEqual(
            self.fetch.call_count,
            2
        )

        self.sleep.assert_called_once_with(5)

    def test_recovers_from_missing_weekly_game(self):
        self.fetch.side_effect = [
            self.missing_weekly_game(),
            self.payload
        ]

        result = self.evaluate()

        self.assertTrue(result["valid"])

        self.assertEqual(
            result["schedule"]["game_count"],
            16
        )

        self.assertEqual(
            result["consistency"]["retry_count"],
            1
        )

        self.sleep.assert_called_once_with(5)

    def test_recovers_from_incomplete_season_schedule(self):
        incomplete = copy.deepcopy(self.payload)

        incomplete["season_schedule"].pop()

        self.fetch.side_effect = [
            incomplete,
            self.payload
        ]

        result = self.evaluate()

        self.assertTrue(result["valid"])

        self.assertEqual(
            result["consistency"]["attempt_count"],
            2
        )

        self.sleep.assert_called_once_with(5)

    def test_recovers_from_temporary_kickoff_mismatch(self):
        self.fetch.side_effect = [
            self.kickoff_mismatch(),
            self.payload
        ]

        result = self.evaluate()

        self.assertTrue(result["valid"])

        self.assertEqual(
            result["consistency"]["retry_count"],
            1
        )

        self.sleep.assert_called_once_with(5)

    def test_recovers_on_third_collection_attempt(self):
        self.fetch.side_effect = [
            self.status_mismatch(),
            self.missing_weekly_game(),
            self.payload
        ]

        result = self.evaluate()

        consistency = result["consistency"]

        self.assertTrue(result["valid"])
        self.assertEqual(consistency["attempt_count"], 3)
        self.assertEqual(consistency["retry_count"], 2)
        self.assertTrue(consistency["recovered"])

        self.assertEqual(
            self.fetch.call_count,
            3
        )

        self.assertEqual(
            [
                call.args[0]
                for call in self.sleep.call_args_list
            ],
            [5, 10]
        )

    def test_rejects_persistent_schedule_inconsistency(self):
        self.fetch.return_value = (
            self.status_mismatch()
        )

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "CROSS_ENDPOINT_STATUS_MISMATCH"
        ):
            self.evaluate()

        self.assertEqual(
            self.fetch.call_count,
            3
        )

        self.assertEqual(
            [
                call.args[0]
                for call in self.sleep.call_args_list
            ],
            [5, 10]
        )

    def test_does_not_retry_invalid_reporting_period(self):
        payload = copy.deepcopy(self.payload)

        payload["expected_period"]["week"] = 19

        self.fetch.return_value = payload

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "INVALID_EXPECTED_PERIOD"
        ):
            self.evaluate()

        self.fetch.assert_called_once()
        self.sleep.assert_not_called()

    def test_does_not_retry_historical_identity_conflict(self):
        previous = historical_snapshot(
            self.payload
        )

        previous["games"][0][
            "sleeper_game_id"
        ] = "conflicting-id"

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "CONFLICTING_SLEEPER_GAME_ID"
        ):
            self.evaluate(
                previous_snapshot=previous
            )

        self.fetch.assert_called_once()
        self.sleep.assert_not_called()

    def test_does_not_retry_mixed_validation_errors(self):
        payload = self.status_mismatch()

        payload["weekly_scores"][1][
            "season"
        ] = "2025"

        self.fetch.return_value = payload

        with self.assertRaises(
            bridge.SleeperScheduleValidationError
        ) as context:
            self.evaluate()

        codes = {
            error["code"]
            for error in context.exception.errors
        }

        self.assertIn(
            "CROSS_ENDPOINT_STATUS_MISMATCH",
            codes
        )

        self.assertIn(
            "WEEKLY_PERIOD_MISMATCH",
            codes
        )

        self.fetch.assert_called_once()
        self.sleep.assert_not_called()

    def test_does_not_retry_exhausted_network_failure(self):
        from nfl_sleeper_schedule_fetch import (
            SleeperScheduleFetchError
        )

        self.fetch.side_effect = (
            SleeperScheduleFetchError(
                "Network retries exhausted"
            )
        )

        with self.assertRaisesRegex(
            SleeperScheduleFetchError,
            "Network retries exhausted"
        ):
            self.evaluate()

        self.fetch.assert_called_once()
        self.sleep.assert_not_called()

    def test_accepts_missing_optional_metadata_without_retry(self):
        payload = copy.deepcopy(self.payload)

        for game in payload["weekly_scores"]:
            game["metadata"].pop("channel")
            game["metadata"].pop("stadium_details")
            game["metadata"].pop("forecast_wind_speed")

        self.fetch.return_value = payload

        result = self.evaluate()

        self.assertTrue(result["valid"])

        self.assertEqual(
            result["consistency"]["attempt_count"],
            1
        )

        self.assertEqual(
            result["consistency"]["retry_count"],
            0
        )

        self.fetch.assert_called_once()
        self.sleep.assert_not_called()

    def test_preserves_consistency_recovery_diagnostics(self):
        self.fetch.side_effect = [
            self.missing_weekly_game(),
            self.payload
        ]

        result = self.evaluate()

        self.assertEqual(
            result["consistency"],
            {
                "attempt_count": 2,
                "retry_count": 1,
                "recovered": True,
                "retry_history": [
                    {
                        "attempt": 1,
                        "error_codes": [
                            "MISSING_WEEKLY_GAME",
                            "WEEKLY_GAME_COUNT_MISMATCH"
                        ],
                        "delay_seconds": 5
                    }
                ]
            }
        )

    def test_resets_retry_history_between_evaluations(self):
        self.fetch.side_effect = [
            self.status_mismatch(),
            self.payload,
            self.payload
        ]

        first = self.evaluate()
        second = self.evaluate()

        self.assertTrue(
            first["consistency"]["recovered"]
        )

        self.assertEqual(
            second["consistency"],
            {
                "attempt_count": 1,
                "retry_count": 0,
                "recovered": False,
                "retry_history": []
            }
        )

        self.assertEqual(
            self.fetch.call_count,
            3
        )

        self.sleep.assert_called_once_with(5)

    def test_preserves_historical_snapshot_across_retries(self):
        previous = historical_snapshot(
            self.payload
        )

        original_previous = copy.deepcopy(
            previous
        )

        original_payload = copy.deepcopy(
            self.payload
        )

        self.fetch.side_effect = [
            self.status_mismatch(),
            self.payload
        ]

        result = self.evaluate(
            previous_snapshot=previous
        )

        self.assertTrue(result["valid"])

        self.assertTrue(
            result["consistency"]["recovered"]
        )

        expected_ids = {
            game["game_id"]
            for game in previous["games"]
        }

        actual_ids = {
            game["game_id"]
            for game in result["schedule"]["games"]
        }

        self.assertEqual(
            actual_ids,
            expected_ids
        )

        self.assertEqual(
            len(result["identities"]),
            16
        )

        self.assertEqual(
            previous,
            original_previous
        )

        self.assertEqual(
            self.payload,
            original_payload
        )

        self.sleep.assert_called_once_with(5)


class ReportingPeriodIntegrationTests(unittest.TestCase):

    def setUp(self):
        self.payload = fixtures()

        self.previous = historical_snapshot(
            self.payload
        )

        fetch_patcher = patch(
            "nfl_sleeper_schedule_bridge."
            "fetch_sleeper_schedule"
        )

        sleep_patcher = patch(
            "nfl_sleeper_schedule_bridge.consistency_sleep"
        )

        self.fetch = fetch_patcher.start()
        self.sleep = sleep_patcher.start()

        self.addCleanup(fetch_patcher.stop)
        self.addCleanup(sleep_patcher.stop)

        self.fetch.return_value = self.payload

    def evaluate(
        self,
        previous_snapshot=None,
        week=13
    ):
        return bridge.get_validated_sleeper_schedule(
            2026,
            week,
            "REG",
            previous_snapshot=previous_snapshot
        )

    def next_week_payload(self):
        payload = copy.deepcopy(self.payload)

        payload["expected_period"]["week"] = 14

        weekly = []

        for game in payload["season_schedule"]:
            if game["week"] != 14:
                continue

            original = next(
                item
                for item in self.payload["weekly_scores"]
                if (
                    item["metadata"]["home_team"]
                    == game["home"]
                    and item["metadata"]["away_team"]
                    == game["away"]
                )
            )

            updated = copy.deepcopy(original)

            kickoff = datetime.fromisoformat(
                original["metadata"]["date_time"]
            ) + timedelta(days=7)

            updated.update({
                "game_id": game["game_id"],
                "provider_id":
                    f"provider-{game['game_id']}",
                "week": 14,
                "date": game["date"],
                "start_time": int(
                    kickoff.timestamp() * 1000
                )
            })

            updated["metadata"].update({
                "game_key": game["game_id"],
                "week": 14,
                "day": game["date"],
                "date_time": kickoff.isoformat()
            })

            weekly.append(updated)

        payload["weekly_scores"] = weekly

        payload["collection"]["weekly_scores"].update({
            "url":
                "https://api.sleeper.app/"
                "scores/nfl/regular/2026/14",

            "record_count": len(weekly)
        })

        payload["collection"]["started_at"] = (
            "2026-12-11T14:00:00.000Z"
        )

        payload["collection"]["completed_at"] = (
            "2026-12-11T14:00:02.000Z"
        )

        payload["collection"]["season_schedule"][
            "retrieved_at"
        ] = "2026-12-11T14:00:01.000Z"

        payload["collection"]["weekly_scores"][
            "retrieved_at"
        ] = "2026-12-11T14:00:02.000Z"

        return payload

    def test_initial_collection_assigns_sleeper_ids(self):
        result = self.evaluate()

        self.assertTrue(result["valid"])

        self.assertEqual(
            result["transition"]["type"],
            "INITIAL_SCHEDULE"
        )

        self.assertIsNone(
            result["transition"]["previous_period"]
        )

        for game in result["schedule"]["games"]:
            self.assertEqual(
                game["game_id"],
                game["sleeper_game_id"]
            )

        for identity in result["identities"]:
            self.assertIsNone(
                identity["legacy_game_id"]
            )

    def test_same_week_preserves_historical_ids(self):
        result = self.evaluate(
            previous_snapshot=self.previous
        )

        self.assertEqual(
            result["transition"]["type"],
            "SAME_PERIOD"
        )

        self.assertTrue(
            result["transition"][
                "preserve_existing_game_ids"
            ]
        )

        expected = {
            game["game_id"]
            for game in self.previous["games"]
        }

        actual = {
            game["game_id"]
            for game in result["schedule"]["games"]
        }

        self.assertEqual(actual, expected)

    def test_next_week_initializes_new_sleeper_ids(self):
        self.fetch.return_value = (
            self.next_week_payload()
        )

        result = self.evaluate(
            previous_snapshot=self.previous,
            week=14
        )

        self.assertTrue(result["valid"])

        self.assertEqual(
            result["transition"]["type"],
            "NEXT_REPORTING_WEEK"
        )

        self.assertEqual(
            result["transition"]["previous_period"],
            {
                "season": 2026,
                "week": 13,
                "season_type": "REG"
            }
        )

        self.assertEqual(
            result["transition"]["current_period"],
            {
                "season": 2026,
                "week": 14,
                "season_type": "REG"
            }
        )

        self.assertTrue(
            result["transition"][
                "initialize_new_game_ids"
            ]
        )

        self.assertFalse(
            result["transition"][
                "preserve_existing_game_ids"
            ]
        )

        self.assertEqual(
            result["schedule"]["week"],
            14
        )

        self.assertEqual(
            result["schedule"]["game_count"],
            16
        )

        for game in result["schedule"]["games"]:
            self.assertEqual(
                game["game_id"],
                game["sleeper_game_id"]
            )

        self.fetch.assert_called_once_with(
            2026, 14, "REG"
        )

    def test_repeated_new_week_collection_preserves_ids(self):
        self.fetch.return_value = (
            self.next_week_payload()
        )

        first = self.evaluate(
            previous_snapshot=self.previous,
            week=14
        )

        second = self.evaluate(
            previous_snapshot=first["schedule"],
            week=14
        )

        self.assertEqual(
            second["transition"]["type"],
            "SAME_PERIOD"
        )

        self.assertEqual(
            first["schedule"],
            second["schedule"]
        )

        self.assertEqual(
            first["identities"],
            second["identities"]
        )

    def test_rejects_backward_reporting_week(self):
        self.previous["week"] = 14

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "BACKWARD_REPORTING_PERIOD"
        ):
            self.evaluate(
                previous_snapshot=self.previous
            )

        self.fetch.assert_called_once()
        self.sleep.assert_not_called()

    def test_rejects_skipped_reporting_week(self):
        self.previous["week"] = 11

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "SKIPPED_REPORTING_PERIOD"
        ):
            self.evaluate(
                previous_snapshot=self.previous
            )

        self.fetch.assert_called_once()
        self.sleep.assert_not_called()

    def test_rejects_unsupported_season_transition(self):
        self.previous["season"] = 2025

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "SEASON_TRANSITION_REQUIRES_VALIDATION"
        ):
            self.evaluate(
                previous_snapshot=self.previous
            )

        self.fetch.assert_called_once()
        self.sleep.assert_not_called()

    def test_rejects_unsupported_postseason_transition(self):
        self.previous["season_type"] = "POST"

        with self.assertRaisesRegex(
            bridge.SleeperScheduleValidationError,
            "INVALID_PREVIOUS_TRANSITION_PERIOD"
        ):
            self.evaluate(
                previous_snapshot=self.previous
            )

        self.fetch.assert_called_once()
        self.sleep.assert_not_called()

    def test_recovers_from_inconsistency_during_transition(self):
        valid = self.next_week_payload()

        incomplete = copy.deepcopy(valid)

        incomplete["weekly_scores"].pop()

        self.fetch.side_effect = [
            incomplete,
            valid
        ]

        result = self.evaluate(
            previous_snapshot=self.previous,
            week=14
        )

        self.assertTrue(result["valid"])

        self.assertEqual(
            result["transition"]["type"],
            "NEXT_REPORTING_WEEK"
        )

        self.assertEqual(
            result["consistency"]["attempt_count"],
            2
        )

        self.assertTrue(
            result["consistency"]["recovered"]
        )

        self.assertEqual(
            result["schedule"]["game_count"],
            16
        )

        self.sleep.assert_called_once_with(5)

    def test_preserves_previous_week_practice_observations(self):
        original = copy.deepcopy(
            self.previous
        )

        self.fetch.return_value = (
            self.next_week_payload()
        )

        result = self.evaluate(
            previous_snapshot=self.previous,
            week=14
        )

        self.assertEqual(
            self.previous,
            original
        )

        self.assertNotIn(
            "events",
            result["schedule"]
        )

        self.assertFalse(
            result["transition"][
                "carry_forward_practice_events"
            ]
        )

        previous_ids = {
            game["game_id"]
            for game in self.previous["games"]
        }

        current_ids = {
            game["game_id"]
            for game in result["schedule"]["games"]
        }

        self.assertTrue(
            previous_ids.isdisjoint(current_ids)
        )

    def test_preserves_enrichment_during_week_transition(self):
        payload = self.next_week_payload()

        self.fetch.return_value = payload

        result = self.evaluate(
            previous_snapshot=self.previous,
            week=14
        )

        enrichment = result["enrichment"]

        self.assertEqual(
            enrichment["week"],
            14
        )

        self.assertEqual(
            len(enrichment["games"]),
            16
        )

        for game in enrichment["games"]:
            self.assertEqual(
                game["broadcast"]["channel"],
                "FOX"
            )

            self.assertEqual(
                game["weather"]["wind_speed"],
                10
            )

            self.assertEqual(
                game["venue"]["stadium_details"]["name"],
                "Example Stadium"
            )

        self.assertEqual(
            result["diagnostics"]["raw_weekly_scores"],
            payload["weekly_scores"]
        )

        self.assertEqual(
            result["diagnostics"]["raw_season_schedule"],
            payload["season_schedule"]
        )

        self.assertEqual(
            result["collection"],
            payload["collection"]
        )

    def test_rejects_missing_transition_output(self):
        result = bridge.validate_sleeper_collection(
            self.payload
        )

        result.pop("transition", None)

        with patch(
            "nfl_sleeper_schedule_bridge."
            "validate_sleeper_collection",
            return_value=result
        ):
            with self.assertRaisesRegex(
                bridge.SleeperScheduleBridgeError,
                "reporting-period transition information"
            ):
                self.evaluate()

        self.sleep.assert_not_called()

    def test_rejects_inconsistent_transition_period(self):
        result = bridge.validate_sleeper_collection(
            self.payload
        )

        result["transition"]["current_period"][
            "week"
        ] = 14

        with patch(
            "nfl_sleeper_schedule_bridge."
            "validate_sleeper_collection",
            return_value=result
        ):
            with self.assertRaisesRegex(
                bridge.SleeperScheduleBridgeError,
                "inconsistent reporting-period"
            ):
                self.evaluate()

        self.sleep.assert_not_called()

    def test_rejects_inconsistent_identity_flags(self):
        result = bridge.validate_sleeper_collection(
            self.payload
        )

        result["transition"][
            "preserve_existing_game_ids"
        ] = True

        with patch(
            "nfl_sleeper_schedule_bridge."
            "validate_sleeper_collection",
            return_value=result
        ):
            with self.assertRaisesRegex(
                bridge.SleeperScheduleBridgeError,
                "inconsistent game identity"
            ):
                self.evaluate()

        self.sleep.assert_not_called()

    def test_rejects_unsafe_publication_or_carry_forward_flags(self):
        for field in [
            "publication_authorized",
            "carry_forward_practice_events"
        ]:
            with self.subTest(field=field):
                result = bridge.validate_sleeper_collection(
                    self.payload
                )

                result["transition"][field] = True

                with patch(
                    "nfl_sleeper_schedule_bridge."
                    "validate_sleeper_collection",
                    return_value=result
                ):
                    with self.assertRaisesRegex(
                        bridge.SleeperScheduleBridgeError,
                        "injury publication safeguards"
                    ):
                        self.evaluate()

        self.sleep.assert_not_called()


if __name__ == "__main__":
    unittest.main()
