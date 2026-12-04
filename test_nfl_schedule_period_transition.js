"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  resolveSchedulePeriod
} = require("./nfl_schedule_period_transition.js");

function fixtures() {
  const previous = {
    season: 2026,
    week: 13,
    season_type: "REG",

    games: [
      {
        game_id: "401873096",
        home_team: "LAR",
        away_team: "KC",
        kickoff: "2026-12-04T01:15:00Z",
        game_state: "SCHEDULED"
      },
      {
        game_id: "401873095",
        home_team: "NYG",
        away_team: "SF",
        kickoff: "2026-12-06T18:00:00Z",
        game_state: "SCHEDULED"
      }
    ],

    events: [
      {
        game_id: "401873095",
        team: "SF",
        practice_date: "2026-12-02",
        status: "DNP"
      },
      {
        game_id: "401873095",
        team: "SF",
        practice_date: "2026-12-03",
        status: "LP"
      }
    ]
  };

  const sleeper = {
    source: "Sleeper",
    season: 2026,
    week: 13,
    season_type: "REG",
    game_count: 2,

    games: [
      {
        canonical_game_id: "2026:REG:13:KC:LAR",
        sleeper_game_id: "202611332",
        home_team: "LAR",
        away_team: "KC",
        game_date: "2026-12-03",
        kickoff: "2026-12-04T01:15:00.000Z",
        game_state: "FINAL",
        canceled: false
      },
      {
        canonical_game_id: "2026:REG:13:SF:NYG",
        sleeper_game_id: "202611323",
        home_team: "NYG",
        away_team: "SF",
        game_date: "2026-12-06",
        kickoff: "2026-12-06T18:00:00.000Z",
        game_state: "SCHEDULED",
        canceled: false
      }
    ]
  };

  return {
    previous,
    sleeper
  };
}

function nextWeekSchedule() {
  return {
    source: "Sleeper",
    season: 2026,
    week: 14,
    season_type: "REG",
    game_count: 2,

    games: [
      {
        canonical_game_id: "2026:REG:14:LAR:SF",
        sleeper_game_id: "example-week14-game1",
        home_team: "SF",
        away_team: "LAR",
        game_date: "2026-12-13",
        kickoff: "2026-12-13T21:25:00.000Z",
        game_state: "SCHEDULED",
        canceled: false
      },
      {
        canonical_game_id: "2026:REG:14:KC:CIN",
        sleeper_game_id: "example-week14-game2",
        home_team: "CIN",
        away_team: "KC",
        game_date: "2026-12-13",
        kickoff: "2026-12-13T18:00:00.000Z",
        game_state: "SCHEDULED",
        canceled: false
      }
    ]
  };
}

function assertValid(previous, sleeper) {
  const result = resolveSchedulePeriod(
    previous,
    sleeper
  );

  assert.equal(
    result.valid,
    true,
    JSON.stringify(result.errors)
  );

  assert.equal(result.error_count, 0);
  assert.deepEqual(result.errors, []);
  assert.ok(result.transition);
  assert.ok(result.schedule);
  assert.ok(Array.isArray(result.identities));

  return result;
}

function assertInvalid(previous, sleeper, code) {
  const result = resolveSchedulePeriod(
    previous,
    sleeper
  );

  assert.equal(result.valid, false);
  assert.equal(result.transition, null);
  assert.equal(result.schedule, null);
  assert.equal(result.identities, null);

  assert.equal(
    result.error_count,
    result.errors.length
  );

  assert.ok(
    result.errors.some(
      error => error.code === code
    ),
    `Expected ${code}: ` +
      JSON.stringify(result.errors)
  );

  return result;
}

test("initializes schedule without previous snapshot", () => {
  const f = fixtures();

  const result = assertValid(
    null,
    f.sleeper
  );

  assert.equal(
    result.transition.type,
    "INITIAL_SCHEDULE"
  );

  assert.equal(
    result.transition.previous_period,
    null
  );
});

test("assigns Sleeper operational IDs during initialization", () => {
  const f = fixtures();

  const result = assertValid(
    null,
    f.sleeper
  );

  for (const game of result.schedule.games) {
    assert.equal(
      game.game_id,
      game.sleeper_game_id
    );
  }
});

test("creates identity mappings without legacy IDs", () => {
  const f = fixtures();

  const result = assertValid(
    null,
    f.sleeper
  );

  for (const identity of result.identities) {
    assert.equal(
      identity.operational_game_id,
      identity.sleeper_game_id
    );

    assert.equal(
      identity.legacy_game_id,
      null
    );
  }
});

test("recognizes same-period transition", () => {
  const f = fixtures();

  const result = assertValid(
    f.previous,
    f.sleeper
  );

  assert.equal(
    result.transition.type,
    "SAME_PERIOD"
  );

  assert.equal(
    result.transition.preserve_existing_game_ids,
    true
  );

  assert.equal(
    result.transition.initialize_new_game_ids,
    false
  );
});

test("preserves existing operational IDs during same week", () => {
  const f = fixtures();

  const result = assertValid(
    f.previous,
    f.sleeper
  );

  assert.deepEqual(
    result.schedule.games
      .map(game => game.game_id)
      .sort(),
    ["401873095", "401873096"]
  );
});

test("preserves historical event references during same week", () => {
  const f = fixtures();

  const result = assertValid(
    f.previous,
    f.sleeper
  );

  const operationalIds = new Set(
    result.schedule.games.map(
      game => game.game_id
    )
  );

  for (const event of f.previous.events) {
    assert.ok(
      operationalIds.has(event.game_id)
    );
  }
});

