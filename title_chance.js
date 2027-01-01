/*
 * Title chance (TITLE-PROFILE.1, the championship game since TITLE-PROFILE.4)
 * Pure helpers: how likely each team of a dynasty league is to reach the championship
 * game next season and the season after, and how it compares with past finalists.
 *
 * Read-only. No Sleeper changes.
 *
 * Owner rule (2026-12-31): the goal is a team that reaches the championship game. That
 * last week is one game, which either team can win.
 *
 * Where the numbers come from (2026-12-31): 2,945 superflex dynasty leagues of 10, 12
 * or 14 teams, each as it was in January 2023 to 2026, worked out with the code of this
 * app, and which two teams played the next championship game. 1,442 of them also have
 * the one after that. Tested with weights from earlier seasons only, six groups of
 * teams from least to most likely:
 *   Next season, 2026 (1,176 leagues):
 *     expected 5.2, 8.6, 12.0, 16.1, 22.2, 37.2% and got there 3.1, 6.6, 11.8, 15.9, 24.1, 39.9%.
 *   The season after, 2025 (657 leagues):
 *     expected 6.8, 10.5, 13.5, 16.9, 21.4, 32.2% and got there 4.2, 8.7, 11.9, 17.9, 24.3, 34.2%.
 * The weights below are from all seasons. Best ball leagues (325) did as well as the others.
 * Points are what each player should score at his age (SCCTeamOutlook.nextSeason).
 * What a trade does was measured on its own, with the 8,538 trades that 809 leagues made
 * in the 2025 offseason. It is not the same as being a better team: a pick did nothing
 * for the next season, the points of the season after counted 60% and picks 20% of what
 * they count above, and very large jumps came out smaller. nextTraded, afterTraded and
 * MOST have that. Teams whose trades raise their chance by five points or more that way
 * (797 for the next season, 207 for the one after) went from 18.4 to 28.2%, and 27.9%
 * got there; from 22.5 to 31.4%, and 32.4% got there. From 15 points on (106 teams) it
 * was 42.4% expected and 35.8% real. afterTraded and MOST were chosen on the same
 * trades, so check them again with the trades of 2026.
 *
 * Each part is compared within the league: 1 = one standard deviation above the average
 * team. The chance is e to the weighted sum, as a share of the whole league.
 */
