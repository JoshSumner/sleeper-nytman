"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const history = require("./pick_history.js");

const NOW = Date.UTC(2026, 11, 25);
const empty = () => Array.from({ length: 48 }, () => ({}));
const curve = Array.from({ length: 48 }, (_, i) => 480 - i * 10);

function fixture() {
  const first = empty(), second = empty(), rookies = empty();
  first[0] = { star: 60, bust: 20, hunter: 20 };
  first[24] = { late: 10, never: 85, rare: 5 };
  second[0] = { steady: 50, faded: 50 };
  rookies[0] = { fresh: 100 };
  return {
    schemaVersion: 1, generatedAt: 1, teams: 12, curve: { seasons: [2025, 2026], trades: 1, values: curve },
    classes: [{ season: 2024, drafts: 100, slots: first }, { season: 2025, drafts: 100, slots: second }, { season: 2026, drafts: 100, slots: rookies }],
    players: { star: ["Star", "QB"], bust: ["Bust", "RB"], hunter: ["Two Way", "DB"], late: ["Late Hit", "WR"], never: ["Never", "TE"],
      rare: ["Rare Hit", "WR"], steady: ["Steady", "WR"], faded: ["Faded", "RB"], fresh: ["Fresh", "RB"] }
  };
}

const rounds = { "2027 R1 early": 440, "2027 R1 mid": 425, "2027 R1 late": 410, "2027 R2 late": 305, "2027 R3": 185, "2027 R4": 65 };
const values = extra => new Map(Object.entries({ ...rounds, "2028 R1": 300, star: 800, steady: 500, faded: 300, late: 420, rare: 900, ...extra }));

test("slot prices keep each round's price today and never rise", () => {
  const { season, prices } = history.slotPrices(fixture(), values());
  assert.equal(season, 2027);
  assert.equal(prices.length, 48);
  // The fixture's rounds average 425, 305, 185 and 65, the curve's own averages.
  assert.deepEqual(prices, curve);
  const cheaper = history.slotPrices(fixture(), values({ "2027 R3": 92.5 })).prices;
  assert.equal(cheaper[24], 120);
  assert.ok(cheaper.every((price, i) => !i || price <= cheaper[i - 1]));
});

test("a round without a price today leaves slot prices unknown", () => {
  const missing = values();
  missing.delete("2027 R4");
  assert.equal(history.slotPrices(fixture(), missing), null);
  assert.equal(history.slotPrices(fixture(), new Map()), null);
  // An older season that is only partly priced is passed over.
  assert.equal(history.slotPrices(fixture(), values({ "2026 R1": 500 })).season, 2027);
});

test("a slot's percentages count each year the same; unknown positions are left out", () => {
  const { prices } = history.slotPrices(fixture(), values());
  const slot = history.slotHistory(fixture(), values(), prices, 0, NOW);
  assert.equal(slot.slot, "1.01");
  assert.equal(slot.picks, 180);                       // 200 less 20 of the DB
  assert.deepEqual(slot.shares, { more: .375, same: .25, less: .25, none: .125 });
  assert.deepEqual(slot.gainers.map(player => player.name), ["Star"]);
  assert.deepEqual(slot.busts.map(player => [player.name, player.value]), [["Bust", null], ["Faded", 300]]);
  assert.equal(slot.busts[0].change, null);
  assert.ok(!JSON.stringify(slot).includes("Fresh"), "the class that is still playing its first season waits");
});

test("a class with ten times the drafts weighs the same, and an empty one is skipped", () => {
  const { prices } = history.slotPrices(fixture(), values()), larger = fixture();
  larger.classes[1].drafts = 1000;
  larger.classes[1].slots[0] = { steady: 500, faded: 500 };
  const read = data => [history.slotHistory(data, values(), prices, 0, NOW).shares, history.roundFlows(data, values(), prices, NOW)[0].shares];
  assert.deepEqual(read(larger), read(fixture()));
  // Nobody was taken at 3.01 in the second class, so only the first counts.
  assert.equal(history.slotHistory(fixture(), values(), prices, 24, NOW).shares.none, .85);
});

test("the 15% band is inclusive and rarely taken players stay off the lists", () => {
  const { prices } = history.slotPrices(fixture(), values());
  const at = value => history.slotHistory(fixture(), values({ steady: value }), prices, 0, NOW).shares.same > 0;
  assert.equal(at(552), true);
  assert.equal(at(553), false);
  assert.equal(at(408), true);
  assert.equal(at(407), false);
  const slot = history.slotHistory(fixture(), values(), prices, 24, NOW);
  assert.deepEqual(slot.gainers.map(player => player.name), ["Late Hit"]);
  assert.equal(slot.shares.more, .15);                 // the rare hit still counts
});

test("round flows show which pick each player is worth now", () => {
  const { prices } = history.slotPrices(fixture(), values());
  const [first, second, third] = history.roundFlows(fixture(), values(), prices, NOW);
  assert.deepEqual(first.shares, { top: .625, 1: 0, 2: .25, 3: 0, 4: 0, none: .125 });
  assert.equal(second.picks, 0);
  assert.ok(Object.values(second.shares).every(share => share === 0));
  assert.deepEqual(third.shares, { top: .05, 1: .1, 2: 0, 3: 0, 4: 0, none: .85 });
});

