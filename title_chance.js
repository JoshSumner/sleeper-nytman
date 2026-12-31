/*
 * Title chance (TITLE-PROFILE.1, expected points since TITLE-PROFILE.2)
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
 *     expected 2.3, 3.9, 5.5, 7.6, 10.9, 20.3% and won 1.5, 3.3, 5.7, 7.7, 11.8, 20.7%.
 *   The season after, 2025 (657 leagues):
 *     expected 3.1, 5.0, 6.5, 8.3, 10.7, 17.0% and won 2.2, 4.2, 5.8, 9.1, 11.6, 17.7%.
 * Points are what each player should score at his age (SCCTeamOutlook.nextSeason). That
 * was better than last season's points with the age of the team in all five tests (by
 * 2 to 6 standard errors), also with an age table from the seasons before 2025 only.
 * What a trade does was measured on its own, with the 8,538 trades that 809 leagues made
 * in the 2025 offseason. It is not the same as being a better team: a pick did nothing
 * for the next title, the points of the season after counted 60% and picks 20% of what
 * they count above, and very large jumps came out smaller. nextTraded, afterTraded and
 * MOST have that. Teams whose trades raise their chance by five points or more that way
 * (345 for the next title, 76 for the one after) went from 11.1 to 19.2% and won 20.3%,
 * and from 13.3 to 21.0% and won 23.2%. These weights were chosen on the same trades,
 * so check them again with the trades of 2026.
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
  const outlooks = () => node ? require("./team_outlook.js") : root.SCCTeamOutlook;

  // points: the best lineup by last season's points per game, everyone healthy.
  // expected and expectedAfter: the same by the points expected in the next season and
  // the one after. value: market points of all players. picks: market points.
  // drafted: once the rookies are on the teams, from 2,891 leagues in Week 1; expected
  // 1.6, 3.1, 4.9, 7.3, 11.1, 22.9% in 2026 and won 0.7, 2.7, 4.9, 8.3, 12.5, 21.7%.
  const WEIGHTS = {
    next: { expected: .583, value: .281, picks: .154 },
    after: { expectedAfter: .627, value: .03, picks: .404 },
    drafted: { points: .501, value: .499 },
    nextTraded: { expected: .583, value: .281 },
    afterTraded: { expectedAfter: .39, value: .03, picks: .08 }
  };
  const SPREAD = { picks: 60 };   // market points; a smaller spread in a league counts as this
  const MOST = 1.5;               // trades change the log of the odds by less than this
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

  // Every team's chance, 0 to 1; together 1.
  function chances(teams, weights) {
    const scores = teams.map(() => 0);
    for (const [key, weight] of Object.entries(weights)) {
      const mean = sum(teams.map(team => team[key])) / teams.length, spread = Math.sqrt(sum(teams.map(team => (team[key] - mean) ** 2)) / teams.length);
      if (spread > 1e-9) teams.forEach((team, i) => { scores[i] += weight * (team[key] - mean) / spread; });
    }
    const top = Math.max(...scores), odds = scores.map(score => Math.exp(score - top)), all = sum(odds);
    return odds.map(n => n / all);
  }

  const spreadOf = (teams, key) => {
    const mean = sum(teams.map(team => team[key])) / teams.length;
    return Math.max(Math.sqrt(sum(teams.map(team => (team[key] - mean) ** 2)) / teams.length), SPREAD[key] || 1e-9);
  };

  // The weights that count when a team changes by trades, per point of each part.
  function slopes(teams, drafted) {
    const per = weights => Object.fromEntries(Object.entries(weights).map(([key, weight]) => [key, weight / spreadOf(teams, key)]));
    return { next: per(drafted ? WEIGHTS.drafted : WEIGHTS.nextTraded), after: per(WEIGHTS.afterTraded) };
  }

  // Chances after trades. before and now: features() of all teams in the same order;
  // odds: the chances before; per: slopes() of the teams before.
  function traded(before, now, odds, per) {
    const effect = i => sum(Object.entries(per).map(([key, slope]) => slope * (now[i][key] - before[i][key])));
    const raw = odds.map((chance, i) => chance * Math.exp(MOST * Math.tanh(effect(i) / MOST)));
    const all = sum(raw);
    return raw.map(n => n / all);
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

  const api = { WEIGHTS, TEAMS, WEEKS, YOUNG, VETERAN, PRODUCES, PROFILE, why, expected, lineup, features, chances, slopes, traded, both, placeOf, league, percent };
  if (node) module.exports = api;
  else root.SCCTitleChance = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
