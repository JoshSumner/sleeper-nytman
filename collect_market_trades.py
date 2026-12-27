"""Player Market Values (MARKET.1): nightly download and refresh.

Sleeper has no feed of all trades. This starts from one account's dynasty
leagues, takes every manager in them, and reads completed trades from all of
those managers' dynasty leagues that are superflex (or start two quarterbacks)
and give tight ends more than 1 point per catch, with 10, 12 or 14 teams.

Trades of the last 16 weeks are kept in market_trades_state.jsonl, without league or
manager, so a normal night only reads the current and previous week.

player_value_history.jsonl gains one line a day with every 4-week value. When
the file is missing it starts with weekly values rebuilt from the saved trades.

Usage: python collect_market_trades.py [--user nytman] [--dir .]
"""
import argparse
import json
import pathlib
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

import market_values as mv

API = "https://api.sleeper.app/v1"
CALLS_PER_SECOND = 13          # Sleeper asks for fewer than 1,000 a minute
KEEP_DAYS = 2 * mv.PERIODS[-1] + 1
BACKFILL_WEEKS = 16
STATE = "market_trades_state.jsonl"
VALUES = "player_market_values.json"
TRADES = "player_market_trades.json"
HISTORY = "player_value_history.jsonl"


class Sleeper:
    def __init__(self, rate=CALLS_PER_SECOND):
        self.lock, self.next, self.gap = threading.Lock(), 0.0, 1 / rate
        self.calls = self.failed = 0

    def get(self, path):
        """Parsed JSON, or None after repeated failures (counted)."""
        for attempt in range(4):
            with self.lock:
                at = max(time.monotonic(), self.next)
                self.next = at + self.gap
                self.calls += 1
            time.sleep(max(0, at - time.monotonic()))
            try:
                request = urllib.request.Request(API + path, headers={"User-Agent": "sleeper-command-center"})
                with urllib.request.urlopen(request, timeout=30) as response:
                    return json.load(response)
            except urllib.error.HTTPError as error:
                if error.code == 404:
                    return None
                time.sleep((10 if error.code in (403, 429) else 1) * (attempt + 1))
            except (OSError, ValueError):
                time.sleep(attempt + 1)
        with self.lock:
            self.failed += 1
        return None

    def many(self, paths):
        with ThreadPoolExecutor(24) as pool:
            return list(pool.map(self.get, paths))


def qualifies(league):
    settings, scoring = league.get("settings") or {}, league.get("scoring_settings") or {}
    slots = league.get("roster_positions") or []
    return (settings.get("type") == 2
            and ("SUPER_FLEX" in slots or slots.count("QB") >= 2)
            and (scoring.get("rec") or 0) + (scoring.get("bonus_rec_te") or 0) > 1
            and league.get("total_rosters") in (10, 12, 14))


def current_leg(state):
    """The week trades are filed under now: 1 outside the season."""
    kind = state.get("season_type")
    if kind == "regular":
        return min(18, max(1, int(state.get("leg") or state.get("week") or 1)))
    return 18 if kind == "post" else 1


def seasons_to_read(state):
    season = int(state["season"])
    seasons = {season, int(state.get("league_season") or season), int(state.get("league_create_season") or season)}
    if current_leg(state) == 1:
        seasons.add(season - 1)
    return sorted(seasons)


def legs_to_read(league, state, back):
    """Weeks that can hold new trades in this league."""
    season, now, leg = int(league["season"]), int(state["season"]), current_leg(state)
    if season > now:
        return [1]
    if season < now:
        return [17, 18]
    legs = range(max(1, leg - back), leg + 1)
    deadline = (league.get("settings") or {}).get("trade_deadline")
    # The deadline week is inclusive; one more week covers late approvals.
    last = deadline + 1 if isinstance(deadline, int) and 1 <= deadline < 99 else 18
    return [week for week in legs if week <= last]


def find_managers(api, user, seasons):
    """The account and every manager in its dynasty leagues."""
    account = api.get(f"/user/{user}")
    if not account:
        raise RuntimeError("Sleeper account not found")
    managers = {account["user_id"]}
    mine = {l["league_id"]: l for found in api.many(
        [f"/user/{account['user_id']}/leagues/nfl/{season}" for season in seasons]) for l in found or []}
    dynasty = [i for i, l in mine.items() if (l.get("settings") or {}).get("type") == 2]
    for rosters in api.many([f"/league/{i}/rosters" for i in dynasty]):
        for roster in rosters or []:
            managers.update(x for x in [roster.get("owner_id"), *(roster.get("co_owners") or [])] if x)
    return managers


