#!/usr/bin/env python3
"""Connect Sleeper schedule retrieval to JavaScript validation."""

import json
import subprocess
import time

from pathlib import Path

from nfl_sleeper_schedule_fetch import (
    fetch_sleeper_schedule
)


BRIDGE_PATH = (
    Path(__file__).resolve().parent
    / "nfl_sleeper_schedule_bridge.js"
)

BRIDGE_TIMEOUT = 15

CONSISTENCY_MAX_ATTEMPTS = 3

CONSISTENCY_RETRY_DELAY_SECONDS = 5

RETRYABLE_CONSISTENCY_ERRORS = frozenset({
    "CROSS_ENDPOINT_STATUS_MISMATCH",
    "WEEKLY_GAME_COUNT_MISMATCH",
    "MISSING_WEEKLY_GAME",
    "UNEXPECTED_WEEKLY_GAME",
    "WEEKLY_GAME_DATE_MISMATCH",
    "KICKOFF_TIMESTAMP_MISMATCH",
    "KICKOFF_DATE_MISMATCH",
    "INVALID_SEASON_GAME_COUNT",
    "INVALID_TEAM_GAME_COUNT",
    "INVALID_TEAM_BYE_COUNT",
    "MISSING_SCHEDULE_WEEK"
})


class SleeperScheduleBridgeError(RuntimeError):
    """Raised when schedule bridge execution fails."""


class SleeperScheduleValidationError(
    SleeperScheduleBridgeError
):
    """Raised when the adapter rejects schedule data."""

    def __init__(self, errors):
        self.errors = errors

        summary = "; ".join(
            f"{error.get('code', 'UNKNOWN')}: "
            f"{error.get('message', '')}"
            for error in errors
        )

        super().__init__(
            f"Sleeper schedule validation failed: "
            f"{summary}"
        )


def validate_bridge_result(result, returncode):
    """Validate the JavaScript bridge response."""

    if not isinstance(result, dict):
        raise SleeperScheduleBridgeError(
            "Bridge response must be a JSON object"
        )

    valid = result.get("valid")
    errors = result.get("errors")
    error_count = result.get("error_count")

    if type(valid) is not bool:
        raise SleeperScheduleBridgeError(
            "Bridge response has invalid validation status"
        )

    if (
        not isinstance(errors, list)
        or type(error_count) is not int
        or error_count != len(errors)
        or not all(
            isinstance(error, dict)
            for error in errors
        )
    ):
        raise SleeperScheduleBridgeError(
            "Bridge response has invalid error information"
        )

    if not valid:
        if not errors:
            raise SleeperScheduleBridgeError(
                "Bridge rejected data without errors"
            )

        if returncode != 1:
            raise SleeperScheduleBridgeError(
                "Bridge failure has unexpected exit status"
            )

        for field in (
            "schedule",
            "enrichment",
            "diagnostics",
            "collection"
        ):
            if (
                field not in result
                or result[field] is not None
            ):
                raise SleeperScheduleBridgeError(
                    f"Rejected bridge response contains "
                    f"unexpected {field}"
                )

        raise SleeperScheduleValidationError(
            errors
        )

    if returncode != 0:
        raise SleeperScheduleBridgeError(
            "Bridge returned success with a nonzero exit code"
        )

    if errors or error_count != 0:
        raise SleeperScheduleBridgeError(
            "Successful bridge response contains errors"
        )

    for field in (
        "schedule",
        "enrichment",
        "diagnostics",
        "collection"
    ):
        if not isinstance(
            result.get(field),
            dict
        ):
            raise SleeperScheduleBridgeError(
                f"Bridge response is missing valid {field}"
            )

    return result


