const fs = require("node:fs");
const EXCLUDED_PRACTICE_POSITIONS = new Set([
  "C", "G", "OG", "T", "OT", "OL", "C/G", "T/G",
  "DL", "DE", "DT", "NT", "EDGE", "ED",
  "LB", "ILB", "OLB", "MLB", "CB", "DB", "S", "SAF", "FS", "SS",
  "P", "LS"
]);
const { matchInjuryPlayer, nameSimilarity } = require("./nfl_injury_matching.js");

function injuryDesignationEvidence(observations, sleeperStatus) {
  const normalize = value => String(value || "").trim().toUpperCase();
  const allowed = new Set(["QUESTIONABLE", "DOUBTFUL", "OUT"]);
  const statuses = [...new Set(observations.map(o => normalize(o.game_status)).filter(Boolean))];
  const sleeper = normalize(sleeperStatus);
  const conflict = observations.some(o => o.game_status_conflict === true) || statuses.length > 1;
  const report = !conflict && statuses.length === 1 && allowed.has(statuses[0]) ? statuses[0] : null;
  return {
    report_game_status: report,
    sleeper_injury_status: allowed.has(sleeper) ? sleeper : null,
    designation_comparison: conflict ? "CONFLICT" : !report || !allowed.has(sleeper)
      ? "UNAVAILABLE" : report === sleeper ? "AGREES" : "DIFFERS"
  };
}
function isExcludedPracticeEvent(event) {
  const groups = [event.observations, event.prior_observations,
    event.dated_evidence?.observations];
  if (groups.some(group => group != null && !Array.isArray(group))) return false;
  const observations = groups.flatMap(group => group || []);
  return observations.length > 0 && observations.every(observation =>
    observation && EXCLUDED_PRACTICE_POSITIONS.has(
      String(observation.position || "").trim().toUpperCase()
    ));
}

function datedEventKey(record) {
  return JSON.stringify([record.team, record.game_id,
    String(record.player || "").trim().toLowerCase().replace(/\s+/g, " "),
    record.practice_date]);
}

