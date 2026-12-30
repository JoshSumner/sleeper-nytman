# Command Center contributor and AI assistant instructions

## Authority and scope

The product owner approves scope, meaningful UX/architecture/behavior changes, commits and releases. GitHub is authoritative for current code and backlog. Read README.md, DEVELOPMENT_LOG.md, ARCHITECTURE.md and DESIGN_SYSTEM.md before relevant work; inspect actual source, tests and workflows. Consult [COMMAND_CENTER_DEVELOPMENT_STANDARDS.md](COMMAND_CENTER_DEVELOPMENT_STANDARDS.md) in the repository root for detailed operating standards and [LOCAL_TESTING.md](LOCAL_TESTING.md) for setup and test commands. Disclose missing references or conflicts; never invent source or history. Current explicit owner decisions take precedence over historical notes; do not silently resolve conflicting safeguards.

## Start each batch

Update `main` and create a focused branch from it. Verify repository, baseline commit and affected files. Review dependencies, data contracts, regression risks and issue acceptance criteria. Obtain approval for meaningful changes; do not repeatedly seek approval for minor details within scope. Keep batches independently testable. Preserve unrelated functionality and any uncommitted owner work.

## Required delivery

Deliver changes as a branch and pull request. Provide a ZIP only when the owner asks for one.

1. Edit on the branch and leave changes uncommitted while the owner reviews and tries them locally.
2. Report the change summary, actual test results, limitations and how to try it.
3. Commit, push and open the pull request only when the owner says so. "Open the PR" authorizes all three for that batch, including follow-up commits that fix its CI failures or address review within the approved scope.
4. Report CI results from the actual run.
5. The owner merges. Merging to `main` deploys the live site, so never merge, deploy or push to `main` without explicit authorization.

Keep pull request descriptions short: what changed, why, tests run, risks and how to try it. Call out deletions and renames. Never commit secrets, dependencies or temporary files. If `main` advances in files the branch touches, update the branch and retest.

## Quality gates

Run applicable syntax checks, unit/integration/browser tests and deployment packaging validation. Add regression coverage for meaningful changes and defects. Test desktop and mobile, including narrow widths, keyboard focus, missing/stale/conflicting/ambiguous data and scoring edge cases. Inspect actual workflow logs before fixing failures. Distinguish implemented, locally tested, CI passed, owner accepted and production validated. Never claim unexecuted tests passed. Document limitations and do not recommend release with unresolved P0/P1 findings without explicit owner disposition.

## Design and data rules

Follow DESIGN_SYSTEM.md; reuse shared renderers and business logic. Prefer incremental modularization over broad rewrites. Use progressive disclosure and hide empty sections. Preserve accessibility and position-specific colors. Accuracy outranks coverage: unknown is not zero; actual, projected, estimated, conflicting and unverified data must remain distinct. Never weaken identity, freshness or verification safeguards to increase matching coverage. Prefer universal rules over player-specific alias lists. Review roster-source dependencies before changing historical Lineup Suggestions restrictions. Scoring or lineup behavior changes require approval; automatic live scoring is outside scope unless reprioritized.

## Version number

`version.js` holds the version of the site as season.feature.fix (1 = the 2026 season, 2 = 2027). Every pull request that changes the served site raises it by one step and adds a line at the top of the table in `VERSIONS.md`: the middle number for something new to see or do, the last number for a fix or refinement. Tests, documents and data alone need no new version. `check_version.js` checks this on every pull request. The first release for a new season raises the first number.

## Documentation and handoff

Update DEVELOPMENT_LOG.md for meaningful batches, recording objective, branch/baseline, decisions, files, tests, failures, root causes, limitations and next steps. Mark future commit and CI results pending; reconcile after evidence arrives. Update architecture/design/help when affected. Use GitHub Issues for backlog; avoid copying the whole backlog into the journal. Help has short picture guides (`help/`) and one full reference (`HELP_REFERENCE.md`); keep both current and follow DESIGN_SYSTEM.md, "Help guides". Verify new help assets are deployed.

Use focused feature/fix/docs/chore branches and stable main. Prefer squash merge when appropriate. Review required and skipped checks, acceptance results, deferred issues and rollback plan. Smoke-test production before branch deletion. End sessions with a concise handoff; do not imply work continues in the background.
