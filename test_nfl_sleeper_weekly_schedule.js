"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  NFL_TEAMS
} = require("./nfl_sleeper_schedule_validation.js");

const {
  adaptSleeperWeeklySchedule
} = require("./nfl_sleeper_weekly_schedule.js");

const PERIOD = Object.freeze({
  season: 2026,
  week: 5,
  season_type: "REG"
});

function fixtures() {
  const season = [];

  for (let week = 1; week <= 18; week++) {
    const date = new Date(
      Date.UTC(2026, 8, 13 + (week - 1) * 7)
    ).toISOString().slice(0, 10);

    for (let index = 0; index < 16; index++) {
      if (
        (week === 5 && index < 8) ||
        (week === 6 && index >= 8)
      ) {
        continue;
      }

      season.push({
        game_id: `2026-${week}-${index}`,
        week,
        home: NFL_TEAMS[index * 2],
        away: NFL_TEAMS[index * 2 + 1],
        date,
        status: "pre_game"
      });
    }
  }

  const weekly = season
    .filter(game => game.week === PERIOD.week)
    .map(game => {
      const kickoff = Date.parse(
        `${game.date}T17:00:00Z`
      );

      return {
        game_id: game.game_id,
        provider_id: `provider-${game.game_id}`,
        season: "2026",
        week: PERIOD.week,
        season_type: "regular",
        sport: "nfl",
        date: game.date,
        status: "pre_game",
        start_time: kickoff,
        updated_at: kickoff - 3600000,
        last_updated: kickoff - 3600000,

        metadata: {
          game_key: game.game_id,
          season: 2026,
          week: PERIOD.week,
          season_type: 1,
          home_team: game.home,
          away_team: game.away,
          day: game.date,
          date_time: new Date(kickoff).toISOString(),
          status: "scheduled",
          canceled: false,
          has_started: false,
          is_in_progress: false,
          is_over: false,

          channel: "NBC/Peacock",
          event_name: "Sunday Night Football",

          stadium_details: {
            name: "Example Stadium",
            city: "Example City",
            state: "PA",
            country: "USA",
            capacity: 68400,
            playing_surface: "artificial",
            type: "outdoor"
          },

          geo_lat: "40.446653",
          geo_long: "-80.015844",

          forecast_description: "Moderate Rain",
          forecast_temp_high: 61,
          forecast_temp_low: 50,
          forecast_wind_speed: 16,

          home_record: "7-4-0",
          away_record: "5-6-0",

          quarter: "",
          quarter_num: "",
          is_overtime: false,

          sportradar_game_id: "example-sportradar",
          genius_id: "123456",
          fantasydata_id: 19646
        },

        reactions: {
          heart: 100
        },

        total_views: 1000
      };
    });

  return {
    season,
    weekly,
    period: { ...PERIOD }
  };
}

function evaluate(f) {
  return adaptSleeperWeeklySchedule(
    f.season,
    f.weekly,
    f.period
  );
}

function assertValid(f = fixtures()) {
  const result = evaluate(f);

  assert.equal(
    result.valid,
    true,
    JSON.stringify(result.errors)
  );

  assert.equal(result.error_count, 0);
  assert.deepEqual(result.errors, []);
  assert.ok(result.schedule);
  assert.ok(result.enrichment);
  assert.ok(result.diagnostics);

  return result;
}

function assertInvalid(f, code) {
  const result = evaluate(f);

  assert.equal(result.valid, false);
  assert.equal(result.schedule, null);
  assert.equal(result.enrichment, null);
  assert.equal(result.diagnostics, null);

  assert.equal(
    result.error_count,
    result.errors.length
  );

  assert.ok(
    result.errors.some(
      error => error.code === code
    ),
    `Expected ${code}: ` +
      JSON.stringify(result.errors)
  );

  return result;
}

function setStatus(f, status, metadata) {
  const game = f.weekly[0];

  game.status = status;

  Object.assign(
    game.metadata,
    metadata
  );

  f.season.find(
    item => item.game_id === game.game_id
  ).status = status;
}