function attachDatedEvidence(events, evidence, period) {
  const index = new Map();
  for (const event of events) {
    const key = datedEventKey(event);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(event);
  }
  const groups = new Map();
  for (const association of evidence.dated_associations || []) {
    if (association.association_status !== "MATCHED" ||
        association.matching_event_count !== 1) continue;
    const candidate = association.candidate;
    if (!candidate || candidate.season !== period.season ||
        candidate.week !== period.week || candidate.season_type !== period.season_type ||
        candidate.production_eligible !== false || candidate.article_supported !== false ||
        candidate.verification_status !== "UNVERIFIED_PERIOD" ||
        datedEventKey(candidate) !== datedEventKey(association)) continue;
    const key = datedEventKey(candidate);
    if (index.get(key)?.length !== 1) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(structuredClone(candidate));
  }
  for (const [key, observations] of groups) {
    const comparisons = (evidence.dated_comparisons || []).filter(item =>
      datedEventKey(item) === key && item.production_eligible === false);
    const comparison = comparisons.length === 1 &&
      comparisons[0].dated_candidate_count === observations.length ? comparisons[0] : null;
    const timestamps = observations.flatMap(o =>
      [o.captured_at, ...(o.capture_timestamps || [])]).filter(t =>
        typeof t === "string" && Number.isFinite(Date.parse(t)))
      .sort((a, b) => Date.parse(a) - Date.parse(b));
    index.get(key)[0].dated_evidence = {
      observations,
      latest_comparison: comparison ? structuredClone(comparison) : null,
      first_seen_at: timestamps[0] || null,
      last_seen_at: timestamps[timestamps.length - 1] || null,
      production_eligible: false
    };
  }
}
function buildStaging(evidence, roster, period, diagnostics = {}) {
  Object.assign(diagnostics, {
    collected_events: 0,
    excluded_events: 0,
    retained_events: 0,
    excluded_by_position: {},
    matching_methods: {
      EXACT: 0,
      NORMALIZED: 0,
      LAST_NAME: 0,
      SPELLING: 0
    },
    identity_counts: {
      MATCHED: 0,
      AMBIGUOUS: 0,
      UNMATCHED: 0
    },
    unresolved_events: []
  });
  if (!Number.isInteger(period.season) || !Number.isInteger(period.week) ||
      !["REG", "POST", "PRE"].includes(period.season_type)) {
    throw new Error("Invalid expected reporting period");
  }
  if (!Array.isArray(evidence.events) || !roster || Array.isArray(roster) ||
      typeof roster !== "object") throw new Error("Invalid input");
  const index = new Map();
  for (const [id, player] of Object.entries(roster)) {
    if (!player?.team || !player.position) continue;
    const team = player.team.toUpperCase();
    if (!index.has(team)) index.set(team, []);
    index.get(team).push({ id, name: player.full_name ||
      [player.first_name, player.last_name].filter(Boolean).join(" "),
      team, position: player.position, fantasy_positions: player.fantasy_positions, injury_status: player.injury_status });
  }
  const preparedEvents = evidence.events.map(event => ({ ...event }));
  attachDatedEvidence(preparedEvents, evidence, period);
  const events = preparedEvents.map(event => {
    const observations = event.observations;
    if (!Array.isArray(observations) || !observations.length ||
        !observations.every(o => o.season === period.season &&
          o.week === period.week && o.season_type === period.season_type &&
          o.team === event.team && o.game_id === event.game_id &&
          o.practice_date === event.practice_date)) {
      throw new Error("Mixed or missing event reporting context");
    }
    diagnostics.collected_events++;

    if (isExcludedPracticeEvent(event)) {
      diagnostics.excluded_events++;

      const positions = [...new Set(
        [
          ...(event.observations || []),
          ...(event.prior_observations || []),
          ...(event.dated_evidence?.observations || [])
        ].map(observation =>
          String(observation.position || "").trim().toUpperCase()
        )
      )].sort();

      const positionKey = positions.join("/") || "UNKNOWN";

      diagnostics.excluded_by_position[positionKey] =
        (diagnostics.excluded_by_position[positionKey] || 0) + 1;

      return null;
    }
    const labels = [...new Set(observations.map(o => o.position).filter(Boolean))];
    const potentialCandidates = [];
    const methodPriority = ["EXACT", "NORMALIZED", "LAST_NAME", "SPELLING"];
    const allowApproximate = labels.length === 1 &&
      observations.every(o => o.position === labels[0]);

    for (const player of index.get(event.team) || []) {
      const methods = labels.map(position =>
        matchInjuryPlayer(player, [{
          team: event.team,
          players: [{ player: event.player, position }]
        }], { allowLastName: allowApproximate,
          allowSpelling: allowApproximate })?.match_method
      ).filter(Boolean);

      if (methods.length > 0) {
        potentialCandidates.push({
          ...player,
          match_method: methodPriority.find(method =>
            methods.includes(method)
          )
        });
      }
    }

    const bestMethod = methodPriority.find(method =>
      potentialCandidates.some(player => player.match_method === method));
    const candidates = potentialCandidates.filter(player =>
      player.match_method === bestMethod ||
      (bestMethod === "LAST_NAME" && player.match_method === "SPELLING"));

    if (candidates.length === 1) {
      diagnostics.matching_methods[candidates[0].match_method]++;
    } else {
      diagnostics.unresolved_events.push({
        player: event.player,
        team: event.team,
        positions: labels,
        practice_date: event.practice_date,
        identity_status: candidates.length > 1
          ? "AMBIGUOUS"
          : "UNMATCHED",
        candidate_ids: candidates.map(player => player.id)
      });
    }
    const matched = candidates.length === 1 ? candidates[0] : null;
    const association = matched ? {
      method: matched.match_method,
      report_name: event.player,
      sleeper_name: matched.name,
      team: matched.team,
      position: matched.position,
      name_similarity: nameSimilarity(event.player, matched.name),
      ...injuryDesignationEvidence(observations, matched.injury_status)
    } : null;
    return { ...event, identity_association: association,
      sleeper_id: candidates.length === 1 ? candidates[0].id : null,
      identity_status: candidates.length === 1 ? "MATCHED" :
        candidates.length > 1 ? "AMBIGUOUS" : "UNMATCHED",
      candidate_ids: candidates.map(p => p.id),
      production_eligible: false };
  }).filter(event => event !== null);
  const counts = { MATCHED: 0, AMBIGUOUS: 0, UNMATCHED: 0 };
  for (const event of events) counts[event.identity_status]++;

  diagnostics.by_position = {};
  diagnostics.approximate_associations = [];
  for (const event of events) {
    const position = [...new Set(event.observations.map(o => o.position).filter(Boolean))].sort().join("/") || "UNKNOWN";
    const bucket = diagnostics.by_position[position] ||= { MATCHED: 0, UNMATCHED: 0, AMBIGUOUS: 0 };
    bucket[event.identity_status]++;
    if (["LAST_NAME", "SPELLING"].includes(event.identity_association?.method)) {
      diagnostics.approximate_associations.push({
        ...event.identity_association,
        sleeper_id: event.sleeper_id,
        practice_date: event.practice_date
      });
    }
  }
  diagnostics.retained_events = events.length;
  diagnostics.identity_counts = { ...counts };
  diagnostics.matching_rate = events.length > 0
    ? Number((counts.MATCHED / events.length * 100).toFixed(2))
    : null;
  const snapshot = {
    ...period,
    generated_at: new Date().toISOString(),
    staging_only: true,
    production_verified: 0,
    identity_counts: counts,
    events
  };

  return Array.isArray(evidence.source_metadata)
    ? compactSourceMetadata(snapshot, evidence.source_metadata)
    : snapshot;
}

