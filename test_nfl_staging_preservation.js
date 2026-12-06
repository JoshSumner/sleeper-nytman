const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  mergeStagingSnapshots,
  resolveSourceReferences,
  deduplicateSourceObservations
} = require("./nfl_staging_preservation.js");

function event(
  date = "2026-12-02",
  status = "LP",
  week = 13
) {
  return {
    player: "Example Player",
    team: "PHI",
    game_id: "100",
    practice_date: date,
    status,
    sleeper_id: "123",
    identity_status: "MATCHED",
    production_eligible: false,
    observations: [{
      season: 2026,
      week,
      season_type: "REG",
      team: "PHI",
      game_id: "100",
      practice_date: date,
      status,
      estimated: false
    }]
  };
}

function snapshot(
  events,
  week = 13,
  generatedAt = "2026-12-03T01:00:00Z"
) {
  return {
    season: 2026,
    week,
    season_type: "REG",
    generated_at: generatedAt,
    staging_only: true,
    production_verified: 0,
    events
  };
}

function sourceReferenceFixture(character = "a") {
  const captureId = character.repeat(64);
  const sourceUrl =
    "https://www.philadelphiaeagles.com/team/injury-report/";

  const input = event();

  input.observations[0].source_url = sourceUrl;
  input.observations[0].source_ref = 1;

  const result = snapshot([input]);

  result.source_metadata = [{
    source_capture_id: captureId,
    url: sourceUrl,
    game_id: input.game_id,
    captured_at: "2026-12-03T01:00:00Z"
  }];

  return result;
}

test("resolves overlapping references using each snapshot registry", () => {
  const previous = sourceReferenceFixture("a");
  const current = sourceReferenceFixture("b");

  const resolvedPrevious = resolveSourceReferences(previous);
  const resolvedCurrent = resolveSourceReferences(current);

  assert.equal(
    resolvedPrevious.events[0].observations[0].source_capture_id,
    "a".repeat(64)
  );

  assert.equal(
    resolvedCurrent.events[0].observations[0].source_capture_id,
    "b".repeat(64)
  );
});

test("resolves both primary and prior source references", () => {
  const input = sourceReferenceFixture();

  input.events[0].prior_observations = [
    structuredClone(input.events[0].observations[0])
  ];

  const result = resolveSourceReferences(input);

  for (const observation of [
    ...result.events[0].observations,
    ...result.events[0].prior_observations
  ]) {
    assert.equal(
      observation.source_capture_id,
      "a".repeat(64)
    );

    assert.equal(
      Object.hasOwn(observation, "source_ref"),
      false
    );
  }
});

test("preserves source metadata and does not mutate the original snapshot", () => {
  const input = sourceReferenceFixture();
  const original = structuredClone(input);

  const result = resolveSourceReferences(input);

  assert.deepEqual(input, original);
  assert.deepEqual(
    result.source_metadata,
    original.source_metadata
  );

  assert.deepEqual(
    resolveSourceReferences(result),
    result
  );
});

test("rejects invalid or missing source references", () => {
  for (const reference of [0, -1, 2, 1.5, "1", null]) {
    const input = sourceReferenceFixture();

    input.events[0].observations[0].source_ref = reference;

    assert.throws(
      () => resolveSourceReferences(input),
      /Invalid practice report source reference/
    );
  }

  const input = sourceReferenceFixture();
  delete input.source_metadata;

  assert.throws(
    () => resolveSourceReferences(input),
    /Invalid practice report source reference/
  );
});

test("rejects contradictory source metadata associations", () => {
  for (const changes of [
    { game_id: "999" },
    { url: "https://example.com/report" },
    { source_capture_id: "invalid" }
  ]) {
    const input = sourceReferenceFixture();

    Object.assign(input.source_metadata[0], changes);

    assert.throws(
      () => resolveSourceReferences(input),
      /Invalid practice report source reference/
    );
  }

  const input = sourceReferenceFixture();

  input.events[0].observations[0].source_capture_id =
    "b".repeat(64);

  assert.throws(
    () => resolveSourceReferences(input),
    /Invalid practice report source reference/
  );
});

