# Command Center architecture

## Baseline and boundaries

This reference was reconciled against the supplied `feature/lineup-ui-enhancements` archive recorded at commit `1dfff7093189e58f603856271a63f76a77a1936b` (ZIP comment, December 12, 2026). The archive is the verified source baseline for ENH.2C; live GitHub HEAD and repository Issues were not independently accessible. Update this document when contracts or architecture change.

## League-specific projected scoring

The current-week NFL schedule and projection maps are account-independent shared data. `refreshCurrentWeek()` owns their freshness lifecycle and clears/rebuilds them when a refresh starts; `resetDashboard()` must not clear them when a Sleeper account is loaded or reset. League loading happens after the initial current-week refresh, so clearing these maps during the account reset left `currentDataReady` true while removing all projection component stats. The league-scoring adapter then correctly returned unavailable for every player. A browser regression verifies the maps and league-scored values survive `resetDashboard()`.

The current-week projections request retains two separate values per player: the provider’s `pts_ppr` headline (`currentProjections`) for existing PPR-based features, and the projected component-stat object (`currentProjectionStats`) for league-specific recommendation scoring. `nfl_league_projections.js` adapts component stats plus the selected league’s `scoring_settings` through `MondayNightScoring.scorePlayer` in projection mode. `scoreLeagueProjection()` returns a numeric score only for two statuses. `complete`: every configured rule was scored from projected components. `baseline` (`estimated: true`): the score is a labeled estimate because only rare events Sleeper does not project were left out (tight-end or wide-receiver rushing, 40+ yard touchdown bonuses, special-teams touchdowns) or the league's first-down scoring was replaced. Owner-approved rules for baseline scoring: in a league that scores first downs (`rec_fd`, `rush_fd` or `pass_fd`), first downs are ignored and receptions score 1 point; all other league rules still apply. Pass incompletions (`pass_inc`) are derived exactly from projected `pass_att - pass_cmp` when Sleeper omits them and both values exist. `incomplete` (a core projected stat or an unrecognized scoring rule is missing), `unavailable` and `unsupported` statuses carry `points: null`. The module never falls back to `pts_ppr` and never converts missing data to zero. `app.js` exposes `leagueProjectionResult()`, `projectedPoints()` (finite for `complete` and `baseline` only), `projectionIsEstimate()` and `estimateTag()`; Points suggestions record `outgoingEstimated`/`incomingEstimated` so cards can show an `(est.)` label. The unchanged +2.5 threshold and Thursday optional-alternative floor are applied to league-scored points, estimated or not. The shared `monday_night_scoring.js` calculator is unchanged.

QB/RB/WR/TE are the initial supported positions. Missing league settings, missing component fields required by configured scoring rules, or unsupported configured bonuses make that player’s league-specific comparison unavailable; coverage diagnostics then report incomplete scoring rather than treating missing data as zero. K and DEF/IDP projections are not currently supported by this calculation path. PPR charts, headline values and Auto-Sub calculations remain on their prior PPR contracts. The scoring adapter is loaded after `monday_night_scoring.js` and before `app.js`. Unit tests run in the Command Center Browser workflow.
Availability and point-comparison coverage are independent. An OUT/IR/doubtful/bye or empty starting slot can still receive a required availability recommendation when a bench player has verified Sleeper identity, NFL team, upcoming kickoff and positional eligibility, even if that candidate’s league-scored projection is unavailable or zero. The suggestion states when its score is unavailable; an unscored candidate is not ranked against candidates with known scores. Zero remains an actual zero, not missing. This path does not create a Points improvement. Ordinary Points swaps and zero-projection comparisons still require complete league-scored values. FLEX kickoff-order suggestions continue to use verified eligibility and kickoff data, not a substitute PPR estimate. Missing starter/replacement scoring contributes limited projection coverage, not a critical roster-data failure. Thursday review follows the same distinction; unknown identity, kickoff, schedule or roster data that prevents an availability decision remains critical. An explicit empty starting slot remains an actionable unresolved Alert even if `myRoster.players` is an empty array: the existence of the slot is established by the valid `starters` array and league `roster_positions`, not by requiring a non-empty player list. The suggestion renderer must not discard that league solely because there are no rostered players when an explicit empty starter is present. A zero-player roster without an explicit empty starter remains excluded. A replacement is suggested only when a verified eligible player exists; otherwise the visible card explains that no qualifying bench replacement was identified.

Official practice-report affected-league lists show 🪓 instead of a numeric standing for Chopped leagues; this is a presentation label only and does not alter the shared Chopped priority or standings calculations.

## Components

