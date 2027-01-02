"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { create, packWeek, openWeek } = require("./trade_record_store.js");

// A browser's storage, and Sleeper: answers by path, with a list of what was asked.
function shelf(content = {}) {
  const box = new Map(Object.entries(content));
  return { box, get: async key => box.has(key) ? JSON.parse(box.get(key)) : null, put: async (key, value) => { box.set(key, JSON.stringify(value)); } };
}
function sleeper(answers) {
  const asked = [];
  const read = async path => { asked.push(path); const value = answers[path]; if (value === undefined || value instanceof Error) throw value || new Error(`404 ${path}`); return structuredClone(value); };
  return { asked, read, answers };
}
const settle = () => new Promise(done => setTimeout(done, 560));
const trade = (id, more = {}) => ({ type: "trade", status: "complete", transaction_id: id, created: 5, status_updated: 6, creator: "u1", leg: 1, roster_ids: [1, 2], adds: { a: 1 }, drops: { a: 2 },
  draft_picks: [{ season: 2026, round: 1, roster_id: 1, owner_id: 2, previous_owner_id: 1, league_id: null }], waiver_budget: [], consenter_ids: [1, 2], metadata: { notes: "private" }, ...more });

test("a week comes back as it was sent, shorter in between", () => {
  const rows = [{ roster_id: 1, matchup_id: 2, points: 20.5, players: ["a", "b", "c"], starters: ["a", "0"], players_points: { a: 20.5, b: 0 }, custom_points: null }, { roster_id: 2, matchup_id: null, points: 0, players: null, starters: null, players_points: null }];
  assert.deepEqual(openWeek(packWeek(rows)), [
    { roster_id: 1, matchup_id: 2, points: 20.5, players: ["a", "b", "c"], starters: ["a", "0"], players_points: { a: 20.5, b: 0 } },
    { roster_id: 2, matchup_id: null, points: 0, players: null, starters: null, players_points: {} }]);
  assert.throws(() => packWeek(null));
});

test("only finished trades are kept, without messages", async () => {
  const { read } = sleeper({ "league/L/transactions/1": [trade("t1"), trade("t2", { status: "failed" }), trade("t3", { type: "waiver" }), { type: "trade", status: "complete" }] });
  const [only, ...rest] = await create({ read, saved: shelf() }).weekTrades("L", 1, true);
  assert.equal(rest.length, 0);
  assert.deepEqual([only.transaction_id, only.draft_picks[0], "metadata" in only, "consenter_ids" in only], ["t1", { season: "2026", round: 1, roster_id: 1, owner_id: 2, previous_owner_id: 1 }, false, false]);
});

test("what is over is read once per browser, a running week once per visit", async () => {
  const saved = shelf(), answers = Object.fromEntries([1, 2, 3, 4, 5].map(week => [`league/L/transactions/${week}`, [trade(`t${week}`)]])), first = sleeper(answers);
  const store = create({ read: first.read, saved });
  assert.equal((await store.trades("L", { last: 5 })).length, 5);
  await store.trades("L", { last: 5 });
  assert.equal(first.asked.length, 5, "the second time from memory");
  await settle();
  // The latest week and the one before it can still change.
  assert.deepEqual(Object.keys(JSON.parse(saved.box.get("trades/L"))), ["1", "2", "3"]);
  const second = sleeper(answers);
  await create({ read: second.read, saved }).trades("L", { last: 5 });
  assert.deepEqual(second.asked, ["league/L/transactions/4", "league/L/transactions/5"]);
  // Opened again after a while: forget() asks for the running weeks once more.
  store.forget();
  await store.trades("L", { last: 5 });
  assert.equal(first.asked.length, 7);
});

test("a season that is over keeps all of its weeks", async () => {
  const saved = shelf(), answers = Object.fromEntries(Array.from({ length: 18 }, (_, i) => [`league/L/transactions/${i + 1}`, []])), one = sleeper(answers), two = sleeper({});
  await create({ read: one.read, saved }).trades("L", { over: true });
  await settle();
  assert.deepEqual([one.asked.length, await create({ read: two.read, saved }).trades("L", { over: true }), two.asked.length], [18, [], 0]);
});

test("lineups: a week whose points can still change is not kept", async () => {
  const saved = shelf(), row = [{ roster_id: 1, matchup_id: 1, points: 3, players: ["a"], starters: ["a"], players_points: { a: 3 } }], { read } = sleeper({ "league/L/matchups/1": row, "league/L/matchups/2": row });
  const weeks = await create({ read, saved }).weeks("L", 2, week => week < 2);
  await settle();
  assert.deepEqual([weeks[2][0].players_points, Object.keys(JSON.parse(saved.box.get("weeks/L")))], [{ a: 3 }, ["1"]]);
});

test("a failed answer is not kept and is asked again", async () => {
  const saved = shelf(), service = sleeper({ "league/L/transactions/1": new Error("500") }), store = create({ read: service.read, saved });
  await assert.rejects(store.weekTrades("L", 1, true));
  service.answers["league/L/transactions/1"] = { error: "busy" };
  await assert.rejects(store.weekTrades("L", 1, true), /No list of trades/);
  service.answers["league/L/transactions/1"] = [trade("t1")];
  assert.equal((await store.weekTrades("L", 1, true)).length, 1);
  assert.equal(service.asked.length, 3);
});

