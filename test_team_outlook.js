"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const outlook = require("./team_outlook.js");

const league = { roster_positions: ["QB", "RB", "WR", "TE", "SUPER_FLEX", "K", "BN", "BN", "TAXI"] };
let next = 0;
const player = (position, points, extra = {}) => ({
  id: `p${++next}`, name: `Player ${next}`, position, eligible: [position], points, value: 100, rating: 3, out: false, taxi: false, ...extra
});
// QB, RB, WR, TE and a second QB, all with the same points.
const roster = (points, extra) => ["QB", "RB", "WR", "TE", "QB"].map(position => player(position, points, extra));
const team = (rosterId, players, picks = 0) => ({ rosterId, players, picks });
const byId = result => new Map(result.teams.map(row => [row.rosterId, row]));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("points per game are the season's stats in the league's scoring, from three games", () => {
  const scoring = { rec: 1, rec_yd: .1, bonus_rec_te: .5, pass_int: -2 };
  close(outlook.pointsPerGame({ gp: 4, rec: 20, rec_yd: 200, bonus_rec_te: 20, pts_ppr: 999 }, scoring), 12.5);
  close(outlook.pointsPerGame({ gp: 4, pass_int: 2 }, scoring), -1);
  for (const [stats, rules] of [[undefined, scoring], [{ gp: 2, rec: 20 }, scoring], [{ rec: 20 }, scoring], [{ gp: 9, rec: 20 }, {}], [{ gp: 9, rec: 20 }, undefined]]) {
    assert.equal(outlook.pointsPerGame(stats, rules), null);
  }
});

test("parts are centered on the league average, kept within 0 and 100, and equal teams are all 50", () => {
  assert.deepEqual(outlook.parts([10, 10, 10, 10]), [50, 50, 50, 50]);
  const [low, high] = outlook.parts([10, 20]);
  close(low, 30); close(high, 70);
  const wide = outlook.parts([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1000]);
  assert.equal(wide.at(-1), 100);
  assert.deepEqual(outlook.ranks([5, 9, 5, 1]), [2, 1, 2, 4]);
  close(Object.values(outlook.WEIGHTS).reduce((a, b) => a + b, 0), 1);
});

test("identical teams share first place and score 50", () => {
  const result = outlook.evaluate({ league, teams: [1, 2, 3, 4].map(id => team(id, roster(10))) });
  assert.deepEqual(result.teams.map(row => [row.score, row.rank]), [[50, 1], [50, 1], [50, 1], [50, 1]]);
});

test("the score is the weighted parts, best team first, and picks count as value", () => {
  const result = outlook.evaluate({ league, teams: [team(1, roster(8)), team(2, roster(10)), team(3, roster(12)), team(4, roster(10), 5000)] });
  for (const row of result.teams) {
    assert.equal(row.score, Math.round(.45 * row.parts.lineup + .35 * row.parts.value + .1 * row.parts.depth + .1 * row.parts.prime));
  }
  const rows = byId(result);
  assert.equal(rows.get(4).ranks.value, 1);
  assert.equal(rows.get(3).ranks.lineup, 1);
  assert.deepEqual(result.teams.map(row => row.rank), [...result.teams.map(row => row.rank)].sort((a, b) => a - b));
});

test("an injured star counts at full strength, not today", () => {
  const hurt = [...roster(10), player("RB", 25, { out: true })];
  const row = byId(outlook.evaluate({ league, teams: [team(1, hurt), team(2, roster(11)), team(3, roster(9)), team(4, roster(8))] })).get(1);
  assert.deepEqual([row.ranks.lineup, row.ranks.full], [2, 1]);
  assert.equal(row.raw.full - row.raw.lineup, 15);
});

test("taxi players count for value and not for the lineup", () => {
  const stash = [...roster(10), player("WR", 30, { taxi: true, value: 900 })];
  const row = byId(outlook.evaluate({ league, teams: [team(1, stash), team(2, roster(11)), team(3, roster(12)), team(4, roster(13))] })).get(1);
  assert.deepEqual([row.raw.lineup, row.raw.full, row.ranks.value], [50, 50, 1]);
});

test("a player without points is left out and named only when valuable", () => {
  const unknown = [...roster(10), player("QB", null, { name: "Big Rookie", value: 400 }), player("WR", null, { value: 20 }), player("WR", null, { value: null })];
  const row = byId(outlook.evaluate({ league, teams: [team(1, unknown), team(2, roster(10)), team(3, roster(10)), team(4, roster(10))] })).get(1);
  assert.equal(row.raw.lineup, 50);
  assert.deepEqual(row.noPoints, ["Big Rookie"]);
});

