"""Weekly player status (COMMISSIONER.3): who could not play, for every finished week.

Sleeper only knows a player's status of today. nflverse publishes the NFL's weekly
rosters and the final injury reports (CC BY 4.0); Sleeper says who played.

player_week_status.json: {"schemaVersion", "season", "through", "source", "squad", "players"}.
through  the last week of the regular season that is over and complete here
players  player id (or team, for a defense) -> one letter a week from Week 1:
         A could play          Q could play, but was listed as questionable or doubtful
         B bye                 O out on the final injury report
         I injured reserve     R other reserve list  P practice squad
         N no NFL team         L declared inactive before kickoff, not listed as out
         ? not known
squad    players on a practice squad today, while the season is on, without those who
         could play in their last game: some are called up every week
A player who is not in the file was on no roster all season.

Usage: python collect_week_status.py [--dir .]
"""
import argparse
import collections
import csv
import gzip
import io
import json
import pathlib
import time
import urllib.error
import urllib.request

FILE = "player_week_status.json"
SLEEPER = "https://api.sleeper.app/v1"
SCHEDULE = "https://api.sleeper.com/schedule/nfl/regular"
NFLVERSE = "https://github.com/nflverse/nflverse-data/releases/download"
WEEKS = 18
MIN_PLAYED = 200              # fewer players in a week without byes means its results are not all there
TEAMS = {"LA": "LAR"}         # nflverse's spelling -> Sleeper's
PLAYED = ("gp", "off_snp", "def_snp", "st_snp")
OVER = ("complete", "canceled", "cancelled")
RESERVE = ("R01", "R48")      # injured reserve, also with a return date
GONE = ("CUT", "RET")


def fetch(url):
    """The answer's bytes, or None when there is no such file."""
    for attempt in range(4):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "sleeper-command-center"})
            with urllib.request.urlopen(request, timeout=60) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return None
            problem = error
        except OSError as error:
            problem = error
        time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"{url} is unavailable: {problem}")


def get_json(url):
    data = fetch(url)
    return None if data is None else json.loads(data)


def get_rows(kind, name):
    data = fetch(f"{NFLVERSE}/{kind}/{name}.csv.gz")
    return None if data is None else list(csv.DictReader(io.StringIO(gzip.decompress(data).decode("utf-8"))))


def sleeper_ids(rows, directory):
    """nflverse player -> Sleeper id: its own, or by RotoWire id when only one player has it."""
    known, rotowire = {}, collections.defaultdict(set)
    for player, info in directory.items():
        if info.get("rotowire_id"):
            rotowire[str(info["rotowire_id"])].add(player)
    for row in rows:
        same = rotowire.get(row.get("rotowire_id") or "", ())
        found = row.get("sleeper_id") or (next(iter(same)) if len(same) == 1 else None)
        if found and row.get("gsis_id"):
            known[row["gsis_id"]] = found
    return known


def finished_weeks(schedule):
    """Week -> teams that play, up to the first week that is not over."""
    games = collections.defaultdict(list)
    for game in schedule:
        games[int(game["week"])].append(game)
    weeks = {}
    for week in range(1, WEEKS + 1):
        if not games[week] or any(game.get("status") not in OVER for game in games[week]):
            break
        weeks[week] = {game[side] for game in games[week] for side in ("home", "away")}
    return weeks


def is_ready(teams, rows, reports):
    """Every team of the week has its inactives, and the injury reports are there."""
    inactive = {TEAMS.get(row["team"], row["team"]) for row in rows if row["status"] == "INA"}
    return teams <= inactive and any(status == "Out" for status in reports)


