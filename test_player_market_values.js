"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const market = require("./player_market_values.js");

const row = (id, name, position, value, tier, more = {}) =>
  ({ id, name, position, positionRank: 1, team: "CHI", age: 25, rookie: false, value, low: value - 5, high: value + 5, trades: 20, tier, trend: 0, move: 0, points: value - 100, ...more });
const rows = [
  row("1", "Caleb Williams", "QB", 800, 1, { move: 86 }),
  row("2", "Jeremiyah Love", "RB", 500, 2, { rookie: true, team: "ARI", trend: null, move: null }),
  row("2027 R1 early", "2027 early 1st", "PICK", 370, 2, { team: null, age: null }),
  row("3", "Tyler Shough", "QB", 190, 3, { team: "NO", move: -90 })
];

test("filters by position, view and search", () => {
  const names = options => market.select(rows, options).map(item => item.id);
  assert.deepEqual(names(), ["1", "2", "2027 R1 early", "3"]);
  assert.deepEqual(names({ position: "QB" }), ["1", "3"]);
  assert.deepEqual(names({ view: "rookies" }), ["2"]);
  assert.deepEqual(names({ view: "trending" }), ["1", "3"]);
  assert.deepEqual(names({ query: "no" }), ["3"]);
  assert.deepEqual(names({ query: "pick" }), ["2027 R1 early"]);
  assert.deepEqual(names({ query: "2027" }), ["2027 R1 early"]);
});

test("groups by tier and orders the movers", () => {
  assert.deepEqual(market.groupByTier(rows).map(group => [group.tier, group.rows.length]), [[1, 1], [2, 2], [3, 1]]);
  const { up, down } = market.movers([...rows, row("4", "A B", "WR", 10, 4, { move: 90 })]);
  assert.deepEqual([up.map(item => item.id), down.map(item => item.id)], [["4", "1"], ["3"]]);
});

test("tier colors run from green to red and stay in range", () => {
  assert.equal(market.tierColor(1), "rgb(34,197,94)");
  assert.equal(market.tierColor(19), "rgb(255,69,79)");
  assert.equal(market.tierColor(40), market.tierColor(19));
  assert.equal(new Set(Array.from({ length: 19 }, (_, i) => market.tierColor(i + 1))).size, 19);
});

test("a pick two drafts out is worth an average pick of the next draft's round, never less than in trades", () => {
  const pick = (id, value, tier, trend = 0) => ({ id, value, low: value - 10, high: value + 10, trades: 20, tier, trend });
  const build = list => {
    const data = { assets: [{ id: "1", name: "Star", position: "QB" }, ...list.map(item => ({ id: item.id, name: item.id, position: "PICK" }))],
      periods: [{ days: 28, spotCost: 100, rows: [pick("1", 330, 3), ...list] }] };
    return new Map(market.periodRows(data, data.periods[0]).map(item => [item.id, item]));
  };
  const next = [pick("2027 R1 early", 400, 1), pick("2027 R1 mid", 320, 4), pick("2027 R1 late", 300, 5), pick("2027 R2", 200, 6), pick("2027 R3", 130, 7)];
  const rows = build([...next, pick("2028 R1", 280, 5, 10), pick("2028 R2", 170, 6), pick("2028 R3", 140, 7), pick("2028 R4", 110, 8), pick("2029 R1", 250, 6)]);
  const first = rows.get("2028 R1");
  assert.deepEqual([first.value, first.points, first.traded, first.tradedPoints, first.tier], [340, market.above(340, 100), 280, market.above(280, 100), 1]);
  // Above the late and mid 1sts, and above a player worth less. Range and trend stay from trades.
  assert.deepEqual([...rows.keys()].slice(0, 4), ["2027 R1 early", "2028 R1", "1", "2027 R1 mid"]);
  assert.deepEqual([first.low, first.high, first.move], [270, 290, market.above(280, 100) - market.above(280 / 1.1, 100)]);
  assert.equal(rows.get("2028 R2").value, 200);
  // Already higher in trades, no price for the round, and three drafts out: unchanged.
  for (const [id, value] of [["2028 R3", 140], ["2028 R4", 110], ["2029 R1", 250], ["2027 R1 mid", 320]]) {
    assert.deepEqual([rows.get(id).value, rows.get(id).traded], [value, undefined]);
  }
  // Once 2028 itself has early and late picks, the rule moves on to 2029.
  const later = build([pick("2028 R1 early", 420, 1), pick("2028 R1 late", 300, 4), pick("2028 R1", 290, 5), pick("2029 R1", 280, 5)]);
  assert.deepEqual([later.get("2028 R1").value, later.get("2029 R1").value], [290, Math.round((420 + 300 + 290) / 3)]);
  // No early, mid or late 1st anywhere: prices from trades.
  assert.equal(build([pick("2027 R1", 350, 2), pick("2028 R1", 280, 5)]).get("2028 R1").value, 280);
});

