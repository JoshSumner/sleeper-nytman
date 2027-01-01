"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { SAME_SCORE, rostersAfter, outlookAfter, ownerAfter, shift, chanceShift } = require("./trade_season.js");
const forecast = require("./season_forecast.js");

test("players change teams, everybody else stays, and the order of teams too", () => {
  const ids = [3, 1, 2], lists = [["c"], ["a", "b", 7], ["d", "e"]];
  assert.deepEqual(rostersAfter(ids, lists, [1, 2], [["a", "7"], ["e"]]), [["c"], ["b", "e"], ["d", "a", "7"]]);
  assert.deepEqual(rostersAfter(ids, lists, [2, 1], [["e"], ["a"]]), [["c"], ["b", "7", "e"], ["d", "a"]]);
  assert.deepEqual(lists, [["c"], ["a", "b", 7], ["d", "e"]]);
  // Picks alone move nobody, and nobody is there twice.
  assert.deepEqual(rostersAfter(ids, lists, [1, 2], [[], []]), [["c"], ["a", "b", "7"], ["d", "e"]]);
  assert.deepEqual(rostersAfter([1, 2], [["a"], ["a", "b"]], [1, 2], [[], ["a"]]), [["a"], ["b"]]);
});

test("next season's teams get the players and the picks with their price", () => {
  const pick = (key, points) => ({ key, points });
  const rated = [
    { rosterId: 1, players: [{ id: "a", taxi: false }, { id: "b", taxi: false }], pickList: [pick("pick:2027:1:1", 300), pick("pick:2027:2:1", 100)], raw: { picks: 400 } },
    { rosterId: 2, players: [{ id: "c", taxi: true }], pickList: [pick("pick:2027:1:2", 450)], raw: { picks: 450 } },
    { rosterId: 3, players: [{ id: "d", taxi: true }], pickList: [], raw: { picks: 0 } }
  ];
  const after = outlookAfter(rated, [1, 2], [["a"], ["c"]], [["pick:2027:1:1"], ["pick:2027:1:2"]]);
  assert.deepEqual(after.map(team => [team.rosterId, team.players.map(p => p.id), team.picks]), [[1, ["b", "c"], 550], [2, ["a"], 300], [3, ["d"], 0]]);
  // From a taxi squad to a roster spot; nobody else leaves his.
  assert.equal(after[0].players[1].taxi, false);
  assert.equal(after[2].players[0].taxi, true);
  assert.equal(rated[1].players[0].taxi, true);
});

test("who has a pick once the trade is made", () => {
  const picks = [["pick:2027:1:1"], ["pick:2027:1:3"]];
  assert.equal(ownerAfter("pick:2027:1:1", 1, [1, 2], picks), 2);
  assert.equal(ownerAfter("pick:2027:1:3", 2, [1, 2], picks), 1);
  assert.equal(ownerAfter("pick:2027:1:2", 4, [1, 2], picks), 4);
});

test("better or worse, and a chance that hardly moves is the same", () => {
  assert.deepEqual([shift(5, 6), shift(6, 5), shift(5, 5), shift(5, 3, true), shift(3, 5, true)], [1, -1, 0, 1, -1]);
  assert.deepEqual([chanceShift(.5, .509), chanceShift(.5, .52), chanceShift(.5, .48), chanceShift(.999, 1)], [0, 1, -1, 0]);
  assert.deepEqual([chanceShift(50, 51, SAME_SCORE), chanceShift(50, 49, SAME_SCORE), chanceShift(50, 52, SAME_SCORE), chanceShift(50, 48, SAME_SCORE)], [0, 0, 1, -1]);
});

test("the same season with and without a trade: only the trade makes the difference", () => {
  const ids = [1, 2, 3, 4], scoring = { rec: 1 };
  const league = { scoring_settings: scoring, roster_positions: ["WR", "WR"], settings: { playoff_teams: 2, playoff_week_start: 7 } };
  const rosters = ids.map(id => ({ roster_id: id, players: [`${id}a`, `${id}b`, `${id}c`] }));
  const projections = Object.fromEntries(ids.flatMap(id => [["a", 20], ["b", 10], ["c", 9]].map(([k, points]) => [`${id}${k}`, { gp: 17, rec: 17 * points }])));
  const season = forecast.read({ league, rosters, weeks: Array.from({ length: 6 }, () => []), completed: 0, projections, player: () => ["WR"], rule: null });
  const real = forecast.forecast(season, 0), lists = season.rosterAt(0), of = (result, id) => result.teams.find(team => team.rosterId === id);
  assert.deepEqual(forecast.forecast(season, 0, { players: rostersAfter(season.ids, lists, [1, 2], [[], []]) }), real);
  // 1 gets a star for a bench player.
  const after = forecast.forecast(season, 0, { players: rostersAfter(season.ids, lists, [1, 2], [["1c"], ["2a"]]) });
  assert.ok(of(after, 1).chance > of(real, 1).chance + .2);
  assert.ok(of(after, 2).chance < of(real, 2).chance - .2);
  assert.ok(of(after, 2).slot < of(real, 2).slot && of(after, 1).slot > of(real, 1).slot);
});