test("preserves legacy snapshots without source metadata", () => {
  const input = snapshot([event()]);

  assert.deepEqual(
    resolveSourceReferences(input),
    input
  );
});

function sourceDeduplicationFixture() {
  const previous = resolveSourceReferences(
    sourceReferenceFixture("a")
  );

  const current = resolveSourceReferences(
    sourceReferenceFixture("b")
  );

  const oldObservation =
    previous.events[0].observations[0];

  const newObservation =
    current.events[0].observations[0];

  const oldMetadata = previous.source_metadata[0];
  const newMetadata = current.source_metadata[0];

  oldObservation.injury = "Ankle";
  newObservation.injury = "Ankle";

  oldMetadata.html_sha256 = "c".repeat(64);
  newMetadata.html_sha256 = "d".repeat(64);

  oldMetadata.headline = "Week 13 injury report";
  newMetadata.headline = "Week 13 injury report";

  newMetadata.captured_at = "2026-12-03T05:00:00Z";

  return {
    oldObservation,
    newObservation,
    oldMetadata,
    newMetadata,
    evidence: [oldObservation, newObservation],
    metadata: [oldMetadata, newMetadata]
  };
}

test("consolidates repeated captures of unchanged source evidence", () => {
  const f = sourceDeduplicationFixture();

  const result = deduplicateSourceObservations(
    f.evidence,
    f.metadata
  );

  assert.equal(result.length, 1);

  assert.equal(
    result[0].source_capture_id,
    f.newMetadata.source_capture_id
  );

  assert.equal(
    result[0].source_first_seen_at,
    f.oldMetadata.captured_at
  );

  assert.equal(
    result[0].source_last_seen_at,
    f.newMetadata.captured_at
  );
});

test("retains latest actual capture regardless of input order", () => {
  const f = sourceDeduplicationFixture();

  const result = deduplicateSourceObservations(
    [...f.evidence].reverse(),
    f.metadata
  );

  assert.equal(result.length, 1);

  assert.equal(
    result[0].source_capture_id,
    f.newMetadata.source_capture_id
  );

  assert.equal(
    result[0].source_first_seen_at,
    f.oldMetadata.captured_at
  );
});

test("preserves meaningful practice observation changes", () => {
  for (const changes of [
    { status: "FP" },
    { status: "DNP" },
    { injury: "Knee" },
    { estimated: true },
    { practice_date: "2026-12-03" },
    { article_supported: true },
    { verification_status: "ARTICLE_SUPPORTED" }
  ]) {
    const f = sourceDeduplicationFixture();

    Object.assign(f.newObservation, changes);

    const result = deduplicateSourceObservations(
      f.evidence,
      f.metadata
    );

    assert.equal(result.length, 2);
  }
});

test("preserves meaningful source metadata changes", () => {
  for (const changes of [
    { headline: "Updated Week 13 injury report" },
    { published_at: "2026-12-03T04:00:00Z" },
    { modified_at: "2026-12-03T04:30:00Z" },
    { reported_week: 13 },
    { freshness_status: "CURRENT" },
    { period_conflicts: ["week mismatch"] }
  ]) {
    const f = sourceDeduplicationFixture();

    Object.assign(f.newMetadata, changes);

    const result = deduplicateSourceObservations(
      f.evidence,
      f.metadata
    );

    assert.equal(result.length, 2);
  }
});

test("preserves observations from different publishing websites", () => {
  const f = sourceDeduplicationFixture();

  const url =
    "https://www.azcardinals.com/team/injury-report/";

  f.newObservation.source_url = url;
  f.newMetadata.url = url;

  const result = deduplicateSourceObservations(
    f.evidence,
    f.metadata
  );

  assert.equal(result.length, 2);
});

