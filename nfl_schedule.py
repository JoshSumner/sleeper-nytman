#!/usr/bin/env python3
"""Retrieve and validate NFL schedules and reporting calendars."""

import json
import os
import urllib.request

from nfl_sleeper_schedule_reader import (
    get_shared_operational_schedule
)

from datetime import datetime, timezone
from urllib.parse import urlencode

from nfl_reporting_calendar import (
    build_reporting_calendar,
    parse_kickoff,
)


SLEEPER_STATE_URL = (
    "https://api.sleeper.app/v1/state/nfl"
)

ESPN_SCOREBOARD_URL = (
    "https://site.api.espn.com/apis/site/v2/"
    "sports/football/nfl/scoreboard"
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
    "pre": ("PRE", 1),
    "preseason": ("PRE", 1),
    "reg": ("REG", 2),
    "regular": ("REG", 2),
    "post": ("POST", 3),
    "postseason": ("POST", 3),
    "playoffs": ("POST", 3)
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

    if season_type[0] == "REG" and week > 18:
        raise ValueError(
            "Invalid regular-season week"
        )

    return {
        "season": season,
        "week": week,
        "season_type": season_type[0],
        "espn_season_type": season_type[1]
    }


def fetch_current_period():
    """Retrieve the current NFL reporting period."""
    return normalize_period(
        fetch_json(SLEEPER_STATE_URL)
    )


def schedule_url(period):
    """Build the ESPN schedule request URL."""
    params = urlencode({
        "dates": period["season"],
        "seasontype": period["espn_season_type"],
        "week": period["week"],
        "limit": 100
    })

    return f"{ESPN_SCOREBOARD_URL}?{params}"


def parse_schedule(data, period):
    """Validate ESPN games against the requested period."""
    if not isinstance(data, dict):
        raise ValueError("Invalid ESPN schedule")

    events = data.get("events")

    if not isinstance(events, list) or not events:
        raise ValueError("No NFL games returned")

    games = []
    seen_teams = set()
    seen_games = set()

    for event in events:
        season = event.get("season", {})
        week = event.get("week", {})

        if (
            season.get("year") != period["season"]
            or season.get("type")
                != period["espn_season_type"]
            or week.get("number") != period["week"]
        ):
            raise ValueError(
                "ESPN game reporting period mismatch"
            )

        game_id = str(event.get("id") or "")

        if not game_id or game_id in seen_games:
            raise ValueError(
                "Missing or duplicate NFL game ID"
            )

        competitions = event.get("competitions", [])

        if len(competitions) != 1:
            raise ValueError(
                f"Invalid competition: {game_id}"
            )

        competitors = competitions[0].get(
            "competitors", []
        )

        home = [
            item for item in competitors
            if item.get("homeAway") == "home"
        ]

        away = [
            item for item in competitors
            if item.get("homeAway") == "away"
        ]

        if (
            len(competitors) != 2
            or len(home) != 1
            or len(away) != 1
        ):
            raise ValueError(
                f"Invalid matchup: {game_id}"
            )

        home_team = normalize_team(
            home[0].get("team", {}).get(
                "abbreviation"
            )
        )

        away_team = normalize_team(
            away[0].get("team", {}).get(
                "abbreviation"
            )
        )

        if (
            home_team not in NFL_TEAMS
            or away_team not in NFL_TEAMS
            or home_team == away_team
        ):
            raise ValueError(
                f"Invalid NFL teams: {game_id}"
            )

        if (
            home_team in seen_teams
            or away_team in seen_teams
        ):
            raise ValueError(
                "Duplicate team in NFL schedule"
            )

        kickoff = parse_kickoff(
            event.get("date")
        )

        status = event.get(
            "status", {}
        ).get("type", {})

        state = str(
            status.get("state", "")
        ).lower()

        status_name = str(
            status.get("name", "")
        ).upper()

        if any(
            term in status_name
            for term in (
                "POSTPONED",
                "CANCELED",
                "CANCELLED",
                "SUSPENDED",
                "DELAYED"
            )
        ):
            game_state = "UNVERIFIED"

        elif status.get("completed") is True:
            game_state = "FINAL"

        elif state == "in":
            game_state = "LIVE"

        elif state == "pre":
            game_state = "SCHEDULED"

        else:
            game_state = "UNVERIFIED"

        games.append({
            "game_id": game_id,
            "home_team": home_team,
            "away_team": away_team,
            "kickoff": kickoff.isoformat(),
            "game_state": game_state,
            "source_status": status_name
        })

        seen_games.add(game_id)
        seen_teams.update({
            home_team,
            away_team
        })

    return sorted(
        games,
        key=lambda game: (
            parse_kickoff(game["kickoff"]),
            game["game_id"]
        )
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
    """Retrieve the current period and reporting calendars."""

    provider = os.environ.get(
        "NFL_SCHEDULE_PROVIDER",
        "ESPN"
    )

    if provider == "Sleeper":
        schedule = get_shared_operational_schedule()

        period = {
            "season": schedule["season"],
            "week": schedule["week"],
            "season_type": schedule["season_type"]
        }

        games = schedule["games"]

        source = schedule["schedule_source"]

    elif provider == "ESPN":
        period = fetch_current_period()

        url = schedule_url(period)

        games = parse_schedule(
            fetch_json(url),
            period
        )

        source = url

    else:
        raise ValueError(
            f"Unsupported NFL schedule provider: {provider}"
        )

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
        "schedule_source": source,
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
