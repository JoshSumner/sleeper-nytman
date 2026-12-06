# MATCH.8–9 — GitHub instructions

Branch: `feature/injury-report-names`

Apply each complete search block as a replacement, in order.

## Change 1

**File:** `persist_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
} = require("./nfl_staging_preservation.js");
```

### Replace With

Replace the entire search block, including every line, with:

```javascript
} = require("./nfl_staging_preservation.js");
const { buildStaging } = require("./build_nfl_injury_staging.js");
```

## Change 2

**File:** `persist_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
  previous,
  current,
  schedule
) {
```

### Replace With

Replace the entire search block, including every line, with:

```javascript
  previous,
  current,
  schedule,
  roster = null
) {
```

## Change 3

**File:** `persist_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
  const calendars = structuredClone(
    schedule.teams
  );
```

### Replace With

Replace the entire search block, including every line, with:

```javascript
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
```

## Change 4

**File:** `persist_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
    manifest.schedule
  );
```

### Replace With

Replace the entire search block, including every line, with:

```javascript
    manifest.schedule,
    process.env.NFL_DRY_RUN_ROSTER_PATH
      ? readJSON(process.env.NFL_DRY_RUN_ROSTER_PATH) : null
  );
```

## Change 5

**File:** `.github/workflows/test-nfl-reporting-calendar.yml`  
**Branch:** `feature/injury-report-names`

### Search For

```yaml
      - name: Preserve NFL practice history and attach calendars
        if: github.ref == 'refs/heads/injury-report-testing' || github.ref == 'refs/heads/main'
        timeout-minutes: 5
        run: |
```

### Replace With

Replace the entire search block, including every line, with:

```yaml
      - name: Preserve NFL practice history and attach calendars
        if: github.ref == 'refs/heads/injury-report-testing' || github.ref == 'refs/heads/main'
        timeout-minutes: 5
        env:
          NFL_DRY_RUN_ROSTER_PATH: ${{ runner.temp }}/nfl-dry-run-roster.json
        run: |
```

## Change 6

**File:** `.github/workflows/test-nfl-reporting-calendar.yml`  
**Branch:** `feature/injury-report-names`

### Search For

```yaml
      - name: Preserve relevant historical practice reports
        timeout-minutes: 5
        run: |
```

### Replace With

Replace the entire search block, including every line, with:

```yaml
      - name: Preserve relevant historical practice reports
        timeout-minutes: 5
        env:
          NFL_DRY_RUN_ROSTER_PATH: ${{ runner.temp }}/nfl-dry-run-roster.json
        run: |
```

## Change 7

**File:** `nfl_beta_publication_decision.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
      if (e.sleeper_id !== match.sleeper_id || e.identity_status !== match.identity_status || JSON.stringify([...e.candidate_ids].sort()) !== JSON.stringify([...match.candidate_ids].sort())) return block("IDENTITY_MISMATCH");
```

### Replace With

Replace the entire search block, including every line, with:

```javascript
      if (!match || e.sleeper_id !== match.sleeper_id || e.identity_status !== match.identity_status || JSON.stringify([...e.candidate_ids].sort()) !== JSON.stringify([...match.candidate_ids].sort())) {
        return { ...block("IDENTITY_MISMATCH"), identity_details: {
          player: e.player, team: e.team, practice_date: e.practice_date,
          preservation_status: e.preservation_status || null,
          stored: { sleeper_id: e.sleeper_id, identity_status: e.identity_status, candidate_ids: e.candidate_ids },
          recalculated: match ? { sleeper_id: match.sleeper_id, identity_status: match.identity_status, candidate_ids: match.candidate_ids } : null
        } };
      }
```

## Change 8

**File:** `test_nfl_staging_integration.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
test("writes collection and preservation summaries without live data", () => {
```

### Replace With

Replace the entire search block, including every line, with:

```javascript
test("retained unmatched spelling identity is reconciled without changing evidence", () => {
  const event = makeEvent();
  event.player = "Keaton Mitchel";
  event.sleeper_id = null;
  event.identity_status = "UNMATCHED";
  event.candidate_ids = [];
  event.observations[0].position = "RB";
  const roster = { "123": { full_name: "Keaton Mitchell", team: "PHI", position: "RB" } };
  const result = integrateStaging(snapshot([event]), snapshot([]), schedule(), roster);
  const retained = result.events[0];
  assert.equal(retained.sleeper_id, "123");
  assert.equal(retained.identity_association.method, "SPELLING");
  assert.equal(retained.preservation_status, "RETAINED");
  assert.equal(retained.status, event.status);
  assert.deepEqual(retained.observations, event.observations);
  assert.equal(result.identity_counts.MATCHED, 1);
  assert.equal(retained.production_eligible, false);
  const ambiguous = integrateStaging(snapshot([event]), snapshot([]), schedule(),
    { ...roster, "456": roster["123"] });
  assert.equal(ambiguous.events[0].identity_status, "AMBIGUOUS");
  assert.equal(ambiguous.events[0].sleeper_id, null);
  event.sleeper_id = "999";
  event.identity_status = "MATCHED";
  event.candidate_ids = ["999"];
  const existing = integrateStaging(snapshot([event]), snapshot([]), schedule(), roster);
  assert.equal(existing.events[0].sleeper_id, "999");
});

test("writes collection and preservation summaries without live data", () => {
```

## Commit Message

```text
Reconcile retained unmatched injury identities before beta validation
```
