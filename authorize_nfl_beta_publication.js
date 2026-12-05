"use strict";
const { createHash } = require("node:crypto");
const { evaluateRun } = require("./evaluate_nfl_beta_dry_run.js");
const { matchesPublishedBaseline } = require("./nfl_beta_publication_decision.js");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

// Pure authorization boundary; no filesystem, network or production writes.
function authorizePublication(input) {
  const block = code => ({decision:"BLOCK", eligible:false, code});
  try {
    if (input.branch !== "main" || input.enabled !== true ||
        input.initialized !== true || !["schedule", "workflow_dispatch"].includes(input.event))
      return block("PUBLICATION_NOT_AUTHORIZED");
    if (!Buffer.isBuffer(input.candidateBytes) || !Buffer.isBuffer(input.baselineBytes) ||
        !Buffer.isBuffer(input.currentBytes) || !/^[a-f0-9]{40}$/.test(input.baselineCommit) ||
        input.baselineCommit !== input.currentCommit ||
        !input.baselineBytes.equals(input.currentBytes)) return block("BASELINE_CHANGED");
    if (!Number.isFinite(input.now)) return block("INVALID_CLOCK");
    const candidate = JSON.parse(input.candidateBytes.toString("utf8"));
    const result = evaluateRun(candidate, input.baselineBytes, input.collection,
      input.roster, input.manifest, input.now);
    if (result.decision !== "DRY_RUN") return result;
    if (!matchesPublishedBaseline(result, input.currentBytes)) return block("BASELINE_CHANGED");
    return {decision:"PUBLISH", eligible:true, baseline_commit:input.baselineCommit,
      baseline_sha256:result.baseline_sha256, candidate_sha256:hash(input.candidateBytes)};
  } catch (error) { return block("INVALID_AUTHORIZATION_INPUT: " + error.message); }
}
module.exports = { authorizePublication };
