const test = require("node:test");
const assert = require("node:assert/strict");

const P = require("./playoff_status.js");

const settings = { type: 2, playoff_week_start: 15, playoff_round_type: 0, playoff_teams: 6, playoff_type: 1, playoff_seed_type: 0 };
const league = { league_id: "L1", name: "Test League", settings };

// Real Sleeper bracket shapes (roster ids only), captured 2026-12-15.
// 6-team fixed bracket with a commissioner edit: the 6th seed (roster 3)
// was placed by a most-points rule, not by record.
function sixTeamFixed() {
  return [
    { m: 1, r: 1, l: null, w: null, t1: 12, t2: 11 },
    { m: 2, r: 1, l: null, w: null, t1: 3, t2: 8, t1_original: 7 },
    { m: 3, r: 2, l: null, w: null, t1: 1, t2: null, t2_from: { w: 1 } },
    { m: 4, r: 2, l: null, w: null, t1: 9, t2: null, t2_from: { w: 2 } },
    { m: 5, p: 5, r: 2, l: null, w: null, t1: null, t2: null, t2_from: { l: 2 }, t1_from: { l: 1 } },
    { m: 6, p: 1, r: 3, l: null, w: null, t1: null, t2: null, t2_from: { w: 4 }, t1_from: { w: 3 } },
    { m: 7, p: 3, r: 3, l: null, w: null, t1: null, t2: null, t2_from: { l: 4 }, t1_from: { l: 3 } }
  ];
}
// 6-team re-seeded bracket (playoff_seed_type 1): round-two slots have no feed.
const sixTeamReseed = [
  { m: 1, r: 1, l: null, w: null, t1: 7, t2: 12 },
  { m: 2, r: 1, l: null, w: null, t1: 6, t2: 1 },
  { m: 3, r: 2, l: null, w: null, t1: 10, t2: null },
  { m: 4, r: 2, l: null, w: null, t1: 2, t2: null },
  { p: 5, m: 5, r: 2, l: null, w: null, t1: null, t2: null },
  { p: 1, m: 6, r: 3, l: null, w: null, t1: null, t2: null, t2_from: { w: 4 }, t1_from: { w: 3 } },
  { p: 3, m: 7, r: 3, l: null, w: null, t1: null, t2: null, t2_from: { l: 4 }, t1_from: { l: 3 } }
];
// 5-team bracket: seeds 2 and 3 meet in round two, so both skip round one.
const fiveTeam = [
  { m: 1, r: 1, l: null, w: null, t1: 6, t2: 3, t2_original: 4 },
  { m: 2, r: 2, l: null, w: null, t1: 7, t2: null, t2_from: { w: 1 } },
  { m: 3, r: 2, l: null, w: null, t1: 8, t2: 1 },
  { m: 4, p: 1, r: 3, l: null, w: null, t1: null, t2: null, t2_from: { w: 3 }, t1_from: { w: 2 } },
  { m: 5, p: 3, r: 3, l: null, w: null, t1: null, t2: null, t2_from: { l: 3 }, t1_from: { l: 2 } }
];
// Consolation (playoff_type 1): best non-playoff teams (10, 4) get byes.
const consolation = [
  { m: 1, r: 1, l: null, w: null, t1: 2, t2: 6 },
  { m: 2, r: 1, l: null, w: null, t1: 5, t2: 4 },
  { m: 3, r: 2, l: null, w: null, t1: 7, t2: null, t2_from: { w: 1 } },
  { m: 4, r: 2, l: null, w: null, t1: 10, t2: null, t2_from: { w: 2 } },
  { m: 5, p: 5, r: 2, l: null, w: null, t1: null, t2: null, t2_from: { l: 2 }, t1_from: { l: 1 } },
  { m: 6, p: 1, r: 3, l: null, w: null, t1: null, t2: null, t2_from: { w: 4 }, t1_from: { w: 3 } },
  { m: 7, p: 3, r: 3, l: null, w: null, t1: null, t2: null, t2_from: { l: 4 }, t1_from: { l: 3 } }
];

