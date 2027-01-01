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

// ---- VALUE-HISTORY.2 ----

const weekly = (count, value, end = Date.UTC(2026, 11, 27)) => Array.from({ length: count }, (_, i) => {
  const time = end - (count - 1 - i) * 7 * 86400000;
  return { date: new Date(time).toISOString().slice(0, 10), time, value: value(i) };
});

test("a view starts at its first known value and offers only longer views that add something", () => {
  const long = weekly(91, i => i === 77 ? null : 100 + i);
  assert.deepEqual(history.ranges(long), [92, 366, Infinity]);
  assert.equal(history.within(long, 92).length, 13);
  assert.equal(history.within(long, 92)[0].value, 178);
  assert.equal(history.within(long, Infinity).length, 91);
  assert.deepEqual(history.ranges(weekly(10, i => 100 + i)), [92]);
  assert.deepEqual(history.ranges(weekly(30, i => 100 + i)), [92, 366]);
  // Nothing in the last 3 months: the first view is a longer one.
  assert.deepEqual(history.ranges(weekly(91, i => i < 60 ? 100 : null)), [366, Infinity]);
  assert.deepEqual(history.ranges(weekly(1, () => 5)), []);
  assert.deepEqual(history.ranges([]), []);
});

test("smoothing drops one odd week, keeps real moves, gaps and both ends", () => {
  const smooth = values => history.smooth(values.map(value => ({ value })));
  assert.deepEqual(smooth([50, 52, 300, 54, 56]).map(point => point.value), [50, 52, 54, 56, 56]);
  assert.deepEqual(smooth([50, 52, 200, 210, 220]).map(point => point.value), [50, 52, 200, 210, 220]);
  assert.deepEqual(smooth([10, 90, null, 40, 5, 60]).map(point => point.value), [10, 90, null, 40, 40, 60]);
  assert.deepEqual(smooth([50, 52, 300, 54]).map(point => point.actual), [50, 52, 300, 54]);
});

test("long views name months, never too many, and mark season openers", () => {
  const label = time => new Date(time).toISOString().slice(0, 10);
  assert.deepEqual(history.monthTicks(Date.UTC(2025, 3, 6), Date.UTC(2026, 11, 27)).map(label), ["2025-07-01", "2025-10-01", "2026-01-01", "2026-04-01", "2026-07-01", "2026-10-01"]);
  assert.deepEqual(history.monthTicks(Date.UTC(2025, 11, 28), Date.UTC(2026, 11, 27)).map(label), ["2026-01-01", "2026-03-01", "2026-05-01", "2026-07-01", "2026-09-01", "2026-11-01"]);
  for (let days = 93; days < 4000; days += 13) assert.ok(history.monthTicks(Date.UTC(2025, 3, 6), Date.UTC(2025, 3, 6 + days)).length <= 6);
  assert.deepEqual(history.seasonStarts(Date.UTC(2025, 3, 6), Date.UTC(2026, 11, 27)).map(({ year, time }) => [year, label(time)]), [[2025, "2025-09-04"], [2026, "2026-09-10"]]);
});

test("a week alone between two gaps still gets a dot on a long line", () => {
  const chart = history.chart(weekly(40, i => i === 10 || i === 12 ? null : 100 + i), box);
  assert.deepEqual(chart.dots.map(dot => dot.value), [111, 139]);
});

test("the saved file goes back to April 2025 with no long hole", () => {
  const saved = history.parse(fs.readFileSync(path.join(__dirname, "player_value_history.jsonl"), "utf8"));
  assert.ok(saved[0].date <= "2025-04-06");
  for (const [i, day] of saved.slice(1).entries()) assert.ok(Date.parse(day.date) - Date.parse(saved[i].date) <= 14 * 86400000, day.date);
});

