"""Rookie draft history (PICK-HISTORY.1): what past picks were used on, and how
prices fall from 1.01 to 4.12.

Pure calculations, no network. collect_rookie_drafts.py downloads the drafts.
"""
import collections
import datetime
import json
import math

import numpy as np

import market_values as mv

TEAMS = 12
ROUNDS = 4
SLOTS = TEAMS * ROUNDS
FIRST_CLASS = 2021
LAST_DAY = (7, 15)            # rookie drafts after mid-July know too much
ROOKIE_SHARE = .85            # of a draft's picks, else it is not a rookie draft
MIN_DRAFTS = 20               # leave a class out below this
CURVE_START = (2, 1)          # slots are known from February on
MIN_SLOT_TRADES = 10
# First day of each NFL draft. Add next year's before collecting its class.
NFL_DRAFT = {2021: (4, 29), 2022: (4, 28), 2023: (4, 27), 2024: (4, 25), 2025: (4, 24), 2026: (4, 23),
             2027: (4, 29)}


def _day(seconds):
    return datetime.datetime.fromtimestamp(seconds, datetime.timezone.utc).date()


def slot_name(index):
    return f"{index // TEAMS + 1}.{index % TEAMS + 1:02d}"


def rookie_draft(draft):
    """A finished 12-team draft with a rookie draft's length."""
    settings = draft.get("settings") or {}
    return (draft.get("status") == "complete" and draft.get("type") != "auction"
            and settings.get("teams") == TEAMS and 3 <= (settings.get("rounds") or 0) <= 6)


def in_window(draft):
    """Held between that year's NFL draft and mid-July."""
    season = int(draft["season"])
    if season not in NFL_DRAFT or not draft.get("start_time"):
        return False
    day = _day(draft["start_time"] / 1000)
    return datetime.date(season, *NFL_DRAFT[season]) <= day <= datetime.date(season, *LAST_DAY)


def rookie_year(player, season):
    """The player's class. `season` is the one Sleeper counts experience in."""
    year = str((player.get("metadata") or {}).get("rookie_year") or "")
    if year.isdigit() and int(year):
        return int(year)
    return season - player["years_exp"] if isinstance(player.get("years_exp"), int) else None


def build_class(season, drafts, class_of):
    """{"season", "drafts", "slots": [{player: times taken} for 1.01 to 4.12]}, or None."""
    slots, used = [collections.Counter() for _ in range(SLOTS)], 0
    for picks in drafts:
        taken = [(p["pick_no"], str(p["player_id"])) for p in picks or [] if p.get("player_id") and p.get("pick_no")]
        rookies = [(number, player) for number, player in taken if class_of(player) == season]
        if not taken or len(rookies) < ROOKIE_SHARE * len(taken):
            continue
        used += 1
        for number, player in rookies:
            if number <= SLOTS:
                slots[number - 1][player] += 1
    if used < MIN_DRAFTS:
        return None
    return {"season": season, "drafts": used,
            "slots": [dict(sorted(slot.items(), key=lambda item: (-item[1], item[0]))) for slot in slots]}


def slot_trade(raw, season, slot_of, position_of):
    """One trade with this season's picks named by slot, such as "2026 R1 05", or None."""
    named = {}

    def name(pick):
        slot = slot_of.get(pick["roster_id"])
        if str(pick["season"]) == str(season) and int(pick["round"]) <= ROUNDS and slot:
            named[f"{season} R{pick['round']}#{slot}"] = f"{season} R{pick['round']} {slot:02d}"
            return {**pick, "season": f"{season} R{pick['round']}#{slot}"}
        return pick
    trade = mv.parse_transaction({**raw, "draft_picks": [name(p) for p in raw.get("draft_picks") or []]}, position_of)
    if not trade or not datetime.date(season, *CURVE_START) <= _day(trade["t"]) <= datetime.date(season, *LAST_DAY):
        return None
    clean = lambda asset: named.get(asset.rsplit(" ", 1)[0], asset)
    return {**trade, "a": [clean(x) for x in trade["a"]], "b": [clean(x) for x in trade["b"]]}


def slot_values(trades, players, season):
    """Values of 1.01 to 4.12 from one spring's trades, or None when a slot is too rarely traded."""
    trades = sorted(trades, key=lambda t: (-t["t"], t["id"]))
    counts, names = mv.trade_counts(trades), [f"{season} R{i // TEAMS + 1} {i % TEAMS + 1:02d}" for i in range(SLOTS)]
    if min(counts[x] for x in names) < MIN_SLOT_TRADES:
        return None
    # No search rank: today's would give away how each player turned out.
    neutral = {i: {**p, "search_rank": 300, "age": None} for i, p in players.items()}
    assets, logs, *_ = mv.current_values(trades, [], neutral)
    index = {asset: i for i, asset in enumerate(assets)}
    return [mv.ANCHOR_VALUE * math.exp(logs[index[x]]) for x in names]


def falling(values):
    """The closest list that never rises: neighbors out of order share their average."""
    groups = []
    for value in values:
        groups.append([value, 1])
        while len(groups) > 1 and groups[-2][0] < groups[-1][0]:
            value, count = groups.pop()
            total = groups[-1][1] + count
            groups[-1] = [(groups[-1][0] * groups[-1][1] + value * count) / total, total]
    return [value for value, count in groups for _ in range(count)]


def slot_curve(springs):
    """Typical value of each slot over the given springs, 1.01 highest."""
    return [round(x, 1) for x in falling(np.exp(np.mean(np.log(springs), axis=0)))]


def dump(data):
    """JSON with one slot or player per line, so changes are easy to read."""
    line = lambda value: json.dumps(value, separators=(",", ":"), ensure_ascii=False)
    classes = ",\n".join(
        f'{{"season":{c["season"]},"drafts":{c["drafts"]},"slots":[\n' + ",\n".join(map(line, c["slots"])) + "\n]}"
        for c in data["classes"])
    players = ",\n".join(f"{line(k)}:{line(v)}" for k, v in sorted(data["players"].items()))
    head = ",\n".join(f"{line(k)}:{line(data[k])}" for k in ("schemaVersion", "generatedAt", "teams", "curve"))
    return f'{{{head},\n"classes":[\n{classes}\n],\n"players":{{\n{players}\n}}}}\n'