function weekTwoFixed() {
  const b = sixTeamFixed();
  Object.assign(b[0], { w: 12, l: 11 });
  Object.assign(b[1], { w: 3, l: 8 });
  b[2].t2 = 12;
  b[3].t2 = 3;
  Object.assign(b[4], { t1: 11, t2: 8 });
  return b;
}

function run(me, week, winners = sixTeamFixed(), extra = {}) {
  return P.classify({
    league: { ...league, ...extra.league },
    rosters: [],
    myRoster: { roster_id: me },
    winners,
    losers: extra.losers || consolation,
    week,
    bracketError: extra.bracketError
  });
}

test("before playoff_week_start every league is regular season", () => {
  const r = run(3, 14, []);
  assert.equal(r.status, "regular");
  assert.match(r.detail, /week 15/);
});

test("seed comes from Sleeper's bracket slot, not standings", () => {
  const r = run(3, 15);
  assert.equal(r.status, "championship");
  assert.equal(r.seed, 6);
  assert.equal(r.seedVerified, true);
  assert.equal(r.opponentSeed, 3);
  assert.equal(r.roundName, "First round");
  assert.equal(r.detail, "First round vs #3 seed");
  assert.equal(run(12, 15).seed, 4);
  assert.equal(run(11, 15).seed, 5);
});

test("top seeds without a round-one game are first-round byes (fixed and re-seeded)", () => {
  const fixed = run(1, 15);
  assert.equal(fixed.status, "bye");
  assert.equal(fixed.seed, 1);
  assert.match(fixed.detail, /semifinal week 16/);
  const reseed = run(2, 15, sixTeamReseed);
  assert.equal(reseed.status, "bye");
  assert.equal(reseed.seed, 2);
  assert.equal(run(1, 15, sixTeamReseed).seed, 3);
  assert.equal(run(6, 15, sixTeamReseed).seed, 6);
});

test("5-team bracket: seeds 2 and 3 have a round-one bye", () => {
  assert.equal(run(7, 15, fiveTeam).seed, 1);
  const two = run(8, 15, fiveTeam), three = run(1, 15, fiveTeam);
  assert.deepEqual([two.status, two.seed, three.status, three.seed], ["bye", 2, "bye", 3]);
  assert.equal(run(3, 15, fiveTeam).seed, 5);
});

test("losers bracket is named by playoff_type: consolation or toilet bowl", () => {
  const c = run(2, 15);
  assert.equal(c.status, "consolation");
  assert.equal(c.shortLabel, "Consolation");
  assert.equal(c.detail, "Consolation first round vs opponent");
  const bye = run(10, 15);
  assert.equal(bye.status, "consolation");
  assert.equal(bye.detail, "Consolation · bye this week");
  const t = run(2, 15, sixTeamFixed(), { league: { settings: { ...settings, playoff_type: 0 } } });
  assert.equal(t.shortLabel, "Toilet bowl");
  assert.equal(t.detail, "Toilet bowl first round vs opponent");
  assert.equal(P.losersBracketName({}), "Losers bracket");
  const out = run(4, 15, sixTeamFixed(), { losers: [] });
  assert.equal(out.status, "eliminated");
  assert.equal(out.detail, "Missed the playoffs");
});

test("after round one: bye team plays the semifinal; round-one losers play the 5th-place game in the championship bracket", () => {
  const b = weekTwoFixed();
  const bye = run(9, 16, b);
  assert.equal(bye.status, "championship");
  assert.equal(bye.roundName, "Semifinal");
  assert.equal(bye.opponentSeed, 6);
  assert.equal(bye.hadBye, true);
  const loser = run(8, 16, b);
  assert.equal(loser.status, "championship");
  assert.equal(loser.titleAlive, false);
  assert.equal(loser.roundName, "5th-place game");
  assert.equal(loser.seed, 3);
});