test("prime weighs age ratings by value and skips unknown ages and prices", () => {
  const players = [player("QB", 10, { value: 300, rating: 5 }), player("RB", 10, { value: 100, rating: 1 }), player("WR", 10, { rating: null }), player("TE", 10, { value: null, rating: 0 })];
  const row = byId(outlook.evaluate({ league, teams: [team(1, players), team(2, roster(10)), team(3, roster(10)), team(4, roster(10))] })).get(1);
  assert.equal(row.raw.prime, 4);
});

test("depth is the share of the lineup kept when one starter is missing", () => {
  const deep = [...roster(10), ...roster(9)];
  const rows = byId(outlook.evaluate({ league, teams: [team(1, deep), team(2, roster(10)), team(3, roster(10)), team(4, roster(10))] }));
  close(rows.get(1).raw.depth, 1 - 1 / 50);
  close(rows.get(2).raw.depth, 1 - 10 / 50);
  assert.deepEqual([rows.get(1).ranks.depth, rows.get(2).ranks.depth], [1, 2]);
});

test("nothing to compare gives no outlook, and teams without players are left out", () => {
  const full = id => team(id, roster(10));
  assert.equal(outlook.evaluate({ league, teams: [full(1), full(2), full(3), team(4, [])] }), null);
  assert.equal(outlook.evaluate({ league, teams: [1, 2, 3, 4].map(id => team(id, roster(null))) }), null);
  assert.equal(outlook.evaluate({ league: {}, teams: [1, 2, 3, 4].map(full) }), null);
  assert.equal(outlook.evaluate({ league, teams: [full(1), full(2), full(3), full(4), team(5, [])] }).teams.length, 4);
});

test("a team whose whole lineup is hurt still gets a rank", () => {
  const rows = byId(outlook.evaluate({ league, teams: [team(1, roster(20, { out: true })), team(2, roster(10)), team(3, roster(10)), team(4, roster(10))] }));
  assert.deepEqual([rows.get(1).raw.lineup, rows.get(1).ranks.lineup, rows.get(1).ranks.full], [0, 4, 1]);
  assert.ok(Number.isInteger(rows.get(1).score));
});

test("superflex decides whether there is a score", () => {
  const teams = [team(1, roster(12)), team(2, roster(11)), team(3, roster(10)), team(4, roster(9))];
  const one = outlook.evaluate({ league: { roster_positions: ["QB", "RB", "WR", "TE", "FLEX"] }, teams });
  assert.equal(one.scored, false);
  assert.ok(one.teams.every(row => row.score === null && row.label === null));
  assert.deepEqual(one.teams.map(row => row.rosterId), [1, 2, 3, 4]);
  for (const slots of [["QB", "QB", "RB"], ["FLEX", "SUPER_FLEX", "SUPER_FLEX"], ["QB", "SUPER_FLEX"]]) assert.equal(outlook.isSuperflex(slots), true);
  assert.deepEqual(outlook.slotsOf({ roster_positions: ["QB", "K", "DEF", "LB", "IDP_FLEX", "FLEX", "BN", "TAXI", "IR"] }), ["QB", "FLEX"]);
});

test("position ranks use how many of each position the league starts, also with flex spots only", () => {
  const flex = { roster_positions: ["FLEX", "FLEX", "FLEX", "SUPER_FLEX", "SUPER_FLEX"] };
  const build = (id, wr) => team(id, [player("QB", 20), player("QB", 19), player("WR", wr), player("WR", wr), player("RB", 9), player("TE", 5)]);
  const result = outlook.evaluate({ league: flex, teams: [build(1, 14), build(2, 12), build(3, 13), build(4, 11)] });
  assert.deepEqual(result.starts, { QB: 2, RB: 1, WR: 2, TE: 1 });
  const rows = byId(result);
  assert.deepEqual([1, 2, 3, 4].map(id => rows.get(id).positions.WR), [1, 3, 2, 4]);
  assert.equal(rows.get(4).positions.QB, 1);
});

