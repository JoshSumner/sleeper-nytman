
#!/usr/bin/env python3
"""Shared, conservative NFL injury text parsing utilities."""

import re
from difflib import SequenceMatcher
import unicodedata
from dataclasses import dataclass, field


POSITIONS = {
    "QB", "RB", "FB", "WR", "TE", "OL", "OT",
    "LT", "RT", "G", "LG", "RG", "C",
    "T", "OG", "DT", "DE", "DL", "NT",
    "LB", "ILB", "OLB", "MLB", "EDGE",
    "CB", "DB", "S", "FS", "SS",
    "K", "P", "LS"
}

PRACTICE = {
    "DNP": "DNP",
    "LP": "LP",
    "FP": "FP",
    "DID NOT PARTICIPATE": "DNP",
    "LIMITED PARTICIPATION": "LP",
    "FULL PARTICIPATION": "FP",
    "DID NOT PARTICIPATE IN PRACTICE": "DNP",
    "LIMITED PARTICIPATION IN PRACTICE": "LP",
    "FULL PARTICIPATION IN PRACTICE": "FP",
}

GAME = {
    "OUT": "Out",
    "DOUBTFUL": "Doubtful",
    "QUESTIONABLE": "Questionable",
}

STATUS_VALUES = {
    **PRACTICE,
    **GAME,
}

DAY_RE = re.compile(
    r"^(Monday|Tuesday|Wednesday|Thursday|"
    r"Friday|Saturday|Sunday)\b",
    re.IGNORECASE
)

DATE_PREFIX_RE = re.compile(
    r"^\s*(?:Monday|Tuesday|Wednesday|Thursday|"
    r"Friday|Saturday|Sunday)"
    r"(?:,\s*[A-Za-z]+\s+\d{1,2})?\s*",
    re.IGNORECASE
)

PLAYER_RE = re.compile(
    r"^(?:No\.\s*(?P<number>\d{1,3})\s+)?"
    r"(?P<position>[A-Za-z]{1,5})\s+"
    r"(?P<name>.+?)\s*"
    r"\((?P<injury>[^()]*)\)\s*$"
)

PREFIX_RE = re.compile(
    r"^(?:No\.\s*(?P<number>\d{1,3})\s+)?"
    r"(?P<position>[A-Za-z]{1,5})\s+"
    r"(?P<remainder>.+)$"
)

STATUS_RE = re.compile(
    r"\s+(?:-|:)\s*"
    r"(?P<status>[A-Za-z][A-Za-z ]*|--?)$"
)


@dataclass
class ParseResult:
    ok: bool
    record: dict | None = None
    warnings: list = field(default_factory=list)
    error: str | None = None


def normalize_text(value):
    """Normalize presentation without changing meaning."""
    text = unicodedata.normalize("NFKC", str(value or ""))
    text = text.replace("\xa0", " ")
    text = text.replace("\u2013", "-")
    text = text.replace("\u2014", "-")
    text = text.replace("\u2212", "-")
    return re.sub(r"\s+", " ", text).strip()


def remove_leading_markers(value):
    """Remove only known leading footnote markers."""
    text = normalize_text(value)
    markers = ""

    while text and text[0] in "*^":
        markers += text[0]
        text = text[1:].lstrip()

    return text, markers



def normalize_status(value):
    """Normalize recognized NFL injury statuses."""
    text = normalize_text(value).upper()
    text = text.strip("*^ ").strip()
    text = re.sub(r"\s+", " ", text)

    exact_statuses = {
        "DNP": "DNP",
        "LP": "LP",
        "FP": "FP",
        "DID NOT PARTICIPATE": "DNP",
        "LIMITED PARTICIPATION": "LP",
        "FULL PARTICIPATION": "FP",
        "DID NOT PARTICIPATE IN PRACTICE": "DNP",
        "LIMITED PARTICIPATION IN PRACTICE": "LP",
        "FULL PARTICIPATION IN PRACTICE": "FP",
        "OUT": "Out",
        "DOUBTFUL": "Doubtful",
        "QUESTIONABLE": "Questionable",
    }

    return exact_statuses.get(text)



