const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  buildStaging,
  compactSourceMetadata
} = require("./build_nfl_injury_staging.js");

const period = { season: 2026, week: 13, season_type: "REG" };
const event = { player: "Example Player", team: "PHI", game_id: "1",
  practice_date: "2026-12-02", observations: [{ ...period, team: "PHI",
  game_id: "1", practice_date: "2026-12-02", position: "RB" }] };
const player = { full_name: "Example Player", team: "PHI", position: "RB" };
const build = roster => buildStaging({ events: [event] }, roster, period);
function metadataFixture() {
  const captureId = "a".repeat(64);
  const sourceUrl =
    "https://www.philadelphiaeagles.com/team/injury-report/week/REG-13";

  const input = structuredClone(event);

  input.observations[0].source_capture_id = captureId;
  input.observations[0].source_url = sourceUrl;

  const metadata = {
    source_capture_id: captureId,
    url: sourceUrl,
    game_id: "1",
    source_type: "WEEKLY_REPORT",
    captured_at: "2026-12-04T19:00:00Z",
    headline: null,
    published_at: null
  };

  return { input, metadata, captureId };
}

test("stores shared source metadata once with compact references", () => {
  const { input, metadata } = metadataFixture();

  input.observations.push(
    structuredClone(input.observations[0])
  );

  const snapshot = buildStaging(
    { events: [input] }, {}, period
  );

  const result = compactSourceMetadata(snapshot, [metadata]);

  assert.equal(result.source_metadata.length, 1);

  for (const observation of result.events[0].observations) {
    assert.equal(observation.source_ref, 1);
    assert.equal(
      Object.hasOwn(observation, "source_capture_id"),
      false
    );
  }

  assert.deepEqual(result.source_metadata[0], metadata);
});

test("omits metadata not referenced by retained observations", () => {
  const { input, metadata } = metadataFixture();

  const snapshot = buildStaging(
    { events: [input] }, {}, period
  );

  const result = compactSourceMetadata(snapshot, [
    metadata,
    {
      ...metadata,
      source_capture_id: "b".repeat(64)
    }
  ]);

  assert.equal(result.source_metadata.length, 1);

  input.observations[0].position = "LB";

  const excluded = compactSourceMetadata(
    buildStaging({ events: [input] }, {}, period),
    [metadata]
  );

  assert.equal(excluded.events.length, 0);
  assert.equal(
    Object.hasOwn(excluded, "source_metadata"),
    false
  );
});

test("does not attach metadata from an incorrect source or game", () => {
  const { input, metadata, captureId } = metadataFixture();

  const snapshot = buildStaging(
    { events: [input] }, {}, period
  );

  for (const changes of [
    { game_id: "999" },
    { url: "https://example.com/report" }
  ]) {
    const result = compactSourceMetadata(snapshot, [
      { ...metadata, ...changes }
    ]);

    const observation = result.events[0].observations[0];

    assert.equal(observation.source_capture_id, captureId);
    assert.equal(
      Object.hasOwn(observation, "source_ref"),
      false
    );
    assert.equal(
      Object.hasOwn(result, "source_metadata"),
      false
    );
  }
});

test("preserves legacy observations and does not mutate input", () => {
  const { input, metadata, captureId } = metadataFixture();

  const snapshot = buildStaging(
    { events: [input] }, {}, period
  );

  const original = structuredClone(snapshot);

  compactSourceMetadata(snapshot, [metadata]);

  assert.deepEqual(snapshot, original);
  assert.equal(
    snapshot.events[0].observations[0].source_capture_id,
    captureId
  );

  const legacy = buildStaging(
    { events: [structuredClone(event)] }, {}, period
  );

  assert.deepEqual(
    compactSourceMetadata(legacy, [metadata]),
    legacy
  );
});

test("rejects contradictory metadata for the same capture", () => {
  const { input, metadata } = metadataFixture();

  const snapshot = buildStaging(
    { events: [input] }, {}, period
  );

  assert.throws(
    () => compactSourceMetadata(snapshot, [
      metadata,
      {
        ...metadata,
        captured_at: "2026-12-05T19:00:00Z"
      }
    ]),
    /Conflicting source capture metadata/
  );
});

test("excludes clearly irrelevant practice positions", () => {
  for (const position of ["T", "G", "C", "DE", "DT", "LB", "CB", "S", "P", "LS"]) {
    const input = structuredClone(event);
    input.observations[0].position = position;
    const result = buildStaging({ events: [input] }, {}, period);
    assert.equal(result.events.length, 0);
    assert.deepEqual(result.identity_counts, { MATCHED: 0, AMBIGUOUS: 0, UNMATCHED: 0 });
  }
});

