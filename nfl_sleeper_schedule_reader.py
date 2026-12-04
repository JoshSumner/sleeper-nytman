#!/usr/bin/env python3
"""Read validated shared Sleeper schedules for backend consumers."""

import json

from pathlib import Path

from nfl_reporting_calendar import parse_kickoff


DEFAULT_COLLECTION_PATH = (
    "sleeper-schedule/nfl_schedule_collection.json"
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

VALID_GAME_STATES = frozenset({
    "SCHEDULED",
    "LIVE",
    "FINAL"
})


class SleeperScheduleReadError(RuntimeError):
    """Raised when a shared schedule cannot be safely consumed."""


def valid_identifier(value):
    """Check that an identifier is a nonempty string."""
    return (
        isinstance(value, str)
        and bool(value)
        and value == value.strip()
    )


def load_schedule_collection(
    path=DEFAULT_COLLECTION_PATH
):
    """Load a previously validated schedule collection."""

    path = Path(path)

    if not path.is_file():
        raise SleeperScheduleReadError(
            f"Shared Sleeper schedule is unavailable: {path}"
        )

    try:
        with path.open(
            "r",
            encoding="utf-8"
        ) as source:
            collection = json.load(source)

    except (
        OSError,
        UnicodeError,
        json.JSONDecodeError
    ) as error:
        raise SleeperScheduleReadError(
            f"Unable to read shared Sleeper schedule: {path}"
        ) from error

    if not isinstance(collection, dict):
        raise SleeperScheduleReadError(
            "Schedule collection must be a JSON object"
        )

    if (
        collection.get("valid") is not True
        or type(collection.get("error_count")) is not int
        or collection["error_count"] != 0
        or collection.get("errors") != []
    ):
        raise SleeperScheduleReadError(
            "Shared Sleeper schedule has not passed validation"
        )

    for field in (
        "schedule",
        "enrichment",
        "diagnostics",
        "collection",
        "transition",
        "consistency"
    ):
        if not isinstance(
            collection.get(field),
            dict
        ):
            raise SleeperScheduleReadError(
                f"Schedule collection is missing valid {field}"
            )

    if not isinstance(
        collection.get("identities"),
        list
    ):
        raise SleeperScheduleReadError(
            "Schedule collection is missing identity mappings"
        )

    return collection


def read_operational_schedule(
    collection,
    expected_period=None
):
    """Convert a validated collection to the backend game contract."""

    schedule = collection["schedule"]

    if schedule.get("source") != "Sleeper":
        raise SleeperScheduleReadError(
            "Unexpected shared schedule provider"
        )

    period = {
        "season": schedule.get("season"),
        "week": schedule.get("week"),
        "season_type": schedule.get("season_type")
    }

    if (
        type(period["season"]) is not int
        or not 2021 <= period["season"] <= 2100
        or type(period["week"]) is not int
        or not 1 <= period["week"] <= 18
        or period["season_type"] != "REG"
    ):
        raise SleeperScheduleReadError(
            "Invalid shared schedule reporting period"
        )

    if expected_period is not None:
        expected = {
            field: expected_period.get(field)
            for field in period
        }

        if period != expected:
            raise SleeperScheduleReadError(
                "Shared schedule reporting period mismatch"
            )

    transition = collection["transition"]

    if (
        transition.get("current_period") != period
        or transition.get("type") not in (
            "INITIAL_SCHEDULE",
            "SAME_PERIOD",
            "NEXT_REPORTING_WEEK"
        )
        or transition.get("publication_authorized")
        is not False
        or transition.get("carry_forward_practice_events")
        is not False
    ):
        raise SleeperScheduleReadError(
            "Invalid schedule transition safeguards"
        )

    source_games = schedule.get("games")

    if (
        not isinstance(source_games, list)
        or not source_games
        or type(schedule.get("game_count")) is not int
        or schedule["game_count"] != len(source_games)
    ):
        raise SleeperScheduleReadError(
            "Invalid shared schedule game count"
        )

    identities = collection["identities"]

    if len(identities) != len(source_games):
        raise SleeperScheduleReadError(
            "Game identity mapping count mismatch"
        )

    identity_by_canonical = {}

    for identity in identities:
        if not isinstance(identity, dict):
            raise SleeperScheduleReadError(
                "Invalid game identity mapping"
            )

        canonical = identity.get("canonical_game_id")

        if (
            not valid_identifier(canonical)
            or canonical in identity_by_canonical
        ):
            raise SleeperScheduleReadError(
                "Missing or duplicate canonical game identity"
            )

        identity_by_canonical[canonical] = identity

    raw_games = collection["diagnostics"].get(
        "raw_weekly_scores"
    )

    if (
        not isinstance(raw_games, list)
        or len(raw_games) != len(source_games)
    ):
        raise SleeperScheduleReadError(
            "Raw weekly schedule diagnostics are incomplete"
        )

    raw_by_id = {}

    for game in raw_games:
        if not isinstance(game, dict):
            raise SleeperScheduleReadError(
                "Invalid raw Sleeper game"
            )

        sleeper_id = game.get("game_id")

        if (
            not valid_identifier(sleeper_id)
            or sleeper_id in raw_by_id
        ):
            raise SleeperScheduleReadError(
                "Missing or duplicate raw Sleeper game ID"
            )

        raw_by_id[sleeper_id] = game

    games = []
    seen_ids = set()
    seen_sleeper_ids = set()
    seen_teams = set()
    seen_canonical_ids = set()

    for game in source_games:
        if not isinstance(game, dict):
            raise SleeperScheduleReadError(
                "Invalid operational schedule game"
            )

        game_id = game.get("game_id")
        sleeper_id = game.get("sleeper_game_id")
        canonical = game.get("canonical_game_id")

        if (
            not valid_identifier(game_id)
            or game_id in seen_ids
            or not valid_identifier(sleeper_id)
            or sleeper_id in seen_sleeper_ids
            or not valid_identifier(canonical)
            or canonical in seen_canonical_ids
        ):
            raise SleeperScheduleReadError(
                "Missing or duplicate operational game identity"
            )

        home = game.get("home_team")
        away = game.get("away_team")

        if (
            not isinstance(home, str)
            or not isinstance(away, str)
            or home not in NFL_TEAMS
            or away not in NFL_TEAMS
            or home == away
            or home in seen_teams
            or away in seen_teams
        ):
            raise SleeperScheduleReadError(
                f"Invalid or duplicate NFL matchup: {game_id}"
            )

        expected_canonical = (
            f"{period['season']}:"
            f"{period['season_type']}:"
            f"{period['week']}:"
            f"{away}:{home}"
        )

        if canonical != expected_canonical:
            raise SleeperScheduleReadError(
                f"Canonical game identity mismatch: {game_id}"
            )

        identity = identity_by_canonical.get(
            canonical
        )

        if (
            identity is None
            or identity.get("operational_game_id")
            != game_id
            or identity.get("sleeper_game_id")
            != sleeper_id
        ):
            raise SleeperScheduleReadError(
                f"Game identity mapping mismatch: {game_id}"
            )

        state = game.get("game_state")

        if (
            not isinstance(state, str)
            or state not in VALID_GAME_STATES
            or game.get("canceled") is not False
        ):
            raise SleeperScheduleReadError(
                f"Unverified NFL game state: {game_id}"
            )

        try:
            kickoff = parse_kickoff(
                game.get("kickoff")
            )

        except (
            ValueError,
            TypeError,
            AttributeError
        ) as error:
            raise SleeperScheduleReadError(
                f"Invalid kickoff timestamp: {game_id}"
            ) from error

        raw = raw_by_id.get(sleeper_id)

        if raw is None:
            raise SleeperScheduleReadError(
                f"Missing raw Sleeper game: {sleeper_id}"
            )

        source_status = raw.get("status")

        if not valid_identifier(source_status):
            raise SleeperScheduleReadError(
                f"Missing Sleeper source status: {sleeper_id}"
            )

        games.append({
            "game_id": game_id,
            "sleeper_game_id": sleeper_id,
            "home_team": home,
            "away_team": away,
            "kickoff": kickoff.isoformat(),
            "game_state": state,
            "source_status": source_status
        })

        seen_ids.add(game_id)
        seen_sleeper_ids.add(sleeper_id)
        seen_canonical_ids.add(canonical)
        seen_teams.update({home, away})

    active_teams = schedule.get("active_teams")

    bye_teams = schedule.get("teams_without_games")

    if (
        not isinstance(active_teams, list)
        or not all(
            isinstance(team, str)
            for team in active_teams
        )
        or sorted(active_teams) != sorted(seen_teams)
    ):
        raise SleeperScheduleReadError(
            "Shared schedule active team coverage mismatch"
        )

    expected_byes = sorted(
        NFL_TEAMS - seen_teams
    )

    if (
        not isinstance(bye_teams, list)
        or not all(
            isinstance(team, str)
            for team in bye_teams
        )
        or sorted(bye_teams) != expected_byes
    ):
        raise SleeperScheduleReadError(
            "Shared schedule bye team coverage mismatch"
        )

    games.sort(
        key=lambda game: (
            parse_kickoff(game["kickoff"]),
            game["game_id"]
        )
    )

    return {
        **period,

        "schedule_source": "Sleeper",

        "game_count": len(games),

        "scheduled_team_count": len(seen_teams),

        "teams_without_games": expected_byes,

        "games": games
    }


def get_shared_operational_schedule(
    path=DEFAULT_COLLECTION_PATH,
    expected_period=None
):
    """Load and validate a shared operational NFL schedule."""

    collection = load_schedule_collection(
        path
    )

    return read_operational_schedule(
        collection,
        expected_period=expected_period
    )