test("TRADE-RECORD.1 the prices before end where the daily file begins, and hold nothing but dates and values", () => {
  const read = name => history.parse(fs.readFileSync(path.join(__dirname, name), "utf8"));
  const older = read("player_value_history_2022.jsonl"), newer = read("player_value_history.jsonl");
  assert.equal(older[0].date, "2022-04-01");
  assert.ok(older.at(-1).date < newer[0].date && Date.parse(newer[0].date) - Date.parse(older.at(-1).date) <= 14 * 86400000);
  // One hole: January 2023 had too few trades for prices.
  const holes = older.slice(1).filter((day, i) => Date.parse(day.date) - Date.parse(older[i].date) > 20 * 86400000);
  assert.deepEqual(holes.map(day => day.date), ["2023-02-01"]);
  for (const day of older) {
    assert.deepEqual(Object.keys(day), ["date", "rebuilt", "values"]);
    for (const id of Object.keys(day.values)) assert.match(id, /^(\d+|20\d\d R[1-5])$/);
  }
  // One scale: nobody among the best of April 2025 jumps where the files meet.
  const best = Object.entries(newer[0].values).sort((a, b) => b[1] - a[1]).slice(0, 25), before = older.at(-1).values;
  const moves = best.filter(([id]) => before[id]).map(([id, value]) => Math.abs(Math.log(value / before[id]))).sort((a, b) => a - b);
  assert.ok(moves.length >= 20 && moves[Math.floor(moves.length / 2)] < 0.1, String(moves));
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

// ---- PLAYER-CARD.3: the one line of the player card ----

const DAY = 86400000;
const everyWeek = values => values.map((value, i) => ({ date: new Date(Date.UTC(2025, 3, 6) + i * 7 * DAY).toISOString().slice(0, 10), time: Date.UTC(2025, 3, 6) + i * 7 * DAY, value }));

test("the card's line joins over weeks without a value, which stay known as such", () => {
  const { weeks, line } = history.flow(everyWeek([100, 110, null, null, 130, 140, 150]));
  assert.deepEqual(weeks.map(point => point.value), [100, 110, null, null, 130, 140, 150]);
  assert.equal(line.length, 5);
  assert.equal((history.curve(line.map((point, i) => ({ x: i, y: point.value }))).match(/M/g) || []).length, 1);
});

test("the card's line runs through every number it shows, its first and its last value", () => {
  for (let run = 0; run < 200; run++) {
    const random = n => (run * 7919 + n * 104729) % 1000;
    const { line } = history.flow(everyWeek(Array.from({ length: 80 }, (_, i) => random(i) < 80 ? null : Math.round(300 + 250 * Math.sin(i / (4 + run % 9)) + random(i + 99) / 20))));
    const labels = line.filter(point => point.label);
    assert.ok(labels.length >= 2 && labels.length <= 6);
    assert.ok(line[0].label && line.at(-1).label);
    for (const point of labels) assert.ok(Math.abs(point.value - point.own) < 1e-9, `run ${run}`);
    assert.ok(line.every(point => point.value >= 0));
    for (const [i, point] of labels.slice(1).entries()) assert.ok(point === line.at(-1) || point.time - labels[i].time >= 90 * DAY);
  }
});

test("daily values become one a week, and one or no value makes no line", () => {
  const daily = Array.from({ length: 30 }, (_, i) => ({ time: i * DAY, value: 100 + i }));
  const { weeks } = history.flow(daily);
  assert.equal(weeks.at(-1), daily.at(-1));
  assert.ok(weeks.slice(1).every((point, i) => point.time - weeks[i].time >= 6.5 * DAY));
  assert.deepEqual(history.flow(everyWeek([null, 90])).line, []);
  assert.deepEqual(history.flow([]).line, []);
  assert.equal(history.curve([]), "");
});

test("the smooth line never swings past the points it joins", () => {
  const points = [100, 100, 5, 0, 0, 80, 60, 140].map((y, x) => ({ x: x * 10, y }));
  const parts = history.curve(points).split("C").slice(1).map(part => part.trim().split(/\s+/).map(Number));
  assert.equal(parts.length, 7);
  for (const [i, [, first, , second]] of parts.entries()) {
    const low = Math.min(points[i].y, points[i + 1].y) - .06, high = Math.max(points[i].y, points[i + 1].y) + .06;
    assert.ok(first >= low && first <= high && second >= low && second <= high, `part ${i}`);
  }
});

test("one-letter months, with the year at the start and in place of January", () => {
  const names = (from, to, width) => history.monthLetters(Date.parse(from), Date.parse(to), width).map(item => item.text).join(" ");
  assert.equal(names("2025-04-06", "2026-12-27", 450), "’25 M J J A S O N D ’26 F M A M J J A S O N D");
  // Too close to a year, a month gives way to it.
  assert.equal(names("2025-04-27", "2026-12-27", 290), "’25 J A S O N ’26 M A M J J A S O N D");
  // A line that starts in December names only the year that matters.
  assert.equal(names("2025-12-20", "2026-12-27", 290), "’26 F M A M J J A S O N D");
  for (let days = 14; days < 2000; days += 3) for (const width of [215, 290, 420]) {
    const from = Date.UTC(2025, 3, 6), found = history.monthLetters(from, from + days * DAY, width);
    const x = item => (item.time - from) / (days * DAY) * width;
    assert.ok(found.some(item => item.year), `${days}`);
    for (const [i, item] of found.slice(1).entries()) assert.ok(x(item) - x(found[i]) >= (item.year || found[i].year ? 16.9 : 8.5), `${days} days at ${width}px`);
  }
});

test("a season runs from its first week to its last", () => {
  const { start, end } = history.seasonSpan(2026), day = time => new Date(time).toISOString().slice(0, 10);
  assert.equal(history.nflWeek(day(start)), 1);
  assert.equal(history.nflWeek(day(end - DAY)), 18);
  assert.equal(history.nflWeek(day(end + DAY)), null);
});
