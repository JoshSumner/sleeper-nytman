"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  spawnSync
} = require("node:child_process");

const structuralScript = path.join(
  __dirname,
  "validate_nfl_staging_snapshot.js"
);

const publicationScript = path.join(
  __dirname,
  "evaluate_nfl_staging_publication.js"
);

function snapshot(
  generatedAt = new Date(
    Date.now() - 30 * 60 * 1000
  ).toISOString()
) {
  return {
    season: 2026,
    week: 13,
    season_type: "REG",
    generated_at: generatedAt,
    staging_only: true,
    production_verified: 0,
    team_calendars: {
      SF: {
        team: "SF"
      }
    },
    teams_without_games: [],
    events: [
      {
        team: "SF",
        game_id: "401873096",
        player: "Example Player",
        practice_date: "2026-12-03",
        status: "LP",
        production_eligible: false
      }
    ]
  };
}

function fixtures(t) {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), "nfl-publication-cli-")
  );

  t.after(() => {
    fs.rmSync(directory, {
      recursive: true,
      force: true
    });
  });

  const candidate = snapshot();

  const published = snapshot(
    new Date(
      Date.parse(candidate.generated_at) -
      60 * 60 * 1000
    ).toISOString()
  );

  function write(filename, value) {
    const destination = path.join(
      directory,
      filename
    );

    fs.writeFileSync(
      destination,
      JSON.stringify(value, null, 2),
      "utf8"
    );

    return destination;
  }

  return {
    directory,
    candidate,
    published,
    write
  };
}

function run(script, args = []) {
  const result = spawnSync(
    process.execPath,
    [script, ...args],
    {
      encoding: "utf8",
      timeout: 10000
    }
  );

  assert.ifError(result.error);
  assert.equal(result.signal, null);

  return {
    code: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    output: result.stdout + result.stderr
  };
}

function evaluate(
  candidateFile,
  publishedFile,
  period = ["2026", "13", "REG"]
) {
  return run(publicationScript, [
    candidateFile,
    publishedFile,
    ...period
  ]);
}

test("structural CLI accepts a valid staging snapshot", t => {
  const f = fixtures(t);

  const filename = f.write(
    "candidate.json",
    f.candidate
  );

  const result = run(
    structuralScript,
    [filename]
  );

  assert.equal(result.code, 0);

  assert.match(
    result.stdout,
    /DEPLOYABLE SNAPSHOT STRUCTURAL VALIDATION PASSED/
  );

  assert.match(
    result.stdout,
    /Publication eligibility has not been evaluated/
  );
});

test("structural CLI rejects missing reporting calendars", t => {
  const f = fixtures(t);

  delete f.candidate.team_calendars;

  const result = run(
    structuralScript,
    [f.write("candidate.json", f.candidate)]
  );

  assert.equal(result.code, 1);

  assert.match(
    result.stderr,
    /INVALID_TEAM_CALENDARS/
  );
});

test("structural CLI rejects unsafe production flags", t => {
  const f = fixtures(t);

  f.candidate.events[0].production_eligible =
    true;

  const result = run(
    structuralScript,
    [f.write("candidate.json", f.candidate)]
  );

  assert.equal(result.code, 1);

  assert.match(
    result.stderr,
    /INVALID_PRODUCTION_ELIGIBILITY/
  );
});

test("structural CLI rejects missing arguments", () => {
  const result = run(structuralScript);

  assert.equal(result.code, 2);
  assert.match(result.stderr, /Usage:/);
});

test("structural CLI rejects extra arguments", () => {
  const result = run(
    structuralScript,
    ["candidate.json", "extra"]
  );

  assert.equal(result.code, 2);
  assert.match(result.stderr, /Usage:/);
});

test("structural CLI rejects unreadable snapshot files", t => {
  const f = fixtures(t);

  const result = run(
    structuralScript,
    [path.join(f.directory, "missing.json")]
  );

  assert.equal(result.code, 2);

  assert.match(
    result.stderr,
    /SNAPSHOT FILE READ FAILED/
  );
});

test("structural CLI rejects malformed JSON", t => {
  const f = fixtures(t);

  const filename = path.join(
    f.directory,
    "invalid.json"
  );

  fs.writeFileSync(filename, "{invalid", "utf8");

  const result = run(
    structuralScript,
    [filename]
  );

  assert.equal(result.code, 2);

  assert.match(
    result.stderr,
    /SNAPSHOT JSON PARSE FAILED/
  );
});

