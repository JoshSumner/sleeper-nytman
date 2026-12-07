const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  integrateStaging,
  summarizeStaging
} = require("./persist_nfl_injury_staging.js");

const period = {
  season: 2026,
  week: 13,
  season_type: "REG"
};

function makeEvent(
  date = "2026-12-02",
  gameId = "100"
) {
  return {
    player: "Example Player",
    team: "PHI",
    game_id: gameId,
    practice_date: date,
    status: "LP",
    sleeper_id: "123",
    identity_status: "MATCHED",
    production_eligible: false,
    observations: [{
      ...period,
      team: "PHI",
      game_id: gameId,
      practice_date: date,
      status: "LP",
      estimated: false
    }]
  };
}

function snapshot(events) {
  return {
    ...period,
    generated_at: "2026-12-03T01:00:00Z",
    staging_only: true,
    production_verified: 0,
    events
  };
}

function schedule() {
  return {
    ...period,
    generated_at: "2026-12-03T00:55:00Z",
    schedule_source: "test-fixture",
    teams_without_games: ["BAL"],
    games: [{
      game_id: "100",
      home_team: "ARI",
      away_team: "PHI"
    }],
    teams: {
      PHI: {
        team: "PHI",
        opponent: "ARI",
        game_id: "100",
        calendar_status: "EXPECTED",
        reports: [{
          date: "2026-12-02",
          day: "wednesday",
          label: "Wed",
          expected_by:
            "2026-12-02T16:00:00-05:00",
          practice_report_expected: true,
          game_status_expected: false
        }]
      }
    }
  };
}

test("retained unmatched spelling identity is reconciled without changing evidence", () => {
  const event = makeEvent();
  event.player = "Keaton Mitchel";
  event.sleeper_id = null;
  event.identity_status = "UNMATCHED";
  event.candidate_ids = [];
  event.observations[0].position = "RB";
  const roster = { "123": { full_name: "Keaton Mitchell", team: "PHI", position: "RB" } };
  const result = integrateStaging(snapshot([event]), snapshot([]), schedule(), roster);
  const retained = result.events[0];
  assert.equal(retained.sleeper_id, "123");
  assert.equal(retained.identity_association.method, "SPELLING");
  assert.equal(retained.preservation_status, "RETAINED");
  assert.equal(retained.status, event.status);
  assert.deepEqual(retained.observations, event.observations);
  assert.equal(result.identity_counts.MATCHED, 1);
  assert.equal(retained.production_eligible, false);
  const ambiguous = integrateStaging(snapshot([event]), snapshot([]), schedule(),
    { ...roster, "456": roster["123"] });
  assert.equal(ambiguous.events[0].identity_status, "AMBIGUOUS");
  assert.equal(ambiguous.events[0].sleeper_id, null);
  event.sleeper_id = "999";
  event.identity_status = "MATCHED";
  event.candidate_ids = ["999"];
  const existing = integrateStaging(snapshot([event]), snapshot([]), schedule(), roster);
  assert.equal(existing.events[0].sleeper_id, "999");
});

