"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const outlook = require("./team_outlook.js");

const league = { roster_positions: ["QB", "RB", "WR", "TE", "SUPER_FLEX", "K", "BN", "BN", "TAXI"] };
let next = 0;
const player = (position, points, extra = {}) => ({
  id: `p${++next}`, name: `Player ${next}`, position, eligible: [position], points, value: 100, ratings: [4, 4, 4], out: false, taxi: false, ...extra
});
// QB, RB, WR, TE and a second QB, all with the same points.
const roster = (points, extra) => ["QB", "RB", "WR", "TE", "QB"].map(position => player(position, points, extra));
const team = (rosterId, players, picks = 0) => ({ rosterId, players, picks });
const byId = result => new Map(result.teams.map(row => [row.rosterId, row]));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("points per game are the season's stats in the league's scoring, from three games", () => {
  const scoring = { rec: 1, rec_yd: .1, bonus_rec_te: .5, pass_int: -2 };
  close(outlook.pointsPerGame({ gp: 4, rec: 20, rec_yd: 200, bonus_rec_te: 20, pts_ppr: 999 }, scoring), 12.5);
  close(outlook.pointsPerGame({ gp: 4, pass_int: 2 }, scoring), -1);
  for (const [stats, rules] of [[undefined, scoring], [{ gp: 2, rec: 20 }, scoring], [{ rec: 20 }, scoring], [{ gp: 9, rec: 20 }, {}], [{ gp: 9, rec: 20 }, undefined]]) {
    assert.equal(outlook.pointsPerGame(stats, rules), null);
  }
});

test("parts are centered on the league average, kept within 0 and 100, and equal teams are all 50", () => {
  assert.deepEqual(outlook.parts([10, 10, 10, 10]), [50, 50, 50, 50]);
  const [low, high] = outlook.parts([10, 20]);
  close(low, 30); close(high, 70);
  const wide = outlook.parts([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1000]);
  assert.equal(wide.at(-1), 100);
  assert.deepEqual(outlook.ranks([5, 9, 5, 1]), [2, 1, 2, 4]);
  close(Object.values(outlook.WEIGHTS).reduce((a, b) => a + b, 0), 1);
});

test("identical teams share first place and score 50", () => {
  const result = outlook.evaluate({ league, teams: [1, 2, 3, 4].map(id => team(id, roster(10))) });
  assert.deepEqual(result.teams.map(row => [row.score, row.rank]), [[50, 1], [50, 1], [50, 1], [50, 1]]);
});

test("the score is the weighted parts, best team first, and picks count as value", () => {
  const result = outlook.evaluate({ league, teams: [team(1, roster(8)), team(2, roster(10)), team(3, roster(12)), team(4, roster(10), 5000)] });
  for (const row of result.teams) {
    assert.equal(row.score, Math.round(.4 * row.parts.lineup + .3 * row.parts.value + .15 * row.parts.depth + .15 * row.parts.prime));
  }
  const rows = byId(result);
  assert.equal(rows.get(4).ranks.value, 1);
  assert.equal(rows.get(3).ranks.lineup, 1);
  assert.deepEqual(result.teams.map(row => row.rank), [...result.teams.map(row => row.rank)].sort((a, b) => a - b));
});

test("an injured star counts at full strength, not today", () => {
  const hurt = [...roster(10), player("RB", 25, { out: true })];
  const row = byId(outlook.evaluate({ league, teams: [team(1, hurt), team(2, roster(11)), team(3, roster(9)), team(4, roster(8))] })).get(1);
  assert.ok(row.raw.full > row.raw.lineup);
  assert.equal(row.groups.RB.rank, 2);
  close(row.groups.RB.healthy, 100);
});

test("taxi players count for value and not for the lineup", () => {
  const stash = [...roster(10), player("WR", 30, { taxi: true, value: 900 })];
  const row = byId(outlook.evaluate({ league, teams: [team(1, stash), team(2, roster(11)), team(3, roster(12)), team(4, roster(13))] })).get(1);
  assert.deepEqual([row.ranks.lineup, row.ranks.full, row.ranks.value], [4, 4, 1]);
  assert.ok(row.core.every(p => !p.taxi));
});

