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
