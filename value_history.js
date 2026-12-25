"use strict";

// Value history (PICK-SCREENS.1): market values over time for one player or pick.
// Pure functions so Node tests can run them. player_value_history.jsonl has one
// line per day, written by the nightly market job.
(function (root) {
  const market = () => typeof module === "object" && module.exports ? require("./player_market_values.js") : root.SCCMarketValues;
  const DAY = 86400000;
  const DOTS = 20;                 // more points than this: only the last gets a dot

  // Throws on a damaged file: a chart with holes nobody knows about would mislead.
  function parse(text) {
    const days = String(text).split("\n").filter(line => line.trim()).map(line => JSON.parse(line));
    if (!valid(days)) throw new Error("Invalid value history");
    return days;
  }

  function valid(days) {
    return Array.isArray(days) && days.length > 0 && days.every((day, i) =>
      /^\d{4}-\d{2}-\d{2}$/.test(day?.date) && Number.isFinite(Date.parse(day.date)) && (!i || day.date > days[i - 1].date) &&
      day.values && typeof day.values === "object" && Object.values(day.values).every(value => Number.isFinite(value) && value > 0));
  }

  // From his first saved value to the last saved day, in points above waiver
  // level: today's level for every day, so the line moves only with his value.
  // A day without a value for him is null, not zero.
  function series(days, id, level = 0) {
    const points = days.map(day => ({ date: day.date, time: Date.parse(day.date),
      value: day.values[id] === undefined ? null : market().above(day.values[id], level) }));
    const first = points.findIndex(point => point.value !== null);
    return first < 0 ? [] : points.slice(first);
  }

  // {change, from, to}: points gained or lost, last value against the first one, or null below two values.
  function change(points) {
    const known = points.filter(point => point.value !== null);
    if (known.length < 2) return null;
    const from = known[0], to = known[known.length - 1];
    return { change: to.value - from.value, from, to };
  }

  // Coordinates for the chart, or null below two values. The line breaks where
  // he had no value. `mark` is one more value the scale has to fit.
  function chart(points, { left, right, top, bottom, mark = 0 }) {
    const known = points.filter(point => point.value !== null);
    if (known.length < 2) return null;
    const most = Math.max(25, mark, ...known.map(point => point.value));
    const step = [25, 50, 100, 200, 250, 500, 1000].find(size => most / size <= 4) || Math.ceil(most / 4000) * 1000;
    const max = Math.ceil(most / step) * step;
    const start = points[0].time, span = Math.max(DAY, points[points.length - 1].time - start);
    const x = time => left + (time - start) / span * (right - left), y = value => bottom - value / max * (bottom - top);
    const lines = [[]];
    for (const point of points) {
      if (point.value === null) { if (lines[lines.length - 1].length) lines.push([]); continue; }
      lines[lines.length - 1].push({ ...point, x: x(point.time), y: y(point.value) });
    }
    if (!lines[lines.length - 1].length) lines.pop();
    const dots = lines.flat();
    return {
      grid: Array.from({ length: max / step + 1 }, (_, i) => ({ value: i * step, y: y(i * step) })),
      lines, dots: dots.length > DOTS ? dots.slice(-1) : dots, points: dots, y
    };
  }

  const api = { parse, valid, series, change, chart };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCValueHistory = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
