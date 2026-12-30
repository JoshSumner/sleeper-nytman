"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { league, outcomes, payouts, unmatched } = require("./commissioner.js");
const real = require("./commissioner_leagues.js");

const settings = { username: "x", usual: { first: 120, second: 60, third: 30, points: 30 }, leagues: {} };
// Max PF goes up with the roster id; team 8 scored the most points.
const rosters = Array.from({ length: 12 }, (_, i) => ({ roster_id: i + 1, owner_id: `o${i + 1}`,
  settings: { ppts: 2000 + i * 10, ppts_decimal: 5, fpts: i === 7 ? 1900 : 1500 + i, fpts_decimal: 0 } }));
// 1 and 6 play for 1st, 3 and 11 for 3rd; 4 beat 9 for 5th.
const bracket = (final = {}, third = {}) => [
  { r: 1, m: 1, t1: 4, t2: 6, w: 6, l: 4 }, { r: 1, m: 2, t1: 9, t2: 3, w: 3, l: 9 },
  { r: 2, m: 3, t1: 1, t2: 3, w: 1, l: 3 }, { r: 2, m: 4, t1: 11, t2: 6, w: 6, l: 11 }, { r: 2, m: 5, t1: 4, t2: 9, w: 4, l: 9, p: 5 },
  { r: 3, m: 6, t1: 1, t2: 6, t1_from: { w: 3 }, t2_from: { w: 4 }, w: null, l: null, p: 1, ...final },
  { r: 3, m: 7, t1: 3, t2: 11, t1_from: { l: 3 }, t2_from: { l: 4 }, w: null, l: null, p: 3, ...third }];
const done = bracket({ w: 6, l: 1 }, { w: 11, l: 3 });
const run = (winners, more = {}) => league({ league: { name: "A", season: "2026", settings: { playoff_week_start: 15, ...more.set } }, rosters: more.rosters || rosters, winners, losers: more.losers, champion: more.champion, week: "week" in more ? more.week : 17, settings: more.settings || settings });
const order = result => result.rows.map(row => row.id);
const picks = (result, id) => result.rows.find(row => row.id === id).picks;

test("Max PF decides the draft order, and 3rd, 2nd and 1st pick last", () => {
  const result = run(done);
  assert.equal(result.status, "final");
  assert.deepEqual(order(result), [2, 3, 4, 5, 7, 8, 9, 10, 12, 11, 1, 6]);
  assert.ok(result.rows.every((row, i) => row.picks.length === 1 && row.picks[0] === i + 1));
  assert.equal(result.rows[0].maxPf, 2010.05);
  assert.deepEqual(result.prizes.map(prize => [prize.key, prize.amount, prize.teams, prize.final]),
    [["first", 120, [6], true], ["second", 60, [1], true], ["third", 30, [11], true], ["points", 30, [8], true]]);
  // Most points is a prize, but it does not move the pick.
  assert.deepEqual(picks(result, 8), [6]);
});

test("open games show every pick a team can still get", () => {
  const result = run(bracket());
  assert.deepEqual([result.status, result.open], ["open", 2]);
  assert.deepEqual([picks(result, 1), picks(result, 6)], [[11, 12], [11, 12]]);
  // 3rd place picks 10th; whoever loses goes back to the Max PF order.
  assert.deepEqual([picks(result, 3), picks(result, 11)], [[2, 10], [8, 10]]);
  assert.deepEqual([picks(result, 2), picks(result, 4), picks(result, 12)], [[1], [2, 3], [9]]);
  assert.deepEqual(result.prizes[0].teams.sort(), [1, 6]);
  assert.deepEqual(result.prizes.map(prize => prize.final), [false, false, false, true]);
  // One game decided: the rest stays open.
  const half = run(bracket({}, { w: 3, l: 11 }));
  assert.deepEqual([half.open, picks(half, 3), picks(half, 11), picks(half, 1)], [1, [10], [8], [11, 12]]);
});