test("a missing period falls back to the nearest one, and rows get names and ranks", () => {
  const data = { assets: rows.map(({ id, name, position }) => ({ id, name, position })), periods: [
    { days: 28, rows: [{ id: "3", value: 190 }, { id: "1", value: 800 }, { id: "gone", value: 5 }] }, { days: 56, rows: [] }] };
  assert.equal(market.pickPeriod(data, 56).days, 56);
  assert.equal(market.pickPeriod(data, 14).days, 28);
  assert.deepEqual(market.periodRows(data, data.periods[0]).map(item => [item.name, item.overall, item.positionRank]),
    [["Caleb Williams", 1, 1], ["Tyler Shough", 2, 2]]);
  assert.deepEqual([null, "28", "30"].map(market.isPeriod), [false, true, false]);
});

test("values show as points above waiver level, always from the 4-week cost", () => {
  const priced = (id, value, trend) => ({ id, value, low: value - 30, high: value + 30, trend });
  const data = { assets: rows.map(({ id, name, position }) => ({ id, name, position })), periods: [
    { days: 14, spotCost: 150, rows: [priced("1", 330, 10), priced("2", 121, 10), priced("2027 R1 early", 110, -50), priced("3", 90, null)] },
    { days: 28, spotCost: 110, rows: [priced("1", 300, 0)] }] };
  assert.equal(market.waiverLevel(data), 110);
  assert.deepEqual(market.periodRows(data, data.periods[0]).map(item => [item.value, item.points, item.lowPoints, item.highPoints, item.move]), [
    [330, 234, 200, 268, 34],       // 300 before, which is 200 points
    [121, 11, 0, 41, 11],           // up from waiver level
    [110, 0, 0, 30, -113],          // 220 before
    [90, 0, 0, 10, null]            // unknown stays unknown
  ]);
  // A file from before the trade calculator shows values as they are.
  assert.equal(market.waiverLevel({ periods: [{ days: 28, rows: [] }] }), 0);
});

test("the change always shows, a move only when it is clear, with percent and places", () => {
  const list = [["a", 400, 0, false], ["b", 300, 50, true], ["c", 250, 5, false], ["d", 240, -30, true], ["e", 120, 300, true], ["f", 118, null]];
  const data = { assets: list.map(([id]) => ({ id, name: id, position: id === "f" ? "RB" : "WR" })), periods: [{ days: 28, spotCost: 100,
    rows: list.map(([id, value, trend, clear]) => ({ id, value, low: value, high: value, trend, ...(clear === undefined ? {} : { clear }) })) }] };
  const points = value => market.above(value, 100), shown = market.periodRows(data, data.periods[0]);
  assert.deepEqual(shown.map(row => [row.id, row.change, row.move, row.changePercent, row.rankChange]), [
    ["a", 0, 0, 0, 0],
    ["b", points(300) - points(200), points(300) - points(200), Math.round((points(300) / points(200) - 1) * 100), 2],   // passed c and d
    ["c", points(250) - points(250 / 1.05), 0, Math.round((points(250) / points(250 / 1.05) - 1) * 100), 1],              // could be chance; passed d
    ["d", points(240) - points(240 / .7), points(240) - points(240 / .7), Math.round((points(240) / points(240 / .7) - 1) * 100), -2],
    ["e", points(120), points(120), null, 0],                                                                                   // from waiver level: no percentage
    ["f", null, null, null, null]
  ]);
  assert.deepEqual(market.select(shown, { view: "trending" }).map(row => row.id), ["b", "d", "e"]);
});

