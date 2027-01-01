const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  buildStagingPracticeCard,
  buildPracticeReportSources
} = require("./nfl_staging_practice_adapter.js");

const teamRegistry = require("./nfl_team_sources.json");

const period = {
  season: 2026,
  week: 13,
  season_type: "REG"
};

const player = {
  player_id: "123",
  name: "Example Player",
  team: "PHI"
};

function report(date) {
  const day = new Date(
    date + "T12:00:00Z"
  ).toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC"
  });

  return {
    date,
    day: day.toLowerCase(),
    label: day.slice(0, 3),
    expected_by: date + "T16:00:00-05:00",
    practice_report_expected: true
  };
}

function event(
  date = "2026-12-02",
  status = "LP"
) {
  return {
    player: "Example Player",
    team: "PHI",
    game_id: "100",
    sleeper_id: "123",
    identity_status: "MATCHED",
    practice_date: date,
    status,
    verification_status: "UNVERIFIED_PERIOD",
    preservation_status: "REFRESHED",
    calendar_status: "EXPECTED_DATE",
    production_eligible: false,
    participation_agrees: true,
    observations: [{
      status,
      estimated: false
    }]
  };
}

function snapshot(
  dates = [
    "2026-12-02",
    "2026-12-03",
    "2026-12-04"
  ],
  events = [event()]
) {
  return {
    ...period,
    staging_only: true,
    production_verified: 0,
    teams_without_games: ["BAL"],
    events,
    team_calendars: {
      PHI: {
        game_id: "100",
        calendar_status: "EXPECTED",
        reports: dates.map(report)
      }
    }
  };
}

function build(
  data = snapshot(),
  now = "2026-12-03T02:00:00Z",
  selectedPlayer = player,
  selectedPeriod = period
) {
  return buildStagingPracticeCard(
    selectedPlayer,
    data,
    selectedPeriod,
    now
  );
}

function sourceObservation(overrides = {}) {
  return {
    ...period,
    team: "PHI",
    player: "Example Player",
    game_id: "100",
    practice_date: "2026-12-02",
    status: "LP",
    estimated: false,
    article_supported: false,
    source_url:
      "https://www.philadelphiaeagles.com/team/injury-report/week/REG-13",
    ...overrides
  };
}

function sourceEvent(
  observations = [sourceObservation()],
  overrides = {}
) {
  return {
    ...event(),
    observations,
    ...overrides
  };
}

function buildSources(events = [sourceEvent()]) {
  return buildPracticeReportSources(
    events,
    period,
    teamRegistry
  );
}

function sourceMetadataFixture() {
  const observation = sourceObservation({
    source_ref: 1
  });

  const metadata = {
    source_capture_id: "a".repeat(64),
    url: observation.source_url,
    game_id: observation.game_id,
    headline: "Week 13 injury report",
    published_at: "2026-12-02T18:00:00Z",
    modified_at: "2026-12-02T19:00:00Z",
    captured_at: "2026-12-02T20:00:00Z",
    reported_season: 2026,
    reported_week: 13,
    reported_season_type: "REG",
    selected_week: 13,
    selected_season_type: "REG",
    selected_week_source: "selected_week_option",
    freshness_status: "UNVERIFIED",
    freshness_evidence: ["season matches"],
    period_conflicts: []
  };

  return {
    observation,
    metadata
  };
}

function buildMetadataSources(
  observations,
  metadata = [],
  calendars = null
) {
  return buildPracticeReportSources(
    [sourceEvent(observations)],
    period,
    teamRegistry,
    metadata,
    calendars
  );
}

function sourceAssessmentFixture(
  gateChanges = {},
  status = "UNVERIFIED_PERIOD"
) {
  const f = sourceMetadataFixture();

  f.metadata.period_assessment = {
    policy_version: "1.0",
    status,
    gate_results: {
      SOURCE_PROVENANCE: "PASS",
      CAPTURE_INTEGRITY: "PASS",
      REPORTING_WEEK: "PASS",
      MATCHUP: "PASS",
      PRACTICE_DATE: "MISSING",
      PUBLICATION_TIMING: "MISSING",
      SEASON_CONTEXT: "MISSING",
      CONFLICT_RESOLUTION: "MISSING",
      ...gateChanges
    }
  };

  return f;
}

function resolvedSourceAssessment(f) {
  const result = buildMetadataSources(
    [f.observation],
    [f.metadata]
  );

  return result.publishers[0]
    .sources[0]
    .captures[0]
    .period_assessment;
}

test("describes partially confirmed reporting context", () => {
  const result = resolvedSourceAssessment(
    sourceAssessmentFixture()
  );

  assert.equal(result.status, "PARTIAL");
  assert.equal(
    result.summary,
    "Some reporting context confirmed."
  );

  assert.equal(result.confirmed.length, 4);
  assert.equal(result.missing.length, 4);
  assert.equal(result.review.length, 0);
  assert.equal(result.conflicts.length, 0);

  assert.equal(
    result.confirmed.find(
      item => item.gate === "REPORTING_WEEK"
    ).message,
    "Expected reporting week identified."
  );
});