test("accepts complete reconciled weekly schedule", () => {
  const result = assertValid();

  assert.equal(result.schedule.source, "Sleeper");
  assert.equal(result.schedule.season, 2026);
  assert.equal(result.schedule.week, 5);
  assert.equal(result.schedule.season_type, "REG");
  assert.equal(result.schedule.game_count, 8);
  assert.equal(result.schedule.games.length, 8);
});

test("derives bye teams from validated season schedule", () => {
  const result = assertValid();

  assert.deepEqual(
    result.schedule.teams_without_games,
    NFL_TEAMS.slice(0, 16)
  );

  assert.equal(
    result.schedule.active_teams.length,
    16
  );
});

test("creates provider-independent canonical game identities", () => {
  const result = assertValid();

  for (const game of result.schedule.games) {
    assert.equal(
      game.canonical_game_id,
      `2026:REG:5:${game.away_team}:${game.home_team}`
    );
  }
});

test("preserves Sleeper game identifiers", () => {
  const f = fixtures();
  const result = assertValid(f);

  assert.deepEqual(
    result.schedule.games
      .map(game => game.sleeper_game_id)
      .sort(),
    f.weekly
      .map(game => game.game_id)
      .sort()
  );
});

test("rejects incomplete full-season schedule", () => {
  const f = fixtures();

  f.season.pop();

  assertInvalid(
    f,
    "INVALID_SEASON_GAME_COUNT"
  );
});

test("rejects incomplete weekly response", () => {
  const f = fixtures();

  f.weekly.pop();

  const result = assertInvalid(
    f,
    "WEEKLY_GAME_COUNT_MISMATCH"
  );

  assert.ok(
    result.errors.some(
      error => error.code === "MISSING_WEEKLY_GAME"
    )
  );
});

test("rejects unexpected weekly game", () => {
  const f = fixtures();

  f.weekly[0].game_id = "unexpected";

  assertInvalid(
    f,
    "UNEXPECTED_WEEKLY_GAME"
  );
});

test("rejects duplicate weekly game identifiers", () => {
  const f = fixtures();

  f.weekly[1].game_id =
    f.weekly[0].game_id;

  assertInvalid(
    f,
    "DUPLICATE_WEEKLY_GAME_ID"
  );
});

test("rejects missing weekly game identifier", () => {
  const f = fixtures();

  delete f.weekly[0].game_id;

  assertInvalid(
    f,
    "INVALID_WEEKLY_GAME_ID"
  );
});

test("rejects nonarray weekly response", () => {
  const f = fixtures();

  f.weekly = {};

  assertInvalid(
    f,
    "INVALID_WEEKLY_SCORES"
  );
});

test("rejects malformed weekly game", () => {
  const f = fixtures();

  f.weekly[0] = null;

  assertInvalid(
    f,
    "INVALID_WEEKLY_GAME"
  );
});

test("rejects missing game metadata", () => {
  const f = fixtures();

  delete f.weekly[0].metadata;

  assertInvalid(
    f,
    "INVALID_WEEKLY_GAME"
  );
});

test("rejects unsupported postseason period", () => {
  const f = fixtures();

  f.period.season_type = "POST";

  assertInvalid(
    f,
    "INVALID_EXPECTED_PERIOD"
  );
});

test("rejects incorrect weekly season", () => {
  const f = fixtures();

  f.weekly[0].season = "2025";

  assertInvalid(
    f,
    "WEEKLY_PERIOD_MISMATCH"
  );
});

test("rejects incorrect weekly reporting week", () => {
  const f = fixtures();

  f.weekly[0].week = 6;

  assertInvalid(
    f,
    "WEEKLY_PERIOD_MISMATCH"
  );
});

test("rejects incorrect metadata reporting period", () => {
  const f = fixtures();

  f.weekly[0].metadata.season_type = 2;

  assertInvalid(
    f,
    "WEEKLY_PERIOD_MISMATCH"
  );
});

test("rejects inconsistent metadata game key", () => {
  const f = fixtures();

  f.weekly[0].metadata.game_key = "wrong";

  assertInvalid(
    f,
    "WEEKLY_GAME_KEY_MISMATCH"
  );
});

