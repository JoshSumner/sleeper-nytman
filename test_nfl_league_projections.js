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

test("scores a labeled baseline estimate when only an unprojected rare event is configured", () => {
  const result = scoreLeagueProjection(
    statLine({ rec: 5, rec_yd: 80 }),
    { ...fullPpr, rec_td_40p: 3 },
    "WR"
  );
  assert.equal(result.status, "baseline");
  assert.equal(result.estimated, true);
  assert.equal(result.points, 13);
  assert.ok(result.excludedEvents.includes("rec_td_40p"));
});

test("a complete score is not labeled as an estimate", () => {
  const result = scoreLeagueProjection(statLine({ rec: 5, rec_yd: 80, rec_td: 1 }), fullPpr, "WR");
  assert.equal(result.status, "complete");
  assert.equal(result.estimated, false);
  assert.deepEqual(result.adjustments, []);
});

test("scores a tight end with no projected rushing as a baseline estimate", () => {
  const te = { rec: 4, rec_yd: 45, rec_td: 0.5, fum_lost: 0 };
  const result = scoreLeagueProjection(te, fullPpr, "TE");
  assert.equal(result.status, "baseline");
  assert.equal(result.estimated, true);
  assert.equal(result.points, 11.5);
});

test("scores a wide receiver with no projected rushing as a baseline estimate", () => {
  const wr = { rec: 5, rec_yd: 80, rec_td: 1, fum_lost: 0 };
  const result = scoreLeagueProjection(wr, fullPpr, "WR");
  assert.equal(result.status, "baseline");
  assert.equal(result.points, 19);
  assert.ok(result.excludedEvents.includes("rush_yd: unprojected"));
});

test("includes a wide receiver's projected rushing when Sleeper supplies it", () => {
  const result = scoreLeagueProjection(
    statLine({ rec: 5, rec_yd: 80, rec_td: 1, rush_yd: 10 }),
    fullPpr,
    "WR"
  );
  assert.equal(result.status, "complete");
  assert.equal(result.points, 20);
});

test("first-down leagues ignore first downs and score one point per reception", () => {
  const settings = { ...fullPpr, rec: 0.5, rec_fd: 0.5, rush_fd: 0.5, pass_fd: 0.5 };
  const before = JSON.stringify(settings);
  const result = scoreLeagueProjection(
    statLine({ rec: 5, rec_yd: 80, rec_td: 1, rec_fd: 4 }),
    settings,
    "WR"
  );
  assert.equal(result.status, "baseline");
  assert.equal(result.estimated, true);
  assert.equal(result.points, 19);
  assert.equal(result.adjustments.length, 1);
  assert.equal(JSON.stringify(settings), before, "league settings are not mutated");
});

test("first-down leagues keep other league rules, such as six-point passing touchdowns", () => {
  const result = scoreLeagueProjection(
    statLine({ pass_yd: 250, pass_td: 2, pass_int: 1, pass_fd: 12 }),
    { ...fullPpr, pass_td: 6, pass_fd: 0.5 },
    "QB"
  );
  assert.equal(result.status, "baseline");
  assert.equal(result.points, 20);
});

test("first-down leagues score an inconsistent first-down projection without error", () => {
  const result = scoreLeagueProjection(
    statLine({ rec: 3, rec_yd: 30, rec_fd: 9 }),
    { ...fullPpr, rec_fd: 1 },
    "WR"
  );
  assert.equal(result.status, "baseline");
  assert.equal(result.points, 6);
});

test("derives pass incompletions from projected attempts and completions", () => {
  const result = scoreLeagueProjection(
    statLine({ pass_yd: 250, pass_td: 2, pass_att: 30, pass_cmp: 20 }),
    { ...fullPpr, pass_cmp: 0.25, pass_inc: -0.25 },
    "QB"
  );
  assert.equal(result.status, "complete");
  assert.equal(result.estimated, false);
  assert.equal(result.points, 20.5);
});

test("uses a projected pass incompletion stat instead of deriving one", () => {
  const result = scoreLeagueProjection(
    statLine({ pass_yd: 250, pass_td: 2, pass_att: 30, pass_cmp: 20, pass_inc: 4 }),
    { ...fullPpr, pass_cmp: 0.25, pass_inc: -0.25 },
    "QB"
  );
  assert.equal(result.points, 22);
});

test("withholds the score when pass incompletions cannot be derived", () => {
  for (const stats of [
    statLine({ pass_yd: 250, pass_td: 2 }),
    statLine({ pass_yd: 250, pass_td: 2, pass_att: 10, pass_cmp: 20 })
  ]) {
    const result = scoreLeagueProjection(stats, { ...fullPpr, pass_inc: -0.25 }, "QB");
    assert.equal(result.status, "incomplete");
    assert.equal(result.points, null);
  }
});

test("still withholds the score when a core projected stat is missing", () => {
  const result = scoreLeagueProjection({ rec: 5, rec_td: 1, fum_lost: 0 }, fullPpr, "WR");
  assert.equal(result.status, "incomplete");
  assert.equal(result.points, null);
  assert.ok(result.missing.includes("rec_yd"));
});

test("still withholds the score for an unrecognized scoring rule", () => {
  const result = scoreLeagueProjection(
    statLine({ rec: 5, rec_yd: 80 }),
    { ...fullPpr, rec_40p: 2 },
    "WR"
  );
  assert.equal(result.status, "incomplete");
  assert.equal(result.points, null);
});

test("never substitutes the generic PPR headline when league scoring is incomplete", () => {
  const result = scoreLeagueProjection(
    { rec: 5, rec_td: 1, fum_lost: 0, pts_ppr: 99 },
    fullPpr,
    "WR"
  );
  assert.equal(result.points, null);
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


test("ignores configured passing first downs while scoring completion and incompletion rules", () => {
  const result = scoreLeagueProjection(
    statLine({ pass_yd: 250, pass_td: 2, pass_fd: 10, pass_cmp: 20, pass_inc: 5 }),
    { ...fullPpr, pass_fd: 0.5, pass_cmp: 0.2, pass_inc: -0.1 },
    "QB"
  );
  assert.equal(result.status, "baseline");
  assert.equal(result.points, 21.5);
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