def validate_sleeper_collection(payload):
    """Execute the existing JavaScript schedule adapter."""

    if not isinstance(payload, dict):
        raise SleeperScheduleBridgeError(
            "Expected a schedule collection object"
        )

    if not BRIDGE_PATH.is_file():
        raise SleeperScheduleBridgeError(
            f"JavaScript bridge not found: {BRIDGE_PATH}"
        )

    try:
        serialized = json.dumps(
            payload,
            ensure_ascii=False,
            allow_nan=False
        )

    except (TypeError, ValueError) as error:
        raise SleeperScheduleBridgeError(
            "Unable to serialize schedule collection"
        ) from error

    try:
        completed = subprocess.run(
            [
                "node",
                str(BRIDGE_PATH)
            ],
            input=serialized,
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=BRIDGE_TIMEOUT,
            check=False
        )

    except FileNotFoundError as error:
        raise SleeperScheduleBridgeError(
            "Node.js is required to validate Sleeper schedules"
        ) from error

    except subprocess.TimeoutExpired as error:
        raise SleeperScheduleBridgeError(
            f"Schedule validation exceeded "
            f"{BRIDGE_TIMEOUT} seconds"
        ) from error

    except (OSError, UnicodeError) as error:
        raise SleeperScheduleBridgeError(
            f"Unable to execute JavaScript bridge: {error}"
        ) from error

    try:
        result = json.loads(
            completed.stdout
        )

    except json.JSONDecodeError as error:
        diagnostic = (
            completed.stderr.strip()[:1000]
        )

        raise SleeperScheduleBridgeError(
            "JavaScript bridge returned invalid JSON; "
            f"exit code: {completed.returncode}; "
            f"diagnostic: {diagnostic}"
        ) from error

    return validate_bridge_result(
        result,
        completed.returncode
    )


def is_retryable_consistency_error(error):
    """Identify temporary schedule consistency failures."""

    if not isinstance(
        error,
        SleeperScheduleValidationError
    ):
        return False

    if not error.errors:
        return False

    return all(
        isinstance(item, dict)
        and item.get("code")
        in RETRYABLE_CONSISTENCY_ERRORS
        for item in error.errors
    )


def get_validated_sleeper_schedule(
    season,
    week,
    season_type="REG",
    previous_snapshot=None
):
    """Retrieve and validate a complete Sleeper schedule.

    When a previous snapshot is supplied, preserve
    compatible historical operational game identifiers.

    Retry temporary schedule consistency failures
    using a fresh collection from both Sleeper endpoints.
    """

    if (
        previous_snapshot is not None
        and not isinstance(previous_snapshot, dict)
    ):
        raise SleeperScheduleBridgeError(
            "Previous snapshot must be a JSON object"
        )

    retry_history = []

    for attempt in range(
        1,
        CONSISTENCY_MAX_ATTEMPTS + 1
    ):
        collection = fetch_sleeper_schedule(
            season,
            week,
            season_type
        )

        if previous_snapshot is not None:
            collection = {
                **collection,
                "previous_snapshot": previous_snapshot
            }

        try:
            result = validate_sleeper_collection(
                collection
            )

        except SleeperScheduleValidationError as error:

            if not is_retryable_consistency_error(
                error
            ):
                raise

            if attempt >= CONSISTENCY_MAX_ATTEMPTS:
                raise

            delay = (
                CONSISTENCY_RETRY_DELAY_SECONDS
                * attempt
            )

            retry_history.append({
                "attempt": attempt,

                "error_codes": sorted({
                    item["code"]
                    for item in error.errors
                }),

                "delay_seconds": delay
            })

            time.sleep(delay)

            continue

        if previous_snapshot is not None:
            identities = result.get("identities")
            games = result["schedule"].get("games")

            if (
                not isinstance(identities, list)
                or not isinstance(games, list)
                or not identities
                or len(identities) != len(games)
            ):
                raise SleeperScheduleBridgeError(
                    "Bridge response is missing valid "
                    "historical game identity mappings"
                )

        return {
            **result,

            "consistency": {
                "attempt_count": attempt,

                "retry_count": len(retry_history),

                "recovered": bool(retry_history),

                "retry_history": retry_history
            }
        }

    raise SleeperScheduleBridgeError(
        "Schedule consistency attempts exhausted"
    )
