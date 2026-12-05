# AUTO.BETA.6A — Authorization boundary

Branch: `injury-report-testing` for both changes. No production writes.

## Change 1 — File `/authorize_nfl_beta_publication.js`

Search For: Not applicable (new file). Verify the file does not already exist. Create it at repository root.

Replace With: Paste the complete contents into the new empty file.

```javascript
"use strict";
const { createHash } = require("node:crypto");
const { evaluateRun } = require("./evaluate_nfl_beta_dry_run.js");
const { matchesPublishedBaseline } = require("./nfl_beta_publication_decision.js");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

// Pure authorization boundary; no filesystem, network or production writes.
function authorizePublication(input) {
  const block = code => ({decision:"BLOCK", eligible:false, code});
  try {
    if (input.branch !== "main" || input.enabled !== true ||
        input.initialized !== true || !["schedule", "workflow_dispatch"].includes(input.event))
      return block("PUBLICATION_NOT_AUTHORIZED");
    if (!Buffer.isBuffer(input.candidateBytes) || !Buffer.isBuffer(input.baselineBytes) ||
        !Buffer.isBuffer(input.currentBytes) || !/^[a-f0-9]{40}$/.test(input.baselineCommit) ||
        input.baselineCommit !== input.currentCommit ||
        !input.baselineBytes.equals(input.currentBytes)) return block("BASELINE_CHANGED");
    if (!Number.isFinite(input.now)) return block("INVALID_CLOCK");
    const candidate = JSON.parse(input.candidateBytes.toString("utf8"));
    const result = evaluateRun(candidate, input.baselineBytes, input.collection,
      input.roster, input.manifest, input.now);
    if (result.decision !== "DRY_RUN") return result;
    if (!matchesPublishedBaseline(result, input.currentBytes)) return block("BASELINE_CHANGED");
    return {decision:"PUBLISH", eligible:true, baseline_commit:input.baselineCommit,
      baseline_sha256:result.baseline_sha256, candidate_sha256:hash(input.candidateBytes)};
  } catch (error) { return block("INVALID_AUTHORIZATION_INPUT: " + error.message); }
}
module.exports = { authorizePublication };
```

Commit message:

```text
AUTO.BETA.6A - Add explicit beta publication authorization boundary
```

## Change 2 — File `/test_nfl_sleeper_weekly_schedule.js`

Search For:

```javascript
  assert.equal(run(collection,calendar).code,"COLLECTION_CALENDAR_MISMATCH");
});
```

Insert the following block after the closing `});` of that test. Keep the existing test intact.

```javascript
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
```

Commit message:

```text
AUTO.BETA.6A - Test publication authorization and baseline binding
```

Run Snapshot Validation after both commits. Expected 610 tests. Existing workflow already runs the weekly adapter suite. No production configuration changes.