| Area | Repository paths | Responsibility |
|---|---|---|
| Main browser application | `index.html`, `app.js` | Dashboard markup/styles, orchestration, data loading, filters, lineup and exposure views |
| Game Day | `gameday.html`, `gameday.js`, `gameday.css`, `nfl_gameday_*.js` | Game Day presentation and game/starter/channel helpers |
| Auto-subs | `nfl_auto_sub*.js` | Timing, schedule, optimizer, preview and recommendations |
| Monday Night Miracles | `monday_night_miracles.js`, `monday_night_needle.js`, `monday_night_scoring.js` | Matchup analysis and scoring helpers |
| League-specific lineup projections | `nfl_league_projections.js`, `monday_night_scoring.js`, `app.js` | Re-score projected player stat components with each Sleeper league’s `scoring_settings` for Points-based lineup and Thursday recommendations |
| Injury collection | `collect_nfl_injuries.py`, `injury_*parser.py`, `injury_report_extractor.py`, `nfl_injury_source_retrieval.py` | Retrieve and parse official team evidence |
| Schedule and period | `nfl_sleeper_schedule_*.py`, `nfl_sleeper_schedule_*.js`, `nfl_sleeper_weekly_schedule.js`, `nfl_schedule.py`, `nfl_report_period.js`, `nfl_reporting_calendar.py` | Schedule validation, identity, reporting period and calendar |
| Injury identity and verification | `nfl_injury_matching.js`, `nfl_positive_verification.py`, `nfl_injury_report_verification.py`, `nfl_report_evidence_validation.py` | Player association and evidence verification |
| Staging and publication | `build_nfl_injury_staging.js`, `nfl_staging_*.js`, `nfl_beta_publication_decision.js`, `authorize_nfl_beta_publication.js`, `commit_nfl_beta_publication.js` | Snapshot construction, preservation, eligibility and controlled publication |
| Browser practice adapters | `nfl_practice_adapter.js`, `nfl_staging_practice_adapter.js` | Translate snapshot evidence into UI states |
| Deployment | `prepare_command_center_pages.js`, `.github/workflows/deploy-command-center.yml` | Allowlisted public asset packaging and Pages deployment |
| Help and tests | `help/`, `test_*.js`, `test_*.py`, `playwright.config.js` | User guidance and automated verification |

## Data flow

```mermaid
flowchart TD
  S[Sleeper APIs] --> A[Browser app]
  S --> C[Schedule collection and validation]
  N[Official NFL team reports] --> P[Python collection and parsing]
  C --> B[Staging builder and reporting calendar]
  P --> B
  B --> M[Identity matching and preservation]
  M --> V[Snapshot validation and publication gates]
  V --> J[Staging JSON]
  J --> D[Browser practice adapter]
  D --> A
  K[Combined injury JSON] --> A
  I[Sleeper CDN images] --> A
  A --> U[Dashboard and expanded player details]
```

Conceptual flow, not a claim that every gate is fully automated or that every arrow is a direct function call.

## External data contracts

- Sleeper league/player data: `https://api.sleeper.app/v1`; player IDs are the identity key, not display names. Missing jersey numbers are omitted. Inspect roster-source selection before modifying historical behavior.
- Scoring and projections: `https://api.sleeper.com/stats/nfl` and `https://api.sleeper.com/projections/nfl`. The existing exposure chart separates completed weeks from current/future projections; individual game finality does not necessarily change the chart immediately. Statistics use actual games only; null is not zero.
- Schedule: Sleeper schedule helpers validate team coverage, reporting period and game identity. Do not infer bye from missing or unverified schedule data.
- Official injury evidence: retain source URL, publishing team, reporting period/date, participation, injury description and identity evidence when available. `nfl_injuries_staging.json` is beta evidence; `nfl_injuries_combined.json` is the separate combined snapshot. Do not overwrite one with the other for local testing.
- Images: `https://sleepercdn.com/content/nfl/players/{id}.jpg` and `https://sleepercdn.com/images/team_logos/nfl/{team}.png`. Image availability and CORS are external dependencies; fail gracefully.

## Matching and verification

`nfl_injury_matching.js` normalizes case, punctuation, initials and suffixes (Jr, Sr, II–V). Matching is constrained by team and position. Candidate priority is exact, normalized, optional unique surname, then optional spelling similarity (threshold 0.9 using restricted Damerau-Levenshtein). Multiple candidates are not accepted. Inspect caller options and staging builder before changing the policy. Designation agreement is corroborating evidence, not proof of identity. Show differing report names and assumptions. Reconcile agreeing observations for the same matched player and date; preserve genuine disagreement and unknown days. Matching coverage is not verification coverage.

`app.js` has `NFL_INJURY_BETA_ENABLED = true` in the inspected archive; local hosts require `injuryPreview=1` for staging mode. Keep beta labels and snapshot validation. Do not equate beta eligibility with production-verified injury evidence. The December 4 audit documents the positive-verification foundation and remaining autonomous publication work; confirm current gates before changing them.

