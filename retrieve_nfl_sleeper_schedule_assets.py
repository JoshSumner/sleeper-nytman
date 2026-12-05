#!/usr/bin/env python3
"""Retrieve and validate previously persisted Sleeper schedule assets."""

import argparse
import json
import os
import re
import subprocess
import tempfile

from pathlib import Path

from persist_nfl_sleeper_schedule import (
    DEFAULT_OUTPUT_DIRECTORY,
    validate_stored_manifest
)


WORKFLOW_NAME = "test-nfl-reporting-calendar.yml"

ARTIFACT_NAME = "nfl-sleeper-schedule-assets"

ALLOWED_BRANCHES = frozenset({
    "injury-report-testing",
    "main"
})

REQUEST_TIMEOUT = 60


class ScheduleAssetRetrievalError(RuntimeError):
    """Raised when previous schedule assets cannot be safely restored."""


def run_github_command(arguments):
    """Execute a bounded GitHub CLI request."""

    try:
        result = subprocess.run(
            ["gh", *arguments],
            check=True,
            capture_output=True,
            text=True,
            timeout=REQUEST_TIMEOUT
        )

    except (
        OSError,
        subprocess.CalledProcessError,
        subprocess.TimeoutExpired
    ) as error:
        raise ScheduleAssetRetrievalError(
            "GitHub schedule artifact request failed"
        ) from error

    return result.stdout


def github_api(endpoint):
    """Retrieve a JSON object from the GitHub API."""

    response = run_github_command(
        ["api", endpoint]
    )

    try:
        payload = json.loads(response)

    except json.JSONDecodeError as error:
        raise ScheduleAssetRetrievalError(
            "Invalid GitHub API response"
        ) from error

    if not isinstance(payload, dict):
        raise ScheduleAssetRetrievalError(
            "Unexpected GitHub API response structure"
        )

    return payload


def validate_repository(repository):
    """Require a valid GitHub owner and repository identifier."""

    if (
        not isinstance(repository, str)
        or not re.fullmatch(
            r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+",
            repository
        )
    ):
        raise ScheduleAssetRetrievalError(
            "Invalid GitHub repository identifier"
        )
def validate_schedule_initialization(
    branch,
    event_name,
    initialization_requested,
    initialization_state,
    output_directory=DEFAULT_OUTPUT_DIRECTORY
):
    """Authorize explicit first-time production schedule initialization."""

    if branch != "main":
        raise ScheduleAssetRetrievalError(
            "Schedule initialization is restricted to production"
        )

    if event_name != "workflow_dispatch":
        raise ScheduleAssetRetrievalError(
            "Schedule initialization requires manual workflow dispatch"
        )

    if initialization_requested is not True:
        raise ScheduleAssetRetrievalError(
            "Explicit schedule initialization authorization is required"
        )

    if initialization_state not in {
        "NOT_INITIALIZED",
        "INITIALIZED"
    }:
        raise ScheduleAssetRetrievalError(
            "Unknown production schedule initialization state"
        )

    if initialization_state == "INITIALIZED":
        raise ScheduleAssetRetrievalError(
            "Production schedule storage is already initialized"
        )

    output_directory = Path(output_directory)

    if (
        output_directory.exists()
        or output_directory.is_symlink()
    ):
        raise ScheduleAssetRetrievalError(
            "Schedule initialization destination already exists"
        )

    return True

def find_previous_successful_run(
    repository,
    current_run,
    branch
):
    """Find the latest eligible successful workflow run."""

    validate_repository(repository)

    if branch not in ALLOWED_BRANCHES:
        raise ScheduleAssetRetrievalError(
            "Schedule recovery is restricted to authorized branches"
        )

    if (
        type(current_run) is not int
        or current_run <= 0
    ):
        raise ScheduleAssetRetrievalError(
            "Invalid current workflow run ID"
        )

    endpoint = (
        f"repos/{repository}/actions/workflows/"
        f"{WORKFLOW_NAME}/runs"
        f"?branch={branch}&status=success&per_page=100"
    )

    payload = github_api(endpoint)

    runs = payload.get("workflow_runs")

    if not isinstance(runs, list):
        raise ScheduleAssetRetrievalError(
            "Invalid GitHub workflow run listing"
        )

    for run in runs:
        if not isinstance(run, dict):
            raise ScheduleAssetRetrievalError(
                "Invalid GitHub workflow run record"
            )

        run_id = run.get("id")

        if (
            type(run_id) is not int
            or run_id <= 0
        ):
            raise ScheduleAssetRetrievalError(
                "Invalid historical workflow run ID"
            )

        if run_id == current_run:
            continue

        if run.get("head_branch") != branch:
            continue

        if run.get("conclusion") != "success":
            continue

        head_repository = run.get(
            "head_repository"
        )

        if not isinstance(head_repository, dict):
            continue

        if head_repository.get("full_name") != repository:
            continue

        return run_id

    raise ScheduleAssetRetrievalError(
        "No previous successful schedule workflow found"
    )


