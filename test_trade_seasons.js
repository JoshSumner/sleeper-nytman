"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const seasons = require("./trade_seasons.js");
const { season: replay } = require("./trade_replay.js");

const time = day => Date.parse(`${day}T18:00:00Z`);
const TODAY = { on: "2026-12-31", season: 2026, over: true, spots: null };

/*
 * Four teams, mine is 1. Everybody starts his whole team; points: player -> points a week.
 * teams: who has whom, or week -> that. Team 1 meets 2, 3 meets 4, every week.
 */
function league(year, { trades = [], teams = {}, points = {}, bracket = [], traded = [], drafts = [], wins = { 1: 4, 2: 10, 3: 9, 4: 5 }, max = {}, weeks = 17, settings = {}, rivals = { 1: 1, 2: 1, 3: 2, 4: 2 } } = {}) {
  const rows = {}, have = (id, week) => (typeof teams === "function" ? teams(week) : teams)[id] || [], score = player => points[player] ?? 10, everybody = [...new Set(Array.from({ length: weeks }, (_, i) => [1, 2, 3, 4].flatMap(id => have(id, i + 1))).flat())];
  for (let week = 1; week <= weeks; week++) rows[week] = [1, 2, 3, 4].map(id => ({ roster_id: id, matchup_id: rivals[id], players: have(id, week), starters: have(id, week),
    players_points: Object.fromEntries(have(id, week).map(player => [player, score(player)])), points: have(id, week).reduce((sum, player) => sum + score(player), 0) }));
  const info = { season: String(year), roster_positions: ["FLEX", "FLEX", "FLEX"], settings: { playoff_week_start: 15, playoff_teams: 2, ...settings } };
  const rosters = [1, 2, 3, 4].map(id => ({ roster_id: id, owner_id: `u${id}`, players: have(id, weeks || 1), settings: { wins: wins[id], losses: 14 - wins[id], fpts: 1000 + wins[id], ppts: max[id] || 1200 + wins[id] } }));
  return { id: `L${year}`, league: info, rosters, bracket, traded, trades, drafts,
    replay: replay({ league: info, rosters, bracket, weeks: rows, letters: Object.fromEntries(everybody.map(id => [id, "A".repeat(18)])), eligible: () => ["WR"], last: weeks }) };
}
// moves: player -> [from, to]; picks: [season, round, whose, from, to].
const trade = (day, moves, picks = [], more = {}) => ({ type: "trade", status: "complete", transaction_id: `t${day}`, created: time(day), leg: 1, roster_ids: [...new Set([...Object.values(moves), ...picks.map(pick => pick.slice(3))].flat())],
  adds: Object.fromEntries(Object.entries(moves).map(([id, [, to]]) => [id, to])), drops: Object.fromEntries(Object.entries(moves).map(([id, [from]]) => [id, from])),
  draft_picks: picks.map(([season, round, roster_id, previous_owner_id, owner_id]) => ({ season: String(season), round, roster_id, previous_owner_id, owner_id })), waiver_budget: [], ...more });
const draft = (season, picks, slots = { 1: 4, 2: 3, 3: 2, 4: 1 }) => ({ id: `D${season}`, season: String(season), rounds: 4, status: "complete", start: time(`${season}-05-01`), last: time(`${season}-05-03`), slots, picks });
const play = (chain, more = {}) => seasons.season({ chain, roster: 1, today: { ...TODAY, ...more.today }, left: more.left });
const record = one => one && [one.won, one.without, one.games];

test("a season without all its trades: both old players are back at once", () => {
  // Together a and b (20 each) for x and y (10 each); one of the two is not enough to win.
  const trades = [trade("2026-08-01", { a: [2, 1], x: [1, 2] }), trade("2026-08-10", { b: [3, 1], y: [1, 3] })];
  const season = league(2026, { trades, teams: { 1: ["a", "b", "c"], 2: ["x", "d", "e"], 3: ["y", "f", "g"], 4: ["h"] }, points: { a: 20, b: 20, d: 15, e: 15 }, bracket: [{ r: 1, p: 1, t1: 1, t2: 2, w: 1, l: 2 }] });
  const one = play([season]);
  // 50 against 40; without: 30 against a's 20, 15 and 15.
  assert.deepEqual([record(one), one.win, one.finish, one.running], [[14, 0, 14], true, "1st", false]);
  // Its trades, newest first, with what both sides got.
  assert.deepEqual(one.deals.map(deal => [deal.id, deal.date, deal.sides]), [["t2026-08-10", "2026-08-10", { me: [{ id: "b" }], them: [{ id: "y" }] }], ["t2026-08-01", "2026-08-01", { me: [{ id: "a" }], them: [{ id: "x" }] }]]);
  assert.equal(seasons.gain(one), 14);
});