test("prioritizes conflicting reporting evidence", () => {
  const result = resolvedSourceAssessment(
    sourceAssessmentFixture({
      REPORTING_WEEK: "CONFLICT"
    }, "REJECTED_PERIOD")
  );

  assert.equal(result.status, "CONFLICT");
  assert.equal(result.conflicts.length, 1);

  assert.equal(
    result.conflicts[0].message,
    "Source reporting week does not match."
  );
});

test("distinguishes ambiguous evidence from missing evidence", () => {
  const result = resolvedSourceAssessment(
    sourceAssessmentFixture({
      MATCHUP: "REVIEW"
    }, "PERIOD_REVIEW_REQUIRED")
  );

  assert.equal(result.status, "REVIEW");
  assert.equal(result.review.length, 1);
  assert.equal(result.missing.length, 4);
  assert.equal(result.conflicts.length, 0);
});

test("requires all gates and verified status for confirmed context", () => {
  const f = sourceAssessmentFixture({
    PRACTICE_DATE: "PASS",
    PUBLICATION_TIMING: "PASS",
    SEASON_CONTEXT: "PASS",
    CONFLICT_RESOLUTION: "PASS"
  }, "VERIFIED_PERIOD");

  const result = resolvedSourceAssessment(f);

  assert.equal(result.status, "CONFIRMED");
  assert.equal(result.confirmed.length, 8);

  f.metadata.period_assessment.status =
    "UNVERIFIED_PERIOD";

  assert.equal(
    resolvedSourceAssessment(f).status,
    "REVIEW"
  );

  f.metadata.period_assessment.status =
    "VERIFIED_PERIOD";

  f.metadata.period_assessment.gate_results.SEASON_CONTEXT =
    "MISSING";

  assert.equal(
    resolvedSourceAssessment(f).status,
    "PARTIAL"
  );
});

test("does not invent verification for legacy source metadata", () => {
  const f = sourceMetadataFixture();

  assert.equal(
    resolvedSourceAssessment(f),
    null
  );
});

test("handles missing and unsupported verification assessments", () => {
  const f = sourceMetadataFixture();

  for (const assessment of [
    null,
    {},
    { policy_version: "1.0" },
    {
      policy_version: "2.0",
      gate_results: {}
    },
    {
      policy_version: "1.0",
      gate_results: []
    }
  ]) {
    f.metadata.period_assessment = assessment;

    assert.equal(
      resolvedSourceAssessment(f),
      null
    );
  }
});

test("treats invalid gate outcomes conservatively", () => {
  const f = sourceAssessmentFixture({
    REPORTING_WEEK: "UNKNOWN"
  });

  const result = resolvedSourceAssessment(f);

  assert.equal(result.status, "REVIEW");

  assert.equal(
    result.review[0].gate,
    "REPORTING_WEEK"
  );

  f.metadata.period_assessment.gate_results = {};

  const missing = resolvedSourceAssessment(f);

  assert.equal(missing.status, "UNCONFIRMED");
  assert.equal(missing.missing.length, 8);
  assert.equal(missing.confirmed.length, 0);
});

test("verification explanations never grant production eligibility", () => {
  const f = sourceAssessmentFixture();

  f.metadata.period_assessment.production_eligible =
    true;

  const original = structuredClone(f.metadata);

  const result = resolvedSourceAssessment(f);

  assert.equal(
    Object.hasOwn(result, "production_eligible"),
    false
  );

  assert.deepEqual(f.metadata, original);
});

test("resolves compact source references to captured metadata", () => {
  const f = sourceMetadataFixture();

  const result = buildMetadataSources(
    [f.observation],
    [f.metadata]
  );

  const source = result.publishers[0].sources[0];

  assert.equal(source.captures.length, 1);

  const capture = source.captures[0];

  for (const field of [
    "source_capture_id",
    "headline",
    "published_at",
    "modified_at",
    "captured_at",
    "reported_season",
    "reported_week",
    "reported_season_type",
    "selected_week",
    "selected_season_type",
    "selected_week_source",
    "freshness_status",
    "freshness_evidence",
    "period_conflicts"
  ]) {
    assert.deepEqual(
      capture[field],
      f.metadata[field]
    );
  }

  assert.equal(
    source.observations[0].source_capture_id,
    f.metadata.source_capture_id
  );
});

test("preserves legacy source links without captured metadata", () => {
  const result = buildMetadataSources([
    sourceObservation()
  ]);

  const source = result.publishers[0].sources[0];

  assert.equal(result.source_count, 1);
  assert.equal(source.captures.length, 0);
  assert.equal(source.observations.length, 1);

  assert.equal(
    Object.hasOwn(
      source.observations[0],
      "source_capture_id"
    ),
    false
  );
});

