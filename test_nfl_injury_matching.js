
const assert = require("node:assert/strict");
const test = require("node:test");

const {
  normalizeName,
  matchInjuryPlayer
} = require("./nfl_injury_matching.js");

test("matches exact player identity", () => {
  const teams = [{
    team: "SF",
    players: [{
      player: "Example Receiver",
      position: "WR",
      injury: "Ankle"
    }]
  }];

  const result = matchInjuryPlayer({
    name: "Example Receiver",
    team: "SF",
    position: "WR"
  }, teams);

  assert.equal(result?.player?.injury, "Ankle");
});

test("rejects wrong NFL team", () => {
  const teams = [{
    team: "SF",
    players: [{
      player: "Example Receiver",
      position: "WR"
    }]
  }];

  const result = matchInjuryPlayer({
    name: "Example Receiver",
    team: "DAL",
    position: "WR"
  }, teams);

  assert.equal(result, null);
});

test("rejects ambiguous player records", () => {
  const duplicate = {
    player: "Example Receiver",
    position: "WR"
  };

  const result = matchInjuryPlayer({
    name: "Example Receiver",
    team: "SF",
    position: "WR"
  }, [{
    team: "SF",
    players: [duplicate, duplicate]
  }]);

  assert.equal(result, null);
});

test("normalizes punctuation", () => {
  assert.equal(
    normalizeName("D'Andre Swift"),
    normalizeName("D’Andre Swift")
  );
});

test("matches generational suffix variations", () => {
  const examples = [
    ["James Cook III", "James Cook"],
    ["Michael Pittman Jr.", "Michael Pittman"],
    ["Deebo Samuel Sr.", "Deebo Samuel"],
    ["Travis Etienne Jr.", "Travis Etienne"],
    ["KC Concepcion Jr.", "KC Concepcion"],
    ["Example Player II", "Example Player"],
    ["Example Player IV", "Example Player"],
    ["Example Player V", "Example Player"]
  ];

  for (const [sleeperName, reportName] of examples) {
    const result = matchInjuryPlayer({
      name: sleeperName,
      team: "BUF",
      position: "RB"
    }, [{
      team: "BUF",
      players: [{
        player: reportName,
        position: "RB"
      }]
    }]);

    assert.equal(result?.player?.player, reportName);
  }
});

test("matches separated initials", () => {
  const result = matchInjuryPlayer({
    name: "KC Concepcion Jr.",
    team: "CLE",
    position: "WR"
  }, [{
    team: "CLE",
    players: [{
      player: "K. C. Concepcion",
      position: "WR"
    }]
  }]);

  assert.equal(
    result?.player?.player,
    "K. C. Concepcion"
  );
});

test("rejects ambiguous normalized identities", () => {
  const result = matchInjuryPlayer({
    name: "Example Player",
    team: "BUF",
    position: "RB"
  }, [{
    team: "BUF",
    players: [
      {
        player: "Example Player Jr.",
        position: "RB"
      },
      {
        player: "Example Player III",
        position: "RB"
      }
    ]
  }]);

  assert.equal(result, null);
});

test("preserves exact match priority", () => {
  const result = matchInjuryPlayer({
    name: "Example Player Jr.",
    team: "BUF",
    position: "RB"
  }, [{
    team: "BUF",
    players: [
      {
        player: "Example Player Jr.",
        position: "RB"
      },
      {
        player: "Example Player III",
        position: "RB"
      }
    ]
  }]);

  assert.equal(
    result?.player?.player,
    "Example Player Jr."
  );
});

test("last-name matching requires explicit roster-resolution opt-in", () => {
  const sleeper = { name: "Zonovan Knight", team: "ARI", position: "RB" };
  const teams = [{ team: "ARI", players: [{ player: "Bam Knight", position: "RB" }] }];
  assert.equal(matchInjuryPlayer(sleeper, teams), null);
  assert.equal(matchInjuryPlayer(sleeper, teams, { allowLastName: true })?.match_method, "LAST_NAME");
  assert.equal(matchInjuryPlayer({ ...sleeper, team: "BUF" }, teams, { allowLastName: true }), null);
  assert.equal(matchInjuryPlayer({ ...sleeper, position: "WR" }, teams, { allowLastName: true }), null);
  teams[0].players.push({ player: "Another Knight", position: "RB" });
  assert.equal(matchInjuryPlayer(sleeper, teams, { allowLastName: true }), null);
});

test("rejects normalized match on wrong position", () => {  const result = matchInjuryPlayer({
    id: "8122",
    name: "Zonovan Knight",
    team: "ARI",
    position: "RB"
  }, [{
    team: "ARI",
    players: [{
      player: "Bam Knight",
      position: "WR"
    }]
  }]);

  assert.equal(result, null);
});

test("rejects ambiguous nickname matches", () => {
  const result = matchInjuryPlayer({
    id: "8122",
    name: "Zonovan Knight",
    team: "ARI",
    position: "RB"
  }, [{
    team: "ARI",
    players: [
      {
        player: "Bam Knight",
        position: "RB"
      },
      {
        player: "Bam Knight",
        position: "RB"
      }
    ]
  }]);

  assert.equal(result, null);
});

test("rejects normalized match on wrong position", () => {
  const result = matchInjuryPlayer({
    name: "James Cook III",
    team: "BUF",
    position: "WR"
  }, [{
    team: "BUF",
    players: [{
      player: "James Cook",
      position: "RB"
    }]
  }]);

  assert.equal(result, null);
});

// PRACTICE-REPORTS.3 (owner rule, 2026-12-31).
const report = (player, position) => [{ team: "JAX", players: [{ player, position }] }];
const twoWay = { name: "Example Player", team: "JAX", position: "DB", fantasy_positions: ["DB", "WR"] };
const back = { name: "Example Player", team: "JAX", position: "RB", fantasy_positions: ["RB"] };
const near = { allowLastName: true, allowSpelling: true };

test("a half back is a running back, and no other position", () => {
  assert.equal(matchInjuryPlayer(back, report("Example Player", "HB"))?.match_method, "EXACT");
  assert.equal(matchInjuryPlayer({ ...back, position: "WR" }, report("Example Player", "HB")), null);
  assert.equal(matchInjuryPlayer({ ...back, position: "FB" }, report("Example Player", "HB")), null);
});

test("a combined position fits each part, also a second position in Sleeper", () => {
  assert.equal(matchInjuryPlayer(twoWay, report("Example Player", "WR/CB"))?.match_method, "EXACT");
  for (const position of ["WR", "CB"]) assert.ok(matchInjuryPlayer({ ...back, position }, report("Example Player", "WR/CB")));
  assert.equal(matchInjuryPlayer(back, report("Example Player", "WR/CB")), null);
  // A single position in the report is still compared with the first position only.
  assert.equal(matchInjuryPlayer(twoWay, report("Example Player", "WR")), null);
});

test("a combined position still needs the same team and the whole name", () => {
  assert.equal(matchInjuryPlayer({ ...twoWay, team: "MIA" }, report("Example Player", "WR/CB")), null);
  assert.equal(matchInjuryPlayer(twoWay, report("Other Player", "WR/CB"), near), null);
  assert.equal(matchInjuryPlayer(twoWay, report("Exampel Player", "WR/CB"), near), null);
});