def find_leagues(api, user, state):
    seasons, leagues = seasons_to_read(state), {}
    managers = find_managers(api, user, seasons)
    for found in api.many([f"/user/{m}/leagues/nfl/{season}" for m in sorted(managers) for season in seasons]):
        leagues.update({l["league_id"]: l for l in found or [] if qualifies(l)})
    return leagues


def make_tier_of(api, league, cache):
    """Early / mid / late for next year's picks, by the original team's max points."""
    def lookup(season, roster_id):
        gap = int(season) - int(league["season"])
        source = league["league_id"] if gap == 1 else league.get("previous_league_id") if gap == 0 else None
        if not source or source == "0":
            return None
        if source not in cache:
            cache[source] = mv.pick_tiers(api.get(f"/league/{source}/rosters"))
        return cache[source].get(roster_id)
    return lookup


def collect(api, user, state, players, known, back):
    leagues = find_leagues(api, user, state)
    jobs = [(league, leg) for league in leagues.values() for leg in legs_to_read(league, state, back)]
    failed = api.failed
    answers = api.many([f"/league/{league['league_id']}/transactions/{leg}" for league, leg in jobs])
    if not jobs or api.failed - failed > len(jobs) * .05:
        raise RuntimeError(f"{api.failed - failed} of {len(jobs)} trade requests failed")
    trades, cache = {t["id"]: t for t in known}, {}
    position_of = lambda i: (players.get(i) or {}).get("position")
    for (league, _), answer in zip(jobs, answers):
        for raw in answer or []:
            if raw.get("type") != "trade" or str(raw.get("transaction_id")) in trades:
                continue
            trade = mv.parse_transaction(raw, position_of, make_tier_of(api, league, cache))
            if trade:
                trades[trade["id"]] = trade
    return list(trades.values()), len(leagues)


def read_state(path):
    if not path.exists():
        return []
    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    return [{"id": i, "t": t, "a": a, "b": b} for i, t, a, b in rows]


def write_state(path, trades, now):
    kept = sorted((t for t in trades if now - t["t"] < KEEP_DAYS * mv.DAY), key=lambda t: (t["t"], t["id"]))
    path.write_text("".join(json.dumps([t["id"], t["t"], t["a"], t["b"]], separators=(",", ":")) + "\n"
                            for t in kept), encoding="utf-8")


def read_history(path):
    """Saved days, oldest first, or None without a file. A damaged file stops the run."""
    if not path.exists():
        return None
    days = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    dates = [day["date"] for day in days]
    if not days or dates != sorted(set(dates)) or not all(day["values"] for day in days):
        raise RuntimeError("The value history file is damaged")
    return days


def write_history(path, days):
    path.write_text("".join(json.dumps(day, separators=(",", ":")) + "\n" for day in days), encoding="utf-8")


def compact_players(raw):
    result = {}
    for i, p in raw.items():
        if p.get("position") in mv.POSITIONS:
            name = p.get("full_name") or " ".join(x for x in (p.get("first_name"), p.get("last_name")) if x)
            result[i] = {"name": name, **{k: p.get(k) for k in ("position", "age", "team", "years_exp", "search_rank")}}
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--user", default="nytman")
    parser.add_argument("--dir", default=".")
    options = parser.parse_args()
    folder, now, api = pathlib.Path(options.dir), int(time.time()), Sleeper()
    state, raw = api.get("/state/nfl"), api.get("/players/nfl")
    if not state or not raw:
        raise RuntimeError("Sleeper state or player directory unavailable")
    players, known = compact_players(raw), read_state(folder / STATE)
    history = read_history(folder / HISTORY)
    # Last night's file: two weeks are enough. An old or missing one: read 16 weeks back.
    fresh = known and now - max(t["t"] for t in known) < 5 * mv.DAY
    trades, leagues = collect(api, options.user, state, players, known, 1 if fresh else BACKFILL_WEEKS)
    with ProcessPoolExecutor(len(mv.PERIODS)) as pool:
        values, recent = mv.build(trades, players, now, leagues, pool.map)
        if history is None:
            history = mv.rebuild_history(trades, players, now, pool.map)
    history = mv.add_day(history, mv.history_day(values))
    # Written only after everything above worked, so a bad night keeps the old files.
    write_state(folder / STATE, trades, now)
    (folder / VALUES).write_text(mv.dump_lines(values), encoding="utf-8")
    (folder / TRADES).write_text(mv.dump_lines(recent), encoding="utf-8")
    write_history(folder / HISTORY, history)
    print(f"{api.calls} requests, {leagues} leagues, {len(trades) - len(known)} new trades")
    for period in values["periods"]:
        rows = period["rows"]
        print(f"{period['days']} days: {period['tradeCount']} trades, {len(rows)} values, "
              f"{sum(row.get('clear', False) for row in rows)} clear trends, {sum(row['busy'] for row in rows)} picking up")


if __name__ == "__main__":
    main()