test("withholds metadata for invalid compact source references", () => {
  for (const reference of [
    0, -1, 2, 1.5, "1", null
  ]) {
    const f = sourceMetadataFixture();

    f.observation.source_ref = reference;

    const result = buildMetadataSources(
      [f.observation],
      [f.metadata]
    );

    assert.equal(result.source_count, 1);
    assert.equal(
      result.publishers[0].sources[0].captures.length,
      0
    );
  }
});

test("withholds metadata with contradictory source identity", () => {
  for (const changes of [
    { game_id: "999" },
    { url: "https://example.com/report" },
    { source_capture_id: "invalid" }
  ]) {
    const f = sourceMetadataFixture();

    Object.assign(f.metadata, changes);

    const result = buildMetadataSources(
      [f.observation],
      [f.metadata]
    );

    assert.equal(result.source_count, 1);
    assert.equal(
      result.publishers[0].sources[0].captures.length,
      0
    );
  }

  const f = sourceMetadataFixture();

  f.observation.source_capture_id = "b".repeat(64);

  const result = buildMetadataSources(
    [f.observation],
    [f.metadata]
  );

  assert.equal(
    result.publishers[0].sources[0].captures.length,
    0
  );
});

test("preserves distinct captured versions of the same source", () => {
  const f = sourceMetadataFixture();

  const laterMetadata = {
    ...f.metadata,
    source_capture_id: "b".repeat(64),
    captured_at: "2026-12-02T22:00:00Z"
  };

  const laterObservation = {
    ...f.observation,
    source_ref: 2
  };

  const result = buildMetadataSources(
    [f.observation, laterObservation],
    [f.metadata, laterMetadata]
  );

  const source = result.publishers[0].sources[0];

  assert.equal(result.source_count, 1);
  assert.equal(source.captures.length, 2);
  assert.equal(source.observations.length, 2);

  assert.deepEqual(
    source.observations.map(
      item => item.source_capture_id
    ).sort(),
    [
      f.metadata.source_capture_id,
      laterMetadata.source_capture_id
    ].sort()
  );
});

test("deduplicates observations from the same captured version", () => {
  const f = sourceMetadataFixture();

  const result = buildMetadataSources(
    [
      f.observation,
      structuredClone(f.observation)
    ],
    [f.metadata]
  );

  const source = result.publishers[0].sources[0];

  assert.equal(source.captures.length, 1);
  assert.equal(source.observations.length, 1);
});

test("does not invent missing or invalid source metadata", () => {
  const f = sourceMetadataFixture();

  Object.assign(f.metadata, {
    headline: "   ",
    published_at: null,
    modified_at: "invalid-date",
    captured_at: "invalid-date",
    reported_season: "2026",
    reported_week: "13",
    freshness_evidence: null,
    period_conflicts: null
  });

  const result = buildMetadataSources(
    [f.observation],
    [f.metadata]
  );

  const capture =
    result.publishers[0].sources[0].captures[0];

  for (const field of [
    "headline",
    "published_at",
    "modified_at",
    "captured_at",
    "reported_season",
    "reported_week"
  ]) {
    assert.equal(capture[field], null);
  }

  assert.deepEqual(capture.freshness_evidence, []);
  assert.deepEqual(capture.period_conflicts, []);
});

test("rejects contradictory weekly source URLs", () => {
  for (const reportingPeriod of [
    "REG-12",
    "REG-14",
    "POST-13",
    "PRE-13"
  ]) {
    const result = buildMetadataSources([
      sourceObservation({
        source_url:
          "https://www.philadelphiaeagles.com/team/injury-report/week/" +
          reportingPeriod
      })
    ]);

    assert.equal(result.source_count, 0);
    assert.equal(result.publisher_count, 0);
  }
});

test("accepts official opponent sources for the correct matchup", () => {
  const result = buildMetadataSources(
    [
      sourceObservation(),
      sourceObservation({
        source_url:
          "https://www.azcardinals.com/team/injury-report/week/REG-13"
      })
    ],
    [],
    {
      PHI: { game_id: "100" },
      ARI: { game_id: "100" }
    }
  );

  assert.equal(result.publisher_count, 2);
  assert.equal(result.source_count, 2);
  assert.equal(result.days[0].agreement, "AGREEMENT");
});

test("rejects unrelated publishing teams when calendars are supplied", () => {
  const result = buildMetadataSources(
    [
      sourceObservation(),
      sourceObservation({
        source_url:
          "https://www.azcardinals.com/team/injury-report/week/REG-13"
      })
    ],
    [],
    {
      PHI: { game_id: "100" },
      ARI: { game_id: "999" }
    }
  );

  assert.equal(result.publisher_count, 1);
  assert.equal(result.publishers[0].team, "PHI");
  assert.equal(result.source_count, 1);
});

test("rejects sources when the player calendar does not match", () => {
  for (const calendars of [
    {},
    { PHI: { game_id: "999" } }
  ]) {
    const result = buildMetadataSources(
      [sourceObservation()],
      [],
      calendars
    );

    assert.equal(result.source_count, 0);
  }
});

