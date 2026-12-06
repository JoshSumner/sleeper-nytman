#!/usr/bin/env python3
"""Evaluate NFL injury report parsers conservatively."""

from collections import defaultdict

from injury_report_extractor import extract
from injury_daily_parser import extract_daily_report
from injury_list_parser import extract_list_report
from injury_numbered_parser import extract_numbered_report

from injury_freshness import (
    check_freshness,
    extract_selected_report_week,
)

from nfl_team_identity import resolve_team_name
from discover_nfl_injury_sources import load_directory


PARSERS = {
    "table": extract,
    "daily": extract_daily_report,
    "list": extract_list_report,
    "numbered": extract_numbered_report,
}

PRACTICE_STATUSES = {"DNP", "LP", "FP"}

PRACTICE_DAYS = {
    "monday", "tuesday", "wednesday",
    "thursday", "friday", "saturday",
    "sunday"
}


def evaluate_report(
    html,
    source_url,
    schedule,
    matchup
):
    """Evaluate parser output without publishing data."""

    directory = load_directory()

    team_codes = {
        item["name"]: code
        for code, item in directory.items()
    }

    expected_teams = {
        matchup["home_team"],
        matchup["away_team"]
    }

    metadata = {}
    metadata_error = None

    try:
        table_report = extract(
            html,
            source_url=source_url
        )

        metadata = {
            key: table_report.get(key)
            for key in (
                "season",
                "week",
                "season_type",
                "published_at",
                "modified_at"
            )
        }

    except Exception as error:
        table_report = None
        metadata_error = str(error)

    selected_week = extract_selected_report_week(
        html
    )

    freshness = check_freshness(
        metadata,
        expected_season=schedule["season"],
        expected_week=schedule["week"],
        expected_season_type=schedule["season_type"]
    )

    period_conflicts = list(
        freshness["conflicts"]
    )

    if selected_week:
        if selected_week["week"] != schedule["week"]:
            period_conflicts.append(
                "Selected report week mismatch"
            )

        if (
            selected_week["season_type"]
            != schedule["season_type"]
        ):
            period_conflicts.append(
                "Selected report season type mismatch"
            )

    parser_results = []
    observations = defaultdict(list)

    for parser_name, parser in PARSERS.items():
        result = {
            "parser": parser_name,
            "status": "NO_RECORDS",
            "warnings": [],
            "unexpected_teams": [],
            "player_count": 0,
            "practice_count": 0
        }

        try:
            if parser_name == "table":
                if table_report is None:
                    raise ValueError(metadata_error)

                report = table_report
            else:
                report = parser(
                    html,
                    source_url=source_url
                )

            result["warnings"] = list(
                report.get("warnings", [])
            )

            for team in report.get("teams", []):
                team_name = resolve_team_name(
                    team.get("team")
                )

                code = team_codes.get(team_name)

                if code not in expected_teams:
                    result["unexpected_teams"].append(
                        team.get("team")
                    )
                    continue

                for player in team.get("players", []):
                    name = str(
                        player.get("player") or ""
                    ).strip()

                    position = str(
                        player.get("position") or ""
                    ).strip().upper()

                    if not name or not position:
                        result["warnings"].append(
                            "Incomplete player identity"
                        )
                        continue

                    result["player_count"] += 1

                    for day, entry in (
                        player.get("practice") or {}
                    ).items():

                        if not isinstance(entry, dict):
                            continue

                        status = entry.get("status")

                        if (
                            day not in PRACTICE_DAYS
                            or status not in PRACTICE_STATUSES
                        ):
                            continue

                        estimated = entry.get("estimated")

                        if type(estimated) is not bool:
                            estimated = None

                        key = (
                            code,
                            name.casefold(),
                            position,
                            day
                        )

                        observations[key].append({
                            "team": code,
                            "player": name,
                            "position": position,
                            "injury": player.get("injury"),
                            "game_status": player.get("game_status"),
                            "day": day,
                            "status": status,
                            "estimated": estimated,
                            "parser": parser_name,
                            "source_url": source_url
                        })

                        result["practice_count"] += 1

            if result["practice_count"]:
                result["status"] = "EXTRACTED"

        except Exception as error:
            result["status"] = "FAILED"
            result["error"] = str(error)

        parser_results.append(result)

    records = []
    conflicts = []

    for key, entries in observations.items():
        signatures = {
            (
                entry["status"],
                entry["estimated"]
            )
            for entry in entries
        }

        if len(signatures) > 1:
            conflicts.append({
                "team": key[0],
                "player": entries[0]["player"],
                "position": key[2],
                "day": key[3],
                "observations": entries
            })
            continue

        record = dict(entries[0])
        designations = {
            str(entry["game_status"]).strip().upper()
            for entry in entries if entry.get("game_status")
        }
        record["game_status_conflict"] = len(designations) > 1
        record["game_status"] = (
            next(iter(designations)) if len(designations) == 1 else None
        )

        record["parsers"] = sorted({
            entry["parser"]
            for entry in entries
        })
        record["verification_status"] = (
            "REJECTED_PERIOD"
            if period_conflicts
            else "UNVERIFIED"
        )

        records.append(record)

    return {
        "source_url": source_url,
        "season": schedule["season"],
        "week": schedule["week"],
        "season_type": schedule["season_type"],
        "expected_teams": sorted(expected_teams),
        "metadata": metadata,
        "metadata_error": metadata_error,
        "freshness": freshness,
        "selected_week": selected_week,
        "period_conflicts": period_conflicts,
        "parser_results": parser_results,
        "records": records,
        "conflicts": conflicts,
        "record_count": len(records),
        "conflict_count": len(conflicts),
        "verified_record_count": 0
    }
