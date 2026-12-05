# AUTO.BETA.6C-6D — Deployment integration candidate

Branch: `injury-report-testing`. Do not merge or enable variables yet. Baseline reconstructed from prior supplied ZIP and exact approved edits; current GitHub HEAD not fetched.

Create each new file with the full contents below. For existing files, replace only the exact search block.

## Change 1 — Create `/publish_nfl_beta_run.js`

**Branch:** `injury-report-testing`

**Search For:** Not applicable (new file). Confirm the path does not already exist.

**Add Code:**

```javascript
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { authorizePublication } = require("./authorize_nfl_beta_publication.js");
const { commitApprovedSnapshot } = require("./commit_nfl_beta_publication.js");
function publishRun(env = process.env, directory = process.cwd()) {
  const git = (...args) => execFileSync("git", args, {cwd: directory, encoding:"utf8"}).trim();
  const read = name => fs.readFileSync(path.join(env.INPUT_DIR, name));
  const json = name => JSON.parse(read(name));
  const baselineCommit = read("baseline.txt").toString().trim();
  const currentCommit = git("ls-remote", "--exit-code", "origin", "refs/heads/main").split(/\s+/)[0];
  const baselineBytes = fs.readFileSync(path.join(directory,"nfl_injuries_staging.json"));
  const candidateBytes = read("candidate.json");
  if (git("rev-parse", "HEAD") !== baselineCommit || baselineCommit !== env.GITHUB_SHA) throw new Error("Collection baseline changed");
  const approval = authorizePublication({branch:env.GITHUB_REF_NAME,event:env.GITHUB_EVENT_NAME,
    enabled:env.PUBLISH_ENABLED === "true",initialized:env.PRODUCTION_STATE === "INITIALIZED",
    candidateBytes,baselineBytes,currentBytes:baselineBytes,baselineCommit,currentCommit,
    collection:json("collection.json"),roster:json("roster.json"),manifest:json("manifest.json"),now:Date.now()});
  console.log(JSON.stringify(approval));
  if (approval.decision === "SKIP") return approval;
  if (approval.decision !== "PUBLISH") throw new Error("Publication blocked: " + JSON.stringify(approval));
  const result = commitApprovedSnapshot({directory,approval,candidateBytes});
  fs.appendFileSync(env.GITHUB_OUTPUT, `commit=${result.commit}\n`);
  return result;
}
module.exports = { publishRun };
if (require.main === module) publishRun();
```

**Commit Message:**

```text
AUTO.BETA.6C - Add publish_nfl_beta_run
```

## Change 2 — Create `/prepare_command_center_pages.js`

**Branch:** `injury-report-testing`

**Search For:** Not applicable (new file). Confirm the path does not already exist.

**Add Code:**

```javascript
"use strict";
const fs = require("node:fs");
const path = require("node:path");
function preparePages(root, destination) {
  if (fs.existsSync(destination)) throw new Error("Destination must not exist");
  const files = new Set(["index.html", "nfl-injury-preview.html", "nfl_injuries_combined.json", "nfl_injuries_staging.json", "help/help.css", "help/auto-subs.html", "help/data-controls.html", "help/lineup-alerts.html", "help/lineup-suggestions.html"]);
  for (const name of ["index.html", "nfl-injury-preview.html"]) {
    const html = fs.readFileSync(path.join(root,name),"utf8");
    for (const match of html.matchAll(/<script\s+src="([a-zA-Z0-9_-]+\.js)"/g)) files.add(match[1]);
  }
  for (const name of files) {
    const source = path.join(root,name);
    if (!fs.lstatSync(source).isFile()) throw new Error("Invalid public asset: " + name);
    const target = path.join(destination,name);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.copyFileSync(source,target);
  }
  return [...files];
}
module.exports = { preparePages };
if (require.main === module) preparePages(process.cwd(),process.argv[2]);
```

**Commit Message:**

```text
AUTO.BETA.6C - Add prepare_command_center_pages
```