test("week 17 semifinal loser plays the 3rd-place game", () => {
  const b = weekTwoFixed();
  Object.assign(b[2], { w: 1, l: 12 });
  Object.assign(b[3], { w: 3, l: 9 });
  Object.assign(b[5], { t1: 1, t2: 3 });
  Object.assign(b[6], { t1: 12, t2: 9 });
  assert.equal(run(9, 17, b).roundName, "3rd-place game");
  assert.equal(run(3, 17, b).roundName, "Championship");
});

test("title-alive team whose next slot is not filled yet stays in the championship bracket", () => {
  const b = sixTeamFixed();
  Object.assign(b[0], { w: 12, l: 11 });
  const r = run(12, 16, b);
  assert.equal(r.status, "championship");
  assert.match(r.detail, /opponent pending/);
});

test("placement-game loser with no games left is eliminated; champion is done", () => {
  const b = weekTwoFixed();
  Object.assign(b[4], { w: 8, l: 11 });
  assert.equal(run(11, 17, b, { losers: [] }).status, "eliminated");
  Object.assign(b[2], { w: 1, l: 12 });
  Object.assign(b[3], { w: 9, l: 3 });
  Object.assign(b[5], { t1: 1, t2: 9, w: 1, l: 9 });
  const done = run(1, 18, b);
  assert.equal(done.status, "eliminated");
  assert.equal(done.detail, "Champion");
});

test("missing bracket, failed request or missing week are unknown, never hidden", () => {
  assert.equal(run(3, 15, null).status, "unknown");
  assert.equal(run(3, 15, sixTeamFixed(), { bracketError: true }).status, "unknown");
  assert.equal(run(3, null).status, "unknown");
  const filter = { championship: false, bye: false, consolation: false, eliminated: false, regular: false };
  assert.equal(P.matchesFilter({ status: "unknown" }, filter), true);
  assert.equal(P.matchesFilter({ status: "not_applicable" }, filter), true);
  assert.equal(P.matchesFilter({ status: "championship" }, filter), false);
});

test("chopped leagues and leagues without my roster are not applicable", () => {
  assert.equal(run(3, 15, sixTeamFixed(), { league: { settings: { ...settings, type: 3 } } }).status, "not_applicable");
  assert.equal(P.classify({ league, rosters: [], myRoster: null, winners: [], week: 15 }).status, "not_applicable");
});

test("unconfirmed bracket sizes and unrecognised layouts never guess a seed", () => {
  const eight = [1, 2, 3, 4].map(m => ({ m, r: 1, t1: m, t2: 9 - m }));
  const r = run(1, 15, eight);
  assert.equal(r.seed, null);
  assert.match(r.seedReason, /8-team/);
  const odd = sixTeamFixed();
  odd[2].t2 = 4; // a team in a "filled later" slot that was never seeded
  assert.equal(run(3, 15, odd).seed, null);
});

test("leagues with playoff_week_start 0 and no bracket have no playoffs", () => {
  const r = run(3, 15, [], { league: { settings: { ...settings, playoff_week_start: 0 } } });
  assert.equal(r.status, "not_applicable");
});

test("two-week rounds map NFL weeks to rounds", () => {
  const s = P.roundSchedule({ playoff_week_start: 14, playoff_round_type: 2 }, 2);
  assert.deepEqual(P.roundForWeek(s, 15), { phase: "playoffs", round: 1 });
  assert.deepEqual(P.roundForWeek(s, 16), { phase: "playoffs", round: 2 });
  assert.deepEqual(P.roundForWeek(s, 18), { phase: "complete" });
  const f = P.roundSchedule({ playoff_week_start: 15, playoff_round_type: 1 }, 2);
  assert.deepEqual(P.roundForWeek(f, 17), { phase: "playoffs", round: 2 });
  assert.equal(P.roundSchedule({ playoff_week_start: 15, playoff_round_type: 9 }, 2), null);
});

