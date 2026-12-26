/*
 * Team Outlook (TEAM-OUTLOOK.1)
 * Pure helpers: one 0-100 score for every team in a dynasty league, the parts
 * behind it, a label, and ranks by position and for draft picks.
 *
 * Read-only. No Sleeper changes.
 *
 * Owner rules (2026-12-25):
 *   Every part compares a team with its own league: 50 is the average and one
 *   standard deviation is 20 points, kept within 0 and 100.
 *   "Now" means healthy today; full strength is given beside it.
 *   Unknown is never zero: a player with under three games has no points per
 *   game, is left out of the lineup, and is named when he is valuable.
 *   Market values come from superflex leagues, so other leagues get no score.
 */
(function (root) {
  "use strict";

  const node = typeof module === "object" && module.exports;
  const lineups = () => node ? require("./best_ball.js") : root.SCCBestBall;

  const POSITIONS = ["QB", "RB", "WR", "TE"];
  const WEIGHTS = { lineup: .45, value: .35, depth: .1, prime: .1 };
  const LABELS = { contending: "Contending", allIn: "All in", rising: "On the rise", rebuilding: "Rebuilding", middle: "In the middle" };
  const MIN_GAMES = 3;
  const MIN_TEAMS = 4;
  const VALUABLE = 150;        // points above waiver level: about a mid 1st-round pick

  const sum = list => list.reduce((total, n) => total + n, 0);

  const counting = new WeakMap();   // scoring settings -> rules that count
  // Points per game in this league's scoring, from Sleeper's season stats: each
  // counted stat times its setting, which is how Sleeper scores.
  function pointsPerGame(stats, scoring) {
    const games = Number(stats?.gp);
    if (!scoring || !(games >= MIN_GAMES)) return null;
    // A league has about 100 rules, most of them 0, and up to 400 players.
    if (!counting.has(scoring)) counting.set(scoring, Object.entries(scoring).map(([rule, weight]) => [rule, Number(weight)]).filter(([, weight]) => weight));
    const rules = counting.get(scoring);
    if (!rules.length) return null;
    let total = 0;
    for (const [rule, weight] of rules) {
      const count = stats[rule];
      if (typeof count === "number" && Number.isFinite(count)) total += count * weight;
    }
    return total / games;
  }

  // What a pick is worth. slots: {season, points}, the 48 slot prices of the next
  // draft, best first. A pick with an estimated slot has that slot's price, a
  // range the average of its slots; another league size goes by overall pick.
  // Without a slot or its price: generic, the price of the round.
  function pickPoints(pick, teams, slots, generic) {
    if (!slots || pick.slot == null || Number(pick.season) !== Number(slots.season)) return generic;
    const first = (pick.round - 1) * teams + pick.slot - 1, last = first + (pick.slotMax ?? pick.slot) - pick.slot;
    const prices = slots.points.slice(first, last + 1);
    return first >= 0 && prices.length === last - first + 1 ? sum(prices) / prices.length : generic;
  }

  // Share of his points per game a player keeps the next season, by his age now:
  // [oldest age, share]. From 1,802 player seasons, 2016 to 2026 (12 points a
  // game or more at QB, 8 at RB and WR, 6 at TE); under three games the next
  // season counts as 0. "" is for an unknown age.
  const KEEP = {
    QB: [[23, .92], [36, .81], [Infinity, .65]],
    RB: [[23, .91], [26, .80], [28, .68], [Infinity, .58]],
    WR: [[22, .99], [26, .88], [29, .79], [Infinity, .67]],
    TE: [[28, .84], [32, .73], [Infinity, .63]]
  };
  const KEEP_UNKNOWN = .8;

  // Points per game expected next season; null stays null.
  function nextSeason(points, position, age) {
    if (points === null || !KEEP[position]) return points;
    const years = age == null || age === "" ? NaN : Number(age);
    return points * (years > 0 ? KEEP[position].find(([oldest]) => Math.floor(years) <= oldest)[1] : KEEP_UNKNOWN);
  }

  // Starting spots a QB, RB, WR or TE can fill.
  function slotsOf(league) {
    const { lineupSlots, canFill } = lineups();
    return lineupSlots(league).filter(slot => canFill(POSITIONS, slot));
  }

  // Two spots a quarterback can start in, as in the leagues behind the values.
  const isSuperflex = slots => slots.filter(slot => lineups().canFill(["QB"], slot)).length >= 2;

  function parts(values) {
    const mean = sum(values) / values.length;
    const spread = Math.sqrt(sum(values.map(n => (n - mean) ** 2)) / values.length);
    // Rounding noise between equal teams is not a difference.
    return values.map(n => spread > 1e-9 ? Math.min(100, Math.max(0, 50 + 20 * (n - mean) / spread)) : 50);
  }

  const ranks = values => values.map(n => 1 + values.filter(other => other > n + 1e-9).length);

  function labelOf({ lineup, full, value, score }, teams) {
    const top = rank => rank <= teams / 3, bottom = rank => rank > teams * 2 / 3;
    return top(lineup) || top(full) ? bottom(value) ? "allIn" : "contending"
      : top(value) ? "rising" : bottom(score) ? "rebuilding" : "middle";
  }

  /*
   * teams: [{rosterId, players, picks}]. picks: market points of the picks.
   * player: {id, name, position, eligible, points, value, rating, out, taxi};
   * points null = under three games, value null = not traded often enough,
   * rating = the owner's 0 to 5 for his age, null when the age is unknown.
   * Null when there is nothing to compare.
   */
  function evaluate({ league, teams }) {
    const { bestLineup } = lineups(), slots = slotsOf(league);
    const rosters = (teams || []).filter(team => team.players.length);
    if (!slots.length || rosters.length < MIN_TEAMS || !rosters.some(team => team.players.some(p => p.points !== null))) return null;
    const scored = isSuperflex(slots);

    const rows = rosters.map(team => {
      const active = team.players.filter(p => !p.taxi), healthy = active.filter(p => !p.out);
      const now = bestLineup(slots, healthy), starters = new Set(now.ids);
      const losses = healthy.filter(p => starters.has(p.id))
        .map(p => now.total - bestLineup(slots, healthy.filter(other => other !== p)).total);
      const priced = team.players.filter(p => p.value > 0 && p.rating !== null), weight = sum(priced.map(p => p.value));
      return {
        rosterId: team.rosterId, players: team.players, pickList: team.pickList || [], healthy, starters,
        raw: {
          lineup: now.total, full: bestLineup(slots, active).total,
          picks: team.picks || 0,
          value: sum(team.players.map(p => p.value || 0)) + (team.picks || 0),
          // Share of the lineup kept, on average, when one starter is missing.
          depth: now.total > 0 ? 1 - sum(losses) / losses.length / now.total : 0,
          prime: weight ? sum(priced.map(p => p.value * p.rating)) / weight : 0
        },
        noPoints: active.filter(p => p.points === null && p.value >= VALUABLE).sort((a, b) => b.value - a.value).map(p => p.name)
      };
    });

    const result = rows.map(row => ({ ...row, parts: {}, ranks: {}, positions: {} }));
    for (const key of ["lineup", "full", "value", "picks", "depth", "prime"]) {
      const values = rows.map(row => row.raw[key]), scores = parts(values), places = ranks(values);
      result.forEach((row, i) => { row.parts[key] = scores[i]; row.ranks[key] = places[i]; });
    }

    // How many of each position this league really starts, flex spots included.
    const starts = {};
    for (const position of POSITIONS) {
      starts[position] = Math.max(1, Math.round(sum(rows.map(row =>
        row.healthy.filter(p => p.position === position && row.starters.has(p.id)).length)) / rows.length));
      const places = ranks(rows.map(row => sum(row.healthy.filter(p => p.position === position && p.points !== null)
        .map(p => p.points).sort((a, b) => b - a).slice(0, starts[position]))));
      result.forEach((row, i) => { row.positions[position] = places[i]; });
    }

    for (const row of result) {
      row.exact = scored ? sum(Object.entries(WEIGHTS).map(([key, weight]) => row.parts[key] * weight)) : null;
      row.score = scored ? Math.round(row.exact) : null;
    }
    // Teams showing the same score share a rank.
    const order = ranks(result.map(row => scored ? row.score : row.raw.lineup));
    result.forEach((row, i) => {
      row.rank = order[i];
      row.label = scored ? labelOf({ ...row.ranks, score: row.rank }, result.length) : null;
    });
    result.sort((a, b) => a.rank - b.rank || (b.exact ?? 0) - (a.exact ?? 0) || b.raw.lineup - a.raw.lineup);
    // No rank for picks when nobody owns one with a price.
    return { slots, starts, scored, hasPicks: scored && result.some(row => row.raw.picks > 0), teams: result };
  }

  // Every team at one position, best rank first: the healthy players behind the
  // rank, then everyone else worth knowing. The rest is only counted.
  // "PICK" lists picks the same way, most valuable first.
  function leagueAt(outlook, position) {
    const picks = position === "PICK";
    const best = (key, list) => [...list].sort((a, b) => (b[key] ?? -1) - (a[key] ?? -1));
    return outlook.teams.map(team => {
      if (picks) {
        const list = best("points", team.pickList), counted = list.filter(pick => pick.points > 0);
        return { team, rank: team.ranks.picks, counted, others: [], more: list.length - counted.length };
      }
      const all = team.players.filter(p => p.position === position);
      const counted = best("points", team.healthy.filter(p => p.position === position && p.points !== null)).slice(0, outlook.starts[position]);
      const rest = best("points", all.filter(p => !counted.includes(p))), others = rest.filter(p => p.value > 0);
      return { team, rank: team.positions[position], counted, others, more: rest.length - others.length };
    }).sort((a, b) => a.rank - b.rank || outlook.teams.indexOf(a.team) - outlook.teams.indexOf(b.team));
  }

  const api = { leagueAt, POSITIONS, WEIGHTS, LABELS, MIN_GAMES, MIN_TEAMS, pointsPerGame, nextSeason, pickPoints, slotsOf, isSuperflex, parts, ranks, labelOf, evaluate };
  if (node) module.exports = api;
  else root.SCCTeamOutlook = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