test("preserves observations with missing or mismatched metadata", () => {
  const f = sourceDeduplicationFixture();

  assert.equal(
    deduplicateSourceObservations(
      f.evidence,
      [f.oldMetadata]
    ).length,
    2
  );

  f.newMetadata.game_id = "999";

  assert.equal(
    deduplicateSourceObservations(
      f.evidence,
      f.metadata
    ).length,
    2
  );

  f.newMetadata.game_id =
    f.newObservation.game_id;

  f.newMetadata.url =
    "https://example.com/report";

  assert.equal(
    deduplicateSourceObservations(
      f.evidence,
      f.metadata
    ).length,
    2
  );
});

test("preserves legacy observation deduplication behavior", () => {
  const original = event().observations[0];

  const duplicate = structuredClone(original);

  const changed = {
    ...original,
    status: "DNP"
  };

  assert.deepEqual(
    deduplicateSourceObservations([
      original,
      duplicate,
      changed
    ]),
    [original, changed]
  );
});

test("repeated source deduplication preserves bounded history", () => {
  const f = sourceDeduplicationFixture();

  const first = deduplicateSourceObservations(
    f.evidence,
    f.metadata
  );

  const second = deduplicateSourceObservations(
    [...first, f.newObservation],
    f.metadata
  );

  assert.deepEqual(second, first);
  assert.equal(second.length, 1);
});

test("source deduplication does not mutate observations or metadata", () => {
  const f = sourceDeduplicationFixture();

  const original = structuredClone([
    f.evidence,
    f.metadata
  ]);

  deduplicateSourceObservations(
    f.evidence,
    f.metadata
  );

  assert.deepEqual(
    [f.evidence, f.metadata],
    original
  );
});

test("source deduplication rejects contradictory capture metadata", () => {
  const f = sourceDeduplicationFixture();

  assert.throws(
    () => deduplicateSourceObservations(
      f.evidence,
      [
        ...f.metadata,
        {
          ...f.oldMetadata,
          headline: "Contradictory headline"
        }
      ]
    ),
    /Conflicting source capture metadata/
  );
});

test("historical merge consolidates unchanged source captures", () => {
  const previous = sourceReferenceFixture("a");
  const current = sourceReferenceFixture("b");

  current.generated_at = "2026-12-03T05:00:00Z";
  current.source_metadata[0].captured_at =
    current.generated_at;

  const result = mergeStagingSnapshots(
    previous,
    current
  );

  assert.equal(result.source_metadata.length, 1);
  assert.equal(
    result.source_metadata[0].source_capture_id,
    "b".repeat(64)
  );

  const retained = result.events[0];

  assert.equal(retained.observations[0].source_ref, 1);
  assert.equal(retained.prior_observations.length, 1);
  assert.equal(retained.prior_observations[0].source_ref, 1);

  assert.equal(
    retained.prior_observations[0].source_first_seen_at,
    previous.source_metadata[0].captured_at
  );

  assert.equal(
    retained.prior_observations[0].source_last_seen_at,
    current.source_metadata[0].captured_at
  );

  assert.equal(result.production_verified, 0);
  assert.equal(retained.production_eligible, false);
});

test("historical merge preserves changed participation and source versions", () => {
  const previous = sourceReferenceFixture("a");
  const current = sourceReferenceFixture("b");

  current.generated_at = "2026-12-03T05:00:00Z";
  current.source_metadata[0].captured_at =
    current.generated_at;

  current.events[0].status = "DNP";
  current.events[0].observations[0].status = "DNP";

  const result = mergeStagingSnapshots(
    previous,
    current
  );

  assert.equal(result.source_metadata.length, 2);
  assert.equal(
    result.events[0].preservation_status,
    "CONFLICT"
  );
  assert.equal(result.events[0].status, null);

  const resolved = resolveSourceReferences(result);
  const history = resolved.events[0].prior_observations;

  assert.equal(history.length, 2);

  assert.equal(
    history.find(item => item.status === "LP").source_capture_id,
    "a".repeat(64)
  );

  assert.equal(
    history.find(item => item.status === "DNP").source_capture_id,
    "b".repeat(64)
  );
});

