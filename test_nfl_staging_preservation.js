const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  mergeStagingSnapshots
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
