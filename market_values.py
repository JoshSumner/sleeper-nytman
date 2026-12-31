"""Player Market Values (MARKET.1): values from completed Sleeper trades.

Pure calculations, no network. collect_market_trades.py downloads the trades.

A trade is {"id", "t" (epoch seconds), "a": [asset, ...], "b": [asset, ...]}.
An asset is a Sleeper player id or a pick such as "2027 R1 early".

Method: every asset has one value. A side is worth its best piece in full, plus
each other piece less a fixed roster-spot cost (never under a fifth of that
piece), so several small pieces are worth less than their sum. Values and the cost are fitted together so that
the two sides of real trades are closer to each other than to random sides of
other trades. Assets with few trades lean on a rough starting point (position,
age and Sleeper's search rank; round and year for picks).
"""
import collections
import datetime
import json
import math

import numpy as np
from scipy import sparse
from scipy.optimize import minimize

POSITIONS = ("QB", "RB", "WR", "TE")
DAY = 86400
PERIODS = (14, 28, 56)     # the app's 2, 4 and 8 weeks
HISTORY_PERIOD = 28        # the value saved for each day, the app's default period
DAILY_DAYS = 100           # the chart's 3 months and a little
FLOOR_TRADES = 500         # leave a period out below this
MIN_ASSET_TRADES = 4       # leave out assets seen less often
ANCHOR = slice(4, 60)      # the 5th to 60th values ...
ANCHOR_VALUE = 450         # ... average this, which puts the top near 1,200
# TREND.2 (owner, 2026-12-27): the last 2 weeks against the 4 weeks before them;
# with too few trades for that, the last 4 weeks against the 4 before.
TREND_WINDOWS = ((14, 42), (28, 56))
TREND_MIN_CHANGE = .10     # a clear move needs 10% or more ...
TREND_MIN_Z = 2.0          # ... and twice the bootstrap error. With shuffled trade dates, about
                           # a quarter as many moves pass, so one in four can be chance.
TREND_MIN_TRADES = 8       # in both windows
BUSY_MIN_TRADES = 10       # trading "picks up" with at least this many trades,
BUSY_MIN_RATIO = 1.5       # 1.5 times the share of all trades it had before,
BUSY_MIN_Z = 2.5           # and more than chance explains
STEADY_SAMPLES = 250       # more random sides, so values do not jump between runs
TIERS = 18
TIERED_ASSETS = 260
# TRADE.1, used by the trade calculator: when only one side has a top
# ELITE_RANK asset, that asset counts ELITE_BONUS more. A holdout test on real
# trades found a small, fairly consistent effect; the owner chose to keep it.
ELITE_RANK = 24
ELITE_BONUS = .13
SPOT_FLOOR = .2            # every extra piece still adds this share of its value
ROUND_NAMES = {1: "1st", 2: "2nd", 3: "3rd", 4: "4th", 5: "5th+"}


def is_pick(asset):
    return " R" in asset


def pick_name(asset):
    season, round_, *part = asset.split()
    return " ".join([season, *part, ROUND_NAMES[int(round_[1:])]])