test("the same question at the same time is asked once", async () => {
  const service = sleeper({ "user/1/leagues/nfl/2025": [{ league_id: 9, name: "A", season: 2025, status: "complete", extra: 1 }] }), store = create({ read: service.read, saved: shelf() });
  const [a, b] = await Promise.all([store.leagues("1", 2025), store.leagues("1", 2025)]);
  assert.equal(a, b);
  assert.deepEqual([service.asked.length, a[0].league_id, a[0].season, "extra" in a[0]], [1, "9", "2025", false]);
});

test("a finished season: rosters, bracket, picks and the rookie draft with its picks", async () => {
  const draft = (draft_id, rounds, status, start_time) => ({ draft_id, season: "2025", status, start_time, last_picked: start_time + 9, settings: { rounds } });
  const answers = { "league/L/rosters": [{ roster_id: 1, owner_id: "u1", players: null, settings: { wins: 3 }, metadata: {} }], "league/L/winners_bracket": null, "league/L/traded_picks": [{ season: 2026, round: 1, roster_id: 1, owner_id: 2, previous_owner_id: 1 }],
    "league/L/drafts": [draft("late", 3, "complete", 50), draft("rookie", 4, "complete", 20), draft("startup", 25, "complete", 1)],
    "draft/rookie": { slot_to_roster_id: { 1: 2 } }, "draft/rookie/picks": [{ round: 1, draft_slot: 1, player_id: 77, roster_id: 2, metadata: { first_name: "A" } }] };
  const service = sleeper(answers), saved = shelf(), core = await create({ read: service.read, saved }).core("L");
  assert.deepEqual(core.rosters, [{ roster_id: 1, owner_id: "u1", co_owners: null, players: [], settings: { wins: 3 } }]);
  assert.deepEqual([core.bracket, core.traded], [[], [{ season: "2026", round: 1, roster_id: 1, owner_id: 2 }]]);
  const rookie = core.drafts.find(one => one.id === "rookie");
  assert.deepEqual([rookie.slots, rookie.picks, core.drafts.find(one => one.id === "startup").picks], [{ 1: 2 }, [{ round: 1, slot: 1, player: "77", by: 2 }], undefined]);
  const again = sleeper({});
  assert.deepEqual([await create({ read: again.read, saved }).core("L"), again.asked], [core, []]);
  // Without the rosters there is nothing to keep.
  await assert.rejects(create({ read: sleeper({ ...answers, "league/L/rosters": null }).read, saved: shelf() }).core("L"));
});

test("season averages from three games on, and nothing kept when there are none", async () => {
  const { read } = sleeper({ "stats/nfl/regular/2024": { a: { gp: 4, pts_ppr: 50 }, b: { gp: 2, pts_ppr: 40 }, c: { gp: 3 } }, "stats/nfl/regular/2025": {} }), saved = shelf(), store = create({ read, saved });
  assert.deepEqual(await store.averages(2024), { a: 12.5, c: 0 });
  await assert.rejects(store.averages(2025));
  assert.equal(saved.box.has("averages/2025"), false);
});

test("results are kept per user and league season", async () => {
  const saved = shelf(), store = create({ read: sleeper({}).read, saved });
  await store.keepResults("L", "u1", { sign: "x", list: [] });
  assert.deepEqual([await store.results("L", "u1"), await store.results("L", "u2")], [{ sign: "x", list: [] }, null]);
});

test("Chopped: teams and people of a past season once per browser, and every move in one list", async () => {
  const answers = { "league/L/rosters": [{ roster_id: 1, owner_id: "u1", players: ["a"], settings: { eliminated: 3 }, metadata: {} }], "league/L/users": [{ user_id: 7, display_name: "Ann", is_owner: true, avatar: "x" }, { user_id: 8, username: "bob", is_owner: null }],
    "league/L/transactions/1": [1], "league/L/transactions/2": [2], "league/L/transactions/3": [3], "league/L/transactions/4": [4] };
  const saved = shelf(), first = sleeper(answers), store = create({ read: first.read, saved }), slim = rows => rows.map(row => row * 10);
  assert.deepEqual(await store.teams("L"), [{ roster_id: 1, owner_id: "u1", co_owners: null, players: ["a"], settings: { eliminated: 3 } }]);
  assert.deepEqual(await store.people("L", true), { 7: { name: "Ann", runs: true }, 8: { name: "bob", runs: false } });
  assert.deepEqual(await store.moves("L", 4, false, slim), [10, 20, 30, 40]);
  await settle();
  assert.deepEqual(Object.keys(JSON.parse(saved.box.get("moves/L"))), ["1", "2"], "the last two weeks can still change");
  const second = sleeper(answers), again = create({ read: second.read, saved });
  await Promise.all([again.teams("L"), again.people("L", true), again.moves("L", 4, true, slim)]);
  assert.deepEqual(second.asked, ["league/L/transactions/3", "league/L/transactions/4"]);
  // The people of a running league can change their names.
  await again.people("R", false).catch(() => {});
  assert.equal(saved.box.has("people/R"), false);
});