test("writes collection and preservation summaries without live data", () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const { execFileSync } = require("node:child_process");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nfl-summary-"));
  try {
    const file = name => path.join(dir, name);
    const write = (name, value) => fs.writeFileSync(file(name), JSON.stringify(value));
    const relevant = makeEvent();
    relevant.observations[0].position = "RB";
    const excluded = makeEvent("2026-12-01");
    excluded.observations[0].position = "LB";
    write("evidence.json", { events: [relevant, excluded] });
    write("previous.json", snapshot([relevant, excluded]));
    write("manifest.json", { schedule: schedule() });
    fs.writeFileSync(file("mock-fetch.cjs"), `global.fetch = async () => ({
      ok: true, json: async () => ({ "123": {
        full_name: "Example Player", team: "PHI", position: "RB"
      } })
    });`);
    const env = { ...process.env, GITHUB_STEP_SUMMARY: file("summary.md") };
    delete env.NFL_DRY_RUN_ROSTER_PATH;
    const run = (script, args, extra = []) => execFileSync(process.execPath,
      [...extra, path.join(__dirname, script), ...args], { env });
    const output = file("nfl_injuries_staging.json");
    run("build_nfl_injury_staging.js", [file("evidence.json"), output,
      "2026", "13", "REG"], ["--require", file("mock-fetch.cjs")]);
    fs.renameSync(output, file("current.json"));
    run("persist_nfl_injury_staging.js", [file("current.json"),
      file("manifest.json"), file("previous.json"), output]);
    const summary = fs.readFileSync(file("summary.md"), "utf8");
    assert.ok(summary.includes("## NFL Practice Report — Collection Diagnostics"));
    assert.ok(summary.includes("| Excluded events | 1 |"));
    assert.ok(summary.includes("| Matching rate | 100.00% |"));
    assert.ok(summary.includes("## NFL Practice Report — Historical Preservation and Storage"));
    assert.ok(summary.includes("| Historical excluded events removed | 1 |"));
    assert.ok(summary.includes("| Final matching rate | 100.00% |"));
    assert.equal(JSON.parse(fs.readFileSync(output, "utf8")).events.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("reports historical exclusions and actual size changes separately", () => {
  const excluded = makeEvent();
  excluded.observations[0].position = "LB";

  const relevant = makeEvent("2026-12-01");
  relevant.observations[0].position = "RB";

  const previous = snapshot([excluded, relevant]);

  const result = integrateStaging(
    previous, snapshot([]), schedule()
  );

  const summary = summarizeStaging(
    previous, result, 1000, 400
  );

  assert.equal(summary.historical_excluded_events_removed, 1);
  assert.equal(summary.historical_removed_by_position.LB, 1);
  assert.equal(summary.same_period_size_reduction_percent, 60);
  assert.equal(summary.removed_event_payload_bytes,
    Buffer.byteLength(JSON.stringify(excluded, null, 2)));
  assert.equal(summary.final_matching_rate, 100);
  assert.equal(result.diagnostics, undefined);
});

test("does not attribute reporting period rollover to filtering", () => {
  const previous = {
    ...snapshot([makeEvent()]),
    week: 12
  };

  const result = integrateStaging(
    null, snapshot([]), schedule()
  );

  const summary = summarizeStaging(
    previous, result, 1000, 400
  );

  assert.equal(summary.same_reporting_period, false);
  assert.equal(summary.historical_excluded_events_removed, null);
  assert.equal(summary.same_period_size_reduction_bytes, null);
  assert.equal(summary.final_matching_rate, null);
});

test("reports final position rates and unresolved identities", () => {
  const matched = makeEvent();
  matched.observations[0].position = "WR";

  const unresolved = makeEvent("2026-12-01");
  unresolved.observations[0].position = "WR";
  unresolved.identity_status = "UNMATCHED";
  unresolved.sleeper_id = null;

  const result = integrateStaging(
    null, snapshot([matched, unresolved]), schedule()
  );

  const summary = summarizeStaging(null, result);

  assert.equal(summary.final_matching_rate, 50);
  assert.deepEqual(summary.matching_by_position.WR, {
    total: 2,
    matched: 1,
    matching_rate: 50
  });
  assert.equal(summary.unresolved_events.length, 1);
  assert.equal(summary.unresolved_events[0].identity_status, "UNMATCHED");
  assert.equal(summary.previous_bytes, null);
  assert.equal(summary.historical_excluded_events_removed, null);
});

test("team reporting calendars are included", () => {
  const result = integrateStaging(
    null,
    snapshot([makeEvent()]),
    schedule()
  );

  assert.deepEqual(
    result.team_calendars,
    schedule().teams
  );

  assert.deepEqual(
    result.teams_without_games,
    ["BAL"]
  );
});

test("expected practice dates are recognized", () => {
  const result = integrateStaging(
    null,
    snapshot([makeEvent()]),
    schedule()
  );

  assert.equal(
    result.events[0].calendar_status,
    "EXPECTED_DATE"
  );
});

test("additional dates remain unverified", () => {
  const result = integrateStaging(
    null,
    snapshot([
      makeEvent("2026-12-01")
    ]),
    schedule()
  );

  assert.equal(
    result.events[0].calendar_status,
    "ADDITIONAL_DATE_UNVERIFIED"
  );
});

test("incorrect game identity remains unverified", () => {
  const result = integrateStaging(
    null,
    snapshot([
      makeEvent("2026-12-02", "999")
    ]),
    schedule()
  );

  assert.equal(
    result.events[0].calendar_status,
    "UNVERIFIED_GAME"
  );
});

test("schedule reporting mismatch is rejected", () => {
  assert.throws(() =>
    integrateStaging(
      null,
      snapshot([makeEvent()]),
      {
        ...schedule(),
        week: 14
      }
    )
  );
});

test("missing current report preserves prior event", () => {
  const result = integrateStaging(
    snapshot([makeEvent()]),
    snapshot([]),
    schedule()
  );

  assert.equal(
    result.events.length,
    1
  );

  assert.equal(
    result.preservation.retained,
    1
  );

  assert.equal(
    result.events[0].calendar_status,
    "EXPECTED_DATE"
  );
});

test("production safeguards remain enforced", () => {
  const result = integrateStaging(
    null,
    snapshot([makeEvent()]),
    schedule()
  );

  assert.equal(result.staging_only, true);
  assert.equal(result.production_verified, 0);

  assert.equal(
    result.events[0].production_eligible,
    false
  );
});

test("integration does not mutate input data", () => {
  const current = snapshot([makeEvent()]);
  const original = structuredClone(current);

  integrateStaging(
    null,
    current,
    schedule()
  );

  assert.deepEqual(
    current,
    original
  );
});


const { buildStaging } = require("./build_nfl_injury_staging.js");
const { buildStagingPracticeCard } = require("./nfl_staging_practice_adapter.js");

function collectDated(previous = null, options = {}) {
  const context = { ...period, week: options.week ?? 13 };
  const base = makeEvent(options.week === 14 ? "2026-12-09" : "2026-12-02");
  Object.assign(base.observations[0], context, { position: "RB" });
  base.verification_status = "UNVERIFIED_PERIOD";
  base.participation_agrees = true;
  const key = { team: base.team, player: base.player, game_id: base.game_id,
    practice_date: base.practice_date };
  const candidate = { ...base.observations[0], ...key, injury: "Ankle",
    estimated: null, source_url: "https://www.philadelphiaeagles.com/news/test",
    source_metadata: { html_sha256: options.digest ?? "a".repeat(64) },
    captured_at: options.capture ?? "2026-12-03T00:00:00Z",
    verification_status: "UNVERIFIED_PERIOD", article_supported: false,
    production_eligible: false, ...options.candidate };
  const assessment = { production_eligible: false, article_supported: false };
  const evidence = { events: options.missingEvent ? [] : [base],
    dated_associations: options.missingArticle ? [] : [{ ...key, candidate,
      association_status: options.association ?? "MATCHED", matching_event_count: 1 }],
    dated_comparisons: [{ ...key, dated_candidate_count: 1,
      comparison_status: options.conflict ? "CONFLICT" : "AGREEMENT_WITH_UNCERTAINTY",
      baseline_assessment: { ...assessment }, combined_assessment: { ...assessment },
      new_conflict_reasons: options.conflict ? ["PARTICIPATION_CONFLICT"] : [],
      production_eligible: false }] };
  const current = buildStaging(evidence, { "123": { full_name: base.player,
    team: base.team, position: "RB" } }, context);
  current.generated_at = options.generated ?? "2026-12-03T05:00:00Z";
  const calendar = { ...schedule(), ...context };
  calendar.teams.PHI.reports[0].date = base.practice_date;
  return integrateStaging(previous, current, calendar);
}

test("pipeline attaches dated evidence on initial collection", () => {
  const result = collectDated();
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].sleeper_id, "123");
  assert.equal(result.events[0].calendar_status, "EXPECTED_DATE");
  assert.equal(result.events[0].dated_evidence.preservation_status, "NEW");
  assert.equal(result.events[0].dated_evidence.observations.length, 1);
});

test("pipeline deduplicates repeated collection", () => {
  const result = collectDated(collectDated());
  assert.equal(result.events[0].dated_evidence.observations.length, 1);
});

test("pipeline accumulates capture history", () => {
  const d = collectDated(collectDated(), { capture: "2026-12-03T04:00:00Z" }).events[0].dated_evidence;
  assert.deepEqual(d.observations[0].capture_timestamps, ["2026-12-03T00:00:00Z", "2026-12-03T04:00:00Z"]);
});

test("pipeline retains article revisions", () => {
  const d = collectDated(collectDated(), { digest: "b".repeat(64) }).events[0].dated_evidence;
  assert.equal(d.observations.length, 2);
  assert.equal(d.comparison_scope, "CURRENT_COLLECTION_ONLY");
});

test("pipeline retains unavailable article", () => {
  const d = collectDated(collectDated(), { missingArticle: true }).events[0].dated_evidence;
  assert.equal(d.preservation_status, "RETAINED");
  assert.equal(d.latest_comparison, null);
});

test("pipeline retains missing event and evidence", () => {
  const e = collectDated(collectDated(), { missingEvent: true }).events[0];
  assert.equal(e.preservation_status, "RETAINED");
  assert.equal(e.dated_evidence.observations.length, 1);
});

test("pipeline refreshes recovered article", () => {
  const retained = collectDated(collectDated(), { missingArticle: true });
  const d = collectDated(retained).events[0].dated_evidence;
  assert.equal(d.preservation_status, "REFRESHED");
  assert.equal(d.observations.length, 1);
  assert.ok(d.latest_comparison);
});

test("pipeline preserves diagnostic conflict without changing primary status", () => {
  const e = collectDated(null, { conflict: true, candidate: { status: "FP" } }).events[0];
  assert.equal(e.status, "LP");
  assert.equal(e.dated_evidence.latest_comparison.comparison_status, "CONFLICT");
});

test("pipeline excludes unassociated and ambiguous evidence", () => {
  for (const association of ["UNASSOCIATED", "AMBIGUOUS"]) {
    assert.equal(collectDated(null, { association }).events[0].dated_evidence, undefined);
  }
});

test("pipeline resets historical evidence at weekly rollover", () => {
  const result = collectDated(collectDated(), { week: 14, missingArticle: true,
    generated: "2026-12-10T05:00:00Z" });
  assert.equal(result.preservation.period_reset, true);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].dated_evidence, undefined);
});

test("pipeline leaves practice adapter output unchanged", () => {
  const player = { player_id: "123", name: "Example Player", team: "PHI" };
  const now = new Date("2026-12-03T05:00:00Z");
  const enriched = buildStagingPracticeCard(player, collectDated(), period, now);
  const plain = buildStagingPracticeCard(player, collectDated(null, { missingArticle: true }), period, now);
  assert.ok(enriched);
  assert.deepEqual(enriched, plain);
});

test("pipeline never grants production eligibility", () => {
  const result = collectDated(collectDated());
  assert.equal(result.staging_only, true);
  assert.equal(result.production_verified, 0);
  const e = result.events[0];
  assert.equal(e.production_eligible, false);
  assert.equal(e.dated_evidence.production_eligible, false);
  assert.ok(e.dated_evidence.observations.every(r => r.production_eligible === false));
  assert.equal(collectDated(null, { candidate: { production_eligible: true } }).events[0].dated_evidence, undefined);
});
