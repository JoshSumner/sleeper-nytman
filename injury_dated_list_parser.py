"""Extract dated paragraph practice reports without verifying them."""

import re
from datetime import date
from bs4 import BeautifulSoup
from injury_daily_parser import paragraph_lines
from injury_parsing_utils import POSITIONS
from nfl_team_identity import TEAM_FULL_NAMES, normalize_team_label

TEAM_RE = re.compile(r"^(.+?) Injury Report Week (\d{1,2})$", re.I)
DATE_RE = re.compile(
    r"^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), "
    r"([A-Za-z]+) (\d{1,2})$", re.I
)
PLAYER_RE = re.compile(
    r"^([A-Z]{1,5}) (.+?) \(([^()]+)\)\s*-\s*"
    r"(DNP|Limited|Full)$"
)
STATUS = {"DNP": "DNP", "Limited": "LP", "Full": "FP"}
MONTHS = "January February March April May June July August September October November December".lower().split()
DAYS = "Monday Tuesday Wednesday Thursday Friday Saturday Sunday".lower().split()


def extract_dated_list(html, calendar_year):
    """Return candidates using an explicit caller-supplied calendar year."""
    soup = BeautifulSoup(html, "html.parser")
    records = []
    for article in soup.find_all("article"):
        team = None
        week = None
        for paragraph in article.find_all("p"):
            lines = paragraph_lines(paragraph)
            if not lines:
                continue
            heading = TEAM_RE.fullmatch(lines[0])
            if heading:
                team = TEAM_FULL_NAMES.get(normalize_team_label(heading[1]))
                week = int(heading[2])
                continue
            if not team or not 1 <= week <= 22:
                continue
            dated = DATE_RE.fullmatch(lines[0])
            if not dated:
                team = None
                continue
            try:
                practice_date = date(calendar_year, MONTHS.index(dated[2].lower()) + 1, int(dated[3]))
            except ValueError:
                continue
            if DAYS[practice_date.weekday()] != dated[1].lower():
                continue
            for line in lines[1:]:
                player = PLAYER_RE.fullmatch(line)
                if not player or player[1] not in POSITIONS:
                    continue
                records.append({
                    "team": team, "week": week,
                    "player": player[2], "position": player[1],
                    "injury": player[3], "practice_date": practice_date.isoformat(),
                    "status": STATUS[player[4]], "estimated": None,
                    "production_eligible": False,
                })
    return records
