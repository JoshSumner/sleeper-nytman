#!/usr/bin/env python3
"""Retrieve and validate NFL schedules and reporting calendars."""

import json
import urllib.request

from datetime import datetime, timezone

from nfl_sleeper_schedule_reader import (
    get_shared_operational_schedule
)

from nfl_reporting_calendar import (
    build_reporting_calendar,
)


SLEEPER_STATE_URL = (
    "https://api.sleeper.app/v1/state/nfl"
)

NFL_TEAMS = frozenset({
    "ARI", "ATL", "BAL", "BUF",
    "CAR", "CHI", "CIN", "CLE",
    "DAL", "DEN", "DET", "GB",
    "HOU", "IND", "JAX", "KC",
    "LAC", "LAR", "LV", "MIA",
    "MIN", "NE", "NO", "NYG",
    "NYJ", "PHI", "PIT", "SEA",
    "SF", "TB", "TEN", "WAS"
})

TEAM_ALIASES = {
    "WSH": "WAS",
    "JAC": "JAX",
    "LA": "LAR",
    "OAK": "LV",
    "SD": "LAC",
    "STL": "LAR"
}

SEASON_TYPES = {
    "pre": "PRE",
    "preseason": "PRE",
    "reg": "REG",
    "regular": "REG",
    "post": "POST",
    "postseason": "POST",
    "playoffs": "POST"
}


def fetch_json(url):
    """Retrieve JSON from an external data source."""
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent":
                "SleeperCommandCenterResearch/1.0",
            "Accept": "application/json"
        }
    )

    with urllib.request.urlopen(
        request, timeout=25
    ) as response:
        if response.status != 200:
            raise RuntimeError(
                f"HTTP {response.status}: {url}"
            )

        return json.loads(
            response.read().decode("utf-8")
        )


def normalize_team(value):
    """Normalize team abbreviations."""
    code = str(value or "").strip().upper()
    return TEAM_ALIASES.get(code, code)


def normalize_period(state):
    """Validate the reporting period from Sleeper."""
    if not isinstance(state, dict):
        raise ValueError("Invalid NFL state response")

    try:
        season = int(str(state["season"]))
        week = int(str(state["week"]))
    except (KeyError, ValueError, TypeError):
        raise ValueError(
            "Invalid NFL season or week"
        )

    raw_type = str(
        state.get("season_type", "")
    ).strip().lower()

    season_type = SEASON_TYPES.get(raw_type)

    if not season_type:
        raise ValueError(
            f"Unsupported season type: {raw_type}"
        )

    if not 2000 <= season <= 2100:
        raise ValueError("Invalid NFL season")

    if not 1 <= week <= 22:
        raise ValueError("Invalid NFL week")

    if season_type == "REG" and week > 18:
        raise ValueError(
            "Invalid regular-season week"
        )

    return {
        "season": season,
        "week": week,
        "season_type": season_type
    }


def fetch_current_period():
    """Retrieve the current NFL reporting period."""
    return normalize_period(
        fetch_json(SLEEPER_STATE_URL)
    )


def build_team_calendars(games, now=None):
    """Build reporting calendars for scheduled teams."""
    if now is None:
        now = datetime.now(timezone.utc)

    teams = {}

    for game in games:
        for team, opponent, home in (
            (
                game["home_team"],
                game["away_team"],
                True
            ),
            (
                game["away_team"],
                game["home_team"],
                False
            )
        ):
            calendar = build_reporting_calendar(
                game["kickoff"],
                now=now
            )

            if game["game_state"] == "UNVERIFIED":
                calendar["calendar_status"] = (
                    "UNVERIFIED"
                )
                calendar["reports"] = []

            teams[team] = {
                "team": team,
                "opponent": opponent,
                "home": home,
                "game_id": game["game_id"],
                "game_state": game["game_state"],
                **calendar
            }

    return teams


def get_current_schedule():
    """Read the validated Sleeper schedule and build reporting calendars."""

    schedule = get_shared_operational_schedule()

    period = {
        "season": schedule["season"],
        "week": schedule["week"],
        "season_type": schedule["season_type"]
    }

    games = schedule["games"]

    now = datetime.now(timezone.utc)

    teams = build_team_calendars(
        games,
        now=now
    )

    return {
        "season": period["season"],
        "week": period["week"],
        "season_type": period["season_type"],
        "generated_at": now.isoformat(),
        "schedule_source": schedule["schedule_source"],
        "game_count": len(games),
        "scheduled_team_count": len(teams),
        "teams_without_games": sorted(
            NFL_TEAMS - set(teams)
        ),
        "games": games,
        "teams": teams
    }
    
def main():
    """Print the current reporting calendar."""
    result = get_current_schedule()

    print(json.dumps(
        result,
        indent=2,
        ensure_ascii=False
    ))


if __name__ == "__main__":
    main()
