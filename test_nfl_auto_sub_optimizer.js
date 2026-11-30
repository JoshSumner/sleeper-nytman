
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  optimizePairings
} = require("./nfl_auto_sub_optimizer.js");

const starters = [
  {
    id: "s1",
    slot: "QB",
    player: {
      name: "Questionable QB",
      injury: "Questionable"
    }
  },
  {
    id: "s2",
    slot: "WR",
    player: {
      name: "Doubtful WR",
      injury: "Doubtful"
    }
  }
];

const bench = [
  {
    id: "b1",
    player: {
      name: "Healthy QB",
      injury: "-",
      position: "QB"
    }
  },
  {
    id: "b2",
    player: {
      name: "Healthy WR",
      injury: "-",
      position: "WR"
    }
  },
  {
    id: "b3",
    player: {
      name: "Questionable WR",
      injury: "Questionable",
      position: "WR"
    }
  }
];

const projections = {
  b1: 12,
  b2: 9,
  b3: 20
};

function run(overrides = {}) {
  return optimizePairings({
    starters,
    bench,
    maxSubs: 2,
    getProjection: id => projections[id],
    isEligible: (starter, sub) =>
      starter.slot === sub.player.position,
    evaluateTiming: () => ({
      eligible: true,
      deadline: 100000
    }),
    ...overrides
  });
}

test("recommends two valid pairings", () => {
  assert.equal(run().length, 2);
});

test("excludes questionable substitutes", () => {
  const result = run();

  assert.equal(
    result.some(p => p.substituteId === "b3"),
    false
  );
});

test("respects maximum pairings", () => {
  assert.equal(
    run({ maxSubs: 1 }).length,
    1
  );
});

test("rejects locked pairings", () => {
  assert.deepEqual(
    run({
      evaluateTiming: () => ({
        eligible: false
      })
    }),
    []
  );
});

test("does not reuse a substitute", () => {
  const result = run({
    isEligible: () => true,
    bench: [bench[0]]
  });

  assert.equal(result.length, 1);
});

test("doubtful receives higher risk weight", () => {
  const result = run({
    maxSubs: 1,
    isEligible: () => true
  });

  assert.equal(
    result[0].starterId,
    "s2"
  );
});

test("missing projections are rejected", () => {
  const result = run({
    getProjection: () => undefined
  });

  assert.deepEqual(result, []);
});
