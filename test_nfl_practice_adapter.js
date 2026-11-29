
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");

const {
  buildPracticeCard
} = require("./nfl_practice_adapter.js");

const data = JSON.parse(
  fs.readFileSync(
    "./nfl_injuries_combined.json",
    "utf8"
  )
);

test("Mike Evans actual practice progression", () => {
  const card = buildPracticeCard({
    name: "Mike Evans",
    team: "SF",
    position: "WR"
  }, data);

  assert.ok(card);

  assert.deepEqual(
    card.days.map(day => day.status),
    ["DNP", "LP", "LP"]
  );

  assert.equal(
    card.trend,
    "Improving participation"
  );

  assert.equal(card.injury, "Achilles");
});

test("missing Friday does not become DNP", () => {
  const fixture = {
    season: 2026,
    week: 12,
    season_type: "regular",
    teams: [{
      team: "SF",
      players: [{
        player: "Example Receiver",
        position: "WR",
        injury: "Ankle",
        practice: {
          wednesday: {
            status: "DNP",
            estimated: false
          },
          thursday: {
            status: "LP",
            estimated: false
          }
        }
      }]
    }]
  };

  const card = buildPracticeCard({
    name: "Example Receiver",
    team: "SF",
    position: "WR"
  }, fixture);

  assert.deepEqual(
    card.days.map(day => day.status),
    ["DNP", "LP", "NR"]
  );

  assert.equal(
    card.trend,
    "Improving participation"
  );
});

test("unknown status remains unknown", () => {
  const fixture = {
    teams: [{
      team: "SF",
      players: [{
        player: "Example Receiver",
        position: "WR",
        practice: {
          wednesday: {
            status: "UNK",
            raw_status: "Unrecognized text",
            estimated: false
          }
        }
      }]
    }]
  };

  const card = buildPracticeCard({
    name: "Example Receiver",
    team: "SF",
    position: "WR"
  }, fixture);

  assert.equal(card.days[0].status, "UNK");
  assert.equal(
    card.days[0].raw_status,
    "Unrecognized text"
  );
  assert.equal(card.trendType, "neutral");
});

test("unmatched player returns null", () => {
  const card = buildPracticeCard({
    name: "Different Player",
    team: "DAL",
    position: "WR"
  }, data);

  assert.equal(card, null);
});


// New tests begin here.
test("estimated practice is preserved", () => {
  const fixture = {
    season: 2026,
    week: 12,
    teams: [{
      team: "SF",
      players: [{
        player: "Example Receiver",
        position: "WR",
        practice: {
          wednesday: {
            status: "LP",
            estimated: true
          }
        }
      }]
    }]
  };

  const card = buildPracticeCard({
    name: "Example Receiver",
    team: "SF",
    position: "WR"
  }, fixture);

  assert.equal(card.days[0].status, "LP");
  assert.equal(card.days[0].estimated, true);
});

test("freshness classification is preserved", () => {
  const fixture = {
    season: 2026,
    week: 12,
    season_type: "regular",
    teams: [{
      team: "SF",
      freshness: {
        status: "UNVERIFIED"
      },
      players: [{
        player: "Example Receiver",
        position: "WR",
        practice: {}
      }]
    }]
  };

  const card = buildPracticeCard({
    name: "Example Receiver",
    team: "SF",
    position: "WR"
  }, fixture);

  assert.equal(card.season, 2026);
  assert.equal(card.week, 12);
  assert.equal(
    card.freshness.status,
    "UNVERIFIED"
  );
});

test("missing Friday remains unavailable", () => {
  const fixture = {
    teams: [{
      team: "SF",
      players: [{
        player: "Example Receiver",
        position: "WR",
        practice: {
          wednesday: {
            status: "DNP",
            estimated: false
          },
          thursday: {
            status: "LP",
            estimated: false
          }
        }
      }]
    }]
  };

  const card = buildPracticeCard({
    name: "Example Receiver",
    team: "SF",
    position: "WR"
  }, fixture);

  assert.equal(card.days[2].status, "NR");
  assert.notEqual(card.days[2].status, "DNP");
  assert.notEqual(card.days[2].status, "PENDING");
});

  }, data);

  assert.equal(card, null);
});