test("structural CLI does not modify the snapshot", t => {
  const f = fixtures(t);

  const filename = f.write(
    "candidate.json",
    f.candidate
  );

  const original = fs.readFileSync(filename);

  const result = run(
    structuralScript,
    [filename]
  );

  assert.equal(result.code, 0);

  assert.deepEqual(
    fs.readFileSync(filename),
    original
  );
});

test("publication CLI skips timestamp-only changes", t => {
  const f = fixtures(t);

  const result = evaluate(
    f.write("candidate.json", f.candidate),
    f.write("published.json", f.published)
  );

  assert.equal(result.code, 0);
  assert.match(result.stdout, /Decision: SKIP/);
  assert.match(result.stdout, /Eligible: false/);

  assert.match(
    result.stdout,
    /No meaningful changes detected/
  );
});

test("publication CLI continues validation for meaningful changes", t => {
  const f = fixtures(t);

  f.candidate.events[0].status = "FP";

  const result = evaluate(
    f.write("candidate.json", f.candidate),
    f.write("published.json", f.published)
  );

  assert.equal(result.code, 3);

  assert.match(
    result.stdout,
    /Decision: CONTINUE_VALIDATION/
  );

  assert.match(result.stdout, /Eligible: false/);

  assert.match(
    result.stdout,
    /Additional publication safeguards are required/
  );
});

test("publication CLI blocks missing historical observations", t => {
  const f = fixtures(t);

  f.candidate.events = [];

  const result = evaluate(
    f.write("candidate.json", f.candidate),
    f.write("published.json", f.published)
  );

  assert.equal(result.code, 1);
  assert.match(result.stdout, /Decision: BLOCK/);

  assert.match(
    result.stderr,
    /MISSING_PUBLISHED_EVENT/
  );
});

test("publication CLI blocks invalid candidate structure", t => {
  const f = fixtures(t);

  delete f.candidate.team_calendars;

  const result = evaluate(
    f.write("candidate.json", f.candidate),
    f.write("published.json", f.published)
  );

  assert.equal(result.code, 1);

  assert.match(
    result.stderr,
    /INVALID_TEAM_CALENDARS/
  );
});

test("publication CLI blocks invalid production baseline", t => {
  const f = fixtures(t);

  f.published.staging_only = false;

  const result = evaluate(
    f.write("candidate.json", f.candidate),
    f.write("published.json", f.published)
  );

  assert.equal(result.code, 1);

  assert.match(
    result.stderr,
    /INVALID_STAGING_FLAG/
  );
});

test("publication CLI blocks older candidate snapshots", t => {
  const f = fixtures(t);

  f.candidate.generated_at = new Date(
    Date.parse(f.published.generated_at) -
    15 * 60 * 1000
  ).toISOString();

  const result = evaluate(
    f.write("candidate.json", f.candidate),
    f.write("published.json", f.published)
  );

  assert.equal(result.code, 1);

  assert.match(
    result.stderr,
    /OLDER_CANDIDATE_SNAPSHOT/
  );
});

test("publication CLI blocks identical generation timestamps", t => {
  const f = fixtures(t);

  f.candidate.generated_at =
    f.published.generated_at;

  const result = evaluate(
    f.write("candidate.json", f.candidate),
    f.write("published.json", f.published)
  );

  assert.equal(result.code, 1);

  assert.match(
    result.stderr,
    /UNCHANGED_CANDIDATE_TIMESTAMP/
  );
});

test("publication CLI blocks future candidate timestamps", t => {
  const f = fixtures(t);

  f.candidate.generated_at = new Date(
    Date.now() + 86400000
  ).toISOString();

  const result = evaluate(
    f.write("candidate.json", f.candidate),
    f.write("published.json", f.published)
  );

  assert.equal(result.code, 1);

  assert.match(
    result.stderr,
    /FUTURE_CANDIDATE_TIMESTAMP/
  );
});

test("publication CLI blocks reporting period mismatches", t => {
  const f = fixtures(t);

  const result = evaluate(
    f.write("candidate.json", f.candidate),
    f.write("published.json", f.published),
    ["2026", "14", "REG"]
  );

  assert.equal(result.code, 1);

  assert.match(
    result.stderr,
    /CANDIDATE_PERIOD_MISMATCH/
  );
});

