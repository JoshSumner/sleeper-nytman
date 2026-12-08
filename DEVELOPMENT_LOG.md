# Command Center development journal

## Current handoff — 2026-12-07

Documentation initialization (DOCS.1). Last inspected source: feature/injury-report-names archive with commit `cffdcfd698166afd1c204c1a5327b9fdf6327750`. Subsequent QA changes and successful workflows were reported by the owner; PR [#68](https://github.com/JoshSumner/sleeper-nytman/pull/68) was shown open, with latest visible commit `54405ae`, six successful checks, three skipped checks and no merge conflicts. Squash merge was recommended. Actual merge commit, deployment and production smoke test are not established by available evidence. Verify main before applying future changes. No application changes or new regression runs were performed for DOCS.1.

## Reconstructed milestones

Historical entries are summaries, not a complete commit-by-commit history. Dates refer to recorded sessions/audits; archive commits identify source snapshots, not necessarily the commit introducing a feature.

### 2026-12-04 — Testing-branch readiness audit

The supplied audit of `injury-report-testing` recorded baseline `2ccb2ace3f6371a2ff1ee6f3c12ade62b5d11f23` and then-main `b906142cb8b72bdb3a3a07eb1c17868ce2cf189e`. Existing Sleeper schedule migration, reporting calendars, recovery, preservation and verification foundations were identified. The audit reported 548 JavaScript and 536 Python tests passing on the testing branch and patched candidate; browser execution and production activation were outstanding. Preserve distinction between transparent beta publication and fully verified autonomous publication. Do not rebuild completed schedule foundations without checking current code.

### 2026-12-06 — Injury matching and expanded practice reports

MATCH.1–9: approved universal suffix/initial normalization, unique surname/team/position association and conservative spelling similarity. No manually maintained alias dictionary. Designation agreement provides corroboration; source identity and practice verification remain separate. Expose assumptions and source names. Publication diagnostics and reconciliation were developed; inspect current workflow gates before assuming live activation.

EXP.1 and EXP.1A–D: expanded Player Exposure practice reports, conditional visibility, compact weekday/date layout and transparent 28px source logos. Pittman reports with and without Jr. had the same matched ID and agreeing Foot/LP/FP evidence; adapter treated multiple records as conflicts. Reconciliation now distinguishes agreement from genuine disagreement. A missing `days` container and duplicate unavailable-message assignment were found after manual edits; corrected and visually retested. Owner screenshots showed Pittman Foot, unknown Wednesday, LP Thursday, FP Friday; Knight Back/DNP across three days; Milton's empty section hidden; Mitchell Knee/DNP/LP/FP. Source association details showed Pittman name variants and Bam/Zonovan Knight. Beta labels remained.

### 2026-12-06 — Trading cards and scoring charts

EXP.2/2A/2B: Concept B approved. PNG headshot URL returned 403 in owner browser; JPG worked. Browser Canvas pixel-access diagnostic passed for the tested image. Implemented edge-connected background removal, bounded session cache and fallback. A malformed `});.src` fragment from manual replacement caused syntax failures; corrected. Owner screenshots showed transparent portraits across several players. EXP.2B.4 enlarged portraits, layered jersey number without # and subtle team logo, and placed names over lower jersey rather than face. Updated RB, WR and QB cards visually accepted.

EXP.4/4A: replaced line chart with solid actual and striped projected bars, one-decimal outside-end labels, dashed average and actual-only summary statistics. Responsive width improved label spacing. Owner screenshots showed accepted mobile appearance. Preserve negative, zero and missing-score semantics. Current-week projections can remain after a game finishes; automatic live scoring was explicitly excluded.

### 2026-12-06 — Release audit and P1 corrections

Archive baseline `cffdcfd698166afd1c204c1a5327b9fdf6327750` contains the above UI changes. Conversation audit reported 694 JavaScript and 562 Python tests passing (1,256 total); these historical counts were not rerun during documentation initialization. Week 13 staging audit reported 370 matched of 373 records, zero ambiguous, all production-ineligible. Matching is not verification.

P1 QA.01: missing Monday Night Miracles help page in Pages allowlist. P1 QA.02: dedicated browser regression coverage for exposure, images, practice reconciliation and chart edge cases. Owner approved P1-only corrections. First workflow failed on malformed packaging line; browser tests were reported as 91 passed and one packaging failure. After correction, owner reported all workflows passed. PR #68 screenshot corroborates latest aggregate checks, not individual test counts. Verify final main source and deployment; do not assume production release occurred.

## Deferred backlog (P2/P3)

Owner deferred the following from PR #68. A consolidated GitHub issue was drafted; issue creation/number is not verified. Use GitHub Issues as the authoritative tracker.

| ID | Priority | Work |
|---|---|---|
| QA.03 | P2 | Explain weekly projection-to-actual transition; no live scoring expansion |
| QA.04 | P2 | Investigate three unmatched records without weakening identity safeguards |
| QA.05 | P2 | Broader headshot foreground/edge quality testing |
| QA.06 | P2 | Chart and trading-card accessibility, touch and narrow viewport validation |
| QA.07 | P2 | Cache, image processing, chart resize and resource performance |
| QA.08 | P2 | Dedicated Player Exposure help guide and packaging |
| QA.09 | P3 | Remove confirmed unused legacy line-chart code only |

## Lessons to retain

- Complete replacement ZIPs supersede manual search/replace as the default; partial replacement boundaries repeatedly caused malformed code.
- Syntax/unit tests cannot detect every browser rendering failure. Add deterministic browser regression tests alongside fixes.
- Multiple agreeing sources are corroboration, not conflict; ambiguity must remain explicit.
- Test external image URLs and CORS in the actual browser; do not assume file extension or transparency.
- Verify local folder, cache and snapshot period before diagnosing a regression.
- Help pages must be included in production packaging; a file existing in GitHub is insufficient.

## Entry template for future batches

### YYYY-MM-DD — Batch ID / issue / objective

- Branch and verified baseline:
- Approved scope and rationale:
- Implementation and changed paths:
- Data/architecture/design safeguards:
- Tests executed and results (include failures/skips):
- Failed experiments, root causes and fixes:
- Delivered ZIP / commit title:
- Commit ID and CI: pending until verified
- Owner acceptance and production status:
- Deferred work / risks / next step:

Append meaningful milestones; reconcile pending outcomes without rewriting historical facts. Link issues and commits when verified.

### 2026-12-07 — MNM.1 shared exposure cards

- Branch `feature/monday-gameday`; archive baseline `4f85327272b232ba3efe266959c420c5ea5849ad` (ZIP comment, integrity verified; live HEAD and issues not checked).
- Approved shared GameDay/Monday renderer and CSS, position/status badges, combined-start ranking with alphabetical ties. Existing matchup scoring and injury validation remain unchanged. Monday uses existing weekly PPR cache and starter assignments only; no new live scoring or bench collection.
- Changed application entry points, GameDay adapter and sorting, Monday adapter and sorting, Pages allowlist, shared assets, tests and help/design/architecture/README.
- Actual checks: 707/707 non-browser JS tests, 562/562 Python tests, all root JS syntax checks, Pages packaging and asset-byte regression passed. Browser tests added at 320/1440px; Playwright dependency unavailable and attempted CLI timed out. Browser/owner acceptance remains pending.
- Commit title: `MNM.1 Share GameDay exposure cards with Monday Night Miracles`. Commit, CI, merge and deployment pending; MNM.2–4 deferred.

### 2026-12-07 — MNM.1A loading and acceptance corrections

- Branch `feature/monday-gameday`, archive baseline `c28acfe957e041d16367a7ba12849d1356bad4c8`; ZIP integrity verified, live HEAD/issues not checked. Owner reported MNM.1 workflows passed and local screenshots confirmed shared badges and practice display, but initial Monday results were empty until manual refresh. Approved design handoff governs scope.
- Source-confirmed race: initial league render precedes player directory retrieval; Monday starter lookup can return no team and cache an empty result. Guard retrieval on directory readiness, trigger on expansion, deduplicate, invalidate on account reset, preserve prior results on failed refresh and retry after superseded current-week request. Remove placeholder; optional Refresh Scores, independent Players to Watch disclosure and corrected badge placement. Restore help updates. No scoring or matchup card redesign.
- Tests: 708/708 non-browser JS, 562/562 Python, root JS syntax and production asset byte checks passed. Added browser regression for directory readiness, expansion, duplicate requests and failed refresh retention; Playwright unavailable, not executed. Packaging check initially used an existing destination and was rerun with a new child directory successfully. Local live acceptance and CI pending.
- Delivery `MNM.1A-complete-files.zip`; commit title `MNM.1A Fix Monday loading and exposure acceptance gaps`. No commit/deploy. MNM.2 scoring, MNM.3 branded cards/watchlist and MNM.4 release validation deferred.

### 2026-12-07 — MNM.2 + MNM.3 combined candidate

- Branch `feature/monday-gameday`, verified uploaded archive baseline `df4caeaa4649ea6694d7bd36422b27bbeb211373`; live HEAD/Issues not checked. Owner accepted MNM.1A and approved combined scoring + matchup presentation delivery.
- Added `monday_matchup_view.js`, `monday_matchup.css`, optimized supplied logo `scc-mnm-logo.webp` and focused regression tests. Integrated nullable authoritative matchup totals, league-specific Monday points, existing validated schedule enrichment, pregame-only PPR projections, dynamic challenge, fixed margin bar, standings, branded responsive cards and keyed watchlist. Preserve initial ordering and section across refresh/reload, append new contenders, keep failed leagues' last good values where available. No automatic live polling or new data provider.
- Reuse existing shared position badges and player exposure. Extend Monday availability into Tuesday morning and while a validated Monday game is unfinished on Tuesday. Tests update availability expectations.
- Actual validation: 720/720 non-browser JavaScript tests and 562/562 Python tests passed; all root JS syntax checks passed. New browser tests at 320, 390 and 1440 px added. Node Playwright package unavailable; attempted Python Playwright with system Chromium, but browser navigation was blocked by environment administrator policy. Browser CI and owner acceptance remain pending.
- Delivery `MNM.2-MNM.3-complete-files.zip`; commit title `MNM.2-3 Implement branded Monday matchup cards and scoring`. No commit, merge, or deployment performed. MNM.4 release readiness remains outstanding.
