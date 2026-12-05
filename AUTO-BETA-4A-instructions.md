# AUTO.BETA.4A - Compare kickoff instants

Branch: `injury-report-testing`. Replace complete files; do not append. No production changes.

## Change 1

File: `/evaluate_nfl_beta_dry_run.js`

Branch: `injury-report-testing`

### Search For

Locate the opening lines (first occurrence at the top):

```javascript
"use strict";
const fs = require("node:fs");
const { adaptSleeperWeeklySchedule } = require("./nfl_sleeper_weekly_schedule.js");
```

### Replace With

Select the entire file from the first line to the end and replace it with:

```javascript
"use strict";
const fs = require("node:fs");
const { adaptSleeperWeeklySchedule } = require("./nfl_sleeper_weekly_schedule.js");
const { resolveSchedulePeriod } = require("./nfl_schedule_period_transition.js");
const { evaluateBetaPublication } = require("./nfl_beta_publication_decision.js");

function evaluateRun(candidate, publishedBytes, collection, roster, manifest, now = Date.now()) {
  const block = code => ({decision:"BLOCK", eligible:false, code});
  try {
    if (collection.valid !== true || collection.error_count !== 0 ||
        !Array.isArray(collection.errors) || collection.errors.length) return block("INVALID_COLLECTION");
    const expectedPeriod = Object.fromEntries(["season","week","season_type"].map(k => [k, collection.schedule[k]]));
    const weekly = adaptSleeperWeeklySchedule(collection.diagnostics.raw_season_schedule,
      collection.diagnostics.raw_weekly_scores, expectedPeriod);
    if (!weekly.valid) return block("RAW_SCHEDULE_VALIDATION_FAILED");
    const published = JSON.parse(publishedBytes.toString("utf8"));
    const transition = resolveSchedulePeriod(published, weekly.schedule);
    if (!transition.valid) return block("PUBLISHED_SCHEDULE_TRANSITION_FAILED");
    const fields = ["game_id","sleeper_game_id","home_team","away_team","kickoff","game_state"];
    const project = games => JSON.stringify(games.map(g => fields.map(k => {
      if (k !== "kickoff") return g[k];
      const instant = Date.parse(g[k]);
      if (typeof g[k] !== "string" || !Number.isFinite(instant)) throw new Error("Invalid kickoff timestamp");
      return instant;
    })).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
    if (project(transition.schedule.games) !== project(collection.schedule.games) ||
        project(manifest.schedule.games) !== project(collection.schedule.games)) return block("COLLECTION_SCHEDULE_MISMATCH");
    if (JSON.stringify(candidate.team_calendars) !== JSON.stringify(manifest.schedule.teams)) return block("COLLECTION_CALENDAR_MISMATCH");
    return evaluateBetaPublication(candidate, publishedBytes, {expectedPeriod, now,
      schedule:transition.schedule, weeklySchedule:weekly.schedule, roster});
  } catch (error) { return block("INVALID_RUN_INPUT: " + error.message); }
}
module.exports = {evaluateRun};
if (require.main === module) {
  try {
    const [candidate, published, collection, roster, manifest] = process.argv.slice(2);
    const read = path => JSON.parse(fs.readFileSync(path,"utf8"));
    const result = evaluateRun(read(candidate),fs.readFileSync(published),read(collection),read(roster),read(manifest));
    console.log(JSON.stringify(result,null,2));
    if (result.decision === "BLOCK") process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 2; }
}
```

### Commit Message

```text
AUTO.BETA.4A - Compare collection kickoff instants
```

## Change 2

File: `/nfl_beta_publication_decision.js`

Branch: `injury-report-testing`

### Search For

Locate the opening lines (first occurrence at the top):

```javascript
"use strict";

const { createHash } = require("node:crypto");
```

### Replace With

Select the entire file from the first line to the end and replace it with:

```javascript
"use strict";

const { createHash } = require("node:crypto");
const { evaluatePublicationEligibility } = require("./nfl_staging_publication_eligibility.js");
const { mergeStagingSnapshots } = require("./nfl_staging_preservation.js");
const { NFL_TEAMS } = require("./nfl_sleeper_schedule_validation.js");
const { buildStaging } = require("./build_nfl_injury_staging.js");

const { resolveSchedulePeriod } = require("./nfl_schedule_period_transition.js");

const digest = bytes => createHash("sha256").update(bytes).digest("hex");

// Read-only same-period and consecutive-week gate. Schedule and roster must come from the
// independently validated collection run, not from the candidate itself.
function evaluateBetaPublication(candidate, publishedBytes, options = {}) {
  const block = code => ({ decision: "BLOCK", eligible: false, code });
  try {
    if (!Buffer.isBuffer(publishedBytes)) return block("MISSING_PUBLISHED_BASELINE");
    const baseline_sha256 = digest(publishedBytes);
    const published = JSON.parse(publishedBytes.toString("utf8"));
    const preliminary = evaluatePublicationEligibility(candidate, published, options);
    const nextWeek = candidate.season === published.season &&
      candidate.season_type === "REG" && published.season_type === "REG" &&
      candidate.week === published.week + 1 && candidate.week <= 18;
    if (preliminary.decision === "BLOCK") {
      if (!nextWeek || preliminary.errors.length !== 1 ||
          preliminary.errors[0].code !== "REPORTING_PERIOD_TRANSITION_REQUIRED") {
        return { ...preliminary, baseline_sha256 };
      }
      const transition = resolveSchedulePeriod(published, options.weeklySchedule);
      if (!transition.valid || transition.transition.type !== "NEXT_REPORTING_WEEK" ||
          transition.schedule.season !== candidate.season ||
          transition.schedule.week !== candidate.week) return block("INVALID_WEEKLY_TRANSITION");
      const transitionGames = transition.schedule.games;
      if (!Array.isArray(options.schedule?.games) ||
          JSON.stringify(transitionGames.map(g => [g.game_id,g.sleeper_game_id,g.home_team,g.away_team,Date.parse(g.kickoff),g.game_state]).sort()) !==
          JSON.stringify(options.schedule.games.map(g => [g.game_id,g.sleeper_game_id,g.home_team,g.away_team,Date.parse(g.kickoff),g.game_state]).sort())) return block("TRANSITION_SCHEDULE_MISMATCH");
      // Do not replace the previous week's beta with an empty collection.
      if (!candidate.events.length) return block("NEXT_WEEK_REPORTS_UNAVAILABLE");
    }
    mergeStagingSnapshots(null, candidate); // reuse context and duplicate checks
    const schedule = options.schedule;
    if (!schedule || schedule.season !== candidate.season || schedule.week !== candidate.week ||
        schedule.season_type !== "REG" || candidate.season_type !== "REG" ||
        !Array.isArray(schedule.games) || !Array.isArray(candidate.games) ||
        candidate.schedule_source !== "Sleeper") return block("INVALID_SCHEDULE_CONTEXT");
    const fields = ["game_id", "sleeper_game_id", "home_team", "away_team", "kickoff", "game_state"];
    const project = games => games.map(g => fields.map(k => {
      if (k !== "kickoff") return g[k];
      const instant = Date.parse(g[k]);
      if (typeof g[k] !== "string" || !Number.isFinite(instant)) throw new Error("Invalid kickoff timestamp");
      return instant;
    })).sort((a,b) => String(a[0]).localeCompare(String(b[0])));
    if (JSON.stringify(project(schedule.games)) !== JSON.stringify(project(candidate.games))) return block("SCHEDULE_MISMATCH");
    const teams = new Map(), ids = new Set(), sleeperIds = new Set();
    for (const g of candidate.games) {
      if (typeof g.game_id !== "string" || !g.game_id || typeof g.sleeper_game_id !== "string" || !g.sleeper_game_id ||
          ids.has(g.game_id) || sleeperIds.has(g.sleeper_game_id) || !Number.isFinite(Date.parse(g.kickoff)) ||
          !["SCHEDULED", "LIVE", "FINAL"].includes(g.game_state)) return block("INVALID_GAME");
      ids.add(g.game_id); sleeperIds.add(g.sleeper_game_id);
      for (const team of [g.home_team, g.away_team]) {
        if (!NFL_TEAMS.includes(team) || teams.has(team)) return block("INVALID_TEAM_COVERAGE");
        teams.set(team, g.game_id);
      }
    }
    const byes = NFL_TEAMS.filter(t => !teams.has(t)).sort();
    if (!teams.size || JSON.stringify(byes) !== JSON.stringify([...candidate.teams_without_games].sort()) ||
        JSON.stringify([...teams.keys()].sort()) !== JSON.stringify(Object.keys(candidate.team_calendars).sort())) return block("INVALID_TEAM_COVERAGE");
    for (const [team, id] of teams) {
      const calendar = candidate.team_calendars[team];
      if (calendar.team !== team || calendar.game_id !== id || !Array.isArray(calendar.reports)) return block("INVALID_CALENDAR");
    }
    if (!options.roster || !Object.keys(options.roster).length) return block("MISSING_ROSTER");
    const rematched = buildStaging({ events: candidate.events }, options.roster, candidate);
    for (const [i, e] of candidate.events.entries()) {
      if (e.season !== candidate.season || e.week !== candidate.week || e.season_type !== candidate.season_type) return block("EVENT_PERIOD_MISMATCH");
      if (teams.get(e.team) !== e.game_id || !candidate.team_calendars[e.team]?.reports.some(r => r.date === e.practice_date && r.practice_report_expected === true)) return block("INVALID_EVENT_CALENDAR");
      if (!["FP", "LP", "DNP"].includes(e.status) && !(e.status === null && e.verification_status === "CONFLICT" && e.participation_agrees === false)) return block("INVALID_PARTICIPATION");
      if (e.observations.some(o => !["FP", "LP", "DNP"].includes(o.status))) return block("INVALID_OBSERVATION_STATUS");
      const match = rematched.events[i];
      if (e.sleeper_id !== match.sleeper_id || e.identity_status !== match.identity_status || JSON.stringify([...e.candidate_ids].sort()) !== JSON.stringify([...match.candidate_ids].sort())) return block("IDENTITY_MISMATCH");
    }
    if (preliminary.decision === "SKIP") return { decision: "SKIP", eligible: false, baseline_sha256 };
    // Never authorize an external write in this development module.
    return { decision: "DRY_RUN", eligible: false, baseline_sha256, would_publish: true };
  } catch (error) {
    return block("INVALID_INPUT: " + error.message);
  }
}
// Compare exact bytes again immediately before a future conditional write.
// This check alone does not make a write atomic or authorize publication.
function matchesPublishedBaseline(result, currentBytes) {
  return result?.decision === "DRY_RUN" && result.eligible === false &&
    result.would_publish === true && Buffer.isBuffer(currentBytes) &&
    result.baseline_sha256 === digest(currentBytes);
}
module.exports = { evaluateBetaPublication, matchesPublishedBaseline };
```