test("filter normalisation keeps defaults for missing or invalid keys", () => {
  assert.deepEqual(P.normalizeFilter(null), P.defaultFilter());
  const f = P.normalizeFilter({ bye: false, eliminated: "no" });
  assert.equal(f.bye, false);
  assert.equal(f.eliminated, true);
  // No tile for "Playoffs not started": an old saved false is ignored.
  assert.equal(P.normalizeFilter({ regular: false }).regular, true);
});

test("counts and standings order", () => {
  const list = [
    { status: "eliminated", seed: null, leagueName: "Z" },
    { status: "championship", seed: 5, leagueName: "B" },
    { status: "bye", seed: 2, leagueName: "C" },
    { status: "championship", seed: 3, leagueName: "A" }
  ];
  assert.deepEqual(list.sort(P.compareStandings).map(x => x.leagueName), ["C", "A", "B", "Z"]);
  const c = P.countByStatus(list);
  assert.equal(c.championship, 2);
  assert.equal(c.bye, 1);
  assert.equal(c.unknown, 0);
});

// PLAYOFF-FILTER.1: 5th-place box and results filled in from final scores.
const scored = (l, week) => ({ ...l, settings: { ...l.settings, last_scored_leg: week } });
const rows = points => Object.entries(points).map(([id, p]) => ({ roster_id: Number(id), points: p }));

test("5th-place leagues have their own box; 3rd-place and semifinal leagues stay with Title", () => {
  const b = weekTwoFixed();
  const semifinal = run(9, 16, b), fifth = run(8, 16, b);
  assert.equal(P.filterKey(semifinal), "championship");
  assert.equal(P.filterKey(fifth), "placement");
  assert.equal(fifth.place, 5);
  Object.assign(b[3], { w: 3, l: 9 });
  const third = run(9, 17, b);
  assert.equal(third.place, 3);
  assert.equal(P.filterKey(third), "championship");
  const off = { ...P.defaultFilter(), placement: false };
  assert.equal(P.matchesFilter(fifth, off), false);
  assert.equal(P.matchesFilter(semifinal, off), true);
  assert.equal(P.matchesFilter(third, off), true);
  assert.equal(P.matchesFilter(fifth, { ...P.defaultFilter(), championship: false, placement: true }), true);
  const counts = P.countByFilter([semifinal, fifth]);
  assert.deepEqual([counts.championship, counts.placement], [1, 1]);
  // Saved before the box existed: Title off keeps hiding them.
  assert.equal(P.normalizeFilter({ championship: false }).placement, false);
  assert.equal(P.normalizeFilter({ championship: true }).placement, true);
});

test("the 5th-place box replaces Bye once no league has a bye", () => {
  const roundOne = [run(12, 15, sixTeamFixed()), run(9, 15, sixTeamFixed())];
  assert.deepEqual(P.visibleTiles(roundOne), { placement: false, bye: true });
  const b = weekTwoFixed();
  assert.deepEqual(P.visibleTiles([run(9, 16, b)]), { placement: true, bye: false });
  // A league on a later calendar still has a bye: both show.
  assert.deepEqual(P.visibleTiles([run(8, 16, b), roundOne[1]]), { placement: true, bye: true });
  assert.deepEqual(P.visibleTiles([]), { placement: false, bye: true });
});

