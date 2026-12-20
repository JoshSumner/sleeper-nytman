"use strict";

// POLISH.1: Player Exposure sort orders.
const test = require("node:test");
const assert = require("node:assert/strict");
const Sort = require("./exposure_sort.js");

const players = [
  { id: "1", name: "Justin Jefferson", position: "WR", owned: 9, starting: 8 },
  { id: "2", name: "Bijan Robinson", position: "RB", owned: 7, starting: 7 },
  { id: "3", name: "Marvin Harrison Jr.", position: "WR", owned: 7, starting: 2 },
  { id: "4", name: "Josh Allen", position: "QB", owned: 3, starting: 3 },
  { id: "5", name: "Tucker Kraft", position: "TE", owned: 2, starting: 0 }
];
const ids = list => list.map(p => p.id).join(",");

test("POLISH.1 Total keeps the incoming order", () => {
  assert.equal(ids(Sort.sortExposurePlayers(players, "count")), "1,2,3,4,5");
  assert.equal(ids(Sort.sortExposurePlayers(players, "nonsense")), "1,2,3,4,5");
  assert.equal(Sort.DEFAULT_SORT, "count");
});

test("POLISH.1 Starters: most starts, then most rostered", () => {
  const extra = [...players, { id: "6", name: "Puka Nacua", position: "WR", owned: 8, starting: 7 }];
  assert.equal(ids(Sort.sortExposurePlayers(extra, "starters")), "1,6,2,4,3,5");
});

test("POLISH.1 Last name ignores Jr. and II", () => {
  assert.equal(ids(Sort.sortExposurePlayers(players, "last")), "4,3,1,5,2");
  assert.deepEqual(Sort.nameParts("Marvin Harrison Jr."), { first: "Marvin", last: "Harrison" });
  assert.deepEqual(Sort.nameParts("Kenneth Walker III"), { first: "Kenneth", last: "Walker" });
  assert.deepEqual(Sort.nameParts("Cher"), { first: "Cher", last: "Cher" });
});

test("POLISH.1 Week points: most first, missing last, zero counts", () => {
  const points = { 1: 12.5, 2: 30, 3: null, 4: 0, 5: undefined };
  assert.equal(ids(Sort.sortExposurePlayers(players, "points", { points: p => points[p.id] })), "2,1,4,3,5");
});

test("POLISH.1 Position rank: best rank first across positions, unranked last", () => {
  const ranks = { 1: 3, 2: 1, 3: 14, 4: 1, 5: null };
  // Ties on rank go QB, RB, WR, TE.
  assert.equal(ids(Sort.sortExposurePlayers(players, "rank", { rank: p => ranks[p.id] })), "4,2,1,3,5");
});

test("POLISH.1 sorting never changes the input list", () => {
  const copy = players.map(p => p.id);
  Sort.sortExposurePlayers(players, "last");
  assert.deepEqual(players.map(p => p.id), copy);
  assert.deepEqual(Sort.sortExposurePlayers(null, "last"), []);
});