test("preserves source conflicts without granting verification", () => {
  const f = sourceMetadataFixture();

  const laterMetadata = {
    ...f.metadata,
    source_capture_id: "b".repeat(64),
    freshness_status: "CURRENT",
    captured_at: "2026-12-02T22:00:00Z"
  };

  const laterObservation = {
    ...f.observation,
    source_ref: 2,
    status: "DNP"
  };

  const result = buildMetadataSources(
    [f.observation, laterObservation],
    [f.metadata, laterMetadata]
  );

  assert.equal(result.days[0].agreement, "CONFLICT");

  assert.deepEqual(
    result.days[0].statuses,
    ["DNP", "LP"]
  );

  assert.equal(
    Object.hasOwn(result, "production_eligible"),
    false
  );

  for (const capture of
    result.publishers[0].sources[0].captures) {
    assert.equal(
      Object.hasOwn(capture, "production_eligible"),
      false
    );
  }
});

test("attributes weekly reports to the official publishing team", () => {
  const result = buildSources();

  assert.equal(result.publisher_count, 1);
  assert.equal(result.source_count, 1);
  assert.equal(result.publishers[0].team, "PHI");
  assert.equal(
    result.publishers[0].name,
    "Philadelphia Eagles"
  );
  assert.equal(
    result.publishers[0].logo_url,
    "https://sleepercdn.com/images/team_logos/nfl/phi.png"
  );
  assert.equal(
    result.publishers[0].sources[0].type,
    "WEEKLY_REPORT"
  );
});

test("classifies general reports and official team articles", () => {
  const result = buildSources([
    sourceEvent([
      sourceObservation(),
      sourceObservation({
        source_url:
          "https://www.philadelphiaeagles.com/team/injury-report/"
      }),
      sourceObservation({
        source_url:
          "https://www.philadelphiaeagles.com/news/week-13-injury-report",
        article_supported: true
      })
    ])
  ]);

  assert.equal(result.publisher_count, 1);
  assert.equal(result.source_count, 3);

  assert.deepEqual(
    result.publishers[0].sources.map(
      source => source.type
    ).sort(),
    [
      "GENERAL_REPORT",
      "TEAM_ARTICLE",
      "WEEKLY_REPORT"
    ]
  );
});

test("attributes opponent reports to the publishing team", () => {
  const result = buildSources([
    sourceEvent([
      sourceObservation({
        source_url:
          "https://www.azcardinals.com/team/injury-report/week/REG-13"
      })
    ])
  ]);

  assert.equal(result.publishers[0].team, "ARI");
  assert.equal(
    result.publishers[0].name,
    "Arizona Cardinals"
  );
  assert.equal(
    result.publishers[0].logo_url,
    "https://sleepercdn.com/images/team_logos/nfl/ari.png"
  );
});

test("deduplicates observations while preserving article support", () => {
  const result = buildSources([
    sourceEvent([
      sourceObservation(),
      sourceObservation(),
      sourceObservation({
        article_supported: true
      })
    ])
  ]);

  const observations =
    result.publishers[0].sources[0].observations;

  assert.equal(observations.length, 1);
  assert.equal(
    observations[0].article_supported,
    true
  );
});

test("counts multiple report URLs as one publisher", () => {
  const result = buildSources([
    sourceEvent([
      sourceObservation(),
      sourceObservation({
        source_url:
          "https://www.philadelphiaeagles.com/team/injury-report/"
      })
    ])
  ]);

  assert.equal(result.publisher_count, 1);
  assert.equal(result.source_count, 2);
  assert.equal(
    result.days[0].agreement,
    "SINGLE_PUBLISHER"
  );
});

test("identifies agreement across multiple publishing teams", () => {
  const result = buildSources([
    sourceEvent([
      sourceObservation(),
      sourceObservation({
        source_url:
          "https://www.azcardinals.com/team/injury-report/week/REG-13"
      })
    ])
  ]);

  assert.equal(result.publisher_count, 2);
  assert.equal(result.days[0].publisher_count, 2);
  assert.equal(
    result.days[0].agreement,
    "AGREEMENT"
  );
  assert.deepEqual(
    result.days[0].statuses,
    ["LP"]
  );
});

test("preserves conflicting participation observations", () => {
  const result = buildSources([
    sourceEvent([
      sourceObservation(),
      sourceObservation({
        status: "DNP",
        source_url:
          "https://www.azcardinals.com/team/injury-report/week/REG-13"
      })
    ])
  ]);

  assert.equal(
    result.days[0].agreement,
    "CONFLICT"
  );
  assert.deepEqual(
    result.days[0].statuses,
    ["DNP", "LP"]
  );
});

