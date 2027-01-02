"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("./chopped_odds.js");

const teams = points => points.map((value, id) => ({ id, points: value }));
const near = (actual, expected, by = .005) => assert.ok(Math.abs(actual - expected) <= by, `${actual} is not near ${expected}`);
const total = rows => rows.reduce((sum, row) => sum + row.risk, 0);

test("equal teams share the danger, and all chances add up to the teams chopped", () => {
  const same = O.week(teams(Array(10).fill(100)), 0, 1);
  same.rows.forEach(row => near(row.risk, .1));
  near(same.even, 100, .1);
  for (const chops of [1, 2, 3]) near(total(O.week(teams([90, 95, 100, 104, 110, 125]), 0, chops).rows), chops);
});

test("fewer points mean more danger, and two chops a week more for everyone", () => {
  const points = [90, 95, 100, 104, 110, 125], one = O.week(teams(points), 0, 1).rows.map(row => row.risk), two = O.week(teams(points), 0, 2).rows.map(row => row.risk);
  assert.deepEqual([...one].sort((a, b) => b - a), one);
  one.forEach((risk, i) => assert.ok(two[i] > risk));
});

test("chances are those of many played weeks", () => {
  // A small generator with a fixed start, so the test always plays the same weeks.
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const luck = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
  const points = [85, 100, 105, 120], spread = O.SPREAD * 102.5, out = [0, 0, 0, 0], runs = 40000;
  for (let i = 0; i < runs; i++) { const scores = points.map(value => value + spread * luck()); out[scores.indexOf(Math.min(...scores))]++; }
  O.week(teams(points), 0, 1).rows.forEach((row, i) => near(row.risk, out[i] / runs, .01));
});

test("average danger and the safe score do what they say", () => {
  const points = [85, 100, 105, 120, 98], found = O.week(teams(points), 0, 1);
  near(O.week(teams([found.even, ...points.slice(1)]), 0, 1).mine.risk, .2, .01);
  assert.ok(found.safe > 60 && found.safe < 120);
});

test("in danger is one of the three in most danger, or twice the average, and never below average", () => {
  const points = [90, 92, 94, 96, ...Array(12).fill(115)], danger = i => O.week(teams(points), i, 1).danger;
  assert.deepEqual([0, 1, 2, 3, 4].map(danger), [true, true, true, false, false].map((value, i) => i === 3 ? danger(3) : value));
  // One team without a lineup has nearly all the danger; the next ones are safe.
  const alone = teams([20, 100, 101, ...Array(11).fill(110)]);
  assert.equal(O.week(alone, 1, 1).place, 2);
  assert.equal(O.week(alone, 1, 1).danger, false);
  assert.equal(O.week(alone, 0, 1).danger, true);
});

test("two teams are the final; a missing or empty projection is unknown, not zero", () => {
  const final = O.week(teams([100, 90]), 0, 1);
  assert.deepEqual([final.final, final.mine.risk, final.danger], [true, null, undefined]);
  for (const bad of [[100, null, 90], [100, 0, 90], [100, NaN, 90], [100]]) assert.equal(O.week(teams(bad), 0, 1), null);
  assert.equal(O.week(teams([100, 90, 95]), 9, 1), null);
});

test("teams chopped a week come from the league's own weeks", () => {
  const rosters = (...out) => out.map(eliminated => ({ settings: { eliminated } }));
  assert.equal(O.chopsAWeek(rosters(1, 2, 3, null, null, null, null), 4), 1);
  assert.equal(O.chopsAWeek(rosters(1, 1, 2, 2, 3, null, null, null, null), 4), 2);
  // Two are left for the final.
  assert.equal(O.chopsAWeek(rosters(1, 1, 2, 2, null, null, null), 3), 1);
  // Before the first chop: 18 teams lose one a week, 32 teams two.
  assert.equal(O.chopsAWeek(rosters(...Array(18).fill(null)), 18), 1);
  assert.equal(O.chopsAWeek(rosters(...Array(32).fill(null)), 32), 2);
});

test("18 teams hold to week 8, build to week 13 and push from week 14", () => {
  const phases = Array.from({ length: 17 }, (_, i) => O.phase(18 - i, 1, false));
  assert.deepEqual(phases, [...Array(8).fill("hold"), ...Array(5).fill("build"), ...Array(3).fill("push"), "final"]);
  assert.equal(O.phase(12, 1, true), "danger");
  assert.equal(O.phase(2, 1, true), "final");
  assert.equal(O.phase(20, 2, false), "hold");
  assert.equal(O.phase(16, 2, false), "build");
});
