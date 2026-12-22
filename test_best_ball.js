"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("./best_ball.js");
const M = require("./monday_night_miracles.js");
const V = require("./monday_matchup_view.js");
const H = require("./playoff_hub.js");

// Scores from a real week-15 best ball matchup (8 FLEX, 2 SUPER_FLEX), before
// its Monday game. Sleeper's app showed 209.24 to 183.37.
const FLEX = Array(8).fill("FLEX");
const league = { league_id: "bb", name: "Best Ball", settings: { type: 2, best_ball: 1 }, roster_positions: [...FLEX, "SUPER_FLEX", "SUPER_FLEX", "BN", "BN"] };
const mineScores = { m1: 34.1, m2: 22.05, m3: 20.2, m4: 19.9, m5: 18, m6: 17.7, m7: 12.9, m8: 12.4, q1: 26.94, q2: 25.05, m9: 12.2, m10: 8.7, q3: 6.58, douglas: 0, maye: 0 };
const theirScores = { t1: 21.5, t2: 21.3, t3: 21.1, t4: 18.6, t5: 17.6, t6: 16, t7: 10.3, t8: 8.4, q4: 27.83, q5: 20.74, q6: 19.18, t9: 7.55, stevenson: 0 };
const row = (roster_id, scores) => ({ roster_id, matchup_id: 1, points: 1, starters: Object.keys(scores).reverse().slice(0, 10), players: Object.keys(scores), players_points: scores });
const MONDAY = new Set(["douglas", "maye", "stevenson"]);
const getPlayer = id => ({ id, name: id, position: /^(q|maye)/.test(id) ? "QB" : "WR", eligible: [/^(q|maye)/.test(id) ? "QB" : "WR"], team: MONDAY.has(id) ? "NE" : "SF", injury: id === "maye" ? "Out" : "—" });
const getGame = state => team => team === "NE" ? { id: "g", state, date: "2026-12-22T01:15:00Z", opponent: "KC", home: false } : { id: "s", state: "Final", date: "2026-12-20T18:00:00Z" };
function monday({ mine = {}, theirs = {}, state = "Scheduled", projection = () => 5 } = {}) {
  const records = [row(1, { ...mineScores, ...mine }), row(2, { ...theirScores, ...theirs })];
  return V.evaluate({ ...M.buildMatchup({ league, mine: records[0], records, myRoster: null, getPlayer, getGame: getGame(state) }), myTeamName: "a", opponentTeamName: "b" }, projection);
}

test("best lineup replaces Sleeper's placeholder and matches the Sleeper app", () => {
  const m = monday();
  assert.equal(m.myPoints, 209.24);
  assert.equal(m.opponentPoints, 183.37);
  assert.equal(m.margin, 25.87);
  assert.equal(m.fullLineup.length, 10);
  assert.deepEqual(m.fullLineup.map(r => r.mine.points), [34.1, 22.05, 20.2, 19.9, 18, 17.7, 12.9, 12.4, 26.94, 25.05]);
});

test("before the game: bars, ruled-out players and the challenge", () => {
  const m = monday();
  assert.deepEqual(m.myMonday.map(p => [p.id, p.bar, p.out]), [["douglas", 12.4, false], ["maye", 25.05, true]]);
  assert.equal(m.opponentMonday[0].bar, 8.4);
  assert.equal(m.challenge, "Opponent trails by 25.87. stevenson alone needs 34.28 to take the lead if your score holds.");
  assert.equal(m.projectedMargin, 25.87); // 5 projected points crack neither lineup
  assert.equal(monday({ projection: () => 15 }).projectedMargin, 21.87);
  assert.equal(monday({ projection: id => id === "maye" ? null : 5 }).projectedMargin, 25.87);
  assert.equal(monday({ projection: () => null }).projectedMargin, null);
  assert.deepEqual(M.playersToWatch([m]).map(p => p.id).sort(), ["douglas", "stevenson"]);
});

