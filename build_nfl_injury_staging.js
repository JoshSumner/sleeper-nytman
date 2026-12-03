const fs = require("node:fs");
const { matchInjuryPlayer } = require("./nfl_injury_matching.js");

function buildStaging(evidence, roster, period) {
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
      team, position: player.position });
  }
  const events = evidence.events.map(event => {
    const observations = event.observations;
    if (!Array.isArray(observations) || !observations.length ||
        !observations.every(o => o.season === period.season &&
          o.week === period.week && o.season_type === period.season_type &&
          o.team === event.team && o.game_id === event.game_id &&
          o.practice_date === event.practice_date)) {
      throw new Error("Mixed or missing event reporting context");
    }
    const labels = [...new Set(observations.map(o => o.position).filter(Boolean))];
    const candidates = (index.get(event.team) || []).filter(player =>
      labels.some(position => matchInjuryPlayer(player, [{
        team: event.team, players: [{ player: event.player, position }]
      }])));
    return { ...event, sleeper_id: candidates.length === 1 ? candidates[0].id : null,
      identity_status: candidates.length === 1 ? "MATCHED" :
        candidates.length > 1 ? "AMBIGUOUS" : "UNMATCHED",
      candidate_ids: candidates.map(p => p.id),
      production_eligible: false };
  });
  const counts = { MATCHED: 0, AMBIGUOUS: 0, UNMATCHED: 0 };
  for (const event of events) counts[event.identity_status]++;
  return { ...period, generated_at: new Date().toISOString(),
    staging_only: true, production_verified: 0, identity_counts: counts, events };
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
  const result = buildStaging(evidence, roster, { season: Number(season), week: Number(week), season_type });
  fs.writeFileSync(output + ".tmp", JSON.stringify(result, null, 2));
  fs.renameSync(output + ".tmp", output);
  console.log(JSON.stringify(result.identity_counts));
}
module.exports = { buildStaging };
if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
