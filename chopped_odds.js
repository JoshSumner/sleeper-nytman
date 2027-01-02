"use strict";

/*
 * Danger in a Chopped league (CHOPPED.2), pure: how likely each team is to have the lowest
 * score of a week, and what to do with the money.
 *
 * - A team's score is its best projected lineup plus luck. The size of the luck is that of
 *   427 leagues of 18 teams, 2025 and 2026: found in one season and tested on the other,
 *   teams with "14%" were chopped 14% of the time.
 * - Some leagues chop more than one team a week; danger is then to be among the lowest ones.
 * - Hold, Build and Push go by the chops to come. In a league of 18 that is Hold to week 8,
 *   Build to week 13, Push from week 14.
 */
(function (root) {
  const SPREAD = .21;                 // luck of one week, as a share of the average projection
  const HOLD = 10, BUILD = 5;         // chops to come, at least
  const STEPS = 120;

  const density = x => Math.exp(-.5 * x * x);
  function below(x) {
    const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + .3275911 * z);
    const tail = .5 * (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - .284496736) * t + .254829592) * t) * Math.exp(-z * z);
    return x >= 0 ? 1 - tail : tail;
  }
  const average = list => list.reduce((sum, value) => sum + value, 0) / list.length;

  // Chance that fewer than `chops` of these teams score below x.
  function fewBelow(chances, chops) {
    const ways = [1, ...Array(chops - 1).fill(0)];
    for (const p of chances) for (let k = chops - 1; k >= 0; k--) ways[k] = ways[k] * (1 - p) + (k ? ways[k - 1] * p : 0);
    return ways.reduce((sum, way) => sum + way, 0);
  }

  // Chance of the team at `index` to be among the `chops` lowest. points: every team's projection.
  function chance(points, index, chops, luck) {
    const mine = points[index], others = points.filter((_, i) => i !== index), step = 10 / STEPS;
    let sum = 0, all = 0;
    for (let i = 0; i <= STEPS; i++) {
      const z = -5 + i * step, x = mine + z * luck, weight = density(z);
      all += weight;
      sum += weight * fewBelow(others.map(other => below((x - other) / luck)), chops);
    }
    return sum / all;
  }

  // The value of a rising function's argument where it passes `goal`.
  function reach(from, to, goal, value) {
    for (let i = 0; i < 30; i++) {
      const middle = (from + to) / 2;
      if (value(middle) < goal) from = middle;
      else to = middle;
    }
    return (from + to) / 2;
  }

  // Teams chopped a week: what most weeks of this league had, one before the first chop
  // unless there are too many teams for that. Two are left for the final.
  function chopsAWeek(rosters, left) {
    const weeks = new Map(), times = new Map();
    for (const roster of rosters) {
      const week = Number(roster?.settings?.eliminated) || 0;
      if (week) weeks.set(week, (weeks.get(week) || 0) + 1);
    }
    for (const teams of weeks.values()) times.set(teams, (times.get(teams) || 0) + 1);
    const usual = [...times].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? Math.max(1, Math.round((left - 1) / 17));
    return Math.max(1, Math.min(usual, left - 2));
  }

  /*
   * The week of a league. teams: [{id, points}], those still in it. Null when a
   * projection is missing. risk: 0 to 1. even: the projection with average danger.
   * safe: the final score that is enough 19 times in 20.
   */
  function week(teams, me, chops) {
    const points = teams.map(team => team.points), mine = teams.findIndex(team => team.id === me);
    if (teams.length < 2 || mine < 0 || points.some(value => !Number.isFinite(value) || value <= 0)) return null;
    const luck = SPREAD * average(points), count = teams.length, final = count === 2;
    const rows = teams.map((team, i) => ({ ...team, risk: final ? null : chance(points, i, chops, luck) }));
    const result = { rows, mine: rows[mine], final, chops };
    if (final) return result;
    const others = points.filter((_, i) => i !== mine), top = Math.max(...points) + 5 * luck, usual = chops / count;
    result.even = reach(0, top, 1 - usual, value => 1 - chance([...others, value], count - 1, chops, luck));
    result.safe = reach(0, top, .95, value => 1 - fewBelow(others.map(other => below((value - other) / luck)), chops));
    result.place = 1 + rows.filter(row => row.risk > result.mine.risk).length;
    // Third on the list is no danger when one team has nearly all of it.
    result.danger = result.mine.risk >= usual && (result.place <= Math.min(3 * chops, Math.ceil(count / 4)) || result.mine.risk >= 2 * usual);
    return result;
  }

  const toCome = (left, chops) => Math.ceil((left - 1) / chops);
  function phase(left, chops, danger) {
    if (left === 2) return "final";
    if (danger) return "danger";
    const more = toCome(left, chops);
    return more >= HOLD ? "hold" : more >= BUILD ? "build" : "push";
  }

  const api = { SPREAD, chance, chopsAWeek, week, phase };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCChoppedOdds = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
