"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const T = require("./title_chance.js");

// A league of the study as it was in January 2026: [points, value, age, picks] per team.
// The chances, in percent, were worked out by the study's own program, not by this module.
const JANUARY = [[161.63, 3792, 26.61, 426], [141, 2157, 26.34, 655], [155.56, 3090, 27.35, 516], [141.68, 2824, 25.87, 586], [140.58, 1757, 27.46, 900], [138.6, 2432, 27.04, 752],
  [120.68, 1963, 26.9, 683], [150.21, 2786, 26.13, 538], [138.43, 2216, 26.34, 714], [128.36, 2206, 27.62, 689], [145.35, 2449, 25.42, 431], [142.66, 2419, 25.57, 619]];
const NEXT = [30.43, 5.03, 13.18, 8.21, 3.94, 5.04, 1.37, 11.17, 4.9, 2.05, 7.22, 7.45], AFTER = [14.39, 7.86, 7.78, 9.87, 7.86, 6.57, 2, 11.64, 8.26, 2.16, 9.07, 12.55];
const parts = () => JANUARY.map(([points, value, age, picks]) => ({ points, value, age, picks }));
const close = (list, expected) => list.forEach((n, i) => assert.ok(Math.abs(100 * n - expected[i]) < .006, `${i}: ${100 * n} against ${expected[i]}`));
const sum = list => list.reduce((total, n) => total + n, 0);

const player = (id, position, points, value, age = 25, extra = {}) => ({ id, position, eligible: [position], points, value, age: String(age), ...extra });
const slots = ["QB", "RB", "WR", "TE", "SUPER_FLEX"];
// n = 0 is the best team.
const team = (n, extra = []) => ({ rosterId: n + 1, picks: 300 + 10 * n, players: [player(`q${n}`, "QB", 22 - n, 500 - 20 * n), player(`b${n}`, "RB", 16 - n, 300 - 10 * n),
  player(`w${n}`, "WR", 17 - n, 400 - 10 * n), player(`t${n}`, "TE", 12 - n / 2, 200 - 10 * n), player(`s${n}`, "QB", 18 - n, 250 - 10 * n), ...extra] });
const league = (count = 12) => Array.from({ length: count }, (_, n) => team(n));

test("a league of the study gets the chances of the study", () => {
  const [next, after] = T.both(parts());
  close(next, NEXT);
  close(after, AFTER);
});

test("the chances of a league add up to 1, and equal teams have the same", () => {
  for (const count of [10, 12, 14]) {
    const { teams, average } = T.league({ teams: league(count), slots });
    assert.ok(Math.abs(sum(teams.map(row => row.next)) - 1) < 1e-9);
    assert.ok(Math.abs(sum(teams.map(row => row.after)) - 1) < 1e-9);
    assert.equal(average, 1 / count);
  }
  const same = T.league({ teams: Array.from({ length: 10 }, (_, n) => ({ ...team(0), rosterId: n + 1 })), slots });
  for (const row of same.teams) assert.ok(Math.abs(row.next - .1) < 1e-9 && Math.abs(row.after - .1) < 1e-9 && row.nextRank === 1);
});

test("points, value and picks raise a chance, a higher age lowers it, and youth and picks count more for the season after", () => {
  const base = T.both(parts()), change = (key, by) => {
    const teams = parts();
    teams[5][key] += by;
    return T.both(teams).map((list, i) => list[5] - base[i][5]);
  };
  for (const [key, by] of [["points", 8], ["value", 400], ["picks", 200], ["age", -.5]]) for (const gain of change(key, by)) assert.ok(gain > 0, key);
  const [ageNext, ageAfter] = change("age", -.5), [picksNext, picksAfter] = change("picks", 200), [valueNext, valueAfter] = change("value", 400);
  assert.ok(ageAfter > ageNext && picksAfter > picksNext && valueNext > valueAfter);
});

test("after the rookie draft picks and age no longer count for the next season", () => {
  const [next, after] = T.both(parts(), true), other = parts();
  other[5].picks += 500;
  other[5].age -= 2;
  const [nextToo, afterToo] = T.both(other, true);
  assert.deepEqual(nextToo, next);
  assert.ok(afterToo[5] > after[5]);
  assert.notDeepEqual(next, T.both(parts())[0]);
});

