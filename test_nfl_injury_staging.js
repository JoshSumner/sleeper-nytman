const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildStaging } = require("./build_nfl_injury_staging.js");
const period = { season: 2026, week: 13, season_type: "REG" };
const event = { player: "Example Player", team: "PHI", game_id: "1",
  practice_date: "2026-12-02", observations: [{ ...period, team: "PHI",
  game_id: "1", practice_date: "2026-12-02", position: "RB" }] };
const player = { full_name: "Example Player", team: "PHI", position: "RB" };
const build = roster => buildStaging({ events: [event] }, roster, period);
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