test("labels follow thirds of the league, first match wins", () => {
  const label = (lineup, full, value, score) => outlook.labelOf({ lineup, full, value, score }, 12);
  assert.equal(label(4, 4, 8, 4), "contending");
  assert.equal(label(9, 4, 1, 5), "contending");
  assert.equal(label(4, 4, 9, 6), "allIn");
  assert.equal(label(5, 5, 4, 10), "rising");
  assert.equal(label(5, 5, 5, 9), "rebuilding");
  assert.equal(label(5, 5, 5, 8), "middle");
  const ten = score => outlook.labelOf({ lineup: 4, full: 4, value: 5, score }, 10);
  assert.deepEqual([ten(6), ten(7)], ["middle", "rebuilding"]);
  for (const key of ["contending", "allIn", "rising", "rebuilding", "middle"]) assert.ok(outlook.LABELS[key]);
});

test("next year's picks are priced by estimated slot, other picks by round", () => {
  const slots = { season: 2027, points: Array.from({ length: 48 }, (_, i) => 480 - i * 10) };
  const price = (pick, teams = 12, prices = slots) => outlook.pickPoints({ season: "2027", round: 1, slotMax: pick.slot, ...pick }, teams, prices, 77);
  assert.equal(price({ slot: 1 }), 480);
  assert.equal(price({ slot: 12, round: 2 }), 250);
  assert.equal(price({ slot: 5, slotMax: 7 }), 430);
  // 2.01 of a 10-team league is the 11th pick.
  assert.equal(price({ slot: 1, round: 2 }, 10), 380);
  assert.equal(price({ slot: 12, round: 4 }), 10);
  for (const pick of [{ slot: null }, { slot: 1, season: "2028" }, { slot: 1, round: 5 }]) assert.equal(price(pick), 77);
  assert.equal(price({ slot: 1 }, 12, null), 77);
  assert.equal(price({ slot: 11, slotMax: 14, round: 4 }, 12), 77);
});

test("draft picks get their own rank, unless nobody has any or there is no score", () => {
  const teams = [team(1, roster(10), 100), team(2, roster(10), 900), team(3, roster(10)), team(4, roster(10), 100)];
  const result = outlook.evaluate({ league, teams }), rows = byId(result);
  assert.equal(result.hasPicks, true);
  assert.deepEqual([1, 2, 3, 4].map(id => rows.get(id).ranks.picks), [2, 1, 4, 2]);
  assert.equal(outlook.evaluate({ league, teams: teams.map(item => ({ ...item, picks: 0 })) }).hasPicks, false);
  assert.equal(outlook.evaluate({ league: { roster_positions: ["QB", "RB", "WR", "TE"] }, teams }).hasPicks, false);
});

test("the league at one position: ranked teams, who counts, who else, and how many more", () => {
  const mine = [...roster(10), player("QB", 9, { name: "Third" }), player("QB", 30, { name: "Hurt", out: true }), player("QB", null, { name: "New" }), player("QB", 2, { name: "Scrub", value: 0 }), player("QB", 1, { name: "Unpriced", value: null })];
  const result = outlook.evaluate({ league, teams: [
    { ...team(1, mine, 510), pickList: [{ name: "2028 4th", points: 0 }, { name: "2027 2.01", points: 110 }, { name: "2027 1.02", points: 400 }] },
    team(2, roster(12)), team(3, roster(11)), team(4, [player("RB", 10)])
  ] });
  const rows = outlook.leagueAt(result, "QB");
  assert.deepEqual(rows.map(row => [row.team.rosterId, row.rank]), [[2, 1], [3, 2], [1, 3], [4, 4]]);
  assert.deepEqual(rows[2].counted.map(p => p.points), [10, 10]);
  assert.deepEqual(rows[2].others.map(p => p.name), ["Hurt", "Third", "New"]);
  assert.equal(rows[2].more, 2);
  assert.deepEqual([rows[3].counted, rows[3].others, rows[3].more], [[], [], 0]);
  const [picks] = outlook.leagueAt(result, "PICK");
  assert.deepEqual([picks.team.rosterId, picks.counted.map(pick => pick.name), picks.more], [1, ["2027 1.02", "2027 2.01"], 1]);
});

test("next season keeps a share of the points by position and age", () => {
  const { nextSeason } = require("./team_outlook.js");
  assert.equal(nextSeason(20, "RB", 23.9), 18.2);
  assert.equal(nextSeason(20, "RB", 30), 11.6);
  assert.equal(nextSeason(10, "WR", 22), 9.9);
  assert.equal(nextSeason(10, "QB", 40), 6.5);
  assert.equal(nextSeason(10, "TE", null), 8);
  assert.equal(nextSeason(null, "TE", 25), null);
  assert.equal(nextSeason(9, "K", 30), 9);
});
