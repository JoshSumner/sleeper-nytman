"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("./season_forecast.js");

const sum = list => list.reduce((a, b) => a + b, 0);
const TEAMS = 6, GAMES = 4;
const SLOTS = ["QB", "RB"];

// Team 1 is the strongest on paper and team 6 the weakest.
function fixture({ teams = TEAMS, played = 0, settings = {}, posted = GAMES, score = id => 100 - id * 5, ...rest } = {}) {
  const ids = Array.from({ length: teams }, (_, i) => i + 1);
  const league = { season: "2026", roster_positions: [...SLOTS, "BN"], scoring_settings: { rec: 1 },
    settings: { playoff_week_start: GAMES + 1, playoff_teams: 2, start_week: 1, ...settings } };
  const players = id => [`q${id}`, `r${id}`];
  const projections = Object.fromEntries(ids.flatMap(id => players(id).map(player => [player, { gp: 17, rec: 17 * (22 - id) }])));
  const pairs = week => { const rest = ids.slice(1), turn = [...rest.slice(week), ...rest.slice(0, week)], all = [ids[0], ...turn];
    return all.slice(0, teams >> 1).map((id, i) => [id, all[teams - 1 - i]]); };
  const weeks = Array.from({ length: GAMES }, (_, week) => week >= posted ? [] : ids.map(id => {
    const over = week < played, points = over ? score(id, week) : 0;
    return { roster_id: id, matchup_id: 1 + pairs(week).findIndex(pair => pair.includes(id)) || null, players: players(id), points,
      players_points: Object.fromEntries(players(id).map(player => [player, over ? points / 2 : 0])) };
  }));
  return F.read({ league, rosters: ids.map(id => ({ roster_id: id, players: players(id) })), weeks, completed: played, projections, player: id => [id[0] === "q" ? "QB" : "RB"], ...rest });
}
const of = (result, id) => result.teams.find(team => team.rosterId === id);

