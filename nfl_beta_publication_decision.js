"use strict";

const { createHash } = require("node:crypto");
const { evaluatePublicationEligibility } = require("./nfl_staging_publication_eligibility.js");
const { mergeStagingSnapshots } = require("./nfl_staging_preservation.js");
const { NFL_TEAMS } = require("./nfl_sleeper_schedule_validation.js");
const { buildStaging } = require("./build_nfl_injury_staging.js");

const digest = bytes => createHash("sha256").update(bytes).digest("hex");

// Read-only same-period gate. Schedule and roster must come from the
// independently validated collection run, not from the candidate itself.
function evaluateBetaPublication(candidate, publishedBytes, options = {}) {
  const block = code => ({ decision: "BLOCK", eligible: false, code });
  try {
    if (!Buffer.isBuffer(publishedBytes)) return block("MISSING_PUBLISHED_BASELINE");
    const baseline_sha256 = digest(publishedBytes);
    const published = JSON.parse(publishedBytes.toString("utf8"));
    const preliminary = evaluatePublicationEligibility(candidate, published, options);
    if (preliminary.decision === "BLOCK") return { ...preliminary, baseline_sha256 };
    mergeStagingSnapshots(null, candidate); // reuse context and duplicate checks
    const schedule = options.schedule;
    if (!schedule || schedule.season !== candidate.season || schedule.week !== candidate.week ||
        schedule.season_type !== "REG" || candidate.season_type !== "REG" ||
        !Array.isArray(schedule.games) || !Array.isArray(candidate.games) ||
        candidate.schedule_source !== "Sleeper") return block("INVALID_SCHEDULE_CONTEXT");
    const fields = ["game_id", "sleeper_game_id", "home_team", "away_team", "kickoff", "game_state"];
    const project = games => games.map(g => fields.map(k => g[k])).sort((a,b) => String(a[0]).localeCompare(String(b[0])));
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
module.exports = { evaluateBetaPublication };