### Commit Message

```text
AUTO.BETA.4A - Compare publication kickoff instants
```

## Change 3

File: `/test_nfl_sleeper_weekly_schedule.js`

Branch: `injury-report-testing`

### Search For

Locate the opening lines (first occurrence at the top):

```javascript
"use strict";

const test = require("node:test");
```

### Replace With

Select the entire file from the first line to the end and replace it with:

```javascript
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
```

### Commit Message

```text
AUTO.BETA.4A - Test offset equivalence in collection integration
```

## Change 4

File: `/test_nfl_beta_publication_decision.js`

Branch: `injury-report-testing`

### Search For

Locate the opening lines (first occurrence at the top):

```javascript
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
```

### Replace With

Select the entire file from the first line to the end and replace it with:

```javascript
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluateBetaPublication } = require("./nfl_beta_publication_decision.js");
const fs = require("node:fs");
const { NFL_TEAMS } = require("./nfl_sleeper_schedule_validation.js");
function fixture() {
  const period = {season:2026,week:13,season_type:"REG"};
  const game = {game_id:"g",sleeper_game_id:"s",home_team:"SF",away_team:"ARI",kickoff:"2026-12-06T18:00:00Z",game_state:"SCHEDULED"};
  const observation = {...period,team:"SF",game_id:"g",player:"Example Player",position:"WR",practice_date:"2026-12-04",status:"LP"};
  const event = {...observation,observations:[observation],production_eligible:false,sleeper_id:"1",candidate_ids:["1"],identity_status:"MATCHED"};
  const candidate = {...period,generated_at:"2026-12-05T00:00:00Z",staging_only:true,production_verified:0,schedule_source:"Sleeper",games:[game],teams_without_games:NFL_TEAMS.filter(t=>!["SF","ARI"].includes(t)),team_calendars:Object.fromEntries(["SF","ARI"].map(team=>[team,{team,game_id:"g",reports:[{date:"2026-12-04",practice_report_expected:true}]}])),events:[event]};
  const published=structuredClone(candidate); published.generated_at="2026-12-04T23:00:00Z"; published.events=[];
  const options={expectedPeriod:period,now:Date.parse("2026-12-05T00:01:00Z"),schedule:{...period,games:[structuredClone(game)]},roster:{"1":{team:"SF",position:"WR",full_name:"Example Player"}}};
  return {candidate,published,options};
}
function run(f) {return evaluateBetaPublication(f.candidate,Buffer.from(JSON.stringify(f.published)),f.options);}
test("qualifying update remains dry run",()=>{const r=run(fixture());assert.equal(r.decision,"DRY_RUN",JSON.stringify(r));assert.equal(r.eligible,false);assert.match(r.baseline_sha256,/^[a-f0-9]{64}$/);});
for(const [name,mutate,code] of [
 ["missing game",f=>f.candidate.games=[],"SCHEDULE_MISMATCH"],
 ["invalid status",f=>f.candidate.events[0].status="INVALID","INVALID_PARTICIPATION"],
 ["wrong player",f=>f.candidate.events[0].sleeper_id="999","IDENTITY_MISMATCH"],
 ["missing roster",f=>delete f.options.roster,"MISSING_ROSTER"],
 ["wrong calendar",f=>f.candidate.team_calendars.SF.reports=[],"INVALID_EVENT_CALENDAR"]
]) test(name,()=>{const f=fixture();mutate(f);const r=run(f);assert.equal(r.decision,"BLOCK");assert.equal(r.code,code,JSON.stringify(r));});
test("next week remains blocked",()=>{const f=fixture();f.published.week=12;assert.equal(run(f).decision,"BLOCK");});
test("timestamp only change skips",()=>{const f=fixture();f.published.events=structuredClone(f.candidate.events);assert.equal(run(f).decision,"SKIP");});

function rolloverFixture() {
  const f = fixture();
  f.published.week = 12;
  const game = f.candidate.games[0];
  game.game_id = game.sleeper_game_id;
  for (const calendar of Object.values(f.candidate.team_calendars)) calendar.game_id = game.game_id;
  for (const event of f.candidate.events) {
    event.game_id = game.game_id;
    for (const observation of event.observations) observation.game_id = game.game_id;
  }
  f.options.schedule.games = [structuredClone(game)];
  f.options.weeklySchedule = {...f.options.expectedPeriod, source:"Sleeper", game_count:1,
    games:[{...game,canonical_game_id:"2026:REG:13:ARI:SF"}]};
  return f;
}
test("consecutive week with validated transition remains dry run",()=>{const r=run(rolloverFixture());assert.equal(r.decision,"DRY_RUN",JSON.stringify(r));assert.equal(r.eligible,false);});
test("next week without reports is held",()=>{const f=rolloverFixture();f.candidate.events=[];assert.equal(run(f).code,"NEXT_WEEK_REPORTS_UNAVAILABLE");});
test("next week with stale candidate is blocked",()=>{const f=rolloverFixture();f.options.now+=3*3600000;assert.equal(run(f).decision,"BLOCK");});
test("skipped week is blocked",()=>{const f=rolloverFixture();f.published.week=11;assert.equal(run(f).decision,"BLOCK");});
test("transition schedule disagreement is blocked",()=>{const f=rolloverFixture();f.options.weeklySchedule.games[0].kickoff="2026-12-06T20:00:00Z";assert.equal(run(f).code,"TRANSITION_SCHEDULE_MISMATCH");});
test("baseline recheck rejects concurrent change",()=>{const {matchesPublishedBaseline}=require("./nfl_beta_publication_decision.js");const f=fixture();const r=run(f);const bytes=Buffer.from(JSON.stringify(f.published));assert.equal(matchesPublishedBaseline(r,bytes),true);assert.equal(matchesPublishedBaseline(r,Buffer.concat([bytes,Buffer.from("\n")])),false);assert.equal(matchesPublishedBaseline({...r,decision:"SKIP"},bytes),false);});

test("equivalent kickoff offsets are accepted",()=>{const f=fixture();f.candidate.games[0].kickoff="2026-12-06T13:00:00-05:00";assert.equal(run(f).decision,"DRY_RUN");});
test("different kickoff instant is blocked",()=>{const f=fixture();f.candidate.games[0].kickoff="2026-12-06T13:01:00-05:00";assert.equal(run(f).code,"SCHEDULE_MISMATCH");});
test("invalid kickoff is blocked",()=>{const f=fixture();f.candidate.games[0].kickoff="invalid";assert.equal(run(f).decision,"BLOCK");});
```

### Commit Message

```text
AUTO.BETA.4A - Test equivalent and invalid publication kickoffs
```

Run Snapshot Validation (expected 606 tests), then manually dispatch Reporting Calendar on injury-report-testing, failure simulation none, production initialization unchecked. Upload logs and dry-run artifact. No production write authorized. Actual artifact replay used reconstructed manifest and no roster, reached MISSING_ROSTER; original manifest and roster not available.
