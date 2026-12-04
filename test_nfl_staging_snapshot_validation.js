"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  validateStagingSnapshot
} = require("./nfl_staging_snapshot_validation.js");

function validSnapshot() {
  return {
    season: 2026,
    week: 13,
    season_type: "REG",
    generated_at: "2026-12-04T01:43:00.000Z",
    staging_only: true,
    production_verified: 0,
    team_calendars: {
      SF: {
        team: "SF"
      }
    },
    teams_without_games: [],
    events: [
      {
        player: "Example Player",
        team: "SF",
        practice_date: "2026-12-03",
        status: "LP",
        production_eligible: false
      }
    ]
  };
}

function assertInvalid(snapshot, code, path) {
  const result = validateStagingSnapshot(snapshot);

  assert.equal(result.valid, false);
  assert.ok(result.error_count > 0);
  assert.equal(
    result.error_count,
    result.errors.length
  );

  assert.ok(
    result.errors.some(error =>
      error.code === code &&
      error.path === path
    ),
    `Expected ${code} at ${path}: ` +
      JSON.stringify(result.errors)
  );
}

test("accepts a structurally valid staging snapshot", () => {
  const result = validateStagingSnapshot(
    validSnapshot()
  );

  assert.deepEqual(result, {
    valid: true,
    error_count: 0,
    errors: []
  });
});

test("rejects invalid snapshot root values", () => {
  for (const value of [
    null,
    undefined,
    [],
    "",
    42,
    true
  ]) {
    assertInvalid(
      value,
      "INVALID_SNAPSHOT",
      "$"
    );
  }
});

test("rejects missing or invalid staging-only flags", () => {
  for (const value of [
    undefined,
    null,
    false,
    "true",
    1
  ]) {
    const snapshot = validSnapshot();

    snapshot.staging_only = value;

    assertInvalid(
      snapshot,
      "INVALID_STAGING_FLAG",
      "staging_only"
    );
  }
});

test("rejects invalid production verification counts", () => {
  for (const value of [
    undefined,
    null,
    1,
    -1,
    "0",
    false
  ]) {
    const snapshot = validSnapshot();

    snapshot.production_verified = value;

    assertInvalid(
      snapshot,
      "INVALID_PRODUCTION_VERIFIED",
      "production_verified"
    );
  }
});

test("rejects invalid season values", () => {
  for (const value of [
    undefined,
    null,
    "2026",
    2026.5,
    NaN
  ]) {
    const snapshot = validSnapshot();

    snapshot.season = value;

    assertInvalid(
      snapshot,
      "INVALID_SEASON",
      "season"
    );
  }
});

test("rejects invalid week values", () => {
  for (const value of [
    undefined,
    null,
    "13",
    13.5,
    NaN
  ]) {
    const snapshot = validSnapshot();

    snapshot.week = value;

    assertInvalid(
      snapshot,
      "INVALID_WEEK",
      "week"
    );
  }
});

test("accepts supported season types", () => {
  for (const value of [
    "REG",
    "PRE",
    "POST"
  ]) {
    const snapshot = validSnapshot();

    snapshot.season_type = value;

    assert.equal(
      validateStagingSnapshot(snapshot).valid,
      true
    );
  }
});

test("rejects unsupported season types", () => {
  for (const value of [
    undefined,
    null,
    "",
    "REGULAR",
    "reg",
    2
  ]) {
    const snapshot = validSnapshot();

    snapshot.season_type = value;

    assertInvalid(
      snapshot,
      "INVALID_SEASON_TYPE",
      "season_type"
    );
  }
});

test("rejects missing or invalid generation timestamps", () => {
  for (const value of [
    undefined,
    null,
    "",
    "not-a-date"
  ]) {
    const snapshot = validSnapshot();

    snapshot.generated_at = value;

    assertInvalid(
      snapshot,
      "INVALID_GENERATED_AT",
      "generated_at"
    );
  }
});

test("rejects missing or invalid team calendars", () => {
  for (const value of [
    undefined,
    null,
    [],
    "",
    true,
    42
  ]) {
    const snapshot = validSnapshot();

    snapshot.team_calendars = value;

    assertInvalid(
      snapshot,
      "INVALID_TEAM_CALENDARS",
      "team_calendars"
    );
  }
});

test("rejects missing or invalid teams-without-games arrays", () => {
  for (const value of [
    undefined,
    null,
    {},
    "",
    true,
    42
  ]) {
    const snapshot = validSnapshot();

    snapshot.teams_without_games = value;

    assertInvalid(
      snapshot,
      "INVALID_TEAMS_WITHOUT_GAMES",
      "teams_without_games"
    );
  }
});

