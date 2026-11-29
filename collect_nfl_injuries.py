
#!/usr/bin/env python3
"""Collect and validate NFL injury reports from verified sources."""

import json
import re
import sys
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from injury_report_extractor import extract

from injury_list_parser import extract_list_report

from injury_daily_parser import extract_daily_report
from injury_numbered_parser import extract_numbered_report


from injury_freshness import (
    check_freshness,
    extract_selected_report_week,
)




REGISTRY = Path("nfl_injury_sources.json")
OUTPUT = Path("nfl_injuries_combined.json")

TEAM_NAMES = {
    "ARI": "Arizona Cardinals",
    "ATL": "Atlanta Falcons",
    "BAL": "Baltimore Ravens",
    "BUF": "Buffalo Bills",
    "CAR": "Carolina Panthers",
    "CHI": "Chicago Bears",
    "CIN": "Cincinnati Bengals",
    "CLE": "Cleveland Browns",
    "DAL": "Dallas Cowboys",
    "DEN": "Denver Broncos",
    "DET": "Detroit Lions",
    "GB": "Green Bay Packers",
    "HOU": "Houston Texans",
    "IND": "Indianapolis Colts",
    "JAX": "Jacksonville Jaguars",
    "KC": "Kansas City Chiefs",
    "LAC": "Los Angeles Chargers",
    "LAR": "Los Angeles Rams",
    "LV": "Las Vegas Raiders",
    "MIA": "Miami Dolphins",
    "MIN": "Minnesota Vikings",
    "NE": "New England Patriots",
    "NO": "New Orleans Saints",
    "NYG": "New York Giants",
    "NYJ": "New York Jets",
    "PHI": "Philadelphia Eagles",
    "PIT": "Pittsburgh Steelers",
    "SEA": "Seattle Seahawks",
    "SF": "San Francisco 49ers",
    "TB": "Tampa Bay Buccaneers",
    "TEN": "Tennessee Titans",
    "WAS": "Washington Commanders",
}


def normalize(value):
    return re.sub(r"[^a-z0-9]", "", str(value).lower())



def identify_team(name):
    if not name:
        return None

    value = normalize(name)

    # Remove common report-title suffixes.
    for suffix in (
        "injuryreport",
        "practicereport",
    ):
        if value.endswith(suffix):
            value = value[:-len(suffix)]

    for code, full_name in TEAM_NAMES.items():
        if value == normalize(full_name):
            return code

    return None



def download(url):
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": "SleeperCommandCenterResearch/1.0"
        }
    )

    with urllib.request.urlopen(
        request, timeout=25
    ) as response:
        if response.status != 200:
            raise RuntimeError(
                f"HTTP {response.status}"
            )

        return response.read().decode(
            "utf-8",
            errors="replace"
        )