test("what counts of a team: the best lineup at full strength, value, age by value", () => {
  const own = [player("q", "QB", 20, 400, 30), player("b", "RB", 15, 200, 22, { out: true, share: .1 }), player("w", "WR", 14, 100, 29), player("taxi", "WR", 9, 50, 21, { taxi: true }),
    player("rookie", "WR", null, 150, 22, { rookie: true }), player("worthless", "TE", 6, 0, 33), player("unknown", "TE", 5, null, "")];
  const f = T.features(own, 250, ["QB", "RB", "WR", "FLEX", "TE"]);
  // The hurt back starts, the player on the taxi squad fills the flex spot, and no points is not zero points for him.
  assert.equal(f.points, 20 + 15 + 14 + 9 + 6);
  assert.equal(f.value, 900);
  assert.equal(f.age, (400 * 30 + 200 * 22 + 100 * 29 + 50 * 21 + 150 * 22) / 900);
  assert.deepEqual([f.QB, f.RB, f.WR, f.TE], [400, 200, 300, 0]);
  assert.equal(f.pickShare, 250 / 1150);
  assert.equal(f.young, 400 / 900);
  assert.equal(f.rookies, 1);
  // 29 is old for a receiver who scores; the tight end of 33 scores too little.
  assert.equal(f.veterans, 1);
});

test("a team without a known age counts as average, and nothing becomes NaN", () => {
  const teams = parts();
  teams[3].age = null;
  for (const list of T.both(teams)) assert.ok(list.every(n => n > 0 && n < 1));
  const empty = T.features([], 0, slots);
  assert.deepEqual([empty.points, empty.value, empty.age, empty.pickShare, empty.young], [0, 0, null, 0, 0]);
  const rows = T.league({ teams: [...league(9), { rosterId: 10, players: [], picks: 0 }], slots }).teams;
  assert.ok(rows.every(row => Number.isFinite(row.next) && Number.isFinite(row.after)));
  assert.equal(rows.at(-1).rosterId, 10);
});

test("the profile: place, shared places and thirds, where less can be better", () => {
  const { teams } = T.league({ teams: league(), slots }), measure = (row, key) => row.profile.find(entry => entry.key === key);
  const best = teams.find(row => row.rosterId === 1), last = teams.find(row => row.rosterId === 12);
  assert.deepEqual([teams[0].rosterId, best.nextRank, last.nextRank], [1, 1, 12]);
  for (const key of ["points", "value", "RB", "WR", "TE"]) {
    assert.deepEqual([measure(best, key).place, measure(best, key).third], [1, 0], key);
    assert.deepEqual([measure(last, key).place, measure(last, key).third], [12, 2], key);
  }
  // Fewer picks for its value: the best team again.
  assert.deepEqual([measure(best, "pickShare").place, measure(last, "pickShare").place], [1, 12]);
  // Nobody has rookies: all share first place, in the middle third.
  assert.deepEqual([measure(best, "rookies").place, measure(best, "rookies").shared, measure(best, "rookies").third], [1, true, 1]);
  assert.deepEqual(best.profile.map(row => row.season), [...Array(6).fill("next"), ...Array(3).fill("after")]);
  assert.deepEqual([1, 2, 3, 4, 5, 8, 9].map(place => measure(teams.find(row => row.rosterId === place), "points").third), [0, 0, 0, 0, 1, 1, 2]);
});

test("every rate is highest for the third the profile asks for", () => {
  for (const { key, rates } of T.PROFILE) assert.ok(rates[0] > rates[1] && rates[1] > rates[2] && rates[0] > 8 && rates[2] < 8, key);
});

test("only for the kinds of league that were tested", () => {
  const outlook = (teams, scored = true) => ({ scored, teams: Array(teams).fill({}) }), dynasty = { settings: { type: 2 } };
  assert.equal(T.why({ league: dynasty, outlook: outlook(12) }), "");
  assert.equal(T.why({ league: { settings: { type: 2, best_ball: 1 } }, outlook: outlook(10) }), "");
  for (const type of [0, 1, 3, undefined]) assert.equal(T.why({ league: { settings: { type } }, outlook: outlook(12) }), "type");
  assert.equal(T.why({ league: dynasty, outlook: null }), "points");
  assert.equal(T.why({ league: dynasty, outlook: outlook(12, false) }), "quarterback");
  assert.deepEqual([8, 9, 10, 14, 15].map(teams => T.why({ league: dynasty, outlook: outlook(teams) })), ["size", "size", "", "", "size"]);
});

test("whole percents, and never 0%", () => {
  assert.deepEqual([.2949, .085, .0149, .01, .0099, .0001].map(T.percent), ["29%", "9%", "1%", "1%", "under 1%", "under 1%"]);
});

test("the page loads the section's files, and the site has them", () => {
  const page = fs.readFileSync(`${__dirname}/index.html`, "utf8"), order = ["best_deals.js", "best_deals_view.js", "title_chance.js", "title_profile_view.js"].map(file => page.indexOf(`<script src="${file}">`));
  assert.ok(order.every((at, i) => at > 0 && (!i || at > order[i - 1])));
  assert.match(page, /href="title_profile\.css"/);
  assert.match(fs.readFileSync(`${__dirname}/prepare_command_center_pages.js`, "utf8"), /"title_profile\.css"/);
});
