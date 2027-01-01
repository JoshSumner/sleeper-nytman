"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const T = require("./title_chance.js");

// A league of the study as it was in January 2026: [points, points expected next season
// and the one after, value, picks] per team. The chances, in percent, were worked out by
// the study's own program, not by this module.
const JANUARY = [[161.63, 132.28, 107.94, 3792, 426], [141, 115.97, 92.74, 2157, 655], [155.56, 127.24, 106.04, 3090, 516], [141.68, 119.65, 99.74, 2824, 586], [140.58, 109.22, 83.49, 1757, 900],
  [138.6, 111.33, 90.86, 2432, 752], [120.68, 95.31, 75.28, 1963, 683], [150.21, 127.33, 102.26, 2786, 538], [138.43, 110.93, 89.11, 2216, 714], [128.36, 105.05, 86.38, 2206, 689],
  [145.35, 113.76, 89.85, 2449, 431], [142.66, 114.68, 93.14, 2419, 619]];
const NEXT = [49.39, 11.88, 30.85, 19.1, 8.26, 11.41, 3.32, 27.44, 9.66, 6.68, 9.85, 12.16], AFTER = [25.15, 15.74, 27.1, 21.55, 16.63, 18.68, 5.15, 22.14, 14.7, 11.38, 6.91, 14.87];
const DRAFTED = [65.83, 8.41, 35.04, 14.58, 6.03, 9.21, 2.53, 21.7, 7.72, 4.56, 13.17, 11.22];
const parts = () => JANUARY.map(([points, expected, expectedAfter, value, picks]) => ({ points, expected, expectedAfter, value, picks }));
const close = (list, expected) => list.forEach((n, i) => assert.ok(Math.abs(100 * n - expected[i]) < .006, `${i}: ${100 * n} against ${expected[i]}`));
const sum = list => list.reduce((total, n) => total + n, 0);

const player = (id, position, points, value, age = 25, extra = {}) => ({ id, position, eligible: [position], points, value, age: String(age), ...extra });
const slots = ["QB", "RB", "WR", "TE", "SUPER_FLEX"];
// n = 0 is the best team.
const team = (n, extra = []) => ({ rosterId: n + 1, picks: 300 + 10 * n, players: [player(`q${n}`, "QB", 22 - n, 500 - 20 * n), player(`b${n}`, "RB", 16 - n, 300 - 10 * n),
  player(`w${n}`, "WR", 17 - n, 400 - 10 * n), player(`t${n}`, "TE", 12 - n / 2, 200 - 10 * n), player(`s${n}`, "QB", 18 - n, 250 - 10 * n), ...extra] });
const league = (count = 12) => Array.from({ length: count }, (_, n) => team(n));

test("a league of the study gets the chances of the study", () => {
  const [next, after] = T.both(parts()).map(T.finals);
  close(next, NEXT);
  close(after, AFTER);
  close(T.finals(T.both(parts(), true)[0]), DRAFTED);
});

test("the chance of the championship game: the two places, drawn one after the other", () => {
  // Every order of two teams, added up one by one.
  const strengths = [.5, .3, .15, .05], drawn = strengths.map(() => 0);
  strengths.forEach((a, i) => strengths.forEach((b, j) => {
    if (i === j) return;
    drawn[i] += a * b / (1 - a);
    drawn[j] += a * b / (1 - a);
  }));
  T.finals(strengths).forEach((n, i) => assert.ok(Math.abs(n - drawn[i]) < 1e-12 && n > strengths[i] && n < 1));
  // rise is the slope of that chance.
  const [base] = T.both(parts()), step = 1e-6;
  for (const i of [0, 5, 6]) {
    const raw = base.map((n, j) => n * Math.exp(j === i ? step : 0)), all = sum(raw), moved = T.finals(raw.map(n => n / all))[i];
    assert.ok(Math.abs((moved - T.finals(base)[i]) / step - T.rise(base, i)) < 1e-5, String(i));
  }
});

test("the chances of a league add up to 2, and equal teams have the same", () => {
  for (const count of [10, 12, 14]) {
    const { teams, average } = T.league({ teams: league(count), slots });
    assert.ok(Math.abs(sum(teams.map(row => row.next)) - 2) < 1e-9);
    assert.ok(Math.abs(sum(teams.map(row => row.after)) - 2) < 1e-9);
    assert.equal(average, 2 / count);
  }
  const same = T.league({ teams: Array.from({ length: 10 }, (_, n) => ({ ...team(0), rosterId: n + 1 })), slots });
  for (const row of same.teams) assert.ok(Math.abs(row.next - .2) < 1e-9 && Math.abs(row.after - .2) < 1e-9 && row.nextRank === 1);
});

test("points, value and picks raise a chance, and picks count more for the season after", () => {
  const base = T.both(parts()), change = changes => {
    const teams = parts();
    for (const [key, by] of Object.entries(changes)) teams[5][key] += by;
    return T.both(teams).map((list, i) => list[5] - base[i][5]);
  };
  for (const changes of [{ expected: 8, expectedAfter: 8 }, { value: 400 }, { picks: 200 }]) for (const gain of change(changes)) assert.ok(gain > 0, JSON.stringify(changes));
  const [picksNext, picksAfter] = change({ picks: 200 }), [valueNext, valueAfter] = change({ value: 400 });
  assert.ok(picksAfter > picksNext && valueNext > valueAfter);
});

test("after the rookie draft picks no longer count for the next season", () => {
  const [next, after] = T.both(parts(), true), other = parts();
  other[5].picks += 500;
  const [nextToo, afterToo] = T.both(other, true);
  assert.deepEqual(nextToo, next);
  assert.ok(afterToo[5] > after[5]);
  assert.notDeepEqual(next, T.both(parts())[0]);
});