test("publication CLI blocks unapproved reporting period transitions", t => {
  const f = fixtures(t);

  f.candidate.week = 14;

  const result = evaluate(
    f.write("candidate.json", f.candidate),
    f.write("published.json", f.published),
    ["2026", "14", "REG"]
  );

  assert.equal(result.code, 1);

  assert.match(
    result.stderr,
    /REPORTING_PERIOD_TRANSITION_REQUIRED/
  );
});

test("publication CLI rejects missing arguments", () => {
  const result = run(publicationScript);

  assert.equal(result.code, 2);
  assert.match(result.stderr, /Usage:/);
});

test("publication CLI rejects extra arguments", () => {
  const result = run(publicationScript, [
    "candidate.json",
    "published.json",
    "2026",
    "13",
    "REG",
    "extra"
  ]);

  assert.equal(result.code, 2);
  assert.match(result.stderr, /Usage:/);
});

test("publication CLI rejects malformed reporting period arguments", () => {
  for (const period of [
    ["invalid", "13", "REG"],
    ["2026", "invalid", "REG"],
    ["2026", "13", "INVALID"]
  ]) {
    const result = evaluate(
      "candidate.json",
      "published.json",
      period
    );

    assert.equal(result.code, 2);

    assert.match(
      result.stderr,
      /INVALID EXPECTED REPORTING PERIOD/
    );
  }
});

test("publication CLI rejects missing candidate files", t => {
  const f = fixtures(t);

  const result = evaluate(
    path.join(f.directory, "missing.json"),
    f.write("published.json", f.published)
  );

  assert.equal(result.code, 2);

  assert.match(
    result.stderr,
    /CANDIDATE SNAPSHOT READ FAILED/
  );
});

test("publication CLI rejects missing published files", t => {
  const f = fixtures(t);

  const result = evaluate(
    f.write("candidate.json", f.candidate),
    path.join(f.directory, "missing.json")
  );

  assert.equal(result.code, 2);

  assert.match(
    result.stderr,
    /PUBLISHED SNAPSHOT READ FAILED/
  );
});

test("publication CLI rejects malformed candidate JSON", t => {
  const f = fixtures(t);

  const filename = path.join(
    f.directory,
    "invalid.json"
  );

  fs.writeFileSync(filename, "{invalid", "utf8");

  const result = evaluate(
    filename,
    f.write("published.json", f.published)
  );

  assert.equal(result.code, 2);

  assert.match(
    result.stderr,
    /CANDIDATE SNAPSHOT READ FAILED/
  );
});

test("publication CLI rejects malformed published JSON", t => {
  const f = fixtures(t);

  const filename = path.join(
    f.directory,
    "invalid.json"
  );

  fs.writeFileSync(filename, "{invalid", "utf8");

  const result = evaluate(
    f.write("candidate.json", f.candidate),
    filename
  );

  assert.equal(result.code, 2);

  assert.match(
    result.stderr,
    /PUBLISHED SNAPSHOT READ FAILED/
  );
});

test("publication CLI does not modify either snapshot", t => {
  const f = fixtures(t);

  f.candidate.events[0].status = "FP";

  const candidateFile = f.write(
    "candidate.json",
    f.candidate
  );

  const publishedFile = f.write(
    "published.json",
    f.published
  );

  const originalCandidate =
    fs.readFileSync(candidateFile);

  const originalPublished =
    fs.readFileSync(publishedFile);

  const result = evaluate(
    candidateFile,
    publishedFile
  );

  assert.equal(result.code, 3);

  assert.deepEqual(
    fs.readFileSync(candidateFile),
    originalCandidate
  );

  assert.deepEqual(
    fs.readFileSync(publishedFile),
    originalPublished
  );
});

test("publication CLI never authorizes publication", t => {
  const f = fixtures(t);

  const publishedFile = f.write(
    "published.json",
    f.published
  );

  for (const status of ["LP", "FP", "DNP"]) {
    f.candidate.events[0].status = status;

    const result = evaluate(
      f.write("candidate.json", f.candidate),
      publishedFile
    );

    assert.ok(
      [0, 3].includes(result.code)
    );

    assert.match(
      result.stdout,
      /Eligible: false/
    );

    assert.doesNotMatch(
      result.stdout,
      /Decision: PUBLISH/
    );
  }
});
