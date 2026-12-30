"use strict";

// CLOSE-CALLS.1, CLOSE-CALLS.2: bench players within a couple of projected points of a
// starter they could replace, what each of them scored this season, and what his next
// opponent gave up lately. Pure functions so Node tests can run them; close_calls_view.js
// draws the result. Shown only: nothing here decides who is suggested.
(function initializeCloseCalls(root) {
  // Owner's choice: "anyone within a couple points". The same as CLEAR_GAIN in app.js.
  const UNDER = 2;
  // Below this a player is not worth a start, however close.
  const LEAST = 5;
  // Owner's choice: one scale for every position, a big week and a small one.
  const BIG = 20, SMALL = 8, NAMES = [`${BIG}+ points`, `${SMALL}–${BIG - 1}`, `Under ${SMALL}`];

  const LAST = 4;
  // Owner's choice for WR: the best two of a game stand for the position, not everybody.
  const TOP = {QB: 1, RB: 2, WR: 2, TE: 1}, POSITIONS = Object.keys(TOP);

  // CLOSE-CALLS.2: a finished game in a league's own scoring. Sleeper names its stats after
  // its scoring rules, bonuses included; checked against the points of 28 leagues.
  function leaguePoints(stats, settings) {
    let points = 0;
    for (const [rule, value] of Object.entries(settings || {})) {
      const add = Number(value) * Number(stats?.[rule] ?? 0);
      if (Number.isFinite(add)) points += add;
    }
    return Math.round(points * 100) / 100;
  }

  const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

  // One player's finished games in order, {points}: his average and his share of big games,
  // ones between, and small ones. null without a game.
  function season(games) {
    if (!games.length) return null;
    const points = games.map(game => game.points), share = test => points.filter(test).length / points.length;
    const big = share(value => value >= BIG), small = share(value => value < SMALL);
    return {games: games.length, average: average(points), shares: [big, share(value => value >= SMALL && value < BIG), small], last: games.slice(-LAST)};
  }

  // What the best players at a position (TOP) scored on average against a team in its last
  // games, and who they were. weeks: {week, rows: [{id, position, team, opponent, points}]}
  // of players who played. place counts from the fewest points among teams.
  function against(weeks, team, position) {
    const teams = new Map();
    for (const {week, rows} of [...weeks].sort((a, b) => b.week - a.week)) {
      const games = new Map();
      for (const row of rows) {
        if (!row.opponent) continue;
        if (!games.has(row.opponent)) games.set(row.opponent, {week, best: []});
        if (row.position === position) games.get(row.opponent).best.push(row);
      }
      for (const [name, game] of games) {
        game.best = game.best.sort((a, b) => b.points - a.points).slice(0, TOP[position]);
        // Nobody at the position is a real 0.
        game.points = game.best.length ? average(game.best.map(row => row.points)) : 0;
        if (!teams.has(name)) teams.set(name, []);
        if (teams.get(name).length < LAST) teams.get(name).push(game);
      }
    }
    const games = teams.get(team);
    if (!games) return null;
    const mean = list => Math.round(average(list.map(game => game.points)) * 10) / 10, own = mean(games), all = [...teams.values()].map(mean);
    return {games, average: own, place: all.filter(value => value < own).length + 1, fromMost: all.filter(value => value > own).length + 1, teams: all.length};
  }

  // Owner's groups of 8 teams, by most points allowed: 1-8 is a great matchup, 9-16 a good
  // one, 17-24 neither, and 25 or lower a bad one.
  // Counted from the nearer end, as shown: teams with equal averages share words and color.
  function matchup({place, fromMost}) {
    const most = fromMost < place, number = most ? fromMost : place;
    return {number, word: most ? "most" : "fewest", kind: most ? number <= 8 ? "great" : "good" : number <= 8 ? "bad" : "even"};
  }

  // As shown, so a card reading 12.0 and 10.0 is always 2 points and not close.
  const gap = (a, b) => Math.abs(Math.round(a * 10) - Math.round(b * 10)) / 10;
  const isClose = (a, b) => Number.isFinite(a) && Number.isFinite(b) && gap(a, b) < UNDER && Math.max(a, b) >= LEAST;

  // slots: {index, slot, id, points} that can still change, bench: {id, points}.
  // Each bench player is listed once, with the lowest projected starter he could replace.
  // steps counts the moves: 2 or more when another starter has to change spots first.
  function find({slots, bench, eligible}) {
    const calls = new Map();
    for (const player of bench) {
      if (!Number.isFinite(player.points) || player.points < LEAST) continue;
      const reached = new Map(slots.filter(slot => eligible(player.id, slot.slot)).map(slot => [slot, 1]));
      // A Map visits what is added to it on the way, nearest first.
      for (const [slot, steps] of reached) for (const next of slots) {
        if (!reached.has(next) && eligible(slot.id, next.slot)) reached.set(next, steps + 1);
      }
      const lowest = [...reached.keys()].sort((a, b) => a.points - b.points || a.index - b.index)[0];
      if (!lowest || !isClose(lowest.points, player.points)) continue;
      if (!calls.has(lowest)) calls.set(lowest, {...lowest, options: []});
      calls.get(lowest).options.push({...player, steps: reached.get(lowest)});
    }
    for (const call of calls.values()) call.options.sort((a, b) => b.points - a.points);
    return [...calls.values()].sort((a, b) => a.index - b.index);
  }

  const api = {UNDER, LEAST, BIG, SMALL, NAMES, TOP, POSITIONS, leaguePoints, season, against, matchup, isClose, find};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCCloseCalls = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
