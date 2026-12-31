const test = require("node:test");
const assert = require("node:assert/strict");

const P = require("./portfolio_picks.js");

// 12 teams, 6-team playoffs. Roster i has (13 - i) wins, so standings
// place = roster id; Max PF rises with the id except where set.
function rosters(maxPf = {}) {
  return Array.from({ length: 12 }, (_, i) => ({
    roster_id: i + 1,
    owner_id: `u${i + 1}`,
    settings: { wins: 13 - (i + 1), losses: i + 1, ties: 0, fpts: 1500 - i, ppts: maxPf[i + 1] ?? 1600 + i * 10 }
  }));
}
const league = (status, extra = {}) => ({
  league_id: "L", season: "2026", status,
  settings: { type: 2, draft_rounds: 4, playoff_teams: 6, playoff_week_start: 15, ...extra }
});
const slot = (rows, season, round, from) =>
  rows.find(r => r.season === season && r.round === round && r.originalRosterId === from);

test("owned picks: own picks unless traded away, plus picks traded in", () => {
  const traded = [
    { season: "2027", round: 1, roster_id: 12, owner_id: 1 },
    { season: "2027", round: 3, roster_id: 1, owner_id: 6 },
    { season: "2028", round: 2, roster_id: 4, owner_id: 9 },
    { season: "2029", round: 1, roster_id: 5, owner_id: 1 }
  ];
  const picks = P.ownedPicks({ rosters: rosters(), traded, rounds: 4, seasons: [2027, 2028], myRosterId: 1 });
  assert.deepEqual(picks.map(p => `${p.season}-${p.round}-${p.originalRosterId}`),
    ["2027-1-1", "2027-1-12", "2027-2-1", "2027-4-1", "2028-1-1", "2028-2-1", "2028-3-1", "2028-4-1"]);
});

test("regular season: 1st-4th by place, 5th-8th a range to Max PF, the rest by Max PF", () => {
  // Roster 9 has the lowest Max PF of the non-playoff group.
  const list = rosters({ 9: 1000, 7: 1550 });
  const ranges = P.placeRanges({ league: league("in_season"), rosters: list, winners: null });
  assert.deepEqual(ranges.get(1), { min: 1, max: 1 });
  assert.deepEqual(ranges.get(4), { min: 4, max: 4 });
  // 5th: playoff end 5th (pick .08); if it misses, Max PF among 7-12 + itself.
  assert.equal(ranges.get(5).min, 5);
  // 7th: playoff end clamps to 6th (pick .07); its Max PF is lowest but 9's.
  assert.deepEqual(ranges.get(7), { min: 6, max: 11 });
  assert.deepEqual(ranges.get(9), { min: 12, max: 12 });
  const rows = P.pickRows({ league: league("in_season"), rosters: list, winners: null,
    traded: [{ season: "2027", round: 1, roster_id: 9, owner_id: 1 }, { season: "2027", round: 2, roster_id: 7, owner_id: 1 }],
    drafts: [], myRosterId: 1, usernames: new Map([[9, "bottom"], [7, "bubble"]]) });
  assert.equal(slot(rows, "2027", 1, 1).text, "1.12");
  assert.equal(slot(rows, "2027", 1, 9).text, "1.01");
  assert.equal(slot(rows, "2027", 1, 9).from, "bottom");
  assert.equal(slot(rows, "2027", 2, 7).text, "2.02–2.07");
  assert.equal(slot(rows, "2027", 2, 7).estimated, true);
  // Two years out: listed, not estimated.
  assert.equal(slot(rows, "2028", 1, 1).text, "");
  assert.equal(slot(rows, "2028", 1, 1).label, "2028 1st");
  // Sorted by season, round, slot.
  assert.deepEqual(rows.slice(0, 3).map(r => r.text), ["1.01", "1.12", "2.02–2.07"]);
});

test("playoffs: bracket teams by place within what the bracket allows; others by Max PF", () => {
  // Re-seeded 6-team bracket like the owner's leagues: round-two slots empty.
  const winners = [
    { r: 1, m: 1, t1: 4, t2: 5, w: 5, l: 4 },
    { r: 1, m: 2, t1: 3, t2: 6, w: null, l: null },
    { r: 2, m: 3, t1: 1, t2: null },
    { r: 2, m: 4, t1: 2, t2: null },
    { r: 2, m: 5, p: 5, t1: null, t2: null },
    { r: 3, m: 6, p: 1, t1: null, t2: null, t1_from: { w: 3 }, t2_from: { w: 4 } },
    { r: 3, m: 7, p: 3, t1: null, t2: null, t1_from: { l: 3 }, t2_from: { l: 4 } }
  ];
  assert.deepEqual(P.bracketRanges(winners).get(4), { min: 5, max: 6 });
  assert.deepEqual(P.bracketRanges(winners).get(1), { min: 1, max: 4 });
  assert.deepEqual(P.bracketRanges(winners).get(3), { min: 1, max: 6 });
  const ranges = P.placeRanges({ league: league("post_season"), rosters: rosters({ 10: 900 }), winners });
  assert.deepEqual(ranges.get(1), { min: 1, max: 1 });
  // 4th in the standings but lost in round one: 5th at best.
  assert.deepEqual(ranges.get(4), { min: 5, max: 5 });
  // 5th in the standings won in round one: 4th at worst now.
  assert.deepEqual(ranges.get(5), { min: 4, max: 4 });
  // Non-bracket: lowest Max PF last.
  assert.deepEqual(ranges.get(10), { min: 12, max: 12 });
  assert.deepEqual(ranges.get(12), { min: 7, max: 7 });
});