test("a player who came and went with my trades is back where he was, for everybody", () => {
  // a came from 2 and went on to 3; only x is gone from me in the end.
  const trades = [trade("2026-08-01", { a: [2, 1], x: [1, 2] }), trade("2026-08-10", { a: [1, 3], b: [3, 1] })];
  const teams = { 1: ["b"], 2: ["x"], 3: ["a"], 4: ["h"] }, points = { a: 30, b: 20, x: 10, h: 25 };
  // Without: x (10) against a (30), and 3 with b (20) loses to 4 (25) instead of winning.
  const one = play([league(2026, { trades, teams, points })]);
  assert.deepEqual(record(one), [14, 0, 14]);
  const weekly = league(2026, { trades, teams, points, rivals: { 1: 1, 3: 1, 2: 2, 4: 2 } });
  // Against 3: 20 to 30 is a loss; without the trades 10 to 20 is one too.
  assert.deepEqual(record(play([weekly])), [0, 0, 14]);
});

test("weeks before a trade stay, and nobody comes back from waivers", () => {
  // Traded after Week 4; from Week 9 on nobody has x any more.
  const trades = [trade("2026-10-07", { a: [2, 1], x: [1, 2] }, [], { leg: 5 })];
  const teams = week => week <= 4 ? { 1: ["x"], 2: ["a"], 3: ["f"], 4: ["h"] } : { 1: ["a"], 2: week <= 8 ? ["x"] : ["z"], 3: ["f"], 4: ["h"] };
  const one = play([league(2026, { trades, teams, points: { a: 5, x: 30, z: 10 } })]);
  // Weeks 1 to 4 were won with x. Weeks 5 to 8 he would have won. Afterwards he is without a team.
  assert.deepEqual(record(one), [4, 8, 14]);
});

test("a pick traded before the rookie draft is the rookie, after it nothing", () => {
  const rookie = [draft(2026, [{ round: 1, slot: 3, player: "r", by: 1 }])], teams = { 1: ["r"], 2: ["x"], 3: ["f"], 4: ["h"] }, points = { r: 30, x: 20 };
  const early = trade("2026-04-01", { x: [1, 2] }, [[2026, 1, 2, 2, 1]]);
  assert.deepEqual(record(play([league(2026, { trades: [early], teams, points, drafts: rookie })])), [14, 0, 14]);
  const late = trade("2026-06-01", { q: [1, 2] }, [[2026, 1, 2, 2, 1]]);
  assert.deepEqual(record(play([league(2026, { trades: [late], teams, points, drafts: rookie })])), [14, 14, 14]);
});

test("startup picks and trades after the regular season are no part of it", () => {
  const long = { id: "S", season: "2026", rounds: 25, status: "complete", start: time("2026-06-01"), last: time("2026-06-10"), slots: {}, picks: [] }, teams = { 1: ["a"], 2: ["x"], 3: ["f"], 4: ["h"] };
  assert.equal(play([league(2026, { trades: [trade("2026-06-05", {}, [[2026, 3, 2, 2, 1], [2026, 4, 1, 1, 2]])], teams, drafts: [long] })]), null);
  assert.equal(play([league(2026, { trades: [trade("2026-12-22", { a: [2, 1], x: [1, 2] })], teams })]), null, "Week 15 is the first of the playoffs");
  assert.equal(play([league(2026, { trades: [trade("2026-08-01", { a: [3, 2], x: [2, 3] })], teams })]), null, "not mine");
  assert.equal(play([league(2026, { trades: [trade("2026-08-01", { a: [2, 1], x: [1, 2] })], teams, weeks: 0 })]), null, "no week yet");
});

test("the goal of a season: what most of its trades had, the latest when even, and playoffs are always Win now", () => {
  // My lineup is the best of four with s and the worst without.
  const teams = week => ({ 1: week <= 4 ? ["s"] : ["a"], 2: week <= 4 ? ["a"] : ["s"], 3: ["f"], 4: ["h"] }), points = { s: 40, a: 1, f: 10, h: 9 };
  const top = trade("2026-10-07", { a: [2, 1], s: [1, 2] }, [], { leg: 5 }), low = day => trade(day, { a: [2, 1] }, [[2027, 3, 1, 1, 2]], { leg: 8 });
  const go = (trades, more) => play([league(2026, { trades, teams, points, ...more })]);
  assert.equal(go([top]).win, true);
  assert.equal(go([top, low("2026-10-28")]).win, false, "one each: the latest");
  assert.equal(go([top, low("2026-10-28"), low("2026-10-30")]).win, false);
  assert.equal(go([top, low("2026-10-28")], { bracket: [{ r: 1, t1: 1, t2: 3, w: 3, l: 1 }] }).win, true);
  assert.equal(go([top, low("2026-10-28")], { bracket: [{ r: 1, t1: 1, t2: 3 }] }).win, true);
});

