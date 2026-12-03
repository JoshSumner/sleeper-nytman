#!/usr/bin/env python3
"""Discover candidate official NFL injury report sources."""

import json

from pathlib import Path
from urllib.parse import urlsplit

from nfl_schedule import (
    NFL_TEAMS,
    get_current_schedule,
)


DIRECTORY = Path(__file__).with_name(
    "nfl_team_sources.json"
)


def validate_directory(data):
    """Validate permanent NFL team source configuration."""

    if not isinstance(data, dict):
        raise ValueError("Invalid team source directory")

    if data.get("schema_version") != 1:
        raise ValueError(
            "Unsupported source directory version"
        )

    teams = data.get("teams")

    if not isinstance(teams, dict):
        raise ValueError("Missing team directory")

    if set(teams) != NFL_TEAMS:
        raise ValueError(
            "Directory must contain all 32 NFL teams"
        )

    domains = set()

    for code, item in teams.items():
        if not isinstance(item, dict):
            raise ValueError(
                f"Invalid directory entry: {code}"
            )

        name = item.get("name")
        domain = item.get("domain")

        if not isinstance(name, str) or not name.strip():
            raise ValueError(
                f"Missing team name: {code}"
            )

        if not isinstance(domain, str):
            raise ValueError(
                f"Missing team domain: {code}"
            )

        parsed = urlsplit(domain)

        if (
            parsed.scheme != "https"
            or not parsed.hostname
            or parsed.username
            or parsed.password
            or parsed.port is not None
            or parsed.path not in ("", "/")
            or parsed.query
            or parsed.fragment
        ):
            raise ValueError(
                f"Invalid team domain: {code}"
            )

        if parsed.hostname in domains:
            raise ValueError(
                f"Duplicate team domain: {code}"
            )

        domains.add(parsed.hostname)

    return teams


def load_directory(path=DIRECTORY):
    """Load and validate the permanent source directory."""

    data = json.loads(
        Path(path).read_text(encoding="utf-8")
    )

    return validate_directory(data)


def build_source_candidates(schedule, directory):
    """Generate unverified source candidates per matchup."""

    season = schedule["season"]
    week = schedule["week"]
    season_type = schedule["season_type"]

    if type(season) is not int or not 2000 <= season <= 2100:
        raise ValueError("Invalid schedule season")

    if type(week) is not int or not 1 <= week <= 22:
        raise ValueError("Invalid schedule week")

    if season_type not in ("PRE", "REG", "POST"):
        raise ValueError("Invalid schedule season type")

    if season_type == "REG" and week > 18:
        raise ValueError("Invalid regular-season week")

    games = schedule.get("games")

    if not isinstance(games, list) or not games:
        raise ValueError("No schedule games available")

    matchups = []
    skipped_games = []
    seen_teams = set()
    seen_games = set()

    for game in games:
        game_id = game["game_id"]
        home = game["home_team"]
        away = game["away_team"]

        if (
            home not in directory
            or away not in directory
            or home == away
        ):
            raise ValueError(
                f"Invalid matchup: {game_id}"
            )

        if (
            not game_id
            or game_id in seen_games
            or home in seen_teams
            or away in seen_teams
        ):
            raise ValueError(
                f"Duplicate matchup: {game_id}"
            )

        seen_games.add(game_id)
        seen_teams.update((home, away))

        if game.get("game_state") not in (
            "SCHEDULED", "LIVE", "FINAL"
        ):
            skipped_games.append({
                "game_id": game_id,
                "teams": [home, away],
                "reason": "GAME_SCHEDULE_UNVERIFIED"
            })
            continue

        candidates = []
        seen_urls = set()

        def add_candidate(
            url,
            host_team,
            source_type,
            priority
        ):
            if url in seen_urls:
                return

            seen_urls.add(url)

            candidates.append({
                "url": url,
                "host_team": host_team,
                "source_type": source_type,
                "priority": priority,
                "expected_teams": [home, away],
                "verification_status": "UNVERIFIED"
            })

        for team in (home, away):
            domain = directory[team][
                "domain"
            ].rstrip("/")

            add_candidate(
                f"{domain}/team/injury-report/"
                f"week/{season_type}-{week}",
                team,
                "EXPLICIT_WEEK_PAGE",
                1
            )

        for team in (home, away):
            domain = directory[team][
                "domain"
            ].rstrip("/")

            add_candidate(
                f"{domain}/team/injury-report/",
                team,
                "GENERAL_INJURY_PAGE",
                2
            )

        for team in (home, away):
            domain = directory[team][
                "domain"
            ].rstrip("/")

            add_candidate(
                f"{domain}/news/",
                team,
                "NEWS_DISCOVERY_PAGE",
                3
            )

        matchups.append({
            "game_id": game_id,
            "home_team": home,
            "away_team": away,
            "kickoff": game["kickoff"],
            "game_state": game["game_state"],
            "candidates": candidates
        })

    return {
        "season": season,
        "week": week,
        "season_type": season_type,
        "discovery_status": "CANDIDATES_ONLY",
        "matchup_count": len(matchups),
        "candidate_count": sum(
            len(item["candidates"])
            for item in matchups
        ),
        "teams_without_games": sorted(
            NFL_TEAMS - seen_teams
        ),
        "skipped_games": skipped_games,
        "matchups": matchups
    }


def discover_current_sources():
    """Discover candidates using the current NFL schedule."""

    directory = load_directory()
    schedule = get_current_schedule()

    return build_source_candidates(
        schedule,
        directory
    )


def main():
    """Print source discovery diagnostics."""

    result = discover_current_sources()

    print(json.dumps(
        result,
        indent=2,
        ensure_ascii=False
    ))


if __name__ == "__main__":
    main()