test("a player without points is left out and named only when valuable", () => {
  const unknown = [...roster(10), player("QB", null, { name: "Big Rookie", value: 400 }), player("WR", null, { value: 20 }), player("WR", null, { value: null })];
  const row = byId(outlook.evaluate({ league, teams: [team(1, unknown), team(2, roster(10)), team(3, roster(10)), team(4, roster(10))] })).get(1);
  assert.ok(row.core.every(p => p.points === 10));
  assert.deepEqual(row.noPoints, ["Big Rookie"]);
});

test("prime is the share of the lineup rated 4 or 5, this year and the next two; unknown ages are skipped", () => {
  const players = [player("QB", 10, { ratings: [5, 4, 4] }), player("QB", 10, { ratings: [4, 3, 3] }), player("RB", 10, { ratings: [1, 0, 0] }),
    player("WR", 10, { ratings: null }), player("TE", 10, { ratings: [4, 4, 1] }), player("TE", 1, { ratings: [5, 5, 5] })];
  const row = byId(outlook.evaluate({ league, teams: [team(1, players), team(2, roster(10)), team(3, roster(10)), team(4, roster(10))] })).get(1);
  assert.deepEqual([row.prime, row.primeOf], [[3, 2, 1], 4]);
  close(row.raw.prime, (3 + 2 + 1) / 3 / 4);
});

test("a short window is a team built to win now with under half its lineup in its prime in two years", () => {
  const old = roster(20, { ratings: [4, 4, 1] });
  const rows = byId(outlook.evaluate({ league, teams: [team(1, old), team(2, roster(10, { ratings: [4, 4, 1] })), team(3, roster(9)), team(4, roster(8))] }));
  assert.deepEqual([1, 2, 3].map(id => rows.get(id).shortWindow), [true, false, false]);
});

const wire = points => ["QB", "RB", "WR", "TE"].map(position => player(position, points, { id: `free-${position}` }));

test("depth is what the bench adds over free agents when a starter is missing", () => {
  const teams = [team(1, [...roster(10), ...roster(9)]), team(2, roster(10)), team(3, [...roster(10), ...roster(4)]), team(4, [...roster(10), player("QB", 9)])];
  const rows = byId(outlook.evaluate({ league, teams, wire: wire(5) }));
  close(rows.get(1).raw.depth, 4);
  // No bench, or one no better than free agents, adds nothing.
  close(rows.get(2).raw.depth, 0); close(rows.get(3).raw.depth, 0);
  // One backup quarterback covers two of the five starters.
  close(rows.get(4).raw.depth, 4 * 2 / 5);
  assert.deepEqual([rows.get(1).ranks.depth, rows.get(4).ranks.depth], [1, 2]);
  // Nobody to pick up: a backup counts in full.
  close(byId(outlook.evaluate({ league, teams })).get(1).raw.depth, 9);
});

test("quarterbacks beyond the starters and one backup add no depth and are a surplus", () => {
  const spare = count => [...roster(10), ...Array.from({ length: count }, (_, i) => player("QB", 9 - i))];
  const rows = byId(outlook.evaluate({ league, teams: [team(1, spare(1)), team(2, spare(3)), team(3, roster(10)), team(4, [...spare(1), player("QB", 8, { value: 10 }), player("QB", 3)])], wire: wire(5) }));
  close(rows.get(1).raw.depth, rows.get(2).raw.depth);
  assert.deepEqual(rows.get(1).surplus, {});
  assert.deepEqual(rows.get(2).surplus.QB.map(p => p.points), [8, 7]);
  // Not a throw-in, and better than a free agent.
  assert.deepEqual(rows.get(4).surplus, {});
});

test("a spot is graded by points and market value: the best is 100, the last starter near 50", () => {
  const teams = [1, 2, 3, 4].map(id => team(id, roster(10 + id, { value: 100 * id })));
  const rows = byId(outlook.evaluate({ league, teams }));
  const tight = id => rows.get(id).groups.TE;
  // Best at both, and ahead of every leaguemate.
  close(tight(4).score, 100);
  // Fourth of four starters: 1 - 3/8 of the 85, and nothing against the league.
  close(tight(1).score, 85 * (1 - 3 / 8));
  assert.deepEqual([1, 2, 3, 4].map(id => tight(id).rank), [4, 3, 2, 1]);
  close(rows.get(4).raw.lineup, ["QB", "RB", "WR", "TE"].reduce((total, group) => total + rows.get(4).groups[group].score * (group === "QB" ? 2 : 1), 0) / 5);
  // Same points, more value: a better spot. No price is no value, not a crash.
  const priced = byId(outlook.evaluate({ league, teams: [team(1, roster(10, { value: 500 })), team(2, roster(10, { value: 100 })), team(3, roster(10, { value: null })), team(4, roster(10))] }));
  assert.ok(priced.get(1).groups.WR.score > priced.get(2).groups.WR.score && priced.get(2).groups.WR.score > priced.get(3).groups.WR.score);
});