test("the top is raised the most, small pieces hardly move, and order never changes", () => {
  assert.deepEqual([0, 30, 100, 200, 400, 600, 809].map(points => market.above(110 + points, 110)), [0, 30, 103, 211, 446, 703, 996]);
  assert.deepEqual([market.above(50, 110), market.above(919, 0)], [0, 919]);
  for (let value = 1; value < 1500; value++) assert.ok(market.above(value + 1, 110) >= market.above(value, 110));
});

test("volume lists rising players first and picks only when asked", () => {
  const list = [row("a", "A A", "QB", 9, 1, { trades: 60 }), row("b", "B B", "RB", 8, 1, { trades: 30, busy: true }),
    row("2027 R3", "2027 3rd", "PICK", 7, 1, { trades: 600 })];
  const ids = groups => [groups.rising, groups.most].map(group => group.map(item => item.id));
  assert.deepEqual(ids(market.byVolume(list, "All")), [["b"], ["a"]]);
  assert.deepEqual(ids(market.byVolume(list.slice(2), "PICK")), [[], ["2027 R3"]]);
});

test("trades put the player's side first; unlisted players are not counted as zero", () => {
  const data = { schemaVersion: 1, names: { "9": "Deep Bench" }, trades: [[100, ["2", "9"], ["1"]], [200, ["1"], ["2027 R1 early"]], [300, ["2"], ["3"]]] };
  const found = market.tradesFor(data, "1", new Map(rows.map(item => [item.id, item])));
  assert.deepEqual(found.map(trade => trade.time), [200, 100]);
  assert.equal(market.tradesFor(data, "1", new Map(), 150).length, 1);
  assert.equal(found[1].mine.assets[0].id, "1");
  // Each side runs from most to least valuable, with unlisted players last.
  const mixed = { ...data, trades: [[100, ["9", "3", "2", "1"], ["2027 R1 early"]]] };
  assert.deepEqual(market.tradesFor(mixed, "3", new Map(rows.map(item => [item.id, item])))[0].mine.assets.map(asset => asset.id),
    [...rows].filter(item => ["1", "2", "3"].includes(item.id)).sort((a, b) => b.value - a.value).map(item => item.id).concat("9"));
  assert.deepEqual(mixed.trades[0][1], ["9", "3", "2", "1"]);     // the loaded file is not reordered
  assert.deepEqual(found[1].other, { assets: [{ id: "2", name: "Jeremiyah Love", value: 400 }, { id: "9", name: "Deep Bench", value: null }], total: 400, partial: true });
});

test("rejects damaged files and notices an old one", () => {
  const only = more => [{ days: 28, rows: [{ ...rows[0], ...more }] }];
  const good = { schemaVersion: 1, generatedAt: 1000, assets: rows, periods: only({}) };
  assert.equal(market.validValues(good), true);
  for (const bad of [null, {}, { ...good, periods: [] }, { ...good, assets: null }, { ...good, schemaVersion: 2 }, { ...good, periods: only({ value: 0 }) }, { ...good, periods: only({ trend: "up" }) }]) {
    assert.equal(market.validValues(bad), false);
  }
  assert.equal(market.validTrades({ schemaVersion: 1, trades: [[1, ["1"]]] }), false);
  assert.equal(market.isStale(good, (1000 + 3 * 86400) * 1000), false);
  assert.equal(market.isStale(good, (1000 + 5 * 86400) * 1000), true);
});

test("the published files are valid, belong together and hold no league or manager", () => {
  const read = name => JSON.parse(fs.readFileSync(path.join(__dirname, name), "utf8"));
  const values = read("player_market_values.json"), trades = read("player_market_trades.json");
  assert.equal(market.validValues(values), true);
  assert.equal(market.validTrades(trades), true);
  assert.equal(values.generatedAt, trades.generatedAt);
  assert.equal(Math.max(...values.periods.map(period => period.tradeCount)), trades.trades.length);
  const known = new Set([...values.assets.map(item => item.id), ...Object.keys(trades.names)]);
  assert.ok(trades.trades.every(trade => [...trade[1], ...trade[2]].every(id => known.has(id))));
  assert.ok(trades.trades.every(trade => trade.length === 3));
  assert.deepEqual(Object.keys(trades).sort(), ["generatedAt", "names", "schemaVersion", "trades"]);
});