test("retains fantasy positions even when unmatched", () => {
  for (const position of ["QB", "RB", "WR", "TE", "K", "FB"]) {
    const input = structuredClone(event);
    input.observations[0].position = position;
    assert.equal(buildStaging({ events: [input] }, {}, period).events.length, 1);
  }
});

test("retains unknown or conflicting position evidence", () => {
  for (const position of ["RB", "", "UNKNOWN"]) {
    const input = structuredClone(event);
    input.observations[0].position = "LB";
    input.observations.push({ ...input.observations[0], position });
    assert.equal(buildStaging({ events: [input] }, {}, period).events.length, 1);
  }
});

test("reports exact normalized and last-name matching methods", () => {
  const examples = [
    ["Example Player", "Example Player", "a", "EXACT"],
    ["Example Player", "Example Player Jr.", "a", "NORMALIZED"],
    ["Bam Knight", "Zonovan Knight", "8122", "LAST_NAME"]
  ];

  for (const [reportName, sleeperName, id, method] of examples) {
    const input = structuredClone(event);
    input.player = reportName;
    const diagnostics = {};

    const result = buildStaging(
      { events: [input] },
      { [id]: { ...player, full_name: sleeperName } },
      period,
      diagnostics
    );

    assert.equal(result.events[0].sleeper_id, id);
    assert.equal(diagnostics.matching_methods[method], 1);
    assert.equal(diagnostics.identity_counts.MATCHED, 1);
    assert.equal(diagnostics.matching_rate, 100);
  }
});

test("reports excluded positions without retaining player details", () => {
  const input = structuredClone(event);
  input.observations[0].position = "LB";
  const diagnostics = {};

  const result = buildStaging(
    { events: [input] }, {}, period, diagnostics
  );

  assert.equal(result.events.length, 0);
  assert.equal(diagnostics.collected_events, 1);
  assert.equal(diagnostics.excluded_events, 1);
  assert.equal(diagnostics.retained_events, 0);
  assert.deepEqual(diagnostics.excluded_by_position, { LB: 1 });
  assert.equal(diagnostics.unresolved_events.length, 0);
  assert.equal(diagnostics.matching_rate, null);
});

test("reports unmatched practice event identities", () => {
  const diagnostics = {};

  buildStaging({ events: [event] }, {}, period, diagnostics);

  assert.equal(diagnostics.identity_counts.UNMATCHED, 1);
  assert.equal(diagnostics.unresolved_events.length, 1);
  assert.equal(diagnostics.unresolved_events[0].player, event.player);
  assert.equal(diagnostics.unresolved_events[0].identity_status, "UNMATCHED");
  assert.equal(diagnostics.matching_rate, 0);
});

test("reports ambiguous identities without counting successful matches", () => {
  const diagnostics = {};

  buildStaging(
    { events: [event] },
    { a: player, b: player },
    period,
    diagnostics
  );

  assert.equal(diagnostics.identity_counts.AMBIGUOUS, 1);
  assert.equal(diagnostics.unresolved_events[0].identity_status, "AMBIGUOUS");
  assert.deepEqual(diagnostics.unresolved_events[0].candidate_ids, ["a", "b"]);
  assert.deepEqual(diagnostics.matching_methods, {
    EXACT: 0,
    NORMALIZED: 0,
    LAST_NAME: 0,
    SPELLING: 0
  });
});

test("keeps collection diagnostics outside the staging snapshot", () => {
  const diagnostics = {};

  const result = buildStaging(
    { events: [event] },
    { a: player },
    period,
    diagnostics
  );

  assert.equal(result.diagnostics, undefined);
  assert.equal(result.events[0].match_method, undefined);
  assert.equal(diagnostics.collected_events,
    diagnostics.excluded_events + diagnostics.retained_events);
  assert.equal(diagnostics.identity_counts.MATCHED,
    Object.values(diagnostics.matching_methods)
      .reduce((total, count) => total + count, 0));
});

test("spelling association requires a unique eligible roster candidate", () => {
  const input = { ...event, player: "Keaton Mitchel" };
  const correct = { ...player, full_name: "Keaton Mitchell", injury_status: "Questionable" };
  const run = roster => buildStaging({ events: [input] }, roster, period).events[0];
  assert.equal(run({ a: correct }).identity_association.method, "SPELLING");
  assert.equal(run({ a: correct }).sleeper_id, "a");
  assert.equal(run({ a: correct, b: correct }).identity_status, "AMBIGUOUS");
  assert.equal(run({ a: { ...correct, team: "BUF" } }).identity_status, "UNMATCHED");
  assert.equal(run({ a: { ...correct, position: "WR" } }).identity_status, "UNMATCHED");
  assert.equal(run({ a: correct, b: { ...correct, full_name: "Keaton Mitchel" } }).sleeper_id, "b");
  assert.equal(run({ a: correct, b: { ...correct, full_name: "Other Mitchel" } }).identity_status, "AMBIGUOUS");
});

