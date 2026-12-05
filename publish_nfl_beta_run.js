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
