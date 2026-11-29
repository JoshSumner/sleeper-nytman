
#!/usr/bin/env python3
"""Conservative NFL injury-report freshness checks."""

import re
from datetime import datetime, timezone

from bs4 import BeautifulSoup


def parse_date(value):
    """Parse an ISO date or timestamp."""
    if not value:
        return None

    try:
        text = str(value).strip()
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"

        return datetime.fromisoformat(text)
    except (ValueError, TypeError):
        return None


def check_freshness(
    report,
    expected_season,
    expected_week,
    expected_season_type="REG",
):
    """Classify freshness without guessing missing metadata."""

    season = report.get("season")
    week = report.get("week")

    evidence = []
    conflicts = []

    if season is not None:
        if str(season) != str(expected_season):
            conflicts.append(
                f"Season mismatch: {season} "
                f"vs {expected_season}"
            )
        else:
            evidence.append("season matches")

    if week is not None:
        if str(week) != str(expected_week):
            conflicts.append(
                f"Week mismatch: {week} "
                f"vs {expected_week}"
            )
        else:
            evidence.append("week matches")

    report_type = report.get("season_type")

    if report_type is not None:
        if str(report_type).upper() != str(
            expected_season_type
        ).upper():
            conflicts.append(
                f"Season type mismatch: {report_type}"
            )
        else:
            evidence.append("season type matches")

    if conflicts:
        status = "STALE"
    elif season is not None and week is not None:
        status = "CURRENT"
    else:
        status = "UNVERIFIED"

    return {
        "status": status,
        "expected_season": expected_season,
        "expected_week": expected_week,
        "expected_season_type": expected_season_type,
        "reported_season": season,
        "reported_week": week,
        "reported_season_type": report_type,
        "published_at": report.get("published_at"),
        "modified_at": report.get("modified_at"),
        "evidence": evidence,
        "conflicts": conflicts,
    }

def extract_selected_report_week(html):
    """Extract explicitly selected NFL injury-report week."""
    soup = BeautifulSoup(html, "html.parser")

    matches = []

    for option in soup.select("option[selected]"):
        label = option.get_text(" ", strip=True)
        value = option.get("value", "")

        week_match = re.search(
            r"\bWeek\s+(\d{1,2})\b",
            label,
            re.IGNORECASE
        )

        path_match = re.search(
            r"/injury-report/week/"
            r"(REG|PRE|POST)-(\d{1,2})",
            value,
            re.IGNORECASE
        )

        if not week_match or not path_match:
            continue

        label_week = int(week_match.group(1))
        path_week = int(path_match.group(2))

        if label_week != path_week:
            continue

        matches.append({
            "week": label_week,
            "season_type": path_match.group(1).upper(),
            "source": "selected_week_option",
            "selector_value": value,
        })

    if len(matches) != 1:
        return None

    return matches[0]
