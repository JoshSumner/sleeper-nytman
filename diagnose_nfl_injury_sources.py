#!/usr/bin/env python3
"""Diagnose live NFL injury report source accessibility."""

import argparse
import json

from urllib.parse import urlsplit

from bs4 import BeautifulSoup

from discover_nfl_injury_sources import (
    load_directory,
    build_source_candidates,
)

from nfl_schedule import get_current_schedule

from nfl_injury_source_retrieval import (
    retrieve_html,
    extract_article_candidates,
)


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
    seen_urls = set()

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

        team_names = [
            directory[team]["name"]
            for team in sorted(teams)
        ]

        for candidate in matchup["candidates"]:
            url = candidate["url"]

            if url in seen_urls:
                continue

            seen_urls.add(url)

            result = {
                "url": url,
                "teams": sorted(teams),
                "source_type":
                    candidate["source_type"],
                "verification_status": "UNVERIFIED"
            }

            print(
                "Retrieving:",
                url,
                flush=True
            )

            try:
                response = retrieve_html(
                    url,
                    allowed_hosts
                )

                html = response["html"]

                soup = BeautifulSoup(
                    html,
                    "html.parser"
                )

                title = (
                    soup.title.get_text(
                        " ", strip=True
                    )
                    if soup.title else None
                )

                articles = extract_article_candidates(
                    html,
                    response["final_url"],
                    allowed_hosts,
                    discovery["week"],
                    team_names
                )

                result.update({
                    "retrieval_status": "SUCCESS",
                    "final_url":
                        response["final_url"],
                    "http_status":
                        response["http_status"],
                    "attempts":
                        response["attempts"],
                    "page_title": title,
                    "html_length": len(html),
                    "table_count":
                        len(soup.select("table")),
                    "article_candidates": articles
                })

            except Exception as error:
                result.update({
                    "retrieval_status": "FAILED",
                    "error_type":
                        type(error).__name__,
                    "error": str(error)
                })

            results.append(result)

    successful = [
        item for item in results
        if item["retrieval_status"] == "SUCCESS"
    ]

    articles = {
        article["url"]
        for item in successful
        for article in item["article_candidates"]
    }

    summary = {
        "season": discovery["season"],
        "week": discovery["week"],
        "season_type": discovery["season_type"],
        "selected_teams": sorted(selected_teams),
        "sources_attempted": len(results),
        "sources_retrieved": len(successful),
        "sources_failed":
            len(results) - len(successful),
        "pages_with_tables": sum(
            item["table_count"] > 0
            for item in successful
        ),
        "unique_article_candidates":
            len(articles),
        "verified_injury_reports": 0,
        "results": results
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

    print("\nSOURCE RETRIEVAL DIAGNOSTICS")

    print(json.dumps(
        result,
        indent=2,
        ensure_ascii=False
    ))

    print("\nSOURCE RETRIEVAL SUMMARY")

    for key in (
        "season",
        "week",
        "sources_attempted",
        "sources_retrieved",
        "sources_failed",
        "pages_with_tables",
        "unique_article_candidates",
        "verified_injury_reports"
    ):
        print(f"{key}: {result[key]}")

    if result["sources_retrieved"] == 0:
        raise SystemExit(
            "No candidate sources retrieved"
        )


if __name__ == "__main__":
    main()
