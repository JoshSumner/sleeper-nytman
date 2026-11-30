
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  evaluateTiming
} = require("./nfl_auto_sub_timing.js");

// Fixed example week in UTC.
const thursday = Date.parse("2026-12-03T20:15:00Z");
const sundayEarly = Date.parse("2026-12-06T18:00:00Z");
const sundayLate = Date.parse("2026-12-06T21:25:00Z");
const monday = Date.parse("2026-12-08T01:15:00Z");

const beforeThursday = thursday - 3600000;

const strictLeague = {
  max_subs: 1,
  sub_start_time_eligibility: 1,
  sub_lock_if_starter_active: 1
};

const flexibleLeague = {
  max_subs: 2,
  sub_start_time_eligibility: 0,
  sub_lock_if_starter_active: 0
};

function check(
  starterKickoff,
  substituteKickoff,
  settings,
  now = beforeThursday
) {
  return evaluateTiming({
    starterKickoff,
    substituteKickoff,
    settings,
    now
  });
}

test("strict league rejects Thursday backup for Monday starter", () => {
  const result = check(
    monday, thursday, strictLeague
  );

  assert.equal(result.eligible, false);
  assert.equal(
    result.reason,
    "EARLIER_SUB_NOT_ALLOWED"
  );
});

test("flexible league allows Thursday backup for Monday starter", () => {
  const result = check(
    monday, thursday, flexibleLeague
  );

  assert.equal(result.eligible, true);
  assert.equal(result.deadline, thursday);
});

test("strict league allows later substitute", () => {
  const result = check(
    sundayEarly, sundayLate, strictLeague
  );

  assert.equal(result.eligible, true);
});

test("strict league rejects earlier substitute", () => {
  const result = check(
    sundayLate, sundayEarly, strictLeague
  );

  assert.equal(result.eligible, false);
});

test("same kickoff is allowed", () => {
  const result = check(
    sundayEarly, sundayEarly, strictLeague
  );

  assert.equal(result.eligible, true);
});

test("pairing locks at earliest kickoff", () => {
  const result = check(
    monday,
    thursday,
    flexibleLeague,
    thursday
  );

  assert.equal(result.eligible, false);
  assert.equal(result.reason, "PAIRING_LOCKED");
});

test("starter kickoff also locks pairing", () => {
  const result = check(
    sundayEarly,
    monday,
    flexibleLeague,
    sundayEarly
  );

  assert.equal(result.eligible, false);
});

test("missing kickoff is rejected", () => {
  const result = check(
    null,
    sundayEarly,
    flexibleLeague
  );

  assert.equal(result.eligible, false);
  assert.equal(result.reason, "MISSING_KICKOFF");
});

test("disabled Auto-Subs are rejected", () => {
  const result = check(
    sundayEarly,
    sundayLate,
    {
      ...flexibleLeague,
      max_subs: 0
    }
  );

  assert.equal(result.eligible, false);
});

test("unknown timing rules are rejected", () => {
  const result = check(
    sundayEarly,
    sundayLate,
    {
      ...flexibleLeague,
      sub_start_time_eligibility: 9
    }
  );

  assert.equal(result.eligible, false);
});

test("starter-active setting is preserved", () => {
  const result = check(
    sundayEarly,
    sundayLate,
    strictLeague
  );

  assert.equal(
    result.starterActiveLockEnabled,
    true
  );
});