test("rejects incorrect home team", () => {
  const f = fixtures();

  f.weekly[0].metadata.home_team = "ARI";

  assertInvalid(
    f,
    "WEEKLY_MATCHUP_MISMATCH"
  );
});

test("rejects incorrect away team", () => {
  const f = fixtures();

  f.weekly[0].metadata.away_team = "ATL";

  assertInvalid(
    f,
    "WEEKLY_MATCHUP_MISMATCH"
  );
});

test("accepts equivalent team abbreviations", () => {
  const f = fixtures();

  for (const game of f.weekly) {
    if (game.metadata.home_team === "LAR") {
      game.metadata.home_team = "LA";
    }

    if (game.metadata.away_team === "LAR") {
      game.metadata.away_team = "LA";
    }
  }

  const result = assertValid(f);

  assert.ok(
    result.schedule.games.some(
      game =>
        game.home_team === "LAR" ||
        game.away_team === "LAR"
    )
  );
});

test("rejects inconsistent game date", () => {
  const f = fixtures();

  f.weekly[0].date = "2026-10-12";

  assertInvalid(
    f,
    "WEEKLY_GAME_DATE_MISMATCH"
  );
});

test("rejects missing kickoff timestamp", () => {
  const f = fixtures();

  delete f.weekly[0].start_time;

  assertInvalid(
    f,
    "INVALID_WEEKLY_KICKOFF"
  );
});

test("rejects conflicting kickoff representations", () => {
  const f = fixtures();

  f.weekly[0].start_time += 60000;

  assertInvalid(
    f,
    "KICKOFF_TIMESTAMP_MISMATCH"
  );
});

test("rejects kickoff on incorrect Eastern calendar date", () => {
  const f = fixtures();

  const game = f.weekly[0];

  game.start_time += 86400000;

  game.metadata.date_time =
    new Date(game.start_time).toISOString();

  assertInvalid(
    f,
    "KICKOFF_DATE_MISMATCH"
  );
});

test("accepts evening kickoff crossing UTC midnight", () => {
  const f = fixtures();

  const game = f.weekly[0];

  game.start_time = Date.parse(
    "2026-10-12T00:20:00Z"
  );

  game.metadata.date_time =
    new Date(game.start_time).toISOString();

  const result = assertValid(f);

  const normalized = result.schedule.games.find(
    item => item.sleeper_game_id === game.game_id
  );

  assert.equal(
    normalized.game_date,
    "2026-10-11"
  );

  assert.equal(
    normalized.kickoff,
    "2026-10-12T00:20:00.000Z"
  );
});

test("normalizes upcoming games as scheduled", () => {
  const result = assertValid();

  assert.ok(
    result.schedule.games.every(
      game => game.game_state === "SCHEDULED"
    )
  );
});

test("accepts created metadata for consistent pregame states", () => {
  const f = fixtures();
  for (const game of f.weekly) {
    game.metadata.status = "created";
    game.metadata.has1st_quarter_started = true;
  }
  const result = assertValid(f);
  assert.ok(result.schedule.games.every(
    game => game.game_state === "SCHEDULED"
  ));
});

test("rejects created metadata with contradictory game flags", () => {
  for (const field of ["canceled", "has_started", "is_in_progress", "is_over"]) {
    const f = fixtures();
    f.weekly[0].metadata.status = "created";
    f.weekly[0].metadata[field] = true;
    assertInvalid(f, "UNVERIFIED_WEEKLY_GAME_STATE");
  }
});

test("rejects unknown pregame metadata status", () => {
  const f = fixtures();
  f.weekly[0].metadata.status = "unknown";
  assertInvalid(f, "UNVERIFIED_WEEKLY_GAME_STATE");
});

test("normalizes completed games as final", () => {
  const f = fixtures();

  setStatus(f, "complete", {
    status: "closed",
    has_started: true,
    is_in_progress: false,
    is_over: true
  });

  const result = assertValid(f);

  assert.ok(
    result.schedule.games.some(
      game => game.game_state === "FINAL"
    )
  );
});

