"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  evaluatePublicationCoverage
} = require("./nfl_staging_publication_coverage.js");

function event(changes = {}) {
  return {
    team: "SF",
    game_id: "401873096",
    player: "Example Player",
    practice_date: "2026-12-02",
    status: "LP",
    production_eligible: false,
    ...changes
  };
}

function snapshot() {
  return {
    season: 2026,
    week: 13,
    season_type: "REG",
    generated_at: "2026-12-04T04:00:00.000Z",
    staging_only: true,
    production_verified: 0,
    team_calendars: {
      SF: { team: "SF" },
      NYG: { team: "NYG" }
    },
    teams_without_games: ["BAL", "IND"],
    events: [
      event(),
      event({
        practice_date: "2026-12-03",
        status: "FP"
      })
    ]
  };
}

function assertInvalid(result, code, path) {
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

test("permits removal only with clearly excluded historical positions", () => {
  for (const position of ["LB", "OT", "P", "RB", "UNKNOWN", ""]) {
    const published = snapshot();
    published.events[0].observations = [{ position }];
    const candidate = snapshot();
    candidate.events.shift();
    const result = evaluatePublicationCoverage(candidate, published);
    assert.equal(result.valid, ["LB", "OT", "P"].includes(position));
  }
});

test("protects conflicting dated position evidence", () => {
  const published = snapshot();
  published.events[0].observations = [{ position: "LB" }];
  published.events[0].dated_evidence = { observations: [{ position: "RB" }] };
  const candidate = snapshot();
  candidate.events.shift();
  assertInvalid(evaluatePublicationCoverage(candidate, published),
    "MISSING_PUBLISHED_EVENT", "candidate.events");
});

test("accepts complete historical event coverage", () => {
  const result = evaluatePublicationCoverage(
    snapshot(),
    snapshot()
  );

  assert.equal(result.valid, true);
  assert.equal(result.error_count, 0);
  assert.deepEqual(result.errors, []);

  assert.deepEqual(result.metrics, {
    published_events: 2,
    candidate_events: 2,
    retained_events: 2,
    added_events: 0,
    missing_events: 0,
    published_calendars: 2,
    candidate_calendars: 2,
    missing_calendars: 0
  });
});

test("accepts additional practice observations when history is preserved", () => {
  const candidate = snapshot();

  candidate.events.push(
    event({
      practice_date: "2026-12-04",
      status: "FP"
    })
  );

  const result = evaluatePublicationCoverage(
    candidate,
    snapshot()
  );

  assert.equal(result.valid, true);
  assert.equal(result.metrics.retained_events, 2);
  assert.equal(result.metrics.added_events, 1);
  assert.equal(result.metrics.missing_events, 0);
});

test("rejects missing previously published practice observations", () => {
  const candidate = snapshot();

  candidate.events.shift();

  const result = evaluatePublicationCoverage(
    candidate,
    snapshot()
  );

  assertInvalid(
    result,
    "MISSING_PUBLISHED_EVENT",
    "candidate.events"
  );

  assert.equal(result.metrics.missing_events, 1);
  assert.equal(result.metrics.retained_events, 1);
});

test("rejects historical losses even when total event count increases", () => {
  const candidate = snapshot();

  candidate.events.shift();

  candidate.events.push(
    event({
      practice_date: "2026-12-04"
    }),
    event({
      player: "Another Player",
      practice_date: "2026-12-04"
    })
  );

  const result = evaluatePublicationCoverage(
    candidate,
    snapshot()
  );

  assertInvalid(
    result,
    "MISSING_PUBLISHED_EVENT",
    "candidate.events"
  );

  assert.equal(result.metrics.published_events, 2);
  assert.equal(result.metrics.candidate_events, 3);
  assert.equal(result.metrics.retained_events, 1);
  assert.equal(result.metrics.added_events, 2);
  assert.equal(result.metrics.missing_events, 1);
});

test("rejects an empty candidate events array when published history exists", () => {
  const candidate = snapshot();

  candidate.events = [];

  const result = evaluatePublicationCoverage(
    candidate,
    snapshot()
  );

  assertInvalid(
    result,
    "MISSING_PUBLISHED_EVENT",
    "candidate.events"
  );

  assert.equal(result.metrics.missing_events, 2);
});

test("allows participation status corrections without losing event identity", () => {
  const candidate = snapshot();

  candidate.events[0].status = "DNP";
  candidate.events[1].status = "LP";

  const result = evaluatePublicationCoverage(
    candidate,
    snapshot()
  );

  assert.equal(result.valid, true);
  assert.equal(result.metrics.retained_events, 2);
  assert.equal(result.metrics.missing_events, 0);
  assert.equal(result.metrics.added_events, 0);
});

test("normalizes player name capitalization and surrounding whitespace", () => {
  const candidate = snapshot();

  candidate.events[0].player =
    "  EXAMPLE PLAYER  ";

  const result = evaluatePublicationCoverage(
    candidate,
    snapshot()
  );

  assert.equal(result.valid, true);
  assert.equal(result.metrics.retained_events, 2);
});

test("accepts equivalent numeric and string game identities", () => {
  const candidate = snapshot();

  candidate.events[0].game_id = 401873096;

  const result = evaluatePublicationCoverage(
    candidate,
    snapshot()
  );

  assert.equal(result.valid, true);
  assert.equal(result.metrics.retained_events, 2);
});

test("blocks unresolved player name spelling changes", () => {
  const candidate = snapshot();

  candidate.events[0].player =
    "Example Playerr";

  const result = evaluatePublicationCoverage(
    candidate,
    snapshot()
  );

  assertInvalid(
    result,
    "MISSING_PUBLISHED_EVENT",
    "candidate.events"
  );

  assert.equal(result.metrics.missing_events, 1);
  assert.equal(result.metrics.added_events, 1);
});

test("treats different team game and practice date identities separately", () => {
  for (const changes of [
    { team: "NYG" },
    { game_id: "401873097" },
    { practice_date: "2026-12-04" }
  ]) {
    const candidate = snapshot();

    Object.assign(
      candidate.events[0],
      changes
    );

    const result = evaluatePublicationCoverage(
      candidate,
      snapshot()
    );

    assertInvalid(
      result,
      "MISSING_PUBLISHED_EVENT",
      "candidate.events"
    );

    assert.equal(result.metrics.missing_events, 1);
    assert.equal(result.metrics.added_events, 1);
  }
});

test("rejects duplicate candidate practice events", () => {
  const candidate = snapshot();

  candidate.events.push({
    ...candidate.events[0]
  });

  assertInvalid(
    evaluatePublicationCoverage(
      candidate,
      snapshot()
    ),
    "DUPLICATE_COVERAGE_EVENT",
    "candidate.events[2]"
  );
});

test("rejects duplicates with equivalent normalized identities", () => {
  const candidate = snapshot();

  candidate.events.push({
    ...candidate.events[0],
    player: " EXAMPLE PLAYER ",
    game_id: 401873096
  });

  assertInvalid(
    evaluatePublicationCoverage(
      candidate,
      snapshot()
    ),
    "DUPLICATE_COVERAGE_EVENT",
    "candidate.events[2]"
  );
});

test("rejects duplicate published practice events", () => {
  const published = snapshot();

  published.events.push({
    ...published.events[0]
  });

  assertInvalid(
    evaluatePublicationCoverage(
      snapshot(),
      published
    ),
    "DUPLICATE_COVERAGE_EVENT",
    "published.events[2]"
  );
});

test("rejects invalid practice event team identities", () => {
  for (const team of [
    undefined,
    null,
    "",
    " ",
    42
  ]) {
    const candidate = snapshot();

    candidate.events[0].team = team;

    assertInvalid(
      evaluatePublicationCoverage(
        candidate,
        snapshot()
      ),
      "INVALID_COVERAGE_EVENT_IDENTITY",
      "candidate.events[0]"
    );
  }
});

test("rejects invalid practice event game identities", () => {
  for (const gameId of [
    undefined,
    null,
    "",
    " ",
    0,
    -1,
    1.5,
    true,
    {}
  ]) {
    const candidate = snapshot();

    candidate.events[0].game_id = gameId;

    assertInvalid(
      evaluatePublicationCoverage(
        candidate,
        snapshot()
      ),
      "INVALID_COVERAGE_EVENT_IDENTITY",
      "candidate.events[0]"
    );
  }
});

test("rejects invalid practice event player identities", () => {
  for (const player of [
    undefined,
    null,
    "",
    " ",
    42
  ]) {
    const candidate = snapshot();

    candidate.events[0].player = player;

    assertInvalid(
      evaluatePublicationCoverage(
        candidate,
        snapshot()
      ),
      "INVALID_COVERAGE_EVENT_IDENTITY",
      "candidate.events[0]"
    );
  }
});

test("rejects malformed and impossible practice dates", () => {
  for (const date of [
    undefined,
    null,
    "",
    "not-a-date",
    "2026-12-2",
    "2026-02-30",
    "2026-13-01",
    "2026-12-02T00:00:00Z"
  ]) {
    const candidate = snapshot();

    candidate.events[0].practice_date = date;

    assertInvalid(
      evaluatePublicationCoverage(
        candidate,
        snapshot()
      ),
      "INVALID_COVERAGE_EVENT_IDENTITY",
      "candidate.events[0]"
    );
  }
});

test("rejects invalid published event identities", () => {
  const published = snapshot();

  delete published.events[0].game_id;

  assertInvalid(
    evaluatePublicationCoverage(
      snapshot(),
      published
    ),
    "INVALID_COVERAGE_EVENT_IDENTITY",
    "published.events[0]"
  );
});

test("rejects missing previously published team calendars", () => {
  const candidate = snapshot();

  delete candidate.team_calendars.NYG;

  const result = evaluatePublicationCoverage(
    candidate,
    snapshot()
  );

  assertInvalid(
    result,
    "MISSING_PUBLISHED_TEAM_CALENDAR",
    "candidate.team_calendars.NYG"
  );

  assert.equal(result.metrics.published_calendars, 2);
  assert.equal(result.metrics.candidate_calendars, 1);
  assert.equal(result.metrics.missing_calendars, 1);
});

test("accepts additional team calendars when existing calendars are preserved", () => {
  const candidate = snapshot();

  candidate.team_calendars.PHI = {
    team: "PHI"
  };

  const result = evaluatePublicationCoverage(
    candidate,
    snapshot()
  );

  assert.equal(result.valid, true);
  assert.equal(result.metrics.candidate_calendars, 3);
  assert.equal(result.metrics.missing_calendars, 0);
});

test("rejects empty candidate reporting calendars", () => {
  const candidate = snapshot();

  candidate.team_calendars = {};

  assertInvalid(
    evaluatePublicationCoverage(
      candidate,
      snapshot()
    ),
    "EMPTY_CANDIDATE_CALENDARS",
    "candidate.team_calendars"
  );
});

test("rejects empty published reporting calendars", () => {
  const published = snapshot();

  published.team_calendars = {};

  assertInvalid(
    evaluatePublicationCoverage(
      snapshot(),
      published
    ),
    "EMPTY_PUBLISHED_CALENDARS",
    "published.team_calendars"
  );
});

test("rejects missing previously published inactive teams", () => {
  const candidate = snapshot();

  candidate.teams_without_games = ["BAL"];

  assertInvalid(
    evaluatePublicationCoverage(
      candidate,
      snapshot()
    ),
    "MISSING_PUBLISHED_INACTIVE_TEAM",
    "candidate.teams_without_games"
  );
});

test("rejects unexpected inactive teams", () => {
  const candidate = snapshot();

  candidate.teams_without_games.push("SF");

  assertInvalid(
    evaluatePublicationCoverage(
      candidate,
      snapshot()
    ),
    "UNEXPECTED_INACTIVE_TEAM",
    "candidate.teams_without_games"
  );
});

test("accepts equivalent inactive team lists in different orders", () => {
  const candidate = snapshot();

  candidate.teams_without_games.reverse();

  const result = evaluatePublicationCoverage(
    candidate,
    snapshot()
  );

  assert.equal(result.valid, true);
  assert.equal(result.error_count, 0);
});

test("rejects coverage comparisons across different reporting periods", () => {
  for (const changes of [
    { season: 2027 },
    { week: 14 },
    { season_type: "POST" }
  ]) {
    const candidate = {
      ...snapshot(),
      ...changes
    };

    assertInvalid(
      evaluatePublicationCoverage(
        candidate,
        snapshot()
      ),
      "COVERAGE_PERIOD_MISMATCH",
      "candidate"
    );
  }
});

test("rejects structurally invalid candidate snapshots", () => {
  const candidate = snapshot();

  delete candidate.team_calendars;

  assertInvalid(
    evaluatePublicationCoverage(
      candidate,
      snapshot()
    ),
    "INVALID_TEAM_CALENDARS",
    "candidate.team_calendars"
  );
});

test("rejects structurally invalid published snapshots", () => {
  const published = snapshot();

  published.events[0].production_eligible = true;

  assertInvalid(
    evaluatePublicationCoverage(
      snapshot(),
      published
    ),
    "INVALID_PRODUCTION_ELIGIBILITY",
    "published.events[0].production_eligible"
  );
});

test("does not modify candidate or published snapshots", () => {
  const candidate = snapshot();
  const published = snapshot();

  const original = JSON.parse(
    JSON.stringify({
      candidate,
      published
    })
  );

  evaluatePublicationCoverage(
    candidate,
    published
  );

  assert.deepEqual(
    { candidate, published },
    original
  );
});

test("does not retain errors or metrics between coverage evaluations", () => {
  const candidate = snapshot();

  candidate.events = [];

  assert.equal(
    evaluatePublicationCoverage(
      candidate,
      snapshot()
    ).valid,
    false
  );

  const result = evaluatePublicationCoverage(
    snapshot(),
    snapshot()
  );

  assert.equal(result.valid, true);
  assert.equal(result.error_count, 0);
  assert.equal(result.metrics.missing_events, 0);
  assert.equal(result.metrics.retained_events, 2);
});
