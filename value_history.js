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

  // The highest and lowest day, the latest of equals; null when they are the same.
  function extremes(points) {
    const known = points.filter(point => point.value !== null);
    if (!known.length) return null;
    const high = known.reduce((best, point) => point.value >= best.value ? point : best);
    const low = known.reduce((best, point) => point.value <= best.value ? point : best);
    return high.value === low.value ? null : { high, low };
  }

  // The views of the chart, in days. All has no limit.
  const RANGES = [["3 months", 92], ["1 year", 366], ["All", Infinity]];

  // The points of the last `days`, from the first known one.
  function within(points, days) {
    if (!points.length) return [];
    const from = points[points.length - 1].time - days * DAY, first = points.findIndex(point => point.time >= from && point.value !== null);
    return first < 0 ? [] : points.slice(first);
  }

  // The views worth a button: each has at least two values and shows more than the one before.
  function ranges(points) {
    let shown = 1;
    return RANGES.map(([, days]) => days).filter(days => {
      const known = within(points, days).filter(point => point.value !== null).length;
      return known > shown && Boolean(shown = known);
    });
  }

  // For the long views: each value becomes the middle one of itself and its two
  // neighbors, so one odd week is no spike. Values beside a gap stay. `actual` keeps the real one.
  function smooth(points) {
    return points.map((point, i) => {
      const near = [points[i - 1]?.value, point.value, points[i + 1]?.value];
      return { ...point, actual: point.value,
        value: near.every(Number.isFinite) ? near.sort((a, b) => a - b)[1] : point.value };
    });
  }

  // PLAYER-CARD.3: the one line of a player's card. Weekly points, softened, and joined
  // over weeks without a value. `actual` keeps the week's own value (null: too few trades),
  // `value` is where the line runs, `label` marks the few points worth a number: the first,
  // the last, and the biggest turns at least `apart` from each other, where the line passes
  // through the value shown.
  function flow(points, { apart = 90 * DAY, most = 6 } = {}) {
    const weekly = points.reduceRight((kept, point) =>
      !kept.length || kept[0].time - point.time >= 6.5 * DAY ? [point, ...kept] : kept, []);
    const known = smooth(weekly).filter(point => point.value !== null), n = known.length;
    if (n < 2) return { weeks: weekly, line: [] };
    const own = known.map(point => point.value);
    const near = (i, reach, days) => known.map((_, j) => j).filter(j => Math.abs(j - i) <= reach && Math.abs(known[j].time - known[i].time) <= days * DAY);
    const soft = known.map((_, i) => { const beside = near(i, 2, 15); return beside.reduce((sum, j) => sum + own[j], 0) / beside.length; });
    const labels = new Set([0, n - 1]), top = Math.max(...own);
    const turns = known.map((_, i) => {
      const beside = near(i, 5, 200).map(j => own[j]), wide = near(i, 14, 400).map(j => own[j]);
      const turn = own[i] === Math.max(...beside) || own[i] === Math.min(...beside);
      return { i, size: turn ? Math.max(...wide.map(value => Math.abs(value - own[i]))) : 0 };
    }).filter(({ size }) => size > .12 * top).sort((a, b) => b.size - a.size || a.i - b.i);
    for (const { i } of turns) {
      if (labels.size < most && [...labels].every(j => Math.abs(known[i].time - known[j].time) >= apart)) labels.add(i);
    }
    const shift = known.map(() => 0);
    for (const i of labels) for (const j of near(i, 3, 22)) {
      const pull = (own[i] - soft[i]) * (1 - Math.abs(i - j) / 4);
      if (i === j || !labels.has(j) && Math.abs(pull) > Math.abs(shift[j])) shift[j] = pull;
    }
    return { weeks: weekly, line: known.map((point, i) => ({ ...point, value: Math.max(0, soft[i] + shift[i]), own: own[i], label: labels.has(i) })) };
  }

  // A smooth path through {x, y} points that never swings past them.
  function curve(points) {
    if (points.length < 2) return "";
    const slope = points.slice(1).map((to, i) => (to.y - points[i].y) / (to.x - points[i].x));
    const tangent = points.map((_, i) => !i ? slope[0] : i === points.length - 1 ? slope[i - 1]
      : slope[i - 1] * slope[i] <= 0 ? 0 : 2 * slope[i - 1] * slope[i] / (slope[i - 1] + slope[i]));
    const at = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`;
    return points.slice(1).reduce((path, to, i) => {
      const from = points[i], third = (to.x - from.x) / 3;
      return `${path}C${at(from.x + third, from.y + tangent[i] * third)} ${at(to.x - third, to.y - tangent[i + 1] * third)} ${at(to.x, to.y)}`;
    }, `M${at(points[0].x, points[0].y)}`);
  }

  // One-letter months for the axis, with the year at its start and at every January.
  // width: the room for them. {time, text, year}: a letter too close to a year is left out.
  function monthLetters(from, to, width) {
    const perDay = width / Math.max(1, to - from) * DAY, step = [1, 2, 3, 6, 12].find(size => size * 30 * perDay >= 9) || 12;
    const start = new Date(from), found = [{ time: from, text: `’${String(start.getUTCFullYear()).slice(2)}`, year: true }];
    for (let month = start.getUTCFullYear() * 12 + start.getUTCMonth() + 1, time; (time = Date.UTC(Math.floor(month / 12), month % 12)) <= to; month++) {
      if (month % step) continue;
      const january = month % 12 === 0;
      found.push({ time, text: january ? `’${String(Math.floor(month / 12)).slice(2)}` : "JFMAMJJASOND"[month % 12], year: january });
    }
    const far = (a, b, room) => Math.abs(a.time - b.time) / DAY * perDay >= room;
    const years = found.filter((item, i) => item.year && (i || !found.some(other => other !== item && other.year && !far(item, other, 22))));
    return found.filter(item => item.year ? years.includes(item) : years.every(year => far(item, year, 17)));
  }

  // The first and last day of a season's 18 weeks.
  const seasonSpan = year => ({ start: seasonStart(year) + 2 * DAY, end: seasonStart(year) + 18 * 7 * DAY });

  // Months for the axis of a long view: first days of a month, evenly apart.
  function monthTicks(from, to, most = 6) {
    const start = new Date(from), first = start.getUTCFullYear() * 12 + start.getUTCMonth() + (start.getUTCDate() > 1 ? 1 : 0);
    for (const step of [1, 2, 3, 6, 12, 24, 48]) {
      const times = [];
      for (let month = Math.ceil(first / step) * step, time; (time = Date.UTC(Math.floor(month / 12), month % 12)) <= to; month += step) times.push(time);
      if (times.length <= most) return times;
    }
    return [];
  }

  // The Thursdays NFL seasons start on, from Labor Day.
  function seasonStarts(from, to) {
    const result = [];
    for (let year = new Date(from).getUTCFullYear(); year <= new Date(to).getUTCFullYear(); year++) {
      const time = seasonStart(year) + 2 * DAY;
      if (time > from && time < to) result.push({ year, time });
    }
    return result;
  }

  // Days for the axis: the first and last, and whole weeks between them, as close
  // together as `most` labels allow. The last gap may be a little longer.
  function ticks(points, most = 7) {
    if (points.length < 2) return points.map(point => point.time);
    const first = points[0].time, last = points[points.length - 1].time;
    for (let weeks = 1; ; weeks++) {
      const step = weeks * 7 * DAY, times = [];
      for (let time = first; time <= last - .6 * step; time += step) times.push(time);
      if (times.length < most) return [...(times.length ? times : [first]), last];
    }
  }

  // The NFL week a day belongs to: Tuesday to Monday, from the Tuesday after Labor
  // Day. Null outside the 18 regular-season weeks.
  function seasonStart(year) {
    const september = new Date(Date.UTC(year, 8, 1));
    return Date.UTC(year, 8, 2 + (8 - september.getUTCDay()) % 7);
  }

  function nflWeek(date) {
    const time = Date.parse(date), year = new Date(time).getUTCMonth() < 2 ? new Date(time).getUTCFullYear() - 1 : new Date(time).getUTCFullYear();
    const week = Math.floor((time - seasonStart(year)) / (7 * DAY)) + 1;
    return week >= 1 && week <= 18 ? week : null;
  }

  // Where the high, low and pick labels go so that they cover neither his line, a
  // pick line nor each other, and stay inside the chart. Labels have no outline, so
  // every overlap would show.
  // marks: [{key, text, x, y, above}], lines: [{key, text, y}], dots: [{x, y}].
  // `letter` on a mark or line: its width per letter, when its type is larger.
  // reach: how far a mark's label may move up or down from its place.
  const LETTER = 6.1, RISE = 9;        // label width per letter, and height above its baseline
  function placeLabels({ marks, lines, dots, left, right, bottom, reach = 40 }) {
    const placed = [], path = dots.slice(0, 1);
    for (const [i, dot] of dots.slice(1).entries()) {
      const from = dots[i], steps = Math.max(1, Math.ceil(Math.hypot(dot.x - from.x, dot.y - from.y) / 3));
      for (let n = 1; n <= steps; n++) path.push({ x: from.x + (dot.x - from.x) * n / steps, y: from.y + (dot.y - from.y) * n / steps });
    }
    // How bad a spot is: struck by a pick line, over another label, off the chart, or on his line.
    const cost = (x, y, size, own) =>
      lines.filter(line => line !== own && line.y > y - RISE - 2 && line.y < y + 3).length * 60 +
      placed.filter(label => x < label.x + label.size + 4 && x + size > label.x - 4 && Math.abs(label.y - y) < RISE + 3).length * 200 +
      (y > bottom - 3 || y < RISE ? 300 : 0) +
      Math.min(40, path.filter(dot => dot.x > x - 2 && dot.x < x + size + 2 && dot.y > y - RISE - 2 && dot.y < y + 4).length * 5);
    const inside = (x, size) => Math.min(right - size, Math.max(left + 3, x));
    for (const mark of marks) {
      const size = mark.text.length * (mark.letter || LETTER), middle = inside(mark.x - size / 2, size);
      const over = mark.y - 9, under = mark.y + 17;
      const spots = [[middle, mark.above ? over : under]];
      // Next choices: past a pick line that is in the way, beside the dot, then its other side.
      for (const line of lines) spots.push([middle, mark.above ? line.y - 4 : line.y + 12]);
      for (const y of [mark.y + 4, mark.y - 4, mark.y + 11]) for (const x of [mark.x + 9, mark.x - size - 9]) if (x === inside(x, size)) spots.push([x, y]);
      for (const y of [mark.above ? under : over, over - 6, over - 12]) {
        for (const x of [mark.x - size / 2, mark.x - 4, mark.x - size + 4]) spots.push([inside(x, size), y]);
      }
      const near = ([x, y]) => Math.abs(y - (mark.above ? over : under)) < reach;
      const [x, y] = spots.filter((spot, i) => !i || near(spot)).map((spot, i) => ({ spot, cost: cost(...spot, size) + i }))
        .reduce((best, item) => item.cost < best.cost ? item : best).spot;
      placed.push({ key: mark.key, text: mark.text, x, y, size });
    }
    for (const line of lines) {
      const size = line.text.length * (line.letter || LETTER);
      let best = null;
      for (const y of [line.y - 4, line.y + 12]) {
        for (let x = left + 5; x <= right - size; x += 6) {
          const away = Math.min(25, ...path.filter(dot => dot.x > x - 8 && dot.x < x + size + 8).map(dot => Math.abs(dot.y - y + 4)));
          // Among equally free spots, above the line and furthest right.
          const score = away + x / right * 3 - (y > line.y ? 2 : 0) - cost(x, y, size, line);
          if (!best || score > best.score) best = { x, y, score };
        }
      }
      if (best) placed.push({ key: line.key, text: line.text, x: best.x, y: best.y, size });
    }
    return placed;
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
      lines, points: dots, x, y,
      // On a long line only the last day, and days alone between two gaps, which have no line.
      dots: dots.length > DOTS ? dots.filter((dot, i) => i === dots.length - 1 || lines.some(line => line.length === 1 && line[0] === dot)) : dots
    };
  }

  const api = { RANGES, within, ranges, smooth, flow, curve, monthLetters, seasonSpan, monthTicks, seasonStarts, parse, valid, series, change, extremes, ticks, nflWeek, placeLabels, chart };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCValueHistory = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