test("normalizes supported in-progress game state", () => {
  const f = fixtures();

  setStatus(f, "in_progress", {
    status: "inprogress",
    has_started: true,
    is_in_progress: true,
    is_over: false
  });

  const result = assertValid(f);

  assert.ok(
    result.schedule.games.some(
      game => game.game_state === "LIVE"
    )
  );
});

test("rejects canceled games", () => {
  const f = fixtures();

  f.weekly[0].metadata.canceled = true;

  assertInvalid(
    f,
    "UNVERIFIED_WEEKLY_GAME_STATE"
  );
});

test("rejects inconsistent game state flags", () => {
  const f = fixtures();

  f.weekly[0].metadata.is_over = true;

  assertInvalid(
    f,
    "UNVERIFIED_WEEKLY_GAME_STATE"
  );
});

test("rejects unknown game status", () => {
  const f = fixtures();

  setStatus(f, "postponed", {
    status: "postponed"
  });

  assertInvalid(
    f,
    "UNVERIFIED_WEEKLY_GAME_STATE"
  );
});

test("rejects conflicting cross-endpoint game status", () => {
  const f = fixtures();

  const game = f.weekly[0];

  game.status = "complete";

  Object.assign(game.metadata, {
    status: "closed",
    has_started: true,
    is_in_progress: false,
    is_over: true
  });

  assertInvalid(
    f,
    "CROSS_ENDPOINT_STATUS_MISMATCH"
  );
});

test("preserves broadcast and special event information", () => {
  const result = assertValid();

  assert.deepEqual(
    result.enrichment.games[0].broadcast,
    {
      channel: "NBC/Peacock",
      event_name: "Sunday Night Football"
    }
  );
});

test("preserves stadium and playing surface information", () => {
  const result = assertValid();

  const venue = result.enrichment.games[0].venue;

  assert.equal(
    venue.stadium_details.name,
    "Example Stadium"
  );

  assert.equal(
    venue.stadium_details.playing_surface,
    "artificial"
  );

  assert.equal(
    venue.stadium_details.capacity,
    68400
  );

  assert.equal(venue.latitude, "40.446653");
  assert.equal(venue.longitude, "-80.015844");
});

test("preserves weather forecast information", () => {
  const result = assertValid();

  assert.deepEqual(
    result.enrichment.games[0].weather,
    {
      description: "Moderate Rain",
      temperature_high: 61,
      temperature_low: 50,
      wind_speed: 16
    }
  );
});

test("preserves team records", () => {
  const result = assertValid();

  assert.deepEqual(
    result.enrichment.games[0].team_records,
    {
      home: "7-4-0",
      away: "5-6-0"
    }
  );
});

test("preserves scores and game progress when available", () => {
  const f = fixtures();

  Object.assign(f.weekly[0].metadata, {
    home_score: 17,
    away_score: 10,
    quarter: "F",
    quarter_num: 4,
    time_remaining: "00:00"
  });

  setStatus(f, "complete", {
    status: "closed",
    has_started: true,
    is_in_progress: false,
    is_over: true
  });

  const result = assertValid(f);

  const game = result.enrichment.games.find(
    item =>
      item.sleeper_game_id === f.weekly[0].game_id
  );

  assert.equal(game.game_progress.home_score, 17);
  assert.equal(game.game_progress.away_score, 10);
  assert.equal(game.game_progress.quarter, "F");
  assert.equal(game.game_progress.quarter_number, 4);
  assert.equal(game.game_progress.time_remaining, "00:00");
});

test("preserves provider identifiers and source timestamps", () => {
  const result = assertValid();

  const game = result.enrichment.games[0];

  assert.ok(game.provider_game_id);

  assert.equal(
    game.source_metadata.sportradar_game_id,
    "example-sportradar"
  );

  assert.equal(
    game.source_metadata.genius_id,
    "123456"
  );

  assert.equal(
    game.source_metadata.fantasydata_id,
    19646
  );

  assert.ok(game.source_metadata.updated_at);
  assert.ok(game.source_metadata.last_updated);
});