def parse_transaction(raw, position_of, tier_of=lambda season, roster_id: None, startup=None):
    """One Sleeper transaction as a trade, or None when it cannot be used.

    startup: the season of a new league's startup draft. Its picks look like rookie
    picks to Sleeper, but the 5th round of a startup is a real starter.
    """
    if raw.get("type") != "trade" or raw.get("status") != "complete" or raw.get("waiver_budget"):
        return None
    rosters = raw.get("roster_ids") or []
    if len(rosters) != 2 or not raw.get("status_updated"):
        return None
    if startup and any(str(pick["season"]) == str(startup) for pick in raw.get("draft_picks") or []):
        return None
    sides = {roster: [] for roster in rosters}
    drops = raw.get("drops") or {}
    for player, roster in (raw.get("adds") or {}).items():
        if roster not in sides or drops.get(player) is None:
            return None
        if position_of(player) in POSITIONS:
            sides[roster].append(player)
    for pick in raw.get("draft_picks") or []:
        if pick.get("owner_id") not in sides:
            return None
        season, round_ = str(pick["season"]), int(pick["round"])
        asset = f"{season} R{min(round_, 5)}"
        if round_ <= 2:
            tier = tier_of(season, pick["roster_id"])
            if tier:
                asset += " " + tier
        sides[pick["owner_id"]].append(asset)
    a, b = (collections.Counter(side) for side in sides.values())
    same = a & b                       # equal picks on both sides cancel out
    a, b = sorted((a - same).elements()), sorted((b - same).elements())
    if not a or not b:
        return None
    return {"id": str(raw["transaction_id"]), "t": int(raw["status_updated"] // 1000), "a": a, "b": b}


def pick_tiers(rosters):
    """{roster id: early / mid / late} by max points; lowest third is early."""
    def points(roster):
        settings = roster.get("settings") or {}
        return (settings.get("ppts") or 0) + (settings.get("ppts_decimal") or 0) / 100
    if not rosters or sum(points(roster) > 0 for roster in rosters) < len(rosters) / 2:
        return {}
    ordered = sorted(rosters, key=points)
    count = len(ordered)
    return {roster["roster_id"]: "early" if i < count / 3 else "mid" if i < 2 * count / 3 else "late"
            for i, roster in enumerate(ordered)}


def _prior(assets, players):
    rows = np.zeros((len(assets), 19))
    first = min((int(asset[:4]) for asset in assets if is_pick(asset)), default=0)
    for i, asset in enumerate(assets):
        if is_pick(asset):
            season, round_ = asset.split()[:2]
            rows[i, 16:19] = 1, int(round_[1:]), int(season) - first
            continue
        player = players[asset]
        at = POSITIONS.index(player["position"]) * 4
        rank = math.log(min(player.get("search_rank") or 9999, 1500) + 5) - 5
        rows[i, at:at + 4] = 1, rank, rank * rank, ((player.get("age") or 26) - 26) / 4
    return rows


def _sides(trades, index):
    result = []
    for side in "ab":
        rows, columns = [], []
        for i, trade in enumerate(trades):
            for asset in trade[side]:
                rows.append(i)
                columns.append(index[asset])
        result.append(sparse.csr_matrix((np.ones(len(rows)), (rows, columns)), shape=(len(trades), len(index))))
    return result


def fit(trades, assets, players, seed=0, iterations=250, others=40, spread=.5):
    """(log value of every asset, roster-spot cost in the same units).

    The scale is arbitrary; only ratios matter, the cost's included.
    """
    prior = _prior(assets, players)
    index = {asset: i for i, asset in enumerate(assets)}
    a, b = _sides(trades, index)
    count, m, q = len(trades), len(assets), prior.shape[1]
    both = sparse.vstack([a, b]).tocsr()
    drawn = np.random.default_rng(seed).integers(0, count, (count, others))
    drawn[:, 0] = np.arange(count)     # column 0 is the real other side
    other = np.concatenate([drawn + count, drawn])
    # Pieces side by side, so that each side's best one can be found.
    sides = [trade[side] for side in "ab" for trade in trades]
    sizes = np.array([len(side) for side in sides])
    slot = np.arange(sizes.max())[None, :] < sizes[:, None]
    piece = np.zeros(slot.shape, int)
    piece[slot] = [index[asset] for side in sides for asset in side]

    def objective(z):
        beta, own, log_sigma, cost = z[:q], z[q:q + m], z[q + m], math.exp(z[q + m + 1])
        value = np.exp(np.clip(prior @ beta + own * spread, -12, 12))
        each = np.where(slot, value[piece], -1)
        best = np.zeros(slot.shape, bool)
        best[np.arange(len(sides)), each.argmax(1)] = True
        above = each - cost > SPOT_FLOOR * each
        worth = np.where(best, each, np.where(above, each - cost, SPOT_FLOOR * each))
        total = np.where(slot, worth, 0).sum(1)
        logs = np.log(total)
        gap = logs[:, None] - logs[other]
        precision = np.exp(-2 * log_sigma)
        heavy = 1 + gap * gap * precision / 4
        score = -2.5 * np.log(heavy)
        top = score.max(1, keepdims=True)
        share = np.exp(score - top)
        norm = share.sum(1, keepdims=True)
        share /= norm
        loss = -(score[:, 0] - top[:, 0] - np.log(norm[:, 0]))
        grad = share.copy()
        grad[:, 0] -= 1
        grad /= 2
        by_gap = grad * (-5 * gap * precision / 4 / heavy)
        by_log = by_gap.sum(1) - np.bincount(other.ravel(), by_gap.ravel(), 2 * count)
        by_total = by_log / total
        by_piece = by_total[:, None] * np.where(best | above, 1, SPOT_FLOOR)
        by_asset = np.bincount(piece[slot], by_piece[slot], m) * value
        by_cost = -(by_total @ (slot & ~best & above).sum(1)) * cost
        by_sigma = (grad * 5 * gap * gap * precision / 4 / heavy).sum()
        return (loss.sum() / 2 + .5 * own @ own + .01 * beta @ beta,
                np.concatenate([prior.T @ by_asset + .02 * beta, by_asset * spread + own, [by_sigma, by_cost]]))

    start = np.zeros(q + m + 2)
    start[[1, 5, 9, 13]] = -.8
    start[-2] = math.log(.35)
    start[-1] = math.log(.1)
    z = minimize(objective, start, jac=True, method="L-BFGS-B",
                 bounds=[(None, None)] * (q + m + 1) + [(-10, 3)],
                 options={"maxiter": iterations, "maxcor": 20}).x
    return prior @ z[:q] + z[q:q + m] * spread, math.exp(z[q + m + 1])


def _resample(trades, rng):
    return [trades[i] for i in rng.integers(0, len(trades), len(trades))]


def trade_counts(trades):
    return collections.Counter(asset for trade in trades for asset in trade["a"] + trade["b"])


def current_values(current, previous, players):
    """(assets, log values, roster-spot cost, trade counts, positions that set the scale)."""
    now = trade_counts(current)
    assets = sorted(set(now) | set(trade_counts(previous))) if len(previous) >= FLOOR_TRADES else sorted(now)
    logs, cost = fit(current, assets, players, others=STEADY_SAMPLES)
    order = [i for i in np.argsort(-logs) if now[assets[i]] >= MIN_ASSET_TRADES][ANCHOR]
    if len(order) < 20 or not np.isfinite(logs).all():
        raise ValueError("Values did not converge")
    shift = logs[order].mean()
    return assets, logs - shift, cost * math.exp(-shift), now, order


def compare(current, previous, players, rounds=40):
    """Fit one period and resample it.

    Returns (assets, log values, their error, roster-spot cost on the same scale).
    """
    assets, logs, cost, _, order = current_values(current, previous, players)
    rng = np.random.default_rng(5)
    again = [fit(_resample(current, rng), assets, players, i, 150)[0] for i in range(rounds)]
    return assets, logs, np.std([x - x[order].mean() for x in again], axis=0), cost


def window_trends(trades, players, now, window, rounds=24):
    """{asset: (percent change, is it clear)} for one of TREND_WINDOWS.

    Every change is given; it is clear when it is large enough and more than
    normal noise. Assets with too few trades on either side are left out.
    """
    days, until = window
    current = [t for t in trades if now - t["t"] < days * DAY]
    previous = [t for t in trades if days * DAY <= now - t["t"] < until * DAY]
    if min(len(current), len(previous)) < FLOOR_TRADES:
        return {}
    after, before = trade_counts(current), trade_counts(previous)
    assets = sorted(set(after) | set(before))
    weight = np.array([min(after[x], before[x]) for x in assets], float)
    weight[weight < TREND_MIN_TRADES] = 0
    if not weight.any():
        return {}
    # Only differences between assets count: the market as a whole has no trend.
    level = lambda gap: gap - np.average(gap, weights=weight)
    move = level(fit(current, assets, players, others=STEADY_SAMPLES)[0] - fit(previous, assets, players, others=STEADY_SAMPLES)[0])
    rng = np.random.default_rng(5)
    noise = np.std([level(fit(_resample(current, rng), assets, players, i, 150)[0] -
                          fit(_resample(previous, rng), assets, players, i, 150)[0]) for i in range(rounds)], axis=0)
    return {assets[i]: (round((math.exp(move[i]) - 1) * 100),
                        bool(abs(move[i]) >= math.log(1 + TREND_MIN_CHANGE) and abs(move[i]) >= TREND_MIN_Z * noise[i]))
            for i in np.flatnonzero(weight)}


def add_trends(periods, trades, players, now, pool=map):
    """Fill in every row's trend: the first window with enough trades of him."""
    count = len(TREND_WINDOWS)
    found = list(pool(window_trends, [trades] * count, [players] * count, [now] * count, TREND_WINDOWS))
    for period in periods:
        for row in period["rows"]:
            for (days, _), trends in zip(TREND_WINDOWS, found):
                if row["id"] in trends:
                    row["trend"], row["clear"] = trends[row["id"]]
                    row["trendDays"] = days
                    break


def volume(now, before, total_now, total_before):
    """(share of all trades compared with before, is trading picking up).

    Shares, because all trading slows down after trade deadlines.
    """
    if not total_before:
        return None, False
    ratio = (now / total_now) / ((before or .5) / total_before)
    z = math.log(ratio) / math.sqrt(1 / now + 1 / max(before, 1))
    return round(ratio, 1), now >= BUSY_MIN_TRADES and ratio >= BUSY_MIN_RATIO and z >= BUSY_MIN_Z


def tiers(logs):
    """Tier number for each value (highest first): natural breaks in log value."""
    n = min(len(logs), TIERED_ASSETS)
    groups = min(TIERS, n)
    x = np.asarray(logs[:n], float)
    one, two = np.r_[0, np.cumsum(x)], np.r_[0, np.cumsum(x * x)]
    best = np.full((groups + 1, n + 1), np.inf)
    back = np.zeros((groups + 1, n + 1), int)
    best[0, 0] = 0
    for g in range(1, groups + 1):
        for j in range(g, n + 1):
            i = np.arange(g - 1, j)
            cost = best[g - 1, i] + two[j] - two[i] - (one[j] - one[i]) ** 2 / (j - i)
            pick = int(np.argmin(cost))
            best[g, j], back[g, j] = cost[pick], i[pick]
    result, end = [groups + 1] * len(logs), n
    for g in range(groups, 0, -1):
        start = back[g, end]
        result[start:end] = [g] * (end - start)
        end = start
    return result


def build_period(trades, players, now, days):
    """One period of the values file, or None with too few trades."""
    current = [t for t in trades if now - t["t"] < days * DAY]
    previous = [t for t in trades if days * DAY <= now - t["t"] < 2 * days * DAY]
    if len(current) < FLOOR_TRADES:
        return None
    if len(previous) < FLOOR_TRADES:
        previous = []
    assets, logs, error, cost = compare(current, previous, players)
    counts, earlier = trade_counts(current), trade_counts(previous)
    kept = [i for i in np.argsort(-logs) if counts[assets[i]] >= MIN_ASSET_TRADES]
    tier = tiers([logs[i] for i in kept])
    rows = []
    for at, i in enumerate(kept):
        asset, value = assets[i], ANCHOR_VALUE * math.exp(logs[i])
        ratio, busy = volume(counts[asset], earlier[asset], len(current), len(previous))
        rows.append({
            "id": asset, "value": max(1, round(value)),
            "low": max(1, round(value * math.exp(-1.28 * error[i]))),
            "high": max(1, round(value * math.exp(1.28 * error[i]))),
            "tier": tier[at], "trend": None, "trades": counts[asset],
            "before": earlier[asset] if previous else None, "volume": ratio, "busy": busy,
        })
    return {"days": days, "tradeCount": len(current), "previousCount": len(previous) or None,
            "spotCost": round(ANCHOR_VALUE * cost), "rows": rows}


def _usable(trades, players, now):
    players = {k: v for k, v in players.items() if v.get("position") in POSITIONS}
    # A fixed order, so the same trades always give the same values.
    return sorted((t for t in trades if t["t"] <= now and all(is_pick(x) or x in players for x in t["a"] + t["b"])),
                  key=lambda t: (-t["t"], t["id"])), players


def _date(now):
    return datetime.datetime.fromtimestamp(now, datetime.timezone.utc).date().isoformat()


def history_day(values):
    """Today's line of the history file, or None without the 4-week period."""
    for period in values["periods"]:
        if period["days"] == HISTORY_PERIOD:
            return {"date": _date(values["generatedAt"]), "values": {row["id"]: row["value"] for row in period["rows"]}}
    return None


def thin(history, keep=DAILY_DAYS):
    """Every day of the last months, and one a week before that, so the file stays small."""
    if not history:
        return history
    number = lambda day: datetime.date.fromisoformat(day["date"]).toordinal()
    edge, kept = number(history[-1]) - keep, []
    for day in history:
        if number(day) >= edge or not kept or number(day) - number(kept[-1]) >= 7:
            kept.append(day)
    return kept


def add_day(history, day):
    """History with this day added; a second run on one day replaces the first."""
    if not day:
        return history
    return sorted([old for old in history if old["date"] != day["date"]] + [day], key=lambda old: old["date"])


def rebuild_day(trades, players, now):
    """A past day's line from saved trades, by the nightly method, or None with too few.

    Age and search rank are today's: Sleeper does not keep old ones. They only
    steer players with few trades.
    """
    trades, players = _usable(trades, players, now)
    span = HISTORY_PERIOD * DAY
    current = [t for t in trades if now - t["t"] < span]
    if len(current) < FLOOR_TRADES:
        return None
    previous = [t for t in trades if span <= now - t["t"] < 2 * span]
    assets, logs, _, counts, _ = current_values(current, previous, players)
    return {"date": _date(now), "rebuilt": True,
            "values": {assets[i]: max(1, round(ANCHOR_VALUE * math.exp(logs[i])))
                       for i in np.argsort(-logs) if counts[assets[i]] >= MIN_ASSET_TRADES}}


def rebuild_history(trades, players, now, pool=map):
    """Weekly lines before today, as far back as the saved trades fill a whole period."""
    if not trades:
        return []
    first, times, at = min(t["t"] for t in trades), [], now - 7 * DAY
    # The oldest trades start a little after the edge of the saved window.
    while at - HISTORY_PERIOD * DAY >= first - DAY:
        times.append(at)
        at -= 7 * DAY
    count = len(times)
    return sorted((day for day in pool(rebuild_day, [trades] * count, [players] * count, times) if day),
                  key=lambda day: day["date"])


def build(trades, players, now, leagues, pool=map):
    """The two files the app reads: (values, trades)."""
    trades, players = _usable(trades, players, now)
    count = len(PERIODS)
    periods = [p for p in pool(build_period, [trades] * count, [players] * count, [now] * count, PERIODS) if p]
    if not periods:
        raise ValueError("Too few usable trades")
    add_trends(periods, trades, players, now, pool)
    recent = [t for t in trades if now - t["t"] < periods[-1]["days"] * DAY]
    listed = {row["id"] for period in periods for row in period["rows"]}
    seen = trade_counts(recent)
    assets = []
    for x in sorted(listed):
        p = {} if is_pick(x) else players[x]
        assets.append({"id": x, "name": p.get("name") or pick_name(x), "position": p.get("position", "PICK"),
                       "team": p.get("team"), "age": p.get("age"), "rookie": p.get("years_exp") == 0})
    names = {x: pick_name(x) if is_pick(x) else players[x]["name"] for x in sorted(seen) if x not in listed}
    values = {"schemaVersion": 1, "generatedAt": int(now), "leagueCount": leagues,
              "trade": {"eliteRank": ELITE_RANK, "eliteBonus": ELITE_BONUS}, "assets": assets, "periods": periods}
    return values, {"schemaVersion": 1, "generatedAt": int(now), "names": names,
                    "trades": [[t["t"], t["a"], t["b"]] for t in recent]}


def dump_lines(data):
    """JSON with one asset, value or trade per line, so nightly diffs stay small."""
    compact = lambda value: json.dumps(value, separators=(",", ":"), ensure_ascii=False)

    def write(value, depth):
        if isinstance(value, dict) and depth < 3 and any(isinstance(x, list) for x in value.values()):
            return "{" + ",\n".join(f"{compact(k)}:{write(v, depth + 1)}" for k, v in value.items()) + "}"
        if isinstance(value, list) and value and isinstance(value[0], (dict, list)):
            return "[\n" + ",\n".join(write(x, depth + 1) for x in value) + "\n]"
        return compact(value)
    return write(data, 0) + "\n"
