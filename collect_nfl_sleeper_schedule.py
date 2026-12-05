#!/usr/bin/env python3
"""Collect one validated Sleeper schedule for backend workflows."""

import argparse
import json
import os
import tempfile

from pathlib import Path

from nfl_schedule import (
    fetch_current_period
)

from nfl_sleeper_schedule_bridge import (
    get_validated_sleeper_schedule
)


DEFAULT_OUTPUT = (
    "sleeper-schedule/nfl_schedule_collection.json"
)

DEFAULT_PREVIOUS_SNAPSHOT = (
    "previous-staging/nfl_injuries_staging.json"
)


def load_previous_snapshot(path, allow_initial=False):
    """Load historical data without silently ignoring failures."""

    path = Path(path)

    if not path.is_file():
        if allow_initial and not path.exists():
            return None

        raise FileNotFoundError(
            f"Previous snapshot is unavailable: {path}"
        )

    with path.open(
        "r",
        encoding="utf-8"
    ) as source:
        snapshot = json.load(source)

    if not isinstance(snapshot, dict):
        raise ValueError(
            "Previous snapshot must be a JSON object"
        )

    if (
        not isinstance(snapshot.get("games"), list)
        or not snapshot["games"]
    ):
        raise ValueError(
            "Previous snapshot has no valid game schedule"
        )

    return snapshot


def collect_schedule(previous_snapshot=None):
    """Retrieve and validate the current Sleeper schedule."""

    period = fetch_current_period()

    result = get_validated_sleeper_schedule(
        season=period["season"],
        week=period["week"],
        season_type=period["season_type"],
        previous_snapshot=previous_snapshot
    )

    if result.get("valid") is not True:
        raise RuntimeError(
            "Sleeper schedule collection is invalid"
        )

    schedule = result["schedule"]

    expected_period = {
        "season": period["season"],
        "week": period["week"],
        "season_type": period["season_type"]
    }

    actual_period = {
        field: schedule.get(field)
        for field in expected_period
    }

    if actual_period != expected_period:
        raise RuntimeError(
            "Collected schedule reporting period mismatch"
        )

    if schedule.get("source") != "Sleeper":
        raise RuntimeError(
            "Unexpected schedule provider"
        )

    confirmed_period = fetch_current_period()

    confirmed_period = {
        field: confirmed_period.get(field)
        for field in expected_period
    }

    if confirmed_period != expected_period:
        raise RuntimeError(
            "NFL reporting period changed during collection"
        )

    return result


def write_collection(result, output_path):
    """Write validated collection data atomically."""

    output_path = Path(output_path)

    output_path.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    temporary_path = None

    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=output_path.parent,
            prefix=".schedule-",
            suffix=".tmp",
            delete=False
        ) as temporary:

            temporary_path = Path(
                temporary.name
            )

            json.dump(
                result,
                temporary,
                ensure_ascii=False,
                allow_nan=False,
                indent=2
            )

            temporary.write("\n")

            temporary.flush()

            os.fsync(
                temporary.fileno()
            )

        os.replace(
            temporary_path,
            output_path
        )

    finally:
        if (
            temporary_path is not None
            and temporary_path.exists()
        ):
            temporary_path.unlink()


def print_summary(result, output_path):
    """Print operational collection diagnostics."""

    schedule = result["schedule"]
    transition = result["transition"]
    consistency = result["consistency"]
    enrichment = result["enrichment"]

    broadcast_count = sum(
        bool(game["broadcast"]["channel"])
        for game in enrichment["games"]
    )

    venue_count = sum(
        bool(game["venue"]["stadium_details"])
        for game in enrichment["games"]
    )

    weather_count = sum(
        any(
            value is not None
            for value in game["weather"].values()
        )
        for game in enrichment["games"]
    )

    legacy_count = sum(
        identity["legacy_game_id"] is not None
        for identity in result["identities"]
    )

    print("Sleeper schedule collection validated")

    print(
        f"Reporting period: "
        f"{schedule['season']} "
        f"{schedule['season_type']} "
        f"Week {schedule['week']}"
    )

    print(
        f"Schedule source: {schedule['source']}"
    )

    print(
        f"Games: {schedule['game_count']}"
    )

    print(
        f"Active teams: "
        f"{len(schedule['active_teams'])}"
    )

    print(
        "Teams without games: "
        + (
            ", ".join(
                schedule["teams_without_games"]
            )
            or "None"
        )
    )

    print(
        f"Reporting-period transition: "
        f"{transition['type']}"
    )

    print(
        f"Preserved legacy game IDs: "
        f"{legacy_count}"
    )

    print(
        f"Collection attempts: "
        f"{consistency['attempt_count']}"
    )

    print(
        f"Consistency retries: "
        f"{consistency['retry_count']}"
    )

    print(
        f"Games with broadcast information: "
        f"{broadcast_count}"
    )

    print(
        f"Games with venue information: "
        f"{venue_count}"
    )

    print(
        f"Games with weather information: "
        f"{weather_count}"
    )

    print("Raw Sleeper responses preserved: Yes")

    print("Publication authorized: No")

    print(
        f"Shared schedule written to: {output_path}"
    )


def main():
    parser = argparse.ArgumentParser(
        description=(
            "Collect a validated Sleeper NFL schedule"
        )
    )

    parser.add_argument(
        "--previous-snapshot",
        default=DEFAULT_PREVIOUS_SNAPSHOT
    )

    parser.add_argument(
        "--output",
        default=DEFAULT_OUTPUT
    )

    parser.add_argument(
        "--allow-initial",
        action="store_true",
        help=(
            "Explicitly permit initialization when "
            "no previous snapshot exists"
        )
    )

    args = parser.parse_args()

    previous_snapshot = load_previous_snapshot(
        args.previous_snapshot,
        allow_initial=args.allow_initial
    )

    result = collect_schedule(
        previous_snapshot
    )

    write_collection(
        result,
        args.output
    )

    print_summary(
        result,
        args.output
    )


if __name__ == "__main__":
    main()
