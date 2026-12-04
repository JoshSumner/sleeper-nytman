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

SCHEMA_VERSION = 2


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

def asset_content_hash(value):
    """Calculate the SHA-256 hash of a JSON asset."""

    return hashlib.sha256(
        canonical_json(value)
    ).hexdigest()


def valid_sha256(value):
    """Check for a lowercase SHA-256 hexadecimal identifier."""

    return (
        isinstance(value, str)
        and len(value) == 64
        and all(
            character in "0123456789abcdef"
            for character in value
        )
    )


def validate_stored_manifest(output_directory):
    """Validate a stored manifest and its referenced assets."""

    output_directory = Path(output_directory)

    manifest_path = (
        output_directory / "current.json"
    )

    if not manifest_path.is_file():
        raise RuntimeError(
            "Stored schedule manifest is missing"
        )

    with manifest_path.open(
        "r",
        encoding="utf-8"
    ) as source:
        manifest = json.load(source)

    if not isinstance(manifest, dict):
        raise RuntimeError(
            "Invalid existing schedule manifest"
        )

    if (
        type(manifest.get("schema_version")) is not int
        or manifest["schema_version"] != SCHEMA_VERSION
    ):
        raise RuntimeError(
            "Unsupported stored schedule schema version"
        )

    if manifest.get("source") != "Sleeper":
        raise RuntimeError(
            "Unexpected stored schedule provider"
        )

    collection_id = manifest.get("collection_id")

    if not valid_sha256(collection_id):
        raise RuntimeError(
            "Invalid stored schedule collection ID"
        )

    if (
        manifest.get("live_scoring_feed") is not False
        or manifest.get("injury_publication_authorized")
        is not False
    ):
        raise RuntimeError(
            "Invalid stored schedule publication safeguards"
        )

    period = {
        "season": manifest.get("season"),
        "week": manifest.get("week"),
        "season_type": manifest.get("season_type")
    }

    if (
        type(period["season"]) is not int
        or not 2021 <= period["season"] <= 2100
        or type(period["week"]) is not int
        or not 1 <= period["week"] <= 18
        or period["season_type"] != "REG"
    ):
        raise RuntimeError(
            "Invalid stored schedule reporting period"
        )

    collected_at = manifest.get("collected_at")

    parse_collection_timestamp(collected_at)

    game_count = manifest.get("game_count")

    if (
        type(game_count) is not int
        or not 1 <= game_count <= 16
    ):
        raise RuntimeError(
            "Invalid stored schedule game count"
        )

    filenames = {
        "schedule": "nfl_schedule.json",
        "enrichment": "nfl_schedule_enrichment.json",
        "diagnostics": "nfl_schedule_diagnostics.json"
    }

    expected_paths = {
        name: (
            f"collections/{collection_id}/{filename}"
        )
        for name, filename in filenames.items()
    }

    if manifest.get("assets") != expected_paths:
        raise RuntimeError(
            "Invalid stored schedule asset paths"
        )

    hashes = manifest.get("asset_hashes")

    if (
        not isinstance(hashes, dict)
        or set(hashes) != set(filenames)
        or not all(
            valid_sha256(value)
            for value in hashes.values()
        )
    ):
        raise RuntimeError(
            "Invalid stored schedule asset hashes"
        )

    common = {
        "schema_version": SCHEMA_VERSION,
        "collection_id": collection_id,
        "source": "Sleeper",
        **period,
        "collected_at": collected_at,
        "live_scoring_feed": False
    }

    loaded = {}

    for name, relative_path in expected_paths.items():
        path = output_directory / relative_path

        if (
            path.resolve()
            != output_directory.resolve() / relative_path
        ):
            raise RuntimeError(
                f"Unsafe stored schedule asset path: {name}"
            )

        if not path.is_file():
            raise RuntimeError(
                f"Stored schedule asset is missing: "
                f"{filenames[name]}"
            )

        with path.open(
            "r",
            encoding="utf-8"
        ) as source:
            asset = json.load(source)

        if not isinstance(asset, dict):
            raise RuntimeError(
                f"Invalid stored schedule asset: {name}"
            )

        if asset_content_hash(asset) != hashes[name]:
            raise RuntimeError(
                f"Stored schedule asset differs: "
                f"{filenames[name]}"
            )

        for field, expected in common.items():
            if canonical_json(
                asset.get(field)
            ) != canonical_json(expected):
                raise RuntimeError(
                    f"Stored schedule asset metadata "
                    f"mismatch: {name}.{field}"
                )

        loaded[name] = asset

    schedule = loaded["schedule"]
    enrichment = loaded["enrichment"]
    diagnostics = loaded["diagnostics"]

    for asset in (schedule, enrichment):
        if (
            type(asset.get("game_count")) is not int
            or asset["game_count"] != game_count
        ):
            raise RuntimeError(
                "Stored schedule asset game count mismatch"
            )

    if diagnostics.get("publication_authorized") is not False:
        raise RuntimeError(
            "Invalid stored diagnostic publication safeguards"
        )

    if canonical_json(
        diagnostics.get("validation")
    ) != canonical_json({
        "valid": True,
        "error_count": 0,
        "errors": []
    }):
        raise RuntimeError(
            "Stored schedule validation is unsuccessful"
        )

    metadata = diagnostics.get("collection")

    if not isinstance(metadata, dict):
        raise RuntimeError(
            "Invalid stored collection metadata"
        )

    if metadata.get("completed_at") != collected_at:
        raise RuntimeError(
            "Stored collection timestamp mismatch"
        )

    started = parse_collection_timestamp(
        metadata.get("started_at")
    )

    completed = parse_collection_timestamp(
        metadata.get("completed_at")
    )

    if completed < started:
        raise RuntimeError(
            "Stored collection timestamps are inconsistent"
        )

    reconstructed = {
        "valid": True,
        "error_count": 0,
        "errors": [],
        "schedule": {
            "source": "Sleeper",
            **period,
            "game_count": game_count,
            "active_teams": schedule.get("active_teams"),
            "teams_without_games":
                schedule.get("teams_without_games"),
            "games": schedule.get("games")
        },
        "identities": schedule.get("identities"),
        "transition": schedule.get("transition"),
        "enrichment": enrichment.get("enrichment"),
        "collection": metadata,
        "consistency": diagnostics.get("consistency"),
        "diagnostics": diagnostics.get("diagnostics")
    }

    operational = read_operational_schedule(
        reconstructed,
        expected_period=period
    )

    if (
        type(schedule.get("scheduled_team_count"))
        is not int
        or schedule["scheduled_team_count"]
        != operational["scheduled_team_count"]
    ):
        raise RuntimeError(
            "Stored schedule team coverage mismatch"
        )

    enrichment_data = reconstructed["enrichment"]

    if not isinstance(enrichment_data, dict):
        raise RuntimeError(
            "Invalid stored schedule enrichment"
        )

    if {
        field: enrichment_data.get(field)
        for field in period
    } != period:
        raise RuntimeError(
            "Stored enrichment reporting period mismatch"
        )

    enrichment_games = enrichment_data.get("games")

    if (
        not isinstance(enrichment_games, list)
        or len(enrichment_games) != game_count
    ):
        raise RuntimeError(
            "Stored enrichment game coverage mismatch"
        )

    expected_ids = {
        game["sleeper_game_id"]
        for game in reconstructed["schedule"]["games"]
    }

    actual_ids = set()

    for game in enrichment_games:
        if not isinstance(game, dict):
            raise RuntimeError(
                "Invalid stored enrichment game"
            )

        sleeper_id = game.get("sleeper_game_id")

        if (
            not isinstance(sleeper_id, str)
            or not sleeper_id
            or sleeper_id != sleeper_id.strip()
            or sleeper_id in actual_ids
        ):
            raise RuntimeError(
                "Invalid or duplicate stored enrichment identity"
            )

        actual_ids.add(sleeper_id)

    if actual_ids != expected_ids:
        raise RuntimeError(
            "Stored enrichment game identity mismatch"
        )

    return manifest