test("historical merge retains metadata for missing current reports", () => {
  const previous = sourceReferenceFixture();

  const result = mergeStagingSnapshots(
    previous,
    snapshot([], 13, "2026-12-03T05:00:00Z")
  );

  assert.equal(result.events.length, 1);
  assert.equal(result.source_metadata.length, 1);
  assert.equal(
    result.events[0].observations[0].source_ref,
    1
  );

  assert.equal(
    result.source_metadata[0].captured_at,
    previous.source_metadata[0].captured_at
  );
});

test("historical merge prunes metadata for excluded players", () => {
  const previous = sourceReferenceFixture();

  previous.events[0].observations[0].position = "LB";

  const result = mergeStagingSnapshots(
    previous,
    snapshot([])
  );

  assert.equal(result.events.length, 0);
  assert.equal(
    Object.hasOwn(result, "source_metadata"),
    false
  );
});

test("historical merge removes obsolete metadata at weekly rollover", () => {
  const previous = sourceReferenceFixture();

  const current = snapshot(
    [event("2026-12-09", "FP", 14)],
    14,
    "2026-12-10T01:00:00Z"
  );

  const result = mergeStagingSnapshots(
    previous,
    current
  );

  assert.equal(result.preservation.period_reset, true);
  assert.equal(result.events.length, 1);

  assert.equal(
    Object.hasOwn(result, "source_metadata"),
    false
  );
});

test("repeated historical merges keep source history bounded", () => {
  let result = sourceReferenceFixture("a");

  for (let index = 1; index <= 12; index++) {
    const current = sourceReferenceFixture(
      index.toString(16)
    );

    current.generated_at = new Date(
      Date.parse("2026-12-03T01:00:00Z") +
      index * 3600000
    ).toISOString();

    current.source_metadata[0].captured_at =
      current.generated_at;

    result = mergeStagingSnapshots(
      result,
      current
    );

    assert.equal(result.source_metadata.length, 1);
    assert.equal(result.events.length, 1);
    assert.equal(
      result.events[0].prior_observations.length,
      1
    );

    assert.equal(
      result.events[0].prior_observations[0].source_first_seen_at,
      "2026-12-03T01:00:00Z"
    );

    assert.equal(
      result.source_metadata[0].captured_at,
      current.generated_at
    );

    assert.equal(result.production_verified, 0);
  }
});

test("removes excluded historical events without losing relevant history", () => {
  const excluded = event();
  excluded.observations[0].position = "LB";
  const relevant = event("2026-12-03");
  relevant.observations[0].position = "RB";
  const result = mergeStagingSnapshots(snapshot([excluded, relevant]), snapshot([]));
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].practice_date, relevant.practice_date);
  assert.equal(result.identity_counts.MATCHED, 1);
  assert.equal(mergeStagingSnapshots(result, snapshot([])).events.length, 1);
});

test("protects relevant history when current position is excluded", () => {
  const previous = event();
  previous.observations[0].position = "RB";
  const current = event();
  current.observations[0].position = "LB";
  const result = mergeStagingSnapshots(snapshot([previous]), snapshot([current]));
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].observations[0].position, "RB");
});

test("first collection adds new events", () => {
  const result = mergeStagingSnapshots(
    null,
    snapshot([event()])
  );

  assert.equal(result.events.length, 1);
  assert.equal(result.preservation.added, 1);
  assert.equal(
    result.events[0].preservation_status,
    "NEW"
  );
});

test("missing report retains previous event", () => {
  const result = mergeStagingSnapshots(
    snapshot([event()]),
    snapshot([])
  );

  assert.equal(result.events.length, 1);
  assert.equal(result.preservation.retained, 1);
  assert.equal(
    result.events[0].preservation_status,
    "RETAINED"
  );
});