test("open semifinals are followed through the bracket", () => {
  const winners = bracket({ t1: null, t2: null }, { t1: null, t2: null });
  Object.assign(winners[2], { w: null, l: null });
  Object.assign(winners[3], { w: null, l: null });
  const result = run(winners);
  assert.deepEqual([result.status, result.open], ["open", 4]);
  assert.deepEqual(picks(result, 11), [8, 10, 11, 12]);
  assert.deepEqual(result.rows.find(row => row.id === 11).places, [0, 1, 2, 3]);
  assert.equal(outcomes(winners).length, 16);
  // Without the feeds nobody knows who meets whom.
  assert.equal(outcomes(winners.map(({ t1_from, t2_from, ...game }) => game)), null);
});

test("a league can have its own order and prizes", () => {
  const own = { ...settings, leagues: { A: { last: [5, 6, 4, 3, 2, 1], prizes: { first: 200, points: 0 } } } };
  const result = run(done, { settings: own });
  assert.deepEqual(order(result), [2, 5, 7, 8, 10, 12, 4, 9, 3, 11, 1, 6]);
  assert.deepEqual(result.prizes.map(prize => [prize.key, prize.amount]), [["first", 200], ["second", 60], ["third", 30]]);
  assert.equal(result.ownRule, true);
  assert.deepEqual(unmatched(own, ["A"]), []);
  assert.deepEqual(unmatched(own, ["B"]), ["A"]);
});

test("unknown is never a pick or a prize", () => {
  const none = result => result.rows.every(row => !row.picks.length && !row.places.length);
  const season = run(null, { week: 14 });
  assert.ok(season.status === "season" && none(season));
  assert.deepEqual(season.prizes.map(prize => prize.final), [false, false, false, false]);
  assert.ok(run(done, { week: null }).status === "season" && none(run(done, { week: null })));
  for (const winners of [null, [], done.filter(game => game.p !== 1)]) assert.ok(run(winners).status === "unknown" && none(run(winners)));
  const missing = rosters.map(roster => roster.roster_id === 5 ? { ...roster, settings: { fpts: 1 } } : roster);
  const result = run(done, { rosters: missing });
  assert.ok(result.status === "unknown" && none(result));
  assert.equal(result.rows.at(-1).id, 5);
  // In best ball the best lineup always starts, so points are the Max PF.
  assert.equal(run(done, { rosters: missing, set: { best_ball: 1 } }).rows[0].id, 5);
});

test("equal Max PF shares the picks, and equal points nobody's prize", () => {
  const level = rosters.map(roster => [4, 5].includes(roster.roster_id) ? { ...roster, settings: { ...roster.settings, ppts: 2030 } }
    : roster.roster_id === 7 ? { ...roster, settings: { ...roster.settings, fpts: 1900 } } : roster);
  const result = run(done, { rosters: level });
  assert.deepEqual([picks(result, 4), picks(result, 5), picks(result, 7)], [[3, 4], [3, 4], [5]]);
  const points = result.prizes.at(-1);
  assert.deepEqual([points.teams, points.final, points.tied], [[7, 8], false, true]);
  assert.equal(payouts([{ name: "A", result }]).decided, 210);
});

test("payouts add up per person over all leagues", () => {
  const sums = payouts([{ name: "A", result: run(done) }, { name: "B", result: run(bracket()) }]);
  assert.deepEqual([sums.decided, sums.total], [270, 480]);
  assert.deepEqual(sums.people.map(person => [person.ownerId, person.amount]), [["o6", 120], ["o1", 60], ["o8", 60], ["o11", 30]]);
  assert.deepEqual(sums.people[2].prizes, [{ key: "points", amount: 30, league: "A" }, { key: "points", amount: 30, league: "B" }]);
  // Two teams without a manager are not the same person.
  const open = rosters.map(roster => [6, 1].includes(roster.roster_id) ? { ...roster, owner_id: null } : roster);
  assert.equal(payouts([{ name: "A", result: run(done, { rosters: open }) }]).people.filter(person => !person.ownerId).length, 2);
});

const withOwn = own => ({ ...settings, leagues: { A: own } });

test("the top two seeds can win a prize each", () => {
  const own = withOwn({ prizes: { bye: 50 } }), byes = result => result.prizes.filter(prize => prize.key === "bye").map(prize => [prize.amount, prize.teams, prize.final]);
  assert.deepEqual(byes(run(bracket(), { settings: own })), [[50, [1], true], [50, [11], true]]);
  assert.deepEqual(byes(run(null, { settings: own })), [[50, [], false], [50, [], false]]);
  assert.equal(payouts([{ name: "A", result: run(done, { settings: own }) }]).decided, 340);
  assert.deepEqual(run(done).rows.filter(row => row.bye), []);
});

