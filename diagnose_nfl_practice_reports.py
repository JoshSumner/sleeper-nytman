#!/usr/bin/env python3
"""Diagnose live NFL practice participation extraction."""

import argparse
import json

from urllib.parse import urlsplit

from nfl_schedule import get_current_schedule

from discover_nfl_injury_sources import (
    load_directory,
    build_source_candidates,
)

from nfl_injury_source_retrieval import (
    retrieve_html,
    extract_article_candidates,
)

from nfl_injury_report_verification import (
    evaluate_report,
)


MAX_ARTICLES_PER_MATCHUP = 8


def diagnose(selected_teams):
    directory = load_directory()
    schedule = get_current_schedule()

    discovery = build_source_candidates(
        schedule,
        directory
    )

    allowed_hosts = {
        urlsplit(item["domain"]).hostname.lower()
        for item in directory.values()
    }

    allowed_hosts.update({
        host.removeprefix("www.")
        for host in list(allowed_hosts)
    })

    results = []
    failures = []
    cache = {}

    def fetch(url):
        if url not in cache:
            print("Retrieving:", url, flush=True)

            cache[url] = retrieve_html(
                url,
                allowed_hosts
            )

        return cache[url]

    for matchup in discovery["matchups"]:
        teams = {
            matchup["home_team"],
            matchup["away_team"]
        }

        if (
            selected_teams
            and not teams.intersection(selected_teams)
        ):
            continue

        names = [
            directory[team]["name"]
            for team in sorted(teams)
        ]

        article_candidates = {}
        evaluated_urls = set()

        def evaluate_url(url):
            try:
                response = fetch(url)

                final_url = response["final_url"]

                if final_url in evaluated_urls:
                    return

                evaluated_urls.add(final_url)

                result = evaluate_report(
                    response["html"],
                    final_url,
                    schedule,
                    matchup
                )

                results.append(result)

                print(
                    "Extracted:",
                    result["record_count"],
                    "| Conflicts:",
                    result["conflict_count"],
                    "| Source:",
                    final_url,
                    flush=True
                )

            except Exception as error:
                failures.append({
                    "url": url,
                    "teams": sorted(teams),
                    "error": str(error)
                })

        for candidate in matchup["candidates"]:
            url = candidate["url"]

            try:
                response = fetch(url)

                articles = extract_article_candidates(
                    response["html"],
                    response["final_url"],
                    allowed_hosts,
                    schedule["week"],
                    names
                )

                for article in articles:
                    previous = article_candidates.get(
                        article["url"]
                    )

                    if (
                        previous is None
                        or article["score"]
                        > previous["score"]
                    ):
                        article_candidates[
                            article["url"]
                        ] = article

                if (
                    candidate["source_type"]
                    != "NEWS_DISCOVERY_PAGE"
                ):
                    evaluate_url(url)

            except Exception as error:
                failures.append({
                    "url": url,
                    "teams": sorted(teams),
                    "error": str(error)
                })

        ranked = sorted(
            article_candidates.values(),
            key=lambda item: (
                -item["score"],
                item["url"]
            )
        )

        for article in ranked[
            :MAX_ARTICLES_PER_MATCHUP
        ]:
            evaluate_url(article["url"])

    records = [
        record
        for result in results
        for record in result["records"]
    ]

    eligible = [
        record for record in records
        if record["verification_status"]
        == "UNVERIFIED"
    ]

    rejected = [
        record for record in records
        if record["verification_status"]
        == "REJECTED_PERIOD"
    ]

    focus_players = [
        record for record in records
        if record["player"].casefold()
        in {
            "saquon barkley",
            "cam skattebo"
        }
    ]

    team_summary = {}

    for record in eligible:
        team = record["team"]

        entry = team_summary.setdefault(
            team,
            {
                "observations": 0,
                "players": set(),
                "practice_days": set()
            }
        )

        entry["observations"] += 1

        entry["players"].add(
            record["player"]
        )

        entry["practice_days"].add(
            record["day"]
        )

    for entry in team_summary.values():
        entry["players"] = sorted(
            entry["players"]
        )

        entry["practice_days"] = sorted(
            entry["practice_days"]
        )

    summary = {
        "season": schedule["season"],
        "week": schedule["week"],
        "season_type": schedule["season_type"],
        "selected_teams": sorted(selected_teams),
        "sources_evaluated": len(results),
        "retrieval_failures": len(failures),
        "extracted_observations": len(records),
        "unverified_observations": len(eligible),
        "period_rejected_observations": len(rejected),
        "parser_conflicts": sum(
            result["conflict_count"]
            for result in results
        ),
        "verified_records": 0,
        "team_summary": team_summary,
        "focus_players": focus_players,
        "failures": failures,
        "source_results": results
    }

    return summary


def main():
    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--teams",
        nargs="*",
        default=["KC", "PHI", "NYG", "DAL"]
    )

    args = parser.parse_args()

    selected = {
        team.upper()
        for team in args.teams
    }

    unknown = selected - set(load_directory())

    if unknown:
        parser.error(
            "Unknown teams: "
            + ", ".join(sorted(unknown))
        )

    result = diagnose(selected)

    print("\nPRACTICE EXTRACTION DIAGNOSTICS")

    print(json.dumps(
        result,
        indent=2,
        ensure_ascii=False
    ))

    print("\nPRACTICE EXTRACTION SUMMARY")

    for key in (
        "season",
        "week",
        "sources_evaluated",
        "retrieval_failures",
        "extracted_observations",
        "unverified_observations",
        "period_rejected_observations",
        "parser_conflicts",
        "verified_records"
    ):
        print(f"{key}: {result[key]}")

    print("\nFOCUS PLAYER OBSERVATIONS")

    print(json.dumps(
        result["focus_players"],
        indent=2,
        ensure_ascii=False
    ))

    if result["sources_evaluated"] == 0:
        raise SystemExit(
            "No injury report sources evaluated"
        )


if __name__ == "__main__":
    main()
