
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
    state: "pre"
  }],
  ["DAL", {
    date: "2026-12-03T20:15:00Z",
    state: "pre"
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
