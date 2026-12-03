
#!/usr/bin/env python3
"""Parse numbered-player NFL injury reports."""

import re
from bs4 import BeautifulSoup

from injury_parsing_utils import (
    normalize_text,
    parse_player_entry,
)

from nfl_team_identity import (
    TEAM_FULL_NAMES,
    TEAM_NICKNAMES,
)


TEAM_NAMES = {
    **TEAM_FULL_NAMES,
    **TEAM_NICKNAMES,
}

DAYS = (
    "monday", "tuesday", "wednesday",
    "thursday", "friday", "saturday", "sunday"
)


DAY_RE = re.compile(
    r"^\s*\*?\s*"
    r"(Monday|Tuesday|Wednesday|Thursday|"
    r"Friday|Saturday|Sunday)\b",
    re.IGNORECASE
)


PLAYER_RE = re.compile(
    r"^[\*\^]?\s*No\.\s*(\d{1,2})\s+"
    r"([A-Z]{1,4})\s+"
    r"(.+?)\s+\(([^()]*)\)\s*"
    r"[\u2013\u2014-]\s*"
    r"(DNP|LP|FP|Questionable|Doubtful|Out|-|--|—)"
    r"\s*\*?$",
    re.IGNORECASE
)

PRACTICE_CODES = {"DNP", "LP", "FP"}


def clean(value):
    return re.sub(
        r"\s+", " ",
        str(value or "").replace("\xa0", " ")
    ).strip()


def paragraph_lines(paragraph):
    """Split paragraph content at BR tags."""
    soup = BeautifulSoup(str(paragraph), "html.parser")
    p = soup.find("p")

    if p is None:
        return []

    for br in p.find_all("br"):
        br.replace_with("\n")

    return [
        clean(line)
        for line in p.get_text().split("\n")
        if clean(line)
    ]


def parse_player_line(line):
    raw = str(line)

    result = parse_player_entry(raw)

    if not result.ok:
        return None

    record = result.record

    return {
        "number": record["number"],
        "position": record["position"],
        "player": record["player"],
        "injury": record["injury"],
        "status": record["status"],
        "raw_text": record["raw_text"],
        "status_changed_marker": (
            "*" in record["footnote_markers"]
        ),
        "footnote_markers": record["footnote_markers"],
    }



def extract_numbered_report(html, source_url=None):
    soup = BeautifulSoup(html, "html.parser")

    teams = {}
    warnings = []
    current_team = None
    current_section = None
    estimated_days = set()
    report_days = set()

    for p in soup.select("article p, .nfl-c-article p"):
        lines = paragraph_lines(p)

        if not lines:
            continue

        text = clean(" ".join(lines))
        lower = text.lower()

        # Identify team report sections.
        team_heading = None

        for key, full_name in TEAM_NAMES.items():
            expected = (
                key + " participation/injury report"
            )

            if lower.startswith(expected):
                team_heading = full_name
                break

        if team_heading:
            current_team = team_heading
            current_section = None
            teams.setdefault(current_team, {})
            continue

        if current_team is None:
            continue

        # Identify game designations.
        if lower == "game status":
            current_section = "game_status"
            continue

        # Identify practice days.
        
        
        
        day_match = DAY_RE.match(text)

        if day_match:
            current_section = day_match.group(1).lower()
            report_days.add(current_section)

            # Remove the day/date heading, including
            # any asterisks surrounding the date.
            remaining = []

            for line in lines:
                line = clean(line)

                line = re.sub(
                    r"^\*?\s*"
                    r"(?:Monday|Tuesday|Wednesday|Thursday|"
                    r"Friday|Saturday|Sunday)"
                    r",?\s+[A-Za-z]+\s+\d{1,2}\s*\*?",
                    "",
                    line,
                    count=1,
                    flags=re.IGNORECASE
                ).strip()

                if line:
                    remaining.append(line)

            lines = remaining

            if not lines:
                continue


        # Identify estimated-practice footnotes.
        if (
            current_section in DAYS
            and (
                "walkthrough" in lower
                or "estimation" in lower
                or "estimated" in lower
            )
            and (
                "estimate" in lower
                or "estimation" in lower
                or "estimated" in lower
            )
        ):
            estimated_days.add(
                (current_team, current_section)
            )

        if current_section not in (
            "game_status", *DAYS
        ):
            continue

        roster = teams[current_team]

        for line in lines:
            raw = clean(line)

            if not re.match(
                r"^[\*\^]?\s*No\.\s*\d+",
                raw,
                re.IGNORECASE
            ):
                continue

            player = parse_player_line(raw)

            if player is None:
                warnings.append(
                    "Unparsed numbered player: "
                    + current_team + " "
                    + raw[:150]
                )
                continue

            key = (
                player["player"].lower(),
                player["position"].lower()
            )

            if key not in roster:
                roster[key] = {
                    "player": player["player"],
                    "position": player["position"],
                    "number": player["number"],
                    "injury": player["injury"],
                    "practice": {},
                    "game_status": None,
                    "raw_injuries": {},
                    "raw_entries": {}
                }

            record = roster[key]
            status = player["status"]

            if current_section == "game_status":
                if status.upper() in PRACTICE_CODES:
                    warnings.append(
                        "Practice code in game status: "
                        + raw
                    )
                    continue

                if record["game_status"] is not None:
                    warnings.append(
                        "Duplicate game status: "
                        + player["player"]
                    )
                    continue

                record["game_status"] = (
                    None if status in ("-", "--", "—")
                    else status
                )

            else:
                if status.upper() not in PRACTICE_CODES:
                    warnings.append(
                        "Unexpected practice status: "
                        + raw
                    )
                    continue

                if current_section in record["practice"]:
                    warnings.append(
                        "Duplicate practice day: "
                        + player["player"] + " "
                        + current_section
                    )
                    continue

                record["practice"][current_section] = {
                    "status": status.upper(),
                    "estimated": False
                }

                record["raw_injuries"][
                    current_section
                ] = player["injury"]

            record["raw_entries"].setdefault(
                current_section, []
            ).append(player["raw_text"])

    output_teams = []

    for team_name, roster in teams.items():
        players = list(roster.values())

        for player in players:
            for day, entry in player["practice"].items():
                entry["estimated"] = (
                    team_name, day
                ) in estimated_days

        if not players:
            warnings.append(
                "No players found: " + team_name
            )

        output_teams.append({
            "team": team_name,
            "players": players
        })

    if not output_teams:
        warnings.append(
            "No numbered injury report sections found"
        )

    return {
        "source_url": source_url,
        "teams": output_teams,
        "warnings": warnings,
        "report_days": sorted(report_days)
    }
