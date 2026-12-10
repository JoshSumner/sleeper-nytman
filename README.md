# Sleeper Command Center (sleeper-nytman)

Personal fantasy football portfolio dashboard for Sleeper leagues. Command Center brings league, roster, lineup, matchup, player exposure and injury information together so users can make informed decisions across their portfolio.

Our goal is to make Command Center intelligent enough that users rarely need to manage its settings, but transparent enough that they understand what happens when they do.

## Getting started

Open the deployed Command Center site, enter a Sleeper username and select Load My Leagues. Use league filters to focus the portfolio. Expand player or lineup details for supporting information. Practice reports are informational beta evidence, not guaranteed medical or lineup advice.

## Repository documentation

- [AGENTS.md](AGENTS.md): development and delivery rules for assistants and contributors.
- [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md): milestones, decisions, validation and outstanding work.
- [ARCHITECTURE.md](ARCHITECTURE.md): components, data contracts, safeguards and deployment.
- [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md): approved interaction and visual patterns.
- [GitHub Issues](https://github.com/JoshSumner/sleeper-nytman/issues): authoritative backlog.
- [GitHub Actions](https://github.com/JoshSumner/sleeper-nytman/actions): workflow and deployment evidence.

User help is maintained under `help/`, including data controls, lineup alerts, lineup suggestions, auto-subs, Game Day and Monday Night Miracles.

## Local development

Download the intended branch ZIP and extract into a fresh folder. On a Mac, open Terminal, type `cd ` and drag the extracted folder into Terminal. Verify with `pwd`, then run:

```sh
ruby -run -e httpd . -p 8000
```

Open http://localhost:8000/ for normal local behavior or http://localhost:8000/?injuryPreview=1 for the local injury beta. For beta testing, place a current-period `nfl_injuries_staging.json` artifact in the root alongside `app.js`; do not overwrite the combined snapshot. Stop the server with Control+C. Consult the current local testing guide and workflow definitions for artifact selection and additional setup.

## Development and release

Use a focused branch from current `main`, follow AGENTS.md, test changes, and submit a pull request. The product owner reviews, commits and authorizes releases. Do not put credentials in browser code or public assets. Production deployment and beta publication are separate from local testing.

Documentation initialized 2026-12-07 from the available feature-branch archive and recorded development history; see DEVELOPMENT_LOG.md for provenance and outstanding main-branch verification.

GameDay and Monday Night Miracles Players to Watch share the compact exposure renderer (`nfl_player_exposure.js`, `player_exposure.css`); see ARCHITECTURE.md and DESIGN_SYSTEM.md.

Monday Night Miracles loads automatically when required league, player and schedule data are ready. Expand Players to Watch for shared exposure details; Refresh Scores is optional for newer results or retrying a failed request.

Monday Night Miracles matchup cards show current scores, standings, Monday game states, signed margins and Tonight’s Challenge. Watchlist membership and ordering persist for the same account/season/week. Use Refresh Scores to retrieve updated league totals and validated NFL game states. See the Monday Night Miracles help guide.

Dashboard appearance: select the sun or Nightman icon in the upper-right corner to switch between light and dark. The dashboard follows your device until you select a preference, which is remembered in your browser. Standalone GameDay and help retain their existing appearance.

An account-scoped Chicago Bears appearance is available after a qualifying account successfully loads. It defaults to Nightman; selecting the Bears logo changes to a navy/orange dark palette and briefly plays the Iceman celebration. Escape or Skip dismisses the effect, and selecting Nightman restores standard dark. The customization does not alter league data or normal appearance preferences.

### Vikings personalization

The five approved Vikings usernames unlock a purple/gold dark appearance after successful league loading. Selecting the Vikings logo plays the Griddy V4 celebration with LockChime; Mute, Skip or Escape control playback. Nightman restores standard dark. Bears personalization and ordinary theme preferences remain independent.