## Change 3 — Create `/.github/workflows/deploy-command-center.yml`

**Branch:** `injury-report-testing`

**Search For:** Not applicable (new file). Confirm the path does not already exist.

**Add Code:**

```yaml
name: Deploy Command Center Pages
on:
  workflow_call:
    inputs:
      commit:
        required: true
        type: string
  workflow_dispatch:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: command-center-pages
  cancel-in-progress: false
jobs:
  deploy:
    if: github.ref == 'refs/heads/main' && vars.NFL_PAGES_DEPLOY_ENABLED == 'true'
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ inputs.commit || github.sha }}
          persist-credentials: false
      - name: Verify deployment is current main and package public assets
        env:
          EXPECTED_COMMIT: ${{ inputs.commit || github.sha }}
        run: |
          test "$(git rev-parse HEAD)" = "$EXPECTED_COMMIT"
          test "$(git ls-remote --exit-code origin refs/heads/main | cut -f1)" = "$EXPECTED_COMMIT"
          node prepare_command_center_pages.js "$RUNNER_TEMP/pages-site"
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: ${{ runner.temp }}/pages-site
      - uses: actions/deploy-pages@v4
        id: deployment
```

**Commit Message:**

```text
AUTO.BETA.6C - Add deploy-command-center
```

## Change 4 — `/.github/workflows/test-nfl-reporting-calendar.yml`

**Branch:** `injury-report-testing`

**Search For:**

```yaml
  workflow_dispatch:
    inputs:
```

**Replace With:** Replace the entire search block only.

```yaml
  schedule:
    - cron: '0 14,17,22 * * *'
      timezone: America/Chicago
  workflow_dispatch:
    inputs:
      publish_beta:
        description: 'Authorize beta publication on main (requires repository enablement)'
        required: true
        default: false
        type: boolean
```

## Change 5 — `/.github/workflows/test-nfl-reporting-calendar.yml`

**Branch:** `injury-report-testing`

**Search For:**

```yaml
  test-reporting-calendar:
    runs-on: ubuntu-latest
```

**Replace With:** Replace the entire search block only.

```yaml
  test-reporting-calendar:
    if: github.event_name != 'schedule' || (github.ref == 'refs/heads/main' && vars.NFL_BETA_PUBLISH_ENABLED == 'true' && vars.NFL_SCHEDULE_PRODUCTION_STATE == 'INITIALIZED')
    runs-on: ubuntu-latest
```

## Change 6 — `/.github/workflows/test-nfl-reporting-calendar.yml`

**Branch:** `injury-report-testing`

**Search For:**

```yaml
      - name: Upload beta publication dry-run diagnostics
        if: always() && github.ref == 'refs/heads/injury-report-testing' && github.event_name == 'workflow_dispatch' && inputs.schedule_failure_test == 'none'
        uses: actions/upload-artifact@v4
        with:
          name: nfl-beta-publication-dry-run
          path: beta-dry-run/
          if-no-files-found: warn
          retention-days: 7
```

**Replace With:** Replace the entire search block only.

