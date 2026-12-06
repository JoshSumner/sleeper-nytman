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
const { buildStaging } = require("./build_nfl_injury_staging.js");

function readJSON(filename) {
  return JSON.parse(
    fs.readFileSync(filename, "utf8")
  );
}

function integrateStaging(
  previous,
  current,
  schedule,
  roster = null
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

  // Reevaluate only previously unassigned, retained identities. Never
  // silently transfer an existing player ID or resolve a preserved conflict.
  if (roster !== null) {
    if (!roster || Array.isArray(roster) || typeof roster !== "object" ||
        !Object.keys(roster).length) throw new Error("Invalid reconciliation roster");
    for (const event of merged.events) {
      if (event.preservation_status !== "RETAINED" ||
          event.identity_status !== "UNMATCHED" || event.sleeper_id != null ||
          event.verification_status === "CONFLICT" ||
          event.participation_agrees === false ||
          event.diagnostic_class === "POSITION_CONFLICT") continue;
      const match = buildStaging({ events: [event] }, roster, current).events[0];
      if (!match) continue;
      for (const key of ["sleeper_id", "identity_status", "candidate_ids", "identity_association"]) {
        event[key] = structuredClone(match[key]);
      }
    }
    merged.identity_counts = { MATCHED: 0, AMBIGUOUS: 0, UNMATCHED: 0 };
    for (const event of merged.events) merged.identity_counts[event.identity_status]++;
  }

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

function summarizeStaging(previous, result, previousBytes = null, outputBytes = Buffer.byteLength(JSON.stringify(result))) {  const samePeriod = previous != null &&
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
    manifest.schedule,
    process.env.NFL_DRY_RUN_ROSTER_PATH
      ? readJSON(process.env.NFL_DRY_RUN_ROSTER_PATH) : null
  );

  const temporaryFile = outputFile + ".tmp";

  fs.writeFileSync(
    temporaryFile,
    JSON.stringify(result)
  );

  fs.renameSync(
    temporaryFile,
    outputFile
  );

  if (process.env.GITHUB_STEP_SUMMARY) {
    const summary = summarizeStaging(
      previous,
      result,
      previousFile === "-" ? null : fs.statSync(previousFile).size,
      fs.statSync(outputFile).size
    );

    const cell = value => String(value ?? "N/A")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\|/g, "&#124;")
      .replace(/[\r\n]+/g, " ");

    const size = bytes => bytes === null
      ? "N/A"
      : `${(bytes / 1000000).toFixed(2)} MB (${bytes.toLocaleString("en-US")} bytes)`;

    const percent = value => value === null
      ? "N/A"
      : `${value.toFixed(2)}%`;

    const lines = [
      "## NFL Practice Report — Historical Preservation and Storage",
      "",
      `**Reporting period:** ${result.season} ${result.season_type} Week ${result.week}`,
      "",
      "| Metric | Value |",
      "| --- | ---: |",
      `| Previous snapshot available | ${previous !== null ? "Yes" : "No"} |`,
      `| Same reporting period | ${summary.same_reporting_period ? "Yes" : "No"} |`,
      `| Previous snapshot size | ${size(summary.previous_bytes)} |`,
      `| Final snapshot size | ${size(summary.output_bytes)} |`,
      `| Same-period size reduction | ${percent(summary.same_period_size_reduction_percent)} |`,
      `| Historical excluded events removed | ${cell(summary.historical_excluded_events_removed)} |`,
      `| Removed event payload size | ${size(summary.removed_event_payload_bytes)} |`,
      `| Final retained events | ${summary.final_events} |`,
      `| Final matched events | ${summary.final_matched} |`,
      `| Final unmatched events | ${result.identity_counts.UNMATCHED} |`,
      `| Final ambiguous events | ${result.identity_counts.AMBIGUOUS} |`,
      `| Final matching rate | ${percent(summary.final_matching_rate)} |`,
      "",
      "### Historical removals by position",
      ""
    ];

    const removed = Object.entries(summary.historical_removed_by_position)
      .sort((a, b) => b[1] - a[1]);

    if (!summary.same_reporting_period) {
      lines.push("Historical removal comparison unavailable.");
    } else if (removed.length === 0) {
      lines.push("No excluded historical events removed.");
    } else {
      lines.push("| Position | Events removed |", "| --- | ---: |");

      for (const [position, count] of removed) {
        lines.push(`| ${cell(position)} | ${count} |`);
      }
    }

    lines.push(
      "",
      "### Final matching rates by position",
      "",
      "| Position | Total | Matched | Matching rate |",
      "| --- | ---: | ---: | ---: |"
    );

    for (const [position, bucket] of Object.entries(summary.matching_by_position).sort()) {
      lines.push(
        `| ${cell(position)} | ${bucket.total} | ${bucket.matched} | ${percent(bucket.matching_rate)} |`
      );
    }

    lines.push("", "### Final unresolved identities", "");

    if (summary.unresolved_events.length === 0) {
      lines.push("No unresolved identities in the final snapshot.");
    } else {
      lines.push(
        "| Player | Team | Position | Practice date | Status |",
        "| --- | --- | --- | --- | --- |"
      );

      for (const event of summary.unresolved_events) {
        lines.push(
          `| ${cell(event.player)} | ${cell(event.team)} | ${cell(event.position)} | ${cell(event.practice_date)} | ${cell(event.identity_status)} |`
        );
      }
    }

    lines.push(
      "",
      "_Snapshot size changes may reflect both filtering and changes in report volume._",
      "",
      "_Removed event payload size is not an exact measure of total file savings._",
      "",
      "_These diagnostics describe the candidate snapshot, not publication approval._",
      ""
    );

    fs.appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      lines.join("\n") + "\n"
    );
  }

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
