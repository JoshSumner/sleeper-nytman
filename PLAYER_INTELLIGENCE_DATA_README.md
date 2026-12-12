# Player Intelligence — INTEL.D5A data foundation

This is an offline, non-publishing candidate. No web requests, GitHub Actions, frontend integration or paid dependencies.

## Inputs

- `--events`: JSON array of pre-reviewed facts with `name`, `team`, `kind`, `text` (one sentence), `sourceUrl` (HTTPS), and `publishedAt` (offset-aware ISO 8601). Optional `playerId` must match the directory.
- `--sleeper-directory`: locally supplied Sleeper `/v1/players/nfl` JSON object keyed by actual Sleeper player IDs. Never commit a huge downloaded directory into this batch.
- `--season`, `--week`, `--start`, `--end`: manually validated reporting period. The tool does not infer NFL week from wall-clock dates.
- `--allow-host`: exact approved source host, repeatable. Adding a host to the command does not grant permission to collect or republish its content.
- `--output`: prototype JSON output path; caller should keep it out of public deployment.

## Example

```sh
python -m unittest -v test_player_intelligence_data
python player_intelligence_data.py --events /path/to/reviewed_events.json --sleeper-directory /path/to/sleeper_players.json --season 2026 --week 14 --start 2026-12-07T00:00:00Z --end 2026-12-11T00:00:00Z --allow-host www.commanders.com --output /tmp/player_intelligence_candidate.json
```

The paths above are illustrative; supply actual local files. Do not use discovery demo IDs. The JSON is explicitly `prototypeOnly: true` and must not be published to Command Center.

## Limitations and future gates

The tool trusts the content of pre-reviewed event text. It cannot determine whether a news article actually supports the fact, whether a player changed teams, or whether a newer uncollected article supersedes a report. It does not fetch Sleeper player data, does not reuse the JavaScript fuzzy matcher, and does not validate the reporting period against the live schedule. Conservative exact full-name/team matching prevents false associations at the cost of coverage. The latest event wins; conflicting latest timestamp facts are withheld. Source reuse rights and unattended article extraction remain unresolved. Run a real directory match audit and cross-source evaluation before production integration.

## INTEL.D5B synthetic GitHub Action

The `Generate Player Intelligence Sample (Review Only)` workflow is manual (`workflow_dispatch`) and restricted to `injury-report-testing`. It runs the 18 data foundation tests and seven additional sample workflow tests, then generates and validates an artifact using only `player_intelligence_fixtures/` fictional records. No NFL pages, Sleeper API, or paid services are called. The example.org links are placeholders and are not evidence. The synthetic player IDs are deliberately not Sleeper IDs.

To review: GitHub > Actions > Generate Player Intelligence Sample (Review Only) > Run workflow > select `injury-report-testing`. After success download the `player-intelligence-synthetic-review` artifact. Do not copy its JSON to the website or publish it. GitHub workflow availability may depend on GitHub's default-branch workflow discovery rules.

This batch does not implement real article collection, automatic player directory retrieval, live source permission validation, JSON deployment or frontend display.

## INTEL.D5C — Real Sleeper identity audit (review only)

The separate `Audit Player Intelligence Sleeper IDs (Review Only)` manual workflow downloads the public Sleeper NFL player directory from `https://api.sleeper.app/v1/players/nfl`, matches a small set of **identity-only** candidates in `player_intelligence_fixtures/identity_candidates.json`, and uploads `sleeper_identity_audit.json` as a seven-day artifact. This audit makes no injury claims and does not generate or publish injury outlooks. Exact normalized full name plus current Sleeper team must produce one unique player ID; unmatched or ambiguous identities are withheld. This may exclude traded players, aliases, or team-free agents. Candidate names are test inputs, not confirmed current roster associations.

Run from GitHub Actions on `injury-report-testing` after the workflow is registered on the default branch. The workflow requires outbound access to Sleeper and may fail if the public endpoint is unavailable, rate-limited, redirected, or changes format. It never commits the downloaded directory or stores it as an artifact. No private credentials or local developer tools are required. Review the counts and per-player results before planning the next batch; live collection and application publishing remain disabled.

