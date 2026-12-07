# MATCH.4 + MATCH.5 — Intelligent spelling and injury designation corroboration

**Branch:** `feature/injury-report-names`

Baseline: uploaded feature branch ZIP plus the committed MATCH.3 patch. Apply changes in order. All paths below are relative to the repository root. Replace only the complete search block with the complete replacement block; leave unrelated code unchanged. Code blocks preserve indentation. Commit the five files together after the final edit, or use the optional patch locally.

Policy: a normalized full-name similarity of at least 90% is eligible only with matching team and position and one plausible candidate. Exact/normalized matches take precedence. Competing last-name and spelling candidates remain ambiguous. Game designation agreement is recorded as supporting evidence, not a substitute for identity or report verification. No player aliases are added.

## Change 1
**File:** `nfl_injury_matching.js`  
**Branch:** `feature/injury-report-names`

**Search For**

```javascript
  function matchInjuryPlayer(sleeper, teams, options = {}) {
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```javascript
  // Restricted Damerau-Levenshtein similarity on normalized full names.
  function nameSimilarity(left, right) {
    const a = normalizeIdentityName(left).replace(/\s/g, "");
    const b = normalizeIdentityName(right).replace(/\s/g, "");
    if (!a || !b) return 0;
    const d = Array.from({ length: a.length + 1 }, (_, i) =>
      Array.from({ length: b.length + 1 }, (_, j) => i === 0 ? j : j === 0 ? i : 0));
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1,
          d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
      }
    }
    return 1 - d[a.length][b.length] / Math.max(a.length, b.length);
  }

  function matchInjuryPlayer(sleeper, teams, options = {}) {
```

## Change 2
**File:** `nfl_injury_matching.js`  
**Branch:** `feature/injury-report-names`

**Search For**

```javascript
    const candidates = exactCandidates.length > 0
      ? exactCandidates
      : normalizedCandidates.length > 0
        ? normalizedCandidates
        : lastNameCandidates;
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```javascript
    const spellingCandidates = options.allowSpelling === true && surname
      ? positionCandidates.filter(player => lastName(player.player) &&
        nameSimilarity(sleeper.name, player.player) >= 0.9)
      : [];

    const candidates = exactCandidates.length > 0
      ? exactCandidates
      : normalizedCandidates.length > 0
        ? normalizedCandidates
        : lastNameCandidates.length > 0
          ? lastNameCandidates
          : spellingCandidates;
```

## Change 3
**File:** `nfl_injury_matching.js`  
**Branch:** `feature/injury-report-names`

**Search For**

```javascript
          : "LAST_NAME",
      team:
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```javascript
          : lastNameCandidates.length > 0
            ? "LAST_NAME"
            : "SPELLING",
      team:
```

## Change 4
**File:** `nfl_injury_matching.js`  
**Branch:** `feature/injury-report-names`

**Search For**

```javascript
    normalizeName,
    matchInjuryPlayer
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```javascript
    normalizeName,
    nameSimilarity,
    matchInjuryPlayer
```

## Change 5
**File:** `nfl_injury_report_verification.py`  
**Branch:** `feature/injury-report-names`

**Search For**

```python
                            "injury": player.get("injury"),
                            "day": day,
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```python
                            "injury": player.get("injury"),
                            "game_status": player.get("game_status"),
                            "day": day,
```

## Change 6
**File:** `nfl_injury_report_verification.py`  
**Branch:** `feature/injury-report-names`

**Search For**

```python
        record = dict(entries[0])

        record["parsers"]
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```python
        record = dict(entries[0])
        designations = {
            str(entry["game_status"]).strip().upper()
            for entry in entries if entry.get("game_status")
        }
        record["game_status_conflict"] = len(designations) > 1
        record["game_status"] = (
            next(iter(designations)) if len(designations) == 1 else None
        )

        record["parsers"]
```

## Change 7
**File:** `build_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

**Search For**

```javascript
const { matchInjuryPlayer } = require("./nfl_injury_matching.js");
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```javascript
const { matchInjuryPlayer, nameSimilarity } = require("./nfl_injury_matching.js");

function injuryDesignationEvidence(observations, sleeperStatus) {
  const normalize = value => String(value || "").trim().toUpperCase();
  const allowed = new Set(["QUESTIONABLE", "DOUBTFUL", "OUT"]);
  const statuses = [...new Set(observations.map(o => normalize(o.game_status)).filter(Boolean))];
  const sleeper = normalize(sleeperStatus);
  const conflict = observations.some(o => o.game_status_conflict === true) || statuses.length > 1;
  const report = !conflict && statuses.length === 1 && allowed.has(statuses[0]) ? statuses[0] : null;
  return {
    report_game_status: report,
    sleeper_injury_status: allowed.has(sleeper) ? sleeper : null,
    designation_comparison: conflict ? "CONFLICT" : !report || !allowed.has(sleeper)
      ? "UNAVAILABLE" : report === sleeper ? "AGREES" : "DIFFERS"
  };
}
```

## Change 8
**File:** `build_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

**Search For**

```javascript
      LAST_NAME: 0
    },
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```javascript
      LAST_NAME: 0,
      SPELLING: 0
    },
```