def main():
    registry = json.loads(
        REGISTRY.read_text(encoding="utf-8")
    )

    configured = registry["teams"]
    expected_codes = set(TEAM_NAMES)

    codes = [item["team"] for item in configured]

    if len(codes) != 32 or set(codes) != expected_codes:
        raise RuntimeError(
            "Registry must contain all 32 unique NFL teams"
        )

    if len(set(codes)) != len(codes):
        raise RuntimeError("Duplicate team in registry")

    season = registry["season"]
    week = registry["week"]
    season_type = registry["season_type"]

    
    sources = defaultdict(set)
    source_parsers = {}

    for item in configured:
        url = item.get("source_url")

        if not url:
            continue

        parser_type = item.get("parser", "table")

        
        if parser_type not in ("table", "list", "daily", "numbered"):

            raise RuntimeError(
                f"Unsupported parser: {parser_type}"
            )

        if (
            url in source_parsers
            and source_parsers[url] != parser_type
        ):
            raise RuntimeError(
                f"Conflicting parser settings for {url}"
            )

        sources[url].add(item["team"])
        source_parsers[url] = parser_type


    print("NFL Injury Collector")
    print("Season:", season)
    print("Week:", week)
    print("Unique verified URLs:", len(sources))

    
    collected = {}
    errors = []
    recoverable_warnings = []
    source_results = []


    for url, expected_teams in sources.items():
        print("\nRetrieving:", url)

        try:
            
            html = download(url)

            parser_type = source_parsers[url]

            print("Parser:", parser_type)

            
            
            if parser_type == "list":
                report = extract_list_report(
                    html,
                    source_url=url
                )
            elif parser_type == "daily":
                report = extract_daily_report(
                    html,
                    source_url=url
                )
            elif parser_type == "numbered":
                report = extract_numbered_report(
                    html,
                    source_url=url
                )
            else:
                report = extract(
                    html,
                    source_url=url
                )


            freshness = check_freshness(
                report,
                expected_season=season,
                expected_week=week,
                expected_season_type=season_type,
            )

            selected_week = extract_selected_report_week(html)

            freshness["selected_week_evidence"] = selected_week

            if selected_week:
                print(
                    "Selected report week:",
                    selected_week["week"],
                    "| Season type:",
                    selected_week["season_type"],
                    "| Selector:",
                    selected_week["selector_value"],
                )

            print(
                "Freshness:",
                freshness["status"],
                "| Evidence:",
                freshness["evidence"],
                "| Conflicts:",
                freshness["conflicts"],
            )



            found = []
            source_warnings = list(
                report.get("warnings", [])
            )

            for team_data in report["teams"]:
                code = identify_team(
                    team_data.get("team")
                )

                if not code:
                    source_warnings.append(
                        "Unrecognized team: "
                        + str(team_data.get("team"))
                    )
                    continue

                if code not in expected_teams:
                    source_warnings.append(
                        f"Unexpected team {code}"
                    )
                    continue

                players = team_data["players"]

                if not players:
                    source_warnings.append(
                        f"No players for {code}"
                    )
                    continue

                if code in collected:
                    source_warnings.append(
                        f"Duplicate report for {code}"
                    )
                    continue

                unique_players = []
                seen = set()

                for player in players:
                    key = (
                        normalize(player["player"]),
                        normalize(player["position"])
                    )

                    if key in seen:
                        source_warnings.append(
                            "Duplicate player in "
                            + code + ": "
                            + player["player"]
                        )
                        continue

                    seen.add(key)
                    unique_players.append(player)

                collected[code] = {
                    "team": code,
                    "team_name": TEAM_NAMES[code],
                    
                    "freshness": freshness,

                    "players": unique_players,
                    "source_url": url,
                    "published_at": report.get(
                        "published_at"
                    ),
                    "modified_at": report.get(
                        "modified_at"
                    )
                }

                found.append(code)

                print(
                    code,
                    len(unique_players),
                    "players"
                )

            missing = expected_teams - set(found)

            for code in sorted(missing):
                source_warnings.append(
                    f"Expected team {code} not found"
                )

            source_results.append({
                "url": url,
                
                "freshness": freshness,

                "expected_teams": sorted(
                    expected_teams
                ),
                "found_teams": sorted(found),
                "warnings": source_warnings
            })

            
            for warning in source_warnings:
                if (
                    warning.startswith("RECOVERABLE:")
                    or warning.startswith(
                        "Fuzzy practice match for "
                    )
                ):
                    recoverable_warnings.append(warning)
                else:
                    errors.append(warning)


        except Exception as error:
            message = f"{url}: {error}"
            errors.append(message)

            source_results.append({
                "url": url,
                "expected_teams": sorted(
                    expected_teams
                ),
                "found_teams": [],
                "error": str(error)
            })

            print("ERROR:", message)

    covered = sorted(collected)

    missing = sorted(
        expected_codes - set(covered)
    )

    unconfigured = sorted(
        item["team"]
        for item in configured
        if not item["source_url"]
    )

    total_players = sum(
        len(team["players"])
        for team in collected.values()
    )

    result = {
        "season": season,
        "season_type": season_type,
        "week": week,
        "generated_at": datetime.now(
            timezone.utc
        ).isoformat(),
        "coverage": {
            "total_nfl_teams": 32,
            "teams_with_data": len(covered),
            "teams_missing_data": len(missing),
            "teams_covered": covered,
            "teams_missing": missing,
            "sources_not_configured": unconfigured,
            "unique_urls_tested": len(sources),
            "total_players": total_players,
            "complete": len(covered) == 32
        },
        "teams": [
            collected[code]
            for code in covered
        ],
        
        "source_results": source_results,
        "warnings": errors,
        "recoverable_warnings": recoverable_warnings

    }

    OUTPUT.write_text(
        json.dumps(
            result,
            indent=2,
            ensure_ascii=False
        ) + "\n",
        encoding="utf-8"
    )

    freshness_counts = {
        "CURRENT": 0,
        "UNVERIFIED": 0,
        "STALE": 0,
    }

    for team in collected.values():
        freshness_info = team.get("freshness", {})
        status = freshness_info.get(
            "status", "UNVERIFIED"
        )

        if status in freshness_counts:
            freshness_counts[status] += 1

    print("\nFRESHNESS SUMMARY")
    print(
        "Current teams:",
        freshness_counts["CURRENT"]
    )
    print(
        "Unverified teams:",
        freshness_counts["UNVERIFIED"]
    )
    print(
        "Stale teams:",
        freshness_counts["STALE"]
    )

    print("\nCOLLECTION SUMMARY")
    print("Teams covered:", len(covered), "/ 32")
    print("Players:", total_players)
    print("Missing teams:", len(missing))
    
    print("Critical errors:", len(errors))
    print("Recoverable warnings:", len(recoverable_warnings))

    print("Output:", OUTPUT)

    if errors:
        print("\nWARNINGS:")
        for error in errors:
            print("-", error)

    if len(covered) < 4:
        print(
            "FAIL: Fewer than four expected "
            "teams were collected"
        )
        sys.exit(1)

    if errors:
        print(
            "FAIL: Source validation warnings "
            "require review"
        )
        sys.exit(1)

    
    if recoverable_warnings:
        print(
            "PASS WITH WARNINGS: "
            "Configured sources validated"
        )
        print("\nRECOVERABLE WARNINGS:")
        for warning in recoverable_warnings:
            print("-", warning)
    else:
        print("PASS: Configured sources validated")



if __name__ == "__main__":
    main()
