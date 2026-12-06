# EXP.1A-C: Practice report refinement

Baseline: 6273cec491cdf6ff94dc60be1804084cd2fd2c64. Apply in order.

## Change 1

**File:** `nfl_staging_practice_adapter.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
  function resolveStagingInjury(events, period, now) {
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
  function practiceEventsConflict(events) {
    const statuses = new Set(events.map(event => event.status));
    const estimates = new Set(events.flatMap(event =>
      (event.observations || []).map(observation => observation.estimated)
    ).filter(value => typeof value === "boolean"));
    return statuses.size > 1 || estimates.size > 1 || events.some(event =>
      event.preservation_status === "CONFLICT" ||
      event.participation_agrees === false ||
      event.verification_status === "CONFLICT" ||
      event.diagnostic_class === "POSITION_CONFLICT"
    );
  }

  function resolveStagingInjury(events, period, now) {
```

## Change 2

**File:** `nfl_staging_practice_adapter.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
    const conflict = latest.some(event =>
      event.preservation_status === "CONFLICT" ||
      event.participation_agrees === false ||
      event.verification_status === "CONFLICT" ||
      event.diagnostic_class === "POSITION_CONFLICT"
    );

    if (conflict || latest.length !== 1) {
      return {
        injury: null,
        injury_status: "CONFLICT",
        injury_date: latestDate
      };
    }

    const event = latest[0];

    const observations = (
      event.observations || []
    ).filter(observation =>
      observation.season === period.season &&
      observation.week === period.week &&
      observation.season_type === period.season_type &&
      observation.team === event.team &&
      String(observation.game_id) ===
        String(event.game_id) &&
      observation.practice_date === latestDate
    );
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
    if (practiceEventsConflict(latest)) {
      return {
        injury: null,
        injury_status: "CONFLICT",
        injury_date: latestDate
      };
    }

    const observations = latest.flatMap(event =>
      (event.observations || []).filter(observation =>
        observation.season === period.season &&
        observation.week === period.week &&
        observation.season_type === period.season_type &&
        observation.team === event.team &&
        String(observation.game_id) === String(event.game_id) &&
        observation.practice_date === latestDate
      )
    );
```

## Change 3

**File:** `nfl_staging_practice_adapter.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
      const conflict =
        matches.length > 1 ||
        event?.preservation_status === "CONFLICT" ||
        event?.participation_agrees === false ||
        event?.verification_status === "CONFLICT" ||
        event?.diagnostic_class === "POSITION_CONFLICT";
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
      const conflict = practiceEventsConflict(matches);
```

## Change 4

**File:** `nfl_staging_practice_adapter.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
        ? (event.observations || []).map(
            observation => observation.estimated
          )
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
        ? matches.flatMap(item => (item.observations || []).map(
            observation => observation.estimated
          ))
```

## Change 5

**File:** `nfl_staging_practice_adapter.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
          event?.preservation_status ?? null,
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
          matches.some(item => item.preservation_status === "RETAINED")
            ? "RETAINED" : event?.preservation_status ?? null,
```

## Change 6

**File:** `nfl_staging_practice_adapter.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
        events.filter(other => other.practice_date === event.practice_date &&
          other.calendar_status === "EXPECTED_DATE").length === 1 &&
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
        !practiceEventsConflict(events.filter(other =>
          other.practice_date === event.practice_date &&
          other.calendar_status === "EXPECTED_DATE")) &&
```

## Change 7

**File:** `nfl_staging_practice_adapter.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
      days,
      days,
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
      reported_names: [...new Set(events.filter(event =>
        event.calendar_status === "EXPECTED_DATE" &&
        typeof event.player === "string"
      ).map(event => event.player))],
      days,
```

## Change 8

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
  if (!NFL_STAGING_PREVIEW) return;

  const section = document.createElement("section");
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
  if (!NFL_STAGING_PREVIEW) return;

  const hasDesignation = Boolean(player.injury &&
    !/^(?:—|-|none|unknown|unavailable|healthy)$/i.test(String(player.injury).trim()));
  const section = document.createElement("section");
  section.hidden = !hasDesignation;
