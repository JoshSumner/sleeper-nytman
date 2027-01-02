"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("./trade_targets.js");
const P = require("./trade_partners.js");

const FADES = [4, 3, 2], PRIME = [5, 5, 4];
const player = (id, position, value, points, ratings, extra = {}) => ({ id, name: id, position, value, points, ratings, out: false, taxi: false, ...extra });
const team = (rosterId, goal, players, picks = []) => ({ rosterId, mine: rosterId === 1, goal, players, picks });
const starts = { QB: 1, RB: 1, WR: 1, TE: 1 };
const list = (goal, teams, seasons = [2027, 2028]) => T.targets({ goal, teams, starts, seasons });
const ids = (found, kind) => found.filter(row => row.kind === kind).map(row => row.id);

test("sell: a building team's fading starters worth a trade", () => {
  const teams = [team(1, "build", [player("fades", "WR", 200, 18, FADES), player("prime", "WR", 300, 17, [5, 4, 3]),
    player("cheap", "RB", 39, 15, FADES), player("just", "RB", 40, 15, FADES), player("noAge", "TE", 200, 15, [null, null, null]),
    player("noValue", "TE", null, 15, FADES), player("few", "QB", 200, null, FADES), player("taxi", "QB", 200, 20, FADES, { taxi: true })]),
  team(2, "now", [])];
  assert.deepEqual(ids(list("build", teams), "sell"), ["fades", "just"]);
  assert.deepEqual(ids(list("both", teams), "sell"), ["fades", "just"]);
  assert.deepEqual(ids(list("now", teams), "sell"), []);
});

test("sell: only who scores like a starter in this league", () => {
  const others = team(2, "now", [player("a", "WR", 10, 20, PRIME), player("b", "WR", 10, 19, PRIME)]);
  const mine = points => [team(1, "build", [player("him", "WR", 200, points, FADES)]), others];
  assert.deepEqual(ids(list("build", mine(19)), "sell"), ["him"]);    // tied for 2nd of 2 starters
  assert.deepEqual(ids(list("build", mine(18)), "sell"), []);
});

test("buy, building: a future, and little help today", () => {
  const starters = Array.from({ length: 8 }, (_, i) => player(`s${i}`, "WR", 10, 30 - i, PRIME));
  const his = (extra = {}, points = 5, ratings = PRIME, value = 300) => [team(1, "build", []), team(2, "now", [...starters, player("him", "WR", value, points, ratings, extra)])];
  assert.deepEqual(ids(list("build", his()), "build"), ["him"]);                       // worth 1st, scoring 9th
  assert.deepEqual(ids(list("build", his({}, 24.5)), "build"), []);                    // scoring 7th, 1 × 1.5 + 6 = 7.5
  assert.deepEqual(ids(list("build", his({ out: true }, 40)), "build"), ["him"]);      // hurt
  assert.deepEqual(ids(list("build", his({}, null)), "build"), ["him"]);               // too few games
  assert.deepEqual(ids(list("build", his({}, 5, [5, 4, 1])), "build"), ["him"]);
  assert.deepEqual(ids(list("build", his({}, 5, [5, 3, 1])), "build"), []);
  assert.deepEqual(ids(list("build", his({}, 5, [null, null, null])), "build"), []);
  assert.deepEqual(ids(list("build", his({}, 5, PRIME, 80)), "build"), ["him"]);
  assert.deepEqual(ids(list("build", his({}, 5, PRIME, 79)), "build"), []);
  assert.deepEqual(ids(list("now", his()), "build"), []);
});

test("buy, building: only elite tight ends, and young backs too", () => {
  const teams = [team(1, "build", []), team(2, "now", [player("te", "TE", 200, null, PRIME), player("elite", "TE", 300, null, PRIME, { elite: true }), player("back", "RB", 200, null, PRIME)])];
  assert.deepEqual(ids(list("build", teams), "build"), ["elite", "back"]);
});

test("buy, building: a team's best 1st of each of the next two drafts", () => {
  const pick = (season, round, points) => ({ key: `${season}-${round}-${points}`, season: String(season), round, points });
  const teams = [team(1, "build", [], [pick(2027, 1, 300)]), team(2, "now", [], [pick(2027, 1, 210), pick(2027, 1, 260), pick(2027, 2, 90), pick(2028, 1, 244), pick(2029, 1, 154)])];
  assert.deepEqual(list("build", teams).map(row => [row.id, row.rosterId, row.pick.points]), [["2027 1st", 2, 260], ["2028 1st", 2, 244]]);
  assert.deepEqual(list("now", teams), []);
});

test("buy, win now: fading scorers of teams not set on winning now", () => {
  const teams = [team(1, "now", []), team(2, "build", [player("old", "WR", 100, 18, FADES), player("hurt", "RB", 100, 18, FADES, { out: true })]),
    team(3, "now", [player("keeps", "TE", 100, 18, FADES)]), team(4, "both", [player("maybe", "QB", 100, 18, FADES)])];
  assert.deepEqual(ids(list("now", teams), "win"), ["old", "maybe"]);
  assert.deepEqual(ids(list("both", teams), "win"), ["old", "maybe"]);
  assert.deepEqual(ids(list("build", teams), "win"), []);
});