(function (root) {
  "use strict";

  const node = typeof module === "object" && module.exports;
  const lineups = () => node ? require("./best_ball.js") : root.SCCBestBall;
  const outlooks = () => node ? require("./team_outlook.js") : root.SCCTeamOutlook;

  // points: the best lineup by last season's points per game, everyone healthy.
  // expected and expectedAfter: the same by the points expected in the next season and
  // the one after. value: market points of all players. picks: market points.
  // drafted: once the rookies are on the teams, from 3,713 leagues in Week 1; expected
  // 4.0, 8.0, 11.9, 16.4, 22.8, 38.5% in 2026 and got there 1.7, 6.4, 10.8, 17.7, 25.6, 39.4%.
  const WEIGHTS = {
    next: { expected: .585, value: .271, picks: .124 },
    after: { expectedAfter: .636, value: .041, picks: .392 },
    drafted: { points: .547, value: .418 },
    nextTraded: { expected: .585, value: .271 },
    afterTraded: { expectedAfter: .39, value: .03, picks: .08 }
  };
  const SPREAD = { picks: 60 };   // market points; a smaller spread in a league counts as this
  const MOST = 1.5;               // trades change the log of the strength by less than this
  const TEAMS = [10, 14];     // sizes of the leagues behind the weights
  const WEEKS = 14;           // of the season, before its points say enough
  const YOUNG = 24, VETERAN = { QB: 33, RB: 27, WR: 29, TE: 30 }, PRODUCES = 8;   // years, years, points a game

  /*
   * What finalists had more of. rates: how many teams in the best, middle and worst third
   * of their league got there, in percent, for a league of 12 (an average team: 17).
   * Each went the same way in every season tested: four for next, three for after.
   */
  const PROFILE = [
    { key: "points", season: "next", name: "Points", more: true, rates: [27, 15, 8] },
    { key: "value", season: "next", name: "Value of your players", more: true, rates: [27, 15, 8] },
    { key: "RB", season: "next", name: "Running backs", more: true, rates: [24, 15, 10] },
    { key: "WR", season: "next", name: "Receivers", more: true, rates: [23, 16, 11] },
    { key: "TE", season: "next", name: "Tight ends", more: true, rates: [21, 16, 13] },
    { key: "pickShare", season: "next", name: "Players over picks", more: false, rates: [26, 15, 9] },
    { key: "young", season: "after", name: "Young players", more: true, rates: [22, 16, 12] },
    { key: "rookies", season: "after", name: "Rookies", more: true, rates: [20, 16, 14] },
    { key: "veterans", season: "after", name: "Few older starters", more: false, rates: [20, 17, 14] }
  ];

  const sum = list => list.reduce((total, n) => total + n, 0);

  // Why a league has no title chance; "" when it has one.
  function why({ league, outlook }) {
    if (Number(league?.settings?.type) !== 2) return "type";
    if (!outlook) return "points";
    if (!outlook.scored) return "quarterback";
    if (outlook.teams.length < TEAMS[0] || outlook.teams.length > TEAMS[1]) return "size";
    return "";
  }

  // Points per game expected years from now (0: last season's); null stays null.
  function expected(player, years) {
    const age = Number(player.age);
    let points = player.points;
    for (let year = 0; year < years; year++) points = outlooks().nextSeason(points, player.position, age > 0 ? age + year : null);
    return points;
  }

  // The best lineup's points by season: 0 last season, 1 the next, 2 the one after.
  const lineup = (players, slots, years) => lineups().bestLineup(slots, players.filter(player => player.points !== null).map(player => ({ ...player, points: expected(player, years) }))).total;

  // What counts of one team. players: {id, position, eligible, points, value, age,
  // rookie}; points null = under three games, value null = hardly traded, which both
  // count as nothing here, as in the leagues tested. picks: their market points.
  function features(players, picks, slots) {
    const value = sum(players.map(player => player.value || 0)), worth = test => sum(players.filter(test).map(player => player.value || 0));
    return {
      points: lineup(players, slots, 0), expected: lineup(players, slots, 1), expectedAfter: lineup(players, slots, 2),
      value, picks: picks || 0,
      QB: worth(player => player.position === "QB"), RB: worth(player => player.position === "RB"),
      WR: worth(player => player.position === "WR"), TE: worth(player => player.position === "TE"),
      pickShare: value + picks > 0 ? picks / (value + picks) : 0,
      young: value ? worth(player => Number(player.age) > 0 && Number(player.age) < YOUNG) / value : 0,
      rookies: players.filter(player => player.rookie && player.value > 0).length,
      veterans: players.filter(player => Number(player.age) >= VETERAN[player.position] && player.points >= PRODUCES).length
    };
  }

  // Every team's strength against its league: together 1.
  function strength(teams, weights) {
    const scores = teams.map(() => 0);
    for (const [key, weight] of Object.entries(weights)) {
      const mean = sum(teams.map(team => team[key])) / teams.length, spread = Math.sqrt(sum(teams.map(team => (team[key] - mean) ** 2)) / teams.length);
      if (spread > 1e-9) teams.forEach((team, i) => { scores[i] += weight * (team[key] - mean) / spread; });
    }
    const top = Math.max(...scores), odds = scores.map(score => Math.exp(score - top)), all = sum(odds);
    return odds.map(n => n / all);
  }

  /*
   * The chance to reach the championship game, 0 to 1; together 2. Two teams get there:
   * the first by its share of the strength, the second by its share of what is left.
   */
  const rest = (strengths, i) => sum(strengths.map((n, j) => j === i ? 0 : n / (1 - n)));
  const finals = strengths => strengths.map((n, i) => n * (1 + rest(strengths, i)));

  // How much that chance of team i rises when its weighted sum does, for small changes.
  const rise = (strengths, i) => strengths[i] * ((1 - strengths[i]) * (1 + rest(strengths, i)) - strengths[i] * sum(strengths.map((n, j) => j === i ? 0 : n / (1 - n) ** 2)));

  const spreadOf = (teams, key) => {
    const mean = sum(teams.map(team => team[key])) / teams.length;
    return Math.max(Math.sqrt(sum(teams.map(team => (team[key] - mean) ** 2)) / teams.length), SPREAD[key] || 1e-9);
  };

  // The weights that count when a team changes by trades, per point of each part.
  function slopes(teams, drafted) {
    const per = weights => Object.fromEntries(Object.entries(weights).map(([key, weight]) => [key, weight / spreadOf(teams, key)]));
    return { next: per(drafted ? WEIGHTS.drafted : WEIGHTS.nextTraded), after: per(WEIGHTS.afterTraded) };
  }

  // Strengths after trades. before and now: features() of all teams in the same order;
  // strengths: those before; per: slopes() of the teams before.
  function traded(before, now, strengths, per) {
    const effect = i => sum(Object.entries(per).map(([key, slope]) => slope * (now[i][key] - before[i][key])));
    const raw = strengths.map((n, i) => n * Math.exp(MOST * Math.tanh(effect(i) / MOST)));
    const all = sum(raw);
    return raw.map(n => n / all);
  }

  // Strengths [next season, the season after] of every team. drafted: the rookie draft is done.
  const both = (teams, drafted = false) => [strength(teams, drafted ? WEIGHTS.drafted : WEIGHTS.next), strength(teams, WEIGHTS.after)];

  // Place in the league for one measure, and its third: 0 best, 2 worst. Equal teams share both.
  function placeOf(teams, i, { key, more }) {
    const ahead = teams.filter(team => more ? team[key] > teams[i][key] + 1e-9 : team[key] < teams[i][key] - 1e-9).length;
    const same = teams.filter(team => Math.abs(team[key] - teams[i][key]) < 1e-9).length;
    return { place: ahead + 1, shared: same > 1, third: Math.min(2, Math.floor(3 * (ahead + (same - 1) / 2) / teams.length + 1e-9)) };
  }

  /*
   * The whole league, best chance for next season first. teams: [{rosterId, players,
   * picks}]. Each gets next and after (0 to 1), nextRank and afterRank, its parts, and
   * profile: PROFILE with the team's place, third and own number.
   */
  function league({ teams, slots, drafted = false }) {
    const parts = teams.map(team => features(team.players, team.picks, slots)), [next, after] = both(parts, drafted).map(finals);
    const rank = (list, i) => 1 + list.filter(n => n > list[i] + 1e-9).length;
    return {
      drafted, average: 2 / teams.length,
      teams: teams.map((team, i) => ({
        rosterId: team.rosterId, next: next[i], after: after[i], nextRank: rank(next, i), afterRank: rank(after, i), parts: parts[i],
        profile: PROFILE.map(measure => ({ ...measure, ...placeOf(parts, i, measure), own: parts[i][measure.key] }))
      })).sort((a, b) => b.next - a.next)
    };
  }

  // Whole percents only: the model is not better than that.
  const percent = chance => chance < .01 ? "under 1%" : `${Math.round(100 * chance)}%`;

  const api = { WEIGHTS, TEAMS, WEEKS, YOUNG, VETERAN, PRODUCES, PROFILE, why, expected, lineup, features, strength, finals, rise, slopes, traded, both, placeOf, league, percent };
  if (node) module.exports = api;
  else root.SCCTitleChance = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
