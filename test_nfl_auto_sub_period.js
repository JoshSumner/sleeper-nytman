
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  validatePeriod
} = require("./nfl_auto_sub_period.js");

const schedule = new Map(
  Array.from({ length: 32 }, (_, i) => [
    `TEAM${i}`, { state: "Scheduled" }
  ])
);

const nflState = {
  season: "2026",
  week: 12,
  season_type: "regular"
};

function check(overrides = {}) {
  return validatePeriod({
    nflState,
    dashboardWeek: 12,
    dataReady: true,
    schedule,
    ...overrides
  });
}

test("matching period is valid", () => {
  assert.equal(check().valid, true);
});

test("wrong dashboard week is rejected", () => {
  assert.equal(
    check({ dashboardWeek: 13 }).valid,
    false
  );
});

test("unready data is rejected", () => {
  assert.equal(
    check({ dataReady: false }).valid,
    false
  );
});

test("missing NFL state is rejected", () => {
  assert.equal(
    check({ nflState: null }).valid,
    false
  );
});

test("invalid season type is rejected", () => {
  assert.equal(
    check({
      nflState: {
        ...nflState,
        season_type: "unknown"
      }
    }).valid,
    false
  );
});

test("incomplete schedule is rejected", () => {
  assert.equal(
    check({ schedule: new Map() }).valid,
    false
  );
});

test("missing schedule is rejected", () => {
  assert.equal(
    check({ schedule: null }).valid,
    false
  );
});
