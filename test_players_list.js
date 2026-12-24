"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("./players_list.js");

const row = (id, name, position, more = {}) => {
  const [first, ...last] = name.split(" ");
  return { id, name, first, last: last.join(" "), position, team: "MIN", rank: null, ppg: null, ...more };
};
const share = (id, owned, more = {}) => ({ id, name: id, position: "WR", owned, starting: 0, bench: owned, reserve: 0, taxi: 0, leagues: [], ...more });

test("preferences keep valid choices and replace the rest", () => {
  const base = L.preferences(null);
  assert.equal(base.view, "shares");
  assert.equal(base.position, "All");
  assert.deepEqual(base.scope, { shares: "mine", season: "everyone", market: "everyone", week: "mine" });
  assert.deepEqual(base.sort, { shares: "count", season: "rank", week: "points" });
  assert.equal(base.trades, false);
  const saved = L.preferences({ view: "season", position: "TE", scope: { season: "mine", week: "x" }, sort: { season: "ppg", shares: "ppg" }, trades: true });
  assert.equal(saved.scope.season, "mine");
  assert.equal(saved.scope.week, "mine");
  assert.deepEqual([saved.sort.season, saved.sort.shares, saved.trades], ["ppg", "count", true]);
  assert.deepEqual(L.preferences("junk"), base);
  assert.deepEqual(L.preferences(saved), saved);
});

test("picks exist only in the Market view", () => {
  assert.equal(L.preferences({ view: "market", position: "PICK" }).position, "PICK");
  assert.equal(L.preferences({ view: "shares", position: "PICK" }).position, "All");
});

test("a search, Picks or Everyone looks past my players", () => {
  const base = L.preferences(null);
  assert.equal(L.everyone({ ...base, query: "" }), false);
  assert.equal(L.everyone({ ...base, query: " all" }), true);
  assert.equal(L.everyone({ ...base, view: "season", query: "" }), true);
  assert.equal(L.everyone({ ...base, scope: { ...base.scope, market: "mine" }, view: "market", position: "PICK" }), true);
});

test("shares join the listed players; owned players missing from the list are added", () => {
  const rows = L.joinPlayers([row("1", "Justin Jefferson", "WR", { rank: 3 }), row("2", "Bucky Irving", "RB")],
    [share("1", 4, { starting: 3, bench: 1 }), share("9", 1, { name: "Old Timer", position: "TE" }), share("k", 1, { name: "Kick Er", position: "K" })]);
  assert.deepEqual(rows.map(r => [r.id, r.owned]), [["1", 4], ["2", 0], ["9", 1]]);
  assert.equal(rows[0].rank, 3);
  assert.deepEqual([rows[2].first, rows[2].last], ["Old", "Timer"]);
  assert.deepEqual(L.shareParts(rows[0]), [["starting", 3], ["bench", 1]]);
  assert.deepEqual(L.shareParts(rows[1]), []);
});

test("filters: position, my players, search and only-show", () => {
  const rows = [row("1", "A One", "WR", { owned: 2, starting: 1, hurt: true }), row("2", "B Two", "RB", { owned: 1, starting: 0, alert: true }),
    row("3", "C Three", "WR", { owned: 0, starting: 0, rookie: true, team: "HOU" })];
  const ids = options => L.matching(rows, options).map(r => r.id).join("");
  assert.equal(ids({}), "123");
  assert.equal(ids({ mine: true }), "12");
  assert.equal(ids({ position: "WR" }), "13");
  assert.equal(ids({ query: "hou" }), "3");
  assert.equal(ids({ only: { starters: true } }), "1");
  assert.equal(ids({ only: { alerts: true } }), "2");
  assert.equal(ids({ only: { injured: true } }), "1");
  assert.equal(ids({ only: { rookies: true } }), "3");
});

test("sorts: shares, starts, points per game and points, unknown last", () => {
  const rows = [row("1", "A Alpha", "WR", { owned: 1, starting: 1, rank: 5, ppg: 10 }), row("2", "B Beta", "QB", { owned: 3, starting: 0, rank: 9, ppg: null }),
    row("3", "C Gamma", "RB", { owned: 3, starting: 2, rank: 2, ppg: 20 }), row("4", "D Delta", "QB", { owned: 3, starting: 0, rank: 1, ppg: 15 })];
  const ids = (mode, options) => L.sortRows(rows, mode, options).map(r => r.id).join("");
  assert.equal(ids("count"), "4231");
  assert.equal(ids("starters").slice(0, 2), "31");
  assert.equal(ids("ppg"), "3412");
  assert.equal(ids("rank"), "4312");
  assert.equal(ids("last"), "1243");
  const points = new Map([["1", 4], ["2", 0], ["3", null], ["4", 22]]);
  assert.equal(ids("points", { points: r => points.get(r.id) }), "4123");
});

test("percent and name sizes", () => {
  assert.equal(L.percent(3, 24), 13);
  assert.equal(L.percent(1, 0), null);
  assert.equal(L.nameSize("Gibbs"), "");
  assert.equal(L.nameSize("Smith-Njigba"), "");
  assert.equal(L.nameSize("Valdes-Scantling"), "long");
  assert.equal(L.nameSize("Westbrooks-Ikhine"), "long");
  assert.equal(L.nameSize("Okoronkwoabc"), "xlong");
});
