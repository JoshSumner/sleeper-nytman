# AUTO.BETA.4 — Live collection dry-run integration

Branch: `injury-report-testing`. Read-only. Commit all changes before manually dispatching Test NFL Reporting Calendar. Do not change main or Pages settings.

## Change 1 — Create the read-only CLI

File: `/evaluate_nfl_beta_dry_run.js`

Branch: `injury-report-testing`

### Search For

Not applicable: new file. Confirm it does not already exist.

### Replace With

Create the file with this complete content:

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
    const project = games => JSON.stringify(games.map(g => fields.map(k => g[k])).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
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

```plaintext
AUTO.BETA.4 - Revalidate live collection for beta dry run
```

## Change 2

File: `/build_nfl_injury_staging.js`

Branch: `injury-report-testing`

### Search For

```javascript
  const result = buildStaging(evidence, roster, { season: Number(season), week: Number(week), season_type });
```

### Replace With

Replace only the search line.

```javascript
  if (process.env.NFL_DRY_RUN_ROSTER_PATH) {
    fs.writeFileSync(process.env.NFL_DRY_RUN_ROSTER_PATH, JSON.stringify(roster), { mode: 0o600 });
  }
  const result = buildStaging(evidence, roster, { season: Number(season), week: Number(week), season_type });
```

### Commit Message

```plaintext
AUTO.BETA.4 - Retain exact roster for read-only evaluation
```

## Change 3

File: `/test_nfl_sleeper_weekly_schedule.js`

Branch: `injury-report-testing`

### Search For

```javascript
test("does not retain errors between adapter evaluations", () => {
  const f = fixtures();

  f.weekly.pop();

  assertInvalid(
    f,
    "WEEKLY_GAME_COUNT_MISMATCH"
  );

  assertValid();
});
```

### Replace With

Replace the final test block with the following, retaining the original test and appending the new one.

```javascript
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
  const invalid = structuredClone(collection); invalid.diagnostics.raw_weekly_scores.pop();
  assert.equal(run(invalid).code,"RAW_SCHEDULE_VALIDATION_FAILED");
  const wrong = structuredClone(manifest); wrong.schedule.games.pop();
  assert.equal(run(collection,wrong).code,"COLLECTION_SCHEDULE_MISMATCH");
  const calendar = structuredClone(manifest); delete calendar.schedule.teams[games[0].home_team];
  assert.equal(run(collection,calendar).code,"COLLECTION_CALENDAR_MISMATCH");
});
```

### Commit Message

```plaintext
AUTO.BETA.4 - Test raw schedule and calendar dry-run integration
```

## Change 4

File: `/.github/workflows/test-nfl-reporting-calendar.yml`

Branch: `injury-report-testing`

### Search For

```yaml
      - name: Generate NFL injury staging snapshot
        timeout-minutes: 5
```

### Replace With

Replace only these two lines.

```yaml
      - name: Generate NFL injury staging snapshot
        timeout-minutes: 5
        env:
          NFL_DRY_RUN_ROSTER_PATH: ${{ runner.temp }}/nfl-dry-run-roster.json
```

Do not commit until Change 5 is complete.

## Change 5

File: `/.github/workflows/test-nfl-reporting-calendar.yml`

Branch: `injury-report-testing`

### Search For

```yaml
      - name: Upload publishable NFL injury snapshot
        if: github.ref == 'refs/heads/injury-report-testing' || github.ref == 'refs/heads/main'
        uses: actions/upload-artifact@v4
        with:
          name: nfl-injury-publishable-snapshot
          path: nfl_injuries_staging.json
          if-no-files-found: error
          retention-days: 7
```

### Replace With

Replace the final artifact upload block through end of file. The original upload is retained. Commit Changes 4 and 5 together.

```yaml
      - name: Upload publishable NFL injury snapshot
        if: github.ref == 'refs/heads/injury-report-testing' || github.ref == 'refs/heads/main'
        uses: actions/upload-artifact@v4
        with:
          name: nfl-injury-publishable-snapshot
          path: nfl_injuries_staging.json
          if-no-files-found: error
          retention-days: 7

      - name: Check out current published baseline for beta dry run
        if: github.ref == 'refs/heads/injury-report-testing' && github.event_name == 'workflow_dispatch' && inputs.schedule_failure_test == 'none'
        uses: actions/checkout@v4
        with:
          ref: main
          path: published-baseline
          persist-credentials: false

      - name: Evaluate live beta publication dry run
        if: github.ref == 'refs/heads/injury-report-testing' && github.event_name == 'workflow_dispatch' && inputs.schedule_failure_test == 'none'
        env:
          ROSTER_PATH: ${{ runner.temp }}/nfl-dry-run-roster.json
        run: |
          mkdir -p beta-dry-run
          git -C published-baseline rev-parse HEAD > beta-dry-run/baseline-commit.txt
          set +e
          node evaluate_nfl_beta_dry_run.js \
            nfl_injuries_staging.json \
            published-baseline/nfl_injuries_staging.json \
            sleeper-schedule/nfl_schedule_collection.json \
            "$ROSTER_PATH" \
            nfl-report-evidence/manifest.json > beta-dry-run/decision.json
          result=$?
          set -e
          cat beta-dry-run/decision.json
          if [ "$result" -eq 1 ]; then
            echo "::warning::Beta publication blocked; collection artifact retained"
          elif [ "$result" -ne 0 ]; then
            exit "$result"
          fi

      - name: Upload beta publication dry-run diagnostics
        if: always() && github.ref == 'refs/heads/injury-report-testing' && github.event_name == 'workflow_dispatch' && inputs.schedule_failure_test == 'none'
        uses: actions/upload-artifact@v4
        with:
          name: nfl-beta-publication-dry-run
          path: beta-dry-run/
          if-no-files-found: warn
          retention-days: 7
```

### Commit Message

```plaintext
AUTO.BETA.4 - Connect manual development collection to publication dry run
```

## Validation

Run Snapshot Validation (expected 603 tests), then manually run Test NFL Reporting Calendar on injury-report-testing with failure simulation none and initialization false. Download the workflow logs and nfl-beta-publication-dry-run artifact. A BLOCK is a diagnostic result, not a collection failure; no production write is possible. The baseline is the current main checkout, not proof of deployed Pages bytes. The roster is temporary and not uploaded. The new integration test uses synthetic complete schedule fixtures; live provenance and repeat collection still need validation. No schedule triggers or production permissions are added.
