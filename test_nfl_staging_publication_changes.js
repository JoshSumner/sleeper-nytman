"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  evaluatePublicationChanges
} = require("./nfl_staging_publication_changes.js");

function event(changes = {}) {
  return {
    team: "SF",
    game_id: "401873096",
    player: "Example Player",
    practice_date: "2026-12-02",
    status: "LP",
    verification_status: "UNVERIFIED_PERIOD",
    production_eligible: false,
    first_seen_at: "2026-12-03T01:00:00Z",
    last_seen_at: "2026-12-04T01:00:00Z",
    observations: [
      {
        status: "LP",
        injury: "Ankle",
        estimated: false,
        source_url: "https://example.com/report"
      }
    ],
    ...changes
  };
}

function snapshot() {
  return {
    season: 2026,
    week: 13,
    season_type: "REG",
    generated_at: "2026-12-04T04:00:00Z",
    schedule_generated_at: "2026-12-04T03:00:00Z",
    staging_only: true,
    production_verified: 0,
    identity_counts: {
      MATCHED: 2,
      UNMATCHED: 0
    },
    preservation: {
      retained_events: 0,
      refreshed_events: 2
    },
    team_calendars: {
      SF: {
        team: "SF",
        expected_dates: [
          "2026-12-02",
          "2026-12-03",
          "2026-12-04"
        ]
      },
      NYG: {
        team: "NYG"
      }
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

function assertUnchanged(
  candidate,
  published = snapshot()
) {
  const result = evaluatePublicationChanges(
    candidate,
    published
  );

  assert.equal(result.valid, true);
  assert.equal(result.changed, false);
  assert.equal(result.error_count, 0);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.changed_sections, []);

  assert.equal(
    result.candidate_fingerprint,
    result.published_fingerprint
  );

  return result;
}

function assertChanged(
  candidate,
  section,
  published = snapshot()
) {
  const result = evaluatePublicationChanges(
    candidate,
    published
  );

  assert.equal(result.valid, true);
  assert.equal(result.changed, true);
  assert.equal(result.error_count, 0);

  assert.notEqual(
    result.candidate_fingerprint,
    result.published_fingerprint
  );

  assert.ok(
    result.changed_sections.includes(section),
    `Expected changed section ${section}: ` +
      JSON.stringify(result.changed_sections)
  );

  return result;
}

test("identical snapshots have matching fingerprints", () => {
  assertUnchanged(snapshot());
});

test("ignores snapshot generation timestamp changes", () => {
  const candidate = snapshot();

  candidate.generated_at =
    "2026-12-04T05:00:00Z";

  assertUnchanged(candidate);
});

test("ignores schedule generation timestamp changes", () => {
  const candidate = snapshot();

  candidate.schedule_generated_at =
    "2026-12-04T05:00:00Z";

  assertUnchanged(candidate);
});

test("ignores derived identity summary changes", () => {
  const candidate = snapshot();

  candidate.identity_counts = {
    MATCHED: 100,
    UNMATCHED: 50
  };

  assertUnchanged(candidate);
});

test("ignores top-level preservation summary changes", () => {
  const candidate = snapshot();

  candidate.preservation = {
    retained_events: 1,
    refreshed_events: 1
  };

  assertUnchanged(candidate);
});

test("ignores event first-seen timestamp changes", () => {
  const candidate = snapshot();

  candidate.events[0].first_seen_at =
    "2026-12-03T02:00:00Z";

  assertUnchanged(candidate);
});

test("ignores event last-seen timestamp changes", () => {
  const candidate = snapshot();

  candidate.events[0].last_seen_at =
    "2026-12-04T05:00:00Z";

  assertUnchanged(candidate);
});

test("ignores combined operational metadata changes", () => {
  const candidate = snapshot();

  candidate.generated_at =
    "2026-12-04T05:00:00Z";

  candidate.schedule_generated_at =
    "2026-12-04T05:00:00Z";

  candidate.identity_counts = {
    MATCHED: 10
  };

  candidate.preservation = {
    refreshed_events: 10
  };

  candidate.events[0].first_seen_at =
    "2026-12-03T02:00:00Z";

  candidate.events[0].last_seen_at =
    "2026-12-04T05:00:00Z";

  assertUnchanged(candidate);
});

test("ignores practice event ordering differences", () => {
  const candidate = snapshot();

  candidate.events.reverse();

  assertUnchanged(candidate);
});

test("ignores inactive team ordering differences", () => {
  const candidate = snapshot();

  candidate.teams_without_games.reverse();

  assertUnchanged(candidate);
});

test("ignores snapshot property ordering differences", () => {
  const candidate = Object.fromEntries(
    Object.entries(snapshot()).reverse()
  );

  assertUnchanged(candidate);
});

test("ignores nested object property ordering differences", () => {
  const candidate = snapshot();

  candidate.events[0] = Object.fromEntries(
    Object.entries(candidate.events[0]).reverse()
  );

  candidate.events[0].observations[0] =
    Object.fromEntries(
      Object.entries(
        candidate.events[0].observations[0]
      ).reverse()
    );

  assertUnchanged(candidate);
});

test("ignores observation ordering differences", () => {
  const published = snapshot();

  published.events[0].observations.push({
    status: "LP",
    injury: "Ankle",
    estimated: false,
    source_url: "https://example.com/second-report"
  });

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  candidate.events[0].observations.reverse();

  assertUnchanged(candidate, published);
});

test("ignores prior observation ordering differences", () => {
  const published = snapshot();

  published.events[0].prior_observations = [
    { status: "DNP" },
    { status: "LP" }
  ];

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  candidate.events[0].prior_observations.reverse();

  assertUnchanged(candidate, published);
});

test("ignores position label and candidate ID ordering", () => {
  const published = snapshot();

  published.events[0].position_labels = [
    "WR",
    "FLEX"
  ];

  published.events[0].candidate_ids = [
    "123",
    "456"
  ];

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  candidate.events[0].position_labels.reverse();
  candidate.events[0].candidate_ids.reverse();

  assertUnchanged(candidate, published);
});

test("detects newly added practice events", () => {
  const candidate = snapshot();

  candidate.events.push(
    event({
      practice_date: "2026-12-04",
      status: "FP"
    })
  );

  assertChanged(candidate, "events");
});

test("detects removed practice events", () => {
  const candidate = snapshot();

  candidate.events.pop();

  assertChanged(candidate, "events");
});

test("detects participation status changes", () => {
  const candidate = snapshot();

  candidate.events[0].status = "DNP";

  assertChanged(candidate, "events");
});

test("detects injury description changes", () => {
  const candidate = snapshot();

  candidate.events[0].observations[0].injury =
    "Hamstring";

  assertChanged(candidate, "events");
});

test("detects Sleeper player identity changes", () => {
  const published = snapshot();

  published.events[0].sleeper_player_id =
    "123";

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  candidate.events[0].sleeper_player_id =
    "456";

  assertChanged(
    candidate,
    "events",
    published
  );
});

test("detects newly available player identity matches", () => {
  const candidate = snapshot();

  candidate.events[0].sleeper_player_id =
    "123";

  assertChanged(candidate, "events");
});

test("detects estimated observations becoming actual", () => {
  const published = snapshot();

  published.events[0].observations[0].estimated =
    true;

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  candidate.events[0].observations[0].estimated =
    false;

  assertChanged(
    candidate,
    "events",
    published
  );
});

test("detects verification status changes", () => {
  const candidate = snapshot();

  candidate.events[0].verification_status =
    "CONFLICT";

  assertChanged(candidate, "events");
});

test("detects source evidence changes", () => {
  const candidate = snapshot();

  candidate.events[0].observations[0].source_url =
    "https://example.com/updated-report";

  assertChanged(candidate, "events");
});

test("detects event preservation status changes", () => {
  const published = snapshot();

  published.events[0].preservation_status =
    "RETAINED";

  const candidate = JSON.parse(
    JSON.stringify(published)
  );

  candidate.events[0].preservation_status =
    "REFRESHED";

  assertChanged(
    candidate,
    "events",
    published
  );
});

test("detects reporting calendar content changes", () => {
  const candidate = snapshot();

  candidate.team_calendars.SF.expected_dates[2] =
    "2026-12-05";

  assertChanged(candidate, "team_calendars");
});

test("detects missing reporting calendar entries", () => {
  const candidate = snapshot();

  delete candidate.team_calendars.NYG;

  assertChanged(candidate, "team_calendars");
});

test("detects inactive team membership changes", () => {
  const candidate = snapshot();

  candidate.teams_without_games.push("PHI");

  assertChanged(
    candidate,
    "teams_without_games"
  );
});

test("detects reporting period changes", () => {
  const candidate = snapshot();

  candidate.week = 14;

  assertChanged(candidate, "week");
});

test("detects unrecognized fields conservatively", () => {
  const candidate = snapshot();

  candidate.additional_information = {
    available: true
  };

  assertChanged(
    candidate,
    "additional_information"
  );
});

test("reports all changed sections in deterministic order", () => {
  const candidate = snapshot();

  candidate.events[0].status = "FP";

  candidate.team_calendars.SF.expected_dates.push(
    "2026-12-05"
  );

  candidate.teams_without_games.push("PHI");

  const result = assertChanged(
    candidate,
    "events"
  );

  assert.deepEqual(
    result.changed_sections,
    [
      "events",
      "team_calendars",
      "teams_without_games"
    ]
  );
});

test("rejects structurally invalid candidate snapshots", () => {
  const candidate = snapshot();

  delete candidate.team_calendars;

  const result = evaluatePublicationChanges(
    candidate,
    snapshot()
  );

  assert.equal(result.valid, false);
  assert.equal(result.changed, null);
  assert.equal(result.error_count, 1);
  assert.equal(result.candidate_fingerprint, null);
  assert.equal(result.published_fingerprint, null);
  assert.deepEqual(result.changed_sections, []);

  assert.equal(
    result.errors[0].code,
    "INVALID_TEAM_CALENDARS"
  );

  assert.equal(
    result.errors[0].path,
    "candidate.team_calendars"
  );
});

test("rejects structurally invalid published snapshots", () => {
  const published = snapshot();

  published.events[0].production_eligible =
    true;

  const result = evaluatePublicationChanges(
    snapshot(),
    published
  );

  assert.equal(result.valid, false);
  assert.equal(result.changed, null);

  assert.equal(
    result.errors[0].code,
    "INVALID_PRODUCTION_ELIGIBILITY"
  );

  assert.equal(
    result.errors[0].path,
    "published.events[0].production_eligible"
  );
});

test("reports invalid candidate and published snapshots together", () => {
  const candidate = snapshot();
  const published = snapshot();

  delete candidate.team_calendars;
  published.staging_only = false;

  const result = evaluatePublicationChanges(
    candidate,
    published
  );

  assert.equal(result.valid, false);
  assert.equal(result.changed, null);
  assert.equal(result.error_count, 2);
});

test("produces deterministic SHA-256 fingerprints", () => {
  const first = assertUnchanged(snapshot());
  const second = assertUnchanged(snapshot());

  assert.match(
    first.candidate_fingerprint,
    /^[a-f0-9]{64}$/
  );

  assert.equal(
    first.candidate_fingerprint,
    second.candidate_fingerprint
  );
});

test("does not modify candidate or published snapshots", () => {
  const candidate = snapshot();
  const published = snapshot();

  candidate.events.reverse();
  candidate.teams_without_games.reverse();

  const original = JSON.parse(
    JSON.stringify({
      candidate,
      published
    })
  );

  evaluatePublicationChanges(
    candidate,
    published
  );

  assert.deepEqual(
    { candidate, published },
    original
  );
});

test("ignores nested dated evidence collection timestamps", () => {
  const published = snapshot();
  published.events[0].dated_evidence = {
    first_seen_at: "2026-12-03T01:00:00Z",
    last_seen_at: "2026-12-03T02:00:00Z",
    observations: [{
      status: "LP",
      captured_at: "2026-12-03T02:00:00Z",
      capture_timestamps: ["2026-12-03T02:00:00Z"]
    }]
  };
  const candidate = JSON.parse(JSON.stringify(published));
  const evidence = candidate.events[0].dated_evidence;
  evidence.first_seen_at = "2026-12-04T01:00:00Z";
  evidence.last_seen_at = "2026-12-04T02:00:00Z";
  evidence.observations[0].captured_at = evidence.last_seen_at;
  evidence.observations[0].capture_timestamps.push(evidence.last_seen_at);
  assertUnchanged(candidate, published);
  evidence.observations[0].status = "DNP";
  assertChanged(candidate, "events", published);
});
