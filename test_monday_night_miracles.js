
const test = require("node:test");
const assert = require("node:assert/strict");

const M = require("./monday_night_miracles.js");

test("excludes Chopped leagues", () => {
  assert.equal(
    M.isChopped({ settings: { type: 3 } }),
    true
  );

  assert.equal(
    M.isChopped({ settings: { type: 2 } }),
    false
  );
});

test("finds opponent by matchup ID", () => {
  const mine = {
    roster_id: 3,
    matchup_id: 1
  };

  const records = [
    mine,
    { roster_id: 1, matchup_id: 1 },
    { roster_id: 4, matchup_id: 2 }
  ];

  assert.equal(
    M.findOpponent(mine, records).roster_id,
    1
  );
});

test("rejects missing opponent", () => {
  assert.equal(
    M.findOpponent(
      { roster_id: 3, matchup_id: 1 },
      []
    ),
    null
  );
});

test("calculates points needed", () => {
  assert.equal(
    M.pointsToWin(92.69, 101.15),
    8.47
  );

  assert.equal(
    M.pointsToWin(123.56, 155.56),
    32.01
  );
});

test("formats season records", () => {
  assert.equal(
    M.getRecord({
      settings: {
        wins: 7,
        losses: 5,
        ties: 0
      }
    }),
    "7-5"
  );

  assert.equal(
    M.getRecord({
      settings: {
        wins: 7,
        losses: 4,
        ties: 1
      }
    }),
    "7-4-1"
  );
});

test("identifies multiple Monday starters", () => {
  const matchup = {
    starters: ["1", "2", "3"],
    players_points: {
      1: 0,
      2: 0,
      3: 10
    }
  };

  const players = {
    1: {
      name: "Monday QB",
      team: "CAR"
    },
    2: {
      name: "Monday WR",
      team: "CAR"
    },
    3: {
      name: "Sunday RB",
      team: "DAL"
    }
  };

  const games = {
    CAR: {
      date: "2026-12-01T01:15:00Z",
      state: "Scheduled"
    },
    DAL: {
      date: "2026-11-29T18:00:00Z",
      state: "Final"
    }
  };

  const result = M.mondayStarters({
    matchup,
    getPlayer: id => players[id],
    getGame: team => games[team]
  });

  assert.equal(result.length, 2);
});

test("excludes matchups without Monday players", () => {
  const result = M.buildMatchup({
    league: {
      league_id: "123",
      name: "Example",
      settings: { type: 2 }
    },
    mine: {
      roster_id: 1,
      matchup_id: 5,
      points: 100,
      starters: []
    },
    records: [
      {
        roster_id: 1,
        matchup_id: 5
      },
      {
        roster_id: 2,
        matchup_id: 5,
        points: 90,
        starters: []
      }
    ],
    myRoster: null,
    getRoster: () => null,
    getPlayer: () => null,
    getGame: () => null
  });

  assert.equal(result, null);
});
