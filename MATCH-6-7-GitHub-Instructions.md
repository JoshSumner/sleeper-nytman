# MATCH.6 and MATCH.7 — GitHub instructions

Baseline: 91705abc308eb64f1d0b109d5a8123da77f78aa3. Apply in order. Replace the entire search block, including every line shown. Leave surrounding code unchanged.

## Change 1

**File:** `nfl_staging_practice_adapter.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
      ...resolveStagingInjury(events, period, now),
      days,
```

### Replace With

Replace the complete search block with:

```javascript
      ...resolveStagingInjury(events, period, now),
      identity_associations: events.filter(event =>
        event.calendar_status === "EXPECTED_DATE" &&
        event.preservation_status !== "CONFLICT" &&
        event.verification_status !== "CONFLICT" &&
        event.participation_agrees !== false &&
        event.diagnostic_class !== "POSITION_CONFLICT" &&
        events.filter(other => other.practice_date === event.practice_date &&
          other.calendar_status === "EXPECTED_DATE").length === 1 &&
        ["LAST_NAME", "SPELLING"].includes(event.identity_association?.method) &&
        event.identity_association.report_name === event.player &&
        event.identity_association.team === team &&
        typeof event.identity_association.sleeper_name === "string"
      ).map(event => ({
        ...event.identity_association,
        practice_date: event.practice_date
      })),
      days,
```

## Change 2

**File:** `app.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
      reportMetadata.replaceChildren();

      const reportingEvidence = append(
```

### Replace With

Replace the complete search block with:

```javascript
      reportMetadata.replaceChildren();
      renderPracticeIdentityAssociations(reportMetadata, result);

      const reportingEvidence = append(
```

## Change 3

**File:** `app.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
function renderPracticeRefreshStatus(
```

### Replace With

Replace the complete search block with:

```javascript
function renderPracticeIdentityAssociations(container, result) {
  const associations = result?.identity_associations || [];
  if (!associations.length) return;
  const section = document.createElement("div");
  section.className = "practice-report-detail";
  const add = (tag, text) => {
    const element = document.createElement(tag);
    element.textContent = text;
    section.appendChild(element);
  };
  add("strong", "Player name association");
  for (const item of associations) {
    add("p", `${item.practice_date}: NFL report: ${item.report_name}; Sleeper: ${item.sleeper_name}.`);
    add("p", item.method === "LAST_NAME"
      ? "Assumed same player: unique last name, team and position match."
      : "Assumed same player: unique spelling, team and position match.");
    if (Number.isFinite(item.name_similarity)) {
      add("p", `Name similarity: ${(item.name_similarity * 100).toFixed(1)}%.`);
    }
    add("p", `Team: ${item.team}; position: ${item.position}.`);
    add("p", `Game designation at collection: NFL ${item.report_game_status || "Unavailable"}; Sleeper ${item.sleeper_injury_status || "Unavailable"}. Comparison: ${item.designation_comparison || "UNAVAILABLE"}.`);
  }
  add("p", "This is an assumed identity association, not verification of the practice report.");
  container.appendChild(section);
}

function renderPracticeRefreshStatus(
```

## Change 4

**File:** `build_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
  diagnostics.retained_events = events.length;
```

### Replace With

Replace the complete search block with:

```javascript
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
```

## Change 5

**File:** `build_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
  console.log("\nNFL PRACTICE REPORT COLLECTION DIAGNOSTICS");
```

### Replace With

Replace the complete search block with:

```javascript
  const diagnosticsPath = require("node:path").join(
    require("node:path").dirname(output), "nfl_injury_matching_diagnostics.json");
  fs.writeFileSync(diagnosticsPath, JSON.stringify({
    season: Number(season), week: Number(week), season_type,
    generated_at: result.generated_at, ...diagnostics
  }, null, 2));

  console.log("\nNFL PRACTICE REPORT COLLECTION DIAGNOSTICS");
```

## Change 6

**File:** `.github/workflows/test-nfl-reporting-calendar.yml`  
**Branch:** `feature/injury-report-names`

### Search For

```yaml
            page-evidence.json
          if-no-files-found: warn
```

### Replace With

Replace the complete search block with:

```yaml
            page-evidence.json
            nfl_injury_matching_diagnostics.json
          if-no-files-found: warn
```

## Change 7

**File:** `test_nfl_staging_practice_adapter.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
  assert.equal(
    build().trend,
    "Insufficient verified data"
  );
});
```

### Replace With

Replace the complete search block with:

```javascript
  assert.equal(
    build().trend,
    "Insufficient verified data"
  );
});

test("exposes approximate identity evidence only for nonconflicting expected dates", () => {
  const e = event();
  e.identity_association = { method: "LAST_NAME", report_name: e.player,
    sleeper_name: "Other Player", team: "PHI", position: "RB" };
  assert.equal(build(snapshot([e.practice_date], [e])).identity_associations.length, 1);
  e.preservation_status = "CONFLICT";
  assert.deepEqual(build(snapshot([e.practice_date], [e])).identity_associations, []);
});
```

## Change 8

**File:** `test_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
  assert.equal(buildStaging({ events: [input] }, roster, period).events[0].sleeper_id, "b");
  delete roster.b;
  input.observations.push({ ...input.observations[0], position: "WR" });
  assert.equal(buildStaging({ events: [input] }, roster, period).events[0].identity_status, "UNMATCHED");
});
```

### Replace With

Replace the complete search block with:

```javascript
  assert.equal(buildStaging({ events: [input] }, roster, period).events[0].sleeper_id, "b");
  delete roster.b;
  input.observations.push({ ...input.observations[0], position: "WR" });
  assert.equal(buildStaging({ events: [input] }, roster, period).events[0].identity_status, "UNMATCHED");
});

test("diagnostics retain position counts and approximate associations", () => {
  const diagnostics = {};
  buildStaging({ events: [event] }, { "1": { ...player, full_name: "Other Player" } }, period, diagnostics);
  assert.equal(diagnostics.by_position.RB.MATCHED, 1);
  assert.equal(diagnostics.approximate_associations[0].method, "LAST_NAME");
});
```

### Commit Message

```text
Expose injury identity associations and collection matching diagnostics
```

Validation: 690 JavaScript non-browser tests passed. Browser and live collection not tested. Feature acceptance artifact includes the diagnostics JSON automatically via its existing directory upload. Production diagnostics upload includes the new JSON.
