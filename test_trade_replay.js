"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const replay = require("./trade_replay.js");

const POSITION = { q1: "QB", q2: "QB", q3: "QB", q4: "QB", r1: "RB", r2: "RB", r3: "RB", r4: "RB", r5: "RB", w1: "WR" };
const row = (roster_id, matchup_id, scored, starters) => ({ roster_id, matchup_id, players: Object.keys(scored), starters, players_points: scored,
  points: starters.reduce((sum, id) => sum + (scored[id] || 0), 0) });
// Week 4 is the one that is looked at; weeks 1 to 3 give everybody an average.
const early = week => [row(1, 1, { q1: 20, r1: 10, r5: 9 }, ["q1", "r1"]), row(2, 1, { q2: 18, r2: 14 }, ["q2", "r2"]), row(3, 2, { q3: 15, r3: 5 }, ["q3", "r3"]), row(4, 2, { q4: 10, r4: 4 }, ["q4", "r4"])];
const fourth = [row(1, 1, { q1: 20, r1: 2, r5: 30 }, ["q1", "r1"]), row(2, 1, { q2: 18, r2: 25 }, ["q2", "r2"]), row(3, 2, { q3: 15, r3: 5 }, ["q3", "r3"]), row(4, 2, { q4: 10, r4: 10 }, ["q4", "r4"])];
const season = (more = {}, settings = {}) => replay.season({ league: { season: "2026", roster_positions: ["QB", "RB", "BN"], settings: { playoff_week_start: 15, playoff_teams: 2, ...settings } },
  weeks: { 1: early(), 2: early(), 3: early(), 4: fourth }, letters: Object.fromEntries(Object.keys(POSITION).map(id => [id, "AAAA"])), eligible: id => [POSITION[id]], last: 4, ...more });

test("an open spot goes to the best player so far, not to the one who then scored most", () => {
  const now = season();
  // Without r1, his bench player r5 (9 a game) plays, whatever he scored.
  assert.deepEqual(now.week(4, 1, new Set(["r1"])), { points: 22, without: 50, max: 0 });
  // With r2 (14 a game) back, he starts before r5.
  assert.equal(now.week(4, 1, new Set(["r1"]), ["r2"]).without, 45);
  // A real starter keeps his spot, also when somebody on the bench is better.
  assert.equal(now.week(4, 1, new Set(["r5"])).without, 22);
  assert.equal(now.week(4, 9), null);
});

test("who could not play is not put into the lineup, and a player without a letter neither", () => {
  for (const letter of ["I", "U", "O", "B", "R", "N", "P", "L", "?"]) {
    const letters = Object.fromEntries(Object.keys(POSITION).map(id => [id, id === "r2" ? `AAA${letter}` : "AAAA"]));
    assert.equal(season({ letters }).week(4, 1, new Set(["r1"]), ["r2"]).without, 50, letter);
  }
  const unknown = Object.fromEntries(Object.keys(POSITION).filter(id => id !== "r2").map(id => [id, "AAAA"]));
  assert.equal(season({ letters: unknown }).week(4, 1, new Set(["r1"]), ["r2"]).without, 50);
});

test("questionable counts as healthy only with a point", () => {
  const now = season({ letters: { r1: "AAAQ", r2: "AAAQ" } });
  assert.equal(now.healthy("r1", 4, { players_points: { r1: 2 } }), true);
  assert.equal(now.healthy("r1", 4, { players_points: { r1: 0 } }), false);
  assert.equal(now.able("r1", 4), true);
});

test("the average is this league's points before the week; last season's counts below three games", () => {
  const now = season({ before: { r1: 17, w1: 12 } });
  assert.equal(now.average("r1", 4), 10);
  assert.equal(now.average("r1", 3), 17);
  assert.equal(now.average("r2", 3), 14, "no last season: two games have to do");
  assert.equal(now.average("w1", 4), 12);
  assert.equal(now.average("nobody", 4), 0);
});

test("best ball takes the best scores, as Sleeper does", () => {
  const now = season({}, { best_ball: 1 });
  assert.equal(now.week(4, 1, new Set(["r5"])).without, 22 - 30 + 2);
  assert.equal(now.week(4, 1, new Set(["r1"]), ["r2"]).without, 22);
});

test("wins, ties and median games", () => {
  const plain = season(), median = season({}, { league_average_match: 1 });
  assert.deepEqual(plain.wins(4, { 1: 22, 2: 43, 3: 20, 4: 20 }), { 1: 0, 2: 1, 3: .5, 4: .5 });
  assert.deepEqual(median.wins(4, { 1: 22, 2: 43, 3: 20, 4: 19 }), { 1: 1, 2: 2, 3: 1, 4: 0 });
  assert.equal(plain.gamesAWeek, 1);
  assert.equal(median.gamesAWeek, 2);
});

test("playoff games: one week, two for the final, or two each", () => {
  const bracket = [{ r: 1, t1: 1, t2: 4, w: 1, l: 4 }, { r: 2, t1: 1, t2: 2, p: 1, w: 2, l: 1 }, { r: 2, t1: 3, t2: 4, p: 3, w: 3, l: 4 }, { r: 2, t1: 1, t2: 3, p: 5 }];
  const weeks = kind => season({ bracket }, { playoff_round_type: kind }).games(1).map(game => game.weeks);
  assert.deepEqual([0, 1, 2].map(weeks), [[[15], [16]], [[15], [16, 17]], [[15, 16], [17, 18]]]);
  const games = season({ bracket }).games(1);
  assert.deepEqual(games.map(game => [game.rival, game.won, game.done]), [[4, true, true], [2, false, true]]);
  assert.deepEqual([1, 2, 3, 4, 9].map(season({ bracket }).finish), ["2nd", "1st", "3rd", "", ""]);
  const last = (settings, rounds = 3) => replay.lastLeg({ settings }, [{ r: rounds }]);
  assert.deepEqual([last({ playoff_week_start: 15 }), last({ playoff_week_start: 16 }), last({ playoff_week_start: 14, playoff_round_type: 2 }), last({ playoff_week_start: 14 })], [17, 18, 18, 17]);
});

test("the draft spot: teams outside the playoffs by Max PF, the lowest first", () => {
  const team = (roster_id, wins, fpts, ppts) => ({ roster_id, settings: { wins, losses: 14 - wins, fpts, ppts } });
  const now = season({ rosters: [team(1, 5, 1500, 1900), team(2, 10, 1800, 2100), team(3, 9, 1700, 2000), team(4, 4, 1400, 1950)] });
  assert.deepEqual([1, 2, 3, 4].map(id => now.spot(id)), [1, 4, 3, 2]);
  // With 60 more at most, team 1 would pick second; with five more wins it would be in the playoffs.
  assert.equal(now.spot(1, { max: { 1: 60 } }), 2);
  assert.equal(now.spot(1, { wins: { 1: 5 } }), 3);
  assert.equal(season({ rosters: [{ roster_id: 1, settings: { wins: 3 } }] }).spot(1), null);
});

test("how much the best possible score changes", () => {
  assert.equal(season().week(4, 1, new Set(["r5"])).max, 28);
});
