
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

test("matches verified player nickname by Sleeper ID", () => {
  const result = matchInjuryPlayer({
    id: "8122",
    name: "Zonovan Knight",
    team: "ARI",
    position: "RB"
  }, [{
    team: "ARI",
    players: [{
      player: "Bam Knight",
      position: "RB"
    }]
  }]);

  assert.equal(result?.player?.player, "Bam Knight");
});

test("rejects nickname for incorrect Sleeper ID", () => {
  const result = matchInjuryPlayer({
    id: "999999",
    name: "Zonovan Knight",
    team: "ARI",
    position: "RB"
  }, [{
    team: "ARI",
    players: [{
      player: "Bam Knight",
      position: "RB"
    }]
  }]);

  assert.equal(result, null);
});

test("rejects nickname without Sleeper ID", () => {
  const result = matchInjuryPlayer({
    name: "Zonovan Knight",
    team: "ARI",
    position: "RB"
  }, [{
    team: "ARI",
    players: [{
      player: "Bam Knight",
      position: "RB"
    }]
  }]);

  assert.equal(result, null);
});

test("rejects nickname on wrong NFL team", () => {
  const result = matchInjuryPlayer({
    id: "8122",
    name: "Zonovan Knight",
    team: "ARI",
    position: "RB"
  }, [{
    team: "BUF",
    players: [{
      player: "Bam Knight",
      position: "RB"
    }]
  }]);

  assert.equal(result, null);
});

test("rejects nickname on wrong position", () => {
  const result = matchInjuryPlayer({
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