test("winner takes all: no prize for the others, not even a mark", () => {
  const result = run(done, { settings: withOwn({ prizes: { first: 240, second: 0, third: 0, points: 0 } }) });
  assert.deepEqual(result.prizes.map(prize => [prize.key, prize.amount]), [["first", 240]]);
  assert.ok(result.rows.every(row => !row.points));
});

test("every league pays out what its bylaws say", () => {
  const total = name => Object.values({ ...real.usual, ...real.leagues[name]?.prizes }).reduce((sum, amount) => sum + amount, 0);
  assert.deepEqual(real.leagues["Milk Steak 🥛🥩 Dynasty Bestball"].prizes, { first: 140, second: 70, points: 0 });
  assert.deepEqual(["Milk Steak 🥛🥩 Dynasty Bestball", "Fight Milk - Hostile Takover!", "Bushleague 2.0", "Any other"].map(total), [240, 240, 250, 240]);
});

test("the consolation winner gets the bonus pick after the first round", () => {
  const own = withOwn({ bonus: true }), losers = [{ r: 1, m: 1, t1: 2, t2: 5, w: 5, l: 2 }, { r: 2, m: 2, t1: 5, t2: 7, w: null, l: null, p: 1 }];
  assert.deepEqual(run(done, { settings: own, losers }).bonus, { pick: 13, teams: [5, 7] });
  assert.deepEqual(run(done, { settings: own, losers: [losers[0], { ...losers[1], w: 7, l: 5 }] }).bonus.teams, [7]);
  assert.deepEqual(run(done, { settings: own, losers: null }).bonus.teams, []);
  assert.equal(run(done).bonus, null);
});

test("the jackpot grows every season and needs the same champion twice", () => {
  const own = withOwn({ jackpot: { yearly: 60, since: 2025 } });
  const pot = (winners, champion) => {
    const result = run(winners, { settings: own, champion }), { amount, teams, final, lost } = result.prizes.at(-1), sums = payouts([{ name: "A", result }]);
    return [amount, teams, final, lost, sums.decided, sums.total];
  };
  assert.deepEqual(pot(done, "o6"), [120, [6], true, false, 360, 360]);
  assert.deepEqual(pot(bracket(), "o6"), [120, [6], false, false, 30, 360]);
  // Out of it, or no longer in the league: nobody is paid and it rolls over.
  for (const champion of ["o4", "gone"]) assert.deepEqual(pot(done, champion), [120, [], false, true, 240, 240]);
  const { name, next } = run(done, { settings: own, champion: "o4" }).prizes.at(-1);
  assert.deepEqual([name, next], ["Jackpot", 180]);
  // Bushleague 2.0: $750 after three seasons, $1,000 the year after.
  const empire = league({ league: { name: "Bushleague 2.0", season: "2026", settings: { playoff_week_start: 15 } }, rosters, winners: done, champion: "o4", week: 17, settings: real });
  assert.deepEqual(empire.prizes.map(prize => [prize.name || prize.key, prize.amount]), [["first", 120], ["second", 70], ["third", 30], ["points", 30], ["Empire pot", 750]]);
  assert.equal(empire.prizes.at(-1).next, 1000);
  assert.deepEqual(pot(done, null), [120, [], false, false, 240, 360]);
});

test("the saved settings are complete", () => {
  assert.equal(real.username, real.username.toLowerCase());
  assert.deepEqual(Object.keys(real.usual), ["first", "second", "third", "points"]);
  for (const [name, own] of Object.entries(real.leagues)) {
    assert.ok(Object.keys(own).every(key => ["prizes", "last", "bonus", "jackpot"].includes(key)), name);
    assert.ok(Object.entries(own.prizes || {}).every(([key, amount]) => (key in real.usual || key === "bye") && amount >= 0), name);
    if (own.last) assert.ok(own.last.at(-1) === 1 && new Set(own.last).size === own.last.length, name);
  }
});
