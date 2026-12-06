# MATCH.3 — GitHub implementation instructions

Branch: `feature/injury-report-names`

Baseline: `6269bb8451f77d2a4f326d1292e4d9ea60cbb0cc`

Apply all edits together in one commit. If using GitHub web editor, make all edits to each file before committing that file; use the final commit message for a combined local commit. These are exact baseline excerpts, not placeholders.

Purpose: remove the hardcoded alias and allow unique last-name/team/position associations only in the full-roster collection path. The legacy browser matcher stays exact/normalized-only. Existing beta verification flags remain unchanged.


## Change 1
**File:** `nfl_injury_matching.js` (repository root)  
**Branch:** `feature/injury-report-names`
### Search For
```javascript
      .trim();
  }

  // Verified alternate names keyed by permanent Sleeper player ID.
  const PLAYER_NAME_ALIASES = Object.freeze({
    "8122": Object.freeze(["Bam Knight"])
  });

  function normalizeIdentityName(value) {
    return normalizeName(value)
      .replace(/\s+(?:jr|sr|ii|iii|iv|v)$/, "")
```
### Replace With
Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.
```javascript
      .trim();
  }

  function normalizeIdentityName(value) {
    return normalizeName(value)
      .replace(/\s+(?:jr|sr|ii|iii|iv|v)$/, "")
```

## Change 2
**File:** `nfl_injury_matching.js` (repository root)  
**Branch:** `feature/injury-report-names`
### Search For
```javascript
      .trim();
  }

  function matchInjuryPlayer(sleeper, teams) {
    if (!sleeper || !Array.isArray(teams)) {
      return null;
    }
```
### Replace With
Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.
```javascript
      .trim();
  }

  function matchInjuryPlayer(sleeper, teams, options = {}) {
    if (!sleeper || !Array.isArray(teams)) {
      return null;
    }
```

## Change 3
**File:** `nfl_injury_matching.js` (repository root)  
**Branch:** `feature/injury-report-names`
### Search For
```javascript
        normalizeIdentityName(sleeper.name)
    );

    const sleeperId = String(
      sleeper.id || sleeper.player_id || ""
    );

    const aliases = Object.prototype.hasOwnProperty.call(
      PLAYER_NAME_ALIASES, sleeperId
    ) ? PLAYER_NAME_ALIASES[sleeperId] : [];

    const aliasCandidates = positionCandidates.filter(
      player => aliases.some(alias =>
        normalizeIdentityName(alias) ===
        normalizeIdentityName(player.player)
      )
    );

    const candidates = exactCandidates.length > 0
      ? exactCandidates
      : normalizedCandidates.length > 0
        ? normalizedCandidates
        : aliasCandidates;

    if (candidates.length !== 1) {
      return null;
```
### Replace With
Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.
```javascript
        normalizeIdentityName(sleeper.name)
    );

    const lastName = value => {
      const parts = normalizeIdentityName(value).split(" ");
      return parts.length > 1 ? parts[parts.length - 1] : "";
    };
    const surname = lastName(sleeper.name);
    const lastNameCandidates = options.allowLastName === true && surname
      ? positionCandidates.filter(player => lastName(player.player) === surname)
      : [];

    const candidates = exactCandidates.length > 0
      ? exactCandidates
      : normalizedCandidates.length > 0
        ? normalizedCandidates
        : lastNameCandidates;

    if (candidates.length !== 1) {
      return null;
```

## Change 4
**File:** `nfl_injury_matching.js` (repository root)  
**Branch:** `feature/injury-report-names`
### Search For
```javascript
        ? "EXACT"
        : normalizedCandidates.length > 0
          ? "NORMALIZED"
          : "ALIAS",
      team: matchingTeams[0].team,
      freshness: matchingTeams[0].freshness,
      source_url: matchingTeams[0].source_url
```
### Replace With
Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.
```javascript
        ? "EXACT"
        : normalizedCandidates.length > 0
          ? "NORMALIZED"
          : "LAST_NAME",
      team: matchingTeams[0].team,
      freshness: matchingTeams[0].freshness,
      source_url: matchingTeams[0].source_url
```

## Change 5
**File:** `build_nfl_injury_staging.js` (repository root)  
**Branch:** `feature/injury-report-names`
### Search For
```javascript
    matching_methods: {
      EXACT: 0,
      NORMALIZED: 0,
      ALIAS: 0
    },
    identity_counts: {
      MATCHED: 0,
```
### Replace With
Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.
```javascript
    matching_methods: {
      EXACT: 0,
      NORMALIZED: 0,
      LAST_NAME: 0
    },
    identity_counts: {
      MATCHED: 0,
```

