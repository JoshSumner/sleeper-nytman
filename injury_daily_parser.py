
#!/usr/bin/env python3
"""Parse NFL daily participation-group injury reports."""

import re
from bs4 import BeautifulSoup, NavigableString, Tag

from nfl_team_identity import (
    TEAM_FULL_NAMES,
    TEAM_NICKNAMES,
)


TEAM_NAMES = {
    **TEAM_FULL_NAMES,
    **TEAM_NICKNAMES,
}

DAY_NAMES = {
    "monday": "monday",
    "tuesday": "tuesday",
    "wednesday": "wednesday",
    "thursday": "thursday",
    "friday": "friday",
    "saturday": "saturday",
    "sunday": "sunday",
}

STATUS_NAMES = {
    "did not participate": "DNP",
    "limited participation": "LP",
    "full participation": "FP",
}

PLAYER_RE = re.compile(
    r"^([A-Z]{1,4})\s+(.+?)\s+\(([^()]*)\)$"
)

DAY_RE = re.compile(
    r"\b(Monday|Tuesday|Wednesday|Thursday|"
    r"Friday|Saturday|Sunday)\b",
    re.IGNORECASE
)


def clean(value):
    return re.sub(
        r"\s+", " ",
        str(value or "").replace("\xa0", " ")
    ).strip()


def parse_player_line(text):
    match = PLAYER_RE.fullmatch(clean(text))

    if not match:
        return None

    position, name, injury = match.groups()

    return {
        "player": clean(name),
        "position": position,
        "injury": clean(injury),
    }


def paragraph_lines(paragraph):
    """Split a paragraph at BR elements."""
    lines = []
    current = []

    for child in paragraph.children:
        if isinstance(child, Tag) and child.name == "br":
            value = clean(" ".join(current))
            if value:
                lines.append(value)
            current = []
        elif isinstance(child, NavigableString):
            current.append(str(child))
        elif isinstance(child, Tag):
            current.append(
                child.get_text(" ", strip=True)
            )

    value = clean(" ".join(current))
    if value:
        lines.append(value)

    return lines


def extract_daily_report(html, source_url=None):
    soup = BeautifulSoup(html, "html.parser")

    teams = {}
    warnings = []
    current_day = None
    current_team = None
    estimated = {}

    # Limit parsing to headings and paragraphs in
    # document order. News paragraphs are ignored
    # unless inside a recognized team section.
    for element in soup.find_all(
        ["h2", "h3", "h4", "h5", "p"]
    ):
        if element.name in ("h2", "h3", "h4", "h5"):
            title = clean(
                element.get_text(" ", strip=True)
            )
            lower = title.lower()

            if "injury report" in lower:
                day_match = DAY_RE.search(title)

                                if day_match and not any(
                    re.search(
                        rf"\b{re.escape(label)}\b",
                        lower
                    )
                    for label in TEAM_NAMES
                ):
                    current_day = DAY_NAMES[
                        day_match.group(1).lower()
                    ]
                    current_team = None
                    continue

                for key, full_name in TEAM_NAMES.items():
                    if lower == key + " injury report":
                        current_team = full_name
                        teams.setdefault(full_name, {})
                        break
                else:
                    current_team = None

            else:
                current_team = None

            continue

        if not current_day or not current_team:
            continue

        lines = paragraph_lines(element)
        if not lines:
            continue

        text = clean(" ".join(lines))
        lower = text.lower()

        # Preserve estimated-practice information.
        if (
            "estimation" in lower
            or "estimated" in lower
        ) and (
            "walkthrough" in lower
            or "did not practice" in lower
            or "injury report" in lower
        ):
            estimated[(current_team, current_day)] = True
            continue

        
        # Recognize participation headings even when
        # the first player appears on the same line.
        first_line = clean(lines[0]).strip("* ")

        status = None
        first_player = None

        for label, code in STATUS_NAMES.items():
            if first_line.lower().startswith(label):
                status = code
                first_player = clean(
                    first_line[len(label):]
                ).strip("* ")
                break

        if not status:
            continue

        player_lines = lines[1:]

        if first_player:
            player_lines = [first_player] + player_lines

        for line in player_lines:

            if line.startswith("*"):
                line = line.lstrip("*").strip()

            player = parse_player_line(line)

            if player is None:
                warnings.append(
                    "Unparsed player: "
                    + current_team + " "
                    + current_day + " "
                    + line[:120]
                )
                continue

            key = (
                player["player"].lower(),
                player["position"].lower()
            )

            roster = teams[current_team]

            if key not in roster:
                roster[key] = {
                    "player": player["player"],
                    "position": player["position"],
                    "injury": player["injury"],
                    "practice": {},
                    "game_status": None,
                    "raw_injuries": {}
                }

            record = roster[key]

            if current_day in record["practice"]:
                warnings.append(
                    "Duplicate player/day: "
                    + player["player"] + " "
                    + current_day
                )
                continue

            record["practice"][current_day] = {
                "status": status,
                "estimated": False
            }

            record["raw_injuries"][current_day] = (
                player["injury"]
            )

            # Keep the latest encountered injury text.
            record["injury"] = player["injury"]

    output_teams = []

    for team_name, roster in teams.items():
        players = list(roster.values())

        for player in players:
            for day, entry in player["practice"].items():
                entry["estimated"] = estimated.get(
                    (team_name, day), False
                )

        output_teams.append({
            "team": team_name,
            "players": players
        })

    if not output_teams:
        warnings.append(
            "No daily injury report sections found"
        )

    for team in output_teams:
        if not team["players"]:
            warnings.append(
                "No players extracted for "
                + team["team"]
            )

    return {
        "source_url": source_url,
        "teams": output_teams,
        "warnings": warnings,
        "report_days": sorted({
            day
            for team in output_teams
            for player in team["players"]
            for day in player["practice"]
        })
    }
