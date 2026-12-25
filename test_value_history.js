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
  assert.deepEqual(history.series(days, "a", 120).map(point => point.value), [0, 82, null, 30]);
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

// ---- VALUE-CHART.1 ----

test("high and low are the latest of equals, and a flat line has neither", () => {
  const line = values => values.map((value, i) => ({ date: `2026-10-0${i + 1}`, time: i, value }));
  const { high, low } = history.extremes(line([5, 9, null, 2, 9, 2]));
  assert.deepEqual([high.date, low.date], ["2026-10-05", "2026-10-06"]);
  assert.equal(history.extremes(line([4, null, 4])), null);
  assert.equal(history.extremes([]), null);
});

test("the axis names the first and last day and even weeks between, never too many", () => {
  const DAY = 86400000, start = Date.UTC(2026, 9, 1);
  const between = (first, last) => [{ time: first }, { time: last }];
  const label = time => new Date(time).toISOString().slice(5, 10);
  assert.deepEqual(history.ticks(between(start, Date.UTC(2026, 11, 25))).map(label), ["10-01", "10-15", "10-29", "11-12", "11-26", "12-10", "12-25"]);
  assert.deepEqual(history.ticks(between(start, start + DAY)).map(label), ["10-01", "10-02"]);
  for (let days = 2; days < 1200; days++) {
    const times = history.ticks(between(start, start + days * DAY)), gaps = times.slice(1).map((time, i) => time - times[i]);
    assert.ok(times.length <= 7 && times[0] === start && times.at(-1) === start + days * DAY, String(days));
    if (gaps.length > 1) assert.ok(gaps.at(-1) >= .6 * gaps[0], `${days}: the last label has room`);
  }
});

test("NFL weeks run Tuesday to Monday and stop after 18", () => {
  assert.deepEqual(["2026-09-07", "2026-09-08", "2026-10-01", "2026-12-25", "2026-12-29", "2027-01-11", "2027-01-12", "2025-09-02", "2027-07-01"].map(history.nflWeek),
    [null, 1, 4, 16, 17, 18, null, 1, null]);
});

test("a low point at the bottom is labeled inside the chart, clear of his line", () => {
  // Pat Bryant on 2026-12-25: the label used to land on the dates.
  const ys = [126, 108, 104, 139, 133, 153, 132, 120, 108, 108, 103, 69, 69, 64], area = { left: 38, right: 309, bottom: 176 };
  const dots = ys.map((y, i) => ({ x: 38 + i * 271 / 13, y })), low = dots[5];
  const [label] = history.placeLabels({ ...area, dots, lines: [{ key: "own", text: "2027 4.01: 6", y: 169 }], marks: [{ key: "low", text: "Low 19", above: false, ...low }] });
  assert.ok(label.y <= 173 && (label.y < 169 - 2 || label.y - 9 > 169));
  for (const [i, to] of dots.slice(1).entries()) for (let t = 0; t <= 1; t += .02) {
    const x = dots[i].x + (to.x - dots[i].x) * t, y = dots[i].y + (to.y - dots[i].y) * t;
    assert.ok(!(x > label.x && x < label.x + label.size && y > label.y - 8 && y < label.y), "his line runs through the label");
  }
});

test("labels stay inside, off the pick lines and off each other", () => {
  const area = { left: 34, right: 311, bottom: 176 };
  for (let run = 0; run < 400; run++) {
    const random = n => (run * 7919 + n * 104729) % 1000 / 1000;
    const dots = Array.from({ length: 14 }, (_, i) => ({ x: 34 + i * 277 / 13, y: 30 + random(i) * 130 }));
    const high = dots.reduce((a, b) => b.y < a.y ? b : a), low = dots.reduce((a, b) => b.y > a.y ? b : a);
    const lines = [{ key: "own", text: "2027 1.01: 514", y: 30 + random(20) * 60 }, { key: "other", text: "2027 2.01: 127", y: 125 + random(21) * 40 }];
    const labels = history.placeLabels({ ...area, lines, dots, marks: [{ key: "high", text: "High 565", above: true, ...high }, { key: "low", text: "Low 429", above: false, ...low }] });
    assert.equal(labels.length, 4);
    for (const label of labels) assert.ok(label.x >= 34 && label.x + label.size <= 311.01, `${run} ${label.key} inside`);
    for (const label of labels.slice(0, 2)) assert.ok(lines.every(line => line.y <= label.y - 9 || line.y >= label.y + 3), `${run} ${label.key} not struck out`);
    const [first, second] = labels.slice(2);
    for (const line of [first, second]) for (const mark of labels.slice(0, 2)) {
      assert.ok(line.x + line.size <= mark.x || mark.x + mark.size <= line.x || Math.abs(line.y - mark.y) >= 11, `${run} ${line.key} over ${mark.key}`);
    }
  }
});