test("game designation corroborates but does not decide player identity", () => {
  const input = structuredClone(event);
  input.player = "Keaton Mitchel";
  const correct = { ...player, full_name: "Keaton Mitchell", injury_status: "Questionable" };
  const run = (roster = { a: correct }) => buildStaging({ events: [input] }, roster, period).events[0];
  input.observations[0].status = "LP";
  assert.equal(run().identity_association.designation_comparison, "UNAVAILABLE");
  input.observations[0].game_status = "Questionable";
  assert.equal(run().identity_association.designation_comparison, "AGREES");
  assert.equal(run({ a: correct, b: { ...correct, injury_status: "Out" } }).identity_status, "AMBIGUOUS");
  input.observations[0].game_status = "Out";
  assert.equal(run().identity_association.designation_comparison, "DIFFERS");
  assert.equal(run().sleeper_id, "a");
  input.observations[0].game_status_conflict = true;
  assert.equal(run().identity_association.designation_comparison, "CONFLICT");
  assert.equal(run().production_eligible, false);
});

test("weak name similarity is not rescued by a matching designation", () => {
  const input = structuredClone(event);
  input.player = "Kayshon Battle";
  input.observations[0].game_status = "Questionable";
  const result = buildStaging({ events: [input] }, { a: {
    ...player, full_name: "Kayshon Boutte", injury_status: "Questionable"
  } }, period).events[0];
  assert.equal(result.identity_status, "UNMATCHED");
  assert.equal(result.identity_association, null);
});

test("unique match remains staging only", () => {
  const result = build({ a: player });
  assert.equal(result.events[0].sleeper_id, "a");
  assert.equal(result.events[0].production_eligible, false);
});
test("ambiguous IDs withheld", () => {
  assert.equal(build({ a: player, b: player }).events[0].identity_status, "AMBIGUOUS");
});
test("wrong team withheld", () => {
  assert.equal(build({ a: { ...player, team: "NYG" } }).events[0].identity_status, "UNMATCHED");
});
test("wrong position withheld", () => {
  assert.equal(build({ a: { ...player, position: "WR" } }).events[0].sleeper_id, null);
});
test("wrong week rejected", () => {
  assert.throws(() => buildStaging({ events: [event] }, {}, { ...period, week: 14 }));
});

function datedFixture() {
  const candidate = { ...period, team: event.team, player: event.player,
    game_id: event.game_id, practice_date: event.practice_date,
    position: "RB", status: "LP", estimated: null,
    source_url: "https://www.philadelphiaeagles.com/news/test",
    captured_at: "2026-12-03T02:00:00Z",
    capture_timestamps: ["2026-12-03T02:00:00Z", "2026-12-03T02:05:00Z"],
    source_metadata: { html_sha256: "a".repeat(64) },
    verification_status: "UNVERIFIED_PERIOD", article_supported: false,
    production_eligible: false };
  const association = { team: event.team, player: event.player,
    game_id: event.game_id, practice_date: event.practice_date,
    association_status: "MATCHED", matching_event_count: 1, candidate };
  const comparison = { team: event.team, player: event.player,
    game_id: event.game_id, practice_date: event.practice_date,
    dated_candidate_count: 1, comparison_status: "AGREEMENT_WITH_UNCERTAINTY",
    production_eligible: false };
  return { events: [event], dated_associations: [association],
    dated_comparisons: [comparison] };
}

test("protects conflicting dated position evidence before filtering", () => {
  const input = datedFixture();
  input.events = [structuredClone(event)];
  input.events[0].observations[0].position = "LB";
  const diagnostics = {};
  const result = buildStaging(input, { a: player }, period, diagnostics);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].dated_evidence.observations[0].position, "RB");
  assert.equal(result.events[0].identity_status, "UNMATCHED");
  assert.equal(diagnostics.excluded_events, 0);
});

test("excludes events when all attached position evidence is irrelevant", () => {
  const input = datedFixture();
  input.events = [structuredClone(event)];
  input.events[0].observations[0].position = "LB";
  input.dated_associations[0].candidate.position = "LB";
  const diagnostics = {};
  assert.equal(buildStaging(input, {}, period, diagnostics).events.length, 0);
  assert.equal(diagnostics.excluded_by_position.LB, 1);
});

test("unassociated dated evidence cannot prevent exclusion", () => {
  const input = datedFixture();
  input.events = [structuredClone(event)];
  input.events[0].observations[0].position = "LB";
  input.dated_associations[0].association_status = "AMBIGUOUS";
  assert.equal(buildStaging(input, {}, period).events.length, 0);
});