## Player Exposure

Shared desktop/mobile renderers in `app.js` create the expanded profile, practice section and SVG chart. The headshot processor samples light neutral corners, flood-fills similar edge-connected pixels and returns a transparent PNG data URL; processing is capped at 350px, cached by URL in a 64-entry in-memory map, and falls back to the original JPG. This is not AI segmentation; light clothing touching edges can be affected. Missing images must not break the card. The responsive chart uses a ResizeObserver, a 240–640 drawing-width range, 180px height and 17 weekly slots. Preserve scoring calculations when changing presentation.

### GameDay and Monday Players to Watch (MNM.1)

`nfl_player_exposure.js` and `player_exposure.css` share collapsed and expanded cards across GameDay and Monday Night Miracles. Each caller supplies player identity, own/opponent/bench assignment arrays, nullable full-PPR points, designation and current-period adapter output. Monday adapts existing matchup appearances without changing matchup calculations; it uses the existing weekly PPR cache and does not infer bench exposure. GameDay retains its coverage and stale-assignment indicators. Both sort combined starts descending, then name and ID. Existing validated snapshot loaders remain authoritative. Native details preserve expansion across same-view repaint.

### Portfolio league priority (ENH.1)

`NFL_PlayerExposure.compareLeaguePriority` is the shared deterministic league comparator. It places a Chopped roster first unless the shared `isEliminatedChoppedRoster` rule explicitly identifies a positive integer elimination value; missing/zero elimination values therefore remain active. It then orders by a validated current place (ascending), winning percentage (descending), league name and ID. Lineup Suggestion league cards use the same comparator rather than sorting leagues by the number or category of suggestions. Missing standings do not become a fabricated rank; known winning percentage is used after ranked leagues. The dashboard's `leaguePriorityData` derives the current place from the existing `leagueRanks` standings logic only when every roster has a usable W-L-T record. Player Exposure assignment rows first group by lineup status (Starting, Bench/Not Starting, IR, Taxi), then apply the shared league comparator. Regular-league personal records are appended inline after the league name with the existing six-tier portfolio colors; Chopped and unavailable records remain omitted under the existing record contract.

Lineup Alerts uses that same comparator for affected leagues in By Player and for league-card order in By League. It replaces the previous alphabetical/count-first ordering without changing player severity or the order of players within each league card. Lineup Suggestions display ordering is availability, Points, Flex, then Questionable; Thursday-dependent recommendation sequences retain engine order because their dependencies must not be reordered.

## Testing and deployment

From repository root, use applicable workflow commands, including:

```sh
node --check app.js
node --test $(ls test_*.js | grep -v '^test_command_center_browser.js$')
python -m unittest discover -p 'test_*.py'
npx playwright test --config=playwright.config.js
```

Browser workflow uses Node 22, Python 3.11 and Playwright 1.51.1 in the inspected archive. Check current workflow for dependencies. Test packaging with `node prepare_command_center_pages.js <new-empty-destination-path>` (destination must not exist). The packager copies explicit public assets and script references from entry HTML. New help pages need allowlist coverage. The Pages workflow checks the requested commit against current main and is gated by `NFL_PAGES_DEPLOY_ENABLED`. Never publish secrets or raw private evidence. Inspect current workflow settings rather than assuming deployment or scheduled publication is enabled.

## Evolution principles

Extract reusable modules incrementally when practical; avoid rewriting app.js wholesale. Keep data retrieval, validation, business rules and rendering separable. Document new contracts, failure states, cache lifecycle and feature flags. Use deterministic fixtures for external data and browser tests. Treat the development log and GitHub Issues as complementary, not substitutes for source inspection.

### MNM.1A loading readiness

Monday matchup retrieval requires a loaded account, player directory, current-week data and verified schedule. The player directory is loaded after the initial league render, so starting earlier can incorrectly classify all starters as absent. Dashboard readiness renders and first expansion both invoke the guarded loader; in-flight and successful same-account/week requests are deduplicated. Account reset invalidates requests and clears results. Failed refreshes retain same-period results and show a stale warning; manual Refresh Scores invalidates the weekly PPR cache. No automatic live polling is introduced.

### MNM.2–3 matchup scoring and watchlist

`monday_matchup_view.js` derives display models from existing `monday_night_miracles.js` matchup totals and per-player league-specific `players_points`, and never adds Monday starter scores to totals. Missing scores remain nullable; sum available starter points and mark partial totals. Pregame projection margins use existing generic full-PPR estimates (not league-adjusted probabilities), and are hidden after play starts. Schedule game progress comes from the existing validated weekly adapter enrichment; the Monday loader fetches that schedule on manual refresh. Multiple games retain per-player state and clock; absent clock is explicitly unavailable. Monday loading can proceed with a verified schedule even if projections are unavailable.