```

## Change 9

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
      body.textContent = "Current practice reports unavailable.";
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
      if (!hasDesignation) section.remove();
      else body.textContent = "Current practice reports unavailable.";
```

## Change 10

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
    body.replaceChildren();
    if (!result?.days?.length) {
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
    const hasEvidence = result?.injury_status === "CONFLICT" ||
      Boolean(result?.injury) || result?.days?.some(day =>
        day.status === "CONFLICT" || Boolean(day.candidate_status));
    if (!hasDesignation && !hasEvidence) {
      section.remove();
      return;
    }
    section.hidden = false;
    body.replaceChildren();
    if (!result?.days?.length) {
```

## Change 11

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
    append(body, "div", `Sleeper designation: ${player.injury || "Unavailable"}`);
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
    if (hasDesignation) append(body, "div", `Sleeper designation: ${player.injury}`);
    if (!hasEvidence) {
      append(body, "div", "Current practice reports unavailable.");
      return;
    }
```

## Change 12

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
      append(tile, "span", day.date, "suggestion-practice-label");
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
      const date = new Date(day.date + "T12:00:00Z");
      append(tile, "span", date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }), "suggestion-practice-label");
      append(tile, "small", date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }));
```

## Change 13

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
      append(tile, "small", candidate ? day.candidate_label || candidate : day.label || "Unknown");
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
      if (!candidate) append(tile, "small", day.status === "AWAITING" ? "No report" : day.label || "Unknown");
```

## Change 14

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
    renderPracticeIdentityAssociations(details, result);
    const sources = append(details, "div", "Loading sources...");
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
    renderPracticeIdentityAssociations(details, result);
    if (result.reported_names?.some(name => name !== player.name)) {
      append(details, "p", `Sleeper: ${player.name}; NFL reports: ${result.reported_names.join(" / ")}. Reports associated by the same matched player ID and team; practice evidence remains unverified.`);
    }
    const sources = append(details, "div", "Loading sources...");
```

## Change 15

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
    if (active()) body.textContent = "Practice report details unavailable.";
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
    if (active()) {
      if (section.hidden) section.remove();
      else body.textContent = "Practice report details unavailable.";
    }
```

## Change 16

**File:** `index.html` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
.exposure-practice-days { display: flex; flex-wrap: wrap; gap: 10px; margin: 10px 0; }
.exposure-practice-days .suggestion-practice-day { align-items: center; min-width: 65px; }
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
.exposure-practice[hidden] { display: none; }
.exposure-practice-days { display: flex; flex-wrap: wrap; gap: 10px; margin: 10px 0; }
.exposure-practice-days .suggestion-practice-day { flex: 1 1 65px; align-items: center; min-width: 65px; }
.exposure-practice-days .suggestion-practice-value { width: 100%; box-sizing: border-box; text-align: center; }
```

## Change 17

**File:** `test_nfl_staging_injury_details.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```
test("wrong-period observations cannot supply injury description", () => {
  const record = event(["Ankle"]);
  record.observations[0].week = 12;
  assert.equal(build([record]).injury, null);
});
```

### Replace With

Replace the entire search block, including first and last lines. Leave other code unchanged.

```
test("wrong-period observations cannot supply injury description", () => {
  const record = event(["Ankle"]);
  record.observations[0].week = 12;
  assert.equal(build([record]).injury, null);
});

test("agreeing same-day names combine without a false conflict", () => {
  const result = build([{ ...event(["Foot"]), player: "Example Player Jr." },
    { ...event(["foot"]), player: "Example Player" }]);
  assert.equal(result.injury_status, "UNVERIFIED");
  assert.equal(result.days[0].candidate_status, "LP");
  assert.equal(result.reported_names.length, 2);
});

test("different same-day statuses remain conflicting", () => {
  const result = build([event(["Foot"]), { ...event(["Foot"]), status: "FP" }]);
  assert.equal(result.days[0].status, "CONFLICT");
});

test("different same-day injuries remain conflicting", () => {
  assert.equal(build([event(["Foot"]), event(["Knee"])]).injury_status, "CONFLICT");
});
```

## Commit Message

```text
Reconcile agreeing practice reports and simplify Player Exposure injury details
```
