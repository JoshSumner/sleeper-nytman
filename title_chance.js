/*
 * Title chance (TITLE-PROFILE.1)
 * Pure helpers: how likely each team of a dynasty league is to win the title next
 * season and the season after, and how it compares with past winners.
 *
 * Read-only. No Sleeper changes.
 *
 * Where the numbers come from (2026-12-31): 2,945 superflex dynasty leagues of 10, 12
 * or 14 teams, each as it was in January 2023 to 2026, worked out with the code of this
 * app, and who won the next title. 1,442 of them also have the title after that. Two
 * tests, always on a season the weights had not seen:
 *   Next season, 2026 (1,176 leagues), six groups of teams from least to most likely:
 *     expected 2.2, 3.8, 5.5, 7.6, 10.9, 20.7% and won 1.8, 3.4, 5.6, 7.9, 11.4, 20.5%.
 *   The season after, 2025 (657 leagues):
 *     expected 3.3, 5.3, 6.7, 8.4, 10.6, 16.3% and won 3.1, 4.8, 6.8, 8.1, 11.0, 16.9%.
 * The 2026 titles are the two finalists, the one with more points at 55%, until the
 * finals of Week 17 are in. Best ball leagues (325) did as well as the others.
 *
 * Each part is compared within the league: 1 = one standard deviation above the average
 * team. The chance is e to the weighted sum, as a share of the whole league.
 */
(function (root) {
  "use strict";

  const node = typeof module === "object" && module.exports;
  const lineups = () => node ? require("./best_ball.js") : root.SCCBestBall;

  // points: the best lineup by last season's points per game, everyone healthy.
  // value: market points of all players. age: by value. picks: market points.
  // drafted: once the rookies are on the teams, from 2,891 leagues in Week 1; expected
  // 1.6, 3.1, 4.9, 7.3, 11.1, 22.9% in 2026 and won 0.7, 2.7, 4.9, 8.3, 12.5, 21.7%.
  const WEIGHTS = {
    next: { points: .554, value: .339, age: -.165, picks: .159 },
    after: { points: .567, value: .104, age: -.396, picks: .391 },
    drafted: { points: .501, value: .499 }
  };
  const TEAMS = [10, 14];     // sizes of the leagues behind the weights
  const WEEKS = 14;           // of the season, before its points say enough
  const YOUNG = 24, VETERAN = { QB: 33, RB: 27, WR: 29, TE: 30 }, PRODUCES = 8;   // years, years, points a game

  /*
   * What title winners had more of. rates: titles won by teams in the best, middle and
   * worst third of their league, in percent, for a league of 12 (an average team: 8).
   * Each went the same way in every season tested: four for next, three for after.
   */
  const PROFILE = [
    { key: "points", season: "next", name: "Points", more: true, rates: [14, 7, 4] },
    { key: "value", season: "next", name: "Value of your players", more: true, rates: [14, 7, 4] },
    { key: "RB", season: "next", name: "Running backs", more: true, rates: [12, 8, 5] },
    { key: "WR", season: "next", name: "Receivers", more: true, rates: [12, 8, 5] },
    { key: "TE", season: "next", name: "Tight ends", more: true, rates: [10, 8, 7] },
    { key: "pickShare", season: "next", name: "Players over picks", more: false, rates: [13, 7, 5] },
    { key: "young", season: "after", name: "Young players", more: true, rates: [11, 8, 6] },
    { key: "rookies", season: "after", name: "Rookies", more: true, rates: [10, 8, 7] },
    { key: "veterans", season: "after", name: "Few older starters", more: false, rates: [10, 8, 6] }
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

  // What counts of one team. players: {id, position, eligible, points, value, age,
  // rookie}; points null = under three games, value null = hardly traded, which both
  // count as nothing here, as in the leagues tested. picks: their market points.
  function features(players, picks, slots) {
    const value = sum(players.map(player => player.value || 0)), worth = test => sum(players.filter(test).map(player => player.value || 0));
    const aged = players.filter(player => Number(player.age) > 0 && player.value > 0), known = sum(aged.map(player => player.value));
    return {
      points: lineups().bestLineup(slots, players.filter(player => player.points !== null)).total,
      value, picks: picks || 0,
      age: known ? sum(aged.map(player => player.value * Number(player.age))) / known : null,
      QB: worth(player => player.position === "QB"), RB: worth(player => player.position === "RB"),
      WR: worth(player => player.position === "WR"), TE: worth(player => player.position === "TE"),
      pickShare: value + picks > 0 ? picks / (value + picks) : 0,
      young: value ? worth(player => Number(player.age) > 0 && Number(player.age) < YOUNG) / value : 0,
      rookies: players.filter(player => player.rookie && player.value > 0).length,
      veterans: players.filter(player => Number(player.age) >= VETERAN[player.position] && player.points >= PRODUCES).length
    };
  }

  // Every team's chance, 0 to 1; together 1. An unknown age counts as average.
  function chances(teams, weights) {
    const scores = teams.map(() => 0);
    for (const [key, weight] of Object.entries(weights)) {
      const known = teams.map(team => team[key]).filter(n => n !== null), mean = sum(known) / known.length;
      const spread = Math.sqrt(sum(known.map(n => (n - mean) ** 2)) / known.length);
      if (spread > 1e-9) teams.forEach((team, i) => { if (team[key] !== null) scores[i] += weight * (team[key] - mean) / spread; });
    }
    const top = Math.max(...scores), odds = scores.map(score => Math.exp(score - top)), all = sum(odds);
    return odds.map(n => n / all);
  }

  // [next season, the season after] for every team. drafted: the rookie draft is done.
  const both = (teams, drafted = false) => [chances(teams, drafted ? WEIGHTS.drafted : WEIGHTS.next), chances(teams, WEIGHTS.after)];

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
    const parts = teams.map(team => features(team.players, team.picks, slots)), [next, after] = both(parts, drafted);
    const rank = (list, i) => 1 + list.filter(n => n > list[i] + 1e-9).length;
    return {
      drafted, average: 1 / teams.length,
      teams: teams.map((team, i) => ({
        rosterId: team.rosterId, next: next[i], after: after[i], nextRank: rank(next, i), afterRank: rank(after, i), parts: parts[i],
        profile: PROFILE.map(measure => ({ ...measure, ...placeOf(parts, i, measure), own: parts[i][measure.key] }))
      })).sort((a, b) => b.next - a.next)
    };
  }

  // Whole percents only: the model is not better than that.
  const percent = chance => chance < .01 ? "under 1%" : `${Math.round(100 * chance)}%`;

  const api = { WEIGHTS, TEAMS, WEEKS, YOUNG, VETERAN, PRODUCES, PROFILE, why, features, chances, both, placeOf, league, percent };
  if (node) module.exports = api;
  else root.SCCTitleChance = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