def find_schedule_artifact(repository, run_id):
    """Locate exactly one eligible schedule asset artifact."""

    validate_repository(repository)

    if (
        type(run_id) is not int
        or run_id <= 0
    ):
        raise ScheduleAssetRetrievalError(
            "Invalid historical workflow run ID"
        )

    payload = github_api(
        f"repos/{repository}/actions/runs/"
        f"{run_id}/artifacts?per_page=100"
    )

    artifacts = payload.get("artifacts")

    if not isinstance(artifacts, list):
        raise ScheduleAssetRetrievalError(
            "Invalid GitHub artifact listing"
        )

    matches = []

    for artifact in artifacts:
        if not isinstance(artifact, dict):
            raise ScheduleAssetRetrievalError(
                "Invalid GitHub artifact record"
            )

        if artifact.get("name") == ARTIFACT_NAME:
            matches.append(artifact)

    if len(matches) != 1:
        raise ScheduleAssetRetrievalError(
            "Previous successful workflow does not contain "
            "exactly one schedule asset artifact"
        )

    artifact = matches[0]

    if artifact.get("expired") is not False:
        raise ScheduleAssetRetrievalError(
            "Previous schedule asset artifact is expired "
            "or unavailable"
        )

    artifact_id = artifact.get("id")

    if (
        type(artifact_id) is not int
        or artifact_id <= 0
    ):
        raise ScheduleAssetRetrievalError(
            "Invalid schedule artifact ID"
        )

    return artifact


def download_schedule_artifact(
    repository,
    run_id,
    destination
):
    """Download schedule assets into an isolated directory."""

    run_github_command([
        "run",
        "download",
        str(run_id),
        "--repo",
        repository,
        "--name",
        ARTIFACT_NAME,
        "--dir",
        str(destination)
    ])


def validate_downloaded_assets(directory):
    """Validate downloaded schedule assets before restoration."""

    directory = Path(directory)

    for path in directory.rglob("*"):
        if path.is_symlink():
            raise ScheduleAssetRetrievalError(
                "Downloaded schedule assets contain "
                "an unsafe symbolic link"
            )

    try:
        manifest = validate_stored_manifest(
            directory
        )

    except Exception as error:
        raise ScheduleAssetRetrievalError(
            f"Previous schedule asset validation failed: {error}"
        ) from error

    return manifest


def retrieve_previous_schedule_assets(
    repository,
    current_run,
    branch,
    output_directory=DEFAULT_OUTPUT_DIRECTORY
):
    """Restore a previously validated schedule generation."""

    output_directory = Path(output_directory)

    if (
        output_directory.exists()
        or output_directory.is_symlink()
    ):
        raise ScheduleAssetRetrievalError(
            "Schedule recovery destination already exists"
        )

    run_id = find_previous_successful_run(
        repository,
        current_run,
        branch
    )

    artifact = find_schedule_artifact(
        repository,
        run_id
    )

    output_directory.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    with tempfile.TemporaryDirectory(
        prefix=".schedule-recovery-",
        dir=output_directory.parent
    ) as temporary:

        downloaded = (
            Path(temporary) / "downloaded"
        )

        downloaded.mkdir()

        download_schedule_artifact(
            repository,
            run_id,
            downloaded
        )

        manifest = validate_downloaded_assets(
            downloaded
        )

        collection_id = manifest["collection_id"]

        prepared = (
            Path(temporary) / "restored"
        )

        prepared.mkdir()

        generations = prepared / "collections"

        generations.mkdir()

        source_generation = (
            downloaded
            / "collections"
            / collection_id
        )

        restored_generation = (
            generations / collection_id
        )

        os.rename(
            source_generation,
            restored_generation
        )

        os.rename(
            downloaded / "current.json",
            prepared / "current.json"
        )

        validate_downloaded_assets(
            prepared
        )

        if (
            output_directory.exists()
            or output_directory.is_symlink()
        ):
            raise ScheduleAssetRetrievalError(
                "Schedule recovery destination already exists"
            )

        os.rename(
            prepared,
            output_directory
        )

    return {
        "workflow_run_id": run_id,
        "artifact_id": artifact["id"],
        "artifact_name": ARTIFACT_NAME,
        "manifest": manifest
    }


def main():
    parser = argparse.ArgumentParser(
        description=(
            "Retrieve previously validated Sleeper schedule assets"
        )
    )

    parser.add_argument(
        "--repository",
        default=os.environ.get("GITHUB_REPOSITORY")
    )

    parser.add_argument(
        "--current-run",
        type=int,
        default=os.environ.get("GITHUB_RUN_ID")
    )

    parser.add_argument(
        "--branch",
        default=os.environ.get("GITHUB_REF_NAME")
    )

    parser.add_argument(
        "--output-directory",
        default=DEFAULT_OUTPUT_DIRECTORY
    )

    args = parser.parse_args()

    result = retrieve_previous_schedule_assets(
        args.repository,
        args.current_run,
        args.branch,
        args.output_directory
    )

    manifest = result["manifest"]

    print("Previous Sleeper schedule assets restored")

    print(
        f"Previous workflow run: "
        f"{result['workflow_run_id']}"
    )

    print(
        f"Previous artifact ID: "
        f"{result['artifact_id']}"
    )

    print(
        f"Collection ID: {manifest['collection_id']}"
    )

    print(
        f"Reporting period: "
        f"{manifest['season']} "
        f"{manifest['season_type']} "
        f"Week {manifest['week']}"
    )

    print(
        f"Collected at: {manifest['collected_at']}"
    )

    print(
        f"Games: {manifest['game_count']}"
    )

    print("Stored manifest validation: Passed")

    print("Asset content hash validation: Passed")

    print("Current reporting period confirmed: No")

    print("Injury publication authorized: No")


if __name__ == "__main__":
    main()
