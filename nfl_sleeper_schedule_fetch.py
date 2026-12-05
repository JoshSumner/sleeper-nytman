#!/usr/bin/env python3
"""Retrieve Sleeper NFL schedule and weekly game details."""

import json
import time
import urllib.request
import urllib.error

from datetime import datetime, timezone


SLEEPER_API_BASE = "https://api.sleeper.app"

REQUEST_TIMEOUT = 15
MAX_ATTEMPTS = 3
RETRY_DELAY_SECONDS = 2

RETRYABLE_HTTP_CODES = frozenset({
    408, 429, 500, 502, 503, 504
})


class SleeperScheduleFetchError(RuntimeError):
    """Raised when Sleeper schedule retrieval fails."""


def utc_now():
    """Return the current UTC timestamp."""
    return (
        datetime.now(timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def validate_period(season, week, season_type):
    """Validate a supported NFL reporting period."""
    if (
        type(season) is not int
        or not 2021 <= season <= 2100
    ):
        raise ValueError("Invalid NFL season")

    if season_type != "REG":
        raise ValueError(
            "Sleeper schedule retrieval currently "
            "supports regular season only"
        )

    if (
        type(week) is not int
        or not 1 <= week <= 18
    ):
        raise ValueError(
            "Invalid regular-season week"
        )


def season_schedule_url(season):
    """Construct the full-season schedule URL."""
    return (
        f"{SLEEPER_API_BASE}"
        f"/schedule/nfl/regular/{season}"
    )


def weekly_scores_url(season, week):
    """Construct the weekly game details URL."""
    return (
        f"{SLEEPER_API_BASE}"
        f"/scores/nfl/regular/{season}/{week}"
    )


def fetch_json_array(url):
    """Retrieve a nonempty JSON array with bounded retries."""
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent":
                "SleeperCommandCenterResearch/1.0",
            "Accept": "application/json"
        }
    )

    last_error = None

    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            with urllib.request.urlopen(
                request,
                timeout=REQUEST_TIMEOUT
            ) as response:
                if response.status != 200:
                    raise SleeperScheduleFetchError(
                        f"Unexpected HTTP status "
                        f"{response.status}: {url}"
                    )

                payload = json.loads(
                    response.read().decode("utf-8")
                )

                if (
                    not isinstance(payload, list)
                    or not payload
                ):
                    raise SleeperScheduleFetchError(
                        f"Expected nonempty JSON array: {url}"
                    )

                return payload

        except urllib.error.HTTPError as error:
            last_error = error

            if error.code not in RETRYABLE_HTTP_CODES:
                raise SleeperScheduleFetchError(
                    f"Non-retryable HTTP error "
                    f"{error.code}: {url}"
                ) from error

        except (
            urllib.error.URLError,
            TimeoutError,
            ConnectionError,
            json.JSONDecodeError,
            UnicodeDecodeError,
            SleeperScheduleFetchError
        ) as error:
            last_error = error

        if attempt < MAX_ATTEMPTS:
            time.sleep(
                RETRY_DELAY_SECONDS * attempt
            )

    raise SleeperScheduleFetchError(
        f"Sleeper retrieval failed after "
        f"{MAX_ATTEMPTS} attempts: {url}; "
        f"last error: {last_error}"
    ) from last_error


def fetch_sleeper_schedule(
    season,
    week,
    season_type="REG"
):
    """Retrieve both raw Sleeper schedule responses."""
    validate_period(
        season,
        week,
        season_type
    )

    season_url = season_schedule_url(season)

    weekly_url = weekly_scores_url(
        season,
        week
    )

    collection_started_at = utc_now()

    season_schedule = fetch_json_array(
        season_url
    )

    season_retrieved_at = utc_now()

    weekly_scores = fetch_json_array(
        weekly_url
    )

    weekly_retrieved_at = utc_now()

    return {
        "source": "Sleeper",

        "expected_period": {
            "season": season,
            "week": week,
            "season_type": season_type
        },

        "collection": {
            "started_at":
                collection_started_at,

            "completed_at":
                weekly_retrieved_at,

            "season_schedule": {
                "url": season_url,

                "retrieved_at":
                    season_retrieved_at,

                "record_count":
                    len(season_schedule)
            },

            "weekly_scores": {
                "url": weekly_url,

                "retrieved_at":
                    weekly_retrieved_at,

                "record_count":
                    len(weekly_scores)
            }
        },

        "season_schedule": season_schedule,

        "weekly_scores": weekly_scores
    }