test("additional practice date preserves history", () => {
  const result = mergeStagingSnapshots(
    snapshot([event()]),
    snapshot([
      event("2026-12-03", "FP")
    ])
  );

  assert.equal(result.events.length, 2);
  assert.equal(result.preservation.added, 1);
  assert.equal(result.preservation.retained, 1);
});

test("identical report refreshes existing event", () => {
  const result = mergeStagingSnapshots(
    snapshot([event()]),
    snapshot([event()])
  );

  assert.equal(result.events.length, 1);
  assert.equal(result.preservation.refreshed, 1);
});

test("different participation statuses flag conflict", () => {
  const result = mergeStagingSnapshots(
    snapshot([event()]),
    snapshot([
      event("2026-12-02", "DNP")
    ])
  );

  assert.equal(result.preservation.conflicts, 1);
  assert.equal(result.events[0].status, null);
  assert.equal(
    result.events[0].preservation_status,
    "CONFLICT"
  );
});

test("different Sleeper identities flag conflict", () => {
  const changed = {
    ...event(),
    sleeper_id: "456"
  };

  const result = mergeStagingSnapshots(
    snapshot([event()]),
    snapshot([changed])
  );

  assert.equal(result.preservation.conflicts, 1);
  assert.equal(
    result.events[0].conflict_details.identity,
    true
  );
});

test("estimated participation disagreement flags conflict", () => {
  const changed = event();

  changed.observations[0].estimated = true;

  const result = mergeStagingSnapshots(
    snapshot([event()]),
    snapshot([changed])
  );

  assert.equal(result.preservation.conflicts, 1);
  assert.equal(
    result.events[0].conflict_details.estimated,
    true
  );
});

test("unresolved conflicts remain isolated", () => {
  const first = mergeStagingSnapshots(
    snapshot([event()]),
    snapshot([
      event("2026-12-02", "DNP")
    ])
  );

  const result = mergeStagingSnapshots(
    first,
    snapshot([
      event("2026-12-02", "DNP")
    ])
  );

  assert.equal(
    result.events[0].preservation_status,
    "CONFLICT"
  );

  assert.equal(result.events[0].status, null);
});

test("weekly rollover removes previous-week events", () => {
  const result = mergeStagingSnapshots(
    snapshot([event()]),
    snapshot(
      [event("2026-12-09", "FP", 14)],
      14,
      "2026-12-10T01:00:00Z"
    )
  );

  assert.equal(result.events.length, 1);
  assert.equal(result.preservation.period_reset, true);
  assert.equal(
    result.events[0].practice_date,
    "2026-12-09"
  );
});

test("mixed reporting periods are rejected", () => {
  assert.throws(() =>
    mergeStagingSnapshots(
      null,
      snapshot([event()], 14)
    )
  );
});

test("older collection cannot overwrite newer snapshot", () => {
  assert.throws(() =>
    mergeStagingSnapshots(
      snapshot(
        [event()],
        13,
        "2026-12-03T02:00:00Z"
      ),
      snapshot([event()])
    )
  );
});

test("production safeguards remain enforced", () => {
  const result = mergeStagingSnapshots(
    snapshot([event()]),
    snapshot([])
  );

  assert.equal(result.staging_only, true);
  assert.equal(result.production_verified, 0);
  assert.equal(
    result.events[0].production_eligible,
    false
  );
});

test("duplicate staging events are rejected", () => {
  assert.throws(() =>
    mergeStagingSnapshots(
      null,
      snapshot([event(), event()])
    )
  );
});

test("retained events preserve last observed timestamp", () => {
  const result = mergeStagingSnapshots(
    snapshot([event()]),
    snapshot(
      [],
      13,
      "2026-12-03T05:00:00Z"
    )
  );

  assert.equal(
    result.events[0].last_seen_at,
    "2026-12-03T01:00:00Z"
  );
});

