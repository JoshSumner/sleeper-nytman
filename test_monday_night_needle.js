
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  calculateWindow
} = require("./monday_night_needle.js");

test("finds overlapping scoring window", () => {
  const result = calculateWindow([
    { type: "atLeast", threshold: 9 },
    { type: "atMost", threshold: 14 }
  ]);

  assert.deepEqual(result, {
    possible: true,
    min: 9,
    max: 14
  });
});

test("rejects impossible window", () => {
  const result = calculateWindow([
    { type: "atLeast", threshold: 18 },
    { type: "atMost", threshold: 12 }
  ]);

  assert.equal(result.possible, false);
});

test("supports multiple league constraints", () => {
  const result = calculateWindow([
    { type: "atLeast", threshold: 7 },
    { type: "atLeast", threshold: 9 },
    { type: "atMost", threshold: 15 },
    { type: "atMost", threshold: 13 }
  ]);

  assert.deepEqual(result, {
    possible: true,
    min: 9,
    max: 13
  });
});

test("rounds to scoring increments", () => {
  const result = calculateWindow([
    { type: "atLeast", threshold: 8.467 },
    { type: "atMost", threshold: 14.129 }
  ]);

  assert.deepEqual(result, {
    possible: true,
    min: 8.47,
    max: 14.12
  });
});

test("rejects invalid constraints", () => {
  assert.equal(
    calculateWindow([
      { type: "unknown", threshold: 10 }
    ]),
    null
  );
});

test("allows open-ended upper range", () => {
  const result = calculateWindow([
    { type: "atLeast", threshold: 10 }
  ]);

  assert.deepEqual(result, {
    possible: true,
    min: 10,
    max: null
  });
});
