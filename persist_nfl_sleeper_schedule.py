#!/usr/bin/env python3
"""Persist validated Sleeper schedule data as versioned assets."""

import argparse
import hashlib
import json
import os
import tempfile

from datetime import datetime
from pathlib import Path

from collect_nfl_sleeper_schedule import (
    write_collection
)

from nfl_sleeper_schedule_reader import (
    DEFAULT_COLLECTION_PATH,
    load_schedule_collection,
    read_operational_schedule
)


DEFAULT_OUTPUT_DIRECTORY = "nfl-schedule-data"

SCHEMA_VERSION = 1


def canonical_json(value):
    """Serialize data consistently for collection identity."""

    return json.dumps(
        value,
        sort_keys=True,
        ensure_ascii=False,
        allow_nan=False,
        separators=(",", ":")
    ).encode("utf-8")


def parse_collection_timestamp(value):
    """Require a valid timezone-aware collection timestamp."""

    if not isinstance(value, str):
        raise ValueError(
            "Invalid schedule collection timestamp"
        )

    timestamp = datetime.fromisoformat(
        value.replace("Z", "+00:00")
    )

    if timestamp.utcoffset() is None:
        raise ValueError(
            "Collection timestamp requires a timezone"
        )

    return timestamp


def build_schedule_assets(collection_path):
    """Build related assets from one validated collection."""

    collection = load_schedule_collection(
        collection_path
    )

    operational = read_operational_schedule(
        collection
    )

    schedule = collection["schedule"]
    enrichment = collection["enrichment"]
    metadata = collection["collection"]

    period = {
        "season": operational["season"],
        "week": operational["week"],
        "season_type": operational["season_type"]
    }

    started_at = metadata.get("started_at")
    completed_at = metadata.get("completed_at")

    started = parse_collection_timestamp(
        started_at
    )

    completed = parse_collection_timestamp(
        completed_at
    )

    if completed < started:
        raise ValueError(
            "Schedule collection timestamps are inconsistent"
        )

    enrichment_period = {
        field: enrichment.get(field)
        for field in period
    }

    if enrichment_period != period:
        raise ValueError(
            "Schedule enrichment reporting period mismatch"
        )

    enrichment_games = enrichment.get("games")

    if (
        not isinstance(enrichment_games, list)
        or len(enrichment_games)
        != operational["game_count"]
    ):
        raise ValueError(
            "Schedule enrichment game coverage mismatch"
        )

    expected_game_ids = {
        game["sleeper_game_id"]
        for game in schedule["games"]
    }

    enrichment_game_ids = set()

    for game in enrichment_games:
        if not isinstance(game, dict):
            raise ValueError(
                "Invalid schedule enrichment game"
            )

        sleeper_id = game.get("sleeper_game_id")

        if (
            not isinstance(sleeper_id, str)
            or not sleeper_id
            or sleeper_id != sleeper_id.strip()
        ):
            raise ValueError(
                "Invalid enrichment game identity"
            )

        if sleeper_id in enrichment_game_ids:
            raise ValueError(
                "Duplicate enrichment game identity"
            )

        enrichment_game_ids.add(sleeper_id)

    if enrichment_game_ids != expected_game_ids:
        raise ValueError(
            "Schedule enrichment game identity mismatch"
        )

    collection_id = hashlib.sha256(
        canonical_json(collection)
    ).hexdigest()

    common = {
        "schema_version": SCHEMA_VERSION,
        "collection_id": collection_id,
        "source": "Sleeper",
        **period,
        "collected_at": completed_at,
        "live_scoring_feed": False
    }

    assets = {
        "nfl_schedule.json": {
            **common,
            "game_count": schedule["game_count"],
            "scheduled_team_count":
                operational["scheduled_team_count"],
            "active_teams": schedule["active_teams"],
            "teams_without_games":
                schedule["teams_without_games"],
            "games": schedule["games"],
            "identities": collection["identities"],
            "transition": collection["transition"]
        },

        "nfl_schedule_enrichment.json": {
            **common,
            "game_count": len(enrichment_games),
            "enrichment": enrichment
        },

        "nfl_schedule_diagnostics.json": {
            **common,
            "validation": {
                "valid": collection["valid"],
                "error_count": collection["error_count"],
                "errors": collection["errors"]
            },
            "collection": metadata,
            "consistency": collection["consistency"],
            "diagnostics": collection["diagnostics"],
            "publication_authorized": False
        }
    }

    return common, assets


