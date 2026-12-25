"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const history = require("./value_history.js");

const days = [["2026-10-01", { a: 100, b: 50 }], ["2026-10-08", { a: 200 }], ["2026-10-15", { b: 80 }], ["2026-10-22", { a: 150, late: 90 }]]
  .map(([date, values]) => ({ date, values }));
const box = { left: 0, right: 210, top: 0, bottom: 100 };

test("a day without a value is a gap, never zero", () => {
  assert.deepEqual(history.series(days, "a").map(point => point.value), [100, 200, null, 150]);
  assert.deepEqual(history.series(days, "late").map(point => point.value), [90]);
  assert.deepEqual(history.series(days, "nobody"), []);
  const chart = history.chart(history.series(days, "a"), box);
  assert.deepEqual(chart.lines.map(line => line.map(point => point.x)), [[0, 70], [210]]);
  assert.equal(chart.points.length, 3);
});

test("values count from waiver level, and below it is zero, not a gap", () => {
  assert.deepEqual(history.series(days, "a", 120).map(point => point.value), [0, 80, null, 30]);
  assert.equal(history.change(history.series(days, "a", 120)).change, 30);
  const flat = history.chart(history.series(days, "a", 500), box);
  assert.deepEqual(flat.points.map(point => point.y), [100, 100, 100]);
});

test("the change compares the first and last known values", () => {
  assert.equal(history.change(history.series(days, "a")).change, 50);
  assert.equal(history.change(history.series(days, "late")), null);
  assert.equal(history.chart(history.series(days, "late"), box), null);
});

test("the scale starts at zero and fits the slot price", () => {
  const plain = history.chart(history.series(days, "a"), box);
  assert.deepEqual(plain.grid.map(line => line.value), [0, 50, 100, 150, 200]);
  assert.equal(plain.points[1].y, 0);
  const marked = history.chart(history.series(days, "a"), { ...box, mark: 563 });
  assert.equal(marked.grid.at(-1).value, 600);
  assert.ok(marked.y(563) > 0);
});

test("many days show only the last dot", () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), values: { a: 100 + i } }));
  const chart = history.chart(history.series(many, "a"), box);
  assert.equal(chart.dots.length, 1);
  assert.equal(chart.dots[0].value, 159);
  assert.equal(chart.points.length, 60);
});

test("damaged files are refused", () => {
  const line = day => JSON.stringify(day);
  assert.equal(history.parse(days.map(line).join("\n") + "\n").length, 4);
  for (const text of ["", "{", line(days[1]) + "\n" + line(days[0]), line({ date: "2026-10-01", values: { a: 0 } }), line({ date: "soon", values: {} })]) {
    assert.throws(() => history.parse(text));
  }
});

test("the saved file is valid", () => {
  const saved = history.parse(fs.readFileSync(path.join(__dirname, "player_value_history.jsonl"), "utf8"));
  assert.ok(saved.length >= 13);
});
