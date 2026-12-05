#!/usr/bin/env python3
"""Regression tests for shared Sleeper schedule collection."""

import copy
import io
import json
import tempfile
import unittest

from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import collect_nfl_sleeper_schedule as collector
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


class SharedScheduleCollectionTests(unittest.TestCase):

    def setUp(self):
        self.payload = fixtures()

        self.previous = historical_snapshot(
            self.payload
        )

        with patch(
            "nfl_sleeper_schedule_bridge."
            "fetch_sleeper_schedule",
            return_value=self.payload
        ):
            self.result = (
                bridge.get_validated_sleeper_schedule(
                    2026,
                    13,
                    "REG",
                    previous_snapshot=self.previous
                )
            )

        temporary = tempfile.TemporaryDirectory()

        self.addCleanup(temporary.cleanup)

        self.directory = Path(temporary.name)

        self.snapshot_path = (
            self.directory / "previous.json"
        )

        self.output_path = (
            self.directory
            / "sleeper-schedule"
            / "nfl_schedule_collection.json"
        )

        period_patcher = patch(
            "collect_nfl_sleeper_schedule."
            "fetch_current_period",
            return_value=copy.deepcopy(PERIOD)
        )

        bridge_patcher = patch(
            "collect_nfl_sleeper_schedule."
            "get_validated_sleeper_schedule",
            return_value=self.result
        )

        self.period = period_patcher.start()
        self.validate = bridge_patcher.start()

        self.addCleanup(period_patcher.stop)
        self.addCleanup(bridge_patcher.stop)

    def write_snapshot(self, snapshot):
        self.snapshot_path.write_text(
            json.dumps(snapshot),
            encoding="utf-8"
        )

    def test_loads_existing_historical_snapshot(self):
        self.write_snapshot(self.previous)

        result = collector.load_previous_snapshot(
            self.snapshot_path
        )

        self.assertEqual(
            result,
            self.previous
        )

    def test_requires_previous_snapshot_by_default(self):
        with self.assertRaisesRegex(
            FileNotFoundError,
            "Previous snapshot is unavailable"
        ):
            collector.load_previous_snapshot(
                self.snapshot_path
            )

    def test_allows_explicit_initial_collection(self):
        result = collector.load_previous_snapshot(
            self.snapshot_path,
            allow_initial=True
        )

        self.assertIsNone(result)

    def test_rejects_malformed_historical_json(self):
        self.snapshot_path.write_text(
            "not valid JSON",
            encoding="utf-8"
        )

        with self.assertRaises(
            json.JSONDecodeError
        ):
            collector.load_previous_snapshot(
                self.snapshot_path,
                allow_initial=True
            )

    def test_rejects_nonobject_historical_snapshot(self):
        self.write_snapshot([])

        with self.assertRaisesRegex(
            ValueError,
            "Previous snapshot must be a JSON object"
        ):
            collector.load_previous_snapshot(
                self.snapshot_path
            )

    def test_rejects_missing_or_empty_historical_games(self):
        for snapshot in [
            {},
            {"games": []},
            {"games": "invalid"}
        ]:
            with self.subTest(snapshot=snapshot):
                self.write_snapshot(snapshot)

                with self.assertRaisesRegex(
                    ValueError,
                    "no valid game schedule"
                ):
                    collector.load_previous_snapshot(
                        self.snapshot_path
                    )

    def test_collects_validated_sleeper_schedule(self):
        result = collector.collect_schedule(
            self.previous
        )

        self.assertTrue(result["valid"])

        self.assertEqual(
            result["schedule"]["source"],
            "Sleeper"
        )

        self.assertEqual(
            result["schedule"]["game_count"],
            16
        )

        self.validate.assert_called_once_with(
            season=2026,
            week=13,
            season_type="REG",
            previous_snapshot=self.previous
        )

    def test_checks_reporting_period_before_and_after(self):
        collector.collect_schedule(
            self.previous
        )

        self.assertEqual(
            self.period.call_count,
            2
        )

    def test_rejects_invalid_bridge_result(self):
        self.validate.return_value = {
            "valid": False
        }

        with self.assertRaisesRegex(
            RuntimeError,
            "collection is invalid"
        ):
            collector.collect_schedule(
                self.previous
            )

    def test_rejects_schedule_period_mismatch(self):
        invalid = copy.deepcopy(self.result)

        invalid["schedule"]["week"] = 14

        self.validate.return_value = invalid

        with self.assertRaisesRegex(
            RuntimeError,
            "reporting period mismatch"
        ):
            collector.collect_schedule(
                self.previous
            )

    def test_rejects_unexpected_schedule_provider(self):
        invalid = copy.deepcopy(self.result)

        invalid["schedule"]["source"] = "Unknown"

        self.validate.return_value = invalid

        with self.assertRaisesRegex(
            RuntimeError,
            "Unexpected schedule provider"
        ):
            collector.collect_schedule(
                self.previous
            )

    def test_rejects_reporting_period_change_during_collection(self):
        self.period.side_effect = [
            copy.deepcopy(PERIOD),
            {
                **PERIOD,
                "week": 14
            }
        ]

        with self.assertRaisesRegex(
            RuntimeError,
            "reporting period changed during collection"
        ):
            collector.collect_schedule(
                self.previous
            )

        self.assertEqual(
            self.period.call_count,
            2
        )

    def test_propagates_schedule_retrieval_failure(self):
        self.validate.side_effect = RuntimeError(
            "Sleeper unavailable"
        )

        with self.assertRaisesRegex(
            RuntimeError,
            "Sleeper unavailable"
        ):
            collector.collect_schedule(
                self.previous
            )

        self.period.assert_called_once()

    def test_preserves_all_collection_metadata(self):
        result = collector.collect_schedule(
            self.previous
        )

        for field in [
            "schedule",
            "enrichment",
            "diagnostics",
            "collection",
            "identities",
            "transition",
            "consistency"
        ]:
            with self.subTest(field=field):
                self.assertEqual(
                    result[field],
                    self.result[field]
                )

    def test_writes_complete_collection_file(self):
        collector.write_collection(
            self.result,
            self.output_path
        )

        self.assertTrue(
            self.output_path.is_file()
        )

        saved = json.loads(
            self.output_path.read_text(
                encoding="utf-8"
            )
        )

        self.assertEqual(
            saved,
            self.result
        )

    def test_atomically_replaces_existing_collection(self):
        collector.write_collection(
            {"previous": True},
            self.output_path
        )

        collector.write_collection(
            self.result,
            self.output_path
        )

        saved = json.loads(
            self.output_path.read_text(
                encoding="utf-8"
            )
        )

        self.assertEqual(
            saved,
            self.result
        )

        self.assertEqual(
            list(
                self.output_path.parent.glob(
                    ".schedule-*.tmp"
                )
            ),
            []
        )

    def test_preserves_existing_file_when_serialization_fails(self):
        collector.write_collection(
            self.result,
            self.output_path
        )

        original = self.output_path.read_bytes()

        invalid = copy.deepcopy(self.result)

        invalid["invalid_value"] = object()

        with self.assertRaises(TypeError):
            collector.write_collection(
                invalid,
                self.output_path
            )

        self.assertEqual(
            self.output_path.read_bytes(),
            original
        )

        self.assertEqual(
            list(
                self.output_path.parent.glob(
                    ".schedule-*.tmp"
                )
            ),
            []
        )

    def test_preserves_existing_file_when_replacement_fails(self):
        collector.write_collection(
            self.result,
            self.output_path
        )

        original = self.output_path.read_bytes()

        with patch(
            "collect_nfl_sleeper_schedule.os.replace",
            side_effect=OSError("Replacement failed")
        ):
            with self.assertRaisesRegex(
                OSError,
                "Replacement failed"
            ):
                collector.write_collection(
                    self.result,
                    self.output_path
                )

        self.assertEqual(
            self.output_path.read_bytes(),
            original
        )

        self.assertEqual(
            list(
                self.output_path.parent.glob(
                    ".schedule-*.tmp"
                )
            ),
            []
        )

    def test_rejects_nonfinite_json_values(self):
        invalid = copy.deepcopy(self.result)

        invalid["invalid_value"] = float("nan")

        with self.assertRaises(ValueError):
            collector.write_collection(
                invalid,
                self.output_path
            )

        self.assertFalse(
            self.output_path.exists()
        )

    def test_prints_collection_and_publication_diagnostics(self):
        output = io.StringIO()

        with redirect_stdout(output):
            collector.print_summary(
                self.result,
                self.output_path
            )

        summary = output.getvalue()

        for expected in [
            "Sleeper schedule collection validated",
            "Reporting period: 2026 REG Week 13",
            "Schedule source: Sleeper",
            "Games: 16",
            "Active teams: 32",
            "Teams without games: None",
            "Reporting-period transition: SAME_PERIOD",
            "Preserved legacy game IDs: 16",
            "Collection attempts: 1",
            "Consistency retries: 0",
            "Games with broadcast information: 16",
            "Games with venue information: 16",
            "Games with weather information: 16",
            "Raw Sleeper responses preserved: Yes",
            "Publication authorized: No"
        ]:
            with self.subTest(expected=expected):
                self.assertIn(
                    expected,
                    summary
                )


if __name__ == "__main__":
    unittest.main()
