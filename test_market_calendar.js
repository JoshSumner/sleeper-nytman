"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("./market_calendar.js");

const keys = (month, day) => C.on(new Date(2027, month - 1, day)).map(season => season.key);

test("each day has what usually moves from then on, and quiet months have nothing", () => {
  assert.deepEqual(keys(9, 14), []);
  assert.deepEqual(keys(9, 15), ["firsts-fall", "seconds", "rookies"]);
  assert.deepEqual(keys(12, 1), ["firsts-fall", "old-backs"]);
  assert.deepEqual(keys(12, 15), ["firsts-winter", "old-backs"]);
  assert.deepEqual(keys(1, 1), ["firsts-winter", "old-backs"]);
  assert.deepEqual(keys(2, 21), ["firsts-winter"]);
  assert.deepEqual(keys(3, 20), ["firsts-winter", "quarterbacks"]);
  assert.deepEqual(keys(7, 1), []);
  // Never two hints for the same thing on one day.
  for (let day = 0; day < 366; day++) {
    const names = C.on(new Date(2028, 0, 1 + day)).map(season => season.name);
    assert.equal(new Set(names).size, names.length);
  }
});

test("only what never went the other way, by 7% or more on average", () => {
  for (const { key, up, years } of C.SEASONS) {
    assert.ok(years.length >= 4 && years.every(change => up ? change >= 0 : change <= 0), key);
    assert.ok(Math.abs(years.reduce((sum, change) => sum + change, 0) / years.length) >= 7, key);
  }
});

test("which pieces it is about; an unknown age is none of them", () => {
  const winter = new Date(2027, 0, 5), spring = new Date(2027, 3, 1), key = (piece, date) => C.of(piece, date)?.key ?? null;
  assert.equal(key({ position: "PICK", first: true }, winter), "firsts-winter");
  assert.equal(key({ position: "PICK", second: true }, winter), null);
  assert.equal(key({ position: "RB", age: 27 }, winter), "old-backs");
  assert.equal(key({ position: "RB", age: 26 }, winter), null);
  assert.equal(key({ position: "RB", age: null }, winter), null);
  assert.equal(key({ position: "QB", age: 28 }, spring), "quarterbacks");
  assert.equal(key({ position: "QB", age: null }, spring), null);
  assert.equal(key({ position: "WR", rookie: true }, new Date(2027, 9, 1)), "rookies");
});

test("the words", () => {
  const [firsts, backs] = C.on(new Date(2027, 0, 5));
  assert.equal(C.words(firsts), "1sts gained 0 to 11% from mid-December to mid-April");
  assert.equal(C.words(backs), "running backs of 27 or older lost 7 to 13% from December to mid-March");
});