def fuzzy_practice_status(value, threshold=0.95):
    """Recognize practice-status typos conservatively."""
    raw = normalize_text(value)
    text = raw.upper().strip("*^ ")

    # Exact matches always take priority.
    exact = normalize_status(text)

    if exact in ("DNP", "LP", "FP"):
        return {
            "status": exact,
            "confidence": 1.0,
            "method": "exact",
            "raw": raw,
        }

    candidates = {
        "DID NOT PARTICIPATE": "DNP",
        "LIMITED PARTICIPATION": "LP",
        "FULL PARTICIPATION": "FP",
        "DID NOT PARTICIPATE IN PRACTICE": "DNP",
        "LIMITED PARTICIPATION IN PRACTICE": "LP",
        "FULL PARTICIPATION IN PRACTICE": "FP",
    }

    scores = []

    for phrase, status in candidates.items():
        score = SequenceMatcher(
            None, text, phrase
        ).ratio()

        scores.append((score, status, phrase))

    scores.sort(reverse=True)

    best_score, best_status, best_phrase = scores[0]

    # Reject ambiguous matches between statuses.
    competing = [
        score for score, status, _ in scores
        if status != best_status
    ]

    next_score = max(competing, default=0.0)

    if (
        best_score >= threshold
        and best_score - next_score >= 0.08
    ):
        return {
            "status": best_status,
            "confidence": round(best_score, 3),
            "method": "fuzzy",
            "matched_phrase": best_phrase,
            "raw": raw,
        }

    return {
        "status": None,
        "confidence": round(best_score, 3),
        "method": "unrecognized",
        "suggested_status": best_status,
        "raw": raw,
    }


def split_day_and_player(value):
    """Separate a day heading from an inline player."""
    raw = str(value)
    text, markers = remove_leading_markers(raw)

    match = DAY_RE.match(text)
    if not match:
        return None

    day = match.group(1).lower()
    remainder = DATE_PREFIX_RE.sub("", text, count=1)
    remainder, trailing = remove_leading_markers(remainder)

    return {
        "day": day,
        "remainder": remainder,
        "markers": markers + trailing,
        "raw_text": raw,
    }


def parse_player_entry(value, roster_names=None):
    """Parse an entry; reject ambiguous name/injury splits.

    roster_names is an optional iterable of known full
    names for the team, not a mandatory dependency.
    """
    raw = str(value)
    text, markers = remove_leading_markers(raw)
    warnings = []

    status_match = STATUS_RE.search(text)
    if not status_match:
        return ParseResult(
            False, error="No recognizable status separator"
        )

    raw_status = status_match.group("status").strip()
    status = normalize_status(raw_status)

    if status is None:
        return ParseResult(
            False, error="Unknown status: " + raw_status
        )

    player_text = text[:status_match.start()].strip()
    match = PLAYER_RE.fullmatch(player_text)

    if match:
        data = match.groupdict()
        number = data["number"]
        position = data["position"].upper()
        name = data["name"].strip()
        injury = data["injury"].strip()

    else:
        # Missing opening parenthesis: only recover
        # when a known roster name uniquely matches.
        prefix = PREFIX_RE.fullmatch(player_text)
        if not prefix:
            return ParseResult(
                False, error="Unrecognized player structure"
            )

        position = prefix["position"].upper()
        number = prefix["number"]
        remainder = prefix["remainder"]

        if not remainder.endswith(")"):
            return ParseResult(
                False, error="Missing injury boundary"
            )

        combined = remainder[:-1].strip()
        names = roster_names or []

        candidates = [
            n for n in names
            if combined.casefold().startswith(
                n.casefold() + " "
            )
        ]

        if len(candidates) != 1:
            return ParseResult(
                False,
                error="Ambiguous player/injury boundary"
            )

        name = candidates[0]
        injury = combined[len(name):].strip()
        warnings.append("Recovered malformed parentheses")

    if position not in POSITIONS:
        return ParseResult(
            False, error="Unknown position: " + position
        )

    if not name or not injury:
        return ParseResult(
            False, error="Missing player name or injury"
        )

    record = {
        "player": name,
        "position": position,
        "number": number,
        "injury": injury,
        "status": status,
        "raw_status": raw_status,
        "raw_text": raw,
        "footnote_markers": markers,
    }

    return ParseResult(
        True, record=record, warnings=warnings
    )
