
#!/usr/bin/env python3
"""Parse NFL injury reports presented as player lists."""

import re
from bs4 import BeautifulSoup

from nfl_team_identity import (
    TEAM_FULL_NAMES,
    TEAM_NICKNAMES,
)


TEAM_LABELS = {
    **TEAM_FULL_NAMES,
    **TEAM_NICKNAMES,
}

DAY_ALIASES = {
    "mon": "monday",
    "tue": "tuesday",
    "tues": "tuesday",
    "wed": "wednesday",
    "thu": "thursday",
    "thur": "thursday",
    "thurs": "thursday",
    "fri": "friday",
    "sat": "saturday",
    "sun": "sunday",
}

DAYS = (
    "monday", "tuesday", "wednesday",
    "thursday", "friday", "saturday", "sunday"
)

DAY_PATTERN = (
    r"Mon(?:day)?|Tue(?:s(?:day)?)?|"
    r"Wed(?:nesday)?|Thu(?:rs(?:day)?)?|"
    r"Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?"
)

PRACTICE_RE = re.compile(
    r"\b(DNP|LP|FP)\s*"
    r"\(\s*(" + DAY_PATTERN + r")\.?\s*\)",
    re.IGNORECASE
)



PLAYER_RE = re.compile(
    r"^\s*([A-Z]{1,3})\s+"
    r"(.+?)\s*"
    r"\(([^()]*)\)\s*"
    r"[\u2013\u2014\-]\s*"
    r"(.+)$",
    re.DOTALL
)

MALFORMED_PLAYER_RE = re.compile(
    r"^\s*([A-Z]{1,3})\s+"
    r"(.+?)\)\s*"
    r"[\u2013\u2014\-]\s*"
    r"(.+)$",
    re.DOTALL
)

KNOWN_INJURIES = {
    "knee", "ankle", "hamstring", "shoulder",
    "back", "foot", "hip", "groin", "calf",
    "concussion", "illness", "wrist", "thumb",
    "elbow", "neck", "quadriceps", "achilles",
    "hand", "toe", "ribs", "chest", "abdomen"
}



GAME_RE = re.compile(
    r"\bGame\s+Status\s*:\s*"
    r"(Questionable|Doubtful|Out|Unspecified)",
    re.IGNORECASE
)


def clean(text):
    return re.sub(
        r"\s+", " ",
        str(text or "").replace("\xa0", " ")
    ).strip()


def normalize_day(value):
    value = clean(value).lower().rstrip(".")
    return DAY_ALIASES.get(value, value)


def parse_player(text):
    raw = clean(text)
    
    match = PLAYER_RE.match(raw)

    if match:
        position, name, injury, details = match.groups()
    else:
        malformed = MALFORMED_PLAYER_RE.match(raw)

        if not malformed:
            return None

        position, combined, details = malformed.groups()

        words = combined.split()

        # Identify the injury from the end of the text.
        if len(words) < 3:
            return None

        injury = words[-1]
        name = " ".join(words[:-1])

        if injury.lower() not in KNOWN_INJURIES:
            return None

    practice_matches = list(
        PRACTICE_RE.finditer(details)
    )

    if not practice_matches:
        return None

    practice = {}
    raw_practice = {}

    for match in practice_matches:
        status = match.group(1).upper()
        day = normalize_day(match.group(2))

        if day not in DAYS:
            continue

        if day in practice:
            raise ValueError(
                f"Duplicate practice day for {name}: {day}"
            )

        practice[day] = {
            "status": status,
            "estimated": False
        }

        raw_practice[day] = match.group(0)

    game_match = GAME_RE.search(details)

    game_status = (
        clean(game_match.group(1))
        if game_match else None
    )

    return {
        "player": clean(name),
        "position": clean(position),
        "injury": clean(injury) or None,
        "practice": practice,
        "game_status": game_status,
        "raw_text": raw,
        "raw_practice": raw_practice
    }


def extract_list_report(html, source_url=None):
    soup = BeautifulSoup(html, "html.parser")

    headings = [
        h for h in soup.select("h3")
        if clean(h.get_text(" ", strip=True)).lower()
        in TEAM_LABELS
    ]

    if not headings:
        raise ValueError(
            "No recognized team headings found"
        )

    # Use the first occurrence of each team heading.
    # Restrict extraction to the expected report sections.
    selected = []
    seen_teams = set()

    for heading in headings:
        key = clean(
            heading.get_text(" ", strip=True)
        ).lower()

        if key not in seen_teams:
            selected.append((heading, key))
            seen_teams.add(key)

    teams = []
    warnings = []

    for index, (heading, key) in enumerate(selected):
        team_name = TEAM_LABELS[key]
        players = []
        seen_players = set()

        next_heading = (
            selected[index + 1][0]
            if index + 1 < len(selected)
            else None
        )

        # Traverse in document order, ending at the
        # next team section or article heading.
        for element in heading.next_elements:
            if element is next_heading:
                break

            if getattr(element, "name", None) in (
                "h2", "h3"
            ) and element is not heading:
                break

            if getattr(element, "name", None) != "li":
                continue

            text = clean(
                element.get_text(" ", strip=True)
            )

            if not PRACTICE_RE.search(text):
                continue

            try:
                player = parse_player(text)
            except ValueError as error:
                warnings.append(str(error))
                continue

            if player is None:
                warnings.append(
                    f"Unparsed player entry: {text[:100]}"
                )
                continue

            identity = (
                player["player"].lower(),
                player["position"].lower()
            )

            if identity in seen_players:
                warnings.append(
                    f"Duplicate player: {player['player']}"
                )
                continue

            seen_players.add(identity)
            players.append(player)

        if not players:
            warnings.append(
                f"No player records for {team_name}"
            )

        teams.append({
            "team": team_name,
            "players": players
        })

    return {
        "source_url": source_url,
        "teams": teams,
        "warnings": warnings
    }