test("accepts consecutive reporting-week transition", () => {
  const f = fixtures();

  const result = assertValid(
    f.previous,
    nextWeekSchedule()
  );

  assert.equal(
    result.transition.type,
    "NEXT_REPORTING_WEEK"
  );

  assert.equal(
    result.transition.previous_period.week,
    13
  );

  assert.equal(
    result.transition.current_period.week,
    14
  );
});

test("initializes new Sleeper IDs for next reporting week", () => {
  const f = fixtures();

  const result = assertValid(
    f.previous,
    nextWeekSchedule()
  );

  assert.equal(
    result.transition.initialize_new_game_ids,
    true
  );

  assert.equal(
    result.transition.preserve_existing_game_ids,
    false
  );

  for (const game of result.schedule.games) {
    assert.equal(
      game.game_id,
      game.sleeper_game_id
    );
  }
});

test("does not transfer previous-week practice observations", () => {
  const f = fixtures();

  const result = assertValid(
    f.previous,
    nextWeekSchedule()
  );

  assert.equal(
    result.transition.carry_forward_practice_events,
    false
  );

  assert.equal(
    Object.hasOwn(result.schedule, "events"),
    false
  );

  assert.equal(f.previous.events.length, 2);
});

test("schedule transition never authorizes publication", () => {
  const f = fixtures();

  for (const [previous, sleeper] of [
    [null, f.sleeper],
    [f.previous, f.sleeper],
    [f.previous, nextWeekSchedule()]
  ]) {
    const result = assertValid(
      previous,
      sleeper
    );

    assert.equal(
      result.transition.publication_authorized,
      false
    );
  }
});

test("rejects backward reporting-week transition", () => {
  const f = fixtures();

  f.previous.week = 14;

  assertInvalid(
    f.previous,
    f.sleeper,
    "BACKWARD_REPORTING_PERIOD"
  );
});

test("rejects skipped reporting weeks", () => {
  const f = fixtures();

  f.previous.week = 11;

  assertInvalid(
    f.previous,
    f.sleeper,
    "SKIPPED_REPORTING_PERIOD"
  );
});

test("rejects unverified new-season transition", () => {
  const f = fixtures();

  f.previous.season = 2025;

  assertInvalid(
    f.previous,
    f.sleeper,
    "SEASON_TRANSITION_REQUIRES_VALIDATION"
  );
});

test("rejects unsupported postseason schedule", () => {
  const f = fixtures();

  f.sleeper.season_type = "POST";

  assertInvalid(
    f.previous,
    f.sleeper,
    "INVALID_TRANSITION_SCHEDULE"
  );
});

test("rejects invalid previous reporting period", () => {
  const f = fixtures();

  f.previous.week = 0;

  assertInvalid(
    f.previous,
    f.sleeper,
    "INVALID_PREVIOUS_TRANSITION_PERIOD"
  );
});

test("rejects missing Sleeper schedule", () => {
  const f = fixtures();

  assertInvalid(
    f.previous,
    null,
    "INVALID_TRANSITION_SCHEDULE"
  );
});

test("rejects unexpected schedule provider", () => {
  const f = fixtures();

  f.sleeper.source = "Unknown";

  assertInvalid(
    f.previous,
    f.sleeper,
    "INVALID_TRANSITION_SCHEDULE"
  );
});

test("rejects inconsistent schedule game count", () => {
  const f = fixtures();

  f.sleeper.game_count = 3;

  assertInvalid(
    f.previous,
    f.sleeper,
    "INVALID_TRANSITION_SCHEDULE"
  );
});

test("rejects invalid Sleeper game identity", () => {
  const f = fixtures();

  f.sleeper.games[0].canonical_game_id =
    "incorrect";

  assertInvalid(
    f.previous,
    f.sleeper,
    "INVALID_TRANSITION_GAME_IDENTITY"
  );
});

test("rejects duplicate Sleeper game IDs", () => {
  const f = fixtures();

  f.sleeper.games[1].sleeper_game_id =
    f.sleeper.games[0].sleeper_game_id;

  assertInvalid(
    f.previous,
    f.sleeper,
    "DUPLICATE_TRANSITION_GAME_IDENTITY"
  );
});

test("rejects conflicting historical Sleeper ID", () => {
  const f = fixtures();

  f.previous.games[0].sleeper_game_id =
    "conflicting-id";

  assertInvalid(
    f.previous,
    f.sleeper,
    "CONFLICTING_SLEEPER_GAME_ID"
  );
});

test("rejects missing historical game during same period", () => {
  const f = fixtures();

  f.previous.games.pop();

  assertInvalid(
    f.previous,
    f.sleeper,
    "UNMAPPED_SLEEPER_GAME"
  );
});

test("does not modify previous snapshot or Sleeper schedule", () => {
  const f = fixtures();

  const original = JSON.parse(
    JSON.stringify(f)
  );

  assertValid(
    f.previous,
    f.sleeper
  );

  assertValid(
    f.previous,
    nextWeekSchedule()
  );

  assert.deepEqual(f, original);
});

test("returns deterministic initialized schedule ordering", () => {
  const f = fixtures();

  const first = assertValid(
    null,
    f.sleeper
  );

  f.sleeper.games.reverse();

  const second = assertValid(
    null,
    f.sleeper
  );

  assert.deepEqual(first, second);
});

test("preserves initialized Sleeper IDs on repeated collection", () => {
  const f = fixtures();

  const initialized = assertValid(
    f.previous,
    nextWeekSchedule()
  );

  const repeated = assertValid(
    initialized.schedule,
    nextWeekSchedule()
  );

  assert.equal(
    repeated.transition.type,
    "SAME_PERIOD"
  );

  assert.deepEqual(
    repeated.schedule,
    initialized.schedule
  );

  assert.deepEqual(
    repeated.identities,
    initialized.identities
  );
});
