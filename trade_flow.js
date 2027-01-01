"use strict";

/*
 * Trade flow (TRADE-RECORD.4): from the letter on the trade date to the letter now, for all
 * trades with both. Pure: it counts them and finds the places in the diagram, the view draws.
 *
 * Whole letters only: B− to B+ stays a B. D and F are one grade, "D", because both are rare.
 */
(function (root) {
  const GRADES = ["A", "B", "C", "D"];
  const gradeOf = letter => letter[0] === "F" ? "D" : letter[0];
  const rank = grade => GRADES.indexOf(grade);

  // pairs: [[letter then, letter now], ...] -> [{from, to, n, way: 1 up, 0 same, -1 down}], best first.
  function flows(pairs) {
    const counts = new Map();
    for (const pair of pairs) {
      const key = pair.map(gradeOf).join("");
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return [...counts].map(([key, n]) => ({ from: key[0], to: key[1], n, way: Math.sign(rank(key[0]) - rank(key[1])) }))
      .sort((a, b) => rank(a.from) - rank(b.from) || rank(a.to) - rank(b.to));
  }

  // pick: {side: "from" | "to", grade}, or null for everything.
  const fits = (flow, pick) => !pick || flow[pick.side] === pick.grade;
  const count = (list, test = () => true) => list.reduce((sum, flow) => sum + (test(flow) ? flow.n : 0), 0);

  /*
   * Places in a diagram of at most `height`: {height, from, to, bands}. from and to: a grade
   * each {grade, n, top, height: of its button, bar: where its bar starts in it, size: of its
   * bar}; bands: the flows with y0 (left), y1 (right) and size. One trade is equally thick
   * everywhere, at most `most`. A button is at least `min`, however few trades it has.
   */
  function layout(list, { height = 212, gap = 6, min = 44, most = 24 } = {}) {
    const sides = ["from", "to"].map(side => GRADES.map(grade => ({ grade, n: count(list, flow => flow[side] === grade) })).filter(one => one.n));
    const tall = (side, scale) => side.reduce((sum, one) => sum + Math.max(min, one.n * scale), gap * (side.length - 1));
    let scale = most;
    if (sides.some(side => tall(side, most) > height)) {
      let low = 0, high = most;
      for (let i = 0; i < 40; i++) {
        const middle = (low + high) / 2;
        if (sides.some(side => tall(side, middle) > height)) high = middle; else low = middle;
      }
      scale = low;
    }
    const all = Math.max(...sides.map(side => tall(side, scale)), 0);
    const [from, to] = sides.map(side => {
      const space = side.length > 1 ? gap + (all - tall(side, scale)) / (side.length - 1) : 0;
      // A side with one grade stands in the middle.
      let top = side.length > 1 ? 0 : (all - tall(side, scale)) / 2;
      return side.map(one => {
        const size = one.n * scale, box = Math.max(min, size), place = { ...one, top, height: box, bar: (box - size) / 2, size };
        top += box + space;
        return place;
      });
    });
    const starts = (side, key, other) => {
      const places = new Map();
      for (const one of side) {
        let y = one.top + one.bar;
        for (const flow of list.filter(each => each[key] === one.grade).sort((a, b) => rank(a[other]) - rank(b[other]))) {
          places.set(flow, y);
          y += flow.n * scale;
        }
      }
      return places;
    };
    const left = starts(from, "from", "to"), right = starts(to, "to", "from");
    return { height: all, from, to, bands: list.map(flow => ({ ...flow, y0: left.get(flow), y1: right.get(flow), size: flow.n * scale })) };
  }

  // The outline of a band over `width`, with a hair of space to the next one.
  function band({ y0, y1, size }, width = 100) {
    const hair = size > 3 ? .5 : 0, thick = size - 2 * hair, at = y => (y + hair).toFixed(2), half = width / 2;
    return `M0 ${at(y0)}C${half} ${at(y0)} ${half} ${at(y1)} ${width} ${at(y1)}V${at(y1 + thick)}C${half} ${at(y1 + thick)} ${half} ${at(y0 + thick)} 0 ${at(y0 + thick)}Z`;
  }

  const api = { GRADES, gradeOf, flows, fits, count, layout, band };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCTradeFlow = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