test("the same status, estimated in one report only, is no conflict and is said", () => {
  const result = buildSources([
    sourceEvent([
      sourceObservation(),
      sourceObservation({
        estimated: true
      })
    ], { status: null, verification_status: "CONFLICT", preservation_status: "CONFLICT", participation_agrees: false })
  ]);

  assert.equal(
    result.days[0].agreement,
    "SINGLE_PUBLISHER"
  );
  assert.equal(result.days[0].estimate_differs, true);
  assert.equal(buildSources().days[0].estimate_differs, false);
});

test("an estimate that hides another disagreement stays a conflict for the sources", () => {
  for (const changes of [
    { observations: [sourceObservation(), sourceObservation({ estimated: true, status: "DNP" })] },
    { position_family_compatible: false },
    { conflict_details: { identity: true } }
  ]) {
    const result = buildSources([
      sourceEvent([sourceObservation(), sourceObservation({ estimated: true })],
        { status: null, verification_status: "CONFLICT", participation_agrees: false, ...changes })
    ]);

    assert.equal(result.days[0].agreement, "CONFLICT", JSON.stringify(changes));
    assert.equal(result.days[0].estimate_differs, false);
  }
});

test("rejects observations outside the selected reporting context", () => {
  const result = buildSources([
    sourceEvent([
      sourceObservation({ season: 2025 }),
      sourceObservation({ week: 12 }),
      sourceObservation({ season_type: "POST" }),
      sourceObservation({ team: "BUF" }),
      sourceObservation({ game_id: "999" }),
      sourceObservation({
        practice_date: "2026-12-01"
      }),
      sourceObservation({ status: "UNKNOWN" })
    ])
  ]);

  assert.equal(result.publisher_count, 0);
  assert.equal(result.source_count, 0);
  assert.deepEqual(result.days, []);
});

test("rejects unsafe and unsupported practice report URLs", () => {
  const urls = [
    "javascript:alert(1)",
    "http://www.philadelphiaeagles.com/team/injury-report/",
    "https://example.com/team/injury-report/",
    "https://www.philadelphiaeagles.com.example.com/team/injury-report/",
    "https://example.com@www.philadelphiaeagles.com/team/injury-report/",
    "https://www.philadelphiaeagles.com:8443/team/injury-report/",
    "https://www.philadelphiaeagles.com/tickets/",
    "not-a-url"
  ];

  const result = buildSources([
    sourceEvent(
      urls.map(source_url =>
        sourceObservation({ source_url })
      )
    )
  ]);

  assert.equal(result.publisher_count, 0);
  assert.equal(result.source_count, 0);
});

test("preserves existing event verification conflicts", () => {
  const result = buildSources([
    sourceEvent(
      [sourceObservation()],
      { verification_status: "CONFLICT" }
    )
  ]);

  assert.equal(
    result.days[0].agreement,
    "CONFLICT"
  );
});

test("preserves historical preservation conflicts", () => {
  const result = buildSources([
    sourceEvent(
      [sourceObservation()],
      { preservation_status: "CONFLICT" }
    )
  ]);

  assert.equal(
    result.days[0].agreement,
    "CONFLICT"
  );
});

test("preserves existing participation disagreement", () => {
  const result = buildSources([
    sourceEvent(
      [sourceObservation()],
      { participation_agrees: false }
    )
  ]);

  assert.equal(
    result.days[0].agreement,
    "CONFLICT"
  );
});

test("removes URL fragments when grouping sources", () => {
  const result = buildSources([
    sourceEvent([
      sourceObservation(),
      sourceObservation({
        source_url:
          "https://www.philadelphiaeagles.com/team/injury-report/week/REG-13#practice"
      })
    ])
  ]);

  assert.equal(result.source_count, 1);
  assert.equal(
    result.publishers[0].sources[0].observations.length,
    1
  );
});

test("returns empty source information when evidence is unavailable", () => {
  assert.deepEqual(
    buildSources([]),
    {
      publisher_count: 0,
      source_count: 0,
      publishers: [],
      days: []
    }
  );
});

test("Sunday reporting calendar", () => {
  assert.deepEqual(
    build().days.map(day => day.day),
    ["Wed", "Thu", "Fri"]
  );
});

test("Thursday reporting calendar", () => {
  const result = build(snapshot([
    "2026-11-30",
    "2026-12-01",
    "2026-12-02"
  ]));

  assert.deepEqual(
    result.days.map(day => day.day),
    ["Mon", "Tue", "Wed"]
  );
});

test("Saturday reporting calendar", () => {
  const result = build(snapshot([
    "2026-12-01",
    "2026-12-02",
    "2026-12-03"
  ]));

  assert.deepEqual(
    result.days.map(day => day.day),
    ["Tue", "Wed", "Thu"]
  );
});

test("Monday reporting calendar", () => {
  const result = build(snapshot([
    "2026-12-03",
    "2026-12-04",
    "2026-12-05"
  ]));

  assert.deepEqual(
    result.days.map(day => day.day),
    ["Thu", "Fri", "Sat"]
  );
});

test("Calendar can contain four reports", () => {
  const result = build(snapshot([
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04"
  ]));

  assert.equal(result.days.length, 4);
});

