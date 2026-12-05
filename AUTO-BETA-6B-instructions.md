# AUTO.BETA.6B — Atomic repository update helper

Branch: `injury-report-testing`. No workflow invokes this helper yet. Do not run it against production.

## Change 1

File: `/commit_nfl_beta_publication.js`

Branch: `injury-report-testing`

Search For: Not applicable; new file. Confirm it does not already exist.

Replace With: Create an empty file and paste the complete code below.

```javascript
"use strict";
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const filename = "nfl_injuries_staging.json";

// Use an isolated, clean checkout. Never overwrite a changed remote ref or retry against a new baseline.
function commitApprovedSnapshot({ directory, approval, candidateBytes }) {
  const git = (...args) => execFileSync("git", args, { cwd: directory, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  if (approval?.decision !== "PUBLISH" || approval.eligible !== true ||
      !Buffer.isBuffer(candidateBytes) || !/^[a-f0-9]{40}$/.test(approval.baseline_commit) ||
      hash(candidateBytes) !== approval.candidate_sha256) throw new Error("Invalid publication approval");
  if (git("rev-parse", "HEAD") !== approval.baseline_commit || git("status", "--porcelain", "--untracked-files=all")) throw new Error("Baseline checkout changed or dirty");
  const target = path.join(directory, filename);
  if (!fs.lstatSync(target).isFile() || hash(fs.readFileSync(target)) !== approval.baseline_sha256) throw new Error("Baseline snapshot changed");
  if (git("ls-remote", "--exit-code", "origin", "refs/heads/main").split(/\s+/)[0] !== approval.baseline_commit) throw new Error("Remote baseline changed");
  fs.writeFileSync(target, candidateBytes);
  git("add", "--", filename);
  if (git("diff", "--cached", "--name-only") !== filename) throw new Error("Unexpected staged changes");
  git("commit", "-m", "Publish approved NFL Injury Reports Beta snapshot");
  const commit = git("rev-parse", "HEAD");
  if (git("rev-parse", "HEAD^") !== approval.baseline_commit) throw new Error("Unexpected commit parent");
  const committedBytes = execFileSync("git", ["show", `HEAD:${filename}`], { cwd: directory });
  if (hash(committedBytes) !== approval.candidate_sha256) throw new Error("Committed bytes differ from approval");
  if (git("diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD") !== filename) throw new Error("Unexpected committed changes");
  // Explicit lease makes the remote ref comparison atomic, including a concurrent rewind.
  git("push", `--force-with-lease=refs/heads/main:${approval.baseline_commit}`, "origin", "HEAD:refs/heads/main");
  return { commit, candidate_sha256: approval.candidate_sha256 };
}
module.exports = { commitApprovedSnapshot };
```

Commit Message:

```text
AUTO.BETA.6B - Add conditional single-file beta publication writer
```

## Change 2

File: `/test_commit_nfl_beta_publication.js`

Branch: `injury-report-testing`

Search For: Not applicable; new file. Confirm it does not already exist.

Replace With: Create an empty file and paste the complete code below.

```javascript
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const {createHash} = require("node:crypto");
const {commitApprovedSnapshot} = require("./commit_nfl_beta_publication.js");
const hash = b => createHash("sha256").update(b).digest("hex");
const filename = "nfl_injuries_staging.json";
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "beta-write-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const remote = path.join(root,"remote.git"), directory = path.join(root,"checkout");
  const git = (cwd,...args)=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
  git(root,"init","--bare", "--initial-branch=main",remote);
  git(root,"clone",remote,directory);
  git(directory,"config","user.name","Test"); git(directory,"config","user.email","test@example.invalid");
  const baseline = Buffer.from('{"old":true}\n'), candidateBytes = Buffer.from('{"new":true}\n');
  fs.writeFileSync(path.join(directory,filename),baseline);
  git(directory,"add",filename); git(directory,"commit","-m","baseline"); git(directory,"push","origin","main");
  const approval={decision:"PUBLISH",eligible:true,baseline_commit:git(directory,"rev-parse","HEAD"),baseline_sha256:hash(baseline),candidate_sha256:hash(candidateBytes)};
  return {directory,approval,candidateBytes,git,remote,root};
}
test("approved bytes reach remote as single-file child commit",t=>{
  const f=fixture(t); const result=commitApprovedSnapshot(f);
  assert.equal(f.git(f.remote,"rev-parse","main"),result.commit);
  assert.equal(f.git(f.remote,"show",`main:${filename}`),f.candidateBytes.toString().trim());
  assert.equal(f.git(f.remote,"diff-tree","--no-commit-id","--name-only","-r","main"),filename);
});
test("dry run and tampered candidate cannot write",t=>{
  const f=fixture(t);
  assert.throws(()=>commitApprovedSnapshot({...f,approval:{...f.approval,decision:"DRY_RUN"}}));
  assert.throws(()=>commitApprovedSnapshot({...f,candidateBytes:Buffer.from("tampered")}));
  assert.equal(f.git(f.remote,"rev-parse","main"),f.approval.baseline_commit);
});
test("dirty checkout blocks publication",t=>{
  const f=fixture(t); fs.writeFileSync(path.join(f.directory,"unrelated"),"dirty");
  assert.throws(()=>commitApprovedSnapshot(f),/dirty/);
});
test("concurrent remote commit blocks publication",t=>{
  const f=fixture(t); const other=path.join(f.root,"other");
  f.git(f.root,"clone",f.remote,other); f.git(other,"config","user.name","Test"); f.git(other,"config","user.email","test@example.invalid");
  f.git(other,"commit","--allow-empty","-m","concurrent"); f.git(other,"push","origin","main");
  const current=f.git(f.remote,"rev-parse","main");
  assert.throws(()=>commitApprovedSnapshot(f),/Remote baseline changed/);
  assert.equal(f.git(f.remote,"rev-parse","main"),current);
});
```

Commit Message:

```text
AUTO.BETA.6B - Test conditional publication against isolated Git remotes
```

## Validation

Run `node --test test_commit_nfl_beta_publication.js` in an isolated checkout. Four tests passed locally using temporary bare Git repositories. Existing Snapshot Validation does not yet include this file. Workflow integration, trusted authorization handoff, Pages deployment and scheduled triggers remain pending. The helper requires a clean isolated checkout with origin pointing to the intended repository, configured Git identity and appropriate credentials. The explicit lease permits only the approved parent ref; no retry or rebase is performed. Do not invoke it with untrusted approval objects.