function datedEvent(changes = {}) {
  const base = event();
  const record = {
    ...base.observations[0], player: base.player,
    position: "RB", injury: "Ankle", estimated: null,
    source_url: "https://www.philadelphiaeagles.com/news/test",
    source_metadata: { html_sha256: "a".repeat(64) },
    captured_at: "2026-12-03T00:00:00Z",
    verification_status: "UNVERIFIED_PERIOD",
    article_supported: false, production_eligible: false,
    ...changes
  };
  const assessment = { production_eligible: false, article_supported: false };
  base.dated_evidence = {
    observations: [record],
    latest_comparison: {
      team: base.team, player: base.player, game_id: base.game_id,
      practice_date: base.practice_date, dated_candidate_count: 1,
      comparison_status: "AGREEMENT_WITH_UNCERTAINTY",
      baseline_assessment: { ...assessment },
      combined_assessment: { ...assessment }, production_eligible: false
    },
    production_eligible: false
  };
  return base;
}

function mergeDated(old, fresh) {
  return mergeStagingSnapshots(
    old === null ? null : snapshot([old]),
    snapshot(fresh === null ? [] : [fresh], 13, "2026-12-03T05:00:00Z")
  ).events[0];
}

test("dated evidence is new on first collection", () => {
  const d = mergeDated(null, datedEvent()).dated_evidence;
  assert.equal(d.preservation_status, "NEW");
  assert.equal(d.observations.length, 1);
});

test("identical dated evidence deduplicates", () => {
  const d = mergeDated(datedEvent(), datedEvent()).dated_evidence;
  assert.equal(d.observations.length, 1);
  assert.equal(d.preservation_status, "REFRESHED");
});

test("dated capture timestamps accumulate", () => {
  const d = mergeDated(datedEvent(), datedEvent({ captured_at: "2026-12-03T04:00:00Z" })).dated_evidence;
  assert.deepEqual(d.observations[0].capture_timestamps, ["2026-12-03T00:00:00Z", "2026-12-03T04:00:00Z"]);
  assert.equal(d.first_seen_at, "2026-12-03T00:00:00Z");
  assert.equal(d.last_seen_at, "2026-12-03T04:00:00Z");
});

test("accumulated dated capture history survives", () => {
  const old = datedEvent({ capture_timestamps: ["2026-12-03T00:30:00Z"] });
  const d = mergeDated(old, datedEvent()).dated_evidence;
  assert.equal(d.observations[0].capture_timestamps.length, 2);
  assert.ok(d.observations[0].capture_timestamps.includes("2026-12-03T00:30:00Z"));
});

test("distinct dated source URLs survive", () => {
  assert.equal(mergeDated(datedEvent(), datedEvent({ source_url: "https://www.azcardinals.com/news/test" })).dated_evidence.observations.length, 2);
});

test("changed dated HTML digest survives", () => {
  assert.equal(mergeDated(datedEvent(), datedEvent({ source_metadata: { html_sha256: "b".repeat(64) } })).dated_evidence.observations.length, 2);
});

test("changed dated participation survives without changing primary status", () => {
  const result = mergeDated(datedEvent(), datedEvent({ status: "FP" }));
  assert.deepEqual(result.dated_evidence.observations.map(r => r.status), ["LP", "FP"]);
  assert.equal(result.status, "LP");
});

test("changed dated injury description survives", () => {
  assert.deepEqual(mergeDated(datedEvent(), datedEvent({ injury: "Knee" })).dated_evidence.observations.map(r => r.injury), ["Ankle", "Knee"]);
});

test("unavailable article retains dated evidence", () => {
  const d = mergeDated(datedEvent(), event()).dated_evidence;
  assert.equal(d.preservation_status, "RETAINED");
  assert.equal(d.observations.length, 1);
  assert.equal(d.latest_comparison, null);
});

