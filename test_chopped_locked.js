"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const lock = require("./chopped_lock.js"), F = require("./chopped_forecast.js");

const CODE = "made up words here";

test("only the code opens it, however a phone writes it; the kept key does too", async () => {
  const locked = await lock.seal({ secret: [1.5, 2] }, CODE, 1000);
  assert.doesNotMatch(JSON.stringify(locked), /secret/);
  const opened = await lock.open(locked, "  Made up  words Here ");
  assert.deepEqual(opened.value, { secret: [1.5, 2] });
  assert.deepEqual(await lock.openWith(locked, opened.key), { secret: [1.5, 2] });
  assert.equal(await lock.open(locked, "made up words there"), null);
  assert.equal(await lock.openWith({ ...locked, data: locked.data.replace(/^./, sign => sign === "A" ? "B" : "A") }, opened.key), null);
  // The same code never seals alike twice, and an old key doesn't open a new seal.
  const again = await lock.seal({ secret: [1.5, 2] }, CODE, 1000);
  assert.notEqual(again.data, locked.data);
  assert.equal(await lock.openWith(again, opened.key), null);
});

test("a code needs four words", () => {
  for (const code of ["", "1234", "onelongwordwithoutspaces", "a b c d"]) assert.equal(lock.strong(code), false);
  assert.equal(lock.strong("four words are enough"), true);
});

test("the published file, once there is one, is sealed with a million rounds and nothing readable", { skip: !fs.existsSync("chopped_locked.json") }, () => {
  const file = JSON.parse(fs.readFileSync("chopped_locked.json", "utf8"));
  assert.deepEqual(Object.keys(file).sort(), ["data", "iv", "rounds", "salt", "version"]);
  assert.equal(file.rounds, 1e6);
});

// Made-up numbers: more money, want and earlier bids make a bid likelier and higher.
const numbers = { bid: [2, 0, 0, 0, 0, 2, 0, 0, 3, 0, 0, -3], high: { w: [.3, 0, 0, 0, 0, .3, 0, 0, .2, 0, 0, 0], cut: [.2, .3, .4, .5], half: [0, 0, 0, 0, 0], most: [.1, .1, .1, .1, .1] }, names: .35 };
const team = (id, more = {}) => ({ id, points: 100, money: .5, past: [{ most: .1, money: 1 }, { most: 0, money: .9 }], ...more });
const offers = [{ price: .2, add: { 1: 6, 2: 6, 3: 0, 4: 2, 5: 6 } }];

test("money, need and earlier bids count; the 80% line is above the middle and never above the money", () => {
  const found = F.week(numbers, [team(1), team(2, { money: .9 }), team(3), team(4, { past: [{ most: 0, money: 1 }, { most: 0, money: 1 }] }), team(5, { money: .03 }), team(6, { money: 0 })], offers, 5), of = id => found.get(id);
  assert.ok(of(2).chance > of(1).chance && of(1).chance > of(3).chance && of(1).chance > of(4).chance);
  assert.ok(of(2).high > of(1).high && of(1).most > of(1).high);
  assert.equal(of(5).chance, 0);
  assert.ok(of(5).most <= .03);
  assert.deepEqual(of(6), { chance: 0, high: 0, most: 0, score: -1 });
  assert.deepEqual(F.names(numbers, found, offers[0], 2), [2, 1]);
  // Somebody he doesn't help, or without money, is no name.
  assert.deepEqual(F.names(numbers, found, offers[0], 9).sort(), [1, 2, 4, 5]);
});

test("nothing before week 4 or in the final, and no offers are no error", () => {
  const teams = [team(1), team(2), team(3)];
  assert.equal(F.week(numbers, teams, offers, 3), null);
  assert.equal(F.week(numbers, teams.slice(1), offers, 17), null);
  assert.ok([...F.week(numbers, teams, [], 4).values()].every(one => Object.values(one).every(Number.isFinite)));
});
