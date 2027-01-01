/*
 * Season forecast (SEASON-FORECAST.1)
 * Pure helpers: projected record, place, playoff chance and draft slot for
 * every team in a dynasty league, before the season and after each week.
 *
 * Read-only. No Sleeper changes.
 *
 * How it works: each team's strength is a mix of its best lineup by season
 * projections, its best lineup by points per game and its own scoring so far.
 * The rest of the regular season is then played RUNS times from the real
 * record. The mix and the spreads were fitted on 64 finished leagues (2024 to
 * 2026); DEVELOPMENT_LOG.md has the test.
 *
 * Every strength and score is a share of the league's average weekly score.
 */
(function (root) {
  "use strict";

  const node = typeof module === "object" && module.exports;
  const lineups = () => node ? require("./best_ball.js") : root.SCCBestBall;
  const outlooks = () => node ? require("./team_outlook.js") : root.SCCTeamOutlook;
  const playoffs = () => node ? require("./playoff_status.js") : root.SCCPlayoffStatus;

  const RUNS = 2000;
  // After `week` weeks: how much each input says about the weeks still to come.
  // score and max: scoring and Max PF. Each has its own mix. Weeks between two
  // rows are in between.
  // Order: scoring (or Max PF) so far, lineup by points per game, projections.
  const WEIGHTS = [
    { week: 0, score: [0, 0, 1.17], max: [0, 0, 1.08] },
    { week: 3, score: [.16, .19, .79], max: [.24, .13, .66] },
    { week: 5, score: [.30, .17, .71], max: [.40, .10, .55] },
    { week: 8, score: [.46, .21, .52], max: [.48, .19, .42] },
    { week: 11, score: [.50, .39, .24], max: [.62, .22, .20] }
  ];
  const WEEKLY = .18;       // how much one team's score moves from week to week
  const MAX_WEEKLY = .16;   // the same for its best possible lineup
  const UNSURE = .075;      // how far off a team's strength usually is
  // A season before there are projections for it (TRADE-SEASON.1): best lineups by last
  // season's points per game, lowered by age. Fitted on 2,618 league seasons (2023 to 2026)
  // from the rosters in January: r .58 with points, .52 with the spot of the 1st, which was
  // 2.4 spots off on average, against 3.0 for always guessing the middle.
  const EARLY = { weights: [{ week: 0, score: [0, 0, .8], max: [0, 0, .7] }], unsure: .11 };
  const MIN_PROJECTED = 100;   // players with a projection, before a file counts

  const sum = list => list.reduce((total, n) => total + n, 0);
  const mean = list => list.length ? sum(list) / list.length : 0;
  const share = list => { const average = mean(list); return list.map(n => average ? (n - average) / average : 0); };

  // Same numbers every time for the same seed (mulberry32), as a bell curve.
  function bell(seed) {
    let state = seed >>> 0, spare = null;
    const next = () => {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const draw = () => {
      if (spare !== null) { const kept = spare; spare = null; return kept; }
      const size = Math.sqrt(-2 * Math.log(1 - next())), turn = 2 * Math.PI * next();
      spare = size * Math.sin(turn);
      return size * Math.cos(turn);
    };
    return { next, draw };
  }

  function weightsAt(week, table = WEIGHTS) {
    const after = table.find(row => row.week >= week), before = [...table].reverse().find(row => row.week <= week);
    if (!after || !before || after === before) return after || before;
    const t = (week - before.week) / (after.week - before.week), mixed = { week };
    for (const key of ["score", "max"]) mixed[key] = before[key].map((n, i) => n + (after[key][i] - n) * t);
    return mixed;
  }

  // Wins in one week, ties as half. Beating the league median is a second win
  // in leagues that use it.
  function weekWins(scores, opponents, median) {
    let middle = null;
    if (median) {
      const sorted = [...scores].sort((a, b) => a - b), n = sorted.length;
      middle = (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2;
    }
    return scores.map((score, i) => {
      const other = opponents[i];
      return (other < 0 ? 0 : score > scores[other] ? 1 : score === scores[other] ? .5 : 0) + (median && score > middle ? 1 : 0);
    });
  }

  function opponentsOf(rows, ids) {
    const row = id => rows.find(item => Number(item.roster_id) === id);
    return ids.map(id => {
      const mine = row(id);
      if (mine?.matchup_id == null) return -1;
      const other = rows.find(item => item !== mine && item.matchup_id === mine.matchup_id);
      return other ? ids.indexOf(Number(other.roster_id)) : -1;
    });
  }

  // Why a league can't have a forecast, or "".
  function unsupported(league) {
    const settings = league?.settings || {}, start = Number(settings.playoff_week_start);
    if (!(Number(settings.playoff_teams) >= 2) || !(start >= 2)) return "playoffs";
    return Number(settings.start_week) > 1 ? "start" : "";
  }

  const regularWeeks = league => Number(league.settings.playoff_week_start) - 1;

  // Season projections: {player id: stats}. Before Sleeper posts them the file
  // is empty or has no points.
  function validProjections(file) {
    return !!file && typeof file === "object" &&
      Object.values(file).filter(stats => Number(stats?.pts_ppr) > 0).length >= MIN_PROJECTED;
  }

  /*
   * Everything one season's forecasts share.
   * weeks: Sleeper's matchup rows for each regular-season week, [] when not
   * posted. completed: weeks that are over. player(id) -> eligible positions.
   * rule: who gets the last playoff spot, see lastSpot().
   * {error} instead when the league can't be forecast.
   */
  function read({ league, rosters, weeks, completed, projections, player, rule }) {
    const error = unsupported(league);
    if (error) return { error };
    const { lineupSlots, bestLineup } = lineups(), { pointsPerGame } = outlooks();
    const games = regularWeeks(league), slots = lineupSlots(league), scoring = league.scoring_settings;
    const ids = rosters.map(roster => Number(roster.roster_id));
    const rowOf = (week, id) => weeks[week]?.find(row => Number(row.roster_id) === id);

    // A week counts once it is over and somebody scored.
    let played = 0;
    while (played < Math.min(games, completed) && weeks[played]?.some(row => Number(row.points) > 0)) played++;
    if (played < Math.min(games, completed) && played > 0) return { error: "weeks" };

    const best = (list, points) => bestLineup(slots, [...new Set(list.map(String))].filter(id => id !== "0")
      .map(id => ({ id, eligible: player(id), points: points(id) }))).total;
    const range = Array.from({ length: played }, (_, week) => week);
    const scores = range.map(week => ids.map(id => Number(rowOf(week, id)?.points) || 0));
    const most = range.map(week => ids.map(id => {
      const row = rowOf(week, id);
      return best(row?.players || [], player => row.players_points?.[player] ?? null);
    }));
    // The players each team had when a week began; today's for the week to come.
    const rosterAt = week => week < played ? ids.map(id => rowOf(week, id)?.players || [])
      : rosters.map(roster => roster.players || []);
    if (!played && rosterAt(0).some(list => list.length < slots.length)) return { error: "rosters" };

    const projected = new Map();
    const projection = id => {
      if (!projected.has(id)) projected.set(id, pointsPerGame(projections[id], scoring));
      return projected.get(id);
    };
    return {
      ids, slots, games, played, pointsSpot: rule === "points", scores, most, rosterAt, best, projection,
      spots: Number(league.settings.playoff_teams),
      median: Number(league.settings.league_average_match) === 1,
      // Points and games so far, by player, after `week` weeks.
      averages: week => {
        const total = new Map();
        for (const rows of weeks.slice(0, week)) for (const row of rows) {
          for (const [id, points] of Object.entries(row.players_points || {})) {
            // A zero is nearly always a week he did not play.
            if (!points) continue;
            const saved = total.get(id) || [0, 0];
            total.set(id, [saved[0] + points, saved[1] + 1]);
          }
        }
        return id => total.has(id) ? total.get(id)[0] / total.get(id)[1] : null;
      },
      // Null while Sleeper has no opponents for that week.
      opponents: Array.from({ length: games }, (_, week) =>
        weeks[week]?.some(row => row.matchup_id != null) ? opponentsOf(weeks[week], ids) : null)
    };
  }

  // Such a season. points(id): points per game expected in it, null when unknown. Opponents
  // are drawn at random. {error} as in read().
  function early({ league, rosters, points, player, rule }) {
    const season = read({ league, rosters, weeks: [], completed: 0, projections: {}, player, rule });
    return season.error ? season : { ...season, ...EARLY, projection: points };
  }

  // What the mix works with, one number per team for each input.
  function inputs(season, week, players = season.rosterAt(week)) {
    const { ids, scores, most, best } = season, soFar = season.averages(week);
    const average = rows => ids.map((_, i) => mean(rows.slice(0, week).map(row => row[i])));
    const lineup = week ? share(players.map(list => best(list, soFar))) : ids.map(() => 0);
    const projection = share(players.map(list => best(list, season.projection)));
    return {
      score: [share(average(scores)), lineup, projection],
      max: [share(average(most)), lineup, projection]
    };
  }

  // Who got the last playoff spot in a finished season: "standings" (next best
  // record), "points" (a house rule: the highest-scoring team not in yet, which
  // Sleeper's settings don't list) or null when both or neither fit the bracket.
  function lastSpot({ league, rosters, winners }) {
    const spots = Number(league?.settings?.playoff_teams);
    if (!Array.isArray(winners) || !Array.isArray(rosters) || !(spots >= 2)) return null;
    const { bracketEntrants, winValue, scoreValue } = playoffs();
    const entrants = new Set([...bracketEntrants(winners).all].map(Number));
    if (entrants.size !== spots) return null;
    const teams = rosters.map(roster => ({ id: Number(roster.roster_id), wins: winValue(roster.settings), points: scoreValue(roster.settings, "fpts") }));
    if (teams.some(team => team.wins === null || team.points === null)) return null;
    teams.sort((a, b) => b.wins - a.wins || b.points - a.points);
    if (!teams.slice(0, spots - 1).every(team => entrants.has(team.id))) return null;
    const next = teams[spots - 1], best = teams.slice(spots - 1).reduce((a, b) => b.points > a.points ? b : a);
    if (next === best) return null;
    return entrants.has(next.id) ? "standings" : entrants.has(best.id) ? "points" : null;
  }

  // The week that moved a team's chance most, or null under 10 points.
  // chances: 0 to 1 before Week 1 and after each week.
  function swing(chances) {
    let most = null;
    chances.forEach((to, week) => {
      const from = chances[week - 1];
      if (week && (!most || Math.abs(to - from) > Math.abs(most.to - most.from))) most = { week, from, to };
    });
    return most && Math.abs(most.to - most.from) >= .1 ? most : null;
  }

  // Never certain while games remain. short: for a narrow column.
  function percent(chance, short = false) {
    return chance < .01 ? short ? "<1%" : "under 1%" : chance > .99 ? short ? ">99%" : "over 99%" : `${Math.round(chance * 100)}%`;
  }

  const placeOrder = (wins, points) => wins.map((_, i) => i).sort((a, b) => wins[b] - wins[a] || points[b] - points[a]);

  /*
   * The forecast after `week` weeks, best projected place first.
   * chance: making the playoffs, 0 to 1. low and high: the middle 80% of runs.
   * slot: average first-round slot; top3: chance of a top-3 pick. Teams that
   * miss pick by Max PF, lowest first, and playoff teams pick after them.
   * players: other rosters than the real ones, to try a trade.
   */
  function forecast(season, week, { runs = RUNS, weights = season.weights || WEIGHTS, players } = {}) {
    const unsure = season.unsure ?? UNSURE;
    const { ids, games, spots, median, opponents, pointsSpot } = season, teams = ids.length, left = games - week;
    const given = inputs(season, week, players), mix = weightsAt(week, weights);
    const strength = key => ids.map((_, i) => sum(mix[key].map((weight, j) => weight * given[key][j][i])));
    const scoring = strength("score"), ceiling = strength("max");

    const wins = ids.map(() => 0), points = ids.map(() => 0), maxPoints = ids.map(() => 0);
    const level = mean(season.scores.slice(0, week).flat()) || 1, topLevel = mean(season.most.slice(0, week).flat()) || 1;
    for (let w = 0; w < week; w++) {
      weekWins(season.scores[w], opponents[w] || ids.map(() => -1), median).forEach((n, i) => { wins[i] += n; });
      ids.forEach((_, i) => { points[i] += season.scores[w][i] / level; maxPoints[i] += season.most[w][i] / topLevel; });
    }

    const { next, draw } = bell(1000 + week);
    const tally = ids.map(() => ({ wins: [], place: 0, made: 0, slot: 0, top3: 0 }));
    const pairsOf = opponents.slice(week), random = pairsOf.some(pairs => !pairs);
    // This part runs about 300,000 times per forecast, so it reuses its lists.
    const [luck, won, scored, scores, most, sorted] = Array.from({ length: 6 }, () => new Float64Array(teams));
    const drawn = ids.map((_, i) => i), order = [...drawn], unknown = ids.map(() => -1);
    const middle = teams >> 1, odd = teams % 2;
    const ahead = (a, b) => won[b] - won[a] || scored[b] - scored[a], lower = (a, b) => most[a] - most[b];
    const sortBy = (list, before, from = 0) => {
      for (let i = from + 1; i < teams; i++) {
        const item = list[i];
        let j = i - 1;
        while (j >= from && before(item, list[j]) < 0) { list[j + 1] = list[j]; j--; }
        list[j + 1] = item;
      }
    };
    const drawPairs = () => {
      for (let i = teams - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)), kept = drawn[i]; drawn[i] = drawn[j]; drawn[j] = kept; }
      for (let i = 0; i + 1 < teams; i += 2) { unknown[drawn[i]] = drawn[i + 1]; unknown[drawn[i + 1]] = drawn[i]; }
      if (odd) unknown[drawn[teams - 1]] = -1;
      return unknown;
    };
    const rising = (a, b) => a - b;
    for (let run = 0; run < runs; run++) {
      for (let i = 0; i < teams; i++) { luck[i] = unsure * draw(); won[i] = wins[i]; scored[i] = points[i]; }
      for (const posted of pairsOf) {
        const pairs = posted || drawPairs();
        for (let i = 0; i < teams; i++) scored[i] += sorted[i] = scores[i] = 1 + scoring[i] + luck[i] + WEEKLY * draw();
        let level = Infinity;
        if (median) { sortBy(sorted, rising); level = odd ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2; }
        for (let i = 0; i < teams; i++) {
          if (pairs[i] >= 0 && scores[i] > scores[pairs[i]]) won[i]++;
          if (scores[i] > level) won[i]++;
        }
      }
      sortBy(order, ahead);
      for (let place = 0; place < teams; place++) {
        const team = tally[order[place]];
        team.wins.push(won[order[place]]);
        team.place += place + 1;
      }
      if (pointsSpot) {
        let best = spots - 1;
        for (let i = spots; i < teams; i++) if (scored[order[i]] > scored[order[best]]) best = i;
        const kept = order[best];
        order[best] = order[spots - 1];
        order[spots - 1] = kept;
      }
      for (let seed = 0; seed < spots; seed++) { tally[order[seed]].made++; tally[order[seed]].slot += teams - seed; }
      for (let i = 0; i < teams; i++) most[i] = maxPoints[i] + left * (1 + ceiling[i] + luck[i]) + Math.sqrt(left) * MAX_WEEKLY * draw();
      sortBy(order, lower, spots);
      for (let i = spots; i < teams; i++) {
        tally[order[i]].slot += i - spots + 1;
        if (i - spots < 3) tally[order[i]].top3++;
      }
    }

    const rows = tally.map((team, i) => {
      const all = team.wins.sort(rising), at = part => all[Math.min(runs - 1, Math.floor(part * runs))];
      return {
        rosterId: ids[i], wins: mean(all), low: at(.1), high: at(.9), average: team.place / runs,
        chance: team.made / runs, slot: team.slot / runs, top3: team.top3 / runs
      };
    }).sort((a, b) => a.average - b.average);
    rows.forEach((row, i) => { row.place = i + 1; });
    return { week, games: games * (median ? 2 : 1), left, random, teams: rows };
  }

  const api = {
    RUNS, WEIGHTS, WEEKLY, UNSURE, unsupported, lastSpot, regularWeeks, validProjections, read, early, inputs, weightsAt, forecast, swing, percent, share, mean, placeOrder, weekWins
  };
  if (node) module.exports = api;
  else root.SCCSeasonForecast = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