test("while it builds, a season is the spot of my own 1st; sold during the season it has none", () => {
  const deal = trade("2025-10-08", { d: [2, 1], a: [1, 2] }, [], { leg: 5 }), teams = { 1: ["d"], 2: ["a"], 3: ["x"], 4: ["y", "c"] }, points = { a: 12, d: 9, c: 9, x: 20, y: 20 };
  const info = { trades: [deal], teams, points, max: { 1: 1000, 4: 1005, 2: 1500, 3: 1400 }, rivals: { 1: 1, 3: 1, 2: 2, 4: 2 }, bracket: [{ r: 1, m: 1, t1: 2, t2: 3, w: 2, l: 3, p: 1 }] };
  const next = { teams, points, weeks: 16 }, go = (first, second, more) => play([league(2025, { ...info, ...first }), league(2026, { ...next, ...second })], more);
  // a instead of d is 3 a week more in the best lineup: no longer the first pick.
  const open = go();
  assert.deepEqual([open.win, open.own, open.sold, open.final, seasons.gain(open)], [false, { season: "2026", at: 1, was: 2, sure: false }, false, false, 1]);
  // Once drafted, the spot is the real one and the season is done.
  const done = go({}, { drafts: [draft(2026, [{ round: 1, slot: 2, player: "r", by: 1 }], { 1: 4, 2: 1, 3: 3, 4: 2 })] });
  assert.deepEqual([done.own, done.final], [{ season: "2026", at: 2, was: 3, sure: true }, true]);
  const traded = [{ season: "2026", round: 1, roster_id: 1, owner_id: 2 }];
  const sold = go({ traded, trades: [trade("2025-10-08", { d: [2, 1], a: [1, 2] }, [[2026, 1, 1, 1, 2]], { leg: 5 })] });
  assert.deepEqual([sold.own, sold.sold], [null, true]);
  const later = go({ traded, trades: [deal, trade("2025-12-20", {}, [[2026, 1, 1, 1, 2]])] });
  assert.deepEqual([later.own.at, later.own.was, later.sold, later.deals.length], [1, 2, false, 1], "sold in the playoffs: the better spot was part of the price");
  // This year's regular season is still on: no spot yet.
  const running = play([league(2026, { ...info, weeks: 8, trades: [trade("2026-09-16", { d: [2, 1], a: [1, 2] }, [], { leg: 2 })] })], { today: { on: "2026-11-05", over: false } });
  assert.deepEqual([running.running, running.own, running.sold, running.games, running.final], [true, null, false, 8, false]);
});

test("the lists: the newest first, with a total; seasons without a spot are counted", () => {
  const win = (year, won, without, time = 0) => ({ year, win: true, won, without, deals: [{ time }] }), build = (year, at, was, more) => ({ year, win: false, deals: [{ time: 0 }], own: at && { at, was }, sold: false, ...more });
  const { win: a, build: b } = seasons.groups([win(2024, 9, 8), win(2025, 5, 10, 1), win(2026, 8, 8), win(2025, 7, 6, 2), build(2024, 2, 8), build(2025, 7, 4), build(2025, 0, 0, { sold: true }), build(2026, 0, 0, { running: true }), build(2023, 0, 0)]);
  assert.deepEqual(a.list.map(one => [one.year, seasons.gain(one)]), [[2026, 0], [2025, 1], [2025, -5], [2024, 1]], "in a year: the one with the newest trade");
  assert.deepEqual([a.total, b.total, b.list.map(seasons.gain), b.sold, b.open], [-3, 3, [-3, 6], 1, 1]);
});

test("what works: trades by the best piece, with a grade after the trade date", () => {
  const entry = (mine, letter, won, without, games = 14) => ({ columns: [{ letter: "B" }, null, letter && { letter, record: { won, without, games } }], sides: { me: mine.map(([id, value]) => ({ ...(id.length > 1 ? { pick: {} } : { id }), at: [{ value }] })), them: [{ id: "w", at: [{ value: 1 }] }] } });
  const list = [entry([["w", 100], ["r", 300]], "B", 9, 7), entry([["r", 90]], "B−", 5, 6), entry([["2027", 200], ["w", 150]], "A+", 0, 0, 0), entry([["w", 10]], null), { why: "price" }, entry([["w", 10]], "F", 3, 3)];
  const position = id => ({ w: "WR", r: "RB" })[id];
  const [back, receiver, pick] = seasons.patterns(list, "me", position);
  assert.deepEqual([back.position, back.good, back.wins, back.entries], ["RB", .5, .5, [list[0], list[1]]]);
  assert.deepEqual([receiver.position, receiver.good, receiver.wins, receiver.entries.length], ["WR", 0, 0, 1]);
  assert.deepEqual([pick.position, pick.good, pick.wins, pick.entries.length], ["PICK", 1, null, 1]);
  // The newest first, whatever the grade.
  const order = [[1, "B", 3, 3], [4, "D", 3, 3], [2, "A+", 3, 3], [3, "B", 5, 3]].map(([time, ...rest]) => ({ ...entry([["w", 10]], ...rest), time }));
  assert.deepEqual(seasons.patterns(order, "me", position)[0].entries.map(one => one.time), [4, 3, 2, 1]);
  assert.deepEqual(seasons.patterns(list, "them", position).map(row => [row.position, row.entries.length]), [["WR", 4]]);
  assert.deepEqual(seasons.patterns([], "me", position), []);
});