test("rejects missing or invalid practice event arrays", () => {
  for (const value of [
    undefined,
    null,
    {},
    "",
    true,
    42
  ]) {
    const snapshot = validSnapshot();

    snapshot.events = value;

    assertInvalid(
      snapshot,
      "INVALID_EVENTS",
      "events"
    );
  }
});

test("rejects invalid individual practice events", () => {
  for (const value of [
    null,
    undefined,
    [],
    "",
    true,
    42
  ]) {
    const snapshot = validSnapshot();

    snapshot.events = [value];

    assertInvalid(
      snapshot,
      "INVALID_EVENT",
      "events[0]"
    );
  }
});

test("rejects events without explicit production ineligibility", () => {
  for (const value of [
    undefined,
    null,
    true,
    "false",
    0
  ]) {
    const snapshot = validSnapshot();

    snapshot.events[0].production_eligible =
      value;

    assertInvalid(
      snapshot,
      "INVALID_PRODUCTION_ELIGIBILITY",
      "events[0].production_eligible"
    );
  }
});

test("validates production eligibility for every event", () => {
  const snapshot = validSnapshot();

  snapshot.events.push({
    production_eligible: false
  });

  snapshot.events.push({
    production_eligible: true
  });

  assertInvalid(
    snapshot,
    "INVALID_PRODUCTION_ELIGIBILITY",
    "events[2].production_eligible"
  );
});

test("rejects raw collection snapshot missing reporting calendars", () => {
  const snapshot = validSnapshot();

  delete snapshot.team_calendars;
  delete snapshot.teams_without_games;

  snapshot.events = Array.from(
    { length: 623 },
    (_, index) => ({
      player: `Example Player ${index}`,
      production_eligible: false
    })
  );

  const result = validateStagingSnapshot(snapshot);

  assert.equal(result.valid, false);
  assert.equal(result.error_count, 2);

  assert.deepEqual(
    result.errors.map(error => error.code),
    [
      "INVALID_TEAM_CALENDARS",
      "INVALID_TEAMS_WITHOUT_GAMES"
    ]
  );
});

test("reports multiple independent validation failures", () => {
  const snapshot = validSnapshot();

  snapshot.staging_only = false;
  snapshot.production_verified = 1;
  snapshot.week = "13";
  snapshot.generated_at = "invalid";
  snapshot.events[0].production_eligible = true;

  const result = validateStagingSnapshot(snapshot);

  assert.equal(result.valid, false);
  assert.equal(result.error_count, 5);

  assert.deepEqual(
    result.errors.map(error => error.code),
    [
      "INVALID_STAGING_FLAG",
      "INVALID_PRODUCTION_VERIFIED",
      "INVALID_WEEK",
      "INVALID_GENERATED_AT",
      "INVALID_PRODUCTION_ELIGIBILITY"
    ]
  );
});

test("provides actionable structured validation diagnostics", () => {
  const snapshot = validSnapshot();

  delete snapshot.team_calendars;

  const result = validateStagingSnapshot(snapshot);

  assert.equal(result.error_count, 1);

  const error = result.errors[0];

  assert.equal(
    error.code,
    "INVALID_TEAM_CALENDARS"
  );

  assert.equal(
    error.path,
    "team_calendars"
  );

  assert.equal(typeof error.message, "string");
  assert.ok(error.message.length > 0);
});

test("does not modify the supplied snapshot", () => {
  const snapshot = validSnapshot();

  const original = JSON.parse(
    JSON.stringify(snapshot)
  );

  validateStagingSnapshot(snapshot);

  assert.deepEqual(snapshot, original);
});

test("does not retain errors between validation calls", () => {
  const invalid = validSnapshot();

  delete invalid.team_calendars;

  assert.equal(
    validateStagingSnapshot(invalid).valid,
    false
  );

  assert.deepEqual(
    validateStagingSnapshot(validSnapshot()),
    {
      valid: true,
      error_count: 0,
      errors: []
    }
  );
});

test("accepts an empty events array for structural validation only", () => {
  const snapshot = validSnapshot();

  snapshot.events = [];

  assert.equal(
    validateStagingSnapshot(snapshot).valid,
    true
  );
});

test("accepts empty calendar objects for structural validation only", () => {
  const snapshot = validSnapshot();

  snapshot.team_calendars = {};

  assert.equal(
    validateStagingSnapshot(snapshot).valid,
    true
  );
});