test("entire missing event retains dated evidence", () => {
  const result = mergeDated(datedEvent(), null);
  assert.equal(result.preservation_status, "RETAINED");
  assert.equal(result.dated_evidence.preservation_status, "RETAINED");
  assert.equal(result.dated_evidence.observations.length, 1);
  assert.equal(result.dated_evidence.latest_comparison, null);
});

test("retained conflicted event keeps dated history", () => {
  const old = datedEvent();
  old.preservation_status = "CONFLICT";
  old.status = null;
  const result = mergeDated(old, null);
  assert.equal(result.preservation_status, "CONFLICT");
  assert.equal(result.status, null);
  assert.equal(result.dated_evidence.preservation_status, "RETAINED");
  assert.equal(result.dated_evidence.observations.length, 1);
});

test("missing current comparison clears prior comparison", () => {
  const fresh = datedEvent();
  delete fresh.dated_evidence.latest_comparison;
  const d = mergeDated(datedEvent(), fresh).dated_evidence;
  assert.equal(d.latest_comparison, null);
  assert.equal(d.comparison_scope, null);
});

test("dated evidence does not cross reporting periods", () => {
  const result = mergeStagingSnapshots(snapshot([datedEvent()]), snapshot([event("2026-12-09", "FP", 14)], 14, "2026-12-10T01:00:00Z"));
  assert.equal(result.preservation.period_reset, true);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].dated_evidence, undefined);
});

test("dated preservation leaves primary event and inputs unchanged", () => {
  const old = datedEvent();
  const fresh = datedEvent();
  const original = structuredClone([old, fresh]);
  const { dated_evidence, ...primary } = mergeDated(old, fresh);
  assert.deepEqual(primary, mergeDated(event(), event()));
  assert.deepEqual([old, fresh], original);
  assert.equal(dated_evidence.production_eligible, false);
});

test("incorrect historical reporting context is rejected", () => {
  for (const changes of [{ season: 2025 }, { week: 12 }, { season_type: "POST" }]) {
    assert.equal(mergeDated(datedEvent(changes), event()).dated_evidence, undefined);
  }
});

test("incorrect historical event identity is rejected", () => {
  for (const changes of [{ player: "Example Player Jr." }, { team: "ARI" }, { game_id: "200" }, { practice_date: "2026-12-01" }]) {
    assert.equal(mergeDated(datedEvent(changes), event()).dated_evidence, undefined);
  }
});

test("malformed dated observations are safely excluded", () => {
  for (const observations of [null, {}, [null, 7, []], [datedEvent({ capture_timestamps: {} }).dated_evidence.observations[0]]]) {
    const old = datedEvent();
    old.dated_evidence.observations = observations;
    assert.equal(mergeDated(old, event()).dated_evidence, undefined);
  }
});

test("unauthorized dated verification flags are rejected", () => {
  for (const changes of [{ production_eligible: true }, { article_supported: true }, { verification_status: "ARTICLE_SUPPORTED" }]) {
    assert.equal(mergeDated(datedEvent(changes), event()).dated_evidence, undefined);
  }
  const fresh = datedEvent();
  fresh.dated_evidence.latest_comparison.combined_assessment.production_eligible = true;
  assert.equal(mergeDated(null, fresh).dated_evidence.latest_comparison, null);
});

test("latest comparison explicitly covers current collection only", () => {
  const d = mergeDated(datedEvent(), datedEvent({ source_metadata: { html_sha256: "b".repeat(64) } })).dated_evidence;
  assert.equal(d.observations.length, 2);
  assert.equal(d.latest_comparison.dated_candidate_count, 1);
  assert.equal(d.comparison_scope, "CURRENT_COLLECTION_ONLY");
});

test("repeated dated preservation does not grow evidence history", () => {
  const fresh = datedEvent();
  const first = mergeDated(datedEvent(), fresh);
  const second = mergeDated(first, fresh);
  assert.deepEqual(second.dated_evidence, first.dated_evidence);
});
