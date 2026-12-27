"""Rookie draft history (PICK-HISTORY.1): run once a year, after mid-July.

Reads past rookie drafts of the account's leaguemates (12-team dynasty leagues
that qualify for Player Market Values) and the last two springs of trades, and
writes rookie_draft_history.json: how often each player was taken at each slot,
and how prices fall from 1.01 to 4.12. No league, draft or manager is kept.

About 15 minutes. Usage: python collect_rookie_drafts.py [--user nytman] [--dir .]
"""
import argparse
import pathlib
import time

import collect_market_trades as collect
import market_values as mv
import rookie_drafts as rd

HISTORY = "rookie_draft_history.json"
CURVE_SEASONS = 2
MAX_FAILED = .05


def read(api, paths, what):
    """Answers for all paths. Many failures stop the run instead of thinning the data."""
    failed = api.failed
    answers = api.many(paths)
    if not paths or api.failed - failed > len(paths) * MAX_FAILED:
        raise RuntimeError(f"{api.failed - failed} of {len(paths)} {what} requests failed")
    return answers


def find_drafts(api, managers, seasons):
    """({league id: league}, {draft id: rookie draft in the window of a qualifying league})."""
    asked = [(manager, season) for manager in sorted(managers) for season in seasons]
    leagues = {l["league_id"]: l for found in read(api, [f"/user/{m}/leagues/nfl/{s}" for m, s in asked], "league")
               for l in found or [] if collect.qualifies(l) and l.get("total_rosters") == rd.TEAMS}
    drafts = {d["draft_id"]: d for found in read(api, [f"/user/{m}/drafts/nfl/{s}" for m, s in asked], "draft list")
              for d in found or [] if d.get("league_id") in leagues and rd.rookie_draft(d) and rd.in_window(d)}
    return leagues, drafts


def spring_trades(api, leagues, season, position_of):
    """Offseason trades with this season's picks named by their real slot."""
    mine = [l for l in leagues.values() if int(l["season"]) == season and l.get("draft_id")]
    answers = read(api, [f"/league/{l['league_id']}/transactions/1" for l in mine], "trade")
    traded = [(l, [t for t in found or [] if t.get("type") == "trade"]) for l, found in zip(mine, answers)]
    traded = [(l, found) for l, found in traded if found]
    result = {}
    drafts = read(api, [f"/draft/{l['draft_id']}" for l, _ in traded], "draft")
    for (_, found), draft in zip(traded, drafts):
        # A startup draft has other slots, and picks worth far more.
        if not draft or not rd.rookie_draft(draft):
            continue
        slots = {roster: int(slot) for slot, roster in (draft.get("slot_to_roster_id") or {}).items() if slot.isdigit()}
        for raw in found:
            trade = rd.slot_trade(raw, season, slots, position_of)
            if trade:
                result[trade["id"]] = trade
    return list(result.values())


def build(api, user, now):
    state, raw = api.get("/state/nfl"), api.get("/players/nfl")
    if not state or not raw:
        raise RuntimeError("Sleeper state or player directory unavailable")
    season = int(state["season"])
    today = rd._day(now)
    last = today.year if (today.month, today.day) > rd.LAST_DAY else today.year - 1
    if last not in rd.NFL_DRAFT:
        raise RuntimeError(f"Add the {last} NFL draft date to rookie_drafts.py first")
    seasons = list(range(rd.FIRST_CLASS, last + 1))
    class_of = lambda i: rd.rookie_year(raw.get(i) or {}, season)
    managers = collect.find_managers(api, user, collect.seasons_to_read(state))
    leagues, drafts = find_drafts(api, managers, seasons)
    found = list(drafts.values())
    picks = read(api, [f"/draft/{d['draft_id']}/picks" for d in found], "pick")
    classes = [c for c in (rd.build_class(s, [p for d, p in zip(found, picks) if int(d["season"]) == s], class_of)
                           for s in seasons) if c]
    if len(classes) < len(seasons):
        raise RuntimeError(f"Too few drafts: only {[c['season'] for c in classes]} are usable")
    players = {i: p for i, p in collect.compact_players(raw).items()}
    position_of, springs, count = (lambda i: (players.get(i) or {}).get("position")), [], 0
    for s in seasons[-CURVE_SEASONS:]:
        trades = spring_trades(api, leagues, s, position_of)
        values = rd.slot_values(trades, players, s)
        if not values:
            raise RuntimeError(f"Too few {s} trades to price every slot")
        springs.append(values)
        count += len(trades)
    used = {i for c in classes for slot in c["slots"] for i in slot}
    name = lambda p: p.get("full_name") or " ".join(x for x in (p.get("first_name"), p.get("last_name")) if x)
    return {"schemaVersion": 1, "generatedAt": int(now), "teams": rd.TEAMS,
            "curve": {"seasons": seasons[-CURVE_SEASONS:], "trades": count, "values": rd.slot_curve(springs)},
            "classes": classes, "players": {i: [name(raw[i]), collect.list_position(raw[i]) or ""] for i in used}}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--user", default="nytman")
    parser.add_argument("--dir", default=".")
    options = parser.parse_args()
    api = collect.Sleeper()
    data = build(api, options.user, time.time())
    # Written only after everything above worked.
    (pathlib.Path(options.dir) / HISTORY).write_text(rd.dump(data), encoding="utf-8")
    print(f"{api.calls} requests, {data['curve']['trades']} spring trades, "
          f"drafts per class {({c['season']: c['drafts'] for c in data['classes']})}")


if __name__ == "__main__":
    main()