test("accepts missing optional enrichment fields", () => {
  const f = fixtures();

  for (const game of f.weekly) {
    delete game.provider_id;

    for (const field of [
      "channel",
      "event_name",
      "stadium_details",
      "forecast_description",
      "forecast_temp_high",
      "forecast_temp_low",
      "forecast_wind_speed",
      "home_record",
      "away_record",
      "home_score",
      "away_score"
    ]) {
      delete game.metadata[field];
    }
  }

  const result = assertValid(f);
  const game = result.enrichment.games[0];

  assert.equal(game.provider_game_id, null);
  assert.equal(game.broadcast.channel, null);
  assert.equal(game.venue.stadium_details, null);
  assert.equal(game.weather.temperature_high, null);
  assert.equal(game.team_records.home, null);
  assert.equal(game.game_progress.home_score, null);
});

test("preserves complete raw API responses", () => {
  const f = fixtures();

  const result = assertValid(f);

  assert.deepEqual(
    result.diagnostics.raw_season_schedule,
    f.season
  );

  assert.deepEqual(
    result.diagnostics.raw_weekly_scores,
    f.weekly
  );
});

test("keeps enrichment changes separate from core schedule", () => {
  const f = fixtures();

  const original = assertValid(f);

  f.weekly[0].metadata.forecast_wind_speed = 30;
  f.weekly[0].metadata.channel = "CBS";
  f.weekly[0].reactions.heart = 500;
  f.weekly[0].total_views = 9000;

  const updated = assertValid(f);

  assert.deepEqual(
    original.schedule,
    updated.schedule
  );

  assert.notDeepEqual(
    original.enrichment,
    updated.enrichment
  );

  assert.notDeepEqual(
    original.diagnostics,
    updated.diagnostics
  );
});

test("does not modify original API responses", () => {
  const f = fixtures();

  const original = JSON.parse(
    JSON.stringify(f)
  );

  assertValid(f);

  assert.deepEqual(f, original);
});

test("returns detached diagnostic and enrichment objects", () => {
  const f = fixtures();

  const original = JSON.parse(
    JSON.stringify(f)
  );

  const result = assertValid(f);

  result.diagnostics.raw_weekly_scores[0]
    .metadata.channel = "Changed";

  result.diagnostics.raw_season_schedule[0]
    .home = "Changed";

  result.enrichment.games[0]
    .venue.stadium_details.name = "Changed";

  assert.deepEqual(f, original);
});

test("returns deterministic core schedule and enrichment ordering", () => {
  const f = fixtures();

  const first = assertValid(f);

  f.season.reverse();
  f.weekly.reverse();

  const second = assertValid(f);

  assert.deepEqual(
    first.schedule,
    second.schedule
  );

  assert.deepEqual(
    first.enrichment,
    second.enrichment
  );
});

test("does not retain errors between adapter evaluations", () => {
  const f = fixtures();

  f.weekly.pop();

  assertInvalid(
    f,
    "WEEKLY_GAME_COUNT_MISMATCH"
  );

  assertValid();
});