## Change 6
**File:** `build_nfl_injury_staging.js` (repository root)  
**Branch:** `feature/injury-report-names`
### Search For
```javascript
      return null;
    }
    const labels = [...new Set(observations.map(o => o.position).filter(Boolean))];
    const candidates = [];
    const methodPriority = ["EXACT", "NORMALIZED", "ALIAS"];

    for (const player of index.get(event.team) || []) {
      const methods = labels.map(position =>
        matchInjuryPlayer(player, [{
          team: event.team,
          players: [{ player: event.player, position }]
        }])?.match_method
      ).filter(Boolean);

      if (methods.length > 0) {
        candidates.push({
          ...player,
          match_method: methodPriority.find(method =>
            methods.includes(method)
```
### Replace With
Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.
```javascript
      return null;
    }
    const labels = [...new Set(observations.map(o => o.position).filter(Boolean))];
    const potentialCandidates = [];
    const methodPriority = ["EXACT", "NORMALIZED", "LAST_NAME"];

    for (const player of index.get(event.team) || []) {
      const methods = labels.map(position =>
        matchInjuryPlayer(player, [{
          team: event.team,
          players: [{ player: event.player, position }]
        }], { allowLastName: labels.length === 1 &&
          observations.every(o => o.position === labels[0]) })?.match_method
      ).filter(Boolean);

      if (methods.length > 0) {
        potentialCandidates.push({
          ...player,
          match_method: methodPriority.find(method =>
            methods.includes(method)
```

## Change 7
**File:** `build_nfl_injury_staging.js` (repository root)  
**Branch:** `feature/injury-report-names`
### Search For
```javascript
        });
      }
    }

    if (candidates.length === 1) {
      diagnostics.matching_methods[candidates[0].match_method]++;
```
### Replace With
Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.
```javascript
        });
      }
    }

    const bestMethod = methodPriority.find(method =>
      potentialCandidates.some(player => player.match_method === method));
    const candidates = potentialCandidates.filter(player =>
      player.match_method === bestMethod);

    if (candidates.length === 1) {
      diagnostics.matching_methods[candidates[0].match_method]++;
```

## Change 8
**File:** `test_nfl_injury_matching.js` (repository root)  
**Branch:** `feature/injury-report-names`
### Search For
```javascript
  );
});

test("matches verified player nickname by Sleeper ID", () => {
  const result = matchInjuryPlayer({
    id: "8122",
    name: "Zonovan Knight",
    team: "ARI",
    position: "RB"
  }, [{
    team: "ARI",
    players: [{
      player: "Bam Knight",
      position: "RB"
    }]
  }]);

  assert.equal(result?.player?.player, "Bam Knight");
});

test("rejects nickname for incorrect Sleeper ID", () => {
  const result = matchInjuryPlayer({
    id: "999999",
    name: "Zonovan Knight",
    team: "ARI",
    position: "RB"
  }, [{
    team: "ARI",
    players: [{
      player: "Bam Knight",
      position: "RB"
    }]
  }]);

  assert.equal(result, null);
});

test("rejects nickname without Sleeper ID", () => {
  const result = matchInjuryPlayer({
    name: "Zonovan Knight",
    team: "ARI",
    position: "RB"
  }, [{
    team: "ARI",
    players: [{
      player: "Bam Knight",
      position: "RB"
    }]
  }]);

  assert.equal(result, null);
});

test("rejects nickname on wrong NFL team", () => {
  const result = matchInjuryPlayer({
    id: "8122",
    name: "Zonovan Knight",
    team: "ARI",
    position: "RB"
  }, [{
    team: "BUF",
    players: [{
      player: "Bam Knight",
      position: "RB"
    }]
  }]);

  assert.equal(result, null);
});

test("rejects nickname on wrong position", () => {
  const result = matchInjuryPlayer({
    id: "8122",
    name: "Zonovan Knight",
    team: "ARI",
    position: "RB"
  }, [{
    team: "ARI",
    players: [{
      player: "Bam Knight",
      position: "WR"
    }]
  }]);

  assert.equal(result, null);
});

test("rejects ambiguous nickname matches", () => {
  const result = matchInjuryPlayer({
    id: "8122",
    name: "Zonovan Knight",
    team: "ARI",
    position: "RB"
  }, [{
    team: "ARI",
    players: [
      {
        player: "Bam Knight",
        position: "RB"
      },
      {
        player: "Bam Knight",
        position: "RB"
      }
    ]
  }]);

  assert.equal(result, null);
});

test("rejects normalized match on wrong position", () => {
```
### Replace With
Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.
```javascript
  );
});

test("last-name matching requires explicit roster-resolution opt-in", () => {
  const sleeper = { name: "Zonovan Knight", team: "ARI", position: "RB" };
  const teams = [{ team: "ARI", players: [{ player: "Bam Knight", position: "RB" }] }];
  assert.equal(matchInjuryPlayer(sleeper, teams), null);
  assert.equal(matchInjuryPlayer(sleeper, teams, { allowLastName: true })?.match_method, "LAST_NAME");
  assert.equal(matchInjuryPlayer({ ...sleeper, team: "BUF" }, teams, { allowLastName: true }), null);
  assert.equal(matchInjuryPlayer({ ...sleeper, position: "WR" }, teams, { allowLastName: true }), null);
  teams[0].players.push({ player: "Another Knight", position: "RB" });
  assert.equal(matchInjuryPlayer(sleeper, teams, { allowLastName: true }), null);
});

test("rejects normalized match on wrong position", () => {
```