test("Future report remains upcoming", () => {
  assert.equal(
    build().days[1].status,
    "UPCOMING"
  );
});

test("Missing report becomes awaiting at deadline", () => {
  const result = build(
    snapshot(undefined, []),
    "2026-12-02T21:00:00Z"
  );

  assert.equal(
    result.days[0].status,
    "AWAITING"
  );
});

test("Collected participation remains unverified", () => {
  const result = build();

  assert.equal(
    result.days[0].status,
    "UNVERIFIED"
  );

  assert.equal(
    result.days[0].candidate_status,
    "LP"
  );
});

test("Estimated participation is preserved", () => {
  const estimated = event();

  estimated.observations[0].estimated = true;

  const result = build(
    snapshot(undefined, [estimated])
  );

  assert.equal(
    result.days[0].estimated,
    true
  );
});

// As in the reports file: no status, because one report calls the practice an estimate.
function estimateEvent(changes = {}) {
  return {
    ...event(),
    status: null,
    verification_status: "CONFLICT",
    preservation_status: "CONFLICT",
    participation_agrees: false,
    position_family_compatible: true,
    diagnostic_class: "PARTICIPATION_CONFLICT",
    conflict_details: { identity: false, participation: false, estimated: true, previously_unresolved: true },
    observations: [
      { ...sourceObservation(), injury: "Knee" },
      { ...sourceObservation({ estimated: true }), injury: "Knee" }
    ],
    ...changes
  };
}

test("A status that only some reports call an estimate shows as estimated, not as a conflict", () => {
  const result = build(snapshot(undefined, [estimateEvent()])), [day] = result.days;

  assert.deepEqual(
    [day.status, day.candidate_status, day.estimated, day.estimate_differs],
    ["UNVERIFIED", "LP", true, true]
  );
  assert.deepEqual([result.injury, result.injury_status], ["Knee", "UNVERIFIED"]);
  assert.doesNotMatch(result.report_summary, /Conflict/);
});

test("An earlier estimate counts too, when today's reports agree", () => {
  const agreed = estimateEvent({
    verification_status: "UNVERIFIED_PERIOD",
    participation_agrees: true,
    diagnostic_class: "UNVERIFIED_PERIOD",
    observations: [sourceObservation()],
    prior_observations: [sourceObservation(), sourceObservation({ estimated: true })]
  });
  const [day] = build(snapshot(undefined, [agreed])).days;

  assert.deepEqual([day.candidate_status, day.estimated], ["LP", true]);
});

test("An estimated day is not compared with an actual one", () => {
  const result = build(
    snapshot(undefined, [estimateEvent(), event("2026-12-03", "FP")]),
    "2026-12-04T02:00:00Z"
  );

  assert.equal(result.participation_trend.direction, "UNCERTAIN");
  assert.match(result.participation_trend.summary, /Estimated or uncertain/);
});

test("Every other disagreement stays a conflict, also next to an estimate", () => {
  const two = (...changes) => changes.map(change => sourceObservation(change));

  for (const [name, changes] of [
    ["another status", { observations: two({}, { estimated: true, status: "DNP" }) }],
    ["another status earlier in the week", { prior_observations: two({ status: "FP" }) }],
    ["the position", { position_family_compatible: false }],
    ["the position, by its class", { diagnostic_class: "POSITION_CONFLICT" }],
    ["the player", { conflict_details: { identity: true, estimated: true } }],
    ["a conflict without its reason in the reports", { observations: two({}) }],
    ["an estimate that is unknown", { observations: two({}, { estimated: null }) }],
    ["a status that does not exist", { observations: two({ status: "OUT" }, { status: "OUT", estimated: true }) }]
  ]) {
    const [day] = build(snapshot(undefined, [estimateEvent(changes)])).days;

    assert.deepEqual([day.status, day.candidate_status], ["CONFLICT", null], name);
  }
  const both = build(snapshot(undefined, [estimateEvent(), { ...event(), status: "FP", observations: two({ status: "FP" }) }])).days[0];
  assert.equal(both.status, "CONFLICT");
});

test("Actual participation is not estimated", () => {
  assert.equal(
    build().days[0].estimated,
    false
  );
});

test("Preserved report remains available in staging", () => {
  const retained = {
    ...event(),
    preservation_status: "RETAINED"
  };

  const result = build(
    snapshot(undefined, [retained])
  );

  assert.equal(
    result.days[0].candidate_status,
    "LP"
  );

  assert.equal(
    result.days[0].preservation_status,
    "RETAINED"
  );
});

test("Conflicting participation is withheld", () => {
  const conflict = {
    ...event(),
    preservation_status: "CONFLICT"
  };

  const result = build(
    snapshot(undefined, [conflict])
  );

  assert.equal(
    result.days[0].status,
    "CONFLICT"
  );

  assert.equal(
    result.days[0].candidate_status,
    null
  );
});

