
#!/usr/bin/env python3
"""Retrieve and parse a single NFL injury report."""

import argparse
import json
import sys
import urllib.request
from pathlib import Path

from injury_report_extractor import extract

RAIDERS_URL = (
    "https://www.raiders.com/news/"
    "raiders-browns-week-12-injury-report"
)


def retrieve(url):
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": "SleeperCommandCenterResearch/1.0"
        },
    )

    with urllib.request.urlopen(
        request, timeout=20
    ) as response:
        if response.status != 200:
            raise RuntimeError(
                f"HTTP status: {response.status}"
            )

        return response.read().decode(
            "utf-8", errors="replace"
        )


def main():
    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--html-file",
        type=Path,
        help="Use saved HTML instead of downloading"
    )

    parser.add_argument(
        "--url",
        default=RAIDERS_URL,
        help="Official injury-report URL"
    )

    parser.add_argument(
        "--output",
        type=Path,
        default=Path("injuries.json")
    )

    args = parser.parse_args()

    try:
        if args.html_file:
            html = args.html_file.read_text(
                encoding="utf-8",
                errors="replace"
            )
            print("Reading saved HTML")
        else:
            print("Retrieving:", args.url)
            html = retrieve(args.url)

        data = extract(
            html,
            source_url=args.url
        )

        total = sum(
            len(team["players"])
            for team in data["teams"]
        )

        if not data["teams"] or total == 0:
            raise RuntimeError(
                "No injury-report players extracted"
            )

        args.output.write_text(
            json.dumps(
                data,
                indent=2,
                ensure_ascii=False
            ) + "\n",
            encoding="utf-8"
        )

        print("Teams:", len(data["teams"]))
        print("Players:", total)
        print("Warnings:", data["warnings"])
        print("Saved:", args.output)

    except Exception as error:
        print("ERROR:", error, file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
