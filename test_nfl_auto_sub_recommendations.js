
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  eligibleForSlot,
  getRosterCandidates,
  findEligibleReplacements
} = require("./nfl_auto_sub_recommendations.js");

test("QB slot only accepts QB", () => {
  assert.equal(eligibleForSlot("QB", "QB"), true);
  assert.equal(eligibleForSlot("RB", "QB"), false);
});

test("FLEX accepts RB WR and TE", () => {
  for (const position of ["RB", "WR", "TE"]) {
    assert.equal(
      eligibleForSlot(position, "FLEX"),
      true
    );
  }

  assert.equal(
    eligibleForSlot("QB", "FLEX"),
    false
  );
});

test("SUPER_FLEX accepts QB RB WR TE", () => {
  for (const position of [
    "QB", "RB", "WR", "TE"
  ]) {
    assert.equal(
      eligibleForSlot(position, "SUPER_FLEX"),
      true
    );
  }
});

test("unknown slots are rejected", () => {
  assert.equal(
    eligibleForSlot("WR", "UNKNOWN"),
    false
  );
});

test("reserve and taxi players are excluded", () => {
  const roster = {
    starters: ["qb1"],
    players: ["qb1", "rb1", "rb2", "wr1"],
    reserve: ["rb2"],
    taxi: ["wr1"]
  };

  const positions = ["QB", "BN", "BN", "BN"];

  const lookup = id => ({
    name: id,
    position: id.startsWith("qb")
      ? "QB"
      : id.startsWith("rb")
        ? "RB"
        : "WR"
  });

  const result = getRosterCandidates(
    roster,
    positions,
    lookup
  );

  assert.deepEqual(
    result.bench.map(p => p.id),
    ["rb1"]
  );
});

test("finds eligible bench replacements", () => {
  const starter = {
    id: "starter",
    slot: "FLEX"
  };

  const bench = [
    {
      id: "rb",
      player: { position: "RB" }
    },
    {
      id: "qb",
      player: { position: "QB" }
    }
  ];

  const result = findEligibleReplacements(
    starter,
    bench
  );

  assert.deepEqual(
    result.map(p => p.id),
    ["rb"]
  );
});

test("WRT accepts RB WR and TE", () => {
  for (const position of ["RB", "WR", "TE"]) {
    assert.equal(
      eligibleForSlot(position, "WRT"),
      true
    );
  }
});

test("SUPERFLEX accepts quarterbacks", () => {
  assert.equal(
    eligibleForSlot("QB", "SUPERFLEX"),
    true
  );
});

test("WRTQ accepts quarterbacks", () => {
  assert.equal(
    eligibleForSlot("QB", "WRTQ"),
    true
  );
});

test("multiple eligible positions are supported", () => {
  assert.equal(
    eligibleForSlot(
      ["WR", "RB"],
      "RB"
    ),
    true
  );
});

test("REC_FLEX rejects running backs", () => {
  assert.equal(
    eligibleForSlot("RB", "REC_FLEX"),
    false
  );
});

test("replacement matching uses eligible array", () => {
  const starter = {
    id: "starter",
    slot: "RB"
  };

  const bench = [{
    id: "replacement",
    player: {
      position: "WR",
      eligible: ["WR", "RB"]
    }
  }];

  const matches =
    findEligibleReplacements(starter, bench);

  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, "replacement");
});