The view ranks initial candidates by 60/30/10 weighted competitiveness, relative league standing and winning percentage, renormalizing available factors. Watch: absolute margin <=20; Long Shots: <=40 or at least two active trailing-side players for larger margins; omit a trailing user with no active starters and deficit >3 on initial selection. These are deterministic heuristics, not probabilities. Existing tracked entries retain their section and order, and new contenders append. A local-storage record stores only stable matchup IDs, player IDs and section/order, scoped to username/season/week; no score or roster contents are stored. Storage failure falls back to memory. Same-session failed league refreshes retain prior values with stale labels, and successful leagues can update independently. Missing tracked entries remain placeholders on reload until data returns. All-failure refresh preserves prior display and warning. Keyed matchup cards preserve the native details control and its focus. Manual refresh only; no automatic live-score polling. The Tuesday 6 AM Central cutoff extends for a validated Monday game still scheduled or live on Tuesday.

### Browser schedule status reconciliation (SCHED.HOTFIX.1)

Dashboard and GameDay use the shared `loadBrowserWeeklySchedule` helper in `nfl_sleeper_weekly_schedule.js`. Both no-store endpoint requests are repeated on status-only mismatches, at most three attempts with one- and two-second delays. If disagreement persists, browser-only recovery accepts a fully validated weekly `LIVE` state when the season says `SCHEDULED`, a weekly `FINAL` when the season says `LIVE`, or equivalent live aliases, only at or after verified kickoff. Weekly metadata flags must independently agree; other validation failures and backward, skipped, unknown or canceled states fail closed. Recovery is recorded in `diagnostics.reconciled_statuses` and indicated in the browser refresh status. No game identity, period, matchup, date, kickoff, bye coverage or weekly state flags are relaxed. No lock/recommendation logic changes. Backend collection, publication and dry-run callers retain strict status equality and their existing retry policy. Existing same-week GameDay stale retention and dashboard unavailable behavior remain unchanged.


Full Lineups uses the same weekly matchup starters arrays and players_points as Monday analysis, aligned by configured non-bench roster slot index. Missing slots or points remain unavailable; totals are authoritative matchup totals. No new requests or scoring calculations.

### Lineup alert grouping
League View groups existing category assignments by league ID, including empty slots, without new roster requests. Shared teamRecord and practice-card renderer preserve standings and source-gated trend logic. Counts are distinct league IDs; refresh reuses existing snapshot lifecycle.

### Thursday suggestions (UI-PLUS.2)
The dashboard builds current-week recommendations once per render and filters the same objects by involved player IDs and verified upcoming Thursday kickoffs (Eastern time), including required replacement prerequisites. The focused view shares the league renderer, omits unrelated bench monitoring and empty groups, and retains Thursday-specific coverage warnings. Local Tuesday–Thursday visibility and kickoff boundaries are checked every minute and on visibility return without new data requests. Flex optimization requires a kickoff gap strictly greater than 60 minutes before modifying simulated slots.

### UI-PLUS.HOTFIX.1 — FLEX candidate matching
Enumerate all eligible fixed/FLEX pairs after availability and points processing, retaining the existing upcoming, high-alert, changed-slot, positional and greater-than-60-minute guards. Deterministic bipartite augmenting paths match verified Thursday starters first, then earlier kickoffs, with player-ID ties and larger-gap candidate preference. Matching maximizes compatible swap count while retaining matched higher-priority starters; it does not globally maximize summed kickoff gaps. Each slot is used at most once. HOTFIX.2 permits a changed slot only when an actual incoming replacement is recorded and the FLEX candidate is Thursday-critical. A safe fixed-slot points replacement can be retargeted to FLEX after swapping original starters, deferring unrelated later-game work; otherwise required replacements are included in the Thursday view and displayed in engine execution order. Unresolved changed slots remain blocked. This is dependency-aware incremental optimization, not a global roster solver. Optional `?flexDiagnostics=1` logs candidate decisions locally in the console; no new requests or persistence.

## Current roster retrieval health and empty-league classification

Current-roster load health is based on whether each selected Sleeper league roster request returned a valid roster array, not on whether the user currently has a populated roster in that league. Successfully retrieved league data with no matching user roster, `players: null`, or an empty `players` array is a loaded but empty/non-usable league entry and must not produce the `Current Rosters Partially Loaded` warning. Actual request or invalid-response failures remain unavailable and continue to drive partial/unavailable retrieval status.

`roster_availability.js` owns the shared classification. The existing Exclude empty leagues control uses the user's current roster entry: no matching roster, non-array `players`, or zero players is empty for portfolio filtering. This intentionally covers pre-draft/vacant league membership and in-season formats such as Guillotine where Sleeper can retain starters while returning `players: null`. Roster-dependent features continue to require their existing usable roster contracts; this classification does not infer players, scores, eligibility, or lineup state from missing data.

