"use strict";

/*
 * Players who could outscore their price (TITLE-PROFILE.3): backs, receivers and tight
 * ends below the top of their position who scored well above what players at their price
 * usually score. About points, not about market value (that is "Could rise"). Pure.
 *
 * Tested on the seasons 2022 to 2026 (2026: Weeks 1 to 16), with market prices of
 * January, May and August before each season, with this module. A hit is 4 or more PPR
 * points a game above what the price says, in 6 games or more; a flop is 3 below, or
 * fewer than 6 games.
 *
 *              with a sign            without
 *   January    26% of  61             6% of 231
 *   May        29% of 126            11% of 383
 *   August     29% of 126            13% of 344       flops 10 to 14% against 31 to 39%
 *
 * 2026 alone: 32, 35 and 35% against 12, 11 and 12%. With limits chosen on earlier
 * seasons only (2024, 2025 and 2026 tested): 26, 32 and 30% against 9, 14 and 15%. In
 * 2025 it helped little. The second sign without the first is rare (8, 26 and 27). Tested and left out: quarterbacks (no
 * difference), a new team and missed games (no difference for players with a sign), and
 * how far above the price he was (above 3 points it changes little). Rookies have no
 * season to judge by. The price table is from May and August.
 */
(function (root) {
  // Usual PPR points a game the season after, by market rank at the position.
  const PRICE = {
    RB: [[1, 17.6], [5, 16.1], [10, 14.9], [19, 12.1], [25, 11.1], [30, 10.3], [40, 8.7], [50, 7.9], [65, 7.5]],
    WR: [[1, 19.2], [5, 17.1], [10, 14.5], [25, 11.8], [30, 11.2], [40, 9.9], [50, 8.8], [65, 7.8], [80, 7.4]],
    TE: [[1, 13.3], [3, 12.4], [5, 11.2], [9, 9.3], [12, 8.6], [15, 7.9], [20, 7.2], [30, 6.5]]
  };
  const RANKS = { RB: [19, 65], WR: [25, 80], TE: [9, 30] };   // first and last place tested
  const ABOVE = 3, LATE = 1.5;                // points a game above the price: the season, the last weeks
  const GAMES = 4, LATE_GAMES = 3;            // played at least
  const WEEKS = [10, 17];                     // the last weeks
  const RIVAL = 9;                            // carries and targets a game of another back: competition
  const ODDS = { sign: 4, none: 10 };         // about 1 in 4 against 1 in 10

  const has = value => typeof value === "number" && Number.isFinite(value);

  // Points a game that players at this price usually score.
  function usual(position, rank) {
    const table = PRICE[position];
    if (!table || !(rank >= 1)) return null;
    const next = table.findIndex(([place]) => place >= rank);
    if (next < 0) return table.at(-1)[1];
    if (next === 0) return table[0][1];
    const [a, low] = table[next - 1], [b, high] = table[next];
    return low + (high - low) * (rank - a) / (b - a);
  }

  // {games, points, chances} from a season's stats: a game, PPR, carries and targets.
  function season(stats) {
    const games = Number(stats?.gp), number = key => Number(stats[key]) || 0;
    if (!(games > 0) || stats.pts_ppr == null) return null;
    return { games, points: number("pts_ppr") / games, chances: (number("rush_att") + number("rec_tgt")) / games };
  }

  // weeks: one list per week of everybody who played, {id, points}. Map id -> {games, points}.
  function late(weeks) {
    const found = new Map();
    for (const { id, points } of weeks.flat()) {
      if (!has(points)) continue;
      const row = found.get(id) || found.set(id, { games: 0, points: 0 }).get(id);
      row.points += points;
      row.games++;
    }
    for (const row of found.values()) row.points /= row.games;
    return found;
  }

  /*
   * priced: {id, position, value} of the market. seasons: Map id -> season(). lates: from
   * late(). backs: {id, team} of all running backs, with the team of today. The players
   * with a sign, those furthest above their price first:
   * {id, position, rank, usual, season, late, points: true when he scored above his price,
   *  backfield: {rival: {id, chances} or null} when he led it}.
   */
  function find({ priced, seasons, lates, backs }) {
    const places = {}, found = [], teamOf = new Map(backs.map(({ id, team }) => [id, team]));
    for (const { id, position } of [...priced].sort((a, b) => b.value - a.value)) {
      if (!RANKS[position]) continue;
      const rank = places[position] = (places[position] || 0) + 1, own = seasons.get(id), end = lates.get(id), price = usual(position, rank);
      if (rank < RANKS[position][0] || rank > RANKS[position][1] || !own) continue;
      const points = own.games >= GAMES && end?.games >= LATE_GAMES && own.points - price >= ABOVE && end.points - price >= LATE;
      let backfield = null;
      const team = position === "RB" ? teamOf.get(id) : null;
      if (team) {
        const rival = backs.filter(other => other.team === team && other.id !== id && seasons.get(other.id)?.games >= GAMES)
          .map(other => ({ id: other.id, chances: seasons.get(other.id).chances })).sort((a, b) => b.chances - a.chances)[0] || null;
        if (own.chances > (rival?.chances || 0) && (rival?.chances || 0) < RIVAL) backfield = { rival };
      }
      if (points || backfield) found.push({ id, position, rank, usual: price, season: own, late: end || null, points, backfield });
    }
    return found.sort((a, b) => Number(b.points) - Number(a.points) || b.season.points - b.usual - (a.season.points - a.usual) || a.id.localeCompare(b.id));
  }

  const api = { PRICE, RANKS, ABOVE, LATE, GAMES, LATE_GAMES, WEEKS, RIVAL, ODDS, usual, season, late, find };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCTitleSigns = api;
})(globalThis);