test("publication dry run revalidates raw collection and published schedule", () => {
  const {evaluateRun} = require("./evaluate_nfl_beta_dry_run.js");
  const f = fixtures();
  const collection = assertValid(f);
  const games = collection.schedule.games.map(g => ({...g,game_id:g.sleeper_game_id}));
  collection.schedule.games = games;
  const teams = Object.fromEntries(games.flatMap(g => [g.home_team,g.away_team].map(team => [team,{team,game_id:g.game_id,reports:[]}])));
  const candidate = {...f.period,generated_at:"2026-10-10T00:00:00Z",staging_only:true,production_verified:0,schedule_source:"Sleeper",games,teams_without_games:collection.schedule.teams_without_games,team_calendars:teams,events:[]};
  const published = {...candidate,generated_at:"2026-10-09T23:00:00Z"};
  const bytes = Buffer.from(JSON.stringify(published));
  const manifest = {schedule:{games,teams}};
  const roster = {"1":{team:games[0].home_team,position:"WR",full_name:"Example Player"}};
  const now = Date.parse("2026-10-10T00:01:00Z");
  const run = (c=collection,m=manifest) => evaluateRun(candidate,bytes,c,roster,m,now);
  assert.equal(run().decision,"SKIP",JSON.stringify(run()));
  const team = games[0].home_team;
  teams[team].reports.push({date:"2026-10-09",practice_report_expected:true});
  const observation = {...f.period,team,game_id:games[0].game_id,player:"Example Player",position:"WR",practice_date:"2026-10-09",status:"LP"};
  candidate.events.push({...observation,observations:[observation],production_eligible:false,sleeper_id:"1",candidate_ids:["1"],identity_status:"MATCHED"});
  assert.equal(run().decision,"DRY_RUN",JSON.stringify(run()));
  const offsetManifest = structuredClone(manifest);
  const offset = value => new Date(Date.parse(value) - 5 * 3600000).toISOString().replace("Z", "-05:00");
  for (const game of offsetManifest.schedule.games) game.kickoff = offset(game.kickoff);
  assert.equal(run(collection,offsetManifest).decision,"DRY_RUN");
  offsetManifest.schedule.games[0].kickoff = "invalid";
  assert.equal(run(collection,offsetManifest).decision,"BLOCK");
  offsetManifest.schedule.games[0].kickoff = new Date(Date.parse(games[0].kickoff)+60000).toISOString();
  assert.equal(run(collection,offsetManifest).code,"COLLECTION_SCHEDULE_MISMATCH");
  const invalid = structuredClone(collection); invalid.diagnostics.raw_weekly_scores.pop();
  assert.equal(run(invalid).code,"RAW_SCHEDULE_VALIDATION_FAILED");
  const wrong = structuredClone(manifest); wrong.schedule.games.pop();
  assert.equal(run(collection,wrong).code,"COLLECTION_SCHEDULE_MISMATCH");
  const calendar = structuredClone(manifest); delete calendar.schedule.teams[games[0].home_team];
  assert.equal(run(collection,calendar).code,"COLLECTION_CALENDAR_MISMATCH");
});
test("production authorization binds candidate and baseline to approved context", () => {
  const {evaluateRun} = require("./evaluate_nfl_beta_dry_run.js");
  const f = fixtures();
  const collection = assertValid(f);
  const games = collection.schedule.games.map(g => ({...g,game_id:g.sleeper_game_id}));
  collection.schedule.games = games;
  const teams = Object.fromEntries(games.flatMap(g => [g.home_team,g.away_team].map(team => [team,{team,game_id:g.game_id,reports:[]}])));
  const candidate = {...f.period,generated_at:"2026-10-10T00:00:00Z",staging_only:true,production_verified:0,schedule_source:"Sleeper",games,teams_without_games:collection.schedule.teams_without_games,team_calendars:teams,events:[]};
  const published = {...candidate,generated_at:"2026-10-09T23:00:00Z"};
  const bytes = Buffer.from(JSON.stringify(published));
  const manifest = {schedule:{games,teams}};
  const roster = {"1":{team:games[0].home_team,position:"WR",full_name:"Example Player"}};
  const now = Date.parse("2026-10-10T00:01:00Z");
  const run = (c=collection,m=manifest) => evaluateRun(candidate,bytes,c,roster,m,now);
  assert.equal(run().decision,"SKIP",JSON.stringify(run()));
  const team = games[0].home_team;
  teams[team].reports.push({date:"2026-10-09",practice_report_expected:true});
  const observation = {...f.period,team,game_id:games[0].game_id,player:"Example Player",position:"WR",practice_date:"2026-10-09",status:"LP"};
  candidate.events.push({...observation,observations:[observation],production_eligible:false,sleeper_id:"1",candidate_ids:["1"],identity_status:"MATCHED"});
  assert.equal(run().decision,"DRY_RUN",JSON.stringify(run()));
  const {authorizePublication} = require("./authorize_nfl_beta_publication.js");
  const commit = "a".repeat(40);
  const input = {branch:"main",enabled:true,initialized:true,event:"schedule",candidateBytes:Buffer.from(JSON.stringify(candidate)),baselineBytes:bytes,currentBytes:bytes,baselineCommit:commit,currentCommit:commit,collection,roster,manifest,now};
  const approved = authorizePublication(input);
  assert.equal(approved.decision,"PUBLISH",JSON.stringify(approved));
  assert.equal(approved.eligible,true);
  assert.equal(approved.candidate_sha256,require("node:crypto").createHash("sha256").update(input.candidateBytes).digest("hex"));
  for (const change of [{branch:"injury-report-testing"},{enabled:false},{initialized:false},{event:"push"},{currentCommit:"b".repeat(40)},{currentBytes:Buffer.concat([bytes,Buffer.from(" ")])},{now:NaN},{now:now+3*3600000}]) {
    assert.equal(authorizePublication({...input,...change}).decision,"BLOCK",JSON.stringify(change));
  }
  const unchanged = structuredClone(candidate);
  const previous = {...unchanged,generated_at:"2026-10-09T23:00:00Z"};
  const previousBytes = Buffer.from(JSON.stringify(previous));
  assert.equal(authorizePublication({...input,baselineBytes:previousBytes,currentBytes:previousBytes}).decision,"SKIP");
});

