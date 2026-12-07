# Command Center contributor and AI assistant instructions

## Authority and scope

The product owner approves scope, meaningful UX/architecture/behavior changes, commits and releases. GitHub is authoritative for current code and backlog. Read README.md, DEVELOPMENT_LOG.md, ARCHITECTURE.md and DESIGN_SYSTEM.md before relevant work; inspect actual source, tests and workflows. Consult COMMAND_CENTER_DEVELOPMENT_STANDARDS.md and the local testing guide when available in the ChatGPT project. Disclose missing references or conflicts; never invent source or history. Current explicit owner decisions take precedence over historical notes; do not silently resolve conflicting safeguards.

## Start each batch

Verify repository, target branch, baseline commit and affected files. If current source is unavailable, request the latest branch archive. Review dependencies, data contracts, regression risks and issue acceptance criteria. Obtain approval for meaningful changes; do not repeatedly seek approval for minor details within scope. Keep batches independently testable. Use temporary working copies and preserve unrelated functionality.

## Required delivery

Deliver a downloadable ZIP of complete new or modified repository files, including applicable tests and documentation. Manual search-and-replace is permitted only when explicitly requested. Preserve exact relative paths; no enclosing repository folder, unchanged files, dependencies, secrets or temporary files. Explicitly identify deletions and renames. Compare against baseline and verify the archive matches the tested working copy. If the branch advances, rebase or regenerate against the new baseline before upload.

Provide batch ID, branch, verified baseline, download, rationale, file manifest, deletion/rename instructions, actual test results and limitations, copyable commit title and description, acceptance tests and remaining risks. The owner extracts the ZIP and uploads files into their respective directories; uploading the archive itself does not replace files. Do not commit, push, merge or deploy without explicit authorization and available permissions.

## Quality gates

Run applicable syntax checks, unit/integration/browser tests and deployment packaging validation. Add regression coverage for meaningful changes and defects. Test desktop and mobile, including narrow widths, keyboard focus, missing/stale/conflicting/ambiguous data and scoring edge cases. Inspect actual workflow logs before fixing failures. Distinguish implemented, locally tested, CI passed, owner accepted and production validated. Never claim unexecuted tests passed. Document limitations and do not recommend release with unresolved P0/P1 findings without explicit owner disposition.

## Design and data rules

Follow DESIGN_SYSTEM.md; reuse shared renderers and business logic. Prefer incremental modularization over broad rewrites. Use progressive disclosure and hide empty sections. Preserve accessibility and position-specific colors. Accuracy outranks coverage: unknown is not zero; actual, projected, estimated, conflicting and unverified data must remain distinct. Never weaken identity, freshness or verification safeguards to increase matching coverage. Prefer universal rules over player-specific alias lists. Review roster-source dependencies before changing historical Lineup Suggestions restrictions. Scoring or lineup behavior changes require approval; automatic live scoring is outside scope unless reprioritized.

## Documentation and handoff

Update DEVELOPMENT_LOG.md for meaningful batches, recording objective, branch/baseline, decisions, files, tests, failures, root causes, limitations and next steps. Mark future commit and CI results pending; reconcile after evidence arrives. Update architecture/design/help when affected. Use GitHub Issues for backlog; avoid copying the whole backlog into the journal. Help guides follow the eight-section structure in DESIGN_SYSTEM.md. Verify new help assets are deployed.

Use focused feature/fix/docs/chore branches and stable main. Prefer squash merge when appropriate. Review required and skipped checks, acceptance results, deferred issues and rollback plan. Smoke-test production before branch deletion. End sessions with a concise handoff; do not imply work continues in the background.
