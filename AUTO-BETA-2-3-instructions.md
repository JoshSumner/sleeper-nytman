# AUTO.BETA.2–3 — Dry-run rollover and baseline protection

Branch: `injury-report-testing`. No production writes. Complete all three changes before running Snapshot Validation.

The two JavaScript files are full replacements of the exact AUTO.BETA.1 versions. The workflow edit adds the test suite.

## Change 1

File: `/nfl_beta_publication_decision.js`

Branch: `injury-report-testing`

### Search For

```javascript
"use strict";
```

### Replace With

Select the entire file (from the search target at the first line through the end of the file) and replace it with:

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
          JSON.stringify(transitionGames.map(g => [g.game_id,g.sleeper_game_id,g.home_team,g.away_team,g.kickoff,g.game_state]).sort()) !==
          JSON.stringify(options.schedule.games.map(g => [g.game_id,g.sleeper_game_id,g.home_team,g.away_team,g.kickoff,g.game_state]).sort())) return block("TRANSITION_SCHEDULE_MISMATCH");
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

```plaintext
AUTO.BETA.2 - Validate consecutive-week beta dry runs and baseline rechecks
```

## Change 2

File: `/test_nfl_beta_publication_decision.js`

Branch: `injury-report-testing`

### Search For

```javascript
"use strict";
```

### Replace With

Select the entire file (from the search target at the first line through the end of the file) and replace it with:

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
```

### Commit Message

```plaintext
AUTO.BETA.3 - Test rollover and concurrent baseline protection
```

## Change 3

File: `/.github/workflows/test-nfl-snapshot-validation.yml`

Branch: `injury-report-testing`

### Search For

```yaml
      - name: Test NFL snapshot publication coverage
```

### Replace With

Replace only the search line with:

```yaml
      - name: Test NFL beta publication dry-run decision
        run: |
          node --check nfl_beta_publication_decision.js
          node --test test_nfl_beta_publication_decision.js

      - name: Test NFL snapshot publication coverage
```

Leave the existing coverage step body unchanged.

### Commit Message

```plaintext
AUTO.BETA.3 - Run beta publication regressions in Snapshot Validation
```

## Validation

14/14 targeted tests; 562 JavaScript and 536 Python tests passed locally. Expected Snapshot Validation: 602 tests.

Limitations: synthetic rollover fixture; trusted live collection provenance and full schedule completeness must be established by workflow integration; no actual publication authorization or atomic write; real repeat collection still pending. Empty next-week candidate is held. No production settings changes.
