"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const trade = require("./trade_calculator.js");
const published = require("./player_market_values.json");
const market = require("./player_market_values.js");

const config = { level: 100, eliteBonus: .13, eliteRank: 24 };
const item = (key, value, overall = 100) => ({ key, value, overall });

test("sides add up in points above waiver level, so small pieces do not make a star", () => {
  const nickels = [1, 2, 3, 4].map(n => item(`n${n}`, 150));
  const result = trade.evaluate([[item("star", 600, 40)], nickels], config);
  assert.deepEqual(result.sides.map(side => side.total), [500, 200]);
  assert.deepEqual([result.diff, result.level, result.favors], [300, "lopsided", 1]);
});

test("a piece at or below waiver level adds nothing and costs nothing", () => {
  const total = (...values) => trade.side(values.map((value, i) => item(`x${i}`, value)), config).total;
  assert.deepEqual([total(300), total(300, 100), total(300, 50), total(50)], [200, 200, 200, 0]);
});

test("equal counts compare in full; an extra piece pays for its roster spot", () => {
  const sides = (a, b) => trade.evaluate([a.map((v, i) => item(`a${i}`, v)), b.map((v, i) => item(`b${i}`, v))], config);
  // 500 against 500 in full values.
  assert.deepEqual([sides([300, 200], [260, 240]).diff, sides([300, 200], [260, 240]).pct], [0, 0]);
  // 650 less one spot of 100, against 600.
  const uneven = sides([300, 200, 150], [400, 200]);
  assert.equal(uneven.diff, 50);
  assert.equal(uneven.pct, 50 / 600);
});

test("a top asset on one side only counts extra; on both sides it does not", () => {
  const one = trade.evaluate([[item("a", 500, 24)], [item("b", 500, 25)]], config);
  assert.deepEqual([one.sides[0].bonus, one.sides[0].total, one.sides[1].bonus, one.level, one.favors], [65, 465, 0, "leans", 1]);
  const both = trade.evaluate([[item("a", 500, 1)], [item("b", 500, 2)]], config);
  assert.deepEqual([both.sides[0].bonus, both.sides[1].bonus, both.level, both.favors], [0, 0, "fair", null]);
});

test("verdict limits use full values; an empty side and a missing value have no verdict", () => {
  const level = (a, b) => trade.evaluate([[item("a", a)], [item("b", b)]], config).level;
  assert.deepEqual([level(200, 180), level(200, 178), level(200, 150), level(200, 148)], ["fair", "leans", "leans", "lopsided"]);
  // 30 points against 14 is a small gap between two small pieces.
  assert.equal(level(130, 118), "fair");
  assert.equal(trade.evaluate([[item("a", 5)], []], config).level, "empty");
  const missing = trade.evaluate([[item("a", 300)], [item("b", 300), item("c", null)]], config);
  assert.deepEqual([missing.level, missing.favors, missing.sides[1].missing], ["incomplete", null, 1]);
});

test("suggestions come from the short side and bring the trade into the fair range", () => {
  const sends = [[item("a", 600)], [item("b", 300)]];
  const pool = [item("a", 600), item("b", 300), item("c", 400), item("d", 390), item("e", 620), item("f", 20), item("g", null)];
  const found = trade.suggestions(sends, pool, config);
  assert.equal(found.short, 1);
  assert.ok(found.moves.length);
  for (const move of found.moves) {
    const after = trade.evaluate([sends[0], move.next], config);
    assert.deepEqual([after.level, after.diff], ["fair", move.diff]);
    assert.ok(!["a", "b", "f", "g"].includes(move.add.key));
  }
  assert.ok(found.moves.some(move => move.kind === "swap" && move.add.key === "e" && move.drop.key === "b"));
  assert.equal(trade.suggestions([[item("a", 600)], [item("b", 590)]], pool, config), null);
});

test("when no single move works, two added pieces are offered", () => {
  const sends = [[item("a", 900, 100)], [item("b", 300)]];
  const pool = [item("c", 420), item("d", 400), item("e", 60)];
  const found = trade.suggestions(sends, pool, config);
  assert.deepEqual(found.moves.map(move => [move.kind, move.add.key, move.also.key]), [["pair", "c", "d"]]);
  assert.equal(trade.evaluate([sends[0], found.moves[0].next], config).level, "fair");
  assert.deepEqual(trade.suggestions(sends, [item("e", 60)], config).moves, []);
});

test("pick ids follow the slot, and an unknown slot is a middle pick", () => {
  const byId = new Map(["2027 R1 early", "2027 R1 mid", "2027 R1 late", "2028 R1"].map(id => [id, {}]));
  const id = (pick) => trade.pickAsset(pick, 12, byId).id;
  assert.deepEqual([1, 4, 5, 8, 9, 12].map(slot => id({ season: "2027", round: 1, slot, slotMax: slot })),
    ["2027 R1 early", "2027 R1 early", "2027 R1 mid", "2027 R1 mid", "2027 R1 late", "2027 R1 late"]);
  assert.equal(id({ season: "2027", round: 1, slot: null }), "2027 R1 mid");
  assert.equal(id({ season: "2028", round: 1, slot: null }), "2028 R1");
  assert.equal(id({ season: "2027", round: 6, slot: 1 }), "2027 R5");
});

const league = { season: "2026", status: "in_season", roster_positions: ["QB", "RB", "FLEX", "BN"], settings: { draft_rounds: 2, playoff_teams: 2 } };
const rosters = [1, 2, 3, 4].map(n => ({ roster_id: n, settings: { wins: 4 - n, losses: n, ties: 0, fpts: 100 - n, ppts: 100 - n } }));

test("a roster's picks cover three drafts and follow trades", () => {
  const traded = [{ season: "2029", round: 1, roster_id: 2, owner_id: 1 }, { season: "2027", round: 2, roster_id: 1, owner_id: 3 }];
  const rows = trade.rosterPicks({ league, rosters, winners: [], traded, drafts: [], rosterId: 1, usernames: new Map([[2, "bo"]]) });
  assert.deepEqual(rows.map(row => `${row.season}:${row.round}:${row.originalRosterId}`).sort(),
    ["2027:1:1", "2028:1:1", "2028:2:1", "2029:1:1", "2029:1:2", "2029:2:1"]);
  assert.equal(rows.find(row => row.season === "2029" && row.originalRosterId === 2).from, "bo");
});

test("lineup impact compares best lineups and counts who must be cut", () => {
  const points = { q: 20, r1: 15, r2: 10, w: 8, x: 12, y: 11, z: null };
  const player = id => ({ eligible: [id === "q" ? "QB" : id.startsWith("r") ? "RB" : "WR"], points: points[id] });
  const roster = { players: ["q", "r1", "r2", "w", "t"], taxi: ["t"] };
  const result = trade.lineupImpact({ league, roster, sends: ["r2"], gets: ["x", "y", "z"], player });
  assert.deepEqual([result.before, result.after, result.starts, result.benched], [45, 47, ["x"], ["r2"]]);
  assert.equal(result.cuts, 2);
  assert.deepEqual(result.unknown, ["z"]);
  assert.equal(trade.lineupImpact({ league, roster: { players: [] }, sends: [], gets: [], player }), null);
});

test("the published values carry the calculator's settings", () => {
  for (const period of published.periods) {
    const found = trade.settings(published, period);
    assert.ok(found && found.level > 0 && found.level < 300, `${period.days} days`);
  }
  assert.equal(trade.settings({ periods: [] }, { days: 28 }), null);
  assert.ok(market.validValues(published));
});