def verify_existing_generation(directory, assets):
    """Reject incomplete or inconsistent stored generations."""

    if not directory.is_dir():
        raise RuntimeError(
            "Invalid existing schedule generation"
        )

    for filename, expected in assets.items():
        path = directory / filename

        if not path.is_file():
            raise RuntimeError(
                f"Stored schedule asset is missing: {filename}"
            )

        with path.open(
            "r",
            encoding="utf-8"
        ) as source:
            actual = json.load(source)

        if canonical_json(actual) != canonical_json(expected):
            raise RuntimeError(
                f"Stored schedule asset differs: {filename}"
            )


def persist_schedule_assets(
    collection_path,
    output_directory
):
    """Store a complete generation before updating its pointer."""

    common, assets = build_schedule_assets(
        collection_path
    )

    output_directory = Path(output_directory)

    output_directory.mkdir(
        parents=True,
        exist_ok=True
    )

    generations = (
        output_directory / "collections"
    )

    generations.mkdir(exist_ok=True)

    collection_id = common["collection_id"]

    destination = generations / collection_id

    manifest_path = (
        output_directory / "current.json"
    )

    if manifest_path.exists():
        with manifest_path.open(
            "r",
            encoding="utf-8"
        ) as source:
            previous = json.load(source)

        if not isinstance(previous, dict):
            raise RuntimeError(
                "Invalid existing schedule manifest"
            )

        previous_timestamp = parse_collection_timestamp(
            previous.get("collected_at")
        )

        current_timestamp = parse_collection_timestamp(
            common["collected_at"]
        )

        if current_timestamp < previous_timestamp:
            raise RuntimeError(
                "Cannot replace a newer schedule collection"
            )

        if (
            current_timestamp == previous_timestamp
            and previous.get("collection_id")
            != collection_id
        ):
            raise RuntimeError(
                "Conflicting schedule collection timestamp"
            )

        previous_period = (
            previous["season"],
            previous["week"]
        )

        current_period = (
            common["season"],
            common["week"]
        )

        if current_period < previous_period:
            raise RuntimeError(
                "Cannot replace a newer reporting period"
            )

    if destination.exists():
        verify_existing_generation(
            destination,
            assets
        )

    else:
        with tempfile.TemporaryDirectory(
            prefix=".schedule-generation-",
            dir=generations
        ) as temporary:

            prepared = (
                Path(temporary) / "assets"
            )

            prepared.mkdir()

            for filename, asset in assets.items():
                write_collection(
                    asset,
                    prepared / filename
                )

            verify_existing_generation(
                prepared,
                assets
            )

            os.rename(
                prepared,
                destination
            )

    manifest = {
        **common,
        "game_count":
            assets["nfl_schedule.json"]["game_count"],
        "assets": {
            "schedule": (
                f"collections/{collection_id}/"
                "nfl_schedule.json"
            ),
            "enrichment": (
                f"collections/{collection_id}/"
                "nfl_schedule_enrichment.json"
            ),
            "diagnostics": (
                f"collections/{collection_id}/"
                "nfl_schedule_diagnostics.json"
            )
        },
        "injury_publication_authorized": False
    }

    write_collection(
        manifest,
        manifest_path
    )

    return manifest


def main():
    parser = argparse.ArgumentParser(
        description=(
            "Persist validated Sleeper NFL schedule assets"
        )
    )

    parser.add_argument(
        "--collection",
        default=DEFAULT_COLLECTION_PATH
    )

    parser.add_argument(
        "--output-directory",
        default=DEFAULT_OUTPUT_DIRECTORY
    )

    args = parser.parse_args()

    manifest = persist_schedule_assets(
        args.collection,
        args.output_directory
    )

    print("Sleeper schedule assets persisted")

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
        f"Games: {manifest['game_count']}"
    )

    print(
        f"Collected at: {manifest['collected_at']}"
    )

    print("Schedule assets: 3")

    print("Live scoring feed: No")

    print("Injury publication authorized: No")

    print(
        f"Current manifest: "
        f"{Path(args.output_directory) / 'current.json'}"
    )


if __name__ == "__main__":
    main()