const names = uses => uses.map(use => use.player.name);
const byPoints = p => p.points;
const share = p => p.out ? p.share : 1;

test("superflex is a quarterback spot; another position fills it only in a pinch", () => {
  const slots = ["QB", "RB", "WR", "SUPER_FLEX"];
  const base = [player("QB", 20, { name: "One" }), player("RB", 15, { name: "Back" }), player("WR", 16, { name: "Wide" }), player("WR", 14, { name: "Spare" })];
  assert.deepEqual(names(outlook.fill(slots, [...base, player("QB", 5, { name: "Weak" })], byPoints, share).QB.uses), ["One", "Weak"]);
  assert.deepEqual(names(outlook.fill(slots, base, byPoints, share).QB.uses), ["One", "Spare"]);
  // Two plain quarterback spots stay empty.
  const plain = outlook.fill(["QB", "QB", "WR"], base, byPoints, share).QB;
  assert.deepEqual([names(plain.uses), plain.rated], [["One"], 10]);
});

test("a position's own spots come first, by how many the league has, and flex gets the best of the rest", () => {
  const list = [["RB", 20], ["RB", 18], ["RB", 16], ["WR", 19], ["WR", 9], ["WR", 8], ["WR", 7], ["TE", 6], ["TE", 5]].map(([position, points]) => player(position, points, { name: `${position}${points}` }));
  const filled = outlook.fill(["RB", "RB", "WR", "WR", "WR", "TE", "FLEX"], list, byPoints, share);
  assert.deepEqual(Object.fromEntries(Object.entries(filled).map(([group, { uses }]) => [group, names(uses)])),
    { RB: ["RB20", "RB18"], WR: ["WR19", "WR9", "WR8"], TE: ["TE6"], FLEX: ["RB16"] });
  // The narrower flex picks first.
  assert.deepEqual(names(outlook.fill(["FLEX", "REC_FLEX"], list, byPoints, share).FLEX.uses), ["WR19", "RB20"]);
});

test("a player who is out takes his share of a spot and the next one gets the rest", () => {
  const list = [player("QB", 20, { name: "Hurt", out: true, share: .25 }), player("QB", 16, { name: "Two" }), player("QB", 8, { name: "Three" })];
  const { QB } = outlook.fill(["QB", "SUPER_FLEX"], list, byPoints, share);
  assert.deepEqual(QB.uses.map(use => [use.player.name, use.share]), [["Hurt", .25], ["Two", 1], ["Three", .75]]);
  close(QB.rated, (20 * .25 + 16 + 8 * .75) / 2);
  close(outlook.fill(["QB", "SUPER_FLEX"], list.slice(0, 1), byPoints, share).QB.rated, 2.5);
});

test("the longer a quarterback is out, the lower the position; what it is when healthy stays", () => {
  const score = hurt => {
    const mine = [player("QB", 25, { name: "Star", ...hurt }), ...roster(10)];
    return byId(outlook.evaluate({ league, teams: [team(1, mine), team(2, roster(12)), team(3, roster(11)), team(4, roster(9))] })).get(1).groups.QB;
  };
  const fine = score({}), week = score({ out: true, share: .4 }), long = score({ out: true, share: .1 });
  assert.ok(fine.score > week.score && week.score > long.score);
  assert.deepEqual([fine.hurt, week.hurt.map(p => p.name), long.hurt.map(p => p.name)], [[], ["Star"], ["Star"]]);
  close(week.healthy, fine.score); close(long.healthy, fine.score);
});

test("the share of games follows games missed in a row, and injured reserve is long", () => {
  assert.deepEqual([null, 0, 1, 2, 3, 4, 5, 9].map(missed => outlook.playShare("Out", missed)), [.4, .4, .4, .4, .35, .25, .1, .1]);
  for (const status of ["IR", "PUP", "NFI", "ir"]) assert.equal(outlook.playShare(status, 1), .1);
});

