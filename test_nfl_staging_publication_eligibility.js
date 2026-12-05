"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  evaluatePublicationEligibility
} = require("./nfl_staging_publication_eligibility.js");

const fixedNow = Date.parse(
  "2026-12-04T05:00:00.000Z"
);

function snapshot(
  generatedAt = "2026-12-04T04:00:00.000Z"
) {
  return {
    season: 2026,
    week: 13,
    season_type: "REG",
    generated_at: generatedAt,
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
        game_id: "401873096",
        practice_date: "2026-12-03",
        status: "LP",
        production_eligible: false
      }
    ]
  };
}

function publishedSnapshot() {
  const published = snapshot(
    "2026-12-04T01:43:00.000Z"
  );

  published.events[0].status = "DNP";

  return published;
}
function evaluationOptions(changes = {}) {
  return {
    expectedPeriod: {
      season: 2026,
      week: 13,
      season_type: "REG"
    },
    now: fixedNow,
    ...changes
  };
}

function evaluate(
  candidate = snapshot(),
  published = publishedSnapshot(),
  options = evaluationOptions()
) {
  return evaluatePublicationEligibility(
    candidate,
    published,
    options
  );
}

function assertBlocked(result, code, path) {
  assert.equal(result.eligible, false);
  assert.equal(result.decision, "BLOCK");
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

test("valid newer same-period snapshot continues validation", () => {
  assert.deepEqual(evaluate(), {
    eligible: false,
    decision: "CONTINUE_VALIDATION",
    error_count: 0,
    errors: []
  });
});

test("foundational validation never authorizes publication", () => {
  const result = evaluate();

  assert.equal(result.eligible, false);
  assert.notEqual(result.decision, "PUBLISH");
});

test("rejects invalid candidate snapshot roots", () => {
  for (const candidate of [
    null,
    [],
    "",
    42,
    true
  ]) {
    assertBlocked(
      evaluate(candidate),
      "INVALID_SNAPSHOT",
      "candidate.$"
    );
  }
});

test("rejects candidate missing reporting calendars", () => {
  const candidate = snapshot();

  delete candidate.team_calendars;
  delete candidate.teams_without_games;

  const result = evaluate(candidate);

  assertBlocked(
    result,
    "INVALID_TEAM_CALENDARS",
    "candidate.team_calendars"
  );

  assertBlocked(
    result,
    "INVALID_TEAMS_WITHOUT_GAMES",
    "candidate.teams_without_games"
  );
});

test("rejects unsafe candidate production flags", () => {
  const candidate = snapshot();

  candidate.staging_only = false;
  candidate.production_verified = 1;
  candidate.events[0].production_eligible = true;

  const result = evaluate(candidate);

  assertBlocked(
    result,
    "INVALID_STAGING_FLAG",
    "candidate.staging_only"
  );

  assertBlocked(
    result,
    "INVALID_PRODUCTION_VERIFIED",
    "candidate.production_verified"
  );

  assertBlocked(
    result,
    "INVALID_PRODUCTION_ELIGIBILITY",
    "candidate.events[0].production_eligible"
  );
});

test("rejects candidate with invalid normalized reporting period", () => {
  for (const changes of [
    { season: 1999 },
    { season: 2101 },
    { week: 0 },
    { week: 23 }
  ]) {
    const candidate = {
      ...snapshot(),
      ...changes
    };

    assertBlocked(
      evaluate(candidate),
      "INVALID_CANDIDATE_PERIOD",
      "candidate"
    );
  }
});

test("requires independently established expected reporting period", () => {
  for (const expectedPeriod of [
    undefined,
    null,
    {},
    { season: 2026 },
    {
      season: 2026,
      week: 0,
      season_type: "REG"
    }
  ]) {
    assertBlocked(
      evaluate(
        snapshot(),
        publishedSnapshot(),
        evaluationOptions({ expectedPeriod })
      ),
      "EXPECTED_PERIOD_UNAVAILABLE",
      "options.expectedPeriod"
    );
  }
});

test("rejects candidate from incorrect season", () => {
  const candidate = snapshot();

  candidate.season = 2025;

  assertBlocked(
    evaluate(candidate),
    "CANDIDATE_PERIOD_MISMATCH",
    "candidate"
  );
});

test("rejects candidate from incorrect reporting week", () => {
  const candidate = snapshot();

  candidate.week = 12;

  assertBlocked(
    evaluate(candidate),
    "CANDIDATE_PERIOD_MISMATCH",
    "candidate"
  );
});

test("rejects candidate from incorrect season type", () => {
  const candidate = snapshot();

  candidate.season_type = "POST";

  assertBlocked(
    evaluate(candidate),
    "CANDIDATE_PERIOD_MISMATCH",
    "candidate"
  );
});

test("accepts equivalent expected season type representations", () => {
  for (const seasonType of [
    "REG",
    "regular",
    "Regular"
  ]) {
    const result = evaluate(
      snapshot(),
      publishedSnapshot(),
      evaluationOptions({
        expectedPeriod: {
          season: 2026,
          week: 13,
          season_type: seasonType
        }
      })
    );

    assert.equal(
      result.decision,
      "CONTINUE_VALIDATION"
    );

    assert.equal(result.error_count, 0);
  }
});

test("rejects invalid candidate generation timestamp", () => {
  const candidate = snapshot();

  candidate.generated_at = "invalid";

  assertBlocked(
    evaluate(candidate),
    "INVALID_GENERATED_AT",
    "candidate.generated_at"
  );
});

test("rejects future-dated candidate snapshot", () => {
  const candidate = snapshot(
    "2026-12-04T05:05:00.001Z"
  );

  assertBlocked(
    evaluate(candidate),
    "FUTURE_CANDIDATE_TIMESTAMP",
    "candidate.generated_at"
  );
});

test("accepts candidate timestamp equal to evaluation time", () => {
  const candidate = snapshot(
    new Date(fixedNow).toISOString()
  );

  const result = evaluate(candidate);

  assert.equal(
    result.decision,
    "CONTINUE_VALIDATION"
  );

  assert.equal(result.error_count, 0);
});

test("rejects invalid evaluation timestamps", () => {
  for (const now of [
    null,
    NaN,
    Infinity,
    "2026-12-04T05:00:00.000Z",
    new Date("invalid")
  ]) {
    assertBlocked(
      evaluate(
        snapshot(),
        publishedSnapshot(),
        evaluationOptions({ now })
      ),
      "INVALID_EVALUATION_TIME",
      "options.now"
    );
  }
});

test("accepts Date objects as evaluation time", () => {
  const result = evaluate(
    snapshot(),
    publishedSnapshot(),
    evaluationOptions({
      now: new Date(fixedNow)
    })
  );

  assert.equal(
    result.decision,
    "CONTINUE_VALIDATION"
  );

  assert.equal(result.error_count, 0);
});

test("blocks initial publication without production baseline", () => {
  for (const published of [
    null,
    undefined
  ]) {
    assertBlocked(
      evaluatePublicationEligibility(
        snapshot(),
        published,
        evaluationOptions()
      ),
      "PUBLISHED_SNAPSHOT_UNAVAILABLE",
      "published"
    );
  }
});

test("rejects structurally invalid production baseline", () => {
  const published = publishedSnapshot();

  delete published.team_calendars;

  assertBlocked(
    evaluate(snapshot(), published),
    "INVALID_TEAM_CALENDARS",
    "published.team_calendars"
  );
});

test("rejects unsafe production baseline flags", () => {
  const published = publishedSnapshot();

  published.events[0].production_eligible = true;

  assertBlocked(
    evaluate(snapshot(), published),
    "INVALID_PRODUCTION_ELIGIBILITY",
    "published.events[0].production_eligible"
  );
});

test("rejects invalid normalized production reporting period", () => {
  const published = publishedSnapshot();

  published.week = 0;

  assertBlocked(
    evaluate(snapshot(), published),
    "INVALID_PUBLISHED_PERIOD",
    "published"
  );
});

test("rejects future-dated production baseline", () => {
  const published = snapshot(
    "2026-12-04T05:05:00.001Z"
  );

  assertBlocked(
    evaluate(snapshot(), published),
    "FUTURE_PUBLISHED_TIMESTAMP",
    "published.generated_at"
  );
});

test("rejects candidate older than production baseline", () => {
  const candidate = snapshot(
    "2026-12-04T01:42:59.999Z"
  );

  assertBlocked(
    evaluate(candidate),
    "OLDER_CANDIDATE_SNAPSHOT",
    "candidate.generated_at"
  );
});

test("rejects candidate with identical generation timestamp", () => {
  const candidate = publishedSnapshot();

  assertBlocked(
    evaluate(candidate),
    "UNCHANGED_CANDIDATE_TIMESTAMP",
    "candidate.generated_at"
  );
});

test("compares equivalent timestamps across timezone representations", () => {
  const candidate = snapshot(
    "2026-12-03T19:43:00-06:00"
  );

  assertBlocked(
    evaluate(candidate),
    "UNCHANGED_CANDIDATE_TIMESTAMP",
    "candidate.generated_at"
  );
});

test("blocks reporting-week transitions pending separate validation", () => {
  const candidate = snapshot();

  candidate.week = 14;

  assertBlocked(
    evaluate(
      candidate,
      publishedSnapshot(),
      evaluationOptions({
        expectedPeriod: {
          season: 2026,
          week: 14,
          season_type: "REG"
        }
      })
    ),
    "REPORTING_PERIOD_TRANSITION_REQUIRED",
    "candidate"
  );
});

test("blocks season transitions pending separate validation", () => {
  const candidate = snapshot();

  candidate.season = 2027;

  assertBlocked(
    evaluate(
      candidate,
      publishedSnapshot(),
      evaluationOptions({
        expectedPeriod: {
          season: 2027,
          week: 13,
          season_type: "REG"
        }
      })
    ),
    "REPORTING_PERIOD_TRANSITION_REQUIRED",
    "candidate"
  );
});

test("blocks season-type transitions pending separate validation", () => {
  const candidate = snapshot();

  candidate.season_type = "POST";

  assertBlocked(
    evaluate(
      candidate,
      publishedSnapshot(),
      evaluationOptions({
        expectedPeriod: {
          season: 2026,
          week: 13,
          season_type: "POST"
        }
      })
    ),
    "REPORTING_PERIOD_TRANSITION_REQUIRED",
    "candidate"
  );
});

test("reports multiple independent publication failures", () => {
  const candidate = snapshot(
    "2026-12-04T01:00:00.000Z"
  );

  candidate.week = 12;

  const result = evaluate(candidate);

  assertBlocked(
    result,
    "CANDIDATE_PERIOD_MISMATCH",
    "candidate"
  );

  assertBlocked(
    result,
    "OLDER_CANDIDATE_SNAPSHOT",
    "candidate.generated_at"
  );

  assertBlocked(
    result,
    "REPORTING_PERIOD_TRANSITION_REQUIRED",
    "candidate"
  );

  assertBlocked(
    result,
    "STALE_CANDIDATE_SNAPSHOT",
    "candidate.generated_at"
  );

  assert.equal(result.error_count, 4);
});

test("does not modify candidate published snapshot or options", () => {
  const candidate = snapshot();
  const published = publishedSnapshot();
  const options = evaluationOptions();

  const original = JSON.parse(
    JSON.stringify({
      candidate,
      published,
      options
    })
  );

  evaluate(candidate, published, options);

  assert.deepEqual(
    { candidate, published, options },
    original
  );
});
test("publication eligibility blocks missing historical practice events", () => {
  const candidate = snapshot();

  candidate.events = [];

  assertBlocked(
    evaluate(candidate),
    "MISSING_PUBLISHED_EVENT",
    "candidate.events"
  );
});

test("publication eligibility blocks historical losses despite increased event count", () => {
  const candidate = snapshot();

  candidate.events = [
    {
      ...candidate.events[0],
      practice_date: "2026-12-04"
    },
    {
      ...candidate.events[0],
      player: "Another Player"
    }
  ];

  assertBlocked(
    evaluate(candidate),
    "MISSING_PUBLISHED_EVENT",
    "candidate.events"
  );
});

test("publication eligibility blocks duplicate practice event identities", () => {
  const candidate = snapshot();

  candidate.events.push({
    ...candidate.events[0]
  });

  assertBlocked(
    evaluate(candidate),
    "DUPLICATE_COVERAGE_EVENT",
    "candidate.events[1]"
  );
});

test("publication eligibility blocks missing historical team calendars", () => {
  const published = publishedSnapshot();

  published.team_calendars.NYG = {
    team: "NYG"
  };

  assertBlocked(
    evaluate(snapshot(), published),
    "MISSING_PUBLISHED_TEAM_CALENDAR",
    "candidate.team_calendars.NYG"
  );
});

test("publication eligibility blocks empty candidate reporting calendars", () => {
  const candidate = snapshot();

  candidate.team_calendars = {};

  assertBlocked(
    evaluate(candidate),
    "EMPTY_CANDIDATE_CALENDARS",
    "candidate.team_calendars"
  );
});

test("publication eligibility blocks unexpected inactive teams", () => {
  const candidate = snapshot();

  candidate.teams_without_games.push("SF");

  assertBlocked(
    evaluate(candidate),
    "UNEXPECTED_INACTIVE_TEAM",
    "candidate.teams_without_games"
  );
});

test("publication eligibility blocks invalid practice event identities", () => {
  const candidate = snapshot();

  delete candidate.events[0].game_id;

  assertBlocked(
    evaluate(candidate),
    "INVALID_COVERAGE_EVENT_IDENTITY",
    "candidate.events[0]"
  );
});

test("publication eligibility accepts additional events when history is preserved", () => {
  const candidate = snapshot();

  candidate.events.push({
    ...candidate.events[0],
    practice_date: "2026-12-04"
  });

  assert.deepEqual(evaluate(candidate), {
    eligible: false,
    decision: "CONTINUE_VALIDATION",
    error_count: 0,
    errors: []
  });
});

test("publication eligibility permits participation corrections through coverage validation", () => {
  const candidate = snapshot();

  candidate.events[0].status = "FP";

  assert.deepEqual(evaluate(candidate), {
    eligible: false,
    decision: "CONTINUE_VALIDATION",
    error_count: 0,
    errors: []
  });
});

test("publication eligibility does not evaluate coverage after foundational failure", () => {
  const candidate = publishedSnapshot();

  candidate.events = [];

  const result = evaluate(candidate);

  assertBlocked(
    result,
    "UNCHANGED_CANDIDATE_TIMESTAMP",
    "candidate.generated_at"
  );

  assert.equal(
    result.errors.some(error =>
      error.code === "MISSING_PUBLISHED_EVENT"
    ),
    false
  );
});

test("publication eligibility skips timestamp-only snapshot updates", () => {
  const published = publishedSnapshot();

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  candidate.generated_at =
    "2026-12-04T04:00:00.000Z";

  assert.deepEqual(
    evaluate(candidate, published),
    {
      eligible: false,
      decision: "SKIP",
      error_count: 0,
      errors: []
    }
  );
});

test("publication eligibility skips operational metadata-only changes", () => {
  const published = publishedSnapshot();

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  candidate.generated_at =
    "2026-12-04T04:00:00.000Z";

  candidate.schedule_generated_at =
    "2026-12-04T03:00:00.000Z";

  candidate.identity_counts = {
    MATCHED: 1
  };

  candidate.preservation = {
    refreshed_events: 1
  };

  candidate.events[0].last_seen_at =
    "2026-12-04T04:00:00.000Z";

  assert.deepEqual(
    evaluate(candidate, published),
    {
      eligible: false,
      decision: "SKIP",
      error_count: 0,
      errors: []
    }
  );
});

test("publication eligibility skips event ordering-only changes", () => {
  const published = publishedSnapshot();

  published.events.push({
    ...published.events[0],
    practice_date: "2026-12-02"
  });

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  candidate.generated_at =
    "2026-12-04T04:00:00.000Z";

  candidate.events.reverse();

  assert.deepEqual(
    evaluate(candidate, published),
    {
      eligible: false,
      decision: "SKIP",
      error_count: 0,
      errors: []
    }
  );
});

test("publication eligibility continues validation for meaningful participation changes", () => {
  assert.deepEqual(evaluate(), {
    eligible: false,
    decision: "CONTINUE_VALIDATION",
    error_count: 0,
    errors: []
  });
});

test("publication eligibility continues validation for new injury descriptions", () => {
  const published = publishedSnapshot();

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  candidate.generated_at =
    "2026-12-04T04:00:00.000Z";

  candidate.events[0].observations = [
    {
      status: "DNP",
      injury: "Ankle"
    }
  ];

  assert.deepEqual(
    evaluate(candidate, published),
    {
      eligible: false,
      decision: "CONTINUE_VALIDATION",
      error_count: 0,
      errors: []
    }
  );
});

test("publication eligibility blocks historical losses despite meaningful changes", () => {
  const candidate = snapshot();

  candidate.events = [];

  assertBlocked(
    evaluate(candidate),
    "MISSING_PUBLISHED_EVENT",
    "candidate.events"
  );
});

test("publication eligibility blocks older snapshots even without meaningful changes", () => {
  const published = publishedSnapshot();

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  candidate.generated_at =
    "2026-12-04T01:00:00.000Z";

  assertBlocked(
    evaluate(candidate, published),
    "OLDER_CANDIDATE_SNAPSHOT",
    "candidate.generated_at"
  );
});

test("publication eligibility blocks identical timestamps before change detection", () => {
  const published = publishedSnapshot();

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  assertBlocked(
    evaluate(candidate, published),
    "UNCHANGED_CANDIDATE_TIMESTAMP",
    "candidate.generated_at"
  );
});

test("publication eligibility never authorizes publication after change detection", () => {
  const published = publishedSnapshot();

  const unchanged = JSON.parse(
    JSON.stringify(published)
  );

  unchanged.generated_at =
    "2026-12-04T04:00:00.000Z";

  for (const result of [
    evaluate(),
    evaluate(unchanged, published)
  ]) {
    assert.equal(result.eligible, false);
    assert.notEqual(result.decision, "PUBLISH");
  }
});

test("publication eligibility isolates skip and meaningful change decisions", () => {
  const published = publishedSnapshot();

  const unchanged = JSON.parse(
    JSON.stringify(published)
  );

  unchanged.generated_at =
    "2026-12-04T04:00:00.000Z";

  assert.equal(
    evaluate(unchanged, published).decision,
    "SKIP"
  );

  assert.equal(
    evaluate().decision,
    "CONTINUE_VALIDATION"
  );

  assert.equal(
    evaluate(unchanged, published).decision,
    "SKIP"
  );
});
test("accepts candidate exactly two hours old", () => {
  const candidate = snapshot(
    "2026-12-04T03:00:00.000Z"
  );

  assert.deepEqual(evaluate(candidate), {
    eligible: false,
    decision: "CONTINUE_VALIDATION",
    error_count: 0,
    errors: []
  });
});

test("blocks candidate exceeding maximum age by one millisecond", () => {
  const candidate = snapshot(
    "2026-12-04T02:59:59.999Z"
  );

  assertBlocked(
    evaluate(candidate),
    "STALE_CANDIDATE_SNAPSHOT",
    "candidate.generated_at"
  );
});

test("blocks candidate three hours old", () => {
  const candidate = snapshot(
    "2026-12-04T02:00:00.000Z"
  );

  assertBlocked(
    evaluate(candidate),
    "STALE_CANDIDATE_SNAPSHOT",
    "candidate.generated_at"
  );
});

test("accepts candidate generated at evaluation time", () => {
  const candidate = snapshot(
    "2026-12-04T05:00:00.000Z"
  );

  assert.deepEqual(evaluate(candidate), {
    eligible: false,
    decision: "CONTINUE_VALIDATION",
    error_count: 0,
    errors: []
  });
});

test("accepts candidate within future clock tolerance", () => {
  const candidate = snapshot(
    "2026-12-04T05:04:00.000Z"
  );

  assert.deepEqual(evaluate(candidate), {
    eligible: false,
    decision: "CONTINUE_VALIDATION",
    error_count: 0,
    errors: []
  });
});

test("accepts candidate exactly five minutes into future", () => {
  const candidate = snapshot(
    "2026-12-04T05:05:00.000Z"
  );

  assert.deepEqual(evaluate(candidate), {
    eligible: false,
    decision: "CONTINUE_VALIDATION",
    error_count: 0,
    errors: []
  });
});

test("blocks candidate exceeding clock tolerance by one millisecond", () => {
  const candidate = snapshot(
    "2026-12-04T05:05:00.001Z"
  );

  assertBlocked(
    evaluate(candidate),
    "FUTURE_CANDIDATE_TIMESTAMP",
    "candidate.generated_at"
  );
});

test("allows recovery from an old published baseline", () => {
  const published = publishedSnapshot();

  published.generated_at =
    "2026-12-02T23:00:00.000Z";

  assert.deepEqual(
    evaluate(snapshot(), published),
    {
      eligible: false,
      decision: "CONTINUE_VALIDATION",
      error_count: 0,
      errors: []
    }
  );
});

test("accepts fresh snapshot containing sixteen-hour-old source evidence", () => {
  const candidate = snapshot();

  candidate.events[0].observations = [
    {
      status: "LP",
      injury: "Ankle",
      estimated: false,
      source_url: "https://example.com/report"
    }
  ];

  candidate.events[0].dated_evidence = {
    first_seen_at: "2026-12-03T13:00:00.000Z",
    last_seen_at: "2026-12-03T13:00:00.000Z",
    observations: [
      {
        status: "LP",
        captured_at: "2026-12-03T13:00:00.000Z"
      }
    ]
  };

  assert.deepEqual(evaluate(candidate), {
    eligible: false,
    decision: "CONTINUE_VALIDATION",
    error_count: 0,
    errors: []
  });
});

test("accepts fresh snapshot containing forty-eight-hour-old historical evidence", () => {
  const published = publishedSnapshot();

  published.events.push({
    ...published.events[0],
    practice_date: "2026-12-02",
    status: "DNP",
    dated_evidence: {
      first_seen_at: "2026-12-02T05:00:00.000Z",
      last_seen_at: "2026-12-02T05:00:00.000Z",
      observations: [
        {
          status: "DNP",
          captured_at: "2026-12-02T05:00:00.000Z"
        }
      ]
    }
  });

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  candidate.generated_at =
    "2026-12-04T04:00:00.000Z";

  candidate.events[0].status = "LP";

  assert.deepEqual(
    evaluate(candidate, published),
    {
      eligible: false,
      decision: "CONTINUE_VALIDATION",
      error_count: 0,
      errors: []
    }
  );
});

test("skips fresh snapshots with unchanged historical reports", () => {
  const published = publishedSnapshot();

  published.events[0].dated_evidence = {
    first_seen_at: "2026-12-03T13:00:00.000Z",
    last_seen_at: "2026-12-03T13:00:00.000Z",
    observations: [
      {
        status: "DNP",
        captured_at: "2026-12-03T13:00:00.000Z"
      }
    ]
  };

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  candidate.generated_at =
    "2026-12-04T04:00:00.000Z";

  assert.deepEqual(
    evaluate(candidate, published),
    {
      eligible: false,
      decision: "SKIP",
      error_count: 0,
      errors: []
    }
  );
});

test("blocks fresh snapshots that lose historical practice information", () => {
  const candidate = snapshot();

  candidate.events = [];

  assertBlocked(
    evaluate(candidate),
    "MISSING_PUBLISHED_EVENT",
    "candidate.events"
  );
});
test("does not retain errors between eligibility evaluations", () => {
  const invalid = snapshot();

  delete invalid.team_calendars;

  assert.equal(
    evaluate(invalid).decision,
    "BLOCK"
  );

  assert.deepEqual(evaluate(), {
    eligible: false,
    decision: "CONTINUE_VALIDATION",
    error_count: 0,
    errors: []
  });
});
