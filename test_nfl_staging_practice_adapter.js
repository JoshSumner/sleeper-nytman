const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  buildStagingPracticeCard
} = require("./nfl_staging_practice_adapter.js");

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

test("Unverified data does not generate a trend", () => {
  assert.equal(
    build().trend,
    "Insufficient verified data"
  );
});
