"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildStagingPracticeCard } = require("./nfl_staging_practice_adapter.js");

const period = { season: 2026, week: 13, season_type: "REG" };
const player = { player_id: "123", name: "Example Player", team: "PHI" };
const now = "2026-12-03T22:00:00Z";

function event(injuries, date = "2026-12-02") {
  return {
    team: "PHI", game_id: "100", sleeper_id: "123",
    identity_status: "MATCHED", production_eligible: false,
    calendar_status: "EXPECTED_DATE", practice_date: date,
    preservation_status: "REFRESHED", status: "LP",
    observations: injuries.map(injury => ({
      ...period, team: "PHI", game_id: "100",
      practice_date: date, injury, estimated: false
    }))
  };
}

function build(events, selectedPeriod = period) {
  const snapshot = {
    ...period, staging_only: true, production_verified: 0,
    events, team_calendars: { PHI: {
      game_id: "100", calendar_status: "EXPECTED",
      reports: ["2026-12-02", "2026-12-03", "2026-12-04"].map(date => ({
        date, practice_report_expected: true,
        expected_by: date + "T21:00:00Z"
      }))
    } }
  };
  return buildStagingPracticeCard(player, snapshot, selectedPeriod, now);
}

test("single injury remains unverified", () => {
  const result = build([event(["Ankle"])]);
  assert.equal(result.injury, "Ankle");
  assert.equal(result.injury_status, "UNVERIFIED");
  assert.equal(result.injury_date, "2026-12-02");
});

test("multiple injuries in one description are preserved", () => {
  assert.equal(build([event(["Glute/Elbow"])]).injury, "Glute/Elbow");
});

test("case and whitespace differences do not create conflicts", () => {
  assert.equal(build([event([" ankle ", "Ankle"])]).injury, "Ankle");
});

test("conflicting descriptions are withheld", () => {
  const result = build([event(["Ankle", "Knee"])]);
  assert.equal(result.injury, null);
  assert.equal(result.injury_status, "CONFLICT");
});

test("missing and placeholder descriptions are unavailable", () => {
  const result = build([event([null, "", "unknown", "N/A"])]);
  assert.equal(result.injury, null);
  assert.equal(result.injury_status, "UNAVAILABLE");
});

test("previous reporting period is rejected", () => {
  assert.equal(build([event(["Ankle"])], { ...period, week: 14 }), null);
});

test("future practice date does not supply injury description", () => {
  const result = build([event(["Ankle"]), event(["Knee"], "2026-12-04")]);
  assert.equal(result.injury, "Ankle");
});

test("wrong player or team cannot supply injury description", () => {
  const result = build([
    { ...event(["Ankle"]), sleeper_id: "999" },
    { ...event(["Knee"]), team: "DAL" }
  ]);
  assert.equal(result.injury, null);
});

test("retained injury information remains unverified", () => {
  const result = build([{ ...event(["Ankle"]), preservation_status: "RETAINED" }]);
  assert.equal(result.injury, "Ankle");
  assert.equal(result.injury_status, "UNVERIFIED");
});

test("latest missing description does not fall back to older injury", () => {
  const result = build([event(["Ankle"]), event([null], "2026-12-03")]);
  assert.equal(result.injury, null);
  assert.equal(result.injury_status, "UNAVAILABLE");
});

test("wrong-period observations cannot supply injury description", () => {
  const record = event(["Ankle"]);
  record.observations[0].week = 12;
  assert.equal(build([record]).injury, null);
});

test("agreeing same-day names combine without a false conflict", () => {
  const result = build([{ ...event(["Foot"]), player: "Example Player Jr." },
    { ...event(["foot"]), player: "Example Player" }]);
  assert.equal(result.injury_status, "UNVERIFIED");
  assert.equal(result.days[0].candidate_status, "LP");
  assert.equal(result.reported_names.length, 2);
});

test("different same-day statuses remain conflicting", () => {
  const result = build([event(["Foot"]), { ...event(["Foot"]), status: "FP" }]);
  assert.equal(result.days[0].status, "CONFLICT");
});

test("different same-day injuries remain conflicting", () => {
  assert.equal(build([event(["Foot"]), event(["Knee"])]).injury_status, "CONFLICT");
});
test("preservation conflicts suppress injury descriptions", () => {
  const result = build([{ ...event(["Ankle"]), preservation_status: "CONFLICT" }]);
  assert.equal(result.injury, null);
  assert.equal(result.injury_status, "CONFLICT");
});
