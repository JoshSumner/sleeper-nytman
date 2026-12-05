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
  const committedBytes = execFileSync("git", ["show", `HEAD:${filename}`], {
    cwd: directory,
    maxBuffer: 64 * 1024 * 1024
  });
  if (hash(committedBytes) !== approval.candidate_sha256) throw new Error("Committed bytes differ from approval");
  if (git("diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD") !== filename) throw new Error("Unexpected committed changes");
  // Explicit lease makes the remote ref comparison atomic, including a concurrent rewind.
  git("push", `--force-with-lease=refs/heads/main:${approval.baseline_commit}`, "origin", "HEAD:refs/heads/main");
  return { commit, candidate_sha256: approval.candidate_sha256 };
}
module.exports = { commitApprovedSnapshot };