def letter(week, teams, rows, played, report):
    """One player's week. rows: week -> his roster row."""
    row = rows.get(week)
    if played or (row and row["status"] == "ACT"):
        return "Q" if report in ("Questionable", "Doubtful") else "A"
    if row:
        status = row["status"]
        if status == "INA":
            return "O" if report == "Out" else "L"
        if status in ("RES", "EXE"):
            return "I" if row.get("status_description_abbr") in RESERVE else "R"
        # TRC and TRD: moves between practice squads.
        return "P" if status in ("DEV", "TRC", "TRD") else "N" if status in GONE else "?"
    # Teams on bye have no rows: his last one before it says where he was.
    before = [w for w in rows if w < week]
    last = rows[max(before)] if before else None
    if last and last["status"] not in GONE and TEAMS.get(last["team"], last["team"]) not in teams:
        return "B"
    return "N"


def build(season, schedule, rosters, injuries, stats, directory, live):
    """stats: week -> Sleeper's stats. live: the regular season is on."""
    ids = sleeper_ids(rosters, directory)
    rows, by_week = collections.defaultdict(dict), collections.defaultdict(list)
    for row in rosters:
        if row["game_type"] != "REG":
            continue
        week = int(row["week"])
        by_week[week].append(row)
        if row.get("gsis_id") in ids:
            rows[ids[row["gsis_id"]]][week] = row
    reports, by_report = {}, collections.defaultdict(list)
    for row in injuries:
        if row["game_type"] == "REG":
            by_report[int(row["week"])].append(row["report_status"])
            reports[ids.get(row["gsis_id"]), int(row["week"])] = row["report_status"]
    weeks, played = finished_weeks(schedule), {}
    for week, teams in list(weeks.items()):
        if len(played) != week - 1 or not is_ready(teams, by_week[week], by_report[week]):
            del weeks[week]
            continue
        played[week] = {player for player, line in (stats(week) or {}).items() if any((line or {}).get(key) for key in PLAYED)}
        if len(played[week]) < MIN_PLAYED:
            raise RuntimeError(f"Only {len(played[week])} players in Sleeper's Week {week}")
    if not weeks:
        return None
    teams = {game[side] for game in schedule for side in ("home", "away")}
    seen = set().union(*played.values())
    players = {}
    for player in sorted((set(rows) | seen) - teams):
        if player not in directory:
            continue
        # Without a roster row only the weeks he played are known.
        players[player] = "".join(
            letter(week, weeks[week], rows[player], player in played[week], reports.get((player, week)))
            if player in rows else "A" if player in played[week] else "?" for week in weeks)
    for team in sorted(teams):
        players[team] = "".join("A" if team in weeks[week] else "B" for week in weeks)
    latest = max(by_week)
    squad = sorted(player for player, mine in rows.items() if live and mine.get(latest, {}).get("status") == "DEV"
                   and not players.get(player, "").rstrip("B").endswith(("A", "Q")))
    return {"schemaVersion": 1, "season": int(season), "through": max(weeks),
            "source": "nflverse (CC BY 4.0), Sleeper", "squad": squad, "players": players}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dir", default=".")
    path = pathlib.Path(parser.parse_args().dir) / FILE
    state = get_json(f"{SLEEPER}/state/nfl")
    kind = state["season_type"]
    if kind not in ("regular", "post"):
        print(f"No regular season to read ({kind}); the file stays as it is.")
        return
    season = state["season"]
    rosters, injuries = get_rows("weekly_rosters", f"roster_weekly_{season}"), get_rows("injuries", f"injuries_{season}")
    result = None
    if rosters and injuries:
        result = build(season, get_json(f"{SCHEDULE}/{season}"), rosters, injuries,
                       lambda week: get_json(f"{SLEEPER}/stats/nfl/regular/{season}/{week}"),
                       get_json(f"{SLEEPER}/players/nfl"), kind == "regular")
    if not result:
        print(f"{season}: no finished week yet; the file stays as it is.")
        return
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    if old.get("season") == result["season"] and old["through"] > result["through"]:
        raise RuntimeError(f"Week {old['through']} was here before, now only Week {result['through']}")
    path.write_text(json.dumps(result, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{season}: {len(result['players'])} players through Week {result['through']}, " +
          ", ".join(f"{count} {key}" for key, count in sorted(collections.Counter("".join(result["players"].values())).items())))


if __name__ == "__main__":
    main()
