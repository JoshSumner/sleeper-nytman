#!/usr/bin/env python3
"""Regression tests for Sleeper schedule asset recovery."""

import copy
import json
import shutil
import subprocess
import tempfile
import unittest

from pathlib import Path
from unittest.mock import patch

import nfl_sleeper_schedule_bridge as bridge
import persist_nfl_sleeper_schedule as persistence
import retrieve_nfl_sleeper_schedule_assets as retrieval

from test_nfl_sleeper_schedule_bridge import (
    fixtures,
    historical_snapshot
)


REPOSITORY = "JoshSumner/sleeper-nytman"

BRANCH = "injury-report-testing"

CURRENT_RUN = 200

PREVIOUS_RUN = 100


class ScheduleAssetRetrievalTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        payload = fixtures()

        previous = historical_snapshot(payload)

        with patch(
            "nfl_sleeper_schedule_bridge."
            "fetch_sleeper_schedule",
            return_value=payload
        ):
            cls.collection = (
                bridge.get_validated_sleeper_schedule(
                    2026,
                    13,
                    "REG",
                    previous_snapshot=previous
                )
            )

    def setUp(self):
        temporary = tempfile.TemporaryDirectory()

        self.addCleanup(temporary.cleanup)

        self.directory = Path(temporary.name)

        self.collection_path = (
            self.directory / "collection.json"
        )

        self.collection_path.write_text(
            json.dumps(self.collection),
            encoding="utf-8"
        )

        self.source = (
            self.directory / "source-assets"
        )

        self.destination = (
            self.directory / "restored-assets"
        )

        self.manifest = (
            persistence.persist_schedule_assets(
                self.collection_path,
                self.source
            )
        )

        self.run = {
            "id": PREVIOUS_RUN,
            "head_branch": BRANCH,
            "conclusion": "success",
            "head_repository": {
                "full_name": REPOSITORY
            }
        }

        self.artifact = {
            "id": 300,
            "name": retrieval.ARTIFACT_NAME,
            "expired": False
        }

    def find_run(self, runs):
        with patch.object(
            retrieval,
            "github_api",
            return_value={"workflow_runs": runs}
        ):
            return retrieval.find_previous_successful_run(
                REPOSITORY,
                CURRENT_RUN,
                BRANCH
            )

    def find_artifact(self, artifacts):
        with patch.object(
            retrieval,
            "github_api",
            return_value={"artifacts": artifacts}
        ):
            return retrieval.find_schedule_artifact(
                REPOSITORY,
                PREVIOUS_RUN
            )

    def download_fixture(
        self,
        repository,
        run_id,
        destination
    ):
        self.assertEqual(repository, REPOSITORY)
        self.assertEqual(run_id, PREVIOUS_RUN)

        shutil.copytree(
            self.source,
            destination,
            dirs_exist_ok=True,
            symlinks=True
        )

    def recover(self):
        with patch.object(
            retrieval,
            "find_previous_successful_run",
            return_value=PREVIOUS_RUN
        ):
            with patch.object(
                retrieval,
                "find_schedule_artifact",
                return_value=self.artifact
            ):
                with patch.object(
                    retrieval,
                    "download_schedule_artifact",
                    side_effect=self.download_fixture
                ):
                    return (
                        retrieval.retrieve_previous_schedule_assets(
                            REPOSITORY,
                            CURRENT_RUN,
                            BRANCH,
                            self.destination
                        )
                    )

    def test_rejects_invalid_repository(self):
        for repository in [
            None,
            "",
            "invalid",
            "owner/repository/extra",
            "../repository/extra"
        ]:
            with self.subTest(repository=repository):
                with self.assertRaisesRegex(
                    retrieval.ScheduleAssetRetrievalError,
                    "Invalid GitHub repository identifier"
                ):
                    retrieval.validate_repository(
                        repository
                    )

    def test_rejects_unauthorized_branch(self):
        with patch.object(
            retrieval,
            "github_api"
        ) as api:
            with self.assertRaisesRegex(
                retrieval.ScheduleAssetRetrievalError,
                "restricted to authorized branches"
            ):
                retrieval.find_previous_successful_run(
                    REPOSITORY,
                    CURRENT_RUN,
                    "feature-test"
                )

        api.assert_not_called()

    def test_selects_production_run_without_cross_branch_recovery(self):
        production = {
            **self.run,
            "id": 101,
            "head_branch": "main"
        }

        with patch.object(
            retrieval,
            "github_api",
            return_value={"workflow_runs": [self.run, production]}
        ) as api:
            self.assertEqual(
                retrieval.find_previous_successful_run(
                    REPOSITORY,
                    CURRENT_RUN,
                    "main"
                ),
                101
            )

        self.assertIn("?branch=main&", api.call_args.args[0])

    def test_rejects_testing_history_for_production(self):
        with patch.object(
            retrieval,
            "github_api",
            return_value={"workflow_runs": [self.run]}
        ):
            with self.assertRaisesRegex(
                retrieval.ScheduleAssetRetrievalError,
                "No previous successful schedule workflow found"
            ):
                retrieval.find_previous_successful_run(
                    REPOSITORY,
                    CURRENT_RUN,
                    "main"
                )

    def test_selects_previous_successful_run(self):
        self.assertEqual(
            self.find_run([self.run]),
            PREVIOUS_RUN
        )

    def test_excludes_current_workflow_run(self):
        current = {
            **self.run,
            "id": CURRENT_RUN
        }

        self.assertEqual(
            self.find_run([current, self.run]),
            PREVIOUS_RUN
        )

    def test_excludes_ineligible_workflow_runs(self):
        failed = {
            **self.run,
            "id": 190,
            "conclusion": "failure"
        }

        other_branch = {
            **self.run,
            "id": 180,
            "head_branch": "main"
        }

        other_repository = {
            **self.run,
            "id": 170,
            "head_repository": {
                "full_name": "other/repository"
            }
        }

        self.assertEqual(
            self.find_run([
                failed,
                other_branch,
                other_repository,
                self.run
            ]),
            PREVIOUS_RUN
        )

    def test_rejects_missing_previous_run(self):
        with self.assertRaisesRegex(
            retrieval.ScheduleAssetRetrievalError,
            "No previous successful schedule workflow found"
        ):
            self.find_run([])

    def test_selects_expected_schedule_artifact(self):
        unrelated = {
            "id": 301,
            "name": "unrelated-artifact",
            "expired": False
        }

        self.assertEqual(
            self.find_artifact([
                unrelated,
                self.artifact
            ]),
            self.artifact
        )

    def test_rejects_missing_schedule_artifact(self):
        with self.assertRaisesRegex(
            retrieval.ScheduleAssetRetrievalError,
            "exactly one schedule asset artifact"
        ):
            self.find_artifact([])

    def test_rejects_duplicate_schedule_artifacts(self):
        duplicate = {
            **self.artifact,
            "id": 301
        }

        with self.assertRaisesRegex(
            retrieval.ScheduleAssetRetrievalError,
            "exactly one schedule asset artifact"
        ):
            self.find_artifact([
                self.artifact,
                duplicate
            ])

    def test_rejects_expired_schedule_artifact(self):
        expired = {
            **self.artifact,
            "expired": True
        }

        with self.assertRaisesRegex(
            retrieval.ScheduleAssetRetrievalError,
            "expired or unavailable"
        ):
            self.find_artifact([expired])

    def test_handles_github_command_failure(self):
        error = subprocess.CalledProcessError(
            1,
            ["gh", "api"]
        )

        with patch.object(
            retrieval.subprocess,
            "run",
            side_effect=error
        ):
            with self.assertRaisesRegex(
                retrieval.ScheduleAssetRetrievalError,
                "GitHub schedule artifact request failed"
            ):
                retrieval.github_api("test-endpoint")

    def test_handles_github_command_timeout(self):
        error = subprocess.TimeoutExpired(
            ["gh", "api"],
            retrieval.REQUEST_TIMEOUT
        )

        with patch.object(
            retrieval.subprocess,
            "run",
            side_effect=error
        ):
            with self.assertRaisesRegex(
                retrieval.ScheduleAssetRetrievalError,
                "GitHub schedule artifact request failed"
            ):
                retrieval.github_api("test-endpoint")

    def test_rejects_invalid_github_api_response(self):
        for response in [
            "invalid-json",
            "[]",
            "null"
        ]:
            with self.subTest(response=response):
                with patch.object(
                    retrieval,
                    "run_github_command",
                    return_value=response
                ):
                    with self.assertRaises(
                        retrieval.ScheduleAssetRetrievalError
                    ):
                        retrieval.github_api(
                            "test-endpoint"
                        )

    def test_restores_valid_current_generation(self):
        older_generation = (
            self.source
            / "collections"
            / "older-generation"
        )

        older_generation.mkdir()

        result = self.recover()

        self.assertEqual(
            result["workflow_run_id"],
            PREVIOUS_RUN
        )

        self.assertEqual(
            result["artifact_id"],
            self.artifact["id"]
        )

        self.assertEqual(
            result["manifest"],
            self.manifest
        )

        self.assertEqual(
            persistence.validate_stored_manifest(
                self.destination
            ),
            self.manifest
        )

        generations = list(
            (
                self.destination / "collections"
            ).iterdir()
        )

        self.assertEqual(len(generations), 1)

        self.assertEqual(
            generations[0].name,
            self.manifest["collection_id"]
        )

        for relative_path in (
            self.manifest["assets"].values()
        ):
            self.assertEqual(
                (
                    self.destination / relative_path
                ).read_bytes(),
                (
                    self.source / relative_path
                ).read_bytes()
            )

    def test_rejects_existing_recovery_destination(self):
        self.destination.mkdir()

        sentinel = self.destination / "existing.txt"

        sentinel.write_text(
            "preserve existing data",
            encoding="utf-8"
        )

        with self.assertRaisesRegex(
            retrieval.ScheduleAssetRetrievalError,
            "Schedule recovery destination already exists"
        ):
            self.recover()

        self.assertEqual(
            sentinel.read_text(encoding="utf-8"),
            "preserve existing data"
        )

    def test_rejects_unsupported_stored_schema(self):
        manifest = copy.deepcopy(self.manifest)

        manifest["schema_version"] = 1

        (
            self.source / "current.json"
        ).write_text(
            json.dumps(manifest),
            encoding="utf-8"
        )

        with self.assertRaisesRegex(
            retrieval.ScheduleAssetRetrievalError,
            "Unsupported stored schedule schema version"
        ):
            self.recover()

        self.assertFalse(
            self.destination.exists()
        )

    def test_rejects_corrupted_downloaded_asset(self):
        path = (
            self.source
            / self.manifest["assets"]["schedule"]
        )

        asset = json.loads(
            path.read_text(encoding="utf-8")
        )

        asset["game_count"] = 99

        path.write_text(
            json.dumps(asset),
            encoding="utf-8"
        )

        with self.assertRaisesRegex(
            retrieval.ScheduleAssetRetrievalError,
            "Stored schedule asset differs"
        ):
            self.recover()

        self.assertFalse(
            self.destination.exists()
        )

    def test_rejects_downloaded_symbolic_links(self):
        unsafe = self.source / "unsafe-link"

        unsafe.symlink_to(
            self.collection_path
        )

        with self.assertRaisesRegex(
            retrieval.ScheduleAssetRetrievalError,
            "unsafe symbolic link"
        ):
            self.recover()

        self.assertFalse(
            self.destination.exists()
        )