### Dashboard appearance preference (THEME.1)

`theme.js` applies `data-theme` before dashboard styles render, using validated `scc.theme` local storage or the system color scheme. Storage failures do not block the current session. `theme.css` defines light overrides; existing dark values are CSS fallbacks. The selector changes presentation only, without invoking data retrieval or rendering logic. Public packaging includes the original JPEG and theme assets. Standalone pages do not consume the preference in this batch.

### Account-scoped Bears appearance (ICEMAN.1)

`app.js` notifies `SCCTheme.setLoadedAccount` only when the current username request completes successfully: a valid user and league array, plus at least one successful roster response when leagues exist. A valid empty league list is accepted; all-roster failure, failed lookup and stale requests cannot unlock the override. The dashboard reset path clears it, including on username edits, reloads and new account loads. `theme.js` matches the approved username case-insensitively and starts that session in standard dark mode. The former light control becomes the Chicago Bears option using `https://sleepercdn.com/images/team_logos/nfl/chi.png`, with a CHI fallback. The special selection is intentionally session-only and does not overwrite `scc.theme`; other accounts retain existing preference/system behavior. This is cosmetic personalization, not authentication or authorization.

`iceman.js` and `iceman.css` implement the approved V2 overlay independently of dashboard data. The animated WebP and static PNG assets are public allowlisted files; ICEMAN.2 retouches only visible nail areas while preserving the original 316 × 319 canvas, ten 130 ms animation frames, infinite loop and transparency. The player asset is preloaded only for the qualifying account. The first dark-to-Bears transition applies the palette and starts the eight-second overlay; clicking the already selected option does nothing. Nightman returns to standard dark; re-entering Bears replays. Cleanup restores prior scroll lock, focus and inert states and cancels timers, listeners and canvas animation. Skip/Escape, visibility loss, page exit and motion changes stop it. Reduced motion shows the still with a two-second fade. Missing remote logo or player image degrades gracefully. No scoring, data, roster, lineup, injury or standalone GameDay behavior changes. Packaging includes the overlay script, stylesheet and two assets.

### UI-IMPROVE.1 — alert presentation and commissioner indicators

Both alert grouping views reuse the same position and outlined status classes, with opponent/kickoff context derived from the existing current schedule; unavailable and confirmed bye states remain distinct. Compact League View practice cards retain three participation boxes, a text-glyph trend indicator (including ⇄ for mixed), and a separate game line. A shared beta disclosure and By Player Report details retain evidence limitations; redundant candidate labels are removed, without changing verification, publication or trend rules. Team logos reuse the existing Sleeper CDN URL convention, lazy image loading and browser caching; no additional player-data API request. Missing logos fall back to text.

Expanded Portfolio Summary retrieves `/v1/league/{league_id}/users` only for currently displayed ranked leagues not cached for the loaded account. A matching `user_id` and explicit boolean `is_owner` establishes commissioner status; missing/failed responses are unknown, not negative. Four concurrent workers, account-generation/cache isolation and in-memory caching limit repeated retrieval. Existing Monday users responses can populate the role cache. Reset/reload clears the cache; the indicator and conditional legend are presentation only. No roster, scoring or recommendation changes.


### UI-IMPROVE.2 — alert presentation refinement

Alert identity reuses the existing lazy Sleeper CDN team-logo helper in both requested grouping views, with abbreviation fallback and no new player-data API requests. Opponent and kickoff are derived from the unchanged alert schedule context and rendered beside the player's identity (beneath the name). The shared compact renderer places matchup beside identity and existing trend labels, symbols and semantic tones after the practice boxes in a second row (ALERTS.UI.1); the historical snapshot view maps its existing trend type to the matching symbol without changing its adapter. Missing injury descriptions use a dash only in compact presentation; explicit conflicting or unavailable-period descriptions remain visible. The Q abbreviation is presentation-only and scoped to Questionable / Review in League View; full designation remains accessible. No change to alert membership, section totals, commissioner caching, practice calculation, evidence validation, roster or recommendation behavior.

### GRIDDY.1 — account-scoped Vikings appearance

The existing successful-load/reset contract in app.js is unchanged. theme.js maps normalized usernames to a team configuration: formrfrogtownr to Bears; nytman, weezul93, codeinedreamer, wheresbaldo69 and skol33 to Vikings. Both start in Nightman and retain the ordinary saved preference. Team changes cancel both celebration engines. Vikings uses Sleeper CDN min.png with MIN fallback. griddy.js and griddy.css use the approved V4 20-frame atlas (100 ms per frame), right-to-left eight-second travel and the original LockChime WAV scheduled once at four seconds via Web Audio. Reduced motion is a silent two-second still. Skip, Escape, account reset, visibility loss, page exit and motion changes cancel playback and restore focus, inert and scroll state. Audio failure is nonfatal. Public packaging includes script, CSS, atlas and WAV. No data logic changes.