Local isolated tests (no network): `python -m unittest -v test_player_intelligence_sleeper_audit`. The existing synthetic workflow remains unchanged.

## INTEL.D5D — historical article-fact fixture + live Sleeper identity (review only)

The manually dispatched `Generate Player Intelligence Reviewed Fixture (Review Only)` workflow, restricted to `injury-report-testing`, downloads **only** the official Sleeper player directory. It combines that live directory with the bundled `player_intelligence_fixtures/historical_article_facts.json` containing manually transcribed, **dated** source-linked facts from the earlier Washington and San Francisco discovery. The facts are test inputs; the workflow does **not** retrieve article HTML, independently verify medical claims, or establish permission to reuse sources. No automatic source collection is enabled.

`player_intelligence_review_pipeline.py` uses the existing conservative `player_intelligence_data.build_snapshot` matching, timestamp, source-host and conflict safeguards. Output is `prototypeOnly: true`, `reviewOnly: true`, `publicationAllowed: false`, and explicitly marks the provenance as historical manual transcription. It is uploaded as a seven-day `player-intelligence-reviewed-fixture` artifact. It is **not** a current player assessment, must not be published to the website, and should not be used for lineup decisions. A zero-match run fails rather than producing a misleading success artifact. An unmatched individual player is withheld; inspect `diagnostics.rejected` for details.

Run locally without network: `python -m unittest -v test_player_intelligence_data test_player_intelligence_sleeper_audit test_player_intelligence_review_pipeline`. The actual GitHub workflow requires outbound access to the Sleeper API; the offline tests mock its directory. As with prior manual workflows, GitHub may require workflow-only registration on `main` before the workflow is visible in Actions. Do not merge the testing branch to accomplish that. Real automated NFL article retrieval, previously unseen HTML extraction, source permissions, dynamic week selection, source evidence verification and website publication are separate, unresolved gates.

## INTEL.D5E — offline RSS pilot (2026-12-10)

`player_intelligence_rss_pilot.py` is a narrow **offline** RSS headline-to-fact experiment. It reads a synthetic RSS fixture, matches unique name/team identities against the live Sleeper directory, accepts only exact high-confidence transaction headlines, and generates an artifact-only snapshot. Generic descriptions, speculation, malformed timestamps, unsupported hosts, ambiguous identities and stale records are withheld. The sample headline is fictional and must not be interpreted as actual injury news.

Run `python -m unittest -v test_player_intelligence_rss_pilot` locally or use **Generate Player Intelligence RSS Pilot (Offline Review Only)** on the testing branch after default-branch registration. The workflow downloads **only the Sleeper directory**; it does not retrieve RSS or article HTML. `collectionEnabled: false`, `publicationAllowed: false`, and provenance labels are mandatory. Source terms, live extraction and original-article accuracy are still unverified. A URL allowlist is not legal authorization. Do not deploy the artifact.

Future live-source work requires explicit source approval and a separate implementation batch. This prototype deliberately does not treat generic RSS descriptions as player-specific injury facts.

## INTEL.D5F — single-feed live Denver RSS research (review only)

The manually dispatched **Probe Player Intelligence Denver RSS (Research Only)** workflow performs **one** bounded HTTPS request to Denver's official news RSS feed, then downloads the public Sleeper directory. It does not retrieve article HTML, run on a schedule, cache raw feed content, commit files or publish to Command Center. Its output is a seven-day GitHub artifact containing diagnostic counts and any narrowly recognized, uncorroborated headline candidates. Zero candidates is a valid result. All candidates are explicitly **not verified injury assessments**.