def validate_reporting_period_progression(
    previous,
    current,
    transition
):
    """Require a supported progression between stored schedules."""

    previous_period = {
        "season": previous["season"],
        "week": previous["week"],
        "season_type": previous["season_type"]
    }

    current_period = {
        "season": current["season"],
        "week": current["week"],
        "season_type": current["season_type"]
    }

    if (
        previous_period["season_type"] != "REG"
        or current_period["season_type"] != "REG"
    ):
        raise RuntimeError(
            "Unsupported schedule season-type transition"
        )

    if (
        current_period["season"],
        current_period["week"]
    ) < (
        previous_period["season"],
        previous_period["week"]
    ):
        raise RuntimeError(
            "Cannot replace a newer reporting period"
        )

    if (
        current_period["season"]
        != previous_period["season"]
    ):
        raise RuntimeError(
            "Unsupported schedule season transition"
        )

    if not isinstance(transition, dict):
        raise RuntimeError(
            "Invalid schedule transition metadata"
        )

    if transition.get("current_period") != current_period:
        raise RuntimeError(
            "Schedule transition current period mismatch"
        )

    if (
        transition.get("publication_authorized")
        is not False
        or transition.get("carry_forward_practice_events")
        is not False
    ):
        raise RuntimeError(
            "Invalid schedule transition safeguards"
        )

    if current_period == previous_period:
        if transition.get("type") not in (
            "SAME_PERIOD",
            "NEXT_REPORTING_WEEK"
        ):
            raise RuntimeError(
                "Invalid same-period schedule transition"
            )

        return

    if (
        current_period["week"]
        != previous_period["week"] + 1
    ):
        raise RuntimeError(
            "Cannot skip an unverified reporting week"
        )

    if (
        transition.get("type")
        != "NEXT_REPORTING_WEEK"
    ):
        raise RuntimeError(
            "Next reporting week requires a validated transition"
        )

    if (
        transition.get("previous_period")
        != previous_period
    ):
        raise RuntimeError(
            "Schedule transition previous period mismatch"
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
        previous = validate_stored_manifest(
            output_directory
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

        validate_reporting_period_progression(
            previous,
            common,
            assets["nfl_schedule.json"]["transition"]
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
        "asset_hashes": {
            "schedule": asset_content_hash(
                assets["nfl_schedule.json"]
            ),
            "enrichment": asset_content_hash(
                assets["nfl_schedule_enrichment.json"]
            ),
            "diagnostics": asset_content_hash(
                assets["nfl_schedule_diagnostics.json"]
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
