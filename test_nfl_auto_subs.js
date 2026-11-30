
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  getAutoSubSettings,
  detectAutoSubLeagues
} = require("./nfl_auto_subs.js");

const fixtures = [
  {
    name: "ROCK EM SOCK EM FFL",
    league_id: "1314638497486770176",
    settings: {
      max_subs: 2,
      sub_start_time_eligibility: 0,
      sub_lock_if_starter_active: 0
    }
  },
  {
    name: "Bucky Brawl",
    league_id: "1314437969397956608",
    settings: {
      max_subs: 1,
      sub_start_time_eligibility: 1,
      sub_lock_if_starter_active: 1
    }
  },
  {
    name: "Fight Milk Trade Addicts",
    league_id: "1320260560108924928",
    settings: {
      max_subs: 1,
      sub_start_time_eligibility: 0,
      sub_lock_if_starter_active: 0
    }
  },
  {
    name: "The Fellowship",
    league_id: "1317207565028818944",
    settings: {
      max_subs: 3,
      sub_start_time_eligibility: 0,
      sub_lock_if_starter_active: 0
    }
  }
];

test("detects enabled Auto-Sub leagues", () => {
  const result = detectAutoSubLeagues(fixtures);

  assert.equal(result.enabledLeagues, 4);
  assert.equal(result.totalAllowedPairs, 7);
});

test("preserves different league limits", () => {
  const limits = fixtures.map(
    league => getAutoSubSettings(league).maxSubs
  );

  assert.deepEqual(limits, [2, 1, 1, 3]);
});

test("preserves raw kickoff rules", () => {
  const result = getAutoSubSettings(fixtures[1]);

  assert.equal(result.startTimeRule, 1);
  assert.equal(result.starterActiveRule, 1);
});

test("disabled leagues are excluded", () => {
  const disabled = {
    name: "No Auto-Subs",
    league_id: "disabled",
    settings: { max_subs: 0 }
  };

  const result = detectAutoSubLeagues([
    ...fixtures,
    disabled
  ]);

  assert.equal(result.totalLeagues, 5);
  assert.equal(result.enabledLeagues, 4);
  assert.equal(result.totalAllowedPairs, 7);
});

test("missing settings are not assumed disabled", () => {
  const result = getAutoSubSettings({
    name: "Unknown",
    league_id: "unknown",
    settings: {}
  });

  assert.equal(result.verified, false);
});

test("invalid limits are rejected", () => {
  const result = getAutoSubSettings({
    name: "Invalid",
    settings: { max_subs: -1 }
  });

  assert.equal(result.verified, false);
});

test("supports Command Center league wrappers", () => {
  const wrapped = fixtures.map(league => ({
    league
  }));

  const result = detectAutoSubLeagues(wrapped);

  assert.equal(result.enabledLeagues, 4);
  assert.equal(result.totalAllowedPairs, 7);
});