test("Incorrect Sleeper identity is excluded", () => {
  const wrong = {
    ...event(),
    sleeper_id: "999"
  };

  const result = build(
    snapshot(undefined, [wrong])
  );

  assert.equal(
    result.days[0].candidate_status,
    null
  );
});

test("Incorrect game identity is excluded", () => {
  const wrong = {
    ...event(),
    game_id: "999"
  };

  const result = build(
    snapshot(undefined, [wrong])
  );

  assert.equal(
    result.days[0].candidate_status,
    null
  );
});

test("Previous reporting period is rejected", () => {
  const result = build(
    snapshot(),
    undefined,
    player,
    {
      ...period,
      week: 14
    }
  );

  assert.equal(result, null);
});

test("Bye week does not create practice days", () => {
  const result = build(
    snapshot(),
    undefined,
    {
      ...player,
      team: "BAL"
    }
  );

  assert.equal(
    result.calendar_status,
    "BYE"
  );

  assert.equal(result.days.length, 0);
});

test("Additional unverified dates remain separate", () => {
  const additional = {
    ...event("2026-12-01"),
    calendar_status:
      "ADDITIONAL_DATE_UNVERIFIED"
  };

  const result = build(
    snapshot(undefined, [
      event(),
      additional
    ])
  );

  assert.equal(result.days.length, 3);

  assert.deepEqual(
    result.additional_candidates,
    ["2026-12-01"]
  );
});

test("Staging safeguards are required", () => {
  const result = build({
    ...snapshot(),
    staging_only: false
  });

  assert.equal(result, null);
});

function buildTrendCard(statuses) {
  const dates = [
    "2026-12-02",
    "2026-12-03",
    "2026-12-04"
  ];

  const events = statuses.flatMap((status, index) =>
    status === null
      ? []
      : [event(dates[index], status)]
  );

  return build(
    snapshot(dates, events),
    "2026-12-05T02:00:00Z"
  );
}

test("classifies all practice participation transitions", () => {
  const transitions = [
    ["DNP", "FP", "UP", "STRONG", "positive-strong"],
    ["LP", "FP", "UP", "STRONG", "positive-strong"],
    ["DNP", "LP", "UP", "MODERATE", "positive"],
    ["FP", "LP", "DOWN", "MODERATE", "caution"],
    ["LP", "DNP", "DOWN", "MODERATE", "negative"],
    ["FP", "DNP", "DOWN", "STRONG", "negative"],
    ["DNP", "DNP", "STABLE", "NONE", "negative"],
    ["LP", "LP", "STABLE", "NONE", "caution"],
    ["FP", "FP", "STABLE", "NONE", "positive-strong"]
  ];

  for (const [
    first, second, direction, strength, tone
  ] of transitions) {
    const trend = buildTrendCard([
      first, second
    ]).participation_trend;

    assert.equal(trend.direction, direction);
    assert.equal(trend.strength, strength);
    assert.equal(trend.tone, tone);
    assert.equal(trend.previous_status, first);
    assert.equal(trend.latest_status, second);
  }
});

test("uses full reported history for direction and summary", () => {
  const trend = buildTrendCard([
    "DNP", "LP", "LP"
  ]).participation_trend;

  assert.equal(trend.direction, "UP");
  assert.equal(trend.label, "Improved and maintained");
  assert.equal(trend.reported_day_count, 3);

  assert.equal(
    trend.summary,
    "Reports indicate no participation on Wednesday, " +
      "followed by limited participation on Thursday and Friday."
  );
});

test("classifies weekly participation patterns", () => {
  const patterns = [
    [["DNP", "LP", "LP"], "UP", "Improved and maintained", "positive"],
    [["DNP", "LP", "FP"], "UP", "Strong improvement", "positive-strong"],
    [["DNP", "FP", "FP"], "UP", "Strong improvement maintained", "positive-strong"],
    [["FP", "FP", "FP"], "STABLE", "Consistent full participation", "positive-strong"],
    [["LP", "LP", "LP"], "STABLE", "Consistent limited participation", "caution"],
    [["DNP", "DNP", "DNP"], "STABLE", "Continued absence", "negative"],
    [["FP", "LP", "LP"], "DOWN", "Reduced participation", "caution"],
    [["FP", "LP", "DNP"], "DOWN", "Significant decline", "negative"],
    [["DNP", "FP", "LP"], "MIXED", "Mixed participation", "caution"],
    [["FP", "DNP", "FP"], "MIXED", "Mixed participation", "caution"],
    [["LP", "DNP", "LP"], "MIXED", "Mixed participation", "caution"]
  ];

  for (const [statuses, direction, label, tone] of patterns) {
    const trend = buildTrendCard(statuses).participation_trend;
    assert.equal(trend.direction, direction);
    assert.equal(trend.label, label);
    assert.equal(trend.tone, tone);
    assert.equal(trend.informational_only, true);
  }
});