## Change 9
**File:** `build_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

**Search For**

```javascript
      team, position: player.position });
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```javascript
      team, position: player.position, injury_status: player.injury_status });
```

## Change 10
**File:** `build_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

**Search For**

```javascript
    const methodPriority = ["EXACT", "NORMALIZED", "LAST_NAME"];
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```javascript
    const methodPriority = ["EXACT", "NORMALIZED", "LAST_NAME", "SPELLING"];
    const allowApproximate = labels.length === 1 &&
      observations.every(o => o.position === labels[0]);
```

## Change 11
**File:** `build_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

**Search For**

```javascript
        }], { allowLastName: labels.length === 1 &&
          observations.every(o => o.position === labels[0]) })?.match_method
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```javascript
        }], { allowLastName: allowApproximate,
          allowSpelling: allowApproximate })?.match_method
```

## Change 12
**File:** `build_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

**Search For**

```javascript
    const candidates = potentialCandidates.filter(player =>
      player.match_method === bestMethod);
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```javascript
    const candidates = potentialCandidates.filter(player =>
      player.match_method === bestMethod ||
      (bestMethod === "LAST_NAME" && player.match_method === "SPELLING"));
```

## Change 13
**File:** `build_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

**Search For**

```javascript
    return { ...event, sleeper_id: candidates.length === 1 ? candidates[0].id : null,
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```javascript
    const matched = candidates.length === 1 ? candidates[0] : null;
    const association = matched ? {
      method: matched.match_method,
      report_name: event.player,
      sleeper_name: matched.name,
      team: matched.team,
      position: matched.position,
      name_similarity: nameSimilarity(event.player, matched.name),
      ...injuryDesignationEvidence(observations, matched.injury_status)
    } : null;
    return { ...event, identity_association: association,
      sleeper_id: candidates.length === 1 ? candidates[0].id : null,
```

## Change 14
**File:** `test_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

**Search For**

```javascript
    LAST_NAME: 0
  });
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```javascript
    LAST_NAME: 0,
    SPELLING: 0
  });
```

## Change 15
**File:** `test_nfl_injury_staging.js`  
**Branch:** `feature/injury-report-names`

**Search For**