test("games missed stop at the last one played and skip bye weeks", () => {
  const week = (played, teams) => ({ played: new Set(played), teams: new Set(teams) });
  const weeks = [week([], ["NE", "DAL"]), week([], ["DAL"]), week([], ["NE"]), week(["1"], ["NE"]), week([], ["NE"])];
  assert.equal(outlook.gamesMissed("1", "NE", weeks), 2);
  assert.equal(outlook.gamesMissed("2", "NE", weeks), 4);
  assert.equal(outlook.gamesMissed("1", "NE", []), 0);
});

test("the same teams give the same result", () => {
  const teams = [team(1, roster(12)), team(2, [...roster(11), player("RB", 30, { out: true, share: .1 })]), team(3, roster(10)), team(4, roster(9))];
  const free = wire(3);
  assert.deepEqual(outlook.evaluate({ league, teams, wire: free }), outlook.evaluate({ league, teams, wire: free }));
});

test("nothing to compare gives no outlook, and teams without players are left out", () => {
  const full = id => team(id, roster(10));
  assert.equal(outlook.evaluate({ league, teams: [full(1), full(2), full(3), team(4, [])] }), null);
  assert.equal(outlook.evaluate({ league, teams: [1, 2, 3, 4].map(id => team(id, roster(null))) }), null);
  assert.equal(outlook.evaluate({ league: {}, teams: [1, 2, 3, 4].map(full) }), null);
  assert.equal(outlook.evaluate({ league, teams: [full(1), full(2), full(3), full(4), team(5, [])] }).teams.length, 4);
});

test("a team whose whole lineup is hurt still gets a rank", () => {
  const rows = byId(outlook.evaluate({ league, teams: [team(1, roster(20, { out: true, share: 0 })), team(2, roster(10)), team(3, roster(10)), team(4, roster(10))] }));
  assert.deepEqual([rows.get(1).raw.lineup, rows.get(1).ranks.lineup, rows.get(1).ranks.full], [0, 4, 1]);
  assert.ok(Number.isInteger(rows.get(1).score));
});

test("superflex decides whether there is a score", () => {
  const teams = [team(1, roster(12)), team(2, roster(11)), team(3, roster(10)), team(4, roster(9))];
  const one = outlook.evaluate({ league: { roster_positions: ["QB", "RB", "WR", "TE", "FLEX"] }, teams });
  assert.equal(one.scored, false);
  assert.ok(one.teams.every(row => row.score === null && row.label === null));
  assert.deepEqual(one.teams.map(row => row.rosterId), [1, 2, 3, 4]);
  for (const slots of [["QB", "QB", "RB"], ["FLEX", "SUPER_FLEX", "SUPER_FLEX"], ["QB", "SUPER_FLEX"]]) assert.equal(outlook.isSuperflex(slots), true);
  assert.deepEqual(outlook.slotsOf({ roster_positions: ["QB", "K", "DEF", "LB", "IDP_FLEX", "FLEX", "BN", "TAXI", "IR"] }), ["QB", "FLEX"]);
});

test("position ranks use how many of each position the league starts, also with flex spots only", () => {
  const flex = { roster_positions: ["FLEX", "FLEX", "FLEX", "SUPER_FLEX", "SUPER_FLEX"] };
  const build = (id, wr) => team(id, [player("QB", 20), player("QB", 19), player("WR", wr), player("WR", wr), player("RB", 9), player("TE", 5)]);
  const result = outlook.evaluate({ league: flex, teams: [build(1, 14), build(2, 12), build(3, 13), build(4, 11)] });
  assert.deepEqual(result.starts, { QB: 2, RB: 1, WR: 2, TE: 1 });
  const rows = byId(result);
  assert.deepEqual([1, 2, 3, 4].map(id => rows.get(id).positions.WR), [1, 3, 2, 4]);
  assert.equal(rows.get(4).positions.QB, 1);
});

test("labels follow thirds of the league, first match wins", () => {
  const label = (lineup, full, value, score) => outlook.labelOf({ lineup, full, value, score }, 12);
  assert.equal(label(4, 4, 8, 4), "contending");
  assert.equal(label(9, 4, 1, 5), "contending");
  assert.equal(label(4, 4, 9, 6), "allIn");
  assert.equal(label(5, 5, 4, 10), "rising");
  assert.equal(label(5, 5, 5, 9), "rebuilding");
  assert.equal(label(5, 5, 5, 8), "middle");
  const ten = score => outlook.labelOf({ lineup: 4, full: 4, value: 5, score }, 10);
  assert.deepEqual([ten(6), ten(7)], ["middle", "rebuilding"]);
  for (const key of ["contending", "allIn", "rising", "rebuilding", "middle"]) assert.ok(outlook.LABELS[key]);
});

