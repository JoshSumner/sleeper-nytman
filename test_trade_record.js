"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const record = require("./trade_record.js");
const { season: replay } = require("./trade_replay.js");
const { above } = require("./player_market_values.js");

const time = (day, hour = 18) => Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00Z`);
const raw = points => { for (let value = 105; ; value++) if (above(value, 105) >= points) return value; };
const CURVE = Array.from({ length: 48 }, (_, i) => 480 - i * 10);
// Values above waiver level; written to the files as the nightly job does.
const file = days => Object.entries(days).map(([date, values]) => ({ date, values: Object.fromEntries(Object.entries(values).map(([id, points]) => [id, raw(points)])) }));
const POSITION = { a: "WR", b: "WR", c: "RB", d: "RB", q: "QB", k: "K", x: "WR" };

/*
 * Four teams, mine is 1 and theirs 2. Everybody's own three starters score 10, 10 and 10;
 * scores: player -> points a week. players: who has whom, per year.
 */
function league(year, { trades = [], players = {}, scores = {}, letters = {}, drafts, bracket = [], traded = [], wins = { 1: 8, 2: 7, 3: 6, 4: 5 }, weeks = 17, settings = {}, slots = ["QB", "QB", "WR", "RB", "FLEX"], owners = {}, starts = () => true, max = {}, rivals = { 1: 1, 2: 1, 3: 2, 4: 2 } } = {}) {
  const teams = [1, 2, 3, 4], rows = {};
  const have = id => players[id] || [];
  for (let week = 1; week <= weeks; week++) rows[week] = teams.map(id => {
    const points = Object.fromEntries(have(id).map(player => [player, scores[player] ?? 0])), starters = have(id).filter(player => starts(player, week));
    return { roster_id: id, matchup_id: rivals[id], players: have(id), starters, players_points: points, points: starters.reduce((sum, player) => sum + points[player], 0) };
  });
  const info = { season: String(year), status: year === 2026 ? "in_season" : "complete", roster_positions: slots, settings: { playoff_week_start: 15, playoff_teams: 2, ...settings } };
  const rosters = teams.map(id => ({ roster_id: id, owner_id: owners[id] || `u${id}`, players: have(id), settings: { wins: wins[id], losses: 14 - wins[id], fpts: 1000 + wins[id], ppts: max[id] || 1200 + wins[id] } }));
  return { id: `L${year}`, league: info, rosters, bracket, traded, trades,
    drafts: drafts || [{ id: `D${year}`, season: String(year), rounds: 4, status: "complete", start: time(`${year}-05-01`), last: time(`${year}-05-03`), slots: { 1: 4, 2: 3, 3: 2, 4: 1 }, picks: [] }],
    replay: replay({ league: info, rosters, bracket, weeks: rows, letters: Object.fromEntries(Object.keys(POSITION).map(id => [id, letters[id] || "A".repeat(18)])), eligible: id => [POSITION[id]], last: weeks }) };
}
const trade = (day, adds, picks = [], more = {}) => ({ type: "trade", status: "complete", transaction_id: `t${day}`, created: time(day), leg: 1, roster_ids: [1, 2], adds,
  drops: Object.fromEntries(Object.entries(adds).map(([id, to]) => [id, to === 1 ? 2 : 1])), draft_picks: picks, waiver_budget: [], ...more });
const pick = (season, round, from, to) => ({ season: String(season), round, roster_id: from, owner_id: to, previous_owner_id: to === 1 ? 2 : 1 });
const run = (deal, chain, days, more = {}) => {
  const files = file(days);
  return record.grade({ trade: deal, chain, roster: 1, prices: record.prices(files, more.older || [], CURVE), position: id => POSITION[id], today: { on: "2026-12-31", season: 2026, over: true, spots: null, ...more.today }, left: more.left });
};
const letters = result => result.why || result.columns.map(column => column ? column.letter : "-").join(" ");

test("the letters: even is a B, each step is one letter, and both ends hold", () => {
  assert.deepEqual([-9, -6, -5, -1, 0, 1, 4, 9].map(record.letterOf), ["F", "F", "D", "B−", "B", "B+", "A+", "A+"]);
});

test("season openers and the Monday that ends a week", () => {
  assert.deepEqual([2022, 2023, 2024, 2025, 2026, 2027].map(record.kickoff), ["2022-09-08", "2023-09-07", "2024-09-05", "2025-09-04", "2026-09-10", "2027-09-09"]);
  assert.equal(record.weekEnd(2026, 1), "2026-09-14");
  assert.equal(record.weekEnd(2026, 17), "2027-01-04");
  assert.equal(record.dayOf(Date.parse("2026-10-02T03:00:00Z")), "2026-10-01");
});

test("value: one letter for every 7% on the trade date and every 12% later, at most five, and nothing for a few points", () => {
  const deal = trade("2026-08-01", { a: 1, b: 2 }), chain = [league(2026, { trades: [deal], players: { 1: ["a"], 2: ["b"] } })];
  const at = (mine, theirs) => run(deal, chain, { "2026-07-31": { a: mine, b: theirs }, "2026-12-30": { a: mine, b: theirs } });
  const steps = (mine, theirs) => at(mine, theirs).columns.filter(Boolean).map(column => column.steps.value);
  assert.deepEqual(steps(400, 400), [0, 0]);
  assert.deepEqual(steps(440, 400), [1, 1]);          // 40 of 545: 7.3%
  assert.deepEqual(steps(400, 470), [-2, -1]);        // 70 of 575: 12.2%
  assert.deepEqual(steps(900, 100), [5, 5]);
  assert.deepEqual(steps(30, 10), [1, 1]);            // 20 points are one step at most
  assert.deepEqual(steps(20, 6), [0, 0]);             // and 14 none
  assert.equal(letters(at(440, 400)), "B+ - B+");
});

test("points from starts: one letter for every 4 a week, at most three; the weeks before the trade do not count", () => {
  const go = (mine, theirs, day = "2026-08-01") => {
    const deal = trade(day, { a: 1, b: 2 }, [], { leg: day > "2026-09" ? 5 : 1 });
    return run(deal, [league(2026, { trades: [deal], players: { 1: ["a"], 2: ["b"] }, scores: { a: mine, b: theirs }, weeks: 16 })], { "2026-07-31": { a: 300, b: 300 } }).columns[2];
  };
  assert.deepEqual([[14, 10], [13.9, 10], [10, 18], [40, 0]].map(([a, b]) => go(a, b).steps.points), [1, 0, -2, 3]);
  assert.deepEqual(go(14, 10).points, [224, 160]);
  // Traded on a Wednesday in Week 5: weeks 5 to 16.
  assert.deepEqual(go(10, 5, "2026-10-07").points, [120, 60]);
});

test("the dates: trade date, a year later and today; after two years the grade is final", () => {
  const go = day => { const deal = trade(day, { a: 1, b: 2 }), year = Number(day.slice(0, 4)); return run(deal, Array.from({ length: 2027 - year }, (_, i) => league(year + i, { trades: i ? [] : [deal], players: { 1: ["a"], 2: ["b"] } })), { "2023-01-01": { a: 300, b: 300 } }); };
  const dates = day => { const { columns, final } = go(day); return [columns.map(column => column?.on.slice(0, 10) || "-").join(" "), final]; };
  assert.deepEqual(dates("2026-08-01"), ["2026-08-01 - 2026-12-31", false]);
  assert.deepEqual(dates("2025-12-05"), ["2025-12-05 - 2026-12-31", false], "a year later is this month");
  assert.deepEqual(dates("2025-08-01"), ["2025-08-01 2026-08-01 2026-12-31", false]);
  assert.deepEqual(dates("2024-02-29"), ["2024-02-29 2025-02-28 2026-02-28", true]);
  assert.deepEqual(dates("2024-08-01"), ["2024-08-01 2025-08-01 2026-08-01", true]);
});

test("the first six weeks have only the grade of the trade date, and the day of the next one", () => {
  const go = (day, more) => { const deal = trade(day, { a: 1, b: 2 }, [], { leg: 12 }); return run(deal, [league(2026, { trades: [deal], players: { 1: ["a"], 2: ["b"] }, scores: { a: 40 }, weeks: 16 })], { "2026-07-31": { a: 300, b: 300 } }, more); };
  const early = go("2026-11-20"), ready = go("2026-11-19");
  assert.deepEqual([letters(early), early.next, early.final, record.trend(early), record.latest(early).on], ["B+ - -", "2027-01-01", false, null, "2026-11-20"]);
  assert.deepEqual([ready.next, ready.columns[2].on, record.trend(ready)], [null, "2026-12-31", 1]);
  assert.ok(early.sides.me[0].at[2] === null && early.sides.me[0].at[0].points === 300);
  // I left before the six weeks were over: there will be no later grade.
  const gone = run(trade("2025-12-12", { a: 1, b: 2 }, [], { leg: 15 }), [league(2025, { players: { 1: ["a"], 2: ["b"] } })], { "2025-07-31": { a: 300, b: 300 } }, { left: true });
  assert.deepEqual([letters(gone), gone.next, gone.final], ["B - -", null, true]);
});

test("in a league I left the grade ends with my last season there", () => {
  const deal = trade("2025-08-01", { a: 1, b: 2 }), chain = [league(2025, { trades: [deal], players: { 1: ["a"], 2: ["b"] } })];
  const result = run(deal, chain, { "2025-07-31": { a: 300, b: 300 }, "2026-01-02": { a: 600, b: 300 }, "2026-06-01": { a: 1, b: 300 } }, { left: true });
  assert.deepEqual([result.columns[1], result.columns[2].on, result.final, result.columns[2].me], [null, "2026-01-05", true, 600]);
});

test("a title, 2nd or 3rd is one letter, when somebody I got started in those playoffs", () => {
  const bracket = [{ r: 1, t1: 1, t2: 4, w: 1, l: 4 }, { r: 2, p: 1, t1: 1, t2: 2, w: 1, l: 2 }, { r: 2, p: 3, t1: 3, t2: 4, w: 3, l: 4 }];
  const go = starts => { const deal = trade("2026-08-01", { a: 1, b: 2 }); return run(deal, [league(2026, { trades: [deal], players: { 1: ["a"], 2: ["b"] }, scores: { a: 11, b: 10 }, bracket, starts, weeks: 16 })], { "2026-07-31": { a: 300, b: 300 } }).columns[2]; };
  const won = go(() => true), sat = go((id, week) => id !== "a" || week < 15);
  assert.deepEqual([won.steps.title, won.places, won.letter, won.knockout.games], [1, [["1st", "2026"]], "B+", 2]);
  assert.deepEqual([sat.steps.title, sat.places], [0, []]);
});

test("the goal counts on the trade date: a better lineup for a team in the top half, a worse one while it builds", () => {
  // Points a game so far; the trade is made in Week 5.
  const scores = { a: 12, b: 9, c: 9, d: 9, x: 20 };
  const go = (mine, theirs, third, fourth, traded) => {
    const deal = trade("2026-10-07", { [mine]: 1, [theirs]: 2 }, [], { leg: 5 });
    const { goal, columns } = run(deal, [league(2026, { trades: [deal], players: { 1: [mine], 2: [theirs], 3: third, 4: fourth }, scores, traded, weeks: 16 })], { "2026-07-31": { a: 300, b: 300, d: 300 } });
    return [goal.rank, goal.win, goal.own, goal.lineup, columns[0].steps.goal];
  };
  assert.deepEqual(go("a", "b", ["c"], ["c"]), [2, true, true, 3, 1], "second of four, three points a week better");
  assert.deepEqual(go("b", "a", ["x"], ["c"]), [2, true, true, -3, 0], "worse, and it does not build");
  assert.deepEqual(go("b", "a", ["x"], ["x", "c"]), [3, false, true, -3, 1], "third of four: a worse lineup helps");
  assert.deepEqual(go("a", "b", ["x"], ["x", "c"]), [4, false, true, 3, 0]);
  assert.deepEqual(go("d", "b", ["x"], ["x", "c"]).slice(-2), [0, 0]);
  assert.deepEqual(go("b", "a", ["x"], ["x", "c"], [{ season: "2027", round: 1, roster_id: 1, owner_id: 3 }]), [3, false, false, -3, 0], "its own next 1st is gone");
});

// A finished bracket for teams 2 and 3; teams 1 and 4 missed the playoffs.
const BRACKET = [{ r: 1, m: 1, t1: 2, t2: 3, w: 2, l: 3, p: 1 }];

test("while a team builds, its own next 1st counts in Value and that season's points do not", () => {
  const deal = trade("2025-10-08", { d: 1, a: 2 }, [], { leg: 5 }), players = { 1: ["d"], 2: ["a"], 3: ["x"], 4: ["x", "c"] }, scores = { a: 12, c: 9, d: 9, x: 20 };
  const prices = { "2025-10-01": { a: 300, d: 300, "2026 R1": 200, "2026 R2": 100 } };
  const go = (first, second, inSeason) => (result => inSeason ? result.inSeason : result.columns[2])(run(deal, [league(2025, { trades: [deal], players, scores, bracket: BRACKET, wins: { 1: 4, 2: 10, 3: 9, 4: 5 }, max: { 1: 1000, 4: 1005, 2: 1500, 3: 1400 }, rivals: { 1: 1, 2: 2, 3: 1, 4: 2 }, ...first }), league(2026, { players, scores, weeks: 16, ...second })], prices));
  // With a instead of d the best possible score is 3 a week higher: no longer the first pick.
  const open = go({}, { drafts: [] });
  assert.deepEqual([open.own.season, open.own.at, open.own.was, open.own.sure], ["2026", 1, 2, false]);
  assert.ok(open.own.worth > 0);
  assert.deepEqual([open.me, open.them], [300 + open.own.worth, 300]);
  assert.deepEqual([open.points, open.steps.points], [[144, 192], 0], "only 2026, as 2025 was given up");
  assert.deepEqual([open.record.games, open.record.won, open.record.without], [23, 0, 14]);
  // Once that draft took place, the spot is the real one.
  const drafts = [{ id: "D", season: "2026", rounds: 4, status: "complete", start: time("2026-05-01"), last: time("2026-05-03"), slots: { 1: 4, 2: 1, 3: 3, 4: 2 }, picks: [{ round: 1, slot: 2, player: "b", by: 1 }] }];
  const done = go({}, { drafts });
  assert.deepEqual([done.own.at, done.own.was, done.own.sure], [2, 3, true]);
  // Ten more wins would have put this team into the playoffs: the last pick.
  assert.deepEqual(go({ rivals: { 1: 1, 2: 1, 3: 2, 4: 2 } }, { drafts: [] }).own.was, 4);
  // In the list of that season: wins and spots of that year alone.
  assert.deepEqual([go({}, {}, true).wins, go({}, {}, true).spots], [0, 1]);
  // Sold during the season: no gain. Sold after the regular season: the better spot was part of the price.
  const traded = [{ season: "2026", round: 1, roster_id: 1, owner_id: 4 }], sale = day => ({ traded, trades: [deal, { ...trade(day, {}, [{ ...pick(2026, 1, 1, 4), previous_owner_id: 1 }]), roster_ids: [1, 4] }] });
  assert.equal(go({ traded }, { drafts: [] }).own, undefined);
  assert.equal(go(sale("2025-11-05"), { drafts: [] }).own, undefined);
  assert.deepEqual([go(sale("2025-12-20"), { drafts: [] }).own.at, go(sale("2025-12-20"), { drafts: [] }).own.was], [1, 2]);
  assert.equal(go({}, { drafts: [{ ...drafts[0], picks: [{ ...drafts[0].picks[0], by: 4 }] }] }).own.at, 2, "sold the year after");
});

test("without the trade my old player comes back, also when they sent him on to another team, but not from waivers", () => {
  // b (30 a week) for a (10), and Week 1 to 4 on team 2, then on team 3, then nowhere.
  const deal = trade("2026-08-01", { a: 1, b: 2 }), season = league(2026, { trades: [deal], players: { 1: ["a"], 2: ["b"], 3: ["x"], 4: ["c"] }, scores: { a: 10, b: 30, x: 20, c: 5 }, weeks: 12, rivals: { 1: 1, 3: 1, 2: 2, 4: 2 } });
  for (let week = 5; week <= 12; week++) {
    const rows = season.replay.rowsOf(week), from = rows.find(row => row.roster_id === 2), to = rows.find(row => row.roster_id === 3);
    from.players = []; from.starters = []; from.players_points = {}; from.points = 0;
    if (week <= 8) { to.players = ["x", "b"]; to.players_points = { x: 20, b: 30 }; }
  }
  const { record: mine } = run(deal, [season], { "2026-07-31": { a: 300, b: 300 } }).columns[2];
  assert.deepEqual([mine.games, mine.won, mine.without], [12, 0, 8]);
});

test("a pick is priced as its round, then by its place, then as the player it became", () => {
  const sent = pick(2026, 1, 2, 1), deal = trade("2025-08-01", { b: 2 }, [sent]);
  const draft = { id: "D", season: "2026", rounds: 4, status: "complete", start: time("2026-05-01"), last: time("2026-05-03"), slots: { 1: 4, 2: 3, 3: 2, 4: 1 }, picks: [{ round: 1, slot: 3, player: "x", by: 1 }] };
  const chain = [league(2025, { trades: [deal], players: { 2: ["b"] }, bracket: [{ ...BRACKET[0], t1: 1, w: 1 }], wins: { 1: 8, 2: 4, 3: 9, 4: 3 }, max: { 1: 1500, 2: 1100, 3: 1400, 4: 1000 } }), league(2026, { drafts: [draft], players: { 1: ["x"], 2: ["b"] }, weeks: 16 })];
  const [piece] = run(deal, chain, { "2025-07-01": { b: 200, "2026 R1": 200 }, "2026-07-01": { b: 200, x: 350, "2026 R1": 10 } }).sides.me;
  assert.deepEqual([piece.at[0].points, piece.at[0].spot], [200, null]);
  assert.deepEqual([piece.at[2].id, piece.at[2].slot, piece.at[2].points], ["x", 3, 350]);
  // Before that draft: by the results of the season before, more for an early spot.
  const waiting = [chain[0], league(2026, { drafts: [{ ...draft, status: "pre_draft", picks: [], slots: {} }], weeks: 0, players: { 2: ["b"] } })];
  const early = run(deal, waiting, { "2025-07-01": { b: 200, "2026 R1": 200 } }, { today: { on: "2026-03-01", season: 2025 } }).sides.me[0].at[2];
  assert.deepEqual([early.spot, early.id], [{ slot: 2, sure: false }, undefined]);
  assert.ok(early.points > 200);
  // The spot the rest of the app shows goes first.
  const shown = run(deal, waiting, { "2025-07-01": { b: 200, "2026 R1": 200 } }, { today: { on: "2026-03-01", season: 2025, spots: new Map([["2026|1|2", { slot: 1, sure: true }]]) } }).sides.me[0].at[2];
  assert.deepEqual(shown.spot, { slot: 1, sure: true });
  assert.ok(shown.points > early.points);
});

test("a pick traded during the playoffs has the spot that the standings of that day gave it", () => {
  const go = day => {
    const deal = trade(day, { b: 2 }, [pick(2027, 1, 2, 1)], { leg: 14 });
    // Team 2 has the second best record, and won the title later.
    return run(deal, [league(2026, { trades: [deal], players: { 2: ["b"] }, drafts: [], bracket: [{ r: 1, t1: 1, t2: 2, w: 2, l: 1, p: 1 }] })], { "2026-07-31": { b: 200, "2027 R1": 300 } }).sides.me[0].at[0];
  };
  const during = go("2026-12-20"), before = go("2026-12-10");
  assert.deepEqual([during.spot, before.spot], [{ slot: 3, sure: false }, null]);
  assert.equal(before.points, 300);
  assert.notEqual(during.points, 300);
});

test("traded again keeps that day's value, dropped is worth nothing", () => {
  const deal = trade("2025-08-01", { a: 1, b: 2 }), again = trade("2025-11-03", { a: 3 }, [], { roster_ids: [1, 3], drops: { a: 1 } });
  const days = { "2025-07-01": { a: 300, b: 300 }, "2025-11-01": { a: 500, b: 300 }, "2026-07-01": { a: 100, b: 300 } };
  const gone = run(deal, [league(2025, { trades: [deal, again], players: { 1: ["a"], 2: ["b"] } }), league(2026, { players: { 3: ["a"], 2: ["b"] }, weeks: 16 })], days).sides.me[0].at[2];
  assert.deepEqual([gone.points, gone.again], [500, "2025-11-03"]);
  const dropped = run(deal, [league(2025, { trades: [deal], players: { 1: ["a"], 2: ["b"] } }), league(2026, { players: { 2: ["b"] }, weeks: 16 })], days);
  assert.deepEqual([dropped.sides.me[0].at[2].points, dropped.sides.me[0].at[2].dropped, dropped.sides.them[0].at[2].points], [0, true, 300]);
});

test("without a price later he is worth nothing, without one on the trade date there is no grade", () => {
  const deal = trade("2023-08-01", { a: 1, b: 2 }), chain = [2023, 2024, 2025, 2026].map(year => league(year, { trades: year === 2023 ? [deal] : [], players: { 1: ["a"], 2: ["b"] } }));
  const older = file({ "2023-07-15": { a: 300, b: 300 }, "2024-08-01": { b: 300 }, "2025-04-01": { b: 300 } });
  const faded = run(deal, chain, { "2025-04-06": { b: 300 } }, { older });
  assert.deepEqual(faded.sides.me[0].at.map(at => at.points), [300, 0, 0]);
  const unknown = run(deal, chain, { "2025-04-06": { b: 300 } }, { older: file({ "2023-07-15": { b: 300 } }) });
  assert.deepEqual([unknown.why, unknown.final, unknown.sides.me[0].id, unknown.sides.them[0].id], ["price", true, "a", "b"]);
  // Kickers and defenses have no market, so they are worth nothing from the start.
  const kicker = trade("2026-08-01", { k: 1, b: 2 });
  assert.equal(run(kicker, [league(2026, { players: { 1: ["k"], 2: ["b"] } })], { "2026-07-01": { b: 20 } }).sides.me[0].at[0].points, 0);
});

test("trades without a grade say why", () => {
  const players = { 1: ["a"], 2: ["b"] }, days = { "2026-01-01": { a: 300, b: 300, q: 300, "2026 R1": 200, "2027 R1": 200 } };
  const why = (deal, more = {}) => run(deal, [league(2026, { trades: [deal], players, ...more })], days).why || "";
  const long = (status, last) => [{ id: "S", season: "2026", rounds: 25, status, start: time("2026-06-01"), last }], rookie = { id: "R", season: "2026", rounds: 4, status: "complete", start: time("2026-05-01"), last: time("2026-05-03"), slots: {}, picks: [] };
  assert.equal(why(trade("2026-05-20", { a: 1 }, [pick(2026, 1, 1, 2)]), { drafts: long("complete", time("2026-06-09")) }), "startup");
  assert.equal(why(trade("2026-06-05", { a: 1 }, [pick(2026, 1, 1, 2)]), { drafts: long("drafting", 0) }), "startup", "while that draft is going on");
  assert.equal(why(trade("2026-05-20", { a: 1 }, [pick(2027, 1, 1, 2)]), { drafts: long("complete", time("2026-06-09")) }), "", "next year's pick is a rookie pick");
  assert.equal(why(trade("2026-07-01", { a: 1 }, [pick(2026, 1, 1, 2)]), { drafts: [rookie] }), "late");
  assert.equal(why(trade("2026-04-01", { a: 1 }, [pick(2026, 1, 1, 2)]), { drafts: [rookie] }), "");
  assert.equal(why(trade("2026-04-01", { a: 1 }, [pick(2026, 1, 1, 2)]), { drafts: [{ ...rookie, status: "pre_draft", last: 0 }] }), "", "the rookie draft is still to come");
  assert.equal(why(trade("2026-08-01", { a: 1, b: 2 }, [], { roster_ids: [1, 2, 3] })), "teams");
  assert.equal(why(trade("2026-08-01", { a: 1 }, [], { waiver_budget: [{ sender: 1, receiver: 2, amount: 20 }] })), "money");
  assert.equal(why(trade("2026-08-01", { q: 1, b: 2 }), { slots: ["QB", "RB", "WR", "FLEX"] }), "quarterback");
  assert.equal(why(trade("2026-08-01", { q: 1, b: 2 }), { slots: ["QB", "SUPER_FLEX", "RB", "WR"] }), "");
  for (const reason of ["startup", "late", "teams", "money", "price", "quarterback"]) assert.ok(record.WHY[reason]);
});

test("starts, injured games and wins of a piece; an injured game is no missed start", () => {
  const deal = trade("2026-08-01", { a: 1, b: 2 }), letter = "AAIUOQBRAAAAAAAA";
  const scores = { a: 10, b: 5 }, chain = [league(2026, { trades: [deal], players: { 1: ["a"], 2: ["b"] }, scores, letters: { a: letter }, starts: (id, week) => id !== "a" || week < 3 || week > 9, weeks: 14 })];
  const { use } = run(deal, chain, { "2026-07-01": { a: 300, b: 300 } }).sides.me[0];
  // Weeks 3, 4 and 5 injured, 6 questionable and played, 7 bye, 8 suspended, 9 on the bench.
  assert.deepEqual(use[2], { games: 13, healthy: 9, out: 3, starts: 7, points: 70, wins: 7 });
});

test("prices: the nearest old day, the newest one before a date, and a round shared among its spots", () => {
  const book = record.prices(file({ "2025-04-06": { a: 100, "2026 R1 early": 300, "2026 R1 mid": 200, "2026 R1 late": 100 }, "2025-04-13": { a: 120 } }), file({ "2022-12-15": { a: 50 }, "2023-02-01": { a: 80, "2023 R1": 240 } }), CURVE);
  const points = (id, on) => { const value = book.of(id, on); return value === null ? null : above(value, 105); };
  assert.deepEqual([points("a", "2025-04-12"), points("a", "2026-01-01"), points("a", "2023-01-01"), points("a", "2023-01-20"), points("a", "2024-01-01"), points("b", "2025-04-12")], [100, 120, 50, 80, null, null]);
  assert.equal(above(Math.round(book.round("2026", 1, "2025-04-08")), 105), 198);
  const slots = Array.from({ length: 12 }, (_, i) => book.spot("2023", 1, i + 1, "2023-02-01"));
  assert.ok(slots.every((value, i) => !i || value < slots[i - 1]));
  assert.ok(Math.abs(slots.reduce((a, b) => a + b) / 12 - book.round("2023", 1, "2023-02-01")) < 1);
  assert.deepEqual([book.round("2023", 4, "2023-02-01"), book.round("2023", 3, "2023-02-01"), book.spot("2023", 5, 2, "2023-02-01")], [0, null, 0]);
});

test("better, the same or worse than on the trade date", () => {
  const deal = trade("2026-08-01", { a: 1, b: 2 }), chain = [league(2026, { trades: [deal], players: { 1: ["a"], 2: ["b"] } })];
  const trend = (mine, theirs) => record.trend(run(deal, chain, { "2026-07-31": { a: 300, b: 300 }, "2026-12-30": { a: mine, b: theirs } }));
  assert.deepEqual([trend(500, 300), trend(300, 300), trend(300, 500)], [1, 0, -1]);
});