test("during the game only points past the bar move the total", () => {
  const short = monday({ state: "Live", theirs: { stevenson: 8.4 } });
  assert.equal(short.opponentPoints, 183.37);
  assert.equal(short.opponentMonday[0].adds, 0);
  const past = monday({ state: "Live", theirs: { stevenson: 15 } });
  assert.equal(past.opponentPoints, 189.97);
  assert.equal(past.opponentMonday[0].adds, 6.6);
  assert.equal(past.opponentTonight.value, 6.6);
  assert.match(past.challenge, /trails by 19\.27\. stevenson alone needs 34\.28/);
  const lead = monday({ state: "Live", theirs: { stevenson: 34.28 } });
  assert.equal(lead.margin, -0.01);
  assert.match(lead.challenge, /You trail by 0\.01\. douglas alone needs 12\.42/);
  assert.equal(monday({ state: "Final", theirs: { stevenson: 34.28 } }).status, "Lost");
});

test("a bar accounts for other players changing slots", () => {
  const team = { slots: ["WR", "FLEX"], players: [
    { id: "wr1", eligible: ["WR"], points: 20 }, { id: "wr2", eligible: ["WR"], points: 10 },
    { id: "rb", eligible: ["RB"], points: 0 }, { id: "qb", eligible: ["QB"], points: 40 } ] };
  assert.deepEqual(B.barFor(team, "rb"), { bar: 10, without: 30, adds: 0 });
  assert.equal(B.barFor(team, "qb"), null);
  assert.equal(B.bestLineup(["TE", "FLEX"], [{ id: "a", eligible: ["TE"], points: 12 }, { id: "b", eligible: ["TE", "RB"], points: 10 }]).total, 22);
});

test("bad or unsupported data gives no total, and set-lineup leagues are untouched", () => {
  assert.equal(B.roster(league, { players: ["m1"], players_points: null }, getPlayer), null);
  assert.equal(B.roster({ ...league, roster_positions: ["MYSTERY"] }, row(1, mineScores), getPlayer), null);
  assert.equal(B.resolveRow(row(1, mineScores), null).points, null);
  const records = [row(1, mineScores), { ...row(2, theirScores), starters: ["stevenson"], points: 7 }];
  const m = M.buildMatchup({ league: { ...league, settings: { type: 2 } }, mine: records[0], records, myRoster: null, getPlayer, getGame: getGame("Scheduled") });
  assert.equal(m.myPoints, 1);
  assert.equal(m.opponentPoints, 7);
  assert.equal(m.bestBall, undefined);
});

function playoff({ state = "upcoming", theirs = {}, projection = () => 5 } = {}) {
  return H.buildGame({ league, rosters: [], users: [], records: [row(1, mineScores), row(2, { ...theirScores, ...theirs })], myRosterId: 1,
    status: { status: "consolation", opponentRosterId: 2 }, getPlayer, timing: id => MONDAY.has(id) ? state : "final", projection });
}

test("Playoffs matchups use the same totals and stay open while a bench player can still count", () => {
  const g = playoff();
  assert.deepEqual([g.myPoints, g.opponentPoints, g.margin], [209.24, 183.37, 25.87]);
  assert.deepEqual([g.myProjected, g.opponentProjected], [209.24, 183.37]);
  assert.equal(g.final, false);
  assert.equal(g.pregame, false);
  const likely = playoff({ projection: () => 15 });
  assert.equal(likely.opponentPoints, 183.37);
  assert.equal(likely.opponentProjected, 189.97);
  assert.ok(likely.opponentStarters.includes("stevenson"));
  assert.ok(!likely.myStarters.includes("maye")); // ruled out
  assert.equal(playoff({ projection: () => null }).projectedMargin, null);
  const done = playoff({ state: "final", theirs: { stevenson: 15 } });
  assert.equal(done.final, true);
  assert.equal(done.margin, 19.27);
});
