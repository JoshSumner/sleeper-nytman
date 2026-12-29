"""Draft position history (YEAR.3): one line a day of Sleeper's average draft positions.

Sleeper shows today's positions only, so a day that is not saved is lost. They
come with its season projections, for the newest season leagues can be made for.
Nothing in the app shows them yet.

player_adp_history.jsonl: {"date", "season", "values": {format: {player id: position}}},
every day of the last months and one a week before that. A player without a
position is left out.

Usage: python collect_player_adp.py [--dir .]
"""
import argparse
import datetime
import json
import math
import pathlib
import time

import collect_market_trades as collect
import market_values as mv

HISTORY = "player_adp_history.jsonl"
FORMATS = ("adp_dynasty_2qb", "adp_2qb", "adp_ppr")   # dynasty superflex, redraft superflex, redraft PPR
NONE = 999                    # Sleeper's number for "no position"
LAST = 400                    # deeper than any draft goes
MIN_PLAYERS = 100             # fewer dynasty superflex positions means something is wrong


def season_of(state):
    """The newest season leagues are made for: its drafts are the ones being held."""
    return str(max(int(state[key]) for key in ("season", "league_season", "league_create_season") if state.get(key)))


def positions(projections, name):
    found = {}
    for player, stats in projections.items():
        value = (stats or {}).get(name)
        if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and 0 < value <= LAST and value != NONE:
            found[player] = round(value, 1)
    return dict(sorted(found.items(), key=lambda item: (item[1], item[0])))


def day_line(projections, season, now):
    if not isinstance(projections, dict):
        raise RuntimeError("Sleeper's projections are unavailable")
    values = {name: positions(projections, name) for name in FORMATS}
    if len(values[FORMATS[0]]) < MIN_PLAYERS:
        raise RuntimeError(f"Only {len(values[FORMATS[0]])} dynasty draft positions for {season}")
    return {"date": datetime.datetime.fromtimestamp(now, datetime.timezone.utc).date().isoformat(), "season": season,
            "values": {name: found for name, found in values.items() if found}}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dir", default=".")
    path, api = pathlib.Path(parser.parse_args().dir) / HISTORY, collect.Sleeper()
    history, state = collect.read_history(path) or [], api.get("/state/nfl")
    if not state:
        raise RuntimeError("Sleeper's season is unavailable")
    season = season_of(state)
    line = day_line(api.get(f"/projections/nfl/regular/{season}"), season, time.time())
    # Written only after everything above worked, so a bad night keeps the old file.
    collect.write_history(path, mv.thin(mv.add_day(history, line)))
    print(f"{season}: " + ", ".join(f"{len(found)} {name}" for name, found in line["values"].items()))


if __name__ == "__main__":
    main()
