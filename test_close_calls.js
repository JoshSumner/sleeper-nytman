"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const calls = require("./close_calls.js");

const near = (value, expected) => assert.ok(Math.abs(value - expected) < 0.005, `${value} is not ${expected}`);

test("the chances add up, and a better projection has both more big weeks and fewer small ones", () => {
  for (const position of ["QB", "RB", "WR", "TE"]) for (let points = -2; points <= 45; points += .5) {
    const shares = calls.chances(position, points), next = calls.chances(position, points + .5);
    near(shares.reduce((sum, share) => sum + share, 0), 1);
    assert.ok(shares.every(share => share >= 0 && share <= 1), `${position} ${points}`);
    assert.ok(next[0] > shares[0] && next[2] < shares[2], `${position} ${points}`);
  }
  assert.deepEqual(calls.NAMES, ["20+ points", "8–19", "Under 8"]);
  assert.equal(calls.chances("K", 9), null);
  assert.equal(calls.chances("WR", null), null, "a missing projection is never a guess");
});

test("the numbers are the ones of the fit", () => {
  // A running back projected for 14: e^(-4.944 + 0.234 * 14) for a big week, and so on.
  const [big, , small] = calls.chances("RB", 14);
  near(big, .159); near(small, .251);
});

test("two points are two points as shown", () => {
  assert.ok(calls.isClose(12.04, 9.96), "12.0 and 10.0");
  assert.ok(!calls.isClose(12.06, 9.96), "12.1 and 10.0");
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