async function main() {
  const [input, output, season, week, season_type] = process.argv.slice(2);
  if (!input || !output || require("node:path").basename(output) !== "nfl_injuries_staging.json") {
    throw new Error("Usage: node build_nfl_injury_staging.js evidence.json nfl_injuries_staging.json season week season_type");
  }
  const evidence = JSON.parse(fs.readFileSync(input, "utf8"));
  const response = await fetch("https://api.sleeper.app/v1/players/nfl",
    { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`Sleeper HTTP ${response.status}`);
  const roster = await response.json();
  if (!Object.keys(roster).length) throw new Error("Empty Sleeper roster");
  if (process.env.NFL_DRY_RUN_ROSTER_PATH) {
    fs.writeFileSync(process.env.NFL_DRY_RUN_ROSTER_PATH, JSON.stringify(roster), { mode: 0o600 });
  }
  const diagnostics = {};
  const result = buildStaging(evidence, roster, {
    season: Number(season),
    week: Number(week),
    season_type
  }, diagnostics);

  const diagnosticsPath = require("node:path").join(
    require("node:path").dirname(output), "nfl_injury_matching_diagnostics.json");
  fs.writeFileSync(diagnosticsPath, JSON.stringify({
    season: Number(season), week: Number(week), season_type,
    generated_at: result.generated_at, ...diagnostics
  }, null, 2));

  console.log("\nNFL PRACTICE REPORT COLLECTION DIAGNOSTICS");
  console.log(JSON.stringify(diagnostics, null, 2));

  if (process.env.GITHUB_STEP_SUMMARY) {
    const cell = value => String(value ?? "N/A")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\|/g, "&#124;")
      .replace(/[\r\n]+/g, " ");

    const lines = [
      "## NFL Practice Report — Collection Diagnostics",
      "",
      `**Reporting period:** ${season} ${season_type} Week ${week}`,
      "",
      "| Metric | Value |",
      "| --- | ---: |",
      `| Collected events | ${diagnostics.collected_events} |`,
      `| Excluded events | ${diagnostics.excluded_events} |`,
      `| Retained events | ${diagnostics.retained_events} |`,
      `| Matched events | ${diagnostics.identity_counts.MATCHED} |`,
      `| Unmatched events | ${diagnostics.identity_counts.UNMATCHED} |`,
      `| Ambiguous events | ${diagnostics.identity_counts.AMBIGUOUS} |`,
      `| Matching rate | ${diagnostics.matching_rate === null
        ? "N/A" : diagnostics.matching_rate.toFixed(2) + "%"} |`,
      "",
      "### Matching methods",
      "",
      "| Method | Events |",
      "| --- | ---: |"
    ];

    for (const [method, count] of Object.entries(diagnostics.matching_methods)) {
      lines.push(`| ${cell(method)} | ${count} |`);
    }

    lines.push("", "### Excluded positions", "");

    const excluded = Object.entries(diagnostics.excluded_by_position)
      .sort((a, b) => b[1] - a[1]);

    if (excluded.length === 0) {
      lines.push("No events excluded.");
    } else {
      lines.push("| Position | Events |", "| --- | ---: |");

      for (const [position, count] of excluded) {
        lines.push(`| ${cell(position)} | ${count} |`);
      }
    }

    lines.push("", "### Unresolved collection identities", "");

    if (diagnostics.unresolved_events.length === 0) {
      lines.push("No unresolved collection identities.");
    } else {
      lines.push(
        "| Player | Team | Position | Practice date | Status |",
        "| --- | --- | --- | --- | --- |"
      );

      for (const event of diagnostics.unresolved_events) {
        lines.push(
          `| ${cell(event.player)} | ${cell(event.team)} | ${cell(event.positions.join("/"))} | ${cell(event.practice_date)} | ${cell(event.identity_status)} |`
        );
      }
    }

    lines.push(
      "",
      "_Matching rate measures assigned identities among retained collection events._",
      ""
    );

    fs.appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      lines.join("\n") + "\n"
    );
  }
  fs.writeFileSync(output + ".tmp", JSON.stringify(result));
  fs.renameSync(output + ".tmp", output);
  console.log(JSON.stringify(result.identity_counts));
}
function compactSourceMetadata(snapshot, metadata) {
  const result = structuredClone(snapshot);
  const captures = new Map();
  for (const record of metadata || []) {
    const id = record?.source_capture_id;
    if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) continue;
    if (captures.has(id) && JSON.stringify(captures.get(id)) !== JSON.stringify(record)) {
      throw new Error("Conflicting source capture metadata");
    }
    captures.set(id, record);
  }
  const registry = [];
  const references = new Map();
  for (const event of result.events) {
    const observations = [
      ...event.observations,
      ...(event.prior_observations || [])
    ];

    for (const observation of observations) {
      const id = observation.source_capture_id;
      const record = captures.get(id);
      if (!record || record.url !== observation.source_url ||
          String(record.game_id) !== String(event.game_id)) continue;
      if (!references.has(id)) {
        registry.push(structuredClone(record));
        references.set(id, registry.length);
      }
      observation.source_ref = references.get(id);
      delete observation.source_capture_id;
    }
  }
  delete result.source_metadata;

  if (registry.length) {
    result.source_metadata = registry;
  }

  return result;
}

module.exports = { buildStaging, isExcludedPracticeEvent, compactSourceMetadata };
if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
