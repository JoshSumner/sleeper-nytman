"use strict";

// POLISH.1: share, start and points orders for the Players list. Pure functions so Node tests can run
// them; app.js passes this week's points and the season position rank.
(function (root) {
  const SORTS = [
    ["count", "Total"],
    ["starters", "Starters"],
    ["last", "Last name"],
    ["points", "Week pts"],
    ["rank", "Pos rank"]
  ];
  const DEFAULT_SORT = "count";
  const POSITION_ORDER = { QB: 0, RB: 1, WR: 2, TE: 3, K: 4, DEF: 5, DST: 5 };
  const NAME_SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;

  function isSort(value) {
    return SORTS.some(([id]) => id === value);
  }

  function finite(value) {
    if (value == null || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function nameParts(name) {
    const words = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (words.length > 2 && NAME_SUFFIX.test(words[words.length - 1])) words.pop();
    return { first: words[0] || "", last: words.length > 1 ? words.slice(1).join(" ") : (words[0] || "") };
  }

  // Missing values always sort last, whatever the direction.
  function compareKnown(x, y, direction) {
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return direction * (x - y);
  }

  function byName(a, b) {
    return String(a.name || "").localeCompare(String(b.name || "")) ||
      String(a.id).localeCompare(String(b.id));
  }

  /**
   * players: exposure players ({id, name, position, owned, starting}) in the
   * default order (Total). options.points(p) = this week's points or null;
   * options.rank(p) = season position rank number or null.
   */
  function sortExposurePlayers(players, mode, options = {}) {
    const list = [...(players || [])];
    if (!isSort(mode) || mode === DEFAULT_SORT) return list;
    const points = typeof options.points === "function" ? options.points : () => null;
    const rank = typeof options.rank === "function" ? options.rank : () => null;
    const owned = p => Number(p.owned) || 0;
    const position = p => POSITION_ORDER[String(p.position || "").toUpperCase()] ?? 99;
    const comparators = {
      starters: (a, b) => (Number(b.starting) || 0) - (Number(a.starting) || 0) || owned(b) - owned(a) || byName(a, b),
      last: (a, b) => {
        const x = nameParts(a.name), y = nameParts(b.name);
        return x.last.localeCompare(y.last) || x.first.localeCompare(y.first) || byName(a, b);
      },
      points: (a, b) => compareKnown(finite(points(a)), finite(points(b)), -1) || owned(b) - owned(a) || byName(a, b),
      rank: (a, b) => compareKnown(finite(rank(a)), finite(rank(b)), 1) || position(a) - position(b) || owned(b) - owned(a) || byName(a, b)
    };
    return list.sort(comparators[mode]);
  }

  const api = { SORTS, DEFAULT_SORT, isSort, nameParts, sortExposurePlayers };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCExposureSort = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
