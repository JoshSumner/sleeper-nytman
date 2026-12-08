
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

test("counts my Monday starters", () => {
  const result = M.playersToWatch([{
    leagueId: "1",
    leagueName: "League One",
    myMonday: [
      { id: "100", name: "Example QB" }
    ],
    opponentMonday: []
  }]);

  assert.equal(result[0].mine, 1);
  assert.equal(result[0].opponents, 0);
  assert.equal(result[0].net, 1);
});

test("counts opponent Monday starters", () => {
  const result = M.playersToWatch([{
    leagueId: "1",
    leagueName: "League One",
    myMonday: [],
    opponentMonday: [
      { id: "100", name: "Example QB" }
    ]
  }]);

  assert.equal(result[0].mine, 0);
  assert.equal(result[0].opponents, 1);
  assert.equal(result[0].net, -1);
});

test("detects mixed player exposure", () => {
  const result = M.playersToWatch([
    {
      leagueId: "1",
      leagueName: "League One",
      myMonday: [
        { id: "100", name: "Example QB" }
      ],
      opponentMonday: []
    },
    {
      leagueId: "2",
      leagueName: "League Two",
      myMonday: [],
      opponentMonday: [
        { id: "100", name: "Example QB" }
      ]
    }
  ]);

  assert.equal(result.length, 1);
  assert.equal(result[0].mine, 1);
  assert.equal(result[0].opponents, 1);
  assert.equal(result[0].net, 0);
  assert.equal(result[0].mixed, true);
  assert.equal(result[0].appearances.length, 2);
});

test("does not double-count duplicate starters", () => {
  const result = M.playersToWatch([{
    leagueId: "1",
    leagueName: "League One",
    myMonday: [
      { id: "100", name: "Example QB" },
      { id: "100", name: "Example QB" }
    ],
    opponentMonday: []
  }]);

  assert.equal(result[0].mine, 1);
});

test('MNM.1 equal combined starts are alphabetical regardless of net',()=>{
 const alpha={id:'a',name:'Alpha'},zulu={id:'z',name:'Zulu'};
 const players=M.playersToWatch([{leagueId:'1',myMonday:[alpha,zulu],opponentMonday:[alpha]},{leagueId:'2',myMonday:[zulu],opponentMonday:[]}]);
 assert.deepEqual(players.map(p=>p.id),['a','z']);
 assert.deepEqual(players.map(p=>p.net),[0,2]);
});

test("full lineup preserves roster slots, empty slots, actual zero and negative points",()=>{
 const rows=M.fullLineup({roster_positions:["QB","BN","SUPER_FLEX","IDP","IR"]},{starters:["a","0","b"],players_points:{a:0,b:-2}},{starters:["c"],players_points:{}},id=>({name:id}));
 assert.deepEqual(rows.map(r=>r.slot),["QB","SUPER_FLEX","IDP"]);
 assert.deepEqual(rows.map(r=>r.mine.points),[0,null,-2]);
 assert.equal(rows[1].mine.name,"Empty slot");assert.equal(rows[2].opponent.name,"Unavailable");assert.equal(rows[0].opponent.points,null);
});
test("full lineup retains starters when slot configuration is missing",()=>{
 const rows=M.fullLineup({}, {starters:["a"]}, {},()=>null);
 assert.deepEqual(rows,[{slot:"—",mine:{name:"Player a",points:null},opponent:{name:"Unavailable",points:null}}]);
});