test("next year's picks are priced by estimated slot, other picks by round", () => {
  const slots = { season: 2027, points: Array.from({ length: 48 }, (_, i) => 480 - i * 10) };
  const price = (pick, teams = 12, prices = slots) => outlook.pickPoints({ season: "2027", round: 1, slotMax: pick.slot, ...pick }, teams, prices, 77);
  assert.equal(price({ slot: 1 }), 480);
  assert.equal(price({ slot: 12, round: 2 }), 250);
  assert.equal(price({ slot: 5, slotMax: 7 }), 430);
  // 2.01 of a 10-team league is the 11th pick.
  assert.equal(price({ slot: 1, round: 2 }, 10), 380);
  assert.equal(price({ slot: 12, round: 4 }), 10);
  for (const pick of [{ slot: null }, { slot: 1, season: "2028" }, { slot: 1, round: 5 }]) assert.equal(price(pick), 77);
  assert.equal(price({ slot: 1 }, 12, null), 77);
  assert.equal(price({ slot: 11, slotMax: 14, round: 4 }, 12), 77);
});

test("draft picks get their own rank, unless nobody has any or there is no score", () => {
  const teams = [team(1, roster(10), 100), team(2, roster(10), 900), team(3, roster(10)), team(4, roster(10), 100)];
  const result = outlook.evaluate({ league, teams }), rows = byId(result);
  assert.equal(result.hasPicks, true);
  assert.deepEqual([1, 2, 3, 4].map(id => rows.get(id).ranks.picks), [2, 1, 4, 2]);
  assert.equal(outlook.evaluate({ league, teams: teams.map(item => ({ ...item, picks: 0 })) }).hasPicks, false);
  assert.equal(outlook.evaluate({ league: { roster_positions: ["QB", "RB", "WR", "TE"] }, teams }).hasPicks, false);
});

test("the league at one position: ranked teams, who counts, who else, and how many more", () => {
  const mine = [...roster(10), player("QB", 9, { name: "Third" }), player("QB", 30, { name: "Hurt", out: true }), player("QB", null, { name: "New" }), player("QB", 2, { name: "Scrub", value: 0 }), player("QB", 1, { name: "Unpriced", value: null })];
  const result = outlook.evaluate({ league, teams: [
    { ...team(1, mine, 510), pickList: [{ name: "2028 4th", points: 0 }, { name: "2027 2.01", points: 110 }, { name: "2027 1.02", points: 400 }] },
    team(2, roster(12)), team(3, roster(11)), team(4, [player("RB", 10)])
  ] });
  const rows = outlook.leagueAt(result, "QB");
  assert.deepEqual(rows.map(row => [row.team.rosterId, row.rank]), [[2, 1], [3, 2], [1, 3], [4, 4]]);
  assert.deepEqual(outlook.leagueAt(outlook.evaluate({ league: { roster_positions: ["QB", "SUPER_FLEX", "RB", "FLEX"] }, teams: [1, 2, 3, 4].map(id => team(id, roster(10))) }), "FLEX")[0].counted.length, 1);
  assert.deepEqual(rows[2].counted.map(p => p.points), [10, 10]);
  assert.deepEqual(rows[2].others.map(p => p.name), ["Hurt", "Third", "New"]);
  assert.equal(rows[2].more, 2);
  assert.deepEqual([rows[3].counted, rows[3].others, rows[3].more], [[], [], 0]);
  const [picks] = outlook.leagueAt(result, "PICK");
  assert.deepEqual([picks.team.rosterId, picks.counted.map(pick => pick.name), picks.more], [1, ["2027 1.02", "2027 2.01"], 1]);
});

test("next season keeps a share of the points by position and age", () => {
  const { nextSeason } = require("./team_outlook.js");
  assert.equal(nextSeason(20, "RB", 23.9), 18.2);
  assert.equal(nextSeason(20, "RB", 30), 11.6);
  assert.equal(nextSeason(10, "WR", 22), 9.9);
  assert.equal(nextSeason(10, "QB", 40), 6.5);
  assert.equal(nextSeason(10, "TE", null), 8);
  assert.equal(nextSeason(null, "TE", 25), null);
  assert.equal(nextSeason(9, "K", 30), 9);
});