test("complete season uses final places; an assigned draft order is exact", () => {
  const winners = [
    { r: 1, m: 1, t1: 4, t2: 5, w: 4, l: 5 },
    { r: 1, m: 2, t1: 3, t2: 6, w: 3, l: 6 },
    { r: 2, m: 3, t1: 1, t2: 4, w: 4, l: 1 },
    { r: 2, m: 4, t1: 2, t2: 3, w: 2, l: 3 },
    { r: 2, m: 5, p: 5, t1: 5, t2: 6, w: 6, l: 5 },
    { r: 3, m: 6, p: 1, t1: 4, t2: 2, w: 4, l: 2 },
    { r: 3, m: 7, p: 3, t1: 1, t2: 3, w: 1, l: 3 }
  ];
  const base = { league: league("complete"), rosters: rosters(), winners, traded: [], myRosterId: 4 };
  assert.equal(slot(P.pickRows({ ...base, drafts: [] }), "2027", 1, 4).text, "1.12");
  const drafts = [{ season: "2027", status: "pre_draft", type: "linear",
    slot_to_roster_id: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(i + 1), i === 2 ? 4 : i === 3 ? 3 : i + 1])) }];
  const row = slot(P.pickRows({ ...base, drafts }), "2027", 1, 4);
  assert.equal(row.text, "1.03");
  assert.equal(row.estimated, false);
});

test("unknown is never a slot", () => {
  const list = rosters().map(r => r.roster_id === 8 ? { ...r, settings: { ...r.settings, ppts: null } } : r);
  const rows = P.pickRows({ league: league("in_season"), rosters: list, winners: null,
    traded: [{ season: "2027", round: 1, roster_id: 11, owner_id: 1 }], drafts: [], myRosterId: 1 });
  assert.equal(slot(rows, "2027", 1, 1).text, "1.12");
  assert.equal(slot(rows, "2027", 1, 11).text, "");
  assert.equal(slot(rows, "2027", 1, 11).from, "Team 11");
  assert.deepEqual(P.pickRows({ league: { ...league("in_season"), settings: { draft_rounds: 0 } }, rosters: list, myRosterId: 1 }), []);
});

test("before this season's rookie draft, this season and next are listed", () => {
  const rows = P.pickRows({ league: league("pre_draft"), rosters: rosters(), winners: null, traded: [], drafts: [], myRosterId: 1 });
  assert.deepEqual([...new Set(rows.map(r => r.season))], ["2026", "2027"]);
  assert.ok(rows.every(r => r.text === ""));
});

test("YEAR.2 a renewed league's next draft goes by the results of the season before", () => {
  const fresh = rosters().map(r => ({ ...r, settings: { wins: 0, losses: 0, ties: 0, fpts: 0 } }));
  const previous = { league: league("in_season"), rosters: rosters(), winners: null };
  const next = { ...league("pre_draft"), season: "2027" };
  const input = { league: next, rosters: fresh, winners: [], previous, traded: [], drafts: [], myRosterId: 1 };
  const before = P.pickRows({ ...previous, traded: [], drafts: [], myRosterId: 1 }), after = P.pickRows(input);
  assert.equal(slot(after, "2027", 1, 1).text, "1.12");
  assert.equal(slot(after, "2027", 1, 1).text, slot(before, "2027", 1, 1).text);
  // The draft after that has no results yet, and 0-0 says nothing about places.
  assert.equal(slot(after, "2028", 1, 1).text, "");
  assert.equal(slot(P.pickRows({ ...input, previous: null }), "2027", 1, 1).text, "");
  assert.equal(slot(P.pickRows({ ...input, league: { ...next, status: "in_season" } }), "2028", 1, 1).text, "");
});