test("finished rounds are filled in from final scores until Sleeper posts them", () => {
  const b = sixTeamFixed();
  assert.deepEqual(P.weeksToScore(scored(league, 15), b, 16), [15]);
  assert.deepEqual(P.weeksToScore(scored(league, 15), b, 15), []);
  assert.deepEqual(P.weeksToScore(scored(league, 14), b, 16), [], "week 15 is not final yet");
  assert.deepEqual(P.weeksToScore(league, b, 16), [], "final week unknown");
  assert.deepEqual(P.weeksToScore(scored(league, 15), weekTwoFixed(), 16), [], "Sleeper already posted");
  const records = { 15: rows({ 12: 120.5, 11: 99, 3: 130, 8: 129.98 }) };
  const filled = P.fillBracket(scored(league, 15), b, records, 16);
  assert.equal(b[0].w, null, "input is not changed");
  assert.equal(run(9, 16, filled).opponentRosterId, "3");
  assert.equal(P.filterKey(run(8, 16, filled)), "placement");
  assert.equal(run(8, 16, filled).opponentRosterId, "11");
  // Commissioner override wins; Sleeper's posted result is never replaced.
  const custom = { 15: records[15].map(r => r.roster_id === 8 ? { ...r, custom_points: 140 } : r) };
  assert.equal(P.fillBracket(scored(league, 15), b, custom, 16)[1].w, 8);
  assert.equal(P.fillBracket(scored(league, 15), weekTwoFixed(), custom, 16)[1].w, 3);
});

test("re-seeded brackets pair seed 1 with the lowest seed left", () => {
  const filled = P.fillBracket(scored(league, 15), sixTeamReseed, { 15: rows({ 7: 90, 12: 100, 6: 80, 1: 100 }) }, 16);
  // Slots: 7=#4, 12=#5, 6=#6, 1=#3. Seeds 5 and 3 advance: #1 v #5, #2 v #3.
  assert.deepEqual([filled[2].t2, filled[3].t2], [12, 1]);
  assert.deepEqual([filled[4].t1, filled[4].t2], [7, 6]);
  assert.equal(P.filterKey(run(6, 16, filled)), "placement");
});

test("ties and missing scores stay undecided", async () => {
  const lg = scored(league, 15);
  const tie = P.fillBracket(lg, sixTeamFixed(), { 15: rows({ 12: 100, 11: 100, 3: 90, 8: 80 }) }, 16);
  assert.equal(tie[0].w, null);
  assert.equal(tie[1].w, 3);
  assert.equal(run(11, 16, tie).status, "championship");
  // No feeds: one undecided game leaves the whole re-seeded round to Sleeper.
  assert.deepEqual(P.fillBracket(lg, sixTeamReseed, { 15: rows({ 7: 90, 12: 90, 6: 80, 1: 100 }) }, 16), sixTeamReseed);
  const failed = await P.resolveBracket(lg, sixTeamFixed(), 16, async () => { throw new Error("offline"); });
  assert.equal(failed[0].w, null);
  const asked = [];
  await P.resolveBracket(lg, sixTeamFixed(), 16, async w => { asked.push(w); return []; });
  assert.deepEqual(asked, [15]);
});

test("GameDay filterLeagues regroups exposure for kept leagues only", () => {
  const S = require("./nfl_gameday_starters.js");
  const lA = { league_id: "A", name: "Alive" }, lB = { league_id: "B", name: "Out" };
  const m = id => ({ roster_id: 1, starters: [id], players: [id], players_points: {} });
  const result = {
    directory: { p1: { team: "MIN", full_name: "One", position: "WR" }, p2: { team: "MIN", full_name: "Two", position: "RB" } },
    entries: [{ league: lA, match: m("p1"), roster: { players: ["p1"] } }, { league: lB, match: m("p2"), roster: { players: ["p2"] } }],
    opponentEntries: [{ league: lB, match: m("p1"), opponent: "x" }]
  };
  const kept = S.filterLeagues(result, id => id === "A");
  assert.equal(kept.hiddenLeagues, 1);
  assert.deepEqual(kept.players.map(p => p.id), ["p1"]);
  assert.equal(kept.opponents.length, 0);
  assert.equal(result.entries.length, 2);
});

test("saved filter is read from storage and detects an active filter", () => {
  const store = { v: null, getItem() { return this.v; } };
  assert.equal(P.isFiltering(P.readSavedFilter(store)), false);
  store.v = JSON.stringify({ eliminated: false });
  assert.equal(P.isFiltering(P.readSavedFilter(store)), true);
  store.v = "{bad";
  assert.deepEqual(P.readSavedFilter(store), P.defaultFilter());
});