```javascript
test("unique match remains staging only", () => {
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```javascript
test("spelling association requires a unique eligible roster candidate", () => {
  const input = { ...event, player: "Keaton Mitchel" };
  const correct = { ...player, full_name: "Keaton Mitchell", injury_status: "Questionable" };
  const run = roster => buildStaging({ events: [input] }, roster, period).events[0];
  assert.equal(run({ a: correct }).identity_association.method, "SPELLING");
  assert.equal(run({ a: correct }).sleeper_id, "a");
  assert.equal(run({ a: correct, b: correct }).identity_status, "AMBIGUOUS");
  assert.equal(run({ a: { ...correct, team: "BUF" } }).identity_status, "UNMATCHED");
  assert.equal(run({ a: { ...correct, position: "WR" } }).identity_status, "UNMATCHED");
  assert.equal(run({ a: correct, b: { ...correct, full_name: "Keaton Mitchel" } }).sleeper_id, "b");
  assert.equal(run({ a: correct, b: { ...correct, full_name: "Other Mitchel" } }).identity_status, "AMBIGUOUS");
});

test("game designation corroborates but does not decide player identity", () => {
  const input = structuredClone(event);
  input.player = "Keaton Mitchel";
  const correct = { ...player, full_name: "Keaton Mitchell", injury_status: "Questionable" };
  const run = (roster = { a: correct }) => buildStaging({ events: [input] }, roster, period).events[0];
  input.observations[0].status = "LP";
  assert.equal(run().identity_association.designation_comparison, "UNAVAILABLE");
  input.observations[0].game_status = "Questionable";
  assert.equal(run().identity_association.designation_comparison, "AGREES");
  assert.equal(run({ a: correct, b: { ...correct, injury_status: "Out" } }).identity_status, "AMBIGUOUS");
  input.observations[0].game_status = "Out";
  assert.equal(run().identity_association.designation_comparison, "DIFFERS");
  assert.equal(run().sleeper_id, "a");
  input.observations[0].game_status_conflict = true;
  assert.equal(run().identity_association.designation_comparison, "CONFLICT");
  assert.equal(run().production_eligible, false);
});

test("weak name similarity is not rescued by a matching designation", () => {
  const input = structuredClone(event);
  input.player = "Kayshon Battle";
  input.observations[0].game_status = "Questionable";
  const result = buildStaging({ events: [input] }, { a: {
    ...player, full_name: "Kayshon Boutte", injury_status: "Questionable"
  } }, period).events[0];
  assert.equal(result.identity_status, "UNMATCHED");
  assert.equal(result.identity_association, null);
});

test("unique match remains staging only", () => {
```

## Change 16
**File:** `test_nfl_injury_report_verification.py`  
**Branch:** `feature/injury-report-names`

**Search For**

```python
    def test_conflicting_statuses_isolated(self):
```

**Replace With**

Replace the entire search block, including its first and last lines, with the following. Leave all other code unchanged.

```python
    def test_game_designation_preserved_without_changing_practice_status(self):
        first = self.make_report("LP")
        second = self.make_report("LP")
        first["teams"][0]["players"][0]["game_status"] = "Questionable"
        with patch.dict("nfl_injury_report_verification.PARSERS", {
            "daily": lambda *a, **k: first,
            "list": lambda *a, **k: second
        }, clear=True):
            record = self.evaluate()["records"][0]
            self.assertEqual(record["game_status"], "QUESTIONABLE")
            self.assertEqual(record["status"], "LP")
            self.assertFalse(record["game_status_conflict"])
            second["teams"][0]["players"][0]["game_status"] = "Out"
            record = self.evaluate()["records"][0]
            self.assertIsNone(record["game_status"])
            self.assertTrue(record["game_status_conflict"])
            self.assertEqual(record["status"], "LP")

    def test_conflicting_statuses_isolated(self):
```

## Commit Message

```text
Add roster-based spelling matching and injury designation evidence
```

## Validation

Run the reporting calendar, snapshot validation and browser workflows on the feature branch. Local tests: 686 JavaScript non-browser tests and 562 Python tests passed. Live roster collection and browser tests were not run. Existing staging events will not gain new association metadata until refreshed by collection. Kayshon Battle remains unmatched under the 90% rule; do not introduce a player-specific exception. Expanded UI rendering and exposure cards are deferred to their planned implementation steps.