### HOTFIX.2B — Thursday coverage
Weekly coverage remains unchanged. The focused view independently evaluates current roster slots, non-reserve/non-taxi bench candidates, positional eligibility, verified schedule and nullable projections. Missing league-scored projections are limited scoring coverage and do not block a required availability recommendation where identity, positional eligibility and kickoff are verified. Unknown identity/kickoff with a known Thursday dependency remains critical; otherwise potentially relevant unknowns are limited coverage (not a verified all-clear). Known unrelated later-game projection gaps are ignored in the focused view. Verified no-game/locked windows do not inherit weekly warnings. Critical-only leagues appear in the incomplete disclosure; limited-only leagues are summarized without extra cards. `?thursdayDiagnostics=1` emits local console `Thursday coverage` records with player IDs, names, teams, positions, slots, projections, timing, relevance and focused recommendations; no requests or persistence added. This is a conservative local dependency check, not a global optimization or proof of exhaustive coverage.

### HOTFIX.3 — player availability and Thursday action completeness
Loaded player metadata explicitly reporting a null or blank team is a confirmed teamless state (`no_game`), distinct from an absent player record, unrecognized team code or schedule outage. Such starters receive a high-priority `NO NFL TEAM` alert and a verified positive-projection replacement where available, otherwise an unresolved availability alert; teamless bench players are excluded from weekly and Thursday replacement/coverage checks without affecting exposure or injury monitoring. Verified bye and game-lock rules are unchanged. `isVerifiedLineupReplacement()` is shared by the recommendation builder and Thursday coverage for actionable candidates. Auto-Subs already require two verified upcoming kickoffs and retain their separate pairing safeguards.

Thursday coverage retains unresolved relevant kickoff, identity, schedule and roster issues as critical. Missing league-scored starter or replacement projections are limited scoring coverage; a verified eligible replacement remains actionable without a numeric score, and the interface says when the score is unavailable. No unscored replacement is ranked by points against a scored candidate. Zero is never converted from missing. Coverage considers all generated weekly recommendations to distinguish assigned from unassigned bench players. A later questionable starter with an unassigned, healthy, eligible, positive-projection Thursday option gets an advisory deadline; unresolved necessary later-game actions with an eligible Thursday player missing a projection also receive manual review before kickoff, never a ranked swap. Advisory alternatives are not assignments and can compete for the same bench player. The optimizer is incremental, not exhaustive. Diagnostics are opt-in and expose the latest per-league records in `window.thursdayCoverageDiagnostics` (Map, replaced on render); export using `copy(JSON.stringify([...window.thursdayCoverageDiagnostics.values()], null, 2))`. No new fetch, persistence, or external diagnostic transmission.

### HOTFIX.3A — optional Thursday alternative quality
Only the standalone questionable later-starter deadline advisory uses the inclusive 5 PPR floor. Candidate options must be unassigned eligible verified upcoming bench players with finite projections and no questionable/high-priority designation. A non-Thursday option with a later verified kickoff and equal or greater projection suppresses the optional advisory; the Thursday option must kick off before the affected starter. Ordinary weekly injury reviews, critical availability replacements, unresolved necessary-action reviews, points gains and FLEX logic are unchanged. Comparisons are per slot, not a global allocation of conditional alternatives.

## Player Intelligence data foundation (INTEL.D5A candidate, not published)

`player_intelligence_data.py` is an offline, opt-in JSON builder. It accepts pre-extracted, explicitly attributed event facts and a supplied Sleeper `/v1/players/nfl` directory keyed by actual player ID. It never retrieves articles, downloads the directory, changes practice verification, or publishes a file. Matching requires a unique exact normalized full name and team in the supplied directory; ambiguous, missing or mismatched IDs are withheld. This is deliberately more conservative than the existing injury matching engine and does not replace it.

The resulting `schemaVersion: 1` JSON is `prototypeOnly: true`, with `season`, `week`, `windowStart`, `asOf`, `players` keyed by Sleeper ID, and `diagnostics`. Each player record includes name, team, summary, latestKind, latestSourceAt, and sources (HTTPS URL and publication timestamp). Inputs must be one-sentence, previously verified facts; this module does **not** verify the factual content of free text. It rejects unsupported event kinds, missing timezone, unapproved hosts, stale/future timestamps, conflicting latest events and ambiguous identities. It preserves at most one earlier medical fact alongside the latest event, except when the latest event is `out` or `ir`. No automatic schedule/week derivation, frontend reader, GitHub Action, deployment allowlist change, or publication is included. Future integration must validate the official reporting period and source permissions independently.

