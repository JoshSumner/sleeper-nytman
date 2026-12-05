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
