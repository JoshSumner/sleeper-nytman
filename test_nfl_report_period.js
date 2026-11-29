
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  checkReportPeriod
} = require("./nfl_report_period.js");

const report = {
  season: 2026,
  week: 12,
  season_type: "regular"
};

test("matching reporting period is allowed", () => {
  const result = checkReportPeriod(report, {
    season: 2026,
    week: 12,
    season_type: "regular"
  });

  assert.equal(result.allowed, true);
  assert.equal(result.reason, "MATCH");
});

test("previous week is rejected", () => {
  const result = checkReportPeriod(report, {
    season: 2026,
    week: 13,
    season_type: "regular"
  });

  assert.equal(result.allowed, false);
  assert.equal(result.reason, "OUTDATED");
});

test("different season is rejected", () => {
  const result = checkReportPeriod(report, {
    season: 2027,
    week: 12,
    season_type: "regular"
  });

  assert.equal(result.allowed, false);
});

test("different season type is rejected", () => {
  const result = checkReportPeriod(report, {
    season: 2026,
    week: 12,
    season_type: "post"
  });

  assert.equal(result.allowed, false);
});

test("missing expected period is rejected", () => {
  const result = checkReportPeriod(report, null);

  assert.equal(result.allowed, false);
  assert.equal(result.reason, "UNVERIFIED_PERIOD");
});

test("missing report metadata is rejected", () => {
  const result = checkReportPeriod({
    season: 2026,
    week: null,
    season_type: "regular"
  }, report);

  assert.equal(result.allowed, false);
});

test("regular-season aliases are recognized", () => {
  const result = checkReportPeriod({
    season: 2026,
    week: 12,
    season_type: "REG"
  }, report);

  assert.equal(result.allowed, true);
});