class ScheduleInitializationTests(unittest.TestCase):

    def setUp(self):
        temporary = tempfile.TemporaryDirectory()

        self.addCleanup(temporary.cleanup)

        self.directory = Path(temporary.name)

        self.destination = (
            self.directory / "production-schedule"
        )

    def authorize(self, **overrides):
        arguments = {
            "branch": "main",
            "event_name": "workflow_dispatch",
            "initialization_requested": True,
            "initialization_state": "NOT_INITIALIZED",
            "output_directory": self.destination
        }

        arguments.update(overrides)

        return retrieval.validate_schedule_initialization(
            **arguments
        )

    def test_authorizes_explicit_first_production_initialization(self):
        self.assertIs(
            self.authorize(),
            True
        )

        self.assertFalse(
            self.destination.exists()
        )

    def test_rejects_development_initialization(self):
        with self.assertRaisesRegex(
            retrieval.ScheduleAssetRetrievalError,
            "restricted to production"
        ):
            self.authorize(
                branch="injury-report-testing"
            )

    def test_rejects_unauthorized_initialization_branch(self):
        with self.assertRaisesRegex(
            retrieval.ScheduleAssetRetrievalError,
            "restricted to production"
        ):
            self.authorize(
                branch="feature-test"
            )

    def test_rejects_automatic_initialization(self):
        for event_name in [
            "push",
            "schedule",
            "pull_request"
        ]:
            with self.subTest(event_name=event_name):
                with self.assertRaisesRegex(
                    retrieval.ScheduleAssetRetrievalError,
                    "requires manual workflow dispatch"
                ):
                    self.authorize(
                        event_name=event_name
                    )

    def test_requires_explicit_initialization_authorization(self):
        for requested in [
            False,
            None,
            "true",
            1
        ]:
            with self.subTest(requested=requested):
                with self.assertRaisesRegex(
                    retrieval.ScheduleAssetRetrievalError,
                    "Explicit schedule initialization authorization"
                ):
                    self.authorize(
                        initialization_requested=requested
                    )

    def test_rejects_unknown_initialization_state(self):
        for state in [
            None,
            "",
            "UNKNOWN",
            "initialized",
            "false"
        ]:
            with self.subTest(state=state):
                with self.assertRaisesRegex(
                    retrieval.ScheduleAssetRetrievalError,
                    "Unknown production schedule initialization state"
                ):
                    self.authorize(
                        initialization_state=state
                    )

    def test_rejects_reinitialization(self):
        with self.assertRaisesRegex(
            retrieval.ScheduleAssetRetrievalError,
            "already initialized"
        ):
            self.authorize(
                initialization_state="INITIALIZED"
            )

        self.assertFalse(
            self.destination.exists()
        )

    def test_preserves_existing_initialization_destination(self):
        self.destination.mkdir()

        sentinel = (
            self.destination / "existing.txt"
        )

        sentinel.write_text(
            "preserve existing production data",
            encoding="utf-8"
        )

        with self.assertRaisesRegex(
            retrieval.ScheduleAssetRetrievalError,
            "initialization destination already exists"
        ):
            self.authorize()

        self.assertEqual(
            sentinel.read_text(encoding="utf-8"),
            "preserve existing production data"
        )

    def test_rejects_symbolic_link_initialization_destination(self):
        target = (
            self.directory / "missing-target"
        )

        self.destination.symlink_to(target)

        with self.assertRaisesRegex(
            retrieval.ScheduleAssetRetrievalError,
            "initialization destination already exists"
        ):
            self.authorize()

        self.assertTrue(
            self.destination.is_symlink()
        )

        self.assertFalse(
            target.exists()
        )

    def test_initialization_authorization_does_not_retrieve_artifacts(self):
        with patch.object(
            retrieval,
            "github_api"
        ) as api:
            with patch.object(
                retrieval,
                "download_schedule_artifact"
            ) as download:
                self.assertIs(
                    self.authorize(),
                    True
                )

        api.assert_not_called()

        download.assert_not_called()

        self.assertFalse(
            self.destination.exists()
        )


if __name__ == "__main__":
    unittest.main()