## Player Intelligence — INTEL.D5C identity audit

`player_intelligence_sleeper_audit.py` is a read-only, manually invoked identity audit for the public Sleeper NFL player directory. The standalone workflow `.github/workflows/audit-player-intelligence-sleeper-ids.yml` downloads the directory into runner memory, matches a limited set of candidate full names and teams, and uploads only a `prototypeOnly`/`auditOnly` JSON result. It does not ingest news, generate player summaries, write repository files, publish website assets or alter existing injury matching. Current team and unique exact normalized name are mandatory; ambiguous/missing identities have no ID output. This is an independent validation step, not the production player intelligence pipeline.

## Player Intelligence — INTEL.D5D review-only evidence bridge

`player_intelligence_review_pipeline.py` bridges the existing offline `build_snapshot` contract to the existing read-only Sleeper directory downloader. The GitHub `workflow_dispatch` workflow consumes a fixed, explicitly historical manually transcribed evidence fixture; only the Sleeper directory is retrieved live. All source hosts are fixed in code, the NFL reporting window is fixture-provided rather than inferred, and any identity mismatch, stale event, unsupported fact or source host is rejected by the data foundation. Artifacts carry `prototypeOnly`, `reviewOnly`, `publicationAllowed: false`, and provenance flags. This is not a live article collector, source-verification system, or frontend integration. The workflow has read-only repository permissions, a testing-branch job guard, and no publication step. No change to existing injury/practice data contracts.

## INTEL.D5E — offline RSS pilot boundary

`player_intelligence_rss_pilot.py` parses bounded, supplied RSS 2.0 XML fixtures and extracts only a small allowlisted set of explicit transaction headline patterns. It binds a known team to an exact source hostname, checks the reporting window, resolves unique player name/team matches using the live Sleeper directory, and delegates reconciliation to `player_intelligence_data.build_snapshot`. It never retrieves official news content. `.github/workflows/generate-player-intelligence-rss-pilot.yml` is manually dispatched, read-only, testing-branch-only and artifact-only. No website asset, public JSON, UI or publication contract changes. Live collection permissions and general article understanding remain unproven.

## INTEL.D5F — manual Denver RSS research boundary (not production)

`player_intelligence_live_rss_probe.py` makes one bounded, exact-URL HTTPS request to the Denver news RSS feed and uses the existing `player_intelligence_rss_pilot.extract` and `player_intelligence_data.build_snapshot` functions with a live Sleeper directory. It uses a rolling seven-day window, with season/week entered by the operator and explicitly **unverified** against the NFL schedule. Strict hostname, HTTPS, redirect, content-type, XML size and identity controls fail closed. The artifact is private review-only, does not retain raw RSS, and cannot be published through this workflow. No article HTML is retrieved. Public reuse rights and current-week completeness remain unresolved. The workflow has a testing-branch guard and an affirmative noncommercial research confirmation input.

## INTEL.D5G — RSS headline decision diagnostics

The existing single-feed Denver research path invokes `player_intelligence_rss_pilot.extract(..., review_details=True)` to collect per-item **review-only** decision metadata for the seven-day window. The legacy `extract()` contract remains unchanged for offline fixtures (default `review_details=False`). A coarse headline classifier is informational only and does not create facts or relax player matching. The JSON diagnostic records a bounded title, URL, timestamp, classification, recognition outcome and explicit reason. It excludes article descriptions, HTML, full bodies and older item details. The workflow name, dispatch inputs, branch guard, read-only permissions and artifact-only delivery are unchanged. Publication remains prohibited; rights and uncorroborated source claims are not resolved by these diagnostics.

## INTEL.D5H — targeted Denver RSS headline recognition (review only)

The existing Denver research workflow now recognizes three **fully anchored** official-headline shapes: `Broncos designate [position] [player] for return from IR`, `Broncos activate [position] [player] from IR`, and `Injury Report: [position] [player] a full participant in return to Broncos practice`. The player must uniquely match the live Sleeper directory for DEN. Recognition is candidate evidence from a headline, **not** independently verified medical news. No general prose interpretation, article scraping or source expansion was added.

Explicit `Week N` headlines that conflict with the operator-supplied week are withheld (`explicit_week_mismatch`). The live probe additionally restricts its rolling window to no earlier than the current **UTC Monday** to avoid treating previous-week Saturday transactions as current-week updates; this is a calendar heuristic, **not NFL schedule verification**. The shared snapshot builder remains unchanged. A narrow review-only reconciliation enriches a later full-practice record with an earlier same-window IR-return designation for the same validated Sleeper ID, retaining both source links. All existing publication and permission safeguards remain unchanged.

