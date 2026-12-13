
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  scorePlayer
} = require("./monday_night_scoring.js");

test("calculates full PPR receiving", () => {
  const result = scorePlayer(
    {
      rec: 5,
      rec_yd: 80,
      rec_td: 1
    },
    {
      rec: 1,
      rec_yd: 0.1,
      rec_td: 6
    }
  );

  assert.equal(result.complete, true);
  assert.equal(result.points, 19);
});

test("calculates half PPR receiving", () => {
  const result = scorePlayer(
    {
      rec: 5,
      rec_yd: 80,
      rec_td: 1
    },
    {
      rec: 0.5,
      rec_yd: 0.1,
      rec_td: 6
    }
  );

  assert.equal(result.points, 16.5);
});

test("calculates receiving yard bonus", () => {
  const result = scorePlayer(
    {
      rec: 5,
      rec_yd: 105,
      rec_td: 0
    },
    {
      rec: 1,
      rec_yd: 0.1,
      rec_td: 6,
      bonus_rec_yd_100: 1
    }
  );

  assert.equal(result.points, 16.5);
});

test("calculates passing scoring", () => {
  const result = scorePlayer(
    {
      pass_yd: 250,
      pass_td: 2,
      pass_int: 1
    },
    {
      pass_yd: 0.04,
      pass_td: 5,
      pass_int: -2
    }
  );

  assert.equal(result.points, 18);
});

test("rejects missing required statistics", () => {
  const result = scorePlayer(
    { rec: 5 },
    {
      rec: 1,
      rec_yd: 0.1
    }
  );

  assert.equal(result.complete, false);
  assert.equal(result.points, null);
});

test("flags unsupported bonuses", () => {
  const result = scorePlayer(
    {
      rec: 5,
      rec_yd: 80
    },
    {
      rec: 1,
      rec_yd: 0.1,
      rec_40p: 2
    }
  );

  assert.equal(result.complete, false);
  assert.ok(
    result.missing.includes(
      "Unsupported: rec_40p"
    )
  );
});

test("calculates fumble penalties", () => {
  const result = scorePlayer(
    { fum_lost: 1 },
    { fum_lost: -2 }
  );

  assert.equal(result.points, -2);
});

test("ignores non-skill-position scoring rules while scoring offensive skill players", () => {
  const result = scorePlayer(
    { rec: 5, rec_yd: 80, rec_td: 1 },
    {
      rec: 1,
      rec_yd: 0.1,
      rec_td: 6,
      fgm_40_49: 4,
      fgm_50p: 5,
      xpm: 1,
      sack: 1,
      int: 2,
      def_st_td: 6,
      idp_tkl: 1
    },
    { position: "WR", mode: "projection" }
  );
  assert.equal(result.complete, true);
  assert.equal(result.points, 19);
});