test("badge words match the short labels on the filter tiles", () => {
  const html = require("node:fs").readFileSync(require("node:path").join(__dirname, "index.html"), "utf8");
  for (const [key, label] of Object.entries(P.TILE_LABELS)) {
    const tile = html.split(`data-status="${key}"`)[1].split("</button>")[0];
    const text = tile.match(/playoff-tile-short">([^<]+)/)?.[1] || tile.match(/playoff-tile-label">([^<]+)/)[1];
    assert.equal(text, label, key);
  }
});

// TITLE-GAMES.1
function finalsWeek() {
  const b = weekTwoFixed();
  Object.assign(b[2], { w: 1, l: 12 });
  Object.assign(b[3], { w: 3, l: 9 });
  Object.assign(b[4], { w: 11, l: 8 });
  Object.assign(b[5], { t1: 1, t2: 3 });
  Object.assign(b[6], { t1: 12, t2: 9 });
  return b;
}

test("playing for 1st or 3rd only in the week of that game", () => {
  assert.deepEqual([1, 3, 12, 9, 11].map(id => run(id, 17, finalsWeek()).playingFor), [1, 1, 3, 3, null]);
  // Semifinals and first round: nobody yet, 5th place never.
  assert.deepEqual([1, 9, 12, 11].map(id => run(id, 16, weekTwoFixed()).playingFor), [null, null, null, null]);
  assert.deepEqual([1, 12].map(id => run(id, 15).playingFor), [null, null]);
  assert.equal(run(1, 14).playingFor, null);
  assert.equal(run(1, 17, null, { bracketError: true }).playingFor, null);
});

test("a decided game is no longer played for", () => {
  const b = finalsWeek();
  Object.assign(b[5], { w: 1, l: 3 });
  Object.assign(b[6], { w: 9, l: 12 });
  assert.deepEqual([1, 3, 9, 12].map(id => run(id, 17, b).playingFor), [null, null, null, null]);
});

test("a finalist whose opponent is not known yet still plays for 1st, a semifinal loser for 3rd", () => {
  const b = finalsWeek();
  Object.assign(b[5], { t1: null, t2: null });
  Object.assign(b[6], { t1: null, t2: null });
  assert.deepEqual([1, 12].map(id => run(id, 17, b).playingFor), [1, 3]);
  // The semifinal itself is undecided: not a finalist as far as anyone knows.
  Object.assign(b[2], { w: null, l: null });
  assert.equal(run(1, 17, b).playingFor, null);
});

test("a two-week final counts in both weeks", () => {
  const extra = { league: { settings: { ...settings, playoff_round_type: 1 } } };
  assert.deepEqual([17, 18].map(week => run(3, week, finalsWeek(), extra).playingFor), [1, 1]);
});

test("games are listed by what they are for, once finals are played", () => {
  const rows = [["a", 9], ["b", 1], ["c", 11], ["d", 3]].map(([leagueName, id]) => ({ leagueName, ...run(id, 17, finalsWeek()) }));
  rows.push({ leagueName: "e", ...run(1, 16, weekTwoFixed()) }, { leagueName: "f", status: "consolation" });
  const names = list => P.groupGames(list).map(group => [group.label, group.rows.map(row => row.leagueName).join("")]);
  // c finished its 5th-place game a week ago; My Teams lists it with the eliminated leagues.
  assert.equal(rows[2].status, "eliminated");
  assert.deepEqual(names(rows.filter(row => row.status !== "eliminated")),
    [["Championship games", "bd"], ["3rd-place game", "a"], ["Title bracket", "e"], ["Consolation", "f"]]);
  // Before finals: one list, no headings.
  assert.deepEqual(names([rows[4], rows[5]]), [["", "ef"]]);
  assert.deepEqual(P.groupGames([]), []);
});