## Change 9
**File:** `test_nfl_injury_staging.js` (repository root)  
**Branch:** `feature/injury-report-names`
### Search For
```javascript
  }
});

test("reports exact normalized and alias matching methods", () => {
  const examples = [
    ["Example Player", "Example Player", "a", "EXACT"],
    ["Example Player", "Example Player Jr.", "a", "NORMALIZED"],
    ["Bam Knight", "Zonovan Knight", "8122", "ALIAS"]
  ];

  for (const [reportName, sleeperName, id, method] of examples) {
```
### Replace With
Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.
```javascript
  }
});

test("reports exact normalized and last-name matching methods", () => {
  const examples = [
    ["Example Player", "Example Player", "a", "EXACT"],
    ["Example Player", "Example Player Jr.", "a", "NORMALIZED"],
    ["Bam Knight", "Zonovan Knight", "8122", "LAST_NAME"]
  ];

  for (const [reportName, sleeperName, id, method] of examples) {
```

## Change 10
**File:** `test_nfl_injury_staging.js` (repository root)  
**Branch:** `feature/injury-report-names`
### Search For
```javascript
  assert.deepEqual(diagnostics.matching_methods, {
    EXACT: 0,
    NORMALIZED: 0,
    ALIAS: 0
  });
});
```
### Replace With
Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.
```javascript
  assert.deepEqual(diagnostics.matching_methods, {
    EXACT: 0,
    NORMALIZED: 0,
    LAST_NAME: 0
  });
});
```

## Change 11
**File:** `test_nfl_injury_staging.js` (repository root)  
**Branch:** `feature/injury-report-names`
### Search For
```javascript
  input.dated_comparisons = [];
  assert.equal(buildStaging(input, {}, period).events[0].dated_evidence.latest_comparison, null);
});
```
### Replace With
Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.
```javascript
  input.dated_comparisons = [];
  assert.equal(buildStaging(input, {}, period).events[0].dated_evidence.latest_comparison, null);
});


test("last-name associations require unique roster identity and consistent position", () => {
  const input = structuredClone(event);
  input.player = "Bam Knight";
  const roster = { a: { ...player, full_name: "Zonovan Knight" } };
  assert.equal(buildStaging({ events: [input] }, roster, period).events[0].sleeper_id, "a");
  roster.b = { ...player, full_name: "Other Knight" };
  assert.equal(buildStaging({ events: [input] }, roster, period).events[0].identity_status, "AMBIGUOUS");
  roster.b.full_name = "Bam Knight";
  assert.equal(buildStaging({ events: [input] }, roster, period).events[0].sleeper_id, "b");
  delete roster.b;
  input.observations.push({ ...input.observations[0], position: "WR" });
  assert.equal(buildStaging({ events: [input] }, roster, period).events[0].identity_status, "UNMATCHED");
});
```

## Commit Message
```text
Replace player aliases with unique roster-based last-name matching
```
## Validation
Targeted Node tests: 39 passed. All non-browser JavaScript tests: 683 passed. Browser tests, live roster collection and publication were not executed. No GitHub changes were made. Approximate spelling, injury status corroboration and UI association explanations remain pending.
