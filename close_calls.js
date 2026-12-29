"use strict";

// CLOSE-CALLS.1: bench players within a couple of projected points of a starter they could
// replace, and how often players projected like them scored a lot or a little. Pure
// functions so Node tests can run them; close_calls_view.js draws the result. Shown only:
// nothing here decides who is suggested.
(function initializeCloseCalls(root) {
  // Owner's choice: "anyone within a couple points".
  const WITHIN = 2;
  // Below this a player is not worth a start, however close.
  const LEAST = 5;
  // Owner's choice: one scale for every position, a big week and a small one.
  const BIG = 20, SMALL = 8, NAMES = [`${BIG}+ points`, `${SMALL}–${BIG - 1}`, `Under ${SMALL}`];

  // From fit_start_chances.js: Sleeper's projections and full-PPR points of the 2025 season
  // and Weeks 1-16 of 2026, players who played. Each pair is [a, b] in 1 / (1 + e^-(a + b * x)),
  // x = projected points: first for 20 or more, then for under 8.
  const MODEL = {
    QB: [[-3.355, 0.144], [1.029, -0.154]],
    RB: [[-4.944, 0.234], [2.377, -0.248]],
    WR: [[-4.825, 0.238], [2.338, -0.232]],
    TE: [[-5.530, 0.292], [2.492, -0.259]]
  };

  // The chances of a big week, one between, and a small one. They add up to 1.
  // points: his projection in the league's own scoring.
  function chances(position, points) {
    if (!MODEL[position] || !Number.isFinite(points)) return null;
    const [big, small] = MODEL[position].map(([a, b]) => 1 / (1 + Math.exp(-a - b * points)));
    return [big, 1 - big - small, small];
  }

  // As shown, so a card reading 12.0 and 10.0 is always 2 points.
  const gap = (a, b) => Math.abs(Math.round(a * 10) - Math.round(b * 10)) / 10;
  const isClose = (a, b) => Number.isFinite(a) && Number.isFinite(b) && gap(a, b) <= WITHIN && Math.max(a, b) >= LEAST;

  // slots: {index, slot, id, points} that can still change, bench: {id, points}.
  // Each bench player is listed once, with the lowest projected starter he could replace.
  // steps counts the moves: 2 or more when another starter has to change spots first.
  function find({slots, bench, eligible}) {
    const calls = new Map();
    for (const player of bench) {
      if (!Number.isFinite(player.points) || player.points < LEAST) continue;
      const reached = new Map(slots.filter(slot => eligible(player.id, slot.slot)).map(slot => [slot, 1]));
      // A Map visits what is added to it on the way, nearest first.
      for (const [slot, steps] of reached) for (const next of slots) {
        if (!reached.has(next) && eligible(slot.id, next.slot)) reached.set(next, steps + 1);
      }
      const lowest = [...reached.keys()].sort((a, b) => a.points - b.points || a.index - b.index)[0];
      if (!lowest || !isClose(lowest.points, player.points)) continue;
      if (!calls.has(lowest)) calls.set(lowest, {...lowest, options: []});
      calls.get(lowest).options.push({...player, steps: reached.get(lowest)});
    }
    for (const call of calls.values()) call.options.sort((a, b) => b.points - a.points);
    return [...calls.values()].sort((a, b) => a.index - b.index);
  }

  const api = {WITHIN, LEAST, BIG, SMALL, NAMES, chances, isClose, find};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCCloseCalls = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