// Captured Week 13 halftime state, applied to reconciled schedule fixture.
const halftimeMetadata = {
  "status": "halftime",
  "quarter": "HALF",
  "quarter_num": 2,
  "time_remaining": "00:00",
  "has_started": true,
  "is_in_progress": true,
  "is_over": false,
  "canceled": false,
  "closed": false
};
test("accepts captured halftime state as LIVE", () => {
  const f = fixtures();
  setStatus(f, "in_game", halftimeMetadata);
  const result = assertValid(f);
  assert.ok(result.schedule.games.some(game => game.game_state === "LIVE"));
});
// GB at CHI as captured on 2026-12-25 at 21:05:59Z, for at most 20 seconds.
const inGameMetadata = {
  "status": "in_game",
  "quarter": "4",
  "quarter_num": 4,
  "time_remaining": "1:16",
  "has_started": true,
  "is_in_progress": true,
  "is_over": false,
  "canceled": false,
  "closed": false
};
test("accepts the captured in_game wording as LIVE only when every flag agrees", () => {
  const f = fixtures();
  setStatus(f, "in_game", inGameMetadata);
  assert.ok(assertValid(f).schedule.games.some(game => game.game_state === "LIVE"));
  for (const flags of [{canceled:true},{has_started:false},{is_in_progress:false},{is_over:true},{status:"mystery"}]) {
    const bad = fixtures();
    setStatus(bad, "in_game", {...inGameMetadata,...flags});
    assertInvalid(bad, "UNVERIFIED_WEEKLY_GAME_STATE");
  }
});
for (const flags of [{canceled:true},{has_started:false},{is_in_progress:false},{is_over:true}]) {
  test("rejects contradictory halftime flags " + JSON.stringify(flags), () => {
    const f = fixtures();
    setStatus(f, "in_game", {...halftimeMetadata,...flags});
    assertInvalid(f, "UNVERIFIED_WEEKLY_GAME_STATE");
  });
}