Before running, review [Denver's RSS-specific conditions](https://www.denverbroncos.com/rss/) and [general site terms](https://www.denverbroncos.com/terms-of-use/). The RSS page describes personal noncommercial use with attribution; broader terms restrict systematic retrieval and editing/redistribution. **These are not reconciled or a grant of permission for public transformed summaries.** The workflow requires affirmative confirmation of personal/noncommercial research and is restricted to `injury-report-testing`. Do not run for commercial purposes, treat this as production authorization, or deploy the artifact. If terms are not acceptable, do not run; existing offline tests remain available. No access restrictions are bypassed.

The operator enters NFL season and week. The probe checks a rolling seven-day publication window, **not** a verified NFL reporting period. `reportingPeriodVerified: false`, `sourcePermissionForPublicReuseVerified: false`, `publicationAllowed: false`, `sourceClaimsVerifiedByPipeline: false` and `reviewOnly: true` are required. Live feed access, GitHub networking and unseen headline usefulness are unverified until the owner runs and shares the artifact. No team besides Denver is enabled. The workflow may require a separate default-branch registration file; do not merge feature code into main merely to expose it.

Local tests (no network): `python -m unittest -v test_player_intelligence_live_rss_probe`. GitHub: Actions > Probe Player Intelligence Denver RSS (Research Only) > Run workflow > select `injury-report-testing`, enter season/week, and confirm noncommercial research. Download `player-intelligence-denver-rss-research` and inspect `player_intelligence_denver_rss_review.json`. The workflow must not be used as a source for lineup decisions.

## INTEL.D5G — Denver RSS decision diagnostics (review only)

The existing **Probe Player Intelligence Denver RSS (Research Only)** action now adds `recentArticles` and `reasonCounts` inside `sourceReports[0].diagnostics` in its downloadable JSON artifact. No new GitHub Action is required; the already registered workflow on `main` can dispatch the updated implementation from `injury-report-testing`.

Each recent article diagnostic includes a bounded headline (`title`, up to 180 characters), original RSS `url`, `publishedAt` timestamp when valid, heuristic `classification`, `outcome` (`recognized` or `withheld`) and `reason`. Classifications are **triage labels, not confirmed article content**. Reasons include `unrecognized_headline_pattern`, `no_unique_player_match`, `ambiguous_player_match`, `invalid_source_url`, `invalid_publication_date`, `duplicate_recognized_record`, and `recognized_supported_fact`. The workflow still does not retrieve article HTML, retain article descriptions/bodies, or publish to Command Center. Older articles are counted as `outside_window` but excluded from `recentArticles`. Invalid dates/URLs may be shown for troubleshooting; do not treat them as evidence.

The diagnostic report can show *why the narrow parser withheld a headline*, not whether the underlying article contains injury facts. A `structured_practice_report` or `coaching_or_team_update` classification is a potential follow-up lead, not a basis for a player summary. Existing headline rules and player matching remain unchanged. The reporting week remains operator-supplied, and source rights for public reuse remain unverified. Run the action only when the stated personal/noncommercial research confirmation applies. Review artifact privately; do not deploy it.

Local regression: `python -m unittest -v test_player_intelligence_rss_diagnostics test_player_intelligence_live_rss_probe test_player_intelligence_rss_pilot`.

## INTEL.D5H — Denver headline rule follow-up

The already registered **Probe Player Intelligence Denver RSS (Research Only)** workflow is reused; no new action or `main` registration. After committing the INTEL.D5H files to `injury-report-testing`, dispatch it with the correct season/week and check the noncommercial research confirmation **only when applicable**. Download the existing `player-intelligence-denver-rss-research` artifact. Inspect `sourceReports[0].diagnostics.recentArticles`, `reasonCounts`, `players`, and `diagnostics.rejected`. The expected recognition improvements depend on the actual feed still containing the identified headlines and on Sleeper's current player directory. Zero records is still a valid outcome.

The parser recognizes only the exact Denver IR-return, IR-activation and return-to-full-practice headline forms from the December 2026 diagnostic sample. Explicit mismatched `Week N` titles are withheld. The live research window is now bounded by the current UTC Monday and the last seven days, whichever is later; this reduces, but cannot eliminate, NFL reporting-week ambiguity. Previous-week IR activations may therefore be absent even though the parser supports the headline pattern. The combined Uwazurike-style summary retains two distinct original source links when the designation precedes full practice. This is not proof of roster activation.

Run offline tests: `python -m unittest -v test_player_intelligence_rss_diagnostics test_player_intelligence_live_rss_probe test_player_intelligence_rss_pilot`. Source usage terms, original article fact verification, NFL schedule verification and public publication remain unresolved. Do not deploy research JSON.

## INTEL.D5Bsky.1 — Four-account Bluesky research pilot

Run **Probe Player Intelligence Bluesky (Review Only)** manually on `injury-report-testing` after registering the identical workflow YAML on `main`. The workflow uses Bluesky's unauthenticated public `getAuthorFeed` endpoint and the existing Sleeper directory retrieval. It collects original, non-reply posts from `rotoworld-fb.bsky.social`, `profootballtalk.bsky.social`, `news.optimusfantasy.com`, and `fantasynowplus.com` between Monday 05:00 America/Chicago and run time. Requests are capped at eight pages/800 posts per account, with bounded payloads and no redirects. A `page_limit`, `post_limit`, `cursor_loop` or retrieval failure marks `coverageComplete: false`; do not interpret incomplete coverage as absence of news.

The JSON artifact contains only conservative structured evidence: exact Sleeper player IDs, simple recognized status categories, Bluesky post URLs and timestamps, account counts, conflict diagnostics and explicit limitations. It **does not** contain copied post bodies, generated injury prognosis or public-ready summaries. Reports from multiple accounts are retained but `independentConfirmations` stays zero because reposting/syndication independence has not been established. Opposing `ruled_out` and `cleared_to_play` categories are flagged as unresolved conflicts. Real-world claims and the NFL reporting period are not verified. `publicationAllowed` remains false. Account-level and content reuse rights for any future public display require separate review. The user must not deploy the artifact.

Offline test: `python -m unittest -v test_player_intelligence_bluesky_pilot`. GitHub run: choose the testing branch, confirm review-only research, download `player-intelligence-bluesky-research`, and inspect `bluesky_evidence_review.json`. The pilot can yield zero matches, which is not necessarily a retrieval failure; inspect `retrievalStatus` and `coverageComplete` first. No paid services, no API credentials and no frontend changes.

## INTEL.D5Bsky.2 — Seven-account evidence and timeline review

The existing **Probe Player Intelligence Bluesky (Review Only)** workflow now reads the four original sources plus `nflnewsposter.bsky.social`, `adamscheftermirror.bsky.social`, and `lateroundqb.bsky.social`. It is still manually dispatched on `injury-report-testing`, still uses eight pages maximum per account, and remains artifact-only. Account existence, authenticity, actual post volume, public reuse permissions and coverage must be evaluated from the live artifact; the handle allowlist is not an endorsement.

Review JSON now includes `playerName` from the uniquely matched Sleeper directory, `playerTimelines` ordered by first report timestamp, `practiceDate` as a **publication-date proxy only**, and more specific withheld matching counts (`multiple_player_matches`, `surname_only_or_incomplete_name`, `no_full_name_match`). These diagnostics do not permit surname-only matching. Each fact group retains every supporting post URL and the number of reporting accounts, with `independentConfirmations: 0`. The Schefter mirror handle is explicitly flagged `mirror_or_republisher`, **not** authenticated as Schefter or counted as independent evidence. Opposing ruled-out/cleared-to-play claims remain unresolved. No final player outlook, official game status or medical prognosis is produced.

Run the existing workflow with its review-only confirmation and download `player-intelligence-bluesky-research`. Check `retrievalStatus`, `coverageComplete`, `diagnostics.withheldReasons`, `factGroups`, `playerTimelines`, and `conflicts`. Partial coverage, missing names and ambiguous dates must not be interpreted as no injury news. There is no new workflow registration on `main`, no paid API, no article scraping, and no publication.

## INTEL.D5Bsky.3 — Conservative review-only outlooks

The existing **Probe Player Intelligence Bluesky (Review Only)** manual workflow is reused. No new workflow or `main` registration is required. Its artifact now includes `playerOutlooks` alongside the unchanged `factGroups`, `playerTimelines`, `conflicts`, and retrieval diagnostics. Each matched player has at most two short sentences describing what **Bluesky accounts reported**. These are not independently verified injury designations, medical assessments, practice dates or fantasy recommendations.

For every player, `sources` retains all matched evidence links; `summarySupportingSources` identifies which posts support the displayed summary. `reportingAccounts` counts accounts, not independent confirmations (`independentConfirmations` remains zero). Mirrored/syndicated reporting is not counted as independent evidence. Conflicting availability categories are withheld entirely (`summary: null`, `status: withheld_conflicting_availability`); newer post timestamps alone do not prove a changed official designation. Practice summaries describe the most recent reported post, not a verified practice day. Negated or hypothetical status statements are conservatively withheld.

Inspect `playerOutlooks` and `conflicts` together; also check `retrievalStatus`, `coverageComplete`, `diagnostics.withheldReasons` and the underlying `factGroups`. An empty or withheld summary is not a confirmed healthy status. `publicationAllowed` remains false and public content reuse permissions remain unresolved. Do not upload the research artifact to Command Center. Run offline tests with `python -m unittest -v test_player_intelligence_bluesky_pilot`; GitHub acceptance requires a new manual run on `injury-report-testing` and inspection of the downloaded `player-intelligence-bluesky-research` artifact.

### INTEL.D5Bsky.4 — Supplemental differing-report outlooks

The seven-account Bluesky pilot now presents attributed differing availability reports in one concise outlook instead of withholding the entire outlook. Each supporting post remains linked in `summarySupportingSources`, and the full evidence remains in `sources`, `factGroups`, and `playerTimelines`. A later *post* does not establish a later *injury event*, and multiple reporting accounts do not establish independent confirmation. New fields `hasDifferingAvailabilityReports`, `eventDatesVerified`, and `officialDesignationVerified` make those limitations explicit. Unmatched/ambiguous players and negated or hypothetical claims are still withheld. The current Sleeper directory determines team associations; historical assumptions are not used to reject a valid current directory match. No public publication, UI changes, or official injury-designation changes are authorized.

### Local-only preview using real Bluesky research artifact (INTEL.D5Bsky.6)

Extract `bluesky_evidence_review.json` from the downloaded `player-intelligence-bluesky-research` GitHub artifact. In a development environment with Python 3.10+, run:

```sh
python3 build_player_intelligence_local_preview.py --input bluesky_evidence_review.json --output player_intelligence_preview_fixture.json --season 2026 --week 14
```

The season/week values are **operator supplied**, not independently verified from the research artifact. Use only the actual current reporting period and do not publish the output. Place the resulting fixture alongside `index.html` in a local test folder, start the existing Ruby local server, and open `http://localhost:8000/?intelligencePreview=1`. The ordinary URL hides the section. Source links and timestamps now come from the real research artifact; only posts supporting the summary are shown in the disclosure. The fixture and research artifact must remain excluded from public GitHub Pages deployment. Do not run this converter on a company Mac if Python is unavailable; a GitHub artifact-only converter workflow can be added separately after approval.

## INTEL.D5Bsky.7 — Global control and publication

The shared feature switch is controlled through **Player Intelligence - Global Control** on `main` (ON/OFF). OFF is the default. The Action commits `player_intelligence_enabled.json` and dispatches the existing Pages deploy workflow. ON requires a valid `player_intelligence.json` already on main. **Refresh Player Intelligence - Public Snapshot** is a separate manually triggered main-branch Action; the owner supplies verified season/week and confirms publication to a publicly accessible site. It collects seven Bluesky accounts, requires complete retrieval, creates original factual summaries with post links, and commits `player_intelligence.json`. It does not independently verify the NFL week, post claims or source-use rights. Publishing to main exposes JSON even when the display switch is OFF. Both Actions must be registered on main and processing code merged before use. Branch protection may block automated pushes; do not bypass it without owner approval. The Pages deploy gate `NFL_PAGES_DEPLOY_ENABLED` must also be active.
