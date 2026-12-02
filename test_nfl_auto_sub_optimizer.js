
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

const {
  evaluateTiming
} = require("./nfl_auto_sub_timing.js");

const {
  evaluatePlayerPair
} = require("./nfl_auto_sub_schedule.js");

globalThis.NFLAutoSubTiming = {
  evaluateTiming
};

const thursday = "2026-12-03T20:15:00Z";
const sunday = "2026-12-06T18:00:00Z";
const monday = "2026-12-08T01:15:00Z";

const simulatedNow =
  Date.parse("2026-12-03T18:00:00Z");

const futureSchedule = new Map([
  ["SF", { date: monday, state: "Scheduled" }],
  ["DAL", { date: thursday, state: "Scheduled" }],
  ["KC", { date: sunday, state: "Scheduled" }]
]);

const futureStarters = [{
  id: "starter-qb",
  slot: "QB",
  player: {
    name: "Questionable Monday QB",
    team: "SF",
    position: "QB",
    injury: "Questionable"
  }
}];

const futureBench = [
  {
    id: "thursday-qb",
    player: {
      name: "Thursday QB",
      team: "DAL",
      position: "QB",
      injury: "-"
    }
  },
  {
    id: "sunday-qb",
    player: {
      name: "Sunday QB",
      team: "KC",
      position: "QB",
      injury: "-"
    }
  }
];

const futureProjections = {
  "thursday-qb": 18,
  "sunday-qb": 12
};

function futureRun(settings, overrides = {}) {
  return optimizePairings({
    starters: futureStarters,
    bench: futureBench,
    maxSubs: settings.max_subs,
    getProjection: id => futureProjections[id],
    isEligible: (starter, sub) =>
      starter.slot === sub.player.position,
    evaluateTiming: (starter, sub) =>
      evaluatePlayerPair({
        starter: starter.player,
        substitute: sub.player,
        schedule: futureSchedule,
        settings,
        now: simulatedNow
      }),
    ...overrides
  });
}

const strict = {
  max_subs: 1,
  sub_start_time_eligibility: 1,
  sub_lock_if_starter_active: 1
};

const flexible = {
  max_subs: 2,
  sub_start_time_eligibility: 0,
  sub_lock_if_starter_active: 0
};

test("strict league rejects earlier substitutes", () => {
  assert.deepEqual(futureRun(strict), []);
});

test("flexible league chooses Thursday QB", () => {
  const result = futureRun(flexible);

  assert.equal(result.length, 1);
  assert.equal(
    result[0].substituteId,
    "thursday-qb"
  );
  assert.equal(
    result[0].deadline,
    Date.parse(thursday)
  );
});

test("Thursday pairing locks at Thursday kickoff", () => {
  const result = futureRun(flexible, {
    evaluateTiming: (starter, sub) =>
      evaluatePlayerPair({
        starter: starter.player,
        substitute: sub.player,
        schedule: futureSchedule,
        settings: flexible,
        now: Date.parse(thursday)
      })
  });

  assert.equal(result.length, 1);
  assert.equal(
    result[0].substituteId,
    "sunday-qb"
  );
});

test("missing projections are not zero", () => {
  const result = futureRun(flexible, {
    getProjection: () => null
  });

  assert.deepEqual(result, []);
});


test("zero projection is excluded", () => {
  const result = futureRun(flexible, {
    getProjection: () => 0
  });

  assert.deepEqual(result, []);
});

test("projection below minimum threshold is excluded", () => {
  const result = futureRun(flexible, {
    getProjection: () => 1.99
  });

  assert.deepEqual(result, []);
});

test("exact minimum projection threshold is accepted", () => {
  const result = futureRun(flexible, {
    getProjection: () => 2
  });

  assert.equal(result.length, 1);
  assert.equal(result[0].projectedPPR, 2);
});

test("zero projection excluded even with minimum disabled", () => {
  const result = futureRun(flexible, {
    getProjection: () => 0,
    minProjection: 0
  });

  assert.deepEqual(result, []);
});


test("uncertain bench players are excluded", () => {
  const bench = futureBench.map(sub => ({
    ...sub,
    player: {
      ...sub.player,
      injury: "Questionable"
    }
  }));

  assert.deepEqual(
    futureRun(flexible, { bench }),
    []
  );
});

test("missing bench status is rejected", () => {
  const bench = futureBench.map(sub => ({
    ...sub,
    player: {
      ...sub.player,
      injury: undefined
    }
  }));

  assert.deepEqual(
    futureRun(flexible, { bench }),
    []
  );
});

test("duplicate substitute IDs are not reused", () => {
  const result = futureRun(flexible, {
    bench: [
      futureBench[0],
      futureBench[0]
    ]
  });

  assert.equal(result.length, 1);
});

test("three pairing limit is enforced", () => {
  const starters = Array.from(
    { length: 5 },
    (_, i) => ({
      id: `s${i}`,
      slot: "QB",
      player: {
        name: `Starter ${i}`,
        injury: "Questionable"
      }
    })
  );

  const bench = Array.from(
    { length: 5 },
    (_, i) => ({
      id: `b${i}`,
      player: {
        name: `Backup ${i}`,
        injury: "-",
        position: "QB"
      }
    })
  );

  const result = optimizePairings({
    starters,
    bench,
    maxSubs: 3,
    getProjection: () => 10,
    isEligible: () => true,
    evaluateTiming: () => ({
      eligible: true,
      deadline: 9999999999999
    })
  });

  assert.equal(result.length, 3);
  assert.equal(
    new Set(result.map(p => p.starterId)).size,
    3
  );
  assert.equal(
    new Set(result.map(p => p.substituteId)).size,
    3
  );
});
