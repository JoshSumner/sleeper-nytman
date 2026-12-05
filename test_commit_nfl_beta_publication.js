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