const {loadBrowserWeeklySchedule} = require('./nfl_sleeper_weekly_schedule.js');
function lagFixture(seasonStatus='pre_game', weeklyStatus='in_progress') {
  const f=fixtures();
  const final=weeklyStatus==='complete';
  setStatus(f,weeklyStatus,{status:final?'closed':'inprogress',has_started:true,is_in_progress:!final,is_over:final});
  f.season.find(g=>g.game_id===f.weekly[0].game_id).status=seasonStatus;
  return f;
}
async function browserLoad(f, {now=f.weekly[0].start_time+1000, recover=false}={}) {
  let calls=0, weeklyCalls=0; const waits=[];
  const result=await loadBrowserWeeklySchedule(async()=>{
    calls++;
    return recover&&calls>1?f.season.map(g=>g.game_id===f.weekly[0].game_id?{...g,status:f.weekly[0].status}:g):f.season;
  },async()=>{weeklyCalls++;return f.weekly;},f.period,{now:()=>now,sleep:async ms=>waits.push(ms)});
  return {result,calls,weeklyCalls,waits};
}
test('browser retries both endpoints and recovers strict agreement',async()=>{
  const f=lagFixture(); const r=await browserLoad(f,{recover:true});
  assert.equal(r.result.valid,true);assert.equal(r.calls,2);assert.equal(r.weeklyCalls,2);assert.deepEqual(r.waits,[1000]);assert.equal(r.result.diagnostics.reconciled_statuses,undefined);
});
test('browser accepts coherent forward live state only after bounded retries',async()=>{
  const f=lagFixture();assertInvalid(f,'CROSS_ENDPOINT_STATUS_MISMATCH');const r=await browserLoad(f);
  assert.equal(r.result.valid,true);assert.equal(r.calls,3);assert.equal(r.weeklyCalls,3);assert.deepEqual(r.waits,[1000,2000]);assert.equal(r.result.schedule.games.find(g=>g.sleeper_game_id===f.weekly[0].game_id).game_state,'LIVE');assert.equal(r.result.diagnostics.reconciled_statuses.length,1);
});
test('browser accepts coherent live-to-final transition after kickoff',async()=>{
  const f=lagFixture('in_game','complete');const r=await browserLoad(f);assert.equal(r.result.valid,true);assert.equal(r.result.schedule.games.find(g=>g.sleeper_game_id===f.weekly[0].game_id).game_state,'FINAL');
});
test('browser accepts equivalent live status aliases',async()=>{
  const r=await browserLoad(lagFixture('live','in_progress'));assert.equal(r.result.valid,true);
});
test('browser never accepts a forward mismatch before kickoff',async()=>{
  const f=lagFixture();const r=await browserLoad(f,{now:f.weekly[0].start_time-1});assert.equal(r.result.valid,false);assert.equal(r.result.schedule,null);
});
test('browser never downgrades a started game to pregame',async()=>{
  const f=fixtures();f.season.find(g=>g.game_id===f.weekly[0].game_id).status='in_progress';const r=await browserLoad(f);assert.equal(r.result.valid,false);
});
test('browser rejects unknown season status and skipped transition',async()=>{
  for(const f of [lagFixture('postponed'),lagFixture('pre_game','complete'),lagFixture('complete')]) {const r=await browserLoad(f);assert.equal(r.result.valid,false);}
});
test('browser rejects other validation errors without retry or reconciliation',async()=>{
  for(const mutate of [f=>f.weekly[0].metadata.home_team='ZZZ',f=>f.weekly[0].metadata.date_time='invalid',f=>f.weekly.pop(),f=>f.weekly[0].metadata.week=99]){
    const f=lagFixture();mutate(f);const r=await browserLoad(f);assert.equal(r.result.valid,false);assert.equal(r.calls,1);assert.equal(r.result.schedule,null);
  }
});
test('browser retries an unclear game state, but never accepts one',async()=>{
  for(const mutate of [f=>f.weekly[0].metadata.canceled=true,f=>f.weekly[0].metadata.is_over=true,f=>f.weekly[0].metadata.status='mystery']){
    const f=lagFixture('in_game','in_game');mutate(f);const r=await browserLoad(f);
    assert.equal(r.result.valid,false);assert.equal(r.calls,3);assert.deepEqual(r.waits,[1000,2000]);assert.equal(r.result.schedule,null);
  }
});
test('browser recovers when the game state clears up or a request fails once',async()=>{
  const good=lagFixture('in_game','in_game'), waits=[];
  const load=(season,weekly)=>loadBrowserWeeklySchedule(season,weekly,good.period,{now:()=>good.weekly[0].start_time+1000,sleep:async ms=>waits.push(ms)});
  let n=0;
  const cleared=await load(async()=>good.season,async()=>{n++;if(n>1)return good.weekly;const bad=structuredClone(good.weekly);bad[0].metadata.status='mystery';return bad;});
  assert.equal(cleared.valid,true);assert.deepEqual([n,waits.splice(0)],[2,[1000]]);
  n=0;
  const network=await load(async()=>good.season,async()=>{if(++n<3)throw new Error('Load failed');return good.weekly;});
  assert.equal(network.valid,true);assert.deepEqual([n,waits.splice(0)],[3,[1000,2000]]);
  n=0;
  await assert.rejects(load(async()=>good.season,async()=>{n++;throw new Error('HTTP 503');}),/HTTP 503/);
  assert.equal(n,3);
});
