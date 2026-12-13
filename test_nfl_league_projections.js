"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const scoring = require("./monday_night_scoring.js");
globalThis.MondayNightScoring = scoring;
const { scoreLeagueProjection } = require("./nfl_league_projections.js");

const fullPpr = {
  pass_yd: 0.04, pass_td: 4, pass_int: -2,
  rec: 1, rec_yd: 0.1, rec_td: 6,
  rush_yd: 0.1, rush_td: 6, fum_lost: -2,
  fgm_0_19: 3, fgm_20_29: 3, fgm_30_39: 3,
  fgm_40_49: 4, fgm_50p: 5, xpm: 1,
  sack: 1, int: 2, def_st_td: 6,
  idp_tkl: 1
};

function statLine(overrides = {}) {
  return {
    pass_yd: 0, pass_td: 0, pass_int: 0, pass_2pt: 0,
    rec: 0, rec_yd: 0, rec_td: 0, rec_fd: 0, rec_2pt: 0,
    rush_yd: 0, rush_td: 0, rush_fd: 0, rush_2pt: 0,
    fum_lost: 0,
    ...overrides
  };
}

test("scores a WR with full-PPR league settings and ignores unrelated K/DST/IDP rules", () => {
  const result = scoreLeagueProjection(
    statLine({ rec: 5, rec_yd: 80, rec_td: 1 }),
    fullPpr,
    "WR"
  );
  assert.equal(result.status, "complete");
  assert.equal(result.points, 19);
});

test("scores the same WR using half-PPR league settings", () => {
  const result = scoreLeagueProjection(
    statLine({ rec: 5, rec_yd: 80, rec_td: 1 }),
    { ...fullPpr, rec: 0.5 },
    "WR"
  );
  assert.equal(result.status, "complete");
  assert.equal(result.points, 16.5);
});

test("uses the league passing touchdown value for QB projections", () => {
  const result = scoreLeagueProjection(
    statLine({ pass_yd: 250, pass_td: 2, pass_int: 1 }),
    { ...fullPpr, pass_td: 6 },
    "QB"
  );
  assert.equal(result.status, "complete");
  assert.equal(result.points, 20);
});

test("does not use a partial estimate when a configured projection event is omitted", () => {
  const result = scoreLeagueProjection(
    statLine({ rec: 5, rec_yd: 80 }),
    { ...fullPpr, rec_td_40p: 3 },
    "WR"
  );
  assert.equal(result.status, "incomplete");
  assert.equal(result.points, null);
  assert.ok(result.excludedEvents.includes("rec_td_40p"));
});

test("reports unavailable league settings rather than scoring as zero", () => {
  const result = scoreLeagueProjection(statLine({ rec: 5 }), {}, "WR");
  assert.equal(result.status, "unavailable");
  assert.equal(result.points, null);
});

test("reports unavailable component projections rather than falling back to PPR headline", () => {
  const result = scoreLeagueProjection(null, fullPpr, "WR");
  assert.equal(result.status, "unavailable");
  assert.equal(result.points, null);
});

test("does not claim support for K or DEF league-scored projections yet", () => {
  for (const position of ["K", "DEF"]) {
    const result = scoreLeagueProjection(statLine(), fullPpr, position);
    assert.equal(result.status, "unsupported");
    assert.equal(result.points, null);
  }
});


test("scores configured passing first-down and completion rules from projected components", () => {
  const result = scoreLeagueProjection(
    statLine({ pass_yd: 250, pass_td: 2, pass_fd: 10, pass_cmp: 20, pass_inc: 5 }),
    { ...fullPpr, pass_fd: 0.5, pass_cmp: 0.2, pass_inc: -0.1 },
    "QB"
  );
  assert.equal(result.status, "complete");
  assert.equal(result.points, 26.5);
});

test("does not let irrelevant fumble-recovery scoring block an offensive projection", () => {
  const result = scoreLeagueProjection(
    statLine({ rec: 4, rec_yd: 60, pass_yd: 250, pass_td: 2, fum_rec: 1, fum_rec_td: 1 }),
    { ...fullPpr, fum_rec: 1, fum_rec_td: 6 },
    "WR"
  );
  assert.equal(result.status, "complete");
  assert.equal(result.points, 10);
});