test("trades: no change is no change, a league still has the strength of 1, and picks count far less than in the level", () => {
  const before = parts(), [next, after] = T.both(before), per = T.slopes(before, false);
  T.traded(before, parts(), next, per.next).forEach((n, i) => assert.ok(Math.abs(n - next[i]) < 1e-12));
  const now = parts(), more = parts();
  Object.assign(now[5], { expected: now[5].expected + 8, expectedAfter: now[5].expectedAfter + 8 });
  more[5].picks += 200;
  for (const [strengths, slopes] of [[next, per.next], [after, per.after]]) {
    const changed = T.traded(before, now, strengths, slopes);
    assert.ok(Math.abs(sum(changed) - 1) < 1e-9 && changed[5] > strengths[5] && changed[0] < strengths[0]);
  }
  // Teams that traded for picks hardly got further two seasons later.
  const traded = T.traded(before, more, after, per.after)[5] - after[5], level = T.both(more)[1][5] - after[5];
  assert.ok(traded > 0 && traded < level / 3);
  // Leagues where every team has the same picks: a pick must not count without limit.
  const same = parts().map(team => ({ ...team, picks: 500 }));
  assert.equal(T.slopes(same, false).after.picks, T.WEIGHTS.afterTraded.picks / 60);
  assert.deepEqual(Object.keys(T.slopes(before, true).next), ["points", "value"]);
  // A pick does nothing for the next season, and no trade makes a chance certain.
  assert.deepEqual(T.traded(before, more, next, per.next).map(n => n.toFixed(9)), next.map(n => n.toFixed(9)));
  const huge = parts();
  huge[5].expected += 500;
  assert.ok(T.traded(before, huge, next, per.next)[5] < .3);
});

test("trades in a league of the study get the chances of the study", () => {
  const before = parts(), [next, after] = T.both(before), per = T.slopes(before, false), now = parts();
  for (const [i, expected, expectedAfter, value, picks] of [[5, 8, 6, 200, -150], [0, -5, -4, -200, 150]]) {
    now[i].expected += expected;
    now[i].expectedAfter += expectedAfter;
    now[i].value += value;
    now[i].picks += picks;
  }
  close(T.finals(T.traded(before, now, next, per.next)), [37.04, 12.24, 31.6, 19.64, 8.51, 19.88, 3.43, 28.14, 9.96, 6.89, 10.15, 12.53]);
  close(T.finals(T.traded(before, now, after, per.after)), [22.99, 15.64, 26.93, 21.41, 16.52, 21.87, 5.11, 21.99, 14.6, 11.3, 6.86, 14.77]);
});

test("the points expected of a player go by his age, as in Trade Suggestions", () => {
  const { nextSeason } = require("./team_outlook.js"), back = player("b", "RB", 16, 0, 28);
  assert.equal(T.expected(back, 0), 16);
  assert.equal(T.expected(back, 1), nextSeason(16, "RB", 28));
  assert.equal(T.expected(back, 2), nextSeason(nextSeason(16, "RB", 28), "RB", 29));
  assert.equal(T.expected(player("x", "RB", null, 0), 2), null);
  assert.equal(T.expected(player("y", "RB", 16, 0, ""), 1), nextSeason(16, "RB", null));
});

test("what counts of a team: the best lineup at full strength, today and by age, and value", () => {
  const own = [player("q", "QB", 20, 400, 30), player("b", "RB", 15, 200, 22, { out: true, share: .1 }), player("w", "WR", 14, 100, 29), player("taxi", "WR", 9, 50, 21, { taxi: true }),
    player("rookie", "WR", null, 150, 22, { rookie: true }), player("worthless", "TE", 6, 0, 33), player("unknown", "TE", 5, null, "")];
  const f = T.features(own, 250, ["QB", "RB", "WR", "FLEX", "TE"]);
  // The hurt back starts, the player on the taxi squad fills the flex spot, and no points is not zero points for him.
  assert.equal(f.points, 20 + 15 + 14 + 9 + 6);
  assert.equal(f.value, 900);
  assert.ok(f.expected < f.points && f.expectedAfter < f.expected);
  assert.deepEqual([f.QB, f.RB, f.WR, f.TE], [400, 200, 300, 0]);
  assert.equal(f.pickShare, 250 / 1150);
  assert.equal(f.young, 400 / 900);
  assert.equal(f.rookies, 1);
  // 29 is old for a receiver who scores; the tight end of 33 scores too little.
  assert.equal(f.veterans, 1);
});

test("an empty team or an unknown age gives no NaN", () => {
  const empty = T.features([], 0, slots);
  assert.deepEqual([empty.points, empty.expected, empty.expectedAfter, empty.value, empty.pickShare, empty.young], [0, 0, 0, 0, 0, 0]);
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
  for (const { key, rates } of T.PROFILE) assert.ok(rates[0] > rates[1] && rates[1] > rates[2] && rates[0] > 17 && rates[2] < 17 && Math.abs(sum(rates) / 3 - 17) <= 1, key);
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
  const page = fs.readFileSync(`${__dirname}/index.html`, "utf8"), order = ["best_deals.js", "best_deals_view.js", "title_chance.js", "title_plan.js", "title_profile_view.js", "title_plan_view.js"].map(file => page.indexOf(`<script src="${file}">`));
  assert.ok(order.every((at, i) => at > 0 && (!i || at > order[i - 1])));
  assert.match(page, /href="title_profile\.css"/);
  assert.match(fs.readFileSync(`${__dirname}/prepare_command_center_pages.js`, "utf8"), /"title_profile\.css"/);
});