const HURT = { out: true, long: true, hurt: true, injury: "IR" };

test("hurt: a building team is shown players in their prime who are out for long", () => {
  const him = (extra = {}) => player("him", "RB", 200, 18, PRIME, { ...HURT, ...extra });
  const teams = (holder, one = him()) => [team(1, "build", []), team(2, holder, [one])];
  for (const holder of ["now", "both"]) for (const goal of ["build", "both"]) assert.deepEqual(list(goal, teams(holder)).map(row => row.kind), ["hurt"]);
  assert.deepEqual(list("now", teams("now")), []);
  // Another building team waits for him itself: the old list, as before.
  assert.deepEqual(list("build", teams("build")).map(row => row.kind), ["build"]);
  // Hurt for a week or two only.
  assert.deepEqual(list("build", teams("now", him({ long: false, hurt: false }))).map(row => row.kind), ["build"]);
  // A tight end need not be elite.
  assert.deepEqual(ids(list("build", teams("now", player("te", "TE", 100, null, PRIME, HURT))), "hurt"), ["te"]);
});

test("replace: my hurt starters while I win now, with the points the lineup misses", () => {
  const slots = ["WR", "WR"], at = list => list.map(one => ({ ...one, eligible: ["WR"] })), lineup = [player("w1", "WR", 300, 16, PRIME), player("w2", "WR", 100, 10, PRIME), player("w3", "WR", 60, 6, PRIME)];
  const run = (goal, him, extra = {}) => T.targets({ goal, slots, starts: { ...starts, WR: 2 }, seasons: [], teams: [{ ...team(1, goal, at([...lineup, him])), ...extra }, team(2, "build", [])] });
  const him = (points, extra = {}) => player("him", "WR", 200, points, PRIME, { ...HURT, ...extra });
  const [found] = run("now", him(14));
  assert.deepEqual([found.kind, found.id, found.loss], ["replace", "him", 4]);
  assert.equal(run("both", him(14)).length, 1);
  // No starter, a team that builds, one that goes by next season, or only a short injury.
  for (const none of [run("now", him(10.9)), run("build", him(14)), run("now", him(14), { next: true }), run("now", him(14, { long: false, hurt: false })), run("now", him(14, { taxi: true }))]) assert.deepEqual(none, []);
  // Too few games: unknown is not zero, but worth asking when a building team wants him.
  assert.equal(run("now", him(null))[0].loss, null);
  assert.deepEqual(run("now", him(null, { hurt: false })), []);
  // Past his prime he is listed too, as a starter who is missing.
  assert.equal(run("now", player("old", "WR", 60, 14, FADES, { ...HURT, hurt: false }))[0].kind, "replace");
  assert.deepEqual(run("both", player("old", "WR", 60, 16, FADES, { ...HURT, hurt: false })).map(row => row.kind), ["replace"]);
});

test("rows: one per player; open leagues with a trade, then closed ones, then none", () => {
  const entry = (id, value, leagueId, closed, scores) => ({ id, name: id, value, league: `L${leagueId}`, leagueId, closed, ideas: scores.map(score => ({ idea: { score } })) });
  const rows = T.rows([entry("none", 900, 1, false, []), entry("closed", 800, 2, true, [3]), entry("open", 100, 2, true, [9]),
    entry("open", 100, 3, false, []), entry("open", 100, 1, false, [1]), entry("rich", 200, 1, false, [1])]);
  assert.deepEqual(rows.map(row => row.id), ["rich", "open", "closed", "none"]);
  assert.deepEqual(rows[1].leagues.map(row => row.leagueId), [1, 2, 3]);
  // Two teams of one league with such a pick: one league, its best three trades.
  const [pick] = T.rows([entry("2027 1st", 210, 1, false, [4, 1]), entry("2027 1st", 260, 1, false, [5, 3])]);
  assert.equal(pick.leagues.length, 1);
  assert.deepEqual(pick.leagues[0].ideas.map(row => row.idea.score), [5, 4, 3]);
  assert.deepEqual(T.rows([]), []);
  // Who just went on injured reserve comes first among those with a fair trade.
  const fresh = T.rows([entry("rich", 900, 1, false, [1]), { ...entry("new", 100, 1, false, [1]), fresh: true }, { ...entry("newNone", 950, 1, false, []), fresh: true }]);
  assert.deepEqual(fresh.map(row => [row.id, row.fresh]), [["new", true], ["rich", false], ["newNone", true]]);
});

