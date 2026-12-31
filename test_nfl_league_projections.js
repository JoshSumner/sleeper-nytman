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

test("scores a tight end with no projected rushing as complete and notes the ignored rule", () => {
  const te = { rec: 4, rec_yd: 45, rec_td: 0.5, fum_lost: 0 };
  const result = scoreLeagueProjection(te, fullPpr, "TE");
  assert.equal(result.status, "complete");
  assert.equal(result.estimated, false);
  assert.equal(result.points, 11.5);
  assert.ok(result.ignoredEvents.includes("rush_yd: unprojected"));
});

test("scores a wide receiver with no projected rushing as complete and notes the ignored rule", () => {
  const wr = { rec: 5, rec_yd: 80, rec_td: 1, fum_lost: 0 };
  const result = scoreLeagueProjection(wr, fullPpr, "WR");
  assert.equal(result.status, "complete");
  assert.equal(result.estimated, false);
  assert.equal(result.points, 19);
  assert.ok(result.ignoredEvents.includes("rush_yd: unprojected"));
});

test("a running back or quarterback with no projected rushing is still withheld", () => {
  for (const [position, stats] of [
    ["RB", { rec: 3, rec_yd: 20, rec_td: 0.1, fum_lost: 0 }],
    ["QB", { pass_yd: 250, pass_td: 2, pass_int: 1, fum_lost: 0 }]
  ]) {
    const result = scoreLeagueProjection(stats, fullPpr, position);
    assert.equal(result.status, "incomplete", position);
    assert.equal(result.points, null, position);
    assert.ok(result.missing.some(name => name.startsWith("rush_")), position);
  }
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

// HOTFIX.3 (owner decision 2026-12-18): an uncommon rule that Sleeper does not
// project for the player is left out, as Sleeper's own projection does,
// instead of withholding every projection in the league.
test("an unprojected uncommon scoring rule is left out rather than withholding the score", () => {
  const result = scoreLeagueProjection(
    statLine({ rec: 5, rec_yd: 80 }),
    { ...fullPpr, rec_40p: 2 },
    "WR"
  );
  assert.equal(result.status, "complete");
  assert.equal(result.points, 13);
  assert.ok(result.ignoredEvents.includes("rec_40p: unprojected"));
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


// ---------------------------------------------------------------------------
// Real-data regression: "Fantasy addicts" league, Week 14.
// Scoring settings and projected stat lines are copied from the owner's
// diagnostic output; `sleeper` is the projection Sleeper itself displayed for
// that player. The league scores kicker, defense, special-teams, total-fumble
// and TE-premium rules. Before this fix every player was withheld because
// Sleeper's `fum` rule and the kicker/special-teams rules were unrecognized.
// ---------------------------------------------------------------------------
const fantasyAddictsScoring = {
  sack:1, fgm_40_49:4, bonus_rec_te:0.5, pass_int:-1, pts_allow_0:10, pass_2pt:2, st_td:6,
  rec_td:6, fgm_30_39:3, xpmiss:-1, rush_td:6, rec_2pt:2, st_fum_rec:1, fgmiss:-1, ff:1,
  rec:1, pts_allow_14_20:1, fgm_0_19:3, int:2, def_st_fum_rec:1, fum_lost:-2, pts_allow_1_6:7,
  fgm_20_29:3, xpm:1, rush_2pt:2, fum_rec:2, def_st_td:6, fgm_50p:5, def_td:6, safe:2,
  pass_yd:0.04, blk_kick:2, pass_td:6, rush_yd:0.1, fum:-1, pts_allow_28_34:-1, pts_allow_35p:-4,
  fum_rec_td:6, rec_yd:0.1, def_st_ff:1, pts_allow_7_13:4, st_ff:1
};

const fantasyAddictsPlayers = [
  { name:"Chig Okonkwo", pos:"TE", sleeper:11.03, stats:{ rec:3.76, rec_2pt:0.02, rec_td:0.23, rec_yd:40.21, fum:0.03, fum_lost:0.01, rec_fd:4.02, bonus_rec_te:3.76, pts_ppr:9.18 } },
  { name:"Mike Gesicki", pos:"TE", sleeper:9.11, stats:{ rec:2.61, rec_2pt:0.03, rec_td:0.35, rec_yd:30.72, fum:0.02, fum_lost:0.01 } },
  { name:"Tyler Higbee", pos:"TE", sleeper:9.51, stats:{ rec:3.47, rec_2pt:0.01, rec_td:0.19, rec_yd:31.96, fum:0.03, fum_lost:0.01 } },
  { name:"Justin Joly", pos:"TE", sleeper:0.5, stats:{ rec:0.19, rec_2pt:0, rec_td:0.01, rec_yd:1.59, fum:0, fum_lost:0 } },
  { name:"Brian Thomas Jr.", pos:"WR", sleeper:3.72, stats:{ rec:1.2, rec_2pt:0.01, rec_td:0.13, rec_yd:17.31, fum:0.01, fum_lost:0.01, rush_2pt:0, rush_td:0, rush_yd:0.15 } },
  { name:"Treylon Burks", pos:"WR", sleeper:8.08, stats:{ rec:2.32, rec_2pt:0.01, rec_td:0.21, rec_yd:43.82, fum:0.03, fum_lost:0.01, rush_2pt:0, rush_td:0.01, rush_yd:0.92 } },
  { name:"Marvin Harrison Jr.", pos:"WR", sleeper:7.61, stats:{ rec:2.26, rec_2pt:0.02, rec_td:0.34, rec_yd:33.14, fum:0.02, fum_lost:0.01 } },
  { name:"Tetairoa McMillan", pos:"WR", sleeper:14.98, stats:{ rec:5.12, rec_2pt:0.02, rec_td:0.34, rec_yd:78.37, fum:0.05, fum_lost:0.02, rush_2pt:0, rush_td:0, rush_yd:0.37 } },
  { name:"Rashee Rice", pos:"WR", sleeper:13.14, stats:{ rec:4.65, rec_2pt:0.02, rec_td:0.31, rec_yd:64.64, fum:0.05, fum_lost:0.02, rush_2pt:0, rush_td:0.01, rush_yd:1.55 } },
  { name:"Braelon Allen", pos:"RB", sleeper:8.39, stats:{ rec:1.72, rec_2pt:0, rec_td:0.07, rec_yd:10.75, fum:0.1, fum_lost:0.04, rush_2pt:0.01, rush_td:0.18, rush_yd:42.59 } },
  { name:"RJ Harvey", pos:"RB", sleeper:8.63, stats:{ rec:2.19, rec_2pt:0.01, rec_td:0.12, rec_yd:16.38, fum:0.08, fum_lost:0.04, rush_2pt:0.02, rush_td:0.2, rush_yd:29.82 } },
  { name:"Nicholas Singleton", pos:"RB", sleeper:0.97, stats:{ rec:0.08, rec_2pt:0, rec_td:0.01, rec_yd:0.54, fum:0.01, fum_lost:0.01, rush_2pt:0, rush_td:0.05, rush_yd:5.03 } },
  { name:"Fernando Mendoza", pos:"QB", sleeper:20.81, stats:{ fum:0.43, fum_lost:0.19, pass_2pt:0.07, pass_att:32.37, pass_cmp:20.87, pass_int:0.64, pass_td:1.58, pass_yd:248.29, rush_2pt:0.01, rush_td:0.21, rush_yd:14.29 } },
  { name:"Joe Milton", pos:"QB", sleeper:17.83, stats:{ fum:0.41, fum_lost:0.18, pass_2pt:0.06, pass_att:27.76, pass_cmp:16.34, pass_int:0.68, pass_td:1.15, pass_yd:211.06, rush_2pt:0.01, rush_td:0.21, rush_yd:25.34 } },
  { name:"Brock Purdy", pos:"QB", sleeper:22.54, stats:{ fum:0.44, fum_lost:0.19, pass_2pt:0.14, pass_att:31.65, pass_cmp:21.25, pass_int:0.69, pass_td:1.73, pass_yd:264.07, rush_2pt:0.01, rush_td:0.14, rush_yd:19.66 } },
  { name:"Baker Mayfield", pos:"QB", sleeper:16.98, stats:{ fum:0.38, fum_lost:0.17, pass_2pt:0.06, pass_att:29.75, pass_cmp:19.02, pass_int:0.72, pass_td:1.22, pass_yd:213.78, rush_2pt:0.01, rush_td:0.14, rush_yd:15.7 } },
  { name:"J.J. McCarthy", pos:"QB", sleeper:12.78, stats:{ fum:0.35, fum_lost:0.15, pass_2pt:0.05, pass_att:30.92, pass_cmp:17.78, pass_int:0.94, pass_td:0.66, pass_yd:202.53, rush_2pt:0.01, rush_td:0.11, rush_yd:15.28 } },
  { name:"Anthony Richardson Sr.", pos:"QB", sleeper:16.03, stats:{ fum:0.32, fum_lost:0.14, pass_2pt:0.05, pass_att:28.43, pass_cmp:15.45, pass_int:0.88, pass_td:0.86, pass_yd:198.67, rush_2pt:0.01, rush_td:0.24, rush_yd:28.4 } }
];

test("Fantasy addicts: every projection matches the score Sleeper displays", () => {
  for (const player of fantasyAddictsPlayers) {
    const result = scoreLeagueProjection(player.stats, fantasyAddictsScoring, player.pos);
    assert.equal(result.status, "complete", `${player.name}: ${result.reason}`);
    assert.equal(result.estimated, false, player.name);
    assert.ok(
      Math.abs(result.points - player.sleeper) <= 0.0051,
      `${player.name}: scored ${result.points}, Sleeper shows ${player.sleeper}`
    );
  }
});

test("Fantasy addicts: Chig Okonkwo outscores Brian Thomas Jr. by more than the 2.5 threshold", () => {
  const byName = Object.fromEntries(fantasyAddictsPlayers.map(player => [player.name, player]));
  const okonkwo = scoreLeagueProjection(byName["Chig Okonkwo"].stats, fantasyAddictsScoring, "TE");
  const thomas = scoreLeagueProjection(byName["Brian Thomas Jr."].stats, fantasyAddictsScoring, "WR");
  assert.ok(okonkwo.points - thomas.points >= 2.5);
});

test("scores total fumbles from the projected count and reports an unprojected count as an estimate", () => {
  const settings = { ...fullPpr, fum: -1 };
  const scored = scoreLeagueProjection(statLine({ rec: 5, rec_yd: 80, rec_td: 1, fum: 0.5 }), settings, "WR");
  assert.equal(scored.status, "complete");
  assert.equal(scored.points, 18.5);

  const unprojected = scoreLeagueProjection(statLine({ rec: 5, rec_yd: 80, rec_td: 1 }), settings, "WR");
  assert.equal(unprojected.status, "baseline");
  assert.equal(unprojected.estimated, true);
  assert.equal(unprojected.points, 19);
  assert.ok(unprojected.excludedEvents.includes("fum: unprojected"));
});

test("kicker and special-teams rules do not block or change an offensive projection", () => {
  const settings = { ...fullPpr, fgmiss: -1, st_td: 6, st_fum_rec: 1, st_ff: 1 };
  const result = scoreLeagueProjection(statLine({ rec: 5, rec_yd: 80, rec_td: 1 }), settings, "WR");
  assert.equal(result.status, "complete");
  assert.equal(result.points, 19);
  assert.ok(result.ignoredEvents.includes("fgmiss: not applicable"));
});

test("the league's scoring settings and the projection are not mutated", () => {
  const settings = { ...fantasyAddictsScoring };
  const stats = { ...fantasyAddictsPlayers[0].stats };
  const beforeSettings = JSON.stringify(settings);
  const beforeStats = JSON.stringify(stats);
  scoreLeagueProjection(stats, settings, "TE");
  assert.equal(JSON.stringify(settings), beforeSettings);
  assert.equal(JSON.stringify(stats), beforeStats);
});

test("a player with no projection components stays withheld in this league", () => {
  const result = scoreLeagueProjection({ adp_dd_ppr: 1000 }, fantasyAddictsScoring, "WR");
  assert.equal(result.status, "incomplete");
  assert.equal(result.points, null);
});

test("PLAYOFF-UI.1: incomplete projections carry a best-effort partialPoints for matchup estimates only", () => {
  const result = scoreLeagueProjection(
    { rec: 5, rec_td: 0.5 },
    { rec: 1, rec_yd: 0.1, rec_td: 6 },
    "WR"
  );
  assert.equal(result.status, "incomplete");
  assert.equal(result.points, null);
  assert.equal(result.partialPoints, 8);
});

// HOTFIX: kick and punt return yardage. Sleeper does not project it for skill
// players, and leagues scoring it had every projection withheld.
test("unprojected kick and punt return yardage is ignored, matching Sleeper's displayed projection", () => {
  const settings = { ...fullPpr, kr_yd: 0.025, pr_yd: 0.025, def_kr_yd: 0.04, def_pr_yd: 0.04 };
  const result = scoreLeagueProjection(statLine({ rec: 5, rec_yd: 80, rec_td: 1 }), settings, "WR");
  assert.equal(result.status, "complete");
  assert.equal(result.points, 19);
  assert.ok(result.ignoredEvents.includes("kr_yd: unprojected"));
  assert.ok(result.ignoredEvents.includes("pr_yd: unprojected"));
  assert.ok(result.ignoredEvents.includes("def_pr_yd: not applicable"));
});

test("projected kick and punt return yardage is scored with the league value", () => {
  const settings = { ...fullPpr, kr_yd: 0.025, pr_yd: 0.05 };
  const result = scoreLeagueProjection(statLine({ rec: 5, rec_yd: 80, rec_td: 1, kr_yd: 40, pr_yd: 20 }), settings, "WR");
  assert.equal(result.status, "complete");
  assert.equal(result.points, 21);
  assert.equal(JSON.stringify(settings), JSON.stringify({ ...fullPpr, kr_yd: 0.025, pr_yd: 0.05 }));
});

test("return yardage does not hide other missing core stats", () => {
  const result = scoreLeagueProjection({ rec: 5 }, { ...fullPpr, kr_yd: 0.025 }, "WR");
  assert.equal(result.status, "incomplete");
  assert.equal(result.points, null);
});

// HOTFIX.3: uncommon league rules no longer withhold every projection.
test("unprojected two-point conversions and fumbles lost are ignored, projected ones scored", () => {
  const stats = { rec: 5, rec_yd: 80, rec_td: 1 };
  const result = scoreLeagueProjection(stats, { rec: 1, rec_yd: 0.1, rec_td: 6, rec_2pt: 2, fum_lost: -2 }, "WR");
  assert.equal(result.status, "complete");
  assert.equal(result.points, 19);
  const scored = scoreLeagueProjection({ ...stats, rec_2pt: 0.5, fum_lost: 0.5 }, { rec: 1, rec_yd: 0.1, rec_td: 6, rec_2pt: 2, fum_lost: -2 }, "WR");
  assert.equal(scored.points, 19);
});

test("reception-length buckets and 40+ plays are scored from projected components", () => {
  const result = scoreLeagueProjection(
    statLine({ rec: 3, rec_yd: 40, rec_20_29: 0.5, rec_30_39: 0.25, rec_40p: 0.25, rush_40p: 0 }),
    { rec: 0.5, rec_yd: 0.1, rec_20_29: 10, rec_30_39: 10, rec_40p: 10, rush_40p: 10 },
    "WR"
  );
  assert.equal(result.status, "complete");
  assert.equal(result.points, 15.5);
});

test("yardage bonuses: unreachable passing bonus ignored for a receiver, combined bonus scored", () => {
  const settings = { rec: 1, rec_yd: 0.1, rush_yd: 0.1, bonus_pass_yd_300: 10, bonus_rush_rec_yd_100: 5, bonus_rush_rec_yd_200: 10 };
  const result = scoreLeagueProjection({ rec: 6, rec_yd: 95, rush_yd: 10 }, settings, "WR");
  assert.equal(result.status, "complete");
  assert.equal(result.points, 21.5);
  assert.ok(result.ignoredEvents.includes("bonus_pass_yd_300: pass_yd unprojected"));
});

test("unprojected 50+ yard touchdown bonus is a labeled estimate, not withheld", () => {
  const result = scoreLeagueProjection(statLine({ rec: 5, rec_yd: 80, rec_td: 1 }), { ...fullPpr, rec_td_50p: 3 }, "WR");
  assert.equal(result.status, "baseline");
  assert.equal(result.points, 19);
});

test("position first-down bonus follows the first-down league rule", () => {
  const result = scoreLeagueProjection(statLine({ rec: 5, rec_yd: 50, rec_fd: 3 }), { rec: 0.5, rec_yd: 0.1, rec_fd: 0.5, bonus_fd_te: 1, bonus_rec_te: 1 }, "TE");
  assert.equal(result.status, "baseline");
  assert.equal(result.points, 15);
});

test("a missing core receiving stat still withholds the projection", () => {
  const result = scoreLeagueProjection({ rec: 5, rec_td: 1 }, { rec: 1, rec_yd: 0.1, rec_td: 6, rec_2pt: 2, kr_yd: 0.025 }, "WR");
  assert.equal(result.status, "incomplete");
  assert.equal(result.points, null);
});

test("SPEED.1: the same projection in the same league is scored once, a new one again", () => {
  const stats = { rec: 5, rec_yd: 60, rec_td: 0.5 }, settings = { rec: 1, rec_yd: 0.1, rec_td: 6 };
  const first = scoreLeagueProjection(stats, settings, "WR");
  assert.equal(first.points, 14);
  assert.equal(scoreLeagueProjection(stats, settings, "WR"), first);
  assert.ok(Object.isFrozen(first));
  assert.equal(scoreLeagueProjection(stats, { ...settings, rec: 0.5 }, "WR").points, 11.5);
  assert.equal(scoreLeagueProjection({ ...stats, rec: 6 }, settings, "WR").points, 15);
  assert.equal(scoreLeagueProjection(stats, settings, "DL").status, "unsupported");
});
