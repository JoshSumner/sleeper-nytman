#!/usr/bin/env python3
"""Shared NFL team identity recognition."""

import json
import re

from pathlib import Path


DIRECTORY_PATH = Path(__file__).with_name(
    "nfl_team_sources.json"
)


def normalize_team_label(value):
    """Normalize team labels for exact matching."""

    return re.sub(
        r"\s+",
        " ",
        str(value or "").strip().lower()
    ).rstrip(":")


def load_team_identities(path=DIRECTORY_PATH):
    """Load team identities from the permanent directory."""

    data = json.loads(
        Path(path).read_text(encoding="utf-8")
    )

    teams = data.get("teams")

    if not isinstance(teams, dict) or len(teams) != 32:
        raise ValueError(
            "Expected 32 NFL team identities"
        )

    full_names = {}
    nicknames = {}
    aliases = {}

    def register(mapping, label, name):
        key = normalize_team_label(label)

        if not key:
            raise ValueError("Empty team label")

        if key in mapping and mapping[key] != name:
            raise ValueError(
                f"Ambiguous team label: {label}"
            )

        mapping[key] = name

    for code, item in teams.items():
        name = item.get("name")

        if not isinstance(name, str) or not name.strip():
            raise ValueError(
                f"Missing NFL team name: {code}"
            )

        nickname = name.split()[-1]

        register(full_names, name, name)
        register(nicknames, nickname, name)

        for label in (code, name, nickname):
            register(aliases, label, name)

    return {
        "full_names": full_names,
        "nicknames": nicknames,
        "aliases": aliases
    }


IDENTITIES = load_team_identities()

TEAM_FULL_NAMES = IDENTITIES["full_names"]
TEAM_NICKNAMES = IDENTITIES["nicknames"]
TEAM_ALIASES = IDENTITIES["aliases"]


def resolve_team_name(value):
    """Resolve an exact recognized NFL team label."""

    return TEAM_ALIASES.get(
        normalize_team_label(value)
    )
