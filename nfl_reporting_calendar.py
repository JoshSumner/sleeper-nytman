#!/usr/bin/env python3
"""Schedule-aware NFL practice reporting calendar."""

from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo


NFL_TIMEZONE = ZoneInfo("America/New_York")

# Offsets relative to the scheduled game date.
# Special NFL reporting requirements may override
# these standard reporting schedules.
REPORT_DAY_OFFSETS = {
    "Monday": (-4, -3, -2),
    "Wednesday": (-3, -2, -1),
    "Thursday": (-3, -2, -1),
    "Friday": (-3, -2, -1),
    "Saturday": (-4, -3, -2),
    "Sunday": (-4, -3, -2),
}


def parse_kickoff(value):
    """Parse a timezone-aware kickoff timestamp."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Missing kickoff timestamp")

    text = value.strip()

    if text.endswith("Z"):
        text = text[:-1] + "+00:00"

    kickoff = datetime.fromisoformat(text)

    if kickoff.tzinfo is None:
        raise ValueError(
            "Kickoff timestamp must include a timezone"
        )

    return kickoff.astimezone(NFL_TIMEZONE)


def build_reporting_calendar(
    kickoff,
    now=None,
    report_offsets=None
):
    """Build expected practice reporting dates."""

    game = parse_kickoff(kickoff)
    game_date = game.date()
    game_day = game.strftime("%A")

    if now is None:
        now = datetime.now(NFL_TIMEZONE)

    if not isinstance(now, datetime):
        raise ValueError("Invalid evaluation time")

    if now.tzinfo is None:
        raise ValueError(
            "Evaluation time must include a timezone"
        )

    now = now.astimezone(NFL_TIMEZONE)

    offsets = (
        REPORT_DAY_OFFSETS.get(game_day)
        if report_offsets is None
        else report_offsets
    )

    result = {
        "game_date": game_date.isoformat(),
        "game_day": game_day,
        "kickoff": game.isoformat(),
        "timezone": "America/New_York",
        "calendar_status": "UNVERIFIED",
        "calendar_basis": None,
        "reports": []
    }

    if not offsets:
        return result

    if any(
        type(offset) is not int or offset >= 0
        for offset in offsets
    ):
        raise ValueError(
            "Report offsets must be negative integers"
        )

    offsets = sorted(set(offsets))

    result["calendar_status"] = "EXPECTED"
    result["calendar_basis"] = (
        "override"
        if report_offsets is not None
        else "standard"
    )

    for index, offset in enumerate(offsets):
        report_date = game_date + timedelta(
            days=offset
        )

        deadline = datetime.combine(
            report_date,
            time(16, 0),
            tzinfo=NFL_TIMEZONE
        )

        final_report = index == len(offsets) - 1

        result["reports"].append({
            "date": report_date.isoformat(),
            "day": report_date.strftime("%A").lower(),
            "label": report_date.strftime("%a"),
            "expected_by": deadline.isoformat(),
            "practice_report_expected": True,
            "game_status_expected": final_report,
            "window_status": (
                "UPCOMING"
                if now < deadline
                else "DUE"
            )
        })

    return result
