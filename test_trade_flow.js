"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { GRADES, gradeOf, flows, fits, count, layout, band } = require("./trade_flow.js");

const pairs = list => Object.entries(list).flatMap(([key, n]) => Array.from({ length: n }, () => key.split(" ")));
const near = (a, b, what) => assert.ok(Math.abs(a - b) < .001, `${what}: ${a} and ${b}`);
const MANY = flows(pairs({ "A A": 9, "A B": 6, "A C": 3, "B A": 12, "B B": 8, "B C": 4, "B D": 3, "C B": 1, "C C": 2, "C D": 2 }));

test("whole letters: plus and minus stay, D and F are one", () => {
  assert.deepEqual(["A+", "A", "A−", "B+", "B−", "C−", "D", "F"].map(gradeOf), ["A", "A", "A", "B", "B", "C", "D", "D"]);
  assert.deepEqual(flows([["B−", "B+"], ["D", "F"], ["F", "D"]]), [{ from: "B", to: "B", n: 1, way: 0 }, { from: "D", to: "D", n: 2, way: 0 }]);
});

test("one line for each way, best first, with its direction", () => {
  assert.deepEqual(flows(pairs({ "C A": 2, "A− F": 1, "B A+": 3, "B+ A": 1 })), [{ from: "A", to: "D", n: 1, way: -1 }, { from: "B", to: "A", n: 4, way: 1 }, { from: "C", to: "A", n: 2, way: 1 }]);
  assert.deepEqual(flows([]), []);
  assert.deepEqual([1, 0, -1].map(way => count(MANY, flow => flow.way === way)), [13, 19, 18]);
  assert.equal(count(MANY), 50);
});

test("a picked grade keeps what starts or ends there", () => {
  assert.equal(count(MANY, flow => fits(flow, { side: "from", grade: "B" })), 27);
  assert.equal(count(MANY, flow => fits(flow, { side: "to", grade: "D" })), 5);
  assert.equal(count(MANY, flow => fits(flow, null)), 50);
});

// What has to be true of every diagram.
function check(list, options = {}) {
  const { height = 212, gap = 6, min = 44 } = options, plan = layout(list, options), scale = plan.bands[0].size / plan.bands[0].n;
  assert.ok(plan.height <= height + .001, `${plan.height} fits in ${height}`);
  for (const side of ["from", "to"]) {
    const places = plan[side];
    assert.deepEqual(places.map(one => one.grade), GRADES.filter(grade => list.some(flow => flow[side] === grade)));
    assert.equal(places.reduce((sum, one) => sum + one.n, 0), count(list));
    places.forEach((one, i) => {
      assert.ok(one.height >= min);
      assert.ok(one.top >= -.001 && one.top + one.height <= plan.height + .001);
      if (i) assert.ok(one.top - places[i - 1].top - places[i - 1].height >= gap - .001, "buttons don't touch");
      near(one.size, one.n * scale, "one scale on both sides");
      near(one.bar * 2 + one.size, one.height, "the bar is in the middle of its button");
      // The bands fill the bar from top to bottom, without a hole.
      let y = one.top + one.bar;
      for (const flow of plan.bands.filter(flow => flow[side] === one.grade).sort((a, b) => a[side === "from" ? "y0" : "y1"] - b[side === "from" ? "y0" : "y1"])) {
        near(flow[side === "from" ? "y0" : "y1"], y, "bands follow each other");
        near(flow.size, flow.n * scale, "a band is as thick as it has trades");
        y += flow.size;
      }
      near(y, one.top + one.bar + one.size, "bands fill the bar");
    });
  }
  return plan;
}

test("the diagram fits, with the same scale everywhere and room for a thumb", () => {
  near(check(MANY).height, 212, "a full diagram uses its height");
  check(flows(pairs({ "A A": 31, "A B": 14, "A C": 9, "A D": 3, "B A": 30, "B B": 25, "B C": 18, "B D": 5, "C A": 7, "C B": 3, "C C": 7, "C D": 4, "D A": 2, "D B": 1, "D D": 1 })));
  check(flows(pairs({ "B B": 400, "A D": 1, "C A": 1, "D C": 1 })));
  check(flows(pairs({ "A D": 1, "B C": 1, "C B": 1, "D A": 1 })));
});

test("few trades make a small diagram", () => {
  const one = check(flows([["A", "B"]]));
  assert.equal(one.height, 44);
  assert.deepEqual(one.bands.map(({ y0, y1, size }) => [y0, y1, size]), [[10, 10, 24]]);
  // One grade against three stands in the middle of them.
  const plan = check(flows(pairs({ "B A": 1, "B B": 1, "B D": 1 })));
  assert.equal(plan.height, 144);
  assert.deepEqual(plan.from.map(({ top, height }) => [top, height]), [[36, 72]]);
  assert.deepEqual(layout([]), { height: 0, from: [], to: [], bands: [] });
});

test("bands are sorted by grade at both ends, so those of one grade don't cross", () => {
  const { bands } = layout(MANY), of = key => bands.find(flow => flow.from + flow.to === key);
  assert.ok(of("BA").y0 < of("BB").y0 && of("BB").y0 < of("BC").y0 && of("BC").y0 < of("BD").y0);
  assert.ok(of("AA").y1 < of("BA").y1 && of("AC").y1 < of("BC").y1 && of("BC").y1 < of("CC").y1);
});

test("the outline of a band, with a hair between two thick ones", () => {
  assert.equal(band({ y0: 10, y1: 30, size: 2 }), "M0 10.00C50 10.00 50 30.00 100 30.00V32.00C50 32.00 50 12.00 0 12.00Z");
  assert.equal(band({ y0: 0, y1: 0, size: 24 }, 10), "M0 0.50C5 0.50 5 0.50 10 0.50V23.50C5 23.50 5 23.50 0 23.50Z");
});