test("does not interpret missing practice reports as DNP", () => {
  const trend = buildTrendCard([
    "DNP", null, "FP"
  ]).participation_trend;

  assert.equal(trend.direction, "UP");
  assert.equal(trend.reported_day_count, 2);

  assert.equal(
    trend.previous_date,
    "2026-12-02"
  );

  assert.equal(
    trend.latest_date,
    "2026-12-04"
  );

  assert.match(
    trend.summary,
    /Some scheduled practice reports are unavailable/
  );

  assert.equal(
    trend.summary,
    "Reports indicate no participation on Wednesday, " +
      "followed by full participation on Friday. " +
      "Some scheduled practice reports are unavailable."
  );
});

test("requires at least two reported practice days", () => {
  for (const statuses of [
    [],
    ["LP"],
    [null, "FP"]
  ]) {
    const trend = buildTrendCard(
      statuses
    ).participation_trend;

    assert.equal(trend.direction, "UNCERTAIN");
    assert.equal(trend.tone, "neutral");
  }
});

test("withholds participation trend when reports conflict", () => {
  const first = event("2026-12-02", "DNP");
  const second = event("2026-12-03", "FP");

  second.preservation_status = "CONFLICT";

  const result = build(
    snapshot(undefined, [first, second]),
    "2026-12-05T02:00:00Z"
  );

  assert.equal(
    result.participation_trend.direction,
    "UNCERTAIN"
  );

  assert.match(
    result.participation_trend.summary,
    /Conflicting practice reports/
  );
});

test("does not compare estimated or uncertain practice as actual activity", () => {
  for (const estimate of [true, null]) {
    const first = event("2026-12-02", "DNP");
    const second = event("2026-12-03", "FP");

    second.observations[0].estimated = estimate;

    const result = build(
      snapshot(undefined, [first, second]),
      "2026-12-05T02:00:00Z"
    );

    assert.equal(
      result.participation_trend.direction,
      "UNCERTAIN"
    );

    assert.match(
      result.participation_trend.summary,
      /Estimated or uncertain practice participation/
    );
  }
});

test("excludes future practice dates from trend assessment", () => {
  const result = build(
    snapshot(undefined, [
      event("2026-12-02", "DNP"),
      event("2026-12-03", "FP")
    ]),
    "2026-12-02T22:00:00Z"
  );

  assert.equal(
    result.participation_trend.direction,
    "UNCERTAIN"
  );
});

test("does not count multiple same-day events as separate practice days", () => {
  const result = build(
    snapshot(undefined, [
      event("2026-12-02", "DNP"),
      event("2026-12-02", "FP")
    ]),
    "2026-12-05T02:00:00Z"
  );

  assert.equal(
    result.participation_trend.direction,
    "UNCERTAIN"
  );
});

test("does not count duplicate calendar dates as separate practice days", () => {
  const result = build(
    snapshot([
      "2026-12-02",
      "2026-12-02"
    ], [
      event("2026-12-02", "LP")
    ]),
    "2026-12-05T02:00:00Z"
  );

  assert.equal(
    result.participation_trend.direction,
    "UNCERTAIN"
  );
});

test("provides appropriate trend explanation for bye weeks", () => {
  const result = build(
    snapshot(),
    undefined,
    {
      ...player,
      team: "BAL"
    }
  );

  assert.equal(
    result.participation_trend.direction,
    "UNCERTAIN"
  );

  assert.match(
    result.participation_trend.summary,
    /Bye week/
  );
});

test("provides appropriate trend explanation for missing calendars", () => {
  const result = build(
    snapshot(),
    undefined,
    {
      ...player,
      team: "BUF"
    }
  );

  assert.equal(
    result.participation_trend.direction,
    "UNCERTAIN"
  );

  assert.match(
    result.participation_trend.summary,
    /schedule is unavailable/
  );
});

test("informational participation trends preserve verification safeguards", () => {
  const result = buildTrendCard([
    "DNP", "LP", "FP"
  ]);

  assert.equal(
    result.participation_trend.direction,
    "UP"
  );

  assert.equal(
    result.participation_trend.informational_only,
    true
  );

  assert.equal(
    result.trend,
    "Insufficient verified data"
  );

  assert.equal(result.staging_only, true);
  assert.equal(result.game_status, null);

  assert.equal(
    Object.hasOwn(
      result.participation_trend,
      "production_eligible"
    ),
    false
  );
});

test("Unverified data does not generate a trend", () => {
  assert.equal(
    build().trend,
    "Insufficient verified data"
  );
});

test("exposes approximate identity evidence only for nonconflicting expected dates", () => {
  const e = event();
  e.identity_association = { method: "LAST_NAME", report_name: e.player,
    sleeper_name: "Other Player", team: "PHI", position: "RB" };
  assert.equal(build(snapshot([e.practice_date], [e])).identity_associations.length, 1);
  e.preservation_status = "CONFLICT";
  assert.deepEqual(build(snapshot([e.practice_date], [e])).identity_associations, []);
});
