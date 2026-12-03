const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  integrateStaging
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