test("all dynasty picks: one row per slot, ranges at their middle, deep slots only when held", () => {
  const row = (season, round, slot, slotMax = slot) => ({ season, round, slot, slotMax, estimated: true, text: "" });
  const board = P.allPicksBoard([
    { leagueId: "a", name: "Alpha", teams: 12, rows: [row("2027", 1, 2), row("2027", 1, 7, 10), row("2028", 1, null, null)] },
    { leagueId: "b", name: "Bravo", teams: 14, rows: [row("2027", 2, 14), row("2027", 1, 2), row("2028", 2, null, null)] },
    { leagueId: "c", name: "Charlie", teams: 12, rows: [{ ...row("2027", 3, null, null) }] }
  ]);
  assert.equal(board.season, 2027);
  assert.equal(board.count, 4);
  assert.equal(board.unslotted.length, 1);
  assert.deepEqual(board.later, [{ season: "2028", round: 1, count: 1 }, { season: "2028", round: 2, count: 1 }]);
  assert.equal(board.rounds.length, 2);
  // Round 1: only Alpha and Bravo picks, no 14-team pick deeper than 12 -> 12 rows.
  assert.equal(board.rounds[0].slots.length, 12);
  assert.deepEqual(board.rounds[0].slots[1].picks.map(p => p.league), ["Alpha", "Bravo"]);
  // 7-10 range sits at 1.08 and is flagged.
  assert.equal(board.rounds[0].slots[7].label, "1.08");
  assert.equal(board.rounds[0].slots[7].picks[0].range, true);
  // Round 2 holds a 14-team pick: rows run to 2.14.
  assert.equal(board.rounds[1].slots.length, 14);
  assert.equal(board.rounds[1].slots[13].label, "2.14");
  assert.equal(board.rounds[1].slots[0].picks.length, 0);
});

test("DRAFT-COST.1 shows dollars in an auction and round and pick otherwise", () => {
  const auction = P.draftCosts({ status: "complete", type: "auction", settings: { teams: 12 } }, [
    { player_id: "1", round: 1, pick_no: 1, metadata: { amount: "33" } },
    { player_id: 2, round: 1, pick_no: 2, metadata: { amount: 0 }, is_keeper: true },
    { player_id: "3", round: 1, pick_no: 3, metadata: {} }
  ]);
  assert.equal(auction.auction, true);
  assert.deepEqual([...auction.byId], [["1", { label: "$33", keeper: false }], ["2", { label: "$0", keeper: true }], ["3", { label: null, keeper: false }]]);
  // Snake: 2.09 is the 21st pick, made by the team in slot 4.
  const snake = P.draftCosts({ status: "complete", type: "snake", settings: { teams: 12 } }, [
    { player_id: "1", round: 1, pick_no: 8, draft_slot: 8 },
    { player_id: "2", round: 2, pick_no: 21, draft_slot: 4 },
    { player_id: "3", round: 10, pick_no: 120, draft_slot: 1 },
    { player_id: "4", round: 3, pick_no: 12 }
  ]);
  assert.deepEqual([...snake.byId.values()].map(cost => cost.label), ["1.08", "2.09", "10.12", null]);
  // Unknown league size: no guess.
  assert.equal(P.draftCosts({ status: "complete", type: "snake" }, [{ player_id: "1", round: 1, pick_no: 8 }]).byId.get("1").label, null);
});

test("DRAFT-COST.1 has nothing to show before the draft is done", () => {
  const pick = [{ player_id: "1", round: 1, pick_no: 1 }];
  for (const status of ["pre_draft", "drafting", "paused"]) assert.equal(P.draftCosts({ status, type: "snake", settings: { teams: 12 } }, pick), null);
  assert.equal(P.draftCosts({ status: "complete", type: "snake", settings: { teams: 12 } }, []), null);
  assert.equal(P.draftCosts(null, null), null);
});

test("BEST-DEALS.1 a league's own draft order counts, and names picks once the regular season is over", () => {
  const order = new Map(rosters().map(({ roster_id: id }) => [id, id === 4 ? { min: 1, max: 1 } : { min: 11, max: 12 }]));
  const name = (status, id, extra = {}) => P.pickName(slot(P.pickRows({ league: league(status), rosters: rosters(), winners: [], traded: [], drafts: [], myRosterId: id, ...extra }), "2027", 1, id));
  // By finish, 4th of 12 picks 9th; the league's own order says first.
  const bracket = [{ r: 1, m: 1, t1: 4, t2: 5, w: 4, l: 5 }, { r: 2, m: 2, t1: 1, t2: 4, w: null, l: null, p: 1 }];
  assert.equal(name("post_season", 4, { winners: bracket, order }), "2027 1.01");
  assert.equal(name("post_season", 1, { winners: bracket, order }), "2027 est. 1.11–1.12");
  assert.match(name("post_season", 4, { winners: bracket }), /^2027 est\. 1\.\d\d$/);
  // While games of the regular season are left, places still move: no slot in the name.
  assert.equal(name("in_season", 4), "2027 1st");
  // Sleeper's own order is final.
  const drafts = [{ season: "2027", type: "linear", slot_to_roster_id: Object.fromEntries(rosters().map(row => [row.roster_id, row.roster_id])) }];
  assert.equal(name("in_season", 4, { drafts, order }), "2027 1.04");
  assert.equal(P.pickName({ season: "2028", round: 2, named: false, text: "" }), "2028 2nd");
});