test("before Week 1 the forecast follows projections, and adds up", () => {
  const result = F.forecast(fixture(), 0);
  assert.equal(result.left, GAMES);
  assert.deepEqual(result.teams.map(team => team.place), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(result.teams.map(team => team.rosterId), [1, 2, 3, 4, 5, 6]);
  assert.ok(Math.abs(sum(result.teams.map(team => team.chance)) - 2) < 1e-9);
  assert.ok(Math.abs(sum(result.teams.map(team => team.wins)) - GAMES * TEAMS / 2) < 1e-9);
  assert.ok(Math.abs(sum(result.teams.map(team => team.slot)) - 21) < 1e-9);
  assert.ok(Math.abs(sum(result.teams.map(team => team.top3)) - 3) < 1e-9);
  assert.ok(of(result, 1).slot > of(result, 6).slot && of(result, 6).top3 > of(result, 1).top3);
  for (const team of result.teams) assert.ok(team.low <= team.wins && team.wins <= team.high);
});

test("the same week always gives the same numbers", () => {
  assert.deepEqual(F.forecast(fixture({ played: 2 }), 2), F.forecast(fixture({ played: 2 }), 2));
});

test("the range narrows and the record counts as weeks are played", () => {
  const season = fixture({ played: 3 }), width = week => sum(F.forecast(season, week).teams.map(team => team.high - team.low));
  assert.ok(width(3) < width(0));
  // Team 1 won all three, so it can't end below three wins.
  assert.ok(of(F.forecast(season, 3), 1).low >= 3);
});

test("a finished season is certain: wins, then points scored", () => {
  const result = F.forecast(fixture({ played: GAMES }), GAMES, { runs: 1 });
  assert.equal(result.left, 0);
  assert.deepEqual(result.teams.map(team => team.chance), [1, 1, 0, 0, 0, 0]);
  assert.equal(of(result, 1).wins, GAMES);
  // Lowest Max PF of the teams that miss picks first; the best record last.
  assert.deepEqual([6, 5, 4, 3, 2, 1].map(id => of(result, id).slot), [1, 2, 3, 4, 5, 6]);
});

test("equal strength gives equal chances", () => {
  const same = Object.fromEntries([1, 2, 3, 4, 5, 6].flatMap(id => [[`q${id}`, { gp: 17, rec: 170 }], [`r${id}`, { gp: 17, rec: 170 }]]));
  for (const team of F.forecast(fixture({ projections: same }), 0).teams) assert.ok(Math.abs(team.chance - 1 / 3) < .05, String(team.chance));
});

test("league median: a second win a week, ties count half", () => {
  assert.deepEqual(F.weekWins([10, 20, 30, 40], [1, 0, 3, 2], false), [0, 1, 0, 1]);
  assert.deepEqual(F.weekWins([10, 20, 30, 40], [1, 0, 3, 2], true), [0, 1, 1, 2]);
  assert.deepEqual(F.weekWins([10, 10, 30, 20], [1, 0, 3, 2], false), [.5, .5, 1, 0]);
  // A bye wins nothing against an opponent.
  assert.deepEqual(F.weekWins([10, 20, 30], [1, 0, -1], false), [0, 1, 0]);
  const result = F.forecast(fixture({ settings: { league_average_match: 1 } }), 0);
  assert.equal(result.games, GAMES * 2);
  assert.ok(Math.abs(sum(result.teams.map(team => team.wins)) - GAMES * TEAMS) < 1e-9);
});

test("opponents that are not posted are drawn at random, and it says so", () => {
  const known = F.forecast(fixture(), 0), open = F.forecast(fixture({ posted: 0 }), 0);
  assert.equal(known.random, false);
  assert.equal(open.random, true);
  assert.ok(Math.abs(sum(open.teams.map(team => team.wins)) - GAMES * TEAMS / 2) < 1e-9);
  // An odd number of teams leaves one without a game each week.
  const odd = F.forecast(fixture({ teams: 7, posted: 0 }), 0);
  assert.ok(Math.abs(sum(odd.teams.map(team => team.wins)) - GAMES * 3) < 1e-9);
  assert.equal(F.forecast(fixture({ played: 2, posted: 2 }), 2).random, true);
});

test("real scores outweigh projections late, not early", () => {
  // Weakest on paper scores the most.
  const season = fixture({ played: 3, score: id => 70 + id * 5 });
  assert.ok(of(F.forecast(season, 3), 6).chance > of(F.forecast(season, 0), 6).chance + .3);
  const early = F.weightsAt(1), late = F.weightsAt(11);
  assert.ok(early.score[2] > early.score[0] + early.score[1]);
  assert.ok(late.score[2] < late.score[0] + late.score[1]);
  assert.deepEqual(F.weightsAt(14), F.WEIGHTS.at(-1));
  const between = F.weightsAt(4).score[0];
  assert.ok(between > F.weightsAt(3).score[0] && between < F.weightsAt(5).score[0]);
});

test("other rosters can be tried, to judge a trade later", () => {
  const season = fixture(), swapped = season.rosterAt(0);
  [swapped[0], swapped[5]] = [swapped[5], swapped[0]];
  assert.ok(of(F.forecast(season, 0, { players: swapped }), 6).chance > of(F.forecast(season, 0), 6).chance + .3);
});

test("a season without projections yet: by expected points, less sure, null is unknown", () => {
  const ids = [1, 2, 3, 4, 5, 6], league = { season: "2026", roster_positions: [...SLOTS, "BN"], scoring_settings: { rec: 1 }, settings: { playoff_week_start: GAMES + 1, playoff_teams: 2 } };
  const rosters = ids.map(id => ({ roster_id: id, players: [`q${id}`, `r${id}`, `x${id}`] })), player = id => [id[0] === "q" ? "QB" : "RB"];
  const early = (points, over = {}) => F.early({ league: { ...league, ...over }, rosters, points, player });
  const season = early(id => id[0] === "x" ? null : 22 - Number(id[1])), result = F.forecast(season, 0);
  assert.equal(result.left, GAMES);
  assert.equal(result.random, true);
  assert.deepEqual(result.teams.map(team => team.rosterId), ids);
  assert.ok(Math.abs(sum(result.teams.map(team => team.slot)) - 21) < 1e-9);
  // The same lineups with real projections are surer about the best team.
  const sure = F.forecast({ ...season, weights: undefined, unsure: undefined }, 0);
  assert.ok(of(result, 1).chance < of(sure, 1).chance && of(result, 1).chance > 1 / 3);
  // A trade moves the spot of the 1st, for both.
  const after = F.forecast(season, 0, { players: ids.map(id => id === 1 ? ["q6", "r6"] : id === 6 ? ["q1", "r1"] : [`q${id}`, `r${id}`]) });
  assert.ok(of(after, 1).slot < of(result, 1).slot && of(after, 6).slot > of(result, 6).slot);
  assert.ok(early(() => 10, { settings: { playoff_week_start: GAMES + 1, playoff_teams: 0 } }).error);
});

test("no forecast: no playoffs, late start, unfilled rosters, a finished week without scores", () => {
  assert.equal(fixture({ settings: { playoff_week_start: 0 } }).error, "playoffs");
  assert.equal(fixture({ settings: { playoff_teams: 0 } }).error, "playoffs");
  assert.equal(fixture({ settings: { start_week: 5 } }).error, "start");
  assert.equal(fixture({ rosters: [1, 2, 3, 4, 5, 6].map(id => ({ roster_id: id, players: id === 3 ? [] : [`q${id}`, `r${id}`] })) }).error, "rosters");
  assert.equal(fixture({ played: 3, score: (id, week) => week === 1 ? 0 : 50 + id }).error, "weeks");
  // The season has started by the calendar, but nobody has played yet.
  assert.equal(fixture({ played: 1, score: () => 0 }).played, 0);
});

test("a projection file counts only with real projections in it", () => {
  const file = count => Object.fromEntries(Array.from({ length: count }, (_, i) => [i, { pts_ppr: 100 }]));
  assert.equal(F.validProjections(file(100)), true);
  assert.equal(F.validProjections(file(99)), false);
  assert.equal(F.validProjections({ 1: { adp_ppr: 3 } }), false);
  assert.equal(F.validProjections(null), false);
});

// Four of six teams fit; ids are in order of record, points as given.
const ended = (points, inside, { wins = [9, 8, 7, 6, 5], size = 4 } = {}) => ({
  league: { settings: { playoff_teams: size } },
  rosters: points.map((fpts, i) => ({ roster_id: i + 1, settings: { wins: wins[i], losses: 14 - wins[i], ties: 0, fpts, fpts_decimal: 0 } })),
  winners: [{ r: 1, m: 1, t1: inside[0], t2: inside[3] }, { r: 1, m: 2, t1: inside[1], t2: inside[2] }]
});

test("the last playoff spot: by record, by points, or unknown", () => {
  assert.equal(F.lastSpot(ended([1500, 1400, 1300, 1000, 1200], [1, 2, 3, 4])), "standings");
  assert.equal(F.lastSpot(ended([1500, 1400, 1300, 1000, 1200], [1, 2, 3, 5])), "points");
  // The next best record also scored the most: this season can't tell.
  assert.equal(F.lastSpot(ended([1500, 1400, 1300, 1250, 1200], [1, 2, 3, 4])), null);
  // Something else happened.
  assert.equal(F.lastSpot(ended([1500, 1400, 1300, 1000, 1200], [1, 2, 4, 5])), null);
  assert.equal(F.lastSpot({ ...ended([1500, 1400, 1300, 1000, 1200], [1, 2, 3, 4]), winners: null }), null);
  assert.equal(F.lastSpot({ ...ended([1500, 1400, 1300, 1000, 1200], [1, 2, 3, 4]), winners: [] }), null);
});

test("with the points rule the highest scorer left over gets the last spot", () => {
  // Team 6 scores the most but loses to everybody by the draw of its weeks.
  const score = (id, week) => id === 6 ? [400, 10, 10, 10][week] : 90 - id * 5 + (week === 0 ? 0 : 5);
  const plain = F.forecast(fixture({ played: GAMES, score }), GAMES, { runs: 1 });
  const rule = F.forecast(fixture({ played: GAMES, score, rule: "points" }), GAMES, { runs: 1 });
  assert.ok(of(plain, 6).place > 2);
  assert.equal(of(plain, 6).chance, 0);
  assert.equal(of(rule, 6).chance, 1);
  assert.equal(of(rule, 6).place, of(plain, 6).place);
  assert.equal(sum(rule.teams.map(team => team.chance)), 2);
  assert.equal(sum(rule.teams.map(team => team.slot)), 21);
  const early = fixture({ rule: "points" });
  assert.ok(Math.abs(sum(F.forecast(early, 0).teams.map(team => team.chance)) - 2) < 1e-9);
});

test("biggest swing, and never certain while games remain", () => {
  assert.deepEqual(F.swing([.5, .6, .2, .3]), { week: 2, from: .6, to: .2 });
  assert.equal(F.swing([.5, .55, .5]), null);
  assert.equal(F.swing([.5]), null);
  assert.deepEqual([0, .004, .01, .5, .99, .996, 1].map(n => F.percent(n)), ["under 1%", "under 1%", "1%", "50%", "99%", "over 99%", "over 99%"]);
  assert.deepEqual([0, 1].map(n => F.percent(n, true)), ["<1%", ">99%"]);
});
