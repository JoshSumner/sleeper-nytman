#!/usr/bin/env python3
"""Regression tests for persistent Sleeper schedule assets."""

import copy
import hashlib
import json
import tempfile
import unittest

from pathlib import Path
from unittest.mock import patch

import persist_nfl_sleeper_schedule as persistence
import nfl_sleeper_schedule_bridge as bridge

from nfl_sleeper_schedule_reader import (
    SleeperScheduleReadError
)

from test_nfl_sleeper_schedule_bridge import (
    fixtures,
    historical_snapshot
)


class SchedulePersistenceTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        payload = fixtures()

        previous = historical_snapshot(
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
                    previous_snapshot=previous
                )
            )

    def setUp(self):
        self.collection = copy.deepcopy(
            self.valid_collection
        )

        temporary = tempfile.TemporaryDirectory()

        self.addCleanup(temporary.cleanup)

        self.directory = Path(temporary.name)

        self.collection_path = (
            self.directory / "collection.json"
        )

        self.output_directory = (
            self.directory / "nfl-schedule-data"
        )

        self.manifest_path = (
            self.output_directory / "current.json"
        )

    def write_collection(self):
        self.collection_path.write_text(
            json.dumps(self.collection),
            encoding="utf-8"
        )

    def build(self):
        self.write_collection()

        return persistence.build_schedule_assets(
            self.collection_path
        )

    def persist(self):
        self.write_collection()

        return persistence.persist_schedule_assets(
            self.collection_path,
            self.output_directory
        )

    def read_json(self, path):
        return json.loads(
            path.read_text(encoding="utf-8")
        )

    def read_asset(self, manifest, name):
        return self.read_json(
            self.output_directory
            / manifest["assets"][name]
        )

    def set_collection_time(self, started, completed):
        self.collection["collection"][
            "started_at"
        ] = started

        self.collection["collection"][
            "completed_at"
        ] = completed

    def test_builds_three_schedule_assets(self):
        common, assets = self.build()

        self.assertEqual(
            set(assets),
            {
                "nfl_schedule.json",
                "nfl_schedule_enrichment.json",
                "nfl_schedule_diagnostics.json"
            }
        )

        self.assertEqual(common["source"], "Sleeper")
        self.assertEqual(common["schema_version"], 2)

    def test_uses_shared_deterministic_collection_identity(self):
        common, assets = self.build()

        expected = hashlib.sha256(
            persistence.canonical_json(
                self.collection
            )
        ).hexdigest()

        self.assertEqual(
            common["collection_id"],
            expected
        )

        for asset in assets.values():
            self.assertEqual(
                asset["collection_id"],
                expected
            )

        repeated, repeated_assets = self.build()

        self.assertEqual(common, repeated)
        self.assertEqual(assets, repeated_assets)

    def test_preserves_reporting_period_and_timestamp(self):
        common, assets = self.build()

        for asset in assets.values():
            self.assertEqual(asset["season"], 2026)
            self.assertEqual(asset["week"], 13)
            self.assertEqual(asset["season_type"], "REG")

            self.assertEqual(
                asset["collected_at"],
                self.collection["collection"][
                    "completed_at"
                ]
            )

    def test_preserves_operational_games_and_identities(self):
        manifest = self.persist()

        schedule = self.read_asset(
            manifest,
            "schedule"
        )

        self.assertEqual(
            schedule["games"],
            self.collection["schedule"]["games"]
        )

        self.assertEqual(
            schedule["identities"],
            self.collection["identities"]
        )

        self.assertEqual(
            schedule["game_count"],
            16
        )

        self.assertEqual(
            schedule["scheduled_team_count"],
            32
        )

        self.assertEqual(
            schedule["teams_without_games"],
            []
        )

    def test_preserves_complete_enrichment(self):
        manifest = self.persist()

        enrichment = self.read_asset(
            manifest,
            "enrichment"
        )

        self.assertEqual(
            enrichment["enrichment"],
            self.collection["enrichment"]
        )

    def test_preserves_raw_responses_and_diagnostics(self):
        manifest = self.persist()

        diagnostics = self.read_asset(
            manifest,
            "diagnostics"
        )

        for field in [
            "collection",
            "consistency",
            "diagnostics"
        ]:
            with self.subTest(field=field):
                self.assertEqual(
                    diagnostics[field],
                    self.collection[field]
                )

        self.assertEqual(
            diagnostics["validation"],
            {
                "valid": True,
                "error_count": 0,
                "errors": []
            }
        )

    def test_does_not_authorize_publication_or_live_scoring(self):
        manifest = self.persist()

        self.assertFalse(
            manifest["injury_publication_authorized"]
        )

        self.assertFalse(
            manifest["live_scoring_feed"]
        )

        for name in manifest["assets"]:
            asset = self.read_asset(
                manifest,
                name
            )

            self.assertFalse(
                asset["live_scoring_feed"]
            )

        diagnostics = self.read_asset(
            manifest,
            "diagnostics"
        )

        self.assertFalse(
            diagnostics["publication_authorized"]
        )

    def test_rejects_missing_collection(self):
        with self.assertRaises(
            SleeperScheduleReadError
        ):
            persistence.persist_schedule_assets(
                self.collection_path,
                self.output_directory
            )

        self.assertFalse(
            self.manifest_path.exists()
        )

    def test_rejects_invalid_collection(self):
        self.collection["valid"] = False

        with self.assertRaises(
            SleeperScheduleReadError
        ):
            self.persist()

        self.assertFalse(
            self.manifest_path.exists()
        )

    def test_rejects_invalid_collection_timestamps(self):
        for value in [
            None,
            "invalid",
            "2026-12-04T12:00:00"
        ]:
            with self.subTest(value=value):
                self.collection = copy.deepcopy(
                    self.valid_collection
                )

                self.collection["collection"][
                    "completed_at"
                ] = value

                with self.assertRaises(ValueError):
                    self.build()

    def test_rejects_reversed_collection_timestamps(self):
        self.set_collection_time(
            "2026-12-04T14:00:00Z",
            "2026-12-04T13:00:00Z"
        )

        with self.assertRaisesRegex(
            ValueError,
            "timestamps are inconsistent"
        ):
            self.build()

    def test_rejects_enrichment_period_mismatch(self):
        self.collection["enrichment"]["week"] = 14

        with self.assertRaisesRegex(
            ValueError,
            "enrichment reporting period mismatch"
        ):
            self.build()

    def test_rejects_incomplete_enrichment_coverage(self):
        self.collection["enrichment"]["games"].pop()

        with self.assertRaisesRegex(
            ValueError,
            "enrichment game coverage mismatch"
        ):
            self.build()

    def test_writes_complete_generation_and_manifest(self):
        manifest = self.persist()

        self.assertEqual(
            self.read_json(self.manifest_path),
            manifest
        )

        for relative_path in manifest["assets"].values():
            path = (
                self.output_directory / relative_path
            )

            self.assertTrue(path.is_file())

            asset = self.read_json(path)

            self.assertEqual(
                asset["collection_id"],
                manifest["collection_id"]
            )

    def test_reuses_identical_existing_generation(self):
        first = self.persist()
        second = self.persist()

        self.assertEqual(first, second)

        generations = list(
            (
                self.output_directory / "collections"
            ).iterdir()
        )

        self.assertEqual(len(generations), 1)

    def test_rejects_older_collection(self):
        self.set_collection_time(
            "2026-12-04T14:00:00Z",
            "2026-12-04T14:00:02Z"
        )

        self.persist()

        original = self.manifest_path.read_bytes()

        self.set_collection_time(
            "2026-12-04T13:00:00Z",
            "2026-12-04T13:00:02Z"
        )

        with self.assertRaisesRegex(
            RuntimeError,
            "Cannot replace a newer schedule collection"
        ):
            self.persist()

        self.assertEqual(
            self.manifest_path.read_bytes(),
            original
        )

    def test_rejects_conflicting_collection_timestamp(self):
        self.persist()

        original = self.manifest_path.read_bytes()

        self.collection["diagnostics"][
            "test_metadata"
        ] = "different collection"

        with self.assertRaisesRegex(
            RuntimeError,
            "Conflicting schedule collection timestamp"
        ):
            self.persist()

        self.assertEqual(
            self.manifest_path.read_bytes(),
            original
        )

    def test_preserves_manifest_when_asset_write_fails(self):
        self.set_collection_time(
            "2026-12-04T13:00:00Z",
            "2026-12-04T13:00:02Z"
        )

        previous = self.persist()

        original = self.manifest_path.read_bytes()

        self.set_collection_time(
            "2026-12-04T14:00:00Z",
            "2026-12-04T14:00:02Z"
        )

        original_writer = persistence.write_collection

        def failing_writer(value, path):
            if Path(path).name == (
                "nfl_schedule_enrichment.json"
            ):
                raise OSError("Asset write failed")

            return original_writer(value, path)

        with patch(
            "persist_nfl_sleeper_schedule.write_collection",
            side_effect=failing_writer
        ):
            with self.assertRaisesRegex(
                OSError,
                "Asset write failed"
            ):
                self.persist()

        self.assertEqual(
            self.manifest_path.read_bytes(),
            original
        )

        for name in previous["assets"]:
            self.read_asset(previous, name)

    def test_preserves_manifest_when_pointer_update_fails(self):
        self.set_collection_time(
            "2026-12-04T13:00:00Z",
            "2026-12-04T13:00:02Z"
        )

        previous = self.persist()

        original = self.manifest_path.read_bytes()

        self.set_collection_time(
            "2026-12-04T14:00:00Z",
            "2026-12-04T14:00:02Z"
        )

        original_writer = persistence.write_collection

        def failing_writer(value, path):
            if Path(path).name == "current.json":
                raise OSError("Manifest update failed")

            return original_writer(value, path)

        with patch(
            "persist_nfl_sleeper_schedule.write_collection",
            side_effect=failing_writer
        ):
            with self.assertRaisesRegex(
                OSError,
                "Manifest update failed"
            ):
                self.persist()

        self.assertEqual(
            self.manifest_path.read_bytes(),
            original
        )

        for name in previous["assets"]:
            self.read_asset(previous, name)

    def test_rejects_corrupted_existing_generation(self):
        manifest = self.persist()

        original = self.manifest_path.read_bytes()

        schedule_path = (
            self.output_directory
            / manifest["assets"]["schedule"]
        )

        schedule = self.read_json(schedule_path)

        schedule["game_count"] = 99

        schedule_path.write_text(
            json.dumps(schedule),
            encoding="utf-8"
        )

        with self.assertRaisesRegex(
            RuntimeError,
            "Stored schedule asset differs"
        ):
            self.persist()

        self.assertEqual(
            self.manifest_path.read_bytes(),
            original
        )


    def write_json(self, path, value):
        path.write_text(
            json.dumps(value),
            encoding="utf-8"
        )

    def validate_manifest(self):
        return persistence.validate_stored_manifest(
            self.output_directory
        )

    def assert_manifest_rejected(self, field, value, message):
        manifest = self.persist()

        manifest[field] = value

        self.write_json(
            self.manifest_path,
            manifest
        )

        with self.assertRaisesRegex(
            RuntimeError,
            message
        ):
            self.validate_manifest()

    def reporting_period(
        self,
        week=13,
        season=2026,
        season_type="REG"
    ):
        return {
            "season": season,
            "week": week,
            "season_type": season_type
        }

    def transition_metadata(
        self,
        previous,
        current,
        transition_type="SAME_PERIOD"
    ):
        return {
            "type": transition_type,
            "previous_period": previous,
            "current_period": current,
            "publication_authorized": False,
            "carry_forward_practice_events": False
        }

    # Enrichment identity validation

    def test_rejects_duplicate_enrichment_identity(self):
        games = self.collection["enrichment"]["games"]

        games[1]["sleeper_game_id"] = (
            games[0]["sleeper_game_id"]
        )

        with self.assertRaisesRegex(
            ValueError,
            "Duplicate enrichment game identity"
        ):
            self.build()

    def test_rejects_missing_enrichment_identity(self):
        del self.collection["enrichment"]["games"][0][
            "sleeper_game_id"
        ]

        with self.assertRaisesRegex(
            ValueError,
            "Invalid enrichment game identity"
        ):
            self.build()

    def test_rejects_unexpected_enrichment_identity(self):
        self.collection["enrichment"]["games"][0][
            "sleeper_game_id"
        ] = "unexpected-game"

        with self.assertRaisesRegex(
            ValueError,
            "Schedule enrichment game identity mismatch"
        ):
            self.build()

    def test_rejects_invalid_enrichment_record(self):
        self.collection["enrichment"]["games"][0] = None

        with self.assertRaisesRegex(
            ValueError,
            "Invalid schedule enrichment game"
        ):
            self.build()

    def test_accepts_reordered_enrichment_records(self):
        self.collection["enrichment"]["games"].reverse()

        manifest = self.persist()

        asset = self.read_asset(
            manifest,
            "enrichment"
        )

        self.assertEqual(
            asset["enrichment"],
            self.collection["enrichment"]
        )

        self.assertEqual(
            self.validate_manifest(),
            manifest
        )

    def test_accepts_unavailable_optional_enrichment(self):
        game = self.collection["enrichment"]["games"][0]

        game["broadcast"] = None
        game["venue"] = None
        game["weather"] = None

        manifest = self.persist()

        asset = self.read_asset(
            manifest,
            "enrichment"
        )

        saved = asset["enrichment"]["games"][0]

        self.assertIsNone(saved["broadcast"])
        self.assertIsNone(saved["venue"])
        self.assertIsNone(saved["weather"])

        self.assertEqual(
            self.validate_manifest(),
            manifest
        )

    # Stored manifest integrity validation

    def test_validates_complete_stored_manifest(self):
        manifest = self.persist()

        self.assertEqual(
            self.validate_manifest(),
            manifest
        )

        self.assertEqual(
            manifest["schema_version"],
            2
        )

        self.assertEqual(
            set(manifest["asset_hashes"]),
            {
                "schedule",
                "enrichment",
                "diagnostics"
            }
        )

        for name in manifest["assets"]:
            with self.subTest(asset=name):
                asset = self.read_asset(
                    manifest,
                    name
                )

                self.assertEqual(
                    manifest["asset_hashes"][name],
                    hashlib.sha256(
                        persistence.canonical_json(asset)
                    ).hexdigest()
                )

    def test_rejects_missing_stored_manifest(self):
        with self.assertRaisesRegex(
            RuntimeError,
            "Stored schedule manifest is missing"
        ):
            self.validate_manifest()

    def test_rejects_unsupported_stored_schema(self):
        self.assert_manifest_rejected(
            "schema_version",
            1,
            "Unsupported stored schedule schema version"
        )

    def test_rejects_unexpected_stored_provider(self):
        self.assert_manifest_rejected(
            "source",
            "Unknown",
            "Unexpected stored schedule provider"
        )

    def test_rejects_invalid_stored_collection_id(self):
        self.assert_manifest_rejected(
            "collection_id",
            "invalid-collection-id",
            "Invalid stored schedule collection ID"
        )

    def test_rejects_unsafe_stored_asset_paths(self):
        manifest = self.persist()

        manifest["assets"]["schedule"] = (
            "../nfl_schedule.json"
        )

        self.write_json(
            self.manifest_path,
            manifest
        )

        with self.assertRaisesRegex(
            RuntimeError,
            "Invalid stored schedule asset paths"
        ):
            self.validate_manifest()

    def test_rejects_missing_stored_asset(self):
        manifest = self.persist()

        path = (
            self.output_directory
            / manifest["assets"]["enrichment"]
        )

        path.unlink()

        with self.assertRaisesRegex(
            RuntimeError,
            "Stored schedule asset is missing"
        ):
            self.validate_manifest()

    def test_rejects_invalid_stored_asset_hash(self):
        manifest = self.persist()

        manifest["asset_hashes"]["schedule"] = (
            "invalid-hash"
        )

        self.write_json(
            self.manifest_path,
            manifest
        )

        with self.assertRaisesRegex(
            RuntimeError,
            "Invalid stored schedule asset hashes"
        ):
            self.validate_manifest()

    def test_rejects_modified_enrichment_content(self):
        manifest = self.persist()

        path = (
            self.output_directory
            / manifest["assets"]["enrichment"]
        )

        asset = self.read_json(path)

        asset["enrichment"]["games"][0][
            "weather"
        ] = None

        asset["test_corruption"] = True

        self.write_json(path, asset)

        with self.assertRaisesRegex(
            RuntimeError,
            "Stored schedule asset differs"
        ):
            self.validate_manifest()

    def test_rejects_modified_diagnostic_content(self):
        manifest = self.persist()

        path = (
            self.output_directory
            / manifest["assets"]["diagnostics"]
        )

        asset = self.read_json(path)

        asset["diagnostics"][
            "test_corruption"
        ] = True

        self.write_json(path, asset)

        with self.assertRaisesRegex(
            RuntimeError,
            "Stored schedule asset differs"
        ):
            self.validate_manifest()

    def test_rejects_inconsistent_asset_metadata(self):
        manifest = self.persist()

        path = (
            self.output_directory
            / manifest["assets"]["schedule"]
        )

        asset = self.read_json(path)

        asset["week"] = 14

        self.write_json(path, asset)

        manifest["asset_hashes"]["schedule"] = (
            persistence.asset_content_hash(asset)
        )

        self.write_json(
            self.manifest_path,
            manifest
        )

        with self.assertRaisesRegex(
            RuntimeError,
            "Stored schedule asset metadata mismatch"
        ):
            self.validate_manifest()

    def test_rejects_unsafe_stored_publication_flags(self):
        for field in [
            "live_scoring_feed",
            "injury_publication_authorized"
        ]:
            with self.subTest(field=field):
                manifest = self.persist()

                modified = copy.deepcopy(manifest)

                modified[field] = True

                self.write_json(
                    self.manifest_path,
                    modified
                )

                with self.assertRaisesRegex(
                    RuntimeError,
                    "Invalid stored schedule publication safeguards"
                ):
                    self.validate_manifest()

                self.write_json(
                    self.manifest_path,
                    manifest
                )

    # Reporting-period progression safeguards

    def test_accepts_valid_same_period_progression(self):
        period = self.reporting_period()

        persistence.validate_reporting_period_progression(
            period,
            period,
            self.transition_metadata(
                period,
                period
            )
        )

    def test_accepts_same_week_during_injury_snapshot_rollover(self):
        previous = self.reporting_period(week=13)
        current = self.reporting_period(week=14)

        persistence.validate_reporting_period_progression(
            current,
            current,
            self.transition_metadata(
                previous,
                current,
                "NEXT_REPORTING_WEEK"
            )
        )

    def test_accepts_valid_next_reporting_week(self):
        previous = self.reporting_period(week=13)
        current = self.reporting_period(week=14)

        persistence.validate_reporting_period_progression(
            previous,
            current,
            self.transition_metadata(
                previous,
                current,
                "NEXT_REPORTING_WEEK"
            )
        )

    def test_rejects_backward_reporting_period(self):
        previous = self.reporting_period(week=13)
        current = self.reporting_period(week=12)

        with self.assertRaisesRegex(
            RuntimeError,
            "Cannot replace a newer reporting period"
        ):
            persistence.validate_reporting_period_progression(
                previous,
                current,
                self.transition_metadata(
                    previous,
                    current
                )
            )

    def test_rejects_skipped_reporting_week(self):
        previous = self.reporting_period(week=13)
        current = self.reporting_period(week=15)

        with self.assertRaisesRegex(
            RuntimeError,
            "Cannot skip an unverified reporting week"
        ):
            persistence.validate_reporting_period_progression(
                previous,
                current,
                self.transition_metadata(
                    previous,
                    current,
                    "NEXT_REPORTING_WEEK"
                )
            )

    def test_rejects_unsupported_season_transition(self):
        previous = self.reporting_period(
            week=18,
            season=2026
        )

        current = self.reporting_period(
            week=1,
            season=2027
        )

        with self.assertRaisesRegex(
            RuntimeError,
            "Unsupported schedule season transition"
        ):
            persistence.validate_reporting_period_progression(
                previous,
                current,
                self.transition_metadata(
                    previous,
                    current,
                    "NEXT_REPORTING_WEEK"
                )
            )

    def test_rejects_unsupported_postseason_transition(self):
        previous = self.reporting_period(week=18)

        current = self.reporting_period(
            week=1,
            season_type="POST"
        )

        with self.assertRaisesRegex(
            RuntimeError,
            "Unsupported schedule season-type transition"
        ):
            persistence.validate_reporting_period_progression(
                previous,
                current,
                self.transition_metadata(
                    previous,
                    current,
                    "NEXT_REPORTING_WEEK"
                )
            )

    def test_rejects_incorrect_transition_current_period(self):
        previous = self.reporting_period(week=13)
        current = self.reporting_period(week=14)

        transition = self.transition_metadata(
            previous,
            self.reporting_period(week=15),
            "NEXT_REPORTING_WEEK"
        )

        with self.assertRaisesRegex(
            RuntimeError,
            "Schedule transition current period mismatch"
        ):
            persistence.validate_reporting_period_progression(
                previous,
                current,
                transition
            )

    def test_rejects_incorrect_transition_previous_period(self):
        previous = self.reporting_period(week=13)
        current = self.reporting_period(week=14)

        transition = self.transition_metadata(
            self.reporting_period(week=12),
            current,
            "NEXT_REPORTING_WEEK"
        )

        with self.assertRaisesRegex(
            RuntimeError,
            "Schedule transition previous period mismatch"
        ):
            persistence.validate_reporting_period_progression(
                previous,
                current,
                transition
            )

    def test_rejects_invalid_transition_type_or_flags(self):
        previous = self.reporting_period(week=13)
        current = self.reporting_period(week=14)

        for field, value, message in [
            (
                "type",
                "SAME_PERIOD",
                "Next reporting week requires a validated transition"
            ),
            (
                "publication_authorized",
                True,
                "Invalid schedule transition safeguards"
            ),
            (
                "carry_forward_practice_events",
                True,
                "Invalid schedule transition safeguards"
            )
        ]:
            with self.subTest(field=field):
                transition = self.transition_metadata(
                    previous,
                    current,
                    "NEXT_REPORTING_WEEK"
                )

                transition[field] = value

                with self.assertRaisesRegex(
                    RuntimeError,
                    message
                ):
                    persistence.validate_reporting_period_progression(
                        previous,
                        current,
                        transition
                    )

    # Last known good protection

    def test_preserves_previous_generation_after_invalid_enrichment(self):
        previous = self.persist()

        original_manifest = (
            self.manifest_path.read_bytes()
        )

        original_assets = {
            name: (
                self.output_directory / relative_path
            ).read_bytes()
            for name, relative_path
            in previous["assets"].items()
        }

        self.collection["enrichment"]["games"][0][
            "sleeper_game_id"
        ] = "unexpected-game"

        with self.assertRaisesRegex(
            ValueError,
            "Schedule enrichment game identity mismatch"
        ):
            self.persist()

        self.assertEqual(
            self.manifest_path.read_bytes(),
            original_manifest
        )

        for name, relative_path in previous["assets"].items():
            self.assertEqual(
                (
                    self.output_directory / relative_path
                ).read_bytes(),
                original_assets[name]
            )

        self.assertEqual(
            self.validate_manifest(),
            previous
        )

    def test_accepts_newer_same_week_collection_and_preserves_history(self):
        self.set_collection_time(
            "2026-12-04T01:00:00Z",
            "2026-12-04T01:00:02Z"
        )

        previous = self.persist()

        original_assets = {
            name: (
                self.output_directory / relative_path
            ).read_bytes()
            for name, relative_path
            in previous["assets"].items()
        }

        self.set_collection_time(
            "2026-12-04T17:00:00Z",
            "2026-12-04T17:00:02Z"
        )

        current = self.persist()

        self.assertNotEqual(
            previous["collection_id"],
            current["collection_id"]
        )

        self.assertEqual(
            previous["week"],
            current["week"]
        )

        self.assertEqual(
            self.validate_manifest(),
            current
        )

        for name, relative_path in previous["assets"].items():
            self.assertEqual(
                (
                    self.output_directory / relative_path
                ).read_bytes(),
                original_assets[name]
            )

        generations = list(
            (
                self.output_directory / "collections"
            ).iterdir()
        )

        self.assertEqual(
            len(generations),
            2
        )


if __name__ == "__main__":
    unittest.main()
