"use strict";

/*
 * Lineup checks (COMMISSIONER.3): starters who could not play. Pure.
 *
 * Finished weeks come from player_week_status.json (collect_week_status.py), one
 * letter a week for each player. This week comes from Sleeper's status of today.
 * Regular season only (owner). Every case has a level:
 * Red and orange were avoidable; yellow was not.
 *   red     he could not play, and a healthy bench player fitted the spot
 *   orange    he could play, but a bench player who fitted the spot was projected for at
 *           least GAP points more in the league's scoring
 *   yellow  he could not play, and nobody on the bench fitted; or a late scratch, which a
 *           manager could not know before the inactives came out
 * A player whose status is not known is never counted; he is reported apart.
 */
(function (root) {
  const REASONS = { E: "empty slot", B: "bye", O: "out", I: "injured reserve", R: "reserve list", P: "practice squad", N: "no NFL team", L: "late scratch" };
  const LATE = "L", EMPTY = "0", LAST_WEEK = 18, GAP = 8, LEVELS = ["red", "orange", "yellow"];

  // What could have been avoided first.
  const bySeverity = (a, b) => (b.red + b.orange) - (a.red + a.orange) || b.red - a.red || b.yellow - a.yellow || (a.key || a.league).localeCompare(b.key || b.league);

  // The file of this season, or null.
  function read(file, season) {
    if (file?.schemaVersion !== 1 || String(file.season) !== String(season)) return null;
    if (!Number.isInteger(file.through) || file.through < 1 || !file.players || typeof file.players !== "object") return null;
    return { through: file.through, squad: new Set(file.squad || []), players: file.players };
  }

  // The weeks before the playoffs; all of them in a league without playoffs.
  function regularWeeks(league) {
    const start = Number(league?.settings?.playoff_week_start);
    return start > 1 ? Math.min(LAST_WEEK, start - 1) : LAST_WEEK;
  }

  // What was wrong with a starter in a finished week: a letter of REASONS, "" or "?".
  function reasonAt(status, id, week, teamless) {
    if (String(id) === EMPTY) return "E";
    const weeks = status.players[id];
    // Not in the file: on no roster all season, if Sleeper has no team for him either.
    if (weeks === undefined) return teamless(id) ? "N" : "?";
    // PUP and NFI have a letter of their own for Trade Record; here they are a reserve list like before.
    const letter = weeks[week - 1] === "U" ? "R" : weeks[week - 1];
    return letter === "A" || letter === "Q" ? "" : REASONS[letter] ? letter : "?";
  }

  // Which of the open spots the bench could have filled: Set of indexes. One player fills one spot.
  function fillable(open, bench, canFill) {
    const taken = new Map();
    const place = (index, seen) => bench.some(id => {
      if (seen.has(id) || !canFill(id, index)) return false;
      seen.add(id);
      if (taken.has(id) && !place(taken.get(id), seen)) return false;
      taken.set(id, index);
      return true;
    });
    for (const index of open) place(index, new Set());
    return new Set(taken.values());
  }

  /*
   * Starters who could play while a much better bench player who fitted the spot stayed
   * there: [[starter, his points, bench player, his points]], biggest gap first.
   * points(id): the league's projection, 0 without any, null when it can't be worked out.
   * A bench player listed as questionable is a fair reason to look elsewhere. A starter
   * without a projection is a backup, unless the injury report explains it. A bench
   * player counts once, and not here when a spot of a player who could not play needs him.
   */
  function choices(starters, bench, { status, week, teamless, canFill, points }) {
    const reason = id => reasonAt(status, id, week, teamless), sure = id => status.players[id]?.[week - 1] === "A";
    const open = starters.flatMap((id, index) => reason(id) && reason(id) !== "?" && reason(id) !== LATE ? [index] : []);
    const healthy = bench.filter(id => reason(id) === ""), needed = fillable(open, healthy, canFill).size;
    const better = healthy.filter(sure).map(id => [id, points(id)]).filter(([, value]) => value >= GAP), pairs = [];
    starters.forEach((id, index) => {
      const own = reason(id) === "" ? points(id) : null;
      if (own === null || (own === 0 && !sure(id))) return;
      for (const [other, value] of better) if (value - own >= GAP && canFill(other, index)) pairs.push([index, own, other, value]);
    });
    const used = new Set(), spots = new Set(), found = [];
    for (const [index, own, other, value] of pairs.sort((a, b) => (b[3] - b[1]) - (a[3] - a[1]))) {
      if (used.has(other) || spots.has(index)) continue;
      if (fillable(open, healthy.filter(id => id !== other && !used.has(id)), canFill).size < needed) continue;
      used.add(other);
      spots.add(index);
      found.push([starters[index], own, other, value]);
    }
    return found;
  }

  /*
   * Sleeper's rows of one week, as [roster id, starters, bench, choices]; null when they
   * can't be read. The bench is kept only for a lineup with a player who could not play,
   * to save room. week: what choices() needs.
   */
  function compact(rows, week) {
    if (!Array.isArray(rows) || !rows.length || rows.some(row => !row?.roster_id || !Array.isArray(row.starters))) return null;
    return rows.map(row => {
      const starters = row.starters.map(id => String(id ?? EMPTY)), players = Array.isArray(row.players) ? row.players.map(String) : null;
      const bench = players?.filter(id => !starters.includes(id));
      const problem = starters.some(id => reasonAt(week.status, id, week.week, week.teamless) !== "");
      return [row.roster_id, starters, bench && problem ? bench : null, bench ? choices(starters, bench, week) : []];
    });
  }

  const none = () => ({ red: 0, orange: 0, yellow: 0 });
  const avoidable = levels => levels.red + levels.orange;

  // What a report card needs beyond the numbers: per league, per reason, worst lineup, repeats.
  function card(manager) {
    const reasons = new Map(), players = new Map(), benched = new Map(), leagues = new Map(), add = (map, key) => map.set(key, (map.get(key) || 0) + 1);
    let worst = null;
    for (const { week, league, leagueId, players: found } of manager.entries) {
      const own = leagues.get(leagueId) || leagues.set(leagueId, { league, ...none(), weeks: new Map() }).get(leagueId), now = none();
      for (const player of found) {
        now[player.level]++;
        own[player.level]++;
        if (player.reason) add(reasons, player.reason);
        if (player.id !== EMPTY) add(players, player.id);
        if (player.over) add(benched, player.over);
      }
      own.weeks.set(week, now);
      if (!worst || avoidable(now) > avoidable(worst) || (avoidable(now) === avoidable(worst) && now.yellow > worst.yellow)) worst = { week, league, ...now };
    }
    const most = map => [...map].sort((x, y) => y[1] - x[1]), often = map => most(map).filter(([, count]) => count > 1);
    return { worst, reasons: most(reasons), repeats: often(players), benched: often(benched), leagues: [...leagues.values()].sort(bySeverity) };
  }

  /*
   * leagues: [{id, name, owners: Map roster id -> owner id, weeks: [[week, compact rows]], canFill(player id, starter index)}]
   * {managers, red, orange, yellow, unknown}. managers: {key, ownerId, rosterId, league, red, orange, yellow, lineups, leagues,
   * with: {red, orange, yellow}, entries: [{week, league, leagueId, players}]}; entries newest first. lineups: all of the
   * manager's; with: those with at least one of a level.
   * players: {id, level, reason, bench} who could not play (bench false: not known, so yellow), and
   * {id, level: "orange", points, over, overPoints}.
   */
  function history(leagues, status, teamless) {
    const managers = new Map(), sum = { ...none(), unknown: 0 };
    for (const league of leagues) {
      const seen = new Set();
      for (const [week, rows] of league.weeks) {
        for (const [rosterId, starters, bench, better = []] of rows) {
          const ownerId = String(league.owners.get(rosterId) || ""), key = ownerId || `${league.id}:${rosterId}`;
          const manager = managers.get(key) || managers.set(key, { key, ownerId, rosterId, league: league.name, ...none(), with: none(), lineups: 0, leagues: 0, entries: [] }).get(key);
          manager.lineups++;
          if (!seen.has(key)) manager.leagues++;
          seen.add(key);
          const checked = starters.map((id, index) => ({ id, index, reason: reasonAt(status, id, week, teamless) }));
          sum.unknown += checked.filter(player => player.reason === "?").length;
          const found = checked.filter(player => REASONS[player.reason]);
          if (!found.length && !better.length) continue;
          const open = found.filter(player => player.reason !== LATE).map(player => player.index);
          const filled = fillable(open, (bench || []).filter(id => reasonAt(status, id, week, teamless) === ""), league.canFill);
          const players = [
            ...found.map(({ id, index, reason }) => ({ id, reason, level: filled.has(index) ? "red" : "yellow", bench: Boolean(bench) })),
            ...better.map(([id, points, over, overPoints]) => ({ id, level: "orange", points, over, overPoints }))
          ];
          for (const level of LEVELS) {
            const count = players.filter(player => player.level === level).length;
            manager[level] += count;
            manager.with[level] += count ? 1 : 0;
            sum[level] += count;
          }
          const rank = player => player.reason === LATE ? LEVELS.length : LEVELS.indexOf(player.level);
          manager.entries.push({ week, league: league.name, leagueId: league.id, players: players.sort((a, b) => rank(a) - rank(b)) });
        }
      }
    }
    const list = [...managers.values()].filter(manager => manager.entries.length).sort(bySeverity);
    for (const manager of list) manager.entries.sort((a, b) => b.week - a.week || a.league.localeCompare(b.league));
    return { managers: list, ...sum };
  }

  // The same cases by week, newest first and every week up to last:
  // [{week, red, orange, yellow, leagues: [{league, managers: [{manager, players}]}]}].
  function byWeek(result, last) {
    return Array.from({ length: last }, (_, i) => {
      const week = last - i, sum = none(), leagues = new Map();
      for (const manager of result.managers) for (const entry of manager.entries) {
        if (entry.week !== week) continue;
        for (const player of entry.players) sum[player.level]++;
        const own = leagues.get(entry.leagueId) || leagues.set(entry.leagueId, { league: entry.league, managers: [] }).get(entry.leagueId);
        own.managers.push({ manager, players: entry.players });
      }
      return { week, ...sum, leagues: [...leagues.values()].sort((a, b) => a.league.localeCompare(b.league)) };
    });
  }

  /*
   * One starter now. player: {teamless, bye, injury, squad, timing, played}
   * timing "upcoming", "live", "final" or anything else for no known game; played: true, false or null for unknown.
   * {reason, started} or null. Once his game started only a player who did not
   * play counts: he may have been hurt in it.
   */
  function now(id, player) {
    if (String(id) === EMPTY) return { reason: "E", started: false };
    const injury = String(player.injury || "").trim().toUpperCase();
    const reason = player.teamless ? "N" : player.bye ? "B" : injury === "OUT" ? "O" : injury === "IR" ? "I"
      : ["PUP", "SUS", "NA", "NFI", "COV", "DNR"].includes(injury) ? "R" : player.squad ? "P" : "";
    if (!reason) return null;
    const started = ["live", "final"].includes(player.timing);
    if (!started) return { reason, started };
    return player.played === true ? null : { reason: player.played === false ? reason : "?", started };
  }

  const api = { REASONS, LATE, GAP, LEVELS, read, regularWeeks, reasonAt, compact, avoidable, fillable, choices, history, card, byWeek, now };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCLineupChecks = api;
})(globalThis);
