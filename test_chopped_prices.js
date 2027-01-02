"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("./chopped_prices.js");

const everyone = (count, of) => Object.fromEntries(Array.from({ length: count }, (_, i) => [i + 1, of(i + 1)]));
const offer = (more = {}) => ({ id: "x", position: "RB", value: 15, add: everyone(12, () => 6), ...more });
const rich = everyone(12, () => .8), at = { week: 6, better: 0, superflex: false };
const rules = { week: 6, budget: 1000 };

test("what a player should score: projection and average, less without a projection, his average on a bye", () => {
  assert.ok(Math.abs(P.value({ projection: 10, average: 20, bye: false }) - 14) < 1e-9);
  assert.equal(P.value({ projection: 10, average: null, bye: false }), 10);
  assert.equal(P.value({ projection: 0, average: 10, bye: false }), 6);
  assert.equal(P.value({ projection: 0, average: 10, bye: true }), 10);
  assert.equal(P.value({ projection: 0, average: null, bye: true }), 0);
});

test("a better player, richer teams and nobody better on offer make him dearer", () => {
  const price = P.price(offer(), rich, at);
  assert.ok(price.low < price.middle && price.middle < price.high && price.high < 1);
  assert.ok(P.price(offer({ value: 20, add: everyone(12, () => 10) }), rich, at).middle > price.middle);
  assert.ok(P.price(offer(), everyone(12, () => .1), at).middle < price.middle);
  assert.ok(P.price(offer(), rich, { ...at, better: 4 }).middle < price.middle);
  // Nobody has money, or he helps nobody: a number all the same.
  for (const odd of [P.price(offer(), everyone(12, () => 0), at), P.price(offer({ add: {} }), rich, at), P.price(offer({ add: { 1: 1 } }), { 1: .5, 2: 0 }, at)]) assert.ok(Object.values(odd).every(share => Number.isFinite(share) && share >= 0));
});

test("worth is 10% of the budget for 2.5 points a week, and never more than I have", () => {
  const [one] = P.offers([offer({ add: { ...offer().add, 1: 5 } })], rich, 1, rules);
  assert.equal(one.worth, 200);
  assert.equal(one.mine, 5);
  assert.equal(one.rivals, 11);
  assert.equal(P.offers([offer()], { ...rich, 1: .03 }, 1, rules)[0].worth, 30);
  assert.equal(P.offers([offer()], rich, 1, { ...rules, all: true })[0].worth, 800);
});

test("the advice: the bid that usually wins, a limit, or too expensive", () => {
  const says = mine => P.offers([offer({ add: { ...offer().add, 1: mine } })], rich, 1, rules)[0];
  const [much, some, little] = [says(20), says(8), says(1)];
  assert.equal(much.advice, "worth");
  assert.equal(much.bid, much.high);
  assert.equal(little.advice, "dear");
  const limit = [3, 4, 5, 6, 7, 8, 9].map(says).find(row => row.advice === "limit");
  assert.equal(limit.bid, limit.worth);
  assert.ok(limit.low <= limit.worth && limit.worth < limit.high);
  // Never a round bid in a league with a big budget; never below the league's minimum.
  for (let value = 9; value < 25; value += .25) assert.notEqual(P.offers([offer({ value })], rich, 1, rules)[0].high % 5, 0);
  const poor = P.offers([offer({ value: 5, add: { 1: 1 } })], { ...rich, 1: 0 }, 1, { ...rules, minimum: 1 })[0];
  assert.equal(poor.advice, "dear");
  assert.ok(poor.low >= 1 && some.low > 0);
});

test("the most useful player comes first, and one who helps nobody is left out", () => {
  const rows = P.offers([offer({ id: "a", add: everyone(12, () => 2) }), offer({ id: "b" }), offer({ id: "c", add: everyone(12, () => 0) })], rich, 1, rules);
  assert.deepEqual(rows.map(row => row.id), ["b", "a"]);
});

test("thin is where a good player adds 5 points a week", () => {
  const best = { QB: 18, RB: 5, WR: 9, TE: 12 };
  assert.deepEqual(P.thin(more => 44 + (more ? Math.max(0, more.points - best[more.position]) : 0)), ["RB", "WR"]);
});

test("habits count this league's bids from 1% of the budget on, before this week", () => {
  const played = { auctions: [[1, 300], [2, 100], [2, 5], [3, 40], [3, 55], [4, 70], [5, 80], [5, 210], [6, 400]].map(([week, amount]) => ({ week, bids: [{ team: 1, amount }, { team: 2, amount: 0 }] })) };
  assert.deepEqual(P.habit(played, 1, rules), { weeks: 4, bids: 6, most: 210, round: 5 / 6 });
  assert.deepEqual(P.habit(played, 2, rules), { weeks: 4, bids: 0, most: 0, round: null });
  assert.equal(P.habit(played, 1, { week: 4, budget: 1000 }).round, null);
});