## INTEL.D5Bsky.1 — Bluesky source and corroboration research (nonpublishing)

A standalone Python module `player_intelligence_bluesky_pilot.py` reads four approved Bluesky public account feeds using `getAuthorFeed` with bounded pagination and the existing Sleeper directory audit helper. It filters original posts to Monday 05:00 America/Chicago through execution, applies narrowly recognized injury/availability phrases, matches only unique full-name/team Sleeper identities, groups equivalent categories while preserving source links, and flags opposing status claims. Multiple reporting accounts are **not** counted as independent confirmations. All output is explicitly research-only; no article scraping, public publishing, UI integration or injury designation changes. Partial coverage and source failures remain visible. The corresponding manual workflow is registered on `main` only for discovery, while execution is guarded to `injury-report-testing`.

## INTEL.D5Bsky.2 — Expanded Bluesky research diagnostics

The existing research-only Bluesky adapter now allows seven configured handles, retains unique Sleeper display names in review records, and provides per-player chronologically ordered evidence timelines. Practice-day labels are derived from **post publication dates only** and are not validated practice dates. Unknown or surname-only identities remain withheld with separate reason counts. The Schefter mirror is classified as an unverified mirror/republisher, never as an independent confirmation. Opposing availability claims are withheld for review. No data is published or used to modify existing injury designations, lineup behavior or browser rendering. The same manual GitHub workflow is reused; no new default-branch registration is needed.

## INTEL.D5Bsky.3 — Nonpublishing reported-claim outlooks

The seven-account Bluesky research adapter now adds a `playerOutlooks` projection derived only from existing uniquely matched, grouped evidence. It is separate from the official injury/practice contracts and frontend. Each record includes Sleeper ID, display name, team, an optional maximum-two-sentence reported-claim summary, withholding status, all evidence sources, summary-supporting sources, reporting-account count, and explicit unverified-claim flags. Opposing availability categories are withheld rather than resolved from post timestamps. Practice publication dates are not treated as confirmed participation dates. Source count is not independent confirmation; mirror reports remain unverified. The JSON remains review-only with publication disabled. No new workflow or public data asset is introduced.

### INTEL.D5Bsky.4 supplemental reporting semantics

The review-only Bluesky `playerOutlooks` adapter retains conflicting reported availability claims as attributed supplemental information (`status: supplemental_differing_reports`) with source links. It does not reconcile event chronology from post timestamps, infer official designations, or assign independent-confirmation credit. Identity matching remains strict against the retrieved Sleeper directory. `publicationAllowed` remains false and existing official injury/practice pipelines are untouched.

### INTEL.D5Bsky.5 — local preview-only By Player Injury Outlook
The `player_intelligence_preview.js` adapter is loaded by `index.html`, but activates only on localhost with `?intelligencePreview=1`. It fetches `player_intelligence_preview_fixture.json` from the local development root (not included in the Pages allowlist). It validates schema, review-only flags, exact season/week, and exact Sleeper ID before inserting a supplemental section between practice trend and Affected leagues in noncompact By Player cards. No Bluesky network requests, publication, lineup logic or official practice fields change. The fixture is illustrative, not a live news snapshot; its source arrays are intentionally empty.

### INTEL.D5Bsky.6 — local source-bearing preview preparation

`build_player_intelligence_local_preview.py` converts a downloaded, review-only Bluesky research artifact (`playerOutlooks` with `summarySupportingSources`) into the existing local-only `player_intelligence_preview_fixture.json` schema. The operator explicitly supplies season/week; the research artifact does **not** independently verify NFL reporting period. The converter filters malformed post URLs and timestamps, excludes missing summaries, rejects duplicate IDs, and never marks publication as allowed. The browser adapter remains localhost-and-query gated. The Pages asset allowlist must continue excluding `player_intelligence_preview_fixture.json` and raw research artifacts. The normal application URL never loads preview content. UI includes a muted news icon, latest source-post timestamp when present, and native source disclosure. This is not a public publication pipeline.

### INTEL.D5Bsky.7 — Controlled public supplemental outlooks (candidate)

The existing By Player adapter now accepts a public `player_intelligence.json` only when `player_intelligence_config.json` is enabled in the deployed Pages bundle. The config is generated by the Pages packager from `player_intelligence_enabled.json` on `main`; default is OFF. A manual global-control Action updates that shared setting and dispatches Pages deployment. A separate manually triggered refresh Action collects the seven Bluesky feeds, requires complete retrieval, converts to original player-keyed summaries and commits the public JSON to main only after an explicit operator confirmation. These Actions require main registration and successful merge of processing code before execution. Public GitHub repository JSON remains accessible even when display is OFF. This does not verify source permissions, event dates, or medical claims. No official injury, lineup or scoring behavior changes.