test("dated evidence attaches without changing primary event", () => {
  const input = datedFixture();
  const original = structuredClone(input);
  const result = buildStaging(input, { a: player }, period);
  const { dated_evidence, ...primary } = result.events[0];
  assert.deepEqual(primary, build({ a: player }).events[0]);
  assert.deepEqual(dated_evidence.observations, [input.dated_associations[0].candidate]);
  assert.deepEqual(dated_evidence.latest_comparison, input.dated_comparisons[0]);
  assert.equal(dated_evidence.first_seen_at, "2026-12-03T02:00:00Z");
  assert.equal(dated_evidence.last_seen_at, "2026-12-03T02:05:00Z");
  assert.equal(dated_evidence.production_eligible, false);
  assert.equal(result.production_verified, 0);
  assert.deepEqual(input, original);
});

test("unassociated and ambiguous dated evidence excluded", () => {
  for (const status of ["UNASSOCIATED", "AMBIGUOUS"]) {
    const input = datedFixture();
    input.dated_associations[0].association_status = status;
    assert.equal(buildStaging(input, {}, period).events[0].dated_evidence, undefined);
  }
});

test("wrong reporting context and elevated verification excluded", () => {
  for (const changes of [{ week: 14 }, { season: 2025 }, { season_type: "POST" },
    { production_eligible: true }, { article_supported: true },
    { verification_status: "ARTICLE_SUPPORTED" }]) {
    const input = datedFixture();
    Object.assign(input.dated_associations[0].candidate, changes);
    assert.equal(buildStaging(input, {}, period).events[0].dated_evidence, undefined);
  }
});

test("dated association identity must match candidate and event", () => {
  for (const changes of [{ team: "ARI" }, { game_id: "2" },
    { practice_date: "2026-12-03" }, { player: "Example Player Jr." }]) {
    const input = datedFixture();
    Object.assign(input.dated_associations[0].candidate, changes);
    assert.equal(buildStaging(input, {}, period).events[0].dated_evidence, undefined);
  }
});

test("dated evidence name whitespace and case normalized", () => {
  const input = datedFixture();
  input.dated_associations[0].candidate.player = " EXAMPLE   PLAYER ";
  assert.equal(buildStaging(input, {}, period).events[0].dated_evidence.observations.length, 1);
});

test("duplicate event keys prevent dated evidence attachment", () => {
  const input = datedFixture();
  input.events.push(structuredClone(event));
  assert.ok(buildStaging(input, {}, period).events.every(e => !e.dated_evidence));
});

test("missing or ambiguous comparison is not fabricated", () => {
  const input = datedFixture();
  input.dated_comparisons.push(structuredClone(input.dated_comparisons[0]));
  assert.equal(buildStaging(input, {}, period).events[0].dated_evidence.latest_comparison, null);
  input.dated_comparisons = [];
  assert.equal(buildStaging(input, {}, period).events[0].dated_evidence.latest_comparison, null);
});


test("last-name associations require unique roster identity and consistent position", () => {
  const input = structuredClone(event);
  input.player = "Bam Knight";
  const roster = { a: { ...player, full_name: "Zonovan Knight" } };
  assert.equal(buildStaging({ events: [input] }, roster, period).events[0].sleeper_id, "a");
  roster.b = { ...player, full_name: "Other Knight" };
  assert.equal(buildStaging({ events: [input] }, roster, period).events[0].identity_status, "AMBIGUOUS");
  roster.b.full_name = "Bam Knight";
  assert.equal(buildStaging({ events: [input] }, roster, period).events[0].sleeper_id, "b");
  delete roster.b;
  input.observations.push({ ...input.observations[0], position: "WR" });
  assert.equal(buildStaging({ events: [input] }, roster, period).events[0].identity_status, "UNMATCHED");
});

test("diagnostics retain position counts and approximate associations", () => {
  const diagnostics = {};
  buildStaging({ events: [event] }, { "1": { ...player, full_name: "Other Player" } }, period, diagnostics);
  assert.equal(diagnostics.by_position.RB.MATCHED, 1);
  assert.equal(diagnostics.approximate_associations[0].method, "LAST_NAME");
});

test("PRACTICE-REPORTS.3 one site's HB and another's RB, or WR/CB and CB, are one player", () => {
  const withPositions = (...positions) => ({ events: [{ ...event, observations: positions.map(position => ({ ...event.observations[0], position })) }] });
  const two = { ...player, position: "DB", fantasy_positions: ["DB", "WR"] };
  for (const [evidence, roster] of [[withPositions("HB", "RB"), { 1: player }], [withPositions("HB"), { 1: player }], [withPositions("WR/CB", "CB"), { 1: two }]]) {
    const [result] = buildStaging(evidence, roster, period).events;
    assert.deepEqual([result.sleeper_id, result.identity_status], ["1", "MATCHED"]);
  }
  // Two players who both fit stay undecided.
  assert.equal(buildStaging(withPositions("WR/CB", "CB"), { 1: two, 2: { ...two, position: "WR" } }, period).events[0].identity_status, "AMBIGUOUS");
});