test("the reason says rank and age, never unknown as a number", () => {
  const say = (kind, ratings, { scoring = 8, ...extra } = {}) => T.reason({ kind, player: player("x", "RB", 100, 10, ratings, extra), scoring, market: 3 }, 2026);
  assert.equal(say("sell", [4, 3, 1]), "Scoring RB8. Leaves his prime in 2027.");
  assert.equal(say("win", [3, 1, 0]), "Scoring RB8. Leaving his prime: rated 3 of 5 for age.");
  assert.equal(say("sell", [1, 0, 0]), "Scoring RB8. Past his prime.");
  assert.equal(say("build", PRIME, { scoring: 40 }), "Worth RB3, scoring RB40.");
  assert.equal(say("build", PRIME, { scoring: null, out: true, injury: "IR" }), "Worth RB3, under three games this season. Hurt now (IR).");
  const facts = { reserve: true, missed: 0, left: 4, since: null, fresh: true };
  assert.equal(T.reason({ kind: "hurt", facts }, 2026), "Just went on IR: out at least 4 games.");
  assert.equal(T.reason({ kind: "replace", facts }, 2026, 483.6), "Just went on IR: out at least 4 games. Value before: 484.");
});

test("recent trades: alone for a few priced pieces first, newest first", () => {
  const trade = (time, mine, other, partial = false) => ({ time, mine: { assets: Array(mine).fill({}) }, other: { assets: Array(other).fill({}), partial } });
  const times = trades => T.comparable(trades).map(row => row.time);
  assert.deepEqual(times([trade(9, 2, 1), trade(8, 1, 4), trade(7, 1, 3), trade(6, 1, 1, true), trade(5, 1, 1)]), [7, 5, 9]);
  assert.deepEqual(times([]), []);
});

test("best fit: the team whose lineup he improves most, or none", () => {
  const slots = ["WR"], on = points => ({ active: [{ id: "w", eligible: ["WR"], points }] }), him = { id: "x", eligible: ["WR"], points: 15 };
  const teams = [on(12), on(5), on(20)], fit = T.bestFit(slots, him, teams);
  assert.equal(fit.team, teams[1]);
  assert.equal(fit.gain, 10);
  assert.equal(T.bestFit(slots, him, [on(20)]), null);
});

// ---- between() with a player asked for ----

const slots = ["QB", "RB", "WR", "SUPER_FLEX"], config = { level: 0 };
const piece = (id, position, points, average, rating = 5, extra = {}) => ({ key: id, id, name: id, position, value: points, points, average, rating, eligible: [position], out: false, ...extra });
const pick = (key, points) => ({ key, id: key, name: "2027 1st", position: "PICK", value: points, points, average: null, rating: null });
const side = (rosterId, pieces) => ({ rosterId, pieces, active: pieces.filter(p => p.position !== "PICK").map(p => ({ id: p.id, eligible: p.eligible, points: p.average })) });
const trades = (mine, theirs, goal, theirGoal, focus) => P.between({ slots, mine: side(1, mine), theirs: side(2, theirs), goal, theirGoal, config, focus });
const is = id => p => p.id === id;

test("the player asked for is in every trade and is the main piece on his side", () => {
  const mine = [piece("q", "QB", 900, 20), piece("old", "WR", 200, 16, 1), piece("star", "WR", 700, 18, 1)];
  const theirs = [piece("q2", "QB", 900, 20), piece("w", "WR", 30, 4), piece("kid", "WR", 200, 2), piece("kid2", "WR", 890, 3)];
  const found = trades(mine, theirs, "build", "now", { send: is("old") });
  assert.ok(found.length);
  for (const { sends } of found) assert.ok(sends.some(is("old")) && sends.every(p => p.points <= 200));
  // Without a focus nothing changes, also when it is empty.
  assert.deepEqual(trades(mine, theirs, "build", "now", {}), trades(mine, theirs, "build", "now"));
});

test("a building team gets a young back only when he is the one asked for", () => {
  const mine = [piece("q", "QB", 900, 20), piece("old", "WR", 200, 16, 1), piece("w", "WR", 30, 10, 1)];
  const theirs = back => [piece("q2", "QB", 900, 20), piece("w2", "WR", 30, 4), back];
  const young = piece("back", "RB", 200, 3, 5, { keeps: true }), fading = piece("back", "RB", 200, 3, 4, { keeps: false });
  assert.equal(trades(mine, theirs(young), "build", "now", { get: is("back") }).length, 1);
  assert.equal(trades(mine, theirs(fading), "build", "now", { get: is("back") }).length, 0);
  assert.equal(trades(mine, theirs(young), "build", "now").length, 0);
});

test("a 1st is not asked for with another 1st", () => {
  const first = p => p.position === "PICK";
  const mine = [piece("q", "QB", 900, 20), pick("mine", 180), piece("old", "WR", 200, 16, 1), piece("w", "WR", 30, 9, 1)];
  const theirs = [piece("q2", "QB", 900, 20), piece("w2", "WR", 30, 4), pick("theirs", 200)];
  const found = trades(mine, theirs, "build", "now", { get: first });
  assert.ok(found.length);
  assert.ok(found.every(({ sends }) => !sends.some(first)));
});