```yaml
      - name: Upload beta publication dry-run diagnostics
        if: always() && github.ref == 'refs/heads/injury-report-testing' && github.event_name == 'workflow_dispatch' && inputs.schedule_failure_test == 'none'
        uses: actions/upload-artifact@v4
        with:
          name: nfl-beta-publication-dry-run
          path: beta-dry-run/
          if-no-files-found: warn
          retention-days: 7

      - name: Package trusted publication inputs
        if: github.ref == 'refs/heads/main' && vars.NFL_BETA_PUBLISH_ENABLED == 'true' && vars.NFL_SCHEDULE_PRODUCTION_STATE == 'INITIALIZED' && (github.event_name == 'schedule' || (github.event_name == 'workflow_dispatch' && inputs.publish_beta == true && inputs.initialize_production_schedule == false && inputs.schedule_failure_test == 'none')) && vars.NFL_PAGES_DEPLOY_ENABLED == 'true'
        env:
          ROSTER_PATH: ${{ runner.temp }}/nfl-dry-run-roster.json
        run: |
          mkdir -p "$RUNNER_TEMP/beta-inputs"
          cp nfl_injuries_staging.json "$RUNNER_TEMP/beta-inputs/candidate.json"
          cp sleeper-schedule/nfl_schedule_collection.json "$RUNNER_TEMP/beta-inputs/collection.json"
          cp "$ROSTER_PATH" "$RUNNER_TEMP/beta-inputs/roster.json"
          cp nfl-report-evidence/manifest.json "$RUNNER_TEMP/beta-inputs/manifest.json"
          git rev-parse HEAD > "$RUNNER_TEMP/beta-inputs/baseline.txt"

      - name: Upload trusted publication inputs
        if: github.ref == 'refs/heads/main' && vars.NFL_BETA_PUBLISH_ENABLED == 'true' && vars.NFL_SCHEDULE_PRODUCTION_STATE == 'INITIALIZED' && (github.event_name == 'schedule' || (github.event_name == 'workflow_dispatch' && inputs.publish_beta == true && inputs.initialize_production_schedule == false && inputs.schedule_failure_test == 'none')) && vars.NFL_PAGES_DEPLOY_ENABLED == 'true'
        uses: actions/upload-artifact@v4
        with:
          name: nfl-beta-publication-inputs
          path: ${{ runner.temp }}/beta-inputs/
          if-no-files-found: error
          retention-days: 1

  publish-beta:
    needs: test-reporting-calendar
    if: github.ref == 'refs/heads/main' && vars.NFL_BETA_PUBLISH_ENABLED == 'true' && vars.NFL_SCHEDULE_PRODUCTION_STATE == 'INITIALIZED' && (github.event_name == 'schedule' || (github.event_name == 'workflow_dispatch' && inputs.publish_beta == true && inputs.initialize_production_schedule == false && inputs.schedule_failure_test == 'none')) && vars.NFL_PAGES_DEPLOY_ENABLED == 'true'
    runs-on: ubuntu-latest
    permissions:
      contents: write
    outputs:
      commit: ${{ steps.publish.outputs.commit }}
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.sha }}
          persist-credentials: true
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - uses: actions/download-artifact@v4
        with:
          name: nfl-beta-publication-inputs
          path: ${{ runner.temp }}/beta-inputs
      - name: Authorize and conditionally commit exact snapshot
        id: publish
        env:
          INPUT_DIR: ${{ runner.temp }}/beta-inputs
          PUBLISH_ENABLED: ${{ vars.NFL_BETA_PUBLISH_ENABLED }}
          PRODUCTION_STATE: ${{ vars.NFL_SCHEDULE_PRODUCTION_STATE }}
        run: |
          git config user.name 'github-actions[bot]'
          git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
          node publish_nfl_beta_run.js

  deploy-beta:
    needs: publish-beta
    if: needs.publish-beta.outputs.commit != '' && github.ref == 'refs/heads/main'
    permissions:
      contents: read
      pages: write
      id-token: write
    uses: ./.github/workflows/deploy-command-center.yml
    with:
      commit: ${{ needs.publish-beta.outputs.commit }}
```

**Commit Message (after all Reporting Calendar edits):**

```text
AUTO.BETA.6D - Schedule guarded collection and integrate conditional beta publication
```

## Change 7 — `/.github/workflows/test-nfl-snapshot-validation.yml`

**Branch:** `injury-report-testing`

**Search For:**

```yaml
      - name: Test NFL snapshot publication coverage
```

**Add Code:** Insert immediately above the search line; retain the existing line.

```yaml
      - name: Test atomic beta publication writer
        run: |
          node --test test_commit_nfl_beta_publication.js
```

**Commit Message:**

```text
AUTO.BETA.6C - Run atomic publication writer regression tests
```
