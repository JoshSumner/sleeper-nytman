# EXP.1 - Player Exposure practice reports

Branch: `feature/injury-report-names`

Apply each complete block in order.

## Change 1

**File:** `app.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
function renderPlayerList(players) {
```

### Replace With

Replace the entire search block, including all lines, with the following. Leave other code unchanged.

```javascript
function renderExposurePractice(host, player) {
  host.querySelector(".exposure-practice")?.remove();
  if (!NFL_STAGING_PREVIEW) return;

  const section = document.createElement("section");
  section.className = "exposure-practice";
  host.insertBefore(section, host.querySelector(".ppr-chart"));
  append(section, "strong", "Practice reports · Current NFL week");
  const body = append(section, "div", "Loading practice reports...", "status");
  const generation = practiceSnapshotGeneration;
  const period = getStagingReportingPeriod();
  const active = () => section.isConnected &&
    generation === practiceSnapshotGeneration;

  getStagingPracticeSnapshot().then(async data => {
    if (!active()) return;
    if (!stagingSnapshotMatchesCurrentPeriod(data)) {
      body.textContent = "Current practice reports unavailable.";
      return;
    }
    const adapter = globalThis.NFLStagingPracticeAdapter;
    const result = adapter.buildStagingPracticeCard({
      player_id: player.id, name: player.name,
      team: normalizeTeam(player.team)
    }, data, period, new Date());
    body.replaceChildren();
    if (!result?.days?.length) {
      body.textContent = result?.calendar_status === "BYE"
        ? "Bye week — no practice report expected."
        : "Practice reporting calendar unavailable.";
      return;
    }
    append(body, "div", result.injury_status === "CONFLICT"
      ? "Injury details conflict"
      : result.injury_status === "UNVERIFIED" && result.injury
        ? result.injury : "Injury not reported");
    append(body, "div", `Sleeper designation: ${player.injury || "Unavailable"}`);
    const days = append(body, "div", "", "exposure-practice-days");
    for (const day of result.days) {
      const candidate = day.status === "UNVERIFIED" &&
        ["DNP", "LP", "FP"].includes(day.candidate_status)
        ? day.candidate_status : null;
      const tile = append(days, "div", "", "suggestion-practice-day");
      append(tile, "span", day.date, "suggestion-practice-label");
      append(tile, "strong", candidate || (day.status === "UPCOMING" ? "—" : "?"),
        `suggestion-practice-value practice-${candidate ? candidate.toLowerCase() : day.status === "UPCOMING" ? "upcoming" : "unknown"}`);
      append(tile, "small", candidate ? day.candidate_label || candidate : day.label || "Unknown");
      if (day.estimated === true) append(tile, "small", "Estimated");
      if (day.preservation_status === "RETAINED") append(tile, "small", "Previously collected");
    }
    append(body, "small", stagingPracticeRefreshError
      ? "Unverified · Refresh unavailable" : "Unverified · Beta");
    const details = append(body, "details", "", "practice-source-details");
    append(details, "summary", "Report and player association details");
    renderPracticeIdentityAssociations(details, result);
    const sources = append(details, "div", "Loading sources...");
    const registry = await getPracticeTeamRegistry();
    if (!active() || !stagingSnapshotMatchesCurrentPeriod(data)) return;
    const dates = new Set(result.days.map(day => day.date));
    const events = data.events.filter(event =>
      event.team === normalizeTeam(player.team) &&
      String(event.sleeper_id) === String(player.id) &&
      event.identity_status === "MATCHED" && event.production_eligible === false &&
      event.game_id != null && result.game_id != null &&
      String(event.game_id) === String(result.game_id) &&
      event.calendar_status === "EXPECTED_DATE" && dates.has(event.practice_date));
    renderPracticeReportSources(sources, registry ? adapter.buildPracticeReportSources(
      events, period, registry, data.source_metadata || [], data.team_calendars
    ) : null);
  }).catch(error => {
    if (active()) body.textContent = "Practice report details unavailable.";
    console.warn("Player Exposure practice reports unavailable:", error);
  });
}

function renderPlayerList(players) {
```

## Change 2

**File:** `app.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
    if (desktopOpen) makePprChart(cell,p);
```

### Replace With

Replace the entire search block, including all lines, with the following. Leave other code unchanged.

```javascript
    if (desktopOpen) {
      renderExposurePractice(cell, p);
      makePprChart(cell,p);
    }
```

## Change 3

**File:** `app.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
    if (mobileOpen) makePprChart(mobileDetails,p);
```

### Replace With

Replace the entire search block, including all lines, with the following. Leave other code unchanged.

```javascript
    if (mobileOpen) {
      renderExposurePractice(mobileDetails, p);
      makePprChart(mobileDetails,p);
    }
```

## Change 4

**File:** `app.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
      if (!details.hidden && !cell.querySelector(".ppr-chart")) makePprChart(cell,p);
```

### Replace With

Replace the entire search block, including all lines, with the following. Leave other code unchanged.

```javascript
      if (!details.hidden) {
        renderExposurePractice(cell, p);
        if (!cell.querySelector(".ppr-chart")) makePprChart(cell,p);
      }
```

## Change 5

**File:** `app.js`  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
      if (!mobileDetails.hidden && !mobileDetails.querySelector(".ppr-chart")) makePprChart(mobileDetails,p);
```

### Replace With

Replace the entire search block, including all lines, with the following. Leave other code unchanged.

```javascript
      if (!mobileDetails.hidden) {
        renderExposurePractice(mobileDetails, p);
        if (!mobileDetails.querySelector(".ppr-chart")) makePprChart(mobileDetails,p);
      }
```

## Change 6

**File:** `index.html`  
**Branch:** `feature/injury-report-names`

### Search For

```html
</style>
```

### Replace With

Replace the entire search block, including all lines, with the following. Leave other code unchanged.

```html
/* Expanded Player Exposure practice reports */
.exposure-practice { border-top: 1px solid var(--border); margin-top: 16px; padding-top: 14px; }
.exposure-practice-days { display: flex; flex-wrap: wrap; gap: 10px; margin: 10px 0; }
.exposure-practice-days .suggestion-practice-day { align-items: center; min-width: 65px; }
.exposure-practice .practice-source-details { margin-top: 10px; overflow-wrap: anywhere; }
</style>
```

### Commit Message

```text
Add current practice reports to expanded Player Exposure cards
```
