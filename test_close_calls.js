"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const calls = require("./close_calls.js");

test("a finished game is scored with every rule of the league", () => {
  const stats = {rec: 6, rec_yd: 81, rec_td: 1, bonus_rec_te: 6, fum_lost: 1, pts_ppr: 20.1};
  assert.equal(calls.leaguePoints(stats, {rec: .5, rec_yd: .1, rec_td: 6, bonus_rec_te: .5, fum_lost: -2, pass_td: 4}), 18.1);
  assert.equal(calls.leaguePoints(stats, {rec: 0, rec_yd: "x"}), 0);
  assert.equal(calls.leaguePoints(null, {rec: 1}), 0, "played without a stat");
});

test("a season is his share of games in each group, his average and his last four", () => {
  const games = [20, 19.99, 8, 7.99, -1].map((points, i) => ({week: i + 1, points}));
  const season = calls.season(games);
  assert.deepEqual([season.games, season.shares], [5, [.2, .4, .4]]);
  assert.ok(Math.abs(season.average - 10.996) < 1e-9);
  assert.deepEqual(season.last.map(game => game.week), [2, 3, 4, 5]);
  assert.deepEqual(calls.season(games.slice(0, 1)).shares, [1, 0, 0]);
  assert.equal(calls.season([]), null, "no games is not a season of zeros");
  assert.deepEqual(calls.NAMES, ["20+ points", "8–19", "Under 8"]);
});

const row = (id, position, opponent, points) => ({id, position, opponent, points, team: "XX"});

test("an opponent's last games: the best of the position, their average, and the place among teams", () => {
  // Out of order on purpose; PIT rests in week 3, so its fourth game back is week 1.
  const weeks = [1, 5, 2, 4, 3].map(week => ({week, rows: [
    ...(week === 3 ? [] : [row(`b${week}`, "QB", "PIT", 1), row(`a${week}`, "QB", "PIT", 10 + week),
      row("low", "WR", "PIT", 5), row("one", "WR", "PIT", 20), row("two", "WR", "PIT", 10)]),
    row("c", "QB", "CLE", 20), row("w", "WR", "BAL", 9)]}));
  const pit = calls.against(weeks, "PIT", "QB");
  assert.deepEqual(pit.games.map(game => [game.week, game.points, game.best.map(best => best.id)]), [[5, 15, ["a5"]], [4, 14, ["a4"]], [2, 12, ["a2"]], [1, 11, ["a1"]]]);
  assert.deepEqual([pit.average, pit.place, pit.fromMost, pit.teams], [13, 2, 2, 3]);
  // Two receivers a game, on average; one alone is not halved.
  const wide = calls.against(weeks, "PIT", "WR");
  assert.deepEqual([wide.average, wide.games[0].best.map(best => best.id)], [15, ["one", "two"]]);
  assert.equal(calls.against(weeks, "BAL", "WR").average, 9);
  // Nobody at the position is a real 0, and only the last four of five games count.
  const bal = calls.against(weeks, "BAL", "QB");
  assert.deepEqual([bal.average, bal.place, bal.games.length, bal.games[0].best], [0, 1, 4, []]);
  assert.equal(calls.against(weeks, "SEA", "QB"), null, "a team without games is unknown");
  assert.equal(calls.against([], "PIT", "QB"), null);
});

test("a matchup is colored in groups of eight teams, by most points allowed", () => {
  const read = (fromMost, tied = 1) => { const {number, word, kind} = calls.matchup({fromMost, place: 34 - fromMost - tied}); return `${number} ${word} ${kind}`; };
  assert.deepEqual([1, 8, 9, 16, 17, 24, 25, 32].map(fromMost => read(fromMost)),
    ["1 most great", "8 most great", "9 most good", "16 most good", "16 fewest even", "9 fewest even", "8 fewest bad", "1 fewest bad"]);
  // Equal averages: the words decide, so "8th fewest" is never gray.
  assert.deepEqual([read(24, 2), read(24, 3), read(8, 3)], ["8 fewest bad", "7 fewest bad", "8 most great"]);
});

test("two points are two points as shown", () => {
  assert.ok(!calls.isClose(12.04, 9.96), "12.0 and 10.0");
  assert.ok(calls.isClose(12.04, 10.06), "12.0 and 10.1");
  assert.ok(calls.isClose(10, 10.4));
  assert.ok(!calls.isClose(4.9, 4), "neither is worth a start");
  assert.ok(!calls.isClose(null, 1));
});

const positions = {qb1: "QB", qb2: "QB", rb1: "RB", rb2: "RB", rb3: "RB", wr1: "WR", wr2: "WR", wr3: "WR", wr4: "WR", te1: "TE"};
const eligible = (id, slot) => slot === positions[id] || (slot === "FLEX" && positions[id] !== "QB");
const slot = (index, name, id, points) => ({index, slot: name, id, points});
const read = list => list.map(call => [call.slot, call.id, ...call.options.map(option => `${option.id}:${option.steps}`)]);

test("each bench player is listed once, with the lowest starter he could replace", () => {
  const slots = [slot(0, "QB", "qb1", 18), slot(1, "RB", "rb1", 12), slot(2, "WR", "wr1", 11), slot(3, "FLEX", "wr2", 10)];
  const found = calls.find({slots, eligible, bench: [
    {id: "wr3", points: 8.5}, {id: "rb2", points: 9.9}, {id: "wr4", points: 7.9}, {id: "qb2", points: 17}, {id: "rb3", points: null}]});
  assert.deepEqual(read(found), [["QB", "qb1", "qb2:1"], ["FLEX", "wr2", "rb2:1", "wr3:1"]]);
});

test("a starter may have to change spots first", () => {
  // The bench receiver can take FLEX from the running back, who takes the other's spot.
  const slots = [slot(0, "RB", "rb1", 9), slot(1, "WR", "wr1", 15), slot(2, "FLEX", "rb2", 13)];
  assert.deepEqual(read(calls.find({slots, eligible, bench: [{id: "wr3", points: 8}]})), [["RB", "rb1", "wr3:2"]]);
  // With a receiver in FLEX nobody can move into the RB spot.
  slots[2] = slot(2, "FLEX", "wr2", 13);
  assert.deepEqual(calls.find({slots, eligible, bench: [{id: "wr3", points: 8}]}), []);
});

test("a bench player just ahead of a starter is a close call too, and none is no list", () => {
  const slots = [slot(0, "TE", "te1", 6)];
  assert.deepEqual(calls.find({slots, eligible, bench: []}), []);
  positions.te2 = "TE";
  assert.deepEqual(read(calls.find({slots, eligible, bench: [{id: "te2", points: 6.3}]})), [["TE", "te1", "te2:1"]]);
  assert.deepEqual(calls.find({slots, eligible, bench: [{id: "te2", points: 4.9}]}), [], "too little to start");
});
