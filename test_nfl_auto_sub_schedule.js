
const test = require("node:test");
const assert = require("node:assert/strict");

const timing = require("./nfl_auto_sub_timing.js");
const scheduleModule =
  require("./nfl_auto_sub_schedule.js");

const {
  getKickoff,
  evaluatePlayerPair
} = scheduleModule;

const schedule = new Map([
  ["SF", {
    date: "2026-12-08T01:15:00Z",
    state: "Scheduled"
  }],
  ["DAL", {
    date: "2026-12-03T20:15:00Z",
    state: "Scheduled"
  }]
]);

const strictSettings = {
  max_subs: 1,
  sub_start_time_eligibility: 1,
  sub_lock_if_starter_active: 1
};

const flexibleSettings = {
  max_subs: 2,
  sub_start_time_eligibility: 0,
  sub_lock_if_starter_active: 0
};

// Make timing available in the Node test environment.
globalThis.NFLAutoSubTiming = timing;

const now = Date.parse("2026-12-03T18:00:00Z");

test("converts ISO kickoff to milliseconds", () => {
  assert.equal(
    getKickoff("SF", schedule),
    Date.parse("2026-12-08T01:15:00Z")
  );
});

test("missing team returns null", () => {
  assert.equal(
    getKickoff("UNKNOWN", schedule),
    null
  );
});

test("invalid date returns null", () => {
  assert.equal(
    getKickoff("SF", new Map([
      ["SF", { date: "invalid" }]
    ])),
    null
  );
});

test("strict league rejects earlier substitute", () => {
  const result = evaluatePlayerPair({
    starter: { team: "SF" },
    substitute: { team: "DAL" },
    schedule,
    settings: strictSettings,
    now
  });

  assert.equal(result.eligible, false);
  assert.equal(
    result.reason,
    "EARLIER_SUB_NOT_ALLOWED"
  );
});

test("flexible league permits earlier substitute", () => {
  const result = evaluatePlayerPair({
    starter: { team: "SF" },
    substitute: { team: "DAL" },
    schedule,
    settings: flexibleSettings,
    now
  });

  assert.equal(result.eligible, true);
});

test("past kickoff is rejected", () => {
  const result = evaluatePlayerPair({
    starter: { team: "SF" },
    substitute: { team: "DAL" },
    schedule,
    settings: flexibleSettings,
    now: Date.parse("2026-12-04T18:00:00Z")
  });

  assert.equal(result.eligible, false);
  assert.equal(result.reason, "PAIRING_LOCKED");
});

test("live starter game is rejected", () => {
  const games = new Map(schedule);
  games.set("SF", {
    date: "2026-12-08T01:15:00Z",
    state: "Live"
  });

  const result = evaluatePlayerPair({
    starter: { team: "SF" },
    substitute: { team: "DAL" },
    schedule: games,
    settings: flexibleSettings,
    now
  });

  assert.equal(result.eligible, false);
  assert.equal(result.reason, "GAME_NOT_SCHEDULED");
});

test("final substitute game is rejected", () => {
  const games = new Map(schedule);
  games.set("DAL", {
    date: "2026-12-03T20:15:00Z",
    state: "Final"
  });

  const result = evaluatePlayerPair({
    starter: { team: "SF" },
    substitute: { team: "DAL" },
    schedule: games,
    settings: flexibleSettings,
    now
  });

  assert.equal(result.eligible, false);
  assert.equal(result.reason, "GAME_NOT_SCHEDULED");
});

test("unknown game state is rejected", () => {
  const games = new Map(schedule);
  games.set("SF", {
    date: "2026-12-08T01:15:00Z",
    state: "Unknown"
  });

  const result = evaluatePlayerPair({
    starter: { team: "SF" },
    substitute: { team: "DAL" },
    schedule: games,
    settings: flexibleSettings,
    now
  });

  assert.equal(result.eligible, false);
  assert.equal(result.reason, "GAME_NOT_SCHEDULED");
});

test("missing game state is rejected", () => {
  const games = new Map(schedule);
  games.set("SF", {
    date: "2026-12-08T01:15:00Z"
  });

  const result = evaluatePlayerPair({
    starter: { team: "SF" },
    substitute: { team: "DAL" },
    schedule: games,
    settings: flexibleSettings,
    now
  });

  assert.equal(result.eligible, false);
  assert.equal(result.reason, "GAME_NOT_SCHEDULED");
});

