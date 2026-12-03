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
    production_verified:
      result.production_verified
  }, null, 2));
}

module.exports = {
  integrateStaging
};

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
