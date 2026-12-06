/*
 * Persistent NFL injury staging integration.
 * Production publishing remains disabled.
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const {
  mergeStagingSnapshots
} = require("./nfl_staging_preservation.js");

function readJSON(filename) {
  return JSON.parse(
    fs.readFileSync(filename, "utf8")
  );
}

function integrateStaging(
  previous,
  current,
  schedule
) {
  if (
    !schedule ||
    schedule.season !== current.season ||
    schedule.week !== current.week ||
    schedule.season_type !== current.season_type
  ) {
    throw new Error(
      "Schedule and staging reporting periods differ"
    );
  }

  if (
    !schedule.teams ||
    typeof schedule.teams !== "object" ||
    Array.isArray(schedule.teams) ||
    !Array.isArray(schedule.games)
  ) {
    throw new Error("Invalid schedule structure");
  }

  const merged = mergeStagingSnapshots(
    previous,
    current
  );

  const calendars = structuredClone(
    schedule.teams
  );

  for (const event of merged.events) {
    const calendar = calendars[event.team];

    if (
      !calendar ||
      String(calendar.game_id) !==
        String(event.game_id)
    ) {
      event.calendar_status =
        "UNVERIFIED_GAME";

      event.production_eligible = false;
      continue;
    }

    const reports = Array.isArray(
      calendar.reports
    ) ? calendar.reports : [];

    const expected = reports.some(
      report =>
        report.date === event.practice_date &&
        report.practice_report_expected === true
    );

    event.calendar_status = expected
      ? "EXPECTED_DATE"
      : "ADDITIONAL_DATE_UNVERIFIED";

    event.production_eligible = false;
  }

  return {
    ...merged,
    schedule_generated_at:
      schedule.generated_at || null,
    schedule_source:
      schedule.schedule_source || null,
    team_calendars: calendars,
    games: structuredClone(schedule.games),
    teams_without_games: structuredClone(
      schedule.teams_without_games || []
    ),
    staging_only: true,
    production_verified: 0
  };
}

const { isExcludedPracticeEvent } = require("./build_nfl_injury_staging.js");

function summarizeStaging(previous, result, previousBytes = null, outputBytes = Buffer.byteLength(JSON.stringify(result, null, 2))) {
  const samePeriod = previous != null &&
    ["season", "week", "season_type"].every(key => previous[key] === result[key]);

  const key = event => JSON.stringify([
    event.team, String(event.game_id),
    String(event.player).trim().toLowerCase(), event.practice_date
  ]);

  const positions = event => [...new Set([
    event.observations, event.prior_observations, event.dated_evidence?.observations
  ].flatMap(group => Array.isArray(group) ? group : [])
    .map(item => String(item?.position || "").trim().toUpperCase() || "UNKNOWN"))].sort().join("/") || "UNKNOWN";

  const finalKeys = new Set(result.events.map(key));

  const removed = samePeriod ? previous.events.filter(event =>
    !finalKeys.has(key(event)) && isExcludedPracticeEvent(event)) : [];

  const removedByPosition = Object.create(null);

  for (const event of removed) {
    const position = positions(event);
    removedByPosition[position] = (removedByPosition[position] || 0) + 1;
  }

  const byPosition = Object.create(null);
  const unresolved = [];
  let matched = 0;

  for (const event of result.events) {
    const position = positions(event);
    const bucket = byPosition[position] ||= { total: 0, matched: 0 };

    bucket.total++;

    if (event.identity_status === "MATCHED") {
      matched++;
      bucket.matched++;
    } else {
      unresolved.push({
        player: event.player,
        team: event.team,
        practice_date: event.practice_date,
        position,
        identity_status: event.identity_status
      });
    }
  }

  const rate = (count, total) => total
    ? Number((100 * count / total).toFixed(2))
    : null;

  for (const bucket of Object.values(byPosition)) {
    bucket.matching_rate = rate(bucket.matched, bucket.total);
  }

  return {
    same_reporting_period: samePeriod,
    previous_bytes: previousBytes,
    output_bytes: outputBytes,
    same_period_size_reduction_bytes: samePeriod && previousBytes !== null
      ? previousBytes - outputBytes : null,
    same_period_size_reduction_percent: samePeriod && previousBytes > 0
      ? rate(previousBytes - outputBytes, previousBytes) : null,
    historical_excluded_events_removed: samePeriod
      ? removed.length : null,
    historical_removed_by_position: removedByPosition,
    removed_event_payload_bytes: samePeriod
      ? removed.reduce((sum, event) =>
          sum + Buffer.byteLength(JSON.stringify(event, null, 2)), 0)
      : null,
    final_events: result.events.length,
    final_matched: matched,
    final_matching_rate: rate(matched, result.events.length),
    matching_by_position: byPosition,
    unresolved_events: unresolved
  };
}

function main() {
  const [
    currentFile,
    manifestFile,
    previousFile,
    outputFile
  ] = process.argv.slice(2);

  if (
    !currentFile ||
    !manifestFile ||
    !previousFile ||
    !outputFile ||
    path.basename(outputFile) !==
      "nfl_injuries_staging.json"
  ) {
    throw new Error(
      "Usage: node persist_nfl_injury_staging.js " +
      "current.json manifest.json previous.json " +
      "nfl_injuries_staging.json"
    );
  }

  const current = readJSON(currentFile);
  const manifest = readJSON(manifestFile);

  const previous = previousFile === "-"
    ? null
    : readJSON(previousFile);

  const result = integrateStaging(
    previous,
    current,
    manifest.schedule
  );

  const temporaryFile = outputFile + ".tmp";

  fs.writeFileSync(
    temporaryFile,
    JSON.stringify(result, null, 2)
  );

  fs.renameSync(
    temporaryFile,
    outputFile
  );

  console.log(
    "\nNFL STAGING PRESERVATION SUMMARY"
  );

  console.log(JSON.stringify({
    season: result.season,
    week: result.week,
    season_type: result.season_type,
    previous_snapshot_available:
      previous !== null,
    total_events: result.events.length,
    team_calendars:
      Object.keys(result.team_calendars).length,
    preservation: result.preservation,
    identity_counts: result.identity_counts,
    diagnostics: summarizeStaging(previous, result,
      previousFile === "-" ? null : fs.statSync(previousFile).size,
      fs.statSync(outputFile).size),
    production_verified:
      result.production_verified
  }, null, 2));
}

module.exports = {
  integrateStaging,
  summarizeStaging
};

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