test("the market list names the next draft's picks by slot, in the right tiers", () => {
  const row = (id, value, tier) => ({ id, name: id, position: "PICK", value, tier });
  const rows = [row("star", 800, 1), row("2027 R1 early", 440, 2), row("2027 R1 mid", 425, 2), row("2027 R1 late", 410, 3),
    row("2027 R2 late", 305, 4), row("2028 R1", 300, 4), row("2027 R3", 185, 5), row("2027 R4", 65, 6), row("2027 R5", 60, 6)];
  const market = history.withSlots(fixture(), rows, NOW), ids = market.rows.map(item => item.id);
  assert.equal(market.season, 2027);
  assert.equal(market.rows.filter(item => item.slot !== undefined).length, 48);
  assert.deepEqual(ids.filter(id => id.startsWith("20")), ["2028 R1", "2027 R5"]);
  assert.ok(market.rows.every((item, i, all) => !i || (item.value <= all[i - 1].value && item.tier >= all[i - 1].tier)));
  const parents = ["1.01", "1.04", "1.05", "1.12", "2.01", "3.07"].map(slot => market.rows.find(item => item.id === `slot ${slot}`).parent.id);
  assert.deepEqual(parents, ["2027 R1 early", "2027 R1 early", "2027 R1 mid", "2027 R1 late", "2027 R2 late", "2027 R3"]);
  assert.equal(history.slotIndex("3.07"), 30);
  assert.equal(history.withSlots(fixture(), rows, NOW, value => value - 100).rows.find(item => item.id === "slot 1.01").points, 380);
  const missing = rows.filter(item => item.id !== "2027 R4");
  assert.deepEqual(history.withSlots(fixture(), missing, NOW), { rows: missing, prices: null, season: null });
});

test("a class counts after its first season", () => {
  const seasons = now => history.finishedClasses(fixture(), now).map(item => item.season);
  assert.deepEqual(seasons(NOW), [2024, 2025]);
  assert.deepEqual(seasons(Date.UTC(2027, 1, 14, 23)), [2024, 2025]);
  assert.deepEqual(seasons(Date.UTC(2027, 1, 15)), [2024, 2025, 2026]);
});

test("draft origin gives a slot only for players most drafts took", () => {
  assert.deepEqual(history.draftOrigin(fixture(), "star"), { season: 2024, share: .6, slot: "1.01" });
  assert.deepEqual(history.draftOrigin(fixture(), "late"), { season: 2024, share: .1, slot: null });
  assert.equal(history.draftOrigin(fixture(), "veteran"), null);
});

test("the second pick line is the same slot in the round closest to his value", () => {
  const points = Array.from({ length: 48 }, (_, i) => i < 12 ? 500 - i * 30 : i < 24 ? 130 - (i - 12) * 5 : i < 36 ? 45 - (i - 24) * 3 : 0);
  const lines = (slot, value) => { const { own, other } = history.referenceSlots(points, slot, value); return [own?.slot, own?.value, other?.slot, other?.value]; };
  assert.deepEqual(lines("1.01", 469), ["1.01", 500, "2.01", 130]);
  assert.deepEqual(lines("2.02", 401), ["2.02", 125, "1.02", 470]);
  assert.deepEqual(lines("3.10", 260), ["3.10", 18, "1.10", 230]);     // more than one round above
  assert.deepEqual(lines("2.05", 60), ["2.05", 110, "3.05", 33]);
  assert.deepEqual(lines("2.12", 0), ["2.12", 75, "3.12", 12]);
  assert.deepEqual(lines("4.01", 0), ["4.01", 0, "3.01", 45]);
  assert.deepEqual(lines(null, 141), [undefined, undefined, "2.01", 130]);     // a veteran
  assert.deepEqual(history.referenceSlots(points.map(() => 0), null, 50), { own: null, other: null });
  assert.deepEqual([469, 130, 1, 0, null, 900].map(value => history.closestSlot(points, value)), ["1.02", "2.01", "3.12", null, null, "1.01"]);
  assert.deepEqual(history.roundBands(points).map(band => [band.top, band.bottom]), [[500, 170], [170, 75], [75, 0]]);
});

test("damaged files are refused", () => {
  assert.equal(history.validHistory(fixture()), true);
  const damaged = change => { const data = fixture(); change(data); return history.validHistory(data); };
  assert.equal(history.validHistory(null), false);
  assert.equal(damaged(data => { data.curve.values = [...curve].reverse(); }), false);
  assert.equal(damaged(data => { data.classes[0].slots.pop(); }), false);
  assert.equal(damaged(data => { delete data.players.star; }), false);
  assert.equal(damaged(data => { data.classes = []; }), false);
});

test("the saved file works with today's published values", () => {
  const read = name => JSON.parse(fs.readFileSync(path.join(__dirname, name), "utf8"));
  const data = read("rookie_draft_history.json"), market = read("player_market_values.json");
  assert.equal(history.validHistory(data), true);
  assert.deepEqual(data.classes.slice(0, 6).map(item => item.season), [2021, 2022, 2023, 2024, 2025, 2026]);
  assert.ok(data.classes.every(item => item.drafts >= 20));
  assert.ok(data.curve.values[0] > 3 * data.curve.values[47]);
  // Values change every night, and early in a season a period may be missing.
  for (const period of market.periods) {
    const today = new Map(period.rows.map(row => [row.id, row.value])), priced = history.slotPrices(data, today);
    if (!priced) continue;
    for (const flow of history.roundFlows(data, today, priced.prices, NOW)) {
      assert.ok(flow.picks > 1000);
      assert.ok(Math.abs(Object.values(flow.shares).reduce((sum, share) => sum + share, 0) - 1) < 1e-9);
    }
  }
});
