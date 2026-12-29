"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const finishes = require("./weekly_finishes.js");

const wr = (id, points, games = 1) => ({ id, position: "WR", points, games });
// 40 receivers, best first, the same every week; "me" gets his own points.
const league = mine => finishes.rankWeek([...Array.from({ length: 40 }, (_, i) => wr(`w${i + 1}`, 80 - 2 * i)), ...(mine === null ? [] : [wr("me", mine)])]);

test("the kinds of weeks end where the owner set them, for each position", () => {
  const kinds = (position, places) => places.map(place => finishes.kindNames(position)[finishes.kindOf(position, place)]);
  assert.deepEqual(kinds("QB", [1, 12, 13, 24, 25]), ["QB1", "QB1", "QB2", "QB2", "Bench"]);
  assert.deepEqual(kinds("RB", [12, 13, 24, 25]), ["RB1", "RB2", "RB2", "Bench"]);
  assert.deepEqual(kinds("WR", [12, 13, 24, 25, 36, 37]), ["WR1", "WR2", "WR2", "WR3", "WR3", "Bench"]);
  assert.deepEqual(kinds("TE", [6, 7, 12, 13]), ["Top 6", "7–12", "7–12", "Bench"]);
  assert.deepEqual(finishes.kindNames("K"), []);
});

test("a finish is among players of his position who played", () => {
  const week = finishes.rankWeek([wr("a", 20), wr("b", 12), wr("c", 12), wr("d", null), wr("out", null, null), wr("bye", 0, 0),
    wr("old", 5, null), { id: "rb", position: "RB", points: 30, games: 1 }, { id: "k", position: "K", points: 40, games: 1 }]);
  assert.deepEqual([...week.get("WR")].map(([id, game]) => [id, game.finish]), [["a", 1], ["b", 2], ["c", 2], ["old", 4], ["d", 5]]);
  assert.equal(week.get("WR").get("d").points, 0, "he played and had no point");
  assert.equal(week.get("RB").get("rb").finish, 1);
  assert.equal(week.has("K"), false);
});

test("missed games are left out of the shares", () => {
  const read = finishes.summary([league(100), league(null), league(50.5), league(null), league(1)], "me", "WR");
  assert.equal(read.games, 3);
  assert.deepEqual(read.finishes.map(game => game?.finish ?? null), [1, null, 16, null, 41]);
  assert.deepEqual(read.shares, [1 / 3, 1 / 3, 0, 1 / 3]);
});

test("a typical player is one of the twelve at his level by points per game", () => {
  const weeks = [100, 100, 1, 1].map(league), read = finishes.summary(weeks, "me", "WR");
  // 50.5 points a game: 16th, so he is compared with 13th to 24th, himself among them.
  assert.deepEqual([read.typical.name, read.typical.from, read.typical.to], ["WR2", 13, 24]);
  assert.ok(Math.abs(read.typical.shares.reduce((sum, share) => sum + share, 0) - 1) < 1e-9);
  // Eleven always finish in the top 12, the twelfth does in the two weeks he is low.
  assert.equal(read.best, 12);
  const last = finishes.summary(weeks, "w40", "WR");
  assert.deepEqual([last.typical.name, last.typical.to], ["WR3", 36], "below the starters, the last group of starters");
  assert.equal(last.best, null, "no top-12 week, no rank for them");
});

test("no comparison from too few weeks, players or games", () => {
  assert.equal(finishes.summary([league(50), league(50)], "me", "WR").typical, null);
  const small = finishes.rankWeek([wr("a", 3), wr("b", 2)]);
  assert.equal(finishes.summary([small, small, small], "a", "WR").typical, null);
  const rare = finishes.summary([league(100), league(null), league(null), league(null)], "me", "WR");
  assert.equal(rare.typical.name, "WR1");
  assert.equal(rare.best, null);
  assert.equal(finishes.summary([league(null)], "me", "WR"), null);
  assert.equal(finishes.summary([league(1)], "me", "K"), null);
  assert.equal(finishes.summary([], "me", "WR"), null);
});
