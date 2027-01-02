### CHOPPED.4 — A locked part for the owner (2027-01-02)

- **Objective (owner request):** a part of the Chopped section that only the owner can see.
- **Branch and baseline:** `feature/chopped-locked` from `b0b4c51` (1.76.0).
- **Decisions (owner):** only for the username nytman, not the second Beta account; a code that isn't known right away; no private page elsewhere.
- **Decisions (assistant, changeable):** the numbers behind it are sealed, not weekly results, so nothing has to be run each week; the code has at least four words, because a short one could be guessed from the public file; it sits inside Rivals and Players and has no button of its own.
- **Files:** new `chopped_lock.js`, `chopped_forecast.js`, `chopped_locked_view.js`, `lock_chopped.js`, `chopped_locked.json` (sealed), `test_chopped_locked.js`; changed `chopped_players_view.js`, `chopped.css`, `index.html`, `prepare_command_center_pages.js`, `test_command_center_browser.js`, `version.js` (1.77.0), `VERSIONS.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`.
- **Checked:** the module gives the study's results; four rehearsed weeks with real leagues agree with the study for the same teams.
- **Tests (locally run by the assistant):** Node 1,452 of 1,452, and the test of the sealed file passed once it was there. Full browser run: 533 of 534 passed; the automatic refresh test failed while everything ran at once, as before, and passed 5 of 5 times alone.
- **Known limitations:** who forgets the code makes a new one. Anybody can see in the public code that a locked part exists. A device that was opened stays open until "Lock again".
- **Rollback:** revert the commit; the key left in a browser opens nothing then.
- **Status:** pull request #278, with the file sealed by the owner. CI passed before that file was added; its run with the file and the merge are pending.

---

### CHOPPED.3 — Players and rivals in a Chopped league, Beta (2027-01-02)

- **Objective (owner request):** who to bid on and how much, and who bids against me. Third of the planned steps.
- **Branch and baseline:** `feature/chopped-players` from `0ce90b6` (1.75.0).
- **Decisions (owner):** two parts, for the two Beta accounts only; no reading of leaguemates' other leagues.
- **Decisions (assistant, changeable):** worth is 10% of the budget for 2.5 points a week; no suggested bid ends in 0 or 5; whether a rival pays above the usual price is not shown, because it says almost nothing about his next bids (.16).
- **Checked against the study:** prices were fitted on one season and tested on the other. A guess is off by 5 to 6% of the budget; the higher price would have won 61 to 86% of the time by part of the season, about 3 of 4 overall. Teams that bought within "worth" reached the final more often than equal ones that paid more, in all six groups. The app's module gives the study's prices for 12,207 auctions, at most 0.01% of the budget apart.
- **Rehearsal changed:** a rehearsed week now stands before its waivers, when one decides, and uses the points a game up to then.
- **Checked with real leagues:** four rehearsed weeks of 2025 and 2026, 134 teams: points 0.4 apart on average from the study, 2.4 at most. Money is the same for 120. The other 14 are one league whose first chop Sleeper filed a week late; the app counts its bids for the right week, the study did not. At most 11 of the 427 study leagues have that, and without them prices change by 0.04% of the budget. Of 134 real auctions in those weeks the higher price would have won 82%.
- **Found while rehearsing real weeks:** the same two players "helped most" nearly every rival; now a player is named only for the three teams he helps most.
- **Files:** new `chopped_prices.js`, `chopped_players_view.js`, `test_chopped_prices.js`; changed `chopped.js`, `chopped_replay.js`, `chopped_view.js`, `chopped_week_view.js`, `chopped.css`, `index.html`, `test_chopped_replay.js`, `test_command_center_browser.js`, `version.js` (1.76.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `LOCAL_TESTING.md`.
- **Tests (locally run by the assistant):** Node 1,448 of 1,448. Full browser run: 530 of 531 passed; the automatic refresh test failed while everything ran at once, as before, and passed 5 of 5 times alone.
- **Known limitations:** prices come from leagues of 18 teams, other sizes say so; one manager can always go far above a price; each price is for one player alone. Live use starts in September 2027. The picture guide doesn't mention the two parts while they are Beta.
- **Rollback:** revert the commit; nothing is saved.
- **Status:** merged as `b0b4c51` (#277), all CI passed. Live as 1.76.0 on 2027-01-02: 225 files checked, and week 6 replayed with the live files.

---

### CHOPPED.2 — This week in a Chopped league (2027-01-02)

- **Objective (owner request):** know each week how likely I am to be chopped, and whether to save or spend. Second of the planned steps.
- **Branch and baseline:** `feature/chopped-week` from `24ab8a4` (1.74.0).
- **Decisions (owner):** one part with danger and money; the words Hold, Build, Push and In danger; everyone with a Chopped league sees it.
- **Decisions (assistant, changeable):** the danger uses projections only, not points already scored; "In danger" needs at least average danger; leagues of other sizes go by the chops to come; kickers and defenses count with Sleeper's standard points.
- **Checked against the study:** the size of the luck was found in one season and tested on the other, 2025 and 2026, 427 leagues. Teams said to have 14.0% were chopped 14.3% and 14.1% of the time, those with 25% 26.5% and 26.6%, those with 4.5% 4.0% and 3.9%. "In danger" marks 21% of the teams to week 8, 29% in weeks 9 to 13 and 33% after that, and includes 48%, 54% and 49% of the chopped ones. The app's module gives the same chances as the study for 9,073 team-weeks.
- **Found while rehearsing real weeks:** (1) a team third in danger with a 1% chance was marked, because one team had nearly all the danger; now at least average danger is needed. (2) Fullbacks and a two-way player could not be scored; they count where they can be started. (3) Some leagues chop two teams a week; the danger counts the two lowest.
- **Files:** new `chopped_odds.js`, `chopped_week_view.js`, `chopped_replay.js`, `test_chopped_odds.js`, `test_chopped_replay.js`, `help/images/chopped-week.png`; changed `chopped_view.js`, `chopped.css`, `app.js`, `season_clock.js`, `index.html`, `capture_help_images.js`, `help/teams.html`, `test_command_center_browser.js`, `test_season_clock.js`, `LOCAL_TESTING.md`, `version.js` (1.75.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`.
- **Checked with real leagues:** the rehearsal of six weeks of 2025 and 2026 gives the study's money exactly for all 203 teams; projected points differ by 0.9 on average and 2.8 at most, because the app uses each league's full scoring.
- **Tests (locally run by the assistant):** Node 1,440 of 1,440. Full browser run: 525 of 527 passed. The help page for teams was 13 words over its limit; it was shortened and its test passes. The automatic refresh test went over its time while everything ran at once, as before, and passed 5 of 5 times alone. Only that help text changed after the full run.
- **Known limitations:** no Chopped league is being played by the owner now, so live use starts in September 2027. The danger doesn't change during games. A chop that Sleeper files late can leave a team too many for a while; the part says so.
- **Rollback:** revert the commit; nothing is saved.
- **Status:** merged as `0ce90b6` (#276). CI: one test hung on GitHub's machine while it loaded a file and passed on the rerun without a change; 1,440 Node and 527 browser tests passed. Live as 1.75.0 on 2027-01-02, 223 files checked.

---

### CHOPPED.1 — A section for Chopped leagues (2027-01-02)

- **Objective (owner request):** know what it takes to survive a Chopped league. A study first, then four pull requests; this is the first: the section, past bids and the season's money.
- **Branch and baseline:** `feature/chopped-section` from `948a7f1` (1.73.0).
- **Decisions (owner):** all Chopped leagues leave Portfolio Summary for a section right below it; one row per league, most danger first; everyone sees leagues, danger, money and past bids; suggested bids are Beta. Leaguemates' other leagues are left out for now. Next: one part *Week* (danger and money together) with the words Hold, Build, Push and In danger; then players and rivals; three draft lines in August.
- **Decisions (assistant, changeable):** until the danger is there, fewest teams left come first; a bid belongs to the week it was made for, so bids after the chop of week 5 are those of week 6; "more than needed" is the part above the second highest bid, in yellow only above a quarter of the price and 1% of the budget; only the note "claimed by another owner" makes a failed claim a rival's bid; the typical finalist shows only for leagues of 18 teams.
- **What the study says:** 427 leagues of 18 teams without trades, 2025 and 2026, rules found in one season and tested on the other. Finalists had spent 36% by week 6. Running backs and receivers of the same quality cost 26% of the budget in weeks 3 and 4, 7% in weeks 9 and 10, 2% in weeks 11 and 12. Winners paid 36% of their money above the second bid. 18% of the finalists' last lineups were drafted. The data is not in the repository.
- **Root cause found on the way:** Sleeper sometimes files a late chop under the next week (7 of the 427 leagues), which moved bids to the wrong week. The last chop filed under a week now ends it.
- **Files:** new `chopped.js`, `chopped_view.js`, `chopped.css`, `test_chopped.js`, `help/images/chopped-bid.png`, `help/images/chopped-season.png`; changed `app.js`, `index.html`, `portfolio.css`, `ux_improvements.css`, `trade_record_store.js`, `trade_record_view.js`, `prepare_command_center_pages.js`, `capture_help_images.js`, `help/teams.html`, `test_command_center_browser.js`, `test_trade_record_store.js`, `test_ui_improvements.js`, `version.js` (1.74.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`.
- **Checked with real leagues:** in ten leagues of two seasons the money left equals Sleeper's own number for the owner's team. All weeks and parts were opened at 320, 390 and 1280 px without overflow or page errors. Against the study, 99.85% of 86,056 auctions were identical before the late-chop fix; the rest are those 7 leagues.
- **Tests (locally run by the assistant):** Node 1,429 of 1,429. Full browser run: 517 of 523 passed. Five failures were older tests that did not know the section yet (its place on Teams, its one request for last year's leagues, a page without a signed-in user); they were updated and pass. The sixth, the automatic refresh test, went over its time while everything ran at once, as before, and passed 5 of 5 times alone. No app file changed after the full run.
- **Known limitations:** Chopped leagues exist since 2025, older guillotine leagues are not covered. An opened league needs 18 calls the first time. The danger to be chopped is not shown yet.
- **Rollback:** revert the commit; saved past weeks in the browser are harmless.
- **Status:** merged as `24ab8a4` (#275). One browser test failed in the first CI run, because the section's request for last year's leagues came while it counted requests; the test now waits for it. Then CI passed: 1,429 Node and 523 browser tests. Live as 1.74.0 on 2027-01-02; all 219 files checked.

---

### INJURY-TRADES.1 — Trades around long injuries, and the name Trade Grades (2027-01-01)

- **Objective (#124 and owner request):** find the trades a long injury opens: a team that builds buys a hurt player who is still in his prime, a team that wins now replaces his points. Trade Record is called Trade Grades.
- **Branch / baseline:** `feature/injury-trades` from `main` at `cdcbdfb`.
- **Decisions (owner):** IR counts as soon as Sleeper shows it, because it already means at least four games out; all four parts (Buy Now, Sell Now, the news on Trade Desk and Today, and the rule everywhere); a team that builds may take a running back who is on IR.
- **Decisions (assistant, changeable):** "about equal value" is at most 50 points of future value less (the usual rule asks for 100 more); tight ends outside the top 6 are fine too when hurt; only listed as out counts after three missed games in a row; he must be worth 80 points and be rated 4 or 5 for age next season; "New" until he has missed two games on IR; Trade Suggestions shows at most one such trade per team, last. In the first try they were 77 of 127 trades there and pushed 11 others out. File names, ids and the guide's address keep the old name of Trade Grades, so links still work.
- **What past injuries say:** weekly status 2022 to 2026 and the price history. Of 428 injuries of players worth 150 or more, 114 went on IR within a week with at least four games left: all missed four or more, seven in the middle, 37% played again that season. Of 225 only listed as out, 17% missed four or more; after three missed games 43%. Prices of players in their prime (56 cases, 2025 and 2026) fell 3% after 4 days, 7% after 11, 9% after 18, 13% after 25; from then on they beat similar healthy players in 48% of cases. In 4,212 twelve-team leagues 80 points less Max PF moved a 1st by 0.45 spots.
- **Added after the owner's first look (TRADE-TEAMS.1):** each team in Trade Suggestions, Sell Now, Buy Now and Best Deals has its Team Outlook score, label, place and record, my own team too, and every trade says what it does to both teams' depth. Depth is for information only and decides nothing. The plan of Title Profile has the team line but no depth, because its trades follow each other.
- **Files:** new `long_injuries.js`, `injury_news_view.js`, `test_long_injuries.js`, `help/images/injury-player.png`; changed `app.js`, `nav.js`, `nav.css`, `trade_partners.js`, `trade_partners_view.js`, `trade_partners.css`, `trade_targets.js`, `trade_targets_view.js`, `trade_targets.css`, `trade_answer.js`, `trade_answer_view.js`, `team_outlook_view.js`, `title_plan_view.js`, `index.html`, `capture_help_images.js`, `help/trades.html`, `help/images/trades-idea.png`, `help/trade-record.html`, `test_trade_partners.js`, `test_trade_targets.js`, `test_trade_answer.js`, `test_command_center_browser.js`, `version.js` (1.73.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`; for the new name also `trade_record*.js`, `trade_record.css`, `best_deals_view.js`, `lineup_checks.js`.
- **Checked with the owner's leagues:** as of today nothing changes (the same trades in Trade Suggestions and the same rows in Sell Now and Buy Now as 1.72.0, all 21 leagues), because no league can trade this season any more. As if it were mid-season, with today's injuries: building teams get a fair trade for 48 of 56 hurt players in their prime on other teams (5 of 45 with the old rules in the first check, which looked at players on IR only), and win now teams one for all 7 of their own hurt starters a building team would want; 3 more are past their prime. No building team gives up more than 45 points of future value, and every win now team gains at least a point a week. Trade Suggestions keeps its other trades (68, against 66 before, because who is out now counts as 0 in the first look) and adds 49. Speed is about the same.
- **Tests (locally run by the assistant):** Node 1,416 of 1,416. Full browser run with the team lines and depth: 515 passed, 3 failed. (1) The automatic refresh test went over its time while everything ran at once, as before, and passed 5 of 5 times alone. (2, 3) Two tests of *Your answer* (#273) chose Team 2 while the calculator was still loading. When its list is redrawn in that instant, the choice goes to the old list and is lost; a bare page without the app's code does the same (159 of 600). The tests now choose until the choice is kept: 120 of 120 repeats passed. After that and one small change (no "0-0" before the first game) a second full run on the final files had 517 of 518, again all but the refresh test, which passed 5 of 5 times alone.
- **Known limitations:** nothing of it shows before leagues can trade again and players have three games, so in September 2027; until then only simulated. The app doesn't know return dates, nor who is out for the season. It can't send a message while it is closed. A player counts as past his prime by the owner's table: a running back of 25 is, for the season he turns 26.
- **Rollback:** revert the commit; nothing is saved differently.
- **Status:** merged as `5382397` (#274). CI passed: 1,416 Node and 518 browser tests. Live as 1.73.0 on 2027-01-02 (UTC); all 214 files checked.

---

### TRADE-ANSWER.1 — Your answer to a trade offer (2027-01-01)

- **Objective (#183):** judge an offer another manager made, and suggest a fair counter.
- **Branch / baseline:** `feature/trade-answer` from `main` at `1d31bd1`.
- **Decisions (owner):** in the calculator, not a step of its own; a looser rule for the other team, because it has said whom it wants.
- **Decisions (assistant, changeable):** at most two changes; the piece they want is the most valuable one I send; what I add is worth at most half of it; the other team may lose at most a point a week and 100 points of future value, or what its own offer would cost it. Weaker counters must bring at least a quarter of the usual gain, and picks for picks only count when they fully help: in the first try many weak counters changed nothing. Injured players are named, not judged.
- **How often is there a counter?** 916 made-up offers in the owner's 21 dynasty leagues, each for one of the better pieces, at 55% to 115% of its price: 3% take it, 54% counter, 43% pass. Of those not taken, 56% have a counter and 20% one that fully helps the goal. The strict rules of Trade Suggestions for both teams found one in 15%. Real offers are likely better than random ones.
- **Files:** new `trade_answer.js`, `trade_answer_view.js`, `test_trade_answer.js`, `help/images/calculator-answer.png`; changed `trade_partners.js` (`lineupRules()` taken out of `between()`, same results), `trade_partners_view.js`, `trade_view.js`, `trade_view.css`, `index.html`, `capture_help_images.js`, `help/trades.html`, `test_command_center_browser.js`, `version.js` (1.72.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1,401 of 1,401. Browser 509 of 510 in the full run; the automatic refresh test went over its time while everything ran at once, as before, and passed 5 of 5 times alone.
- **Known limitations:** offers are entered by hand, because Sleeper does not share them. A trade I build myself gets an answer as well; only ideas opened from the app's lists don't, until they are changed. It does not know how a manager values players.
- **Rollback:** revert the commit; nothing is saved differently.
- **Status:** merged as #273 (`cdcbdfb`, 2027-01-01). CI passed (1,401 Node and all 510 browser tests). Live as 1.72.0: all 211 files are those of `main`, and the page and the guide open without errors.

---

### TRADE-SEASON.1 and TRADE-DESK.2 — What a trade does to the season (2027-01-01)

- **Objective (#182 and owner request):** show in the calculator what a trade does to both teams' season, and open the calculator from Trade Desk.
- **Branch / baseline:** `feature/trade-season` from `main` at `9115282`.
- **Decisions (owner):** both in one go; the box is in the calculator, not on every suggestion; under one point of playoff chance is "about the same"; the season after the next (2028) and the spot of its 1st are shown too.
- **Decisions (assistant, changeable):** next season's score and rank are shown during the season as well, below the playoff lines, because #182 asks for trades that are mostly about the future; the box is closed at first, because in season it reads the league's matchup weeks; the spot of a 1st has no color.
- **How good is the 2028 1st?** Tested on 2,618 past superflex league seasons (2023 to 2026, from the owner's research, not in the repository): January rosters, points per game of the season before lowered by age, against how the next season ended. Correlation .58 with points scored. The app's own code on a quarter of such leagues, one-quarterback leagues included (7,754 teams): 2.4 spots off on average, 3.0 when always guessing the middle, correlation .53, and no lean (predicted 4, 7, 10: real average 4.1, 7.0, 10.0). Team values and picks added almost nothing, so they are left out. The weights were fitted on the same leagues; with one or two weights that matters little. For two seasons ahead it was 2.7 against 3.0, so there is no 2029 1st.
- **Files:** new `trade_season.js`, `trade_season_view.js`, `test_trade_season.js`, `help/images/calculator-season.png`; changed `season_forecast.js`, `test_season_forecast.js`, `trade_view.js`, `trade_view.css`, `trade_partners.css`, `trade_partners_view.js`, `team_outlook_view.js`, `index.html`, `capture_help_images.js`, `help/trades.html`, `test_command_center_browser.js`, `version.js` (1.71.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Checked with the owner's leagues:** three trades for 2027 and 2028, and the playoff lines with one league set back to the end of Week 10 of 2026, at 320, 390 and 1280px. Working out a trade took about 30 ms on a computer.
- **Tests (locally run by the assistant):** Node 1,391 of 1,391. Full browser run: 502 passed, 2 failed, both corrected in the test only and then passed 12 of 12 repeats. (1) TEAM-OUTLOOK.2 expected the list of age ratings without the added year. (2) TRADE-RECORD.3 at 390px: with the new row Trade Desk is 57px taller, so the sticky heading covered a button the test clicks; Playwright then also scrolled sideways to reach it, past the Live tab, which loaded. The test now scrolls up first. The full run was not repeated locally after that; CI runs it.
- **Known limitations:** the owner's regular seasons are over, so the playoff lines show again when Sleeper has projections for 2027. Players who would have to be cut after an uneven trade still count. The forecast's error for a single team is larger than most trades change it.
- **Rollback:** revert the commit; nothing is saved differently.
- **Status:** merged as #272 (`1d31bd1`, 2027-01-01). CI passed (1,391 Node and all 504 browser tests). After the merge one browser test on `main` timed out, because the test machine's own web server did not deliver a file; the rerun on the same code passed, and so did 20 of 20 local repeats. Live as 1.71.0: all 208 files are those of `main`, and the page and the guide open without errors.

---

### NO-PROJECTION.1 — No false "limited data" for backups (2027-01-01)

- **Objective (owner request):** explain and fix "Limited Saturday data coverage" in the day before the Week 17 Saturday games.
- **Branch / baseline:** `fix/no-projection-warning` from `main` at `f7745cc`.
- **Cause:** nine bench players in 7 of the owner's 21 leagues, seven backup quarterbacks and two running backs without a depth chart spot. Sleeper has a row for each of them this week, but without projected stats.
- **Decisions (owner):** such a player counts as not expected to play when others on his team are projected and he is not first on the depth chart; no projection is never 0; real gaps name the player; the same rule for every day and the main section.
- **Decisions (assistant, changeable):** the warning stays when he is needed for a slot and there is no other option.
- **Files:** `app.js`, `test_thursday_suggestions.js`, `test_command_center_browser.js`, `test_lineup_checks.js`, `version.js` (1.70.1), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Checked with the owner's leagues:** Saturday Suggestions no longer says "Limited data for some players", and the same false alarm is gone in 11 leagues of the main section (ten players). `buildSuggestions()` gives exactly the same result with and without the rule.
- **Tests (locally run by the assistant):** Node 1,385 of 1,385. Browser 495 of 496 in the full run; the automatic refresh test went over its time while everything ran at once, as before, and passed 5 of 5 times alone. The first Node run had one failure, on `main` too: last night's refresh wrote the letter `U` (PUP and NFI lists, TRADE-RECORD.1) into `player_week_status.json` for the first time, and `test_lineup_checks.js` did not know it. The data is right; the test now knows the letter.
- **Known limitations:** Sleeper does not say why a player has no projected stats; "not expected to play" is the reading of it.
- **Rollback:** revert the commit; nothing is saved differently.
- **Status:** merged as #271 (`9115282`, 2027-01-01). CI passed (1,385 Node and all 496 browser tests). Live as 1.70.1: all 205 files are those of `main`, and the page and the guide open without errors.

---

### TRADE-RECORD.4 — Where the grades went (2027-01-01)

- **Objective (owner request):** replace the bar "got better, same, got worse" above My trades by a chart from the starting grade to the grade now.
- **Branch / baseline:** `feature/trade-flow` from `main` at `8331c65`.
- **Decisions (owner):** the draft "Better or worse" of four (bands colored by direction), and whole letters instead of all eleven grades.
- **Decisions (assistant, changeable):** D and F share a place, because both are rare; a tapped grade also filters the list below, and the trades without a grade are hidden meanwhile; the picked grade is not remembered after a reload; the numbers count whole letters now, so fewer trades are "up" or "down" than in the old bar.
- **Files:** new `trade_flow.js`, `test_trade_flow.js`, `help/images/record-flow.png`; changed `trade_record_view.js`, `trade_record.css`, `index.html`, `capture_help_images.js`, `help/trade-record.html`, `test_command_center_browser.js`, `version.js` (1.70.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Checked with the owner's leagues:** all 166 graded trades, 160 with a later grade: 43 up, 64 same, 53 down, the same counts for every pair of letters as worked out for the drafts. Tapped grades list as many trades as the chart says (78, 21 and 13). No cut text and nothing sideways at 320, 390 and 1280px, in light and dark.
- **Tests (locally run by the assistant):** Node 1,382 of 1,382. Browser 494 of 495 in the full run; the automatic refresh test went over its 30 seconds while everything ran at once, as before, and passed 5 of 5 times alone. Packaging has the new files.
- **Known limitations:** a trade that moved from B to B+ has an arrow in its row but counts as "same" in the chart.
- **Rollback:** revert the commit; nothing is saved differently.
- **Status:** merged as #270 (`6557792`, 2027-01-01). CI passed (1,382 Node and all 495 browser tests). Live as 1.70.0: all 205 files are those of `main`, and the page and the guide open without errors.

---

### BETA.1 — Beta Features, a section for Best Deals and Title Profile (2027-01-01)

- **Objective (owner request):** move both tools out of Trade Desk and say "Beta" instead of "Premium".
- **Branch / baseline:** `feature/trade-seasons`, together with TRADE-RECORD.3 below.
- **Decisions (owner):** a section of its own, "Beta Features", right below Commissioner. A first version had them inside Commissioner; the owner saw it and preferred this.
- **Decisions (assistant, changeable):** the rows have no tag of their own, because the section's name says it; the chance in Team Outlook has a Beta tag. The section starts closed at every visit, as Commissioner does. Who sees the tools has not changed.
- **Files:** `index.html`, `nav.js` (`initTools()` instead of `initTradeDesk()`), `best_deals_view.js`, `title_profile_view.js`, `best_deals.css` (`.beta-tag`), `title_profile.css`, `trade_partners.css`, `test_command_center_browser.js`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `VERSIONS.md`.
- **Tests (locally run by the assistant):** Node 1,375 of 1,375. Browser 491 of 492 in the full run; the automatic refresh test went over its 30 seconds while everything ran at once, as before, and passed 5 of 5 times alone. Packaging has all new files.
- **Known limitations:** the list only hides the tools; anyone can type a username (#231).
- **Rollback:** revert the commit; nothing is saved differently.
- **Status:** accepted by the owner and merged as #269 (`9b4eb7e`, 2027-01-01). CI passed there and on `main` (1,375 Node and all 492 browser tests). Live as 1.69.0: all 203 files are the merged ones, and the page and the guide open without errors.

---

### TRADE-RECORD.3 — Seasons and What works (2027-01-01)

- **Objective (#224, owner's plan):** last of three pull requests: show what all trades of a year did for a team, and which kinds of trades worked.
- **Branch / baseline:** `feature/trade-seasons` from `main` at `c911f2d`.
- **Decisions (owner, plan and mockups):** Win now counts wins, Build counts the spots of the own 1st; a season belongs to the goal most of its trades had; the number of trades is always shown in What works. After trying it the owner asked to open both views further, so a position shows its trades with wins and grades, and a season shows the trades of that league and year. Everything is newest first: seasons had been sorted by the biggest change, and the trades of a position by the best grade.
- **Decisions (assistant, changeable):** a season with playoffs always counts as Win now, because the playoffs then decide the draft spot (the mockup showed a title season as lost draft spots); trades after the regular season don't count, because they cannot change it; league names have a line of their own, as they were cut to "Fight Mil…" at 320px; Trade Record has its own guide page, because the trades guide had 591 of 600 words.
- **Two rules of single trades corrected, so that both views agree (approved by the owner):**
  - *Est. without* said "your old players back", but left out a player whom the other team had traded on. Now he comes back wherever he is. This changes the estimate of 27 of the owner's 160 trades with a later grade, by up to 9 games over two seasons, and two letters by one step.
  - The gain of the own 1st counted only when the same team also drafted with it. Now it counts when the pick was still there at the end of the regular season, as its better spot was part of the later price. This changes three trades by up to two letters.
  - In all 5 of 166 graded trades change a letter: 4 better, 1 worse. `RULES` is 4 (3 was never released), so saved grades are worked out again, from the saved weeks.
- **Different from the prototype:** rookies drafted with a traded pick now count; a player on no team that week does not come back (he had been counted with 0 points); players who only passed through are back where they came from. Totals of the owner's leagues: +47 wins in 46 seasons and +13 draft spots in 17, instead of +39 in 41 and +5 in 24 in the mockup.
- **Files:** new `trade_seasons.js`, `test_trade_seasons.js`, `help/trade-record.html`, `help/images/record-seasons.png`, `help/images/record-works.png`; changed `trade_record.js`, `trade_record_view.js`, `trade_record.css`, `index.html`, `prepare_command_center_pages.js`, `capture_help_images.js`, `help/index.html`, `help/trades.html` (the section moved to the new page), `test_trade_record.js`, `test_command_center_browser.js`, `version.js` (1.69.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Checked with the owner's leagues:** all 63 seasons have Sleeper's own record, and the browser gives the same numbers as Node. In all 16 seasons with a single graded trade, the season and its trade show the same wins, and the same draft spots where there is a pick. An opened season shows what each trade did in that season alone, which can differ from the wins since the trade in its details. Moving the rule for pick spots into `spotsOf()` changed no grade (209 trades compared). The first visit after the update made 186 calls to Sleeper, the next one 105. With everything worked out again on a phone setting four times slower, the longest pause was 0.11 seconds. The local season previews now replay 2025 as well: they took the status file of 2026 for last season's.
- **Tests (locally run by the assistant):** Node 1,375 of 1,375. Browser 491 of 492 in the full run; the automatic refresh test went over its 30 seconds while everything ran at once, as before, and passed 5 of 5 times alone. Packaging has all new files.
- **Known limitations:** everything "without" is an estimate and assumes no other move instead. Wins of single trades don't add up to a season.
- **Next:** #224 is closed; the trades of the 2026 offseason are a second check of the effects found in Title Profile.
- **Rollback:** revert the commit; saved results of the new rules are then worked out again by the old ones.
- **Status:** accepted by the owner and merged as #269 (`9b4eb7e`, 2027-01-01). CI passed there and on `main` (1,375 Node and all 492 browser tests). Live as 1.69.0: all 203 files are the merged ones, and the page and the guide open without errors.

---

### TRADE-RECORD.2 — My trades, graded (2026-12-31)

- **Objective (#224, owner's plan):** second of three pull requests: see how past dynasty trades turned out, with a grade for the trade date and one for now.
- **Branch / baseline:** `feature/trade-record` from `main` at `7bb6fff`.
- **Decisions (owner, plan):** everyone sees it, as a row of Trade Desk; the grading rules in `HELP_REFERENCE.md` ("Trade Record"); *Starts*, *Out* and *Wins* are information only; newest trade first; older years only on request; no grade for today in the first weeks after a trade (the owner said 4 to 6); first initials and every piece in the list, never "+1".
- **Decisions (assistant, changeable):** six weeks, not four: compared with the grade a year after the trade, the points part was 2 or more letters off in 20% of the owner's trades after four weeks and in 13% after six; two leagues are read at a time, so that the first trades show after seconds; in a league the owner left, the last date is the end of the last season there; a pick traded after the regular season has its spot by the standings of that day, as Portfolio Summary shows it; the example on the "?" card is +2 +1 +1, because it has to add up to the A+ (+4) on the scale above it.
- **Found while testing:** a trade made during the fantasy playoffs counted a late 1st as an average one on the trade date (A+, then B− four days later); four of the owner's trades change with the rule above. The section also waited for this season's player totals, which it does not need and which do not exist before Week 1, so it would have stayed empty from the spring on.
- **Files:** new `trade_replay.js`, `trade_record.js`, `trade_record_store.js`, `trade_record_view.js`, `trade_record.css`, `test_trade_replay.js`, `test_trade_record.js`, `test_trade_record_store.js`, `help/images/record-trade.png`, `help/images/record-grade.png`; changed `app.js`, `best_deals_view.js` (reads trades from the same store), `index.html`, `help_cards.js` (`data-card`), `capture_help_images.js`, `help/trades.html`, `help/index.html`, `help/guide.css`, `prepare_command_center_pages.js`, `test_command_center_browser.js`, `version.js` (1.68.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Checked against the research:** the app's rules gave the same letters as the research for all 161 trades, and the same values, records, playoff games and points, before the four trades above changed. The replay gives Sleeper's own record for 1,007 of 1,028 team seasons; the other 21 are one best ball league.
- **Checked with the owner's leagues in a browser:** a first visit read this season and last in about 3 minutes (about 1,700 calls in two parts), with the first trades after seconds; 2022 to 2024 took 204 seconds and 1,870 calls; at most 601 calls in any 60 seconds, none refused. A later visit shows the trades after 0.7 seconds and is done after 5. 166 of 209 trades have a grade: the 161 of the research and 5 from leagues the owner left. On a phone setting four times slower, the longest pause was 0.13 seconds. The values of all 11 picks and 78 players compared are the ones of the Market view.
- **Tests (locally run by the assistant):** Node 1,365 of 1,365. Browser 476 of 482 in the last full run. Five failures were the new season preview tests: their pattern expected normal spaces, and the list now keeps a name on one line with non-breaking ones. The pattern was corrected, and all Trade Record and Trade Desk tests then passed (40 of 40, each run twice). The sixth was the automatic refresh test, which ran into its 30-second limit and then passed 5 of 5 times. In an earlier full run the Commissioner bonus pick test did not find a row while other work ran on the computer; it then passed 40 of 40 times, as on `main`, and in the last full run. Python is unchanged and was not run.
- **Known limitations:** "without it" is an estimate and assumes no other move instead. There are no prices before April 2022 and none in January 2023. The browser can clear saved seasons; they are then read again.
- **Next:** Seasons and What works (third pull request, 1.69.0).
- **Rollback:** revert the commit. What the browser saved (`scc-seasons-v1`) is then unused.
- **Status:** merged by the owner as #268 (`c911f2d`) on 2026-12-31. CI: 1,365 Node tests and all 482 browser tests passed, also on `main`. Deployed as 1.68.0: all 199 live files are the tested ones, and the page and the guide open without errors.

### TRADE-RECORD.1 — A safe pace for Sleeper, and older data (2026-12-31)

- **Objective (#224, owner's plan):** first of three pull requests for the trade record. It reads many seasons, so the app first gets one limit for all calls to Sleeper, and the prices and injuries back to 2022.
- **Branch / baseline:** `feature/sleeper-pace` from `main` at `ef8e23b` (built on #266 before its merge; same content).
- **Decisions (owner):** prices from the research, back to April 2022, may be in the public code. The pace comes first.
- **Decisions (assistant, changeable):** at most 600 calls a minute with reading in the background; 15 minutes of rest when Sleeper refuses; the limit counts in `fetch` itself, so no loader can be forgotten.
- **Files:** new `sleeper_pace.js`, `test_sleeper_pace.js`, `player_value_history_2022.jsonl`, `player_week_status_2022.json` to `_2025.json`; changed `best_deals_view.js`, `index.html`, `collect_week_status.py`, `test_week_status.py`, `lineup_checks.js`, `test_lineup_checks.js`, `test_value_history.js`, `test_saved_files.js`, `test_command_center_browser.js`, `prepare_command_center_pages.js`, `refresh-player-market-values.yml`, `version.js` (1.67.1), `VERSIONS.md`, `HELP_REFERENCE.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1,328 of 1,328, Python 56 of 56. Browser 464 of 466 in the full run. The automatic refresh test ran into its 30-second limit and then passed 5 of 5 times. The "Could rise" test of Best Deals read the deals before they were there; it did so before this change too (1 of 25 runs on the old code, 2 of 25 on the new). It now waits for them and passed 45 of 45 times. Checked with the owner's account: a first visit of Best Deals made 2,081 calls in 3.5 minutes, 601 at most in any 60 seconds (its own limit before allowed 720), none refused, and the page's own count was the same as the one from outside. Two tabs at once are covered only by a test with a made-up clock. The injury letters of the four old seasons are the ones the research used, for all 3,790 players.
- **Known limitations:** the limit counts per page, so what two open tabs show at once adds up; reading in the background shares one rate between tabs. Programs outside the app, and other people on the same connection, are not counted. The older prices have a hole in January 2023.
- **Rollback:** revert the commit. The data files are not used by anything else yet.
- **Status:** merged as #267 (`7bb6fff`) after all CI checks passed (466 browser and 1,328 Node tests, and the Python tests of the market values job); version 1.67.1 deployed. All 192 files of the live site were the ones of `main`.

### TRADE-DESK.1 — One section for the trade tools (2026-12-31)

- **Objective (owner request):** a smaller Teams page: the trade sections become one that opens to show them, with room for the trade record (#224).
- **Branch / baseline:** `feature/trade-desk` from `main` at `b23c175`.
- **Decisions (owner):** one section for Trade Suggestions, Best Deals, Title Profile, Sell Now and Buy Now, built before the trade record.
- **Decisions (assistant, changeable):** the name Trade Desk; Trade Suggestions stays first, because the owner once asked for it not to be buried; the desk starts closed and then opens as it was left; closing it closes the tool inside; a closed row has no "?".
- **Found while testing:** in the slim "Trade Suggestions" row the "?" was exactly in the middle at 390 px, so a tap there opened the help instead of the tool. It now shows only in an open tool; the desk's own "?" opens the whole guide.
- **Files:** `index.html`, `nav.js`, `nav.css`, `trade_partners.css`, `trade_partners_view.js`, `best_deals_view.js`, `title_plan_view.js`, `title_signs_view.js`, `trade_targets_view.js`, `capture_help_images.js`, `help/trades.html`, `test_command_center_browser.js`, `version.js` (1.67.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1,315 of 1,315. Browser 462 of 464 in the full run: the automatic refresh test ran into its 30-second limit, and a theme test did not find its button after a reload while other work ran on the computer; both then passed 5 of 5 times on their own. With the owner's leagues at 320, 390 and 1280 px: Portfolio Summary starts at 195 px instead of 547 on a phone.
- **Known limitations:** each trade tool is one tap further away. Opening another section on Teams closes the desk, and it is then remembered as closed.
- **Rollback:** revert the commit; the saved open or closed state is then ignored.
- **Status:** merged as #266 (`ef8e23b`) after all CI checks passed (464 browser and 1,315 Node tests); version 1.67.0 deployed. All 186 files of the live site were the ones of `main`, and the desk opens with its five tools for the owner at 320 and 1280 px, without errors.

### ROSTER-SORT.1 — Sort rosters by season or market rank (2026-12-31)

- **Objective (owner request):** sort the rosters in Portfolio Summary by this year's performance or by market value, one selection for all leagues that have one.
- **Branch / baseline:** `feature/roster-sort` from `main` at `531915a`.
- **Decisions (assistant, changeable):** the column headings are the buttons, tiny and with a small arrow (owner); the season's rank stays the default; position groups stay; the choice is kept in this browser (`scc_roster_sort_v1`).
- **Files:** `app.js`, `portfolio_history.js` (`rosterGroups`), `portfolio.css`, `test_portfolio_history.js`, `test_command_center_browser.js`, `version.js` (1.66.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1,315 of 1,315. Browser 459 of 460 in the full run; the automatic refresh test ran into its 30-second limit while six tests ran at once, and then passed 6 of 6 times on its own. With the owner's leagues all 21 dynasty rosters follow after one tap, at 390 and 1280 px.
- **Known limitations:** redraft, keeper and Chopped rosters have no market ranks and keep the season's order. While market ranks load, or when they fail, the order is the season's.
- **Rollback:** revert the commit; the saved choice is then ignored.
- **Status:** merged as #265 (`b23c175`) after all CI checks passed (460 browser and 1,315 Node tests); version 1.66.0 deployed. All 186 files of the live site were the ones of `main`, and all 21 dynasty rosters of the owner follow after one tap, at 320 and 390 px, without errors.

### CACHE.1 — No mix of old and new files after a release (2026-12-31)

- **Objective (owner):** the owner's local page failed with "seasonEnd is not a function". The browser had kept a `portfolio_history.js` from before #256 beside new files. On the live site the same could happen for up to ten minutes after a release.
- **Branch / baseline:** `feature/saved-files` from `main` at `17c931f` (built on #263 before its merge; same content).
- **Root cause:** confirmed by loading the page with the old file, which gives exactly this error. The local server sends no rule for saved files, so the browser makes one up; GitHub Pages says ten minutes.
- **Decisions (assistant, changeable):** a mark of each file's content instead of the site's version, so unchanged files stay saved; only when packaging, so the pages in the repository stay readable.
- **Files:** new `serve_local.py`, `test_saved_files.js`; changed `prepare_command_center_pages.js`, `version.js` (1.65.1), `VERSIONS.md`, `test_command_center_browser.js`, `LOCAL_TESTING.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1,314 of 1,314. Browser 455 of 457 in the full run. One failure was real: a test wanted a packaged page to be the same as in the repository to the letter; it now ignores the marks. The automatic refresh test ran into its 30-second limit. Both then passed 4 of 4 times on their own.
- **Checked with a real browser:** it visits the packaged site with the old file, the file is replaced, and it comes back. Without the marks it shows the owner's error; with them all 34 leagues load, and only the changed file is loaded again.
- **Known limitations:** the page itself can still be up to ten minutes old; it then asks for the files it belongs to, which the browser usually still has. Data files and pictures have no mark; data is always asked for anew.
- **Rollback:** revert the commit.
- **Status:** merged as #264 (`531915a`) after all CI checks passed (457 browser and 1,314 Node tests); version 1.65.1 deployed. All 186 files of the live site were the ones of `main`, all 113 script and style addresses of the page have their mark, and the owner's 29 leagues load without errors.

### YEAR.4 — Today outside the season (2026-12-31)

- **Objective (#209, owner's plan):** Today is useful when there are no lineups to set. Last part of "Works all year".
- **Branch / baseline:** `feature/today-offseason` from `main` at `8bf81c5`.
- **Decisions (owner, plan):** leagues renewed and waiting, next drafts with dates, open trading, biggest value moves of my players, in place of the lineup boxes.
- **Decisions (assistant, changeable):** the app still opens on Today; only dynasty and keeper leagues count as waiting, because redraft and Chopped leagues start over; the boxes also show when only the shown leagues are finished; three drafts and three moves each way; only clear moves; a draft whose day passed without starting has no date.
- **Found in Sleeper:** none of the owner's 2027 leagues exists yet, so at first only the second and third box show.
- **Files:** new `today_offseason.js`, `today_offseason_view.js`, `today_offseason.css`, `test_today_offseason.js`; changed `app.js`, `nav.js`, `league_seasons.js` (the previews move draft days on a year), `index.html`, `prepare_command_center_pages.js`, `test_league_seasons.js`, `test_command_center_browser.js`, `version.js` (1.65.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1,312 of 1,312. Browser 456 of 457 in the full run; the automatic refresh test ran into its 30-second limit while six tests ran at once, and then passed 6 of 6 times on its own. Viewed with the owner's real leagues in the offseason and renewed previews at 390 px.
- **Known limitations:** Sleeper's real answers after renewal are unknown until the first league is renewed. Trade deadlines of the running season are not on Today.
- **Rollback:** revert the commit.
- **Status:** merged as #263 (`17c931f`) after all CI checks passed (457 browser and 1,312 Node tests); version 1.65.0 deployed. All 186 files of the live site were the ones of `main`, and the owner's 29 leagues load without errors.

### PRACTICE-REPORTS.3 — HB is RB, and WR/CB fits WR and CB (2026-12-31)

- **Objective (owner decision):** a practice report is no conflict only because sites name the same position differently.
- **Branch / baseline:** `feature/position-names` from `main` at `3719c1d` (built on #261 before its merge; same content).
- **How:** `positions_agree` (`nfl_report_evidence_validation.py`) is the one rule between sources: HB is RB, and a combined label fits each of its parts. The three Python checks use it. `nfl_injury_matching.js` has the same rule between a report and Sleeper. Sleeper lists Travis Hunter as DB with WR as second position, so a combined label is also compared with `fantasy_positions`.
- **Safeguards kept:** team and name still have to match, and a combined label needs the whole name, never a similar one. RB and WR, HB and FB, or WR and CB from two sources still conflict. Two players who both fit stay undecided.
- **Files:** `nfl_report_evidence_validation.py`, `nfl_page_evidence.py`, `nfl_positive_verification.py`, `nfl_injury_matching.js`, `build_nfl_injury_staging.js`, their five test files, `version.js` (1.64.2), `VERSIONS.md`, `HELP_REFERENCE.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Checked with the live file of Week 17:** its reports run through the new checks, matching and merging. 3 of 100 player cards change: Chase Brown (FP, FP, FP), Samaje Perine (LP, LP, FP) and Travis Hunter (LP, LP, LP). The other 97 are identical.
- **Tests (locally run by the assistant):** Python 742 of 742. Node 1,307 of 1,307. Browser 450 of 452 in the full run; the automatic refresh test and the Title Profile progress test failed on timing while six tests ran at once, and then passed 6 of 6 times each on their own.
- **Known limitations:** the site shows it after the next update of the practice reports, not with the deployment. The replay used the stored reports; the real collection after the merge gave the same result.
- **Rollback:** revert the commit.
- **Status:** merged as #262 (`aa8ba46`) after all CI checks passed (452 browser and 1,307 Node tests); version 1.64.2 deployed. The update started afterwards (run 53068305424) was published as `8bf81c5`: 208 entries, 206 matched. On the live site, at 390 and 1280 px, Chase Brown shows FP, FP, FP, Samaje Perine LP, LP, FP, Travis Hunter LP, LP, LP and CeeDee Lamb DNP (Estimated), DNP. No day of the 100 matched players is a conflict; 15 are estimated. A scheduled update that ran during the merge was blocked with `BASELINE_CHANGED`, as intended.

### PRACTICE-REPORTS.2 — "Estimated" instead of "Conflict" (2026-12-31)

- **Objective (owner decision):** when all reports of a practice day give the same status and only some call it an estimate, show that status with "Estimated" instead of "Conflict".
- **Branch / baseline:** `feature/estimated-practice` from `main` at `813548e`.
- **How:** only in how the page reads the reports, `nfl_staging_practice_adapter.js` (`estimateDiffers`). Collecting, keeping and publishing are unchanged: the reports file still has these entries as conflicts without a status. The rule looks at all reports kept for the day. Another status, another player, positions that do not fit, an unknown estimate or a conflict without a visible reason all stay "Conflict".
- **Also:** an estimated day is not compared with an actual one, so the trend stays "uncertain", with that reason. The source details say how many days some reports call an estimate. Lineup cards write "Est." below the status, which was only in a tooltip before. Lineup suggestions treat both the same and do not change. On player cards the days now start at the same height, also when only one has a word below it.
- **NAV.1B (owner request, same batch):** one of the Vikings accounts has Bijan Robinson (Sleeper id 9509) instead of Justin Jefferson on its Players tab. Its Vikings look and celebration stay. `theme.js` marks the account, `nav.js` reads that mark before the team's.
- **Files:** `nfl_staging_practice_adapter.js`, `app.js`, `index.html`, `player_card.css`, `theme.js`, `nav.js`, `version.js` (1.64.1), `VERSIONS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`, `test_nfl_staging_practice_adapter.js`, `test_nfl_beta_publication_decision.js`, `test_command_center_browser.js`.
- **Checked with the live file of Week 17:** of 297 practice days of 99 players exactly 15 changed, the ones that only differ on the estimate. The others are identical.
- **Tests (locally run by the assistant):** Node 1,303 of 1,303. Browser 451 of 452 in the full run; the automatic refresh test ran into its 30-second limit while six tests ran at once, and then passed 20 of 20 times on its own.
- **Known limitations:** the sites also name positions differently, and that is a rule about who the player is, so it was left alone. Chase Brown and Samaje Perine (HB and RB) still show "Conflict" on 6 days. Travis Hunter (CB and WR/CB) and Jarrett Kingston (G/T and OT) are not matched to a player at all, so Hunter shows "Awaiting Report" although he was limited on all three days.
- **Next:** the owner decides whether HB counts as RB, and whether a combined position such as WR/CB fits each of its parts.
- **Rollback:** revert the commit.
- **Status:** merged 2027-01-01 01:01 UTC as #261 (`3719c1d`) after all CI checks passed (452 browser and 1,303 Node tests). Its deployment succeeded; checked on the live site together with 1.64.2.

### TITLE-PROFILE.4 — The chance to reach the championship game (2026-12-31)

- **Objective (owner request, #250):** Title Profile and its plans go by the chance to reach the championship game instead of winning it. Owner: getting there is nearly as valuable as winning, and nobody knows what happens in the one week of the final.
- **Branch / baseline:** `feature/championship-game` from `main` at `8a2c923`. Started on `feature/title-signs`, whose code is identical to that merge.
- **How it works:** a team's strength is the same kind of sum as before. Two teams are drawn from it, one after the other, so the chances of a league add up to 2 and an average team of 12 has 17%.
- **Learned again:** the weights come from the two finalists of 2,945 leagues (1,442 for the season after, 3,713 for after the rookie draft). They changed little. The finalists of 2026 are known, so the note about unfinished title games is gone.
- **Tested on seasons the weights had not seen,** six groups: 2026 expected 5.2, 8.6, 12.0, 16.1, 22.2, 37.2%, reached 3.1, 6.6, 11.8, 15.9, 24.1, 39.9%. For the season after, 2025: expected 6.8, 10.5, 13.5, 16.9, 21.4, 32.2%, reached 4.2, 8.7, 11.9, 17.9, 24.3, 34.2%. The largest miss is 2.9 points; the approved plan asked for about 2 points on chances half as large.
- **Trades measured again** (8,538 trades of the 2025 offseason): teams whose trades raised their chance by 5 points or more went from 18.4 to 28.2%, and 27.9% got there (797 teams); for the season after from 22.5 to 31.4%, and 32.4% (207 teams). The rules for trades stayed: picks count nothing for the next season and little for the one after. Jumps of 15 points or more came out smaller (42.4% expected, 35.8% real, 106 teams); the plan says so from there on, before from 10.
- **Decisions (assistant, changeable):** a trade must now add 2 points instead of 1, because the chance is about twice as large, so the bar is the same. Under 1 point still says "about the same". A sentence says percents instead of "1 in 4" where both numbers would be the same or one is above 35%. The section keeps its name.
- **Fixed on the way:** under the score in Team Outlook the average was cut off at 390 px, also in the version before. The test now looks at the text and not only at its box.
- **Files:** `title_chance.js`, `title_plan.js`, `title_profile_view.js`, `title_plan_view.js`, `title_profile.css`, comments in `trade_partners.js` and `trade_partners_view.js`, `index.html`, `version.js` (1.64.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`, `test_title_chance.js`, `test_title_plan.js`, `test_command_center_browser.js`.
- **Tests (locally run by the assistant):** all 1,290 Node tests passed. Browser: 448 of 449 passed in the full run; `automatic refresh retrieves and displays a newer staging snapshot` failed there and passed 4 of 4 times when run alone, as in earlier batches. Packaging passed. The version check passed.
- **Checked with the owner's real leagues:** 1,428 chances and 336 plan steps are the same as in a separate calculation. Of the trades in the plans before, 38 of 42 (Win now), 30 of 32 (Build) and 33 of 36 (Both) are still there. A Win now plan adds 12.3 points on average for 2027, a Build plan 6.0 for 2028. A plan takes 1 to 3 seconds as before. Looked at in dark at 320, 390 and 1280 px; light is covered by the browser tests.
- **Known limitations:** weak teams get there a little less often than expected and strong ones a little more. How large jumps are held back was chosen on the same trades it was tested on. From the start of the season the numbers pause (#255).
- **Next:** the trades of the 2026 offseason as a second check of what a trade does; the yearly check in January.
- **Rollback:** revert the commit; nothing is saved in the browser.
- **Status:** merged 2027-01-01 00:12 UTC as #259 (`7e9ed19`) after all CI checks passed (449 browser and 1,290 Node tests); version 1.64.0 deployed. All 183 files of the live site were the ones of `main`; with the owner's account a plan was built in 1.4 seconds, without errors.

### TITLE-PROFILE.3 and PLAYER-CARD.7 — Players who could outscore their price; week numbers and bye (2026-12-31)

- **Objective (owner request, #250):** the third step of Title Profile, players who could score more than their price says; and on a player card all 17 week numbers under the points, with a sign for the bye.
- **Branch / baseline:** `feature/title-signs` from `main` at `53d9b79`.
- **Decision (owner):** not to wait for the end of the 2026 season. The signs are judged by points per game, and 16 weeks are enough for that. Also from the owner: the goal is a team that reaches the championship game, because Week 17 is one week of luck (see Next).
- **Checked first:** the first study used draft prices of August. The app has market prices, so the test was repeated with those of January, May and August, and at the end with the module and the inputs of the app. A hit is 4 or more PPR points a game above the price in the season after. With a sign: 26% of 61 (January), 29% of 126 (May), 29% of 126 (August). Without: 6, 11 and 13%. In 2026 alone 32, 35 and 35% against 12, 11 and 12%; the plan asked for a lead of 3 points. With limits chosen on earlier seasons only: 26, 32 and 30% against 9, 14 and 15%.
- **Changed from the plan:** the limit for the season is 3 points above the price instead of 1, because every choice on earlier seasons from January and May prices came out there. The warnings (new team, missed games) are gone: with a sign they made no difference. With the warnings and the old limit, the lead in 2026 at January prices would have been only 2 to 3 points.
- **Found:** most of the players are 27 or older, because market values fall with age faster than points. They help next season's lineup, not the years after, so a Build plan does not name them, and the screen says so.
- **Decisions (assistant, changeable):** free agents first, then the biggest help for my lineup; under a plan only players who scored above their price and add half a point a week or more; no list during a season before Week 14 is over. On the chart a moon for the bye, *Week* and *Bye* on one line below the numbers, and no dash in the bye.
- **Bye weeks:** from the season schedule and the team he was on at the time. Of 273 players with a market value 267 have exactly one, and the other six changed teams.
- **Files:** new `title_signs.js`, `title_signs_view.js`, `test_title_signs.js`; changed `title_profile_view.js`, `title_plan_view.js`, `title_chance.js` (exports `lineup`), `title_profile.css`, `player_card.js`, `player_card_view.js`, `player_card.css`, `app.js`, `index.html`, `version.js` (1.63.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`, `test_player_card.js`, `test_command_center_browser.js`.
- **Tests (locally run by the assistant):** all 1,289 Node tests and all 449 browser tests passed in the full run. Version check and packaging passed. With the owner's real leagues, today's 19 players and their numbers are the same as in a separate calculation; the view opens in under a second and redraws in about 50 ms at a quarter of the speed. Looked at in dark at 320, 390 and 1280 px; light is covered by the browser tests.
- **Known limitations:** three of four players with a sign still don't make it, and in 2025 the signs helped little. The second sign alone is rare (8 to 27 players in five seasons). The rule was found on the same five seasons, apart from the test with earlier seasons only. Prices are not those of your own league.
- **Next:** chances to reach the championship game instead of winning it. A first test on the same leagues says it can be predicted about as well (2026, best sixth of teams: expected 38%, reached it 40%). The effect of trades has to be measured again for it.
- **Rollback:** revert the commit; nothing is saved in the browser.
- **Status:** merged 2026-12-31 as #258 (`8a2c923`) after all CI checks passed (449 browser and 1,289 Node tests); version 1.63.0 deployed. All 183 files of the live site are the ones of `main`.

### PRACTICE-REPORTS.FIX.1 — One cleared-up conflict blocked every practice report (2026-12-31)

- **Objective (owner request):** the update of 2026-12-31 23:33 UTC (run 53056052440) was blocked with `INVALID_PARTICIPATION`, so the site had no Thursday reports for Week 17.
- **Branch / baseline:** `fix/practice-report-conflicts` from `main` at `8a2c923`.
- **Root cause:** two Wednesday entries had been published as conflicts, without a status, because one source called the practice an estimate and another did not. In the next update the sources agreed. `nfl_staging_preservation.js` keeps such a conflict for the week, still without a status, but the event's own check says "agrees" again. The publication check allowed a missing status only together with a conflict in the same update, and one such event blocks all others.
- **Change:** `nfl_beta_publication_decision.js` also allows a missing status for a conflict kept from earlier in the week. The label alone is not enough: the evidence stored with the event must show two different statuses, or an estimate against none. A conflict about who the player is still blocks, and so does a missing status without a conflict. The page shows such an entry as "Conflict", as before.
- **Files:** `nfl_beta_publication_decision.js`, `test_nfl_beta_publication_decision.js`, `DEVELOPMENT_LOG.md`. Nothing that the page loads, so no new version number.
- **Tests (locally run by the assistant):** the blocked run was repeated with its own files: blocked before the change, approved after it. All 1,297 Node tests passed, 8 of them new; two of them fail without the change. Packaging passed. The live page with the blocked update in place of its reports file: no errors, and 75 players with a Thursday status instead of none.
- **Known limitations:** the update of 2026-12-29 02:45 UTC was blocked with the same code, and the next one went through. Its files are gone, so the cause could not be compared. An entry stays a conflict for the rest of the week even when the sources agree again. All 15 conflicts of this update are only about "estimated", with the same status in every source.
- **Next:** after the merge, run the update again or wait for the next scheduled one.
- **Rollback:** revert the commit.
- **Status:** merged 2027-01-01 00:18 UTC as #260 (`4459dbb`) after all CI checks passed (449 browser and 1,298 Node tests). Snapshot validation does not start on `fix/` branches, so it was run by hand and passed. The update started right after the merge (run 53061982739) was published: 208 entries, 92 of them for Thursday.

### TITLE-PROFILE.2 — Title Profile, step 2: Build my plan (2026-12-31)

- **Objective (owner request, #250):** in an open league of Title Profile, up to three trades that raise the title chance, the effect of each on both seasons, when to make it, and what would lower the chance.
- **Branch / baseline:** `feature/title-plan` from `main` at `c7addfd`.
- **Changed first, the chance itself:** last season's points and the age of the team became the points each player should score at his age, by the table Trade Suggestions already uses. That was better in all five tests on seasons not seen before (2024 to 2026 for the next title, 2025 and 2026 for the one after), also with an age table from the seasons before 2025 only. Six groups for 2026: expected 2.3, 3.9, 5.5, 7.6, 10.9, 20.3%, won 1.5, 3.3, 5.7, 7.7, 11.8, 20.7%. Chances on screen therefore differ by some points from version 1.60.0.
- **Checked before any screen, what a trade does:** the first version of the plan moved chances as if a trade made a team what it then looks like. The plan for one league went from 13 to 31% for the season after, mostly through picks. So the 8,538 trades of 809 leagues in the 2025 offseason were applied to their January teams and compared with the next two titles. For the next title, points and value of a trade count as expected and picks count nothing. For the season after, points count 60% and picks 20% of what they say about a team. Very large jumps came out smaller and are held back. With these weights, teams whose trades raised their chance by 5 points or more went from 11.1 to 19.2% and won 20.3% (345 teams), and for the season after from 13.3 to 21.0% and won 23.2% (76 teams). This replaces the limit in the approved plan that the effect of a trade was not tested. It is one offseason, and the weights were chosen on the same trades.
- **Decisions (owner):** a plan may ask for a running back at any time, for both seasons, while all other sections keep the "last piece" rule (first only for the next season; the owner allowed Build plans too after seeing that Win now plans did more for the season after in 8 of 20 leagues); one goal per league; every goal says what it means for both seasons.
- **Decisions (assistant, changeable):** a trade must raise the goal by 1 point and may not cost more in the other season than it brings; the time of year decides only when it is usually worth 3% of the trade; later trades are in order of their month; a player the plan sends is no example of what would lower the chance; the plan stays until teams, values, goal or day change.
- **Backs in Build plans, and a search that misses nothing:** with backs allowed, one league had no Build trade left although it had one before. The search works out only the 300 most promising trades with each manager, and its first guess counted points of players who would sit on the bench. The guess now goes by my lineup, and when no manager has a trade, every trade is worked out before the plan ends, so "No fair trade" is true. In the owner's 20 leagues a Build plan now adds 3.1 points on average for the season after (1.5 without backs), and 3 leagues have no Build trade instead of 6.
- **Files:** new `title_plan.js`, `title_plan_view.js`, `test_title_plan.js`; changed `title_chance.js`, `title_profile_view.js`, `title_profile.css`, `trade_partners.js` (`judge`), `trade_partners_view.js`, `trade_targets_view.js`, `index.html`, `version.js` (1.62.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`, `test_title_chance.js`, `test_trade_partners.js`, `test_command_center_browser.js`.
- **Fixed on the way:** Best Deals never counted "rookies usually gain value now", because `pieceSeason` asked the wrong list for a player's first year (found in step 1). It matters from mid-September to the end of November.
- **Tests (locally run by the assistant):** all 1,278 Node tests and all 440 browser tests passed in the full run. Version check and packaging passed.
- **Checked with the owner's real leagues:** 476 chances and 220 plan steps against a separate calculation, largest difference 0.01 points. All 310 trades of Trade Suggestions (every goal), 201 Best Deals and the rows of Buy Now and Sell Now are the same as before this batch. A plan takes 1 to 3 seconds on a computer, 4 to 10 on a phone setting four times slower and up to 16 on one six times slower. Looked at in dark at 320, 390 and 1280 px, and in light at 320 px with made-up teams.
- **Known limitations:** a plan does not know what a manager will accept. In 2 of the owner's 20 leagues a Win now plan still raises the season after more than a Build plan, because trades are chosen one after another. Rookies count with their value only. From the start of the season the numbers pause (#255).
- **Next:** the 2026 title games into the study once they are final; step 3, players who could outscore their price, only if the signs still hold; the trades of the 2026 offseason as a second check of what a trade does.
- **Rollback:** revert the commit; `scc_plan_ms_v1` in the browser is only the time of the last run.
- **Status:** merged 2026-12-31 as #257 (`53d9b79`) after all CI checks passed (440 browser and 1,278 Node tests); version 1.62.0 deployed and checked. All 181 files of the live site are the ones of `main`. With the owner's account at 390 and 1280 px, 20 leagues have their chances and both plans of the first league were built in 1.3 to 2.1 seconds, without errors. With the account name changed to a normal one in the loaded page, the section is hidden.

### LIVE-OFFSEASON.1 — How the season ended, on Live (2026-12-31)

- **Objective (owner request):** the Live tab after the season "doesn't look good": only a note and, for some accounts, the Timberwolves. It now shows how the season ended. Placed before "Build my plan" (#250) because the regular season ends on January 10.
- **Branch / baseline:** `feature/live-offseason` from `main` at `9ef85ad`.
- **What the owner saw:** the rehearsal page `?season=offseason`, which uses the finished 2025 season on purpose, so it said "Week 1 of 2026". With Sleeper's status set to a finished 2026 season the app says 2026 and 2027. The rehearsal pages now say which season they use.
- **Decisions (assistant, changeable):** titles and top 3 open, all other leagues folded; the section is open at first; same leagues as the filters, plus guillotine leagues that chopped the team and leagues renewed without teams yet, which count as empty by then; no new requests.
- **Root cause of a second problem, found while checking:** a playoff box unticked in December ("Out") would have hidden 22 of 25 finished leagues on every tab after the season, while the boxes themselves are hidden then. The boxes now count only while they show.
- **Files:** new `season_results_view.js`; changed `app.js`, `portfolio_history.js`, `index.html`, `ux_improvements.css`, `version.js` (1.61.0), `VERSIONS.md`, `HELP_REFERENCE.md`, `help/games.html`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `LOCAL_TESTING.md`, `DEVELOPMENT_LOG.md`, `test_portfolio_history.js`, `test_command_center_browser.js`.
- **Tests (locally run by the assistant):** 1,260 Node tests passed. Browser: 433 of 434 passed in the full run; `automatic refresh retrieves and displays a newer staging snapshot` failed there and passed when run alone, as in earlier batches. The new tests passed 60 of 60 times when repeated; the one for the playoff boxes fails without the fix. Version check and packaging passed. In the owner's finished 2025 season all 28 places are the ones of the Trophy case; looked at in 320, 390 and 1280 px.
- **Checked, no change needed:** with a simulated 2026 offseason today, Today says "NFL schedule unverified": Sleeper has no kickoff times for Week 18 yet (`flex-schedule`). The finished 2025 schedule passes the same check.
- **Known limitations:** a league you left before it was renewed is only in the Trophy case. Today stays nearly empty until YEAR.4. The rehearsal pages move to 2026 once its leagues are finished.
- **Rollback:** revert the commit; nothing is saved in the browser.
- **Status:** merged 2026-12-31 as #256 (`c7addfd`) after all CI checks passed; version 1.61.0 deployed and checked.

### TITLE-PROFILE.1 — Title Profile, step 1: title chance and past winners (2026-12-31)

- **Objective (owner request, #250):** a premium feature that shows how likely each dynasty team is to win the title in the next two seasons, how it compares with past winners, and moves that raise the chance. Three steps, before YEAR.4: this one, "Build my plan", and players who could outscore their price.
- **Branch / baseline:** `feature/title-profile` from `main` at `57ba656`.
- **Checked first:** the app's own code was run over 2,945 past leagues, each as it was in January 2023 to 2026, with the league's own lineup and main scoring settings, market values of that time and pick prices by slot. Weights from earlier seasons, tested on 2026 (1,176 leagues), six groups: expected 2.2, 3.8, 5.5, 7.6, 10.9, 20.7%, won 1.8, 3.4, 5.6, 7.9, 11.4, 20.5%. The season after, tested on 2025 (657 leagues): expected 3.3, 5.3, 6.7, 8.4, 10.6, 16.3%, won 3.1, 4.8, 6.8, 8.1, 11.0, 16.9%. That is within the limit set in the plan (about 2 points) and at least as good as the first study.
- **Changed from the plan:** best ball dynasty leagues get a number. The plan left them out as too few; there are 325 in the data, and the chances fit there as well. The nine measures are new: only those that went the same way in every season tested are shown, six for the next title and three for the one after. "Not too much in quarterbacks" and "good weekly lineups" from the concept did not qualify or were not tested this way.
- **Decisions (owner):** goals always name their season on every screen; one goal per league shared by all trade sections; running backs may come first in a plan for the next season (step 2).
- **Decisions (assistant, changeable):** a number needs 14 played weeks, 10 to 14 teams and two quarterback spots; after the rookie draft next season goes by points and value with weights from 2,891 leagues in Week 1; the section follows Best Deals.
- **Files:** new `title_chance.js`, `title_profile_view.js`, `title_profile.css`, `test_title_chance.js`; changed `trade_partners.js`, `trade_partners_view.js`, `trade_partners.css`, `trade_targets_view.js`, `best_deals_view.js`, `team_outlook_view.js`, `player_card.js`, `player_card_view.js`, `app.js`, `index.html`, `prepare_command_center_pages.js`, `version.js` (1.60.0), `VERSIONS.md`, `help/trades.html`, `help/images/trades-league.png`, `HELP_REFERENCE.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`, `test_player_card.js`, `test_trade_partners.js`, `test_command_center_browser.js`.
- **Tests (locally run by the assistant):** 1,259 Node tests passed. Browser: 427 of 428 passed in the full run; `automatic refresh retrieves and displays a newer staging snapshot` failed there and passed when run alone, as in earlier batches. After that run one fix with its own test and one sentence were added; the Node tests and all 10 browser tests of this section passed again, the rest of the browser tests were not repeated. Version check and packaging passed.
- **Checked with the owner's real leagues:** 476 chances against a separate calculation, largest difference 0.2 points. All trades of Trade Suggestions (every goal), Best Deals, Sell Now and Buy Now are the same as in version 1.59.2; only words changed. The section opens in about 1.3 seconds and asks Sleeper only for the picks Trade Suggestions needs too. Looked at in dark at 320, 390 and 1280 px, and in light at 320 px with made-up teams.
- **Found while checking:** a section left and opened again while it still worked could stay on "Working out"; it now goes on with what is missing. The screen now says that the 2026 title games were not final when the numbers were made.
- **Found, not changed:** Best Deals never counts "rookies usually gain value now" for or against a trade, because `pieceSeason` in `trade_targets_view.js` asks `playerInfo` for `years_exp`, which it does not have. This matters only from mid-September to the end of November
- **Known limitations:** the 2026 titles in the data are the two finalists until Week 17 is final; then the weights are worked out again. Past leagues had only the main scoring settings saved. During a season there is no chance for that season. The weights are the same for every league. The section is hidden, not protected (#231).
- **Rollback:** revert the commit; nothing is saved in the browser.
- **Status:** merged 2026-12-31 as #254 (`9ef85ad`) after all CI checks passed (429 browser and 1,259 Node tests); version 1.60.0 deployed and checked. Chances during a season are issue #255.

### LEAGUE-LOGO.1 and SPEED.1 — The league's logo, and faster loading (2026-12-31)

- **Objective (owner request):** show the league's logo at the top right of an open league, above the place. Then, in the same pull request, faster loading: the owner found the first load slower since Best Deals.
- **Branch / baseline:** `feature/league-logo` from `main` at `aa76f19`.
- **Decisions (assistant, changeable; size by the owner):** 62 px with rounded corners, from the picture the league has on Sleeper. Leagues without one (4 of the owner's 29) and pictures that do not load show nothing and keep the old layout.
- **Files:** changed `app.js` (`appendLeagueLogo`, SPEED.1), `best_deals_view.js`, `nfl_league_projections.js`, `test_nfl_league_projections.js`, `ARCHITECTURE.md`, `portfolio.css`, `version.js` (1.59.2), `VERSIONS.md`, `test_command_center_browser.js`, `DESIGN_SYSTEM.md`, `HELP_REFERENCE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** 1,247 Node tests passed. Browser: 418 of 419 passed in the full run; `automatic refresh retrieves and displays a newer staging snapshot` failed there and passed when run alone, as in earlier batches. Version check passed. Looked at with the owner's real leagues at 390 and 1280 px.
- **SPEED.1, measured with the owner's 29 leagues and the same recorded answers:** the first load took the same time before and after Best Deals (3.4 to 3.5 seconds, 116 requests). The slow part was opening Best Deals, 9 seconds. It worked out all market prices again for every trade idea.
- **SPEED.1, changes:** market prices, a player's league projection and the schedule check are kept instead of repeated; the player list and season stats load next to the rosters, not after them; the browser asks whether those two have changed instead of downloading them again (2.6 MB for the list); one of two equal drawings after loading is gone; Best Deals loads the picks of four leagues at a time. With the real network: first load 2.8 seconds (before 4.2 to 4.8), Best Deals 7 (before 13). On a second visit the player list is usually not downloaded again, which these measurements do not include.
- **SPEED.1, checked:** the text of every section, all projections of the owner's players and all Best Deals trades are the same as in version 1.59.1.
- **Found by the owner:** right after the change the logo filled the panel, because the browser still had the old `portfolio.css`. The size and place are now set on the picture too, with a test.
- **Known limitations:** league pictures are part of the image rights in #230. The help pictures do not show a logo.
- **Rollback:** revert the commit.
- **Status:** merged 2026-12-31 as #253 (`57ba656`) after all CI checks passed; version 1.59.2 deployed and checked.

### ICON.1 — The eyes in the browser tab (2026-12-31)

- **Objective (owner request):** the eyes logo instead of the browser's generic globe.
- **Branch / baseline:** `feature/tab-icon` from `main` at `6033b5e`.
- **Decisions (assistant, changeable):** the picture is redrawn as a vector (`icon.svg`), because the original eyes would be 3 pixels tall in a tab. The eyes are closer together and larger, with the purple ring of the header so the black circle shows on dark tabs. `icon-48.png` is for browsers without vector icons, `icon-180.png` for home screens on iPhone and iPad.
- **Files:** new `icon.svg`, `icon-48.png`, `icon-180.png`, `test_site_icon.js`; changed all published pages (three lines each), `prepare_command_center_pages.js`, `version.js` (1.59.1), `VERSIONS.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** 1,246 Node tests passed. Browser: 415 of 416 passed in the full run; `automatic refresh retrieves and displays a newer staging snapshot` failed there and passed when run alone, as in earlier batches. Version check passed. Looked at at 16, 32 and 120 pixels on light and dark.
- **Known limitations:** the icon is the same for every user and does not follow the Sleeper avatar. The final logo is #46, and rights to the picture belong to #230.
- **Rollback:** revert the commit.
- **Status:** merged 2026-12-31 as #252 (`3005f6c`) after all CI checks passed; version 1.59.1 deployed and checked.

### BEST-DEALS.1 — Best Deals (2026-12-31)

- **Objective (owner request, #223 and #249):** a premium section for two usernames with trades that get the most value from a leaguemate, using what they have traded, which players they like and where their teams are weak; and players who may gain value.
- **Branch / baseline:** `feature/best-deals` from `main` at `3f042b3`.
- **Checked first, with 2,184 trades of 2026:** how often a manager trades repeats between leagues (0.75). Only 25% of trades were within 10% of fair, and 35% of accepted ones cost the manager who accepted over 10%. The side that got one piece for several paid about 17% extra. Preferences for a position, youth or picks hardly repeated, and in a sample of 24 managers those who had a player elsewhere did not buy him more often (9.0% against 8.3%).
- **Decisions (owner):** 10 to 25% in my favor; this season and last in shared leagues, this season in other leagues when a profile is opened; players a manager seems to like (high shares compared to others, market tiers 2 to 8) are one part of the search; players who may rise belong to it (#249).
- **#249, looked for in the value history since April 2025:** age, experience, points, snaps, touches, injuries and price, learned in 2025 and tested in 2026. Most signs did not repeat, and none in the offseason from January on. One did in every period: 25 or younger and scoring clearly above his price (20% more value in six weeks: 27% against 18% in fall 2025, 25% against 21% in fall 2026, 35% against 24% from December 2025, 24 players; with the startup trades below still in, that last one read 61% against 39%). About ten rules were tried, so part of it can be luck.
- **Found on the way:** the first version put a deal on top that asked for the one player a manager likes most. Such deals now move down. Favorites were rare among the managers on screen, so everybody's leagues are read in the background: 26 of 165 managers like a player the owner has, and 5 rows have a deal with one.
- **Added after the first look (owner):** *Could rise* was noisy: 16 leagues, and "No trade that helps both teams". Now only players with a trade have a row, and fair trades that help the owner more than the other team count too. In the owner's leagues 8 of 9 players have trades. The first version let a rebuilding team lose 36 points a week for nothing; a test showed it, and the other lineup now loses 3 at most.
- **Pick names (owner):** picks are named and priced by slot once the regular season is over, in the 13 leagues the owner runs by their own draft order. Before, all playoff teams were placed by finish there, so 5 to 8 first-round picks per league had the wrong slot.
- **Time of year (owner, from a market calendar written by an AI):** tested with about 100,000 trades from 2022 to 2026 against the same players. Held in four of four years: picks and rookies gain from mid-September to March, running backs of 27 or older lose from December to mid-March, quarterbacks under 29 gain from mid-March to June. Did not hold: veterans gaining back value after a purchase in January to March, veterans at their highest in December, rookies dropping in September and October. 1sts gain only 2 to 7% more in April. About 250 group and period pairs were looked at, so only large and connected changes were kept.
- **Startup drafts read as rookie drafts (found while testing it, fixed on the owner's word):** the nightly job took startup picks of new leagues for rookie picks, about a third of all trades from January to March. 1sts two drafts ahead showed at half their price every winter until mid-March. Such trades are left out now, and the rebuilt weeks since April 2025 were worked out again. A rebuild with the old rule first matched all 90 saved weeks.
- **Decisions (assistant, changeable):** deals favoring a team that gets one piece for two count 1.2 times (1.3 with a habit), a thin spot 1.2, a liked player 1.25, asking for one 0.6, a rising player 1.2, activity 0.5 to 1.5; usernames are in the public file as codes; profiles stay in the browser.
- **Files:** new `best_deals.js`, `best_deals_view.js`, `best_deals.css`, `test_best_deals.js`; `market_calendar.js`, `test_market_calendar.js`; changed `trade_partners.js` (edge, focus.with, least), `trade_partners_view.js`, `trade_targets_view.js`, `trade_view.js`, `trade_calculator.js`, `team_outlook_view.js`, `portfolio_picks.js`, `market_values.py`, `collect_market_trades.py`, `player_value_history.jsonl`, `test_market_values.py`, `test_portfolio_picks.js`, `test_trade_partners.js`, `app.js`, `index.html`, `prepare_command_center_pages.js`, `version.js` (1.59.0), `VERSIONS.md`, `test_command_center_browser.js`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** 1,245 Node and 52 Python tests passed. Browser: 415 of 416 passed in the full run; `automatic refresh retrieves and displays a newer staging snapshot` failed there and passed when run alone, as in earlier batches. Deployment packaging and version check passed. Looked at with the owner's real leagues at 320, 390 and 1280 px: nothing wider than the screen, 221 deals with 89 managers.
- **Known limitations:** the usernames only hide the section; it protects nothing without accounts (#231). A manager is known only by today's team owner. Up to 20 other leagues are read for shares and 10 for trades. A team on Build may be offered trades that cost it many points this season, as in Trade Suggestions. The first visit takes minutes. No picture guide, because few people see it. A league that moved to Sleeper from elsewhere looks new, so its rookie picks of that season are left out of the market values. The time of year rests on four years and says nothing about a single player.
- **Rollback:** revert the commit; two saved browser entries are left unused.
- **Status:** merged 2026-12-31 as #251 (`6033b5e`) after all CI checks passed; version 1.59.0 deployed and checked on the live site. The first nightly update with the startup rule and the first nightly run of the weekly player status worked the same day.

### COMMISSIONER.3 — Lineup alerts and the lineup report (2026-12-30)

- **Objective (owner request):** in the leagues the owner runs, an alert when a manager starts a player who is on bye, out, on injured reserve or without an NFL team, and a count of past cases by manager with the weeks and players, to support the anti-tanking rules.
- **Branch / baseline:** `feature/lineup-checks` from `main` at `1974484`.
- **Checked first:** Sleeper keeps no status of past weeks; its projections and stats of an old week carry the status of today. nflverse's weekly rosters have the status of each week, mostly with Sleeper ids, and its injury reports the final designation.
- **Found on the way:** Sleeper's stats mark players on injured reserve as active (`gms_active`). The first count took that as played and missed all 18 injured reserve starts; only games and snaps count now.
- **Decisions (owner):** late scratches kept apart from avoidable cases; empty slots and practice squad players count; regular season only, also for the alerts; alerts in Commissioner only.
- **Added after the first look (owner):** a report card for each manager above the weeks. Then red and yellow: red for a healthy replacement on the bench, yellow for none or a late scratch, in the totals, week boxes and player lines. In Weeks 1 to 14 that is 127 red and 153 yellow (26 without a replacement, 127 late scratches); the 127 red match a separate calculation. Then a mark of its own for a clearly wrong choice, a projected gap of 8 or more points (the owner's limit; 10 was suggested), and a switch between *By manager* and *By week*.
- **Simplified (owner):** three numbers per row and mixed box counts were confusing. Now each manager, league and week has one number, the avoidable cases, and managers are sorted by it. The colors are red, orange (was blue) and yellow; yellow boxes are hollow. A week with several colors first had one box in the worst color, so counting the boxes gave 10 red instead of 9 (found by the owner); now each color has its own box, stacked, and yellow has its number too.
- **Found while checking wrong choices:** at first a starter without a projection counted as 0, which blamed nine managers for Ja'Marr Chase in Week 4. Sleeper deletes the projection of players who are hurt in the game. Now none counts only for a backup quarterback; with the final rule there are 56 cases by 28 managers in Weeks 1 to 14. Eight more were left out because the bench player was questionable.
- **Found while viewing it:** players on a practice squad can be called up every week (Daniel Jones played three in a row), so one who could play in his team's last game is no alert.
- **Decisions (assistant, changeable):** no grade on the report card, only facts; best ball leagues left out; Doubtful is no alert; other reserve lists (PUP, suspended, exempt) count like injured reserve; ten managers shown first; finished lineups kept in the browser; a new nightly job, because the browser can't read nflverse's files.
- **Files:** new `collect_week_status.py`, `player_week_status.json`, `lineup_checks.js`, `lineup_checks_view.js`, `test_lineup_checks.js`, `test_week_status.py`; changed `commissioner_view.js`, `commissioner.css`, `index.html`, `prepare_command_center_pages.js`, `version.js` (1.58.0), `VERSIONS.md`, `test_command_center_browser.js`, `.github/workflows/refresh-player-market-values.yml`, `.github/workflows/test-player-market-values.yml`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Checked with real data:** 24,434 starts of Weeks 1 to 16 in the owner's leagues got the same result from a separately written calculation. None of the flagged starters scored a point. The app counts 153 starters by 42 managers in Weeks 1 to 14, plus 127 late scratches. A separate calculation of the wrong choices, made before the rule for missing projections was tightened, differed in 2 of 105 lineups, both explained: a tie, and a bench player already needed for another spot.
- **Tests (locally run by the assistant):** 1,228 Node tests passed. All 407 browser tests passed. In the full run before the last change, `automatic refresh retrieves and displays a newer staging snapshot` ran out of time, as before when the computer was busy; it passed three times out of three alone. 12 Python tests (`test_week_status.py`, `test_player_adp.py`), the version check and the deployment packaging passed. Viewed with the owner's real leagues at 320, 390 and 1280 px: nothing wider than the screen. For all 61 managers the boxes add up to the numbers at the top, color by color.
- **Known limitations:** the report card counts taxi players as bench. The alerts work only while the site is open, and can't be seen with live data before the 2027 season, because the regular season of these leagues is over; they were viewed with this week's real lineups and the playoffs moved to Week 18. A practice squad player who is called up for the first time can still be an alert until he plays, and one who played last week is none. A player downgraded to out after the final report is a late scratch. A team that changed hands counts for its manager of today. The nightly job runs for the first time after the merge.
- **Rollback:** revert the commit; no saved settings change.
- **Status:** merged by the owner as #248 (`abc46bd`, 2026-12-31). One CI browser job first failed while installing Playwright (lost connection) and passed when run again. Live files match and the live report shows the same numbers. The first run of the nightly job `week-status` is still to be checked.

### COMMISSIONER.2 — Prizes of Milk Steak (2026-12-30)

- **Objective (owner request):** Milk Steak pays $140, $70 and $30 by its bylaws, not the usual prizes.
- **Branch / baseline:** `fix/milk-steak-prizes` from `main` at `d5a1a28`.
- **Decision (assistant, changeable):** no prize for the most points there: the bylaws list none, and the three prizes are the whole $240 of 12 teams at $20.
- **Files:** `commissioner_leagues.js`, `version.js` (1.57.1), `VERSIONS.md`, `test_commissioner.js`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** all 1,215 Node tests and the 9 Commissioner browser tests passed, and the league was viewed with real data. CI pending.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** approved by the owner; merged as #247 (`70a5d07`) and deployed on 2026-12-30. All CI passed, also on `main`; the live site shows version 1.57.1 and Milk Steak with $140, $70 and $30.

### COMMISSIONER.1, VERSION.1 — Draft order, payouts and a version number (2026-12-30)

- **Objective (owner request):** for the leagues the owner runs, next year's draft order by Max PF, who won a prize, and what everyone is paid; and a version number that means something.
- **Branch / baseline:** `feature/commissioner` from `main` at `e9a1609`.
- **Rule (owner):** draft order by Max PF of the regular season, lowest first; 1st, 2nd and 3rd pick 12th, 11th and 10th. Prizes $120, $60, $30 and $30 for the most points of the regular season.
- **Checked first:** the rule gives 9 of the 12 real 2026 rookie draft orders. In the other three the teams that missed the playoffs picked first, then 5th, 6th and the last four. `ppts` and `fpts` hold the regular season only: recalculated from the weekly scores for 7 leagues, within 0.1 point.
- **Decisions (owner):** one list per league at the bottom of Teams; the real order of those three leagues stays; prize amounts in the public code; versions as season.feature.fix.
- **Bylaws (owner, after trying it):** they confirm the order of those three leagues, also 3rd before 4th in Hostile Takover!. New from them: Hostile Takover! is winner take all ($240, 12 teams at $20); Project Badass pays $250, $125, $75, $50 for the most points and $50 for a top two seed, and its consolation winner gets a bonus pick 1.13; Fight Milk 8 has a jackpot of $60 more each year since 2025 for a champion who wins again; Bushleague 2.0 is an empire league that pays $120, $70, $30 and $30 and adds $250 a year since 2024 to a pot of the same kind ($1,000 in 2027, called out in a note).
- **Decisions (assistant, changeable):** dynasty leagues only; settings by league name, with a warning when a name matches nothing; the most-points prize does not move a pick (three such teams in 2025 confirm it); a tie for it is not paid out.
- **Version:** the 125 merged pull requests were sorted into 56 features, 62 fixes and 7 without a visible change, which makes #245 1.56.0 and this release 1.57.0. The old 7.7.5 and similar numbers in comments are gone.
- **Files:** new `commissioner.js`, `commissioner_leagues.js`, `commissioner_view.js`, `commissioner.css`, `version.js`, `check_version.js`, `VERSIONS.md`, `test_commissioner.js`, `test_version.js`; changed `app.js`, `index.html`, `account.js`, `prepare_command_center_pages.js`, `test_command_center_browser.js`, `.github/workflows/test-command-center-browser.yml`, `AGENTS.md`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Checked with real data:** with last season's results the module gives the real 2026 pick of all 142 teams in the 12 leagues. With the last games, and with the semifinals and later, taken out, the real pick is always among those shown.
- **Tests (locally run by the assistant):** all 1,214 Node and 402 browser tests passed. After the empire pot was added, all Node tests and the Commissioner browser tests passed again. The section was viewed with the real leagues at 320, 390 and 1280 px in dark and at 390 px in light. Packaging and `check_version.js` work. CI pending.
- **Known limitations:** no order while the teams of an open game are unknown, such as before the semifinals in a re-seeded bracket. Finished games count once Sleeper has final scores. The username only hides the section.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** approved by the owner; merged as #246 (`d5a1a28`) and deployed on 2026-12-30. All CI passed, also on `main`; the live files match, the section shows its 12 leagues for the owner and stays hidden for another username.

### PRESEASON-RANK.1 — Where players were drafted, in the Season view (2026-12-30)

- **Objective (owner request):** a column in Players > Season with the 2026 preseason redraft ADP rank at the position, and how many places the player moved up or down since.
- **Branch / baseline:** `feature/preseason-rank` from `main` at `6534b6a`.
- **Checked first:** Sleeper still gives the 2026 average draft positions. They follow the owner's drafts of July and August 2026 (correlation of the order 0.9 and higher for nearly every position and league) and leave this season's surprises low, so they are from before the season.
- **Decisions (owner, after trying it):** the drafted rank on a small tile in the position's color (QB1, not 1); the note under the list says ’26 preseason; the drafts should be from July to early September 2026.
- **Checked for that:** Sleeper gives no dates for its averages. About 300 completed redraft drafts of 2026, found through the owner's league mates, were ranked by period. Sleeper's ranks are closest to the 254 drafts from July 1 to September 9 (0.4 to 0.7 places apart on average; two halves of those drafts are 0.2 to 0.4 apart). Drafts from before July are 1.2 to 3.5 places away. So its averages stay the source.
- **Decisions (assistant, changeable):** one ADP column with the change under the rank, because two columns leave no room for names; full PPR like the ranks beside it, but superflex drafts for quarterbacks, because the others leave out Kirk Cousins (QB8 now) altogether; nobody after pick 216 (18 rounds of 12 teams), where the order is chance; up to 430 px wide the oldest season is only on the card.
- **Files:** `app.js`, `player_rankings.js`, `players_list.css`, `test_player_rankings.js`, `test_command_center_browser.js`, `help/players.html`, `help/images/players-season.png`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Checked with real data:** the first 50 players of each position match a separate calculation, 196 of 200 directly. The other four are one place off there because it left out Travis Hunter, whom Sleeper lists as a defensive back and the app as a receiver.
- **Tests (locally run by the assistant):** all 1,198 Node tests passed. In the full browser run 393 of 396 passed; the three others were the new test itself, which used a three-digit draft rank that cannot occur. With a real one it passed at all three widths, together with the other tests of the Players tab, player card and help. The view was checked with the real leagues at 320, 390, 483 and 1280 px in dark and at 390 px in light. Packaging works. CI pending.
- **Known limitations:** the draft rank compares with the rank by season points, so a player who missed games falls. The match with July to early September was measured for 2026 only.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** approved by the owner; merged as #245 (`af21f77`) and deployed on 2026-12-30. All CI passed, also on `main`; the live files match and the live ADP column loads.

### CLOSE-CALLS.4 — Matchup colors in close calls (2026-12-30)

- **Objective (owner request):** color "4th fewest" or "8th most" by how good the matchup is for the player.
- **Branch / baseline:** `feature/matchup-colors` from `main` at `8e9f44d`.
- **Decision (owner):** by most points allowed to the position, teams 1-8 bright green, 9-16 darker green, 17-24 gray, 25 and lower red. This replaces the choice of CLOSE-CALLS.2 to use no color.
- **Decisions (assistant, changeable):** teams with equal averages share their rank, and the color always follows the words shown; only the rank is colored; bright green and red are bold, so the ends stand out without color too.
- **Files:** `close_calls.js`, `close_calls_view.js`, `ui_polish.css`, `test_close_calls.js`, `test_command_center_browser.js`, `help/lineups.html`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** all 1,197 Node and 392 browser tests passed; the Close calls tests passed again after a last style change that keeps the rank on one line. Contrast of the four colors is tested in dark and light. Real cards were viewed at 390 px dark and 320 px light, and every rank in the real leagues has one color. CI pending.
- **Known limitation:** the ranks come from each team's last four games, so one big game moves them. In the tests of CLOSE-CALLS.2 the opponent picked the better of two close players about half the time.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** approved by the owner; merged as #244 (`6534b6a`) and deployed on 2026-12-30. All CI passed, also on `main`; the live files match, and all 78 ranks shown on the live site have the color of their words.

### CLOSE-CALLS.3 — One cutoff for small gains and close calls (2026-12-30)

- **Objective (owner request):** the count of close calls on a card did not match its dots; use one cutoff and make both clear to users.
- **Branch / baseline:** `feature/close-calls-cutoff` from `main` at `998ddb6`. It was meant for #242, which was merged before this was pushed.
- **Decision (proposed by the assistant, approved by the owner):** a small gain and a close call are both under 2 points as shown. Before, a small gain was under 1.5 and a close call up to 2.0. A gain of exactly 2.0 stays a full Points change, as in the help picture.
- **Decision (same):** no count of close calls on closed cards and groups. Under the dots it read as if it counted them, and 20 of 22 leagues had close calls, nearly always one. A dot of their own would no longer add up to the number of suggestions. The group without changes says "Expand to review close calls and bench injuries".
- **What does not change:** which changes are suggested, their order, counts and totals.
- **Files:** `app.js`, `close_calls.js`, `close_calls_view.js`, `ui_polish.css`, `test_close_calls.js`, `test_ui_improvements.js`, `test_command_center_browser.js`, `help/lineups.html`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** all 1,196 Node and 392 browser tests passed. The section was viewed with the real leagues at 390 px.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** approved by the owner; merged as #243 (`8e9f44d`) and deployed on 2026-12-30. All CI passed, also on `main`; the live files match, and on the live site the dots equal the number in all 18 leagues with suggestions.

### CLOSE-CALLS.2 — Close calls show what the players really did (2026-12-30)

- **Objective (owner request):** instead of chances of players projected alike, show what the players themselves score this season in the same groups, their last four games against their projections in the league's scoring, and the opponent: what the position scored against it lately and the player's own last game there.
- **Branch / baseline:** `feature/close-calls-actual` from `main` at `479f16c`.
- **Tested first (2025 and 2026 Weeks 5-16, about 21,600 pairs at one position within 2 projected points):** the higher projection scored more in 54%. What the opponent gave up (last four games or season, total, best players or against projections) picked right in 48.5 to 51.2%, the last four games in 51.7 to 51.9%, the share of big less small games in 50.3 to 51.2%, and the last meeting in 50.3% and 41.7% of few cases. So these are facts to read: order, suggestions and which players are listed did not change, the opponent has no good or bad color, and the full reference says so.
- **Decisions (assistant, changeable):** the opponent is one line that opens; the top 2 also for RB, the single best for QB and TE; the last meeting goes back two seasons; the last four games are the last ones he played.
- **Decision (owner, after trying it):** the average of the top 2 WRs of each game instead of all WRs together.
- **Removed:** the fitted chances and `fit_start_chances.js`.
- **Files:** `close_calls.js`, `close_calls_view.js`, `team_outlook_view.js` (its weekly answers are shared now), `ui_polish.css`, `test_close_calls.js`, `test_command_center_browser.js`, `help/lineups.html`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`; deleted `fit_start_chances.js`.
- **Checked with real data:** scoring by rule name equals Sleeper's recorded points in all 118,317 player weeks of the owner's leagues. For the 78 players in close calls, all 300 weekly scores that Sleeper recorded for the league match, and all opponent averages match a separate calculation. All 20 cards with close calls opened at once were filled in about one second.
- **Tests (locally run by the assistant):** all 1,196 Node tests passed. In the full browser run 391 of 392 passed; the staging snapshot refresh test failed under load, as it has before, and passed 3 of 3 alone. The change to the top players came after that run; all Node tests and the browser tests of Close calls, suggestions, Team Outlook and help passed again. Real league cards were viewed at 320 px light, 390 px dark and 1280 px. Packaging works. CI pending.
- **Known limitations:** a game he left early counts like any other. In leagues that score first downs the projections are estimates, while the points are exact. Early in the season there are few games; before Week 2 there are none.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** approved by the owner; merged as #242 (`998ddb6`) and deployed on 2026-12-30. All CI passed on the pull request; the live files match.

### CLOSE-CALLS.1 — Chances for close calls in Lineup Suggestions (2026-12-29)

- **Objective (owner request, part of #67):** help with ceiling or floor decisions: show the chance of a top week and of a bench week next to the projected points, for "anyone within a couple points".
- **Branch / baseline:** `feature/close-calls` from `main` at `b4b2680`.
- **Tested first (Sleeper projections against points, about 7,800 player games of 2025 and 2026 Weeks 1-16; about 3,600 matchups of the owner's leagues):** chances fitted on 2025 held up in 2026. At one position the higher projection has both the better ceiling and the better floor. Past top-12 or bench shares, yards per catch, deep catches, touchdown share and past swings did not pick better among players within a point in both seasons. A projected point adds about 1 percentage point to the chance to win; a quarterback's own receiver adds at most 0.3. So the chances explain a decision and never make one, and nobody is called a ceiling or floor player.
- **Decisions (owner):** show close calls within 2 points; 20+ points, 8-19 and under 8 for every position, chosen over finishes (WR1, WR2, bench) after seeing both; suggestions stay as they are. Showing the points needed late in the week is a possible next step.
- **Decisions (assistant, changeable):** all bars in one place under the suggestions; each bench player once, with the lowest starter he could replace; 5 projected points at least; the count on closed cards; not in the Thursday, Friday and Saturday sections.
- **Files:** new `close_calls.js`, `close_calls_view.js`, `fit_start_chances.js`, `test_close_calls.js`; changed `app.js`, `player_card_view.js`, `player_card.css`, `ui_polish.css`, `index.html`, `test_command_center_browser.js`, `test_thursday_suggestions.js`, `help/lineups.html`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** all 1,195 Node and 392 browser tests passed. A first full run found that a league without the user's roster would have stopped the section; fixed, and an existing test covers it. Real league cards were checked at 320 px light and 390 px dark: 19 of 22 leagues had a close call, nearly always for one spot. Packaging works. CI pending.
- **Known limitations:** a chance follows the projection only: it knows nothing about the matchup, weather or a questionable player's health, and assumes he plays. The fit uses the last projection of each week; early in the week they are less certain. The fit is on full PPR; applied to half-PPR, standard and 6-point passing touchdowns it stayed within about 5 percentage points, and it is too high on big weeks only for a TE projected for 20 or more in a league with a full extra point per catch.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** approved by the owner; merged as #241 (`4f330fd`) and deployed on 2026-12-29. All CI passed, also on `main`; the live files match. Its bars were replaced by CLOSE-CALLS.2.

### WEEKLY-FINISHES.1 — Kinds of weeks on the player card (2026-12-29)

- **Objective (owner request):** show how often a player finishes high at his position, and whether that is good for his position, in a simple way. Possibly useful for lineup decisions later.
- **Branch / baseline:** `feature/weekly-finishes` from `main` at `7e600a7`.
- **Decisions (owner):** from two rounds of mockups with real players: one bar of kinds of weeks above a typical player's, instead of "similar players"; the weekly finishes go into the existing points chart; QB and RB top 12, 24, bench; TE top 6, 7–12, bench; WR top 12, 24, 36, bench; missed games are not counted.
- **Decisions (assistant, changeable):** levels are groups of 12 by points per game among players with at least half of the weeks; players below the third group are compared with it; a game without a point counts as 0; no comparison before Week 3; one line with the rank of his share of the best weeks.
- **Found while designing:** a typical WR1 finishes in the top 12 in 44% of his games, in 2025 and in 2026. Beyond points per game, a WR's extra top-12 or top-36 weeks barely repeat from odd to even weeks, so this describes the past and is not used in Lineup Suggestions.
- **Files:** new `weekly_finishes.js`, `test_weekly_finishes.js`; changed `app.js`, `player_card_view.js`, `player_card.css`, `index.html`, `test_command_center_browser.js`, `help/players.html`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** 1,189 Node tests passed. In the full browser run 388 of 389 passed; the staging snapshot refresh test failed under load, as it has before, and passed 3 of 3 alone. Six real player cards were checked at 320 and 390 px, in dark and light. Packaging works. CI pending.
- **Known limitations:** this season only; 2025 would need 17 more large downloads per visit or a small saved file. Finishes use full PPR, as the card does, not a league's own scoring. A game he left early counts, because the reason is not in the data.
- **Rollback:** revert the commit.
- **Status:** approved by the owner; merged as #240 (`b4b2680`) and deployed on 2026-12-29. All CI passed, also on `main`; the live files match.

### YEAR.3 — Daily draft positions and resting injury jobs (2026-12-29)

- **Objective:** third part of Release 1 (#211): save Sleeper's draft positions every night, because past ones can't be loaded later, and keep the nightly jobs working outside the season.
- **Branch / baseline:** `feature/nightly-jobs` from `main` at `6353aba`.
- **Decisions (owner, Release 1 plan):** dynasty superflex, redraft superflex and redraft PPR; no screen yet; a failure never stops the market values; injury jobs end quietly outside the regular season.
- **Decisions (assistant, changeable):** a job of its own instead of a step in the market job; the newest season leagues are made for (2027 since December 2026); positions down to 400; one line a week after the daily months, as for values. The injury jobs rest only when Sleeper clearly says so.
- **Found:** the live injury steps also run on every push to `main`, so after the season each merge would have shown a failed run. They now wait for the same check.
- **2027 NFL Draft:** April 29 to May 1, from the NFL's announcement (nfl.com); added to `rookie_drafts.py`.
- **Trades of renewed leagues:** the collector already reads them; a test now covers every part of the winter.
- **Files:** new `collect_player_adp.py`, `player_adp_history.jsonl`, `nfl_season_gate.py`, `test_player_adp.py`, `test_nfl_season_gate.py`; changed `refresh-player-market-values.yml`, `test-player-market-values.yml`, `test-nfl-reporting-calendar.yml`, `rookie_drafts.py`, `test_rookie_drafts.py`, `test_market_values.py`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** 47 Python tests of the touched parts, 1,184 Node and 386 browser tests passed; the workflow files parse and packaging works. The collector and the season check were run against Sleeper: the first day was saved, and the check says live. CI pending.
- **Known limitations:** the workflows themselves only run on GitHub; the nightly job can be checked after the merge, the resting injury jobs only after the regular season. Before Week 1 of 2027 the injury schedule storage must be started again; its safeguards refuse a new season (#238).
- **Rollback:** revert the commit; the saved days stay in the history of the repository.
- **Status:** approved by the owner; merged as #239 (`7e600a7`) and deployed on 2026-12-29. All CI passed, also on `main`. First nightly save pending.

### TRADE-SUMS.1 — The calculator shows its adjustments (2026-12-29)

- **Objective (owner request):** show the adjustments behind a trade's totals, above all when one side takes on several extra players.
- **Branch / baseline:** `feature/trade-adjustments` from `main` at `3a83b13`.
- **What changed:** a table in the verdict card: value, less extra roster spots, plus star boost, total. No value, total or verdict changes.
- **Decision (owner, after trying it):** only the net roster spots, on the side with more pieces.
- **Decision (owner):** no extra bonus for the side that gets the best player. In 2,539 real trades a 10% bonus lowered the share rated fair from 51% to 50%, and from 42% to 39% where the best player was at least 200 points better (one-for-one trades left out).
- **Decisions (assistant, changeable):** one table for both sides instead of the two lines that WAIVER-LEVEL.1 and TOP-VALUES.1 removed, because the values in the rows already have both adjustments; the words "Extra roster spots" and "Star boost".
- **Evidence (trades of the last 4 weeks, all pieces priced; the values are fitted to these trades):** when one side had the best piece and the other sent three or more extra pieces (100 trades), the many pieces came out a median 1.4% ahead, against 40.1% without the adjustments. With one extra piece (694) the best piece's side came out 8.3% ahead, with two (241) 5.9%.
- **Files:** `trade_calculator.js`, `trade_view.js`, `trade_view.css`, `test_trade_calculator.js`, `test_command_center_browser.js`, `help/trades.html`, `HELP_REFERENCE.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** all 1,184 Node and 386 browser tests passed, one Node test new and two browser tests extended; packaging works. A real trade was viewed at 390 px dark and 320 px light. The change to net roster spots came after that run; all 1,184 Node tests and the 31 trade browser tests passed again, and the same trade was viewed again.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** approved by the owner; merged as #237 (`6353aba`) and deployed on 2026-12-29. All CI passed, also on `main`; a four-for-one trade was checked on the live site at 320 and 390 px. The owner decided to leave the wording as it is.

### YEAR.2 — Renewed leagues, trade goals and the offseason Portfolio Summary (2026-12-29)

- **Objective:** second part of Release 1, "Works all year" (#208, #210): the app moves to each league's new season by itself, and Portfolio Summary makes sense when no games are played.
- **Branch / baseline:** `feature/league-seasons` from `main` at `ba0a6a0`.
- **Decisions (owner, Release 1 plan):** one row per league, always the newest; finished redraft and Chopped leagues leave Shares and move to a closed "Finished" group; outside the season the rank for next season and the Score, without PF and Max; saved goals and pick estimates carry over.
- **Decisions (assistant, changeable):** a league still being played is not replaced, even if its new season exists; keeper leagues stay in Shares and the main list, without a rank; in the offseason dynasty leagues come first; when next season's leagues can't be loaded, last season's stay with a warning; a Players list that is empty because its leagues are finished says so.
- **Checked in Sleeper:** in all renewed dynasty leagues (250 teams) every team kept its number, so last season's results can be used by team number; 30 teams have a new manager.
- **Correction to #208:** a renewed league did not disappear; its finished version stayed, frozen.
- **Files:** new `league_seasons.js`, `test_league_seasons.js`; changed `app.js`, `season_clock.js`, `player_rankings.js`, `portfolio_picks.js`, `trade_calculator.js`, `trade_view.js`, `trade_partners_view.js`, `team_outlook_view.js`, `player_card_view.js`, `portfolio.css`, `index.html`, their tests, `help/teams.html`, `HELP_REFERENCE.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `LOCAL_TESTING.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** all 1,183 Node and 386 browser tests passed, 7 and 8 of them new; packaging works. After that, spoken row labels and a hidden note were changed; the 87 browser tests for these parts and all Node tests passed again. The new tests cover 320, 390 and 1280 px, dark and light, and the keyboard.
- **Real leagues:** the 2025 leagues as finished: 30 of 30, and with the 2026 ones as renewed: 34 of 34 (29 newest, 5 not renewed), none missing or twice. The 85 picks held before and after renewal have the same estimated slot. In today's week `main` and this branch show the same text on every tab and on a player card.
- **Known limitations:** Sleeper's exact answers in January are unknown until then. The preview shows 2026 rosters, which already include the 2026 rookies. With a renewed league that has new rosters but no draft yet, the forecast and rank use last season's points adjusted for age. Renewing adds up to three requests per league at load. Dates of the next drafts and Today's offseason content follow in YEAR.4.
- **Rollback:** revert the commit. Goals already moved to a renewed league's new id are then not found, and the suggested goal shows.
- **Status:** approved by the owner; merged as #236 (`3a83b13`) and deployed on 2026-12-29. All CI passed, also on `main`; the live site was checked with 29 real leagues at 390 and 1280 px.

### TITLE-GAMES.1 — Playing for 1st and for 3rd (2026-12-29)

- **Objective (owner request):** in finals week, a different glyph for leagues playing for 1st and for 3rd, without a separate filter, and separate lists of those games in Playoffs? Playoffs!!!.
- **Branch / baseline:** `feature/title-game-glyphs` from `main` at `4991074`, updated to `713be8f` after #234 was merged.
- **Decisions (owner, after trying a first version):** the league type glyph stays; the new glyph takes the place of the old trophy next to the record. In Portfolio Summary it stands in for the league type.
- **Decisions (assistant, changeable):** filled gold trophy and filled bronze 3; only in the week of the game and until it is decided; a 3rd-place badge says "3rd place" instead of "Title"; the headings in Matchups replace the bracket symbols; the section's summary reads "7 for 1st · 3 for 3rd".
- **Files:** `playoff_status.js`, `playoff_hub.js`, `nfl_player_exposure.js`, `app.js`, `player_exposure.css`, `playoffs.css`, `portfolio.css`, `test_playoff_status.js`, `test_playoff_hub.js`, `test_nfl_gameday.js`, `test_command_center_browser.js`, `help/games.html`, `HELP_REFERENCE.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** all 1,176 Node and 378 browser tests passed, 5 and 4 of them new; packaging works. Real leagues viewed at 390 and 1280 px, dark and light, and at 320 px in the first version.
- **Known limitations:** Chopped leagues have no bracket, so they never show these glyphs.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** approved by the owner; merged as #235 (`ba0a6a0`) and deployed on 2026-12-29. All CI passed, also on `main`; the live site was viewed with real leagues at 390 and 1280 px.

### YEAR.1 — Season calendar and finished leagues (2026-12-28)

- **Objective:** first part of Release 1, "Works all year" (#207, #86, part of #209): the app knows which part of the year it is, and leagues that are finished no longer ask for lineups.
- **Branch / baseline:** `feature/season-calendar` from `main` at `47e11ab`.
- **Decisions (owner, Release 1 plan):** four parts of the year, worked out from Sleeper's season status; outside the season the app stays on week 18 of the last finished season; finished leagues are left out of Lineup Alerts, Lineup Suggestions, Auto-Subs and Monday Night Miracles; one short note replaces empty sections; previews on the owner's computer.
- **Decisions (assistant, changeable):** when only the shown leagues are finished, GameDay stays; the season typed into `app.js` is gone, and the page loads again once when Sleeper names a new season; a season status the app does not understand is an error, not a guess.
- **Files:** new `season_clock.js`, `test_season_clock.js`; changed `app.js`, `gameday.js`, `nav.js`, `player_card_view.js`, `index.html`, `ux_improvements.css`, `test_command_center_browser.js`, `test_thursday_suggestions.js`, `LOCAL_TESTING.md`, `HELP_REFERENCE.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** all 1,171 Node tests passed, 10 of them new; packaging works. The full browser run passed 373 of 374, 14 of them new. The failure was a new test that counted finished page loads, although a reload can start before the first load is over; it now counts requests for the page, and the 14 new tests passed four times each. In the first Node run five tests of the day sections failed, because they run code cut out of `app.js` without the new setting; they now have it. No app code changed after the full browser run.
- **Real leagues:** the four previews were viewed at 320, 390 and 1280 px without page errors or sideways scrolling. In today's week, `main` and this branch show the same on every tab, except the order of two leagues in one GameDay row, which also changes on `main` from load to load.
- **Known limitations:** Sleeper's exact answers in January are unknown until then. Renewed leagues, Portfolio Summary in the offseason, trade goals and pick estimates follow in YEAR.2, more for Today in YEAR.4. GameDay does not show NFL playoff games.
- **Rollback:** revert the commit; the saved season (`scc_season_v1`) is then ignored.
- **Status:** approved by the owner; merged as #234 (`713be8f`) and deployed on 2026-12-29. All CI passed, also on `main`, and the live files match `main`.

### PLAYER-CARD.6 — Market and season beside a smaller photo (2026-12-28)

- **Objective (owner request):** a slightly smaller photo; left of it "Market", the position rank in the large size, "#26 overall", the value in a smaller size and the tier; right of it "Season", points per game and season rank. Overall rank and tier leave the numbers below.
- **Branch / baseline:** `feature/player-card-corners` from `main` at `d9ade25`.
- **Decisions (assistant, changeable):** the free place below shows his average in his last four finished games; position rank and points per game have the same size; the photo is about 10% smaller; a player at waiver level now shows his ranks too, with "Waiver level" in place of value and tier.
- **Safeguard:** if a played week could not be loaded, the average of the last games is a question mark, not an average of other games.
- **Files:** `player_card_view.js`, `player_card.css`, `app.js`, `test_command_center_browser.js`, `help/players.html`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** all 1,161 Node and 360 browser tests passed, 4 of them new; packaging works. After the two big numbers were made smaller, the 24 card and celebration tests passed again. Real cards of nine players viewed at 390 and 320 px, among them players without a value or without games.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** approved by the owner after making the two big numbers smaller; merged as #206 (`fd77031`) and deployed on 2026-12-28. All CI passed, also on `main`; cards were checked on the live site at 320, 390 and 1280 px.

### CALEB-CARD.1 — Caleb Williams celebrates on his player card (2026-12-27)

- **Objective (owner request):** opening his card plays the Iceman celebration, with snow, inside the photo frame, and ends on the still image.
- **Branch / baseline:** `feature/caleb-card-celebration` from `main` at `e746d27`.
- **Decisions (assistant, changeable):** for every account; once per opening, eight seconds as in the full-screen version; "the still image" is the last pose of the celebration, not the usual photo; only while he plays for Chicago; no change to the full-screen celebration except that both share the snow code.
- **Files:** `iceman.js`, `player_card_view.js`, `player_card.css`, `app.js`, `test_command_center_browser.js`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** full run passed, 1,161 Node and 356 browser tests, 4 of them new. After that, a trail the snow could leave in the last row of the picture (also possible in the full-screen version) was fixed, and the celebration tests passed again. Real card viewed at 320, 390 and 1280 px.
- **Known limitations:** the animation is a 637 KB picture, loaded only when his card opens; until it is here the usual photo shows.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** approved by the owner; merged as #205 (`36f4868`) and deployed on 2026-12-28. All CI passed, also on `main`; the celebration was confirmed on the live site at 320, 390 and 1280 px.

### PLAYER-CARD.5 — The card no longer breaks when the value history arrives first (2026-12-27)

- **Objective:** the browser tests failed on `main` after #203: `expanded player card renders at 390px`, "Cannot read properties of null (reading 'periods')".
- **Branch / baseline:** `fix/card-values-order` from `main` at `d3fffce`.
- **Root cause:** an app defect since PLAYER-CARD.3 (#202), not a test problem. The value line is in points above waiver level, which comes from the market values, but the card only waited for the value history. When the history arrived first, drawing stopped at the chart, so the trades and leagues below it were missing until the values arrived. If the values failed to load, they stayed missing. The order depends on the network, so earlier runs passed.
- **Fix:** the line waits for both files. Until then the season's points and everything below the chart show, with "Loading value history…", or "The value line needs the market values." when those failed; the card's Try again button loads them.
- **Files:** `player_card_view.js`, `test_command_center_browser.js`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** two new browser tests hold back or fail the market values; both failed before the fix and pass after it. The full run passed: 1,161 Node and 352 browser tests.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** merged as #204 (`e746d27`) and deployed on 2026-12-27 (local time). All CI passed, also on `main`; the fix was confirmed on the live site with the market values held back.

### PLAYER-CARD.4 — Same price, other positions, and league rows that open the calculator (2026-12-27)

- **Objective (owner request):** part 2 of the new player card: players at about his price, and league rows rich in information that open the calculator with the league and manager filled in.
- **Branch / baseline:** `feature/player-card-leagues` from `main` at `a666d49`, started on top of #202 before that was merged.
- **Decisions (owner):** two lists side by side; one league per row with glyphs, names and records as before, plus the manager's goal and ranks at his position; lineup status and this week's points small; closed leagues behind a button; after trying it, a purple line and tint on "Show recent trades" so that it stands out.
- **Decisions (assistant, changeable):** lists stay within 25% of his value (15 points for the cheapest), except the closest two; one pick at most; up to eight open leagues before the button; closed leagues of other managers show records without goals, which saves about three requests per league; *Trade* only in dynasty leagues, because the calculator is for those; a way back from the calculator to the card.
- **Files:** `player_card.js`, `player_card_view.js`, `player_card.css`, `player_rankings.js`, `player_rankings.css`, `players_list.css`, `ux_improvements.css`, `value_history.js` (chart labels avoid each other more), `app.js`, `index.html`, `test_player_card.js`, `test_ui_improvements.js`, `test_command_center_browser.js`, `help/players.html`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** all 350 browser tests passed. The first full Node run had 6 failures of 1,161, all in `test_ui_improvements.js`, which cut code out of `app.js` up to a function that this batch moved; after correcting those markers and moving the league name test to the new function, all 1,161 passed. Deployment packaging passed. The recent trades button was changed after those runs; the 19 browser tests for the card, market and trends passed again. Real cards of six players were viewed at 390, 320 and 1280 px without sideways overflow.
- **Known limitations:** the goals and ranks appear a few seconds after the first card is opened, while picks and rosters load.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** approved by the owner; merged as #203 (`d3fffce`) and deployed on 2026-12-27 (local time). All CI passed on the pull request. On `main` one browser test failed; see PLAYER-CARD.5.

### PLAYER-CARD.3 — The player card as a trading card (2026-12-27)

- **Objective (owner request):** reorganize the player card: rich in information, simple in design, everything on one card without tabs, a large photo and the feel of a trading card. This is part 1 of 2.
- **Branch / baseline:** `feature/player-card-design` from `main` at `36ec1ac`.
- **Decisions (owner, over three rounds of mockups):** value left and points per game right of the photo; team colors; drafted and worth stays; no summary sentence; the age number in a brighter shade of the line's color, not a team color; one smooth connected value line with purple below and a few white numbers, opening into this season's points; one-letter months with a bold year; one button for recent trades; You send and You get right above the leagues.
- **Decisions (assistant, changeable):** the frame has the team's color too; "Rarely drafted" when fewer than half of the drafts took him; the chart always shows everything since April 2025, without the 3 months and 1 year buttons (picks keep them); a finished game of this week is a normal bar, and one in progress is blue and outside the average; a desktop card is 480px wide.
- **No longer on the card:** the average lines of past seasons on the points chart (their averages are under the season ranks), the shading of what each round costs, the green and red marks for the highest and lowest value, and the number of places gained or lost at his position.
- **Files:** new `player_card.js`, `player_card_view.js`, `player_card.css`, `fonts/` (Barlow Condensed 700 and 800 with the Open Font License), `test_player_card.js`; changed `app.js`, `index.html`, `pick_view.js`, `pick_view.css`, `value_history.js`, `player_rankings.css`, `players_list.css`, `theme.css`, `prepare_command_center_pages.js`, `test_value_history.js`, `test_command_center_browser.js`, `help/players.html`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`. The old points chart and its styles are deleted.
- **Tests (locally run by the assistant):** 1,156 Node tests passed; packaging works. Browser: 345 of 346 passed; `TREND.2 the drafted and worth lines` changed the market values before the page had loaded them. The test now waits for the list, and passed 5 of 5 with five tests at once. Before the tests were updated, 21 failed, all about the old card. Sixteen real players viewed at 390 and 320px, some at 768 and 1280px, in the dark, light and Bears themes: free agents, injured players with practice reports, a player with too few trades, missing photos, open trades, no sideways scrolling, no page errors.
- **Known limitations:** the average counts games in which he played without a point, as Sleeper does. The league rows are the earlier ones until part 2.
- **Next:** part 2: players at the same price and at other positions, and league rows with goals and position ranks that open the calculator with the league and manager filled in.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** merged as #202 (`a666d49`) and deployed on 2026-12-27 (local time). All CI passed. On the live site the changed files match `main` and two cards were checked at 390 and 1280 px.

### AGE-LINE.2 — A name for the age line (2026-12-27)

- **Objective (owner request):** a subtle "Age" label, so the line under a player's picture explains itself.
- **Branch / baseline:** `feature/age-line-label` from `main` at `a9308a0`.
- **Decision (assistant, changeable):** above the left end, where the owner pointed; above the right end for players under about 23, whose number is on the left.
- **Files:** `app.js`, `test_command_center_browser.js`, `DESIGN_SYSTEM.md`, `HELP_REFERENCE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** 1,146 Node tests passed; packaging works. Browser: 341 of 342 passed; `automatic refresh retrieves and displays a newer staging snapshot` ran out of its 30 seconds with five tests at once (it slows the browser six times on purpose, and did the same in TWO-WAY.1), then passed 8 of 8 with two at once. Ages 21.4, 22.9, 27.7 and 39.9 viewed at 390 and 320px in the light theme.
- **Rollback:** revert the commit; no data or saved settings change.
- **Status:** merged by the owner as `85d9e3e` (#201); the branch is deleted. CI passed on the pull request and on `main`, deployment succeeded, the live files matched, and the owner's phone showed the label.

### VALUE-HISTORY.2 — Player values back to April 2025 (2026-12-27)

- **Objective (owner request):** show more history on the value chart of a player card, back through 2025.
- **Branch / baseline:** `feature/value-history-2025` from `main` at `b8a88b3`.
- **Data:** trades of 1,523 leagues from 2025 and 1,807 from 2026, read once (36,105 requests, none failed), gave a value for all 91 weeks and 462 players. The rebuilt value for 2026-12-27 differs from the nightly one by a median of 0.8%.
- **Decisions (owner):** back to April 2025; 3 months, 1 year and All; opens on 3 months; plain line, season starts marked, gaps left blank, long views lightly smoothed, a tap gives the week's own value.
- **Decisions (assistant, changeable):** the rebuilt weeks replace the earlier rebuilt ones from October to December, so that Travis Hunter has values there too; days older than 100 thin out to one a week; the chosen view is not saved.
- **Files:** `player_value_history.jsonl`, `value_history.js`, `pick_view.js`, `pick_view.css`, `market_values.py`, `collect_market_trades.py`, `test_value_history.js`, `test_market_values.py`, `test_command_center_browser.js`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** 1,146 Node tests, 342 browser tests and 27 Python market tests passed; packaging works. Real players checked at 390px dark and 320px light: no sideways scrolling, no page errors.
- **Known limitations:** age and search rank are today's for every week and steer rarely traded players; January and February 2026 had only 700 to 850 trades per 4 weeks; waiver level is today's for every week. The history file grows from 59 to 315 KB (87 KB compressed), read when a card with a chart opens.
- **Rollback:** revert the commit; days saved since then need to be kept.
- **Status:** merged by the owner as `a9308a0` (#200); the branch is deleted. CI passed on the pull request and on `main`, deployment succeeded, the four main files matched, and five players were checked on the live site at 390 and 320px. Right after a release a browser can keep old scripts for up to 10 minutes and draw the new data with them; a reload fixes it.

### TWO-WAY.1 — Travis Hunter and other two-way players on the Players tab (2026-12-27)

- **Objective (owner report):** Travis Hunter did not show up in the player search.
- **Branch / baseline:** `fix/two-way-players` from `main` at `8b430af`.
- **Root cause:** Sleeper lists him as `DB` with `DB, WR` eligibility. The Players tab, the season ranks and the nightly market job read only the first position and keep QB, RB, WR and TE. The job also saved trades with him as if he were not in them, or not at all when he was alone on a side. Fullbacks were missing for the same reason.
- **Decisions (owner):** a general rule, no list of names; rank him among receivers; read recent trades again so his count.
- **Decisions (assistant, changeable):** lineup suggestions, scoring, Auto Subs and injury matching keep Sleeper's own position. The one-time reread changes only trades with a two-way player or fullback.
- **Files:** `player_rankings.js`, `players_list.js`, `players_list.css`, `trade_view.js`, `app.js`, `collect_market_trades.py`, `collect_rookie_drafts.py`, `rookie_draft_history.json` (his position), `.github/workflows/refresh-player-market-values.yml` (90 instead of 45 minutes, for the reread), `test_player_rankings.js`, `test_market_values.py`, `test_command_center_browser.js`, `HELP_REFERENCE.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1141 of 1141, Python market and rookie draft tests 37 of 37, packaging. Browser 339 of 340: the injury report's automatic refresh test timed out while the computer was busy, then passed 8 of 8 alone. Real leagues at 390 and 320px. Against real trades from 60 leagues, the reread added five trades with Hunter and changed no others.
- **Market value:** he needs 4 trades in the last 4 weeks. The five trades in the sample were from April to September 1, so he may show "Few trades" at first. Until the market job has run once after the merge, he has no value and counts as "No value" in the results of the picks he was drafted at.
- **Rollback:** revert the commit. The older job can read the new state file.
- **Status:** merged by the owner as `94f0e4c` (#199). CI passed on the pull request and on `main`; deployment succeeded, six live files matched, and he was found on the live site. The market job had not run since; a count over all 1,808 leagues found 6 trades with him in the last 4 weeks, enough for a value.

### PICK-LINK.1 — Dynasty Draft Picks opens the pick chart (2026-12-27)

- **Objective (owner request):** the Sankey of past rookie picks was hard to find. Link to it from Dynasty Draft Picks and mark its button with a chart icon.
- **Branch / baseline:** `feature/pick-chart-link` from `main` at `a939d86`.
- **What changed:** the button "What rookie picks turned into" is also at the top of Dynasty Draft Picks. It opens Players > Market > Picks with the chart open and in view, and clears a search or filter left there. Both buttons have a small flow icon.
- **Files:** `index.html`, `pick_view.js`, `pick_view.css`, `help/teams.html`, `test_command_center_browser.js`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1140 of 1140 and browser 339 of 339; the pick tests again after a last spacing change; packaging. Real leagues at 390px dark and 320px light, with no page errors or sideways scrolling.
- **Rollback:** revert the commit.
- **Status:** merged by the owner as `8b430af` (#198). CI passed on the pull request and on `main`; deployment succeeded, four live files matched, and the button opened the chart on the live site.

### PORTFOLIO-SORT.1 — Portfolio Summary order and a plain score (2026-12-27)

- **Objective (owner request):** list the leagues that matter most first, and make the Team Outlook score look different from the rank chips.
- **Branch / baseline:** `feature/portfolio-sort` from `main` at `3b09cf8`.
- **Decisions (owner):** alive Chopped leagues first; then Redraft and Keeper leagues still alive for the title, by place; then Dynasty leagues by Team Outlook score, highest first. The score is a colored number without a chip.
- **Decisions (assistant, changeable):** Redraft and Keeper leagues out of the title race (including 3rd-place games) go below Dynasty, above finished Chopped leagues. An unknown bracket never moves a league down. Dynasty leagues without a score come last among Dynasty. Until all scores are in, Dynasty stays in order of place and then moves once.
- **Files:** `app.js`, `team_outlook_view.js`, `team_outlook.css`, `index.html`, `capture_help_images.js`, `help/teams.html`, `help/images/teams-row.png`, `test_command_center_browser.js`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1140 of 1140; full browser run 336 of 337, where only the new test failed because of its own stand-in data. After that test was fixed, it and the related tests passed (46 of 46). Packaging passed. 28 real leagues at 390 and 320px, dark and light, with no page errors or sideways scrolling.
- **Known limitation:** the Dynasty rows move once, a few seconds after the section is opened, when the last score arrives.
- **Rollback:** revert the commit.
- **Status:** merged by the owner as `a939d86` (#197). CI passed on the pull request and on `main`; deployment succeeded, six live files matched, and the order was checked on the live site with real leagues.

### PLAYER-CARD.2 and TREND.2 — Age line, season averages, drafted and worth, and a new trend (2026-12-27)

- **Objective (owner request):** make the player card explain itself: age against his prime, each season's average on the points chart, what he cost and is worth in picks, and a trend that matches the chart. Projection beside points in the Week view.
- **Branch / baseline:** `feature/player-card-context` from `main` at `56b0268`.
- **Root cause of "Steady":** the trend compared 4 weeks with the 4 before and hid every change under 2.8 times its error. 23 of 49 players whose chart moved 20% or more in 4 weeks read "Steady".
- **Decisions (owner):** last 2 weeks against the 4 before, with 4 against 4 as the fallback; the same trend in the Market list and Trending; places at his position under the rank; no "Available" list; no age in the Week view; full PPR for points and projections there, because one league with unusual scoring put players on top.
- **Decisions (assistant, changeable):** the cutoff for a clear move is 2.0 instead of 2.8, measured by shuffling trade dates (2 weeks: 23 real moves, 6.7 by chance; 4 weeks: 51 and 13.8). Unclear changes are gray on the card and left out of the list. Places count today's players he passed, so they always have the sign of the trend.
- **Files:** `market_values.py`, `collect_market_trades.py`, `player_market_values.js`, `pick_history.js`, `pick_view.js`, `pick_view.css`, `app.js`, `index.html`, `player_rankings.css`, `player_market_values.css`, `players_list.css`, `help/images/players-season.png`, `test_market_values.py`, `test_player_market_values.js`, `test_pick_history.js`, `test_command_center_browser.js`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1140 of 1140 and browser 336 of 336; Python market tests 24 of 24; packaging. Three real players at 390 and 320px, dark and light, with no page errors.
- **Data:** `player_market_values.json` is not part of the change. Until the nightly job (or a manual run) after the merge, the site keeps the old trends.
- **Known limitations:** about one in four clear moves can be chance; season averages close together overlap on the chart.
- **Rollback:** revert the commit and run the nightly market job once, because the old app would show an arrow for every change in the new file.
- **Status:** merged by the owner as `5578217` (#196). CI passed on the pull request and on `main`; deployment succeeded and eight live files matched. A market update run by hand (`3b09cf8`) put 40 clear trends on the live site, and three real player cards were checked there.

### ACCOUNT-AVATAR.1 — Sleeper picture by the name in the header (2026-12-26)

- **Objective (owner request):** show the Sleeper avatar instead of the generic person icon.
- **Branch / baseline:** `feature/account-avatar` from `main` at `77fb2c4`.
- **What changed:** the header and the account panel show the avatar from the Sleeper profile that loading already reads. The person icon and the initial stay for accounts without one and when the picture does not load. A load warning is an orange ring around the picture.
- **Files:** `index.html`, `account.js`, `account.css`, `app.js`, `test_command_center_browser.js`, `HELP_REFERENCE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** full Node and browser suites and packaging passed; two real accounts at 390 and 320px, and one with a load warning, showed the picture with no page errors or sideways scrolling.
- **Rollback:** revert the commit.
- **Status:** merged by the owner as `7fe13cc` (#195). CI passed on the pull request and on `main`; deployment succeeded, four live files matched and two real accounts showed their picture on the live site.

### ACCOUNT-ANYWHERE.1 — Sign in and reload from every tab (2026-12-26)

- **Objective (owner request):** make the username and Load My Leagues easy to find, from whatever tab you are on.
- **Branch / baseline:** `feature/account-anywhere` from `main` at `2307593`.
- **Starting point:** the username was remembered but nothing loaded; the app opened on the last tab with empty sections and no way to load there. Once loaded, the box was below the screen on Today.
- **Decisions (owner):** load by itself every time; remember one username, the last; take the box off Today; keep the name in the header small.
- **What changed:** a sign-in box on every tab until leagues are loaded, which then shows progress; the name in the header opens a panel that drops down with Reload my leagues and Use another username.
- **Decisions (assistant, changeable):** progress is in the same place as the sign-in box, not at the top as in the mock-up, so sections do not jump when it goes; typing another username keeps the leagues on screen until it is loaded; the progress stays until player data is in; an orange icon marks something that did not load.
- **Files:** Added: `account.js`, `account.css`. Modified: `index.html`, `app.js`, `nav.js`, `gameday.js`, `trade_view.js`, `prepare_command_center_pages.js`, `test_command_center_browser.js`, `help/index.html`, `help/lineups.html`, `help/leagues.html`, `HELP_REFERENCE.md`, `README.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1139 of 1139 and browser 331 of 331 passed (one refresh test added afterwards passed with the other account tests); packaging includes both new files. Three real loads (29 leagues at 390 and 1280px, 11 at 320px), dark and light, with no page errors or sideways scrolling; a remembered account loaded by itself on reopening Lineups in about 2 to 3 seconds. Python not run (no Python changes).
- **Known limitations:** not tried on a real iPhone, where the keyboard covers the bottom of the screen; every visit now makes the league requests that used to wait for a tap.
- **Rollback:** revert the commit.
- **Status:** merged by the owner as `77fb2c4` (#194). CI passed on the pull request and on `main`; deployment succeeded and four live files matched. The owner opened it on an iPhone.

### DRAFT-COST.1 — What each player cost in redraft and keeper leagues (2026-12-26)

- **Objective (owner request):** in an opened redraft or keeper league under Portfolio Summary, show each player's auction price or draft pick (1.08), in a column before the age.
- **Branch / baseline:** `feature/roster-draft-cost` from `main` at `e555987`.
- **What changed:** a Draft column from the league's own Sleeper draft (`draftCosts` in `portfolio_picks.js`), and a line under the roster that explains it. Two requests, the first time such a league is opened.
- **Decisions (assistant, changeable):** the price is what he cost in that league's draft whoever took him, so a player from a trade shows it too; a keeper shows the price or pick he was kept at; a player who was not drafted gets a dash; no column before the draft is done; Chopped leagues are left out.
- **Files:** `portfolio_picks.js`, `app.js`, `portfolio.css`, `test_portfolio_picks.js`, `test_command_center_browser.js`, `help/teams.html`, `HELP_REFERENCE.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1139 of 1139. Browser 319 of 323 in the full run; the other four were new tests that found picks such as 10.12 wider than their column, and passed after it was widened, together with all Portfolio tests. Packaging ran. New: 2 Node and 8 browser tests. Tried with one real auction keeper league and one real snake redraft league at 390 and 320px. No Python changed, so Python was not run.
- **Known limitations:** a player who was drafted, dropped and picked up again still shows his draft price; a league's own keeper rules may value him differently.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `5dfc73b` (#193). CI passed on the pull request and on `main`. Deployment succeeded; four live files matched, and both real leagues showed the right costs at 390 and 320px.

### HELP-QUICK-START.1 — Short picture guides and one full reference (2026-12-26)

- **Objective (owner request):** replace help nobody reads with something quick to take in, with pictures, and keep today's guides in one searchable file.
- **Branch / baseline:** `feature/help-quick-start` from `main` at `11f4236`.
- **Starting point:** ten guides, about 20,000 words, no pictures.
- **Decisions (owner):** a quick card behind every "?"; real league and player names with made-up usernames; a link to the full reference on each page; a "Start here" link on Today with a turning gold question mark, never opened by itself.
- **Changed by the owner (2026-12-26):** the quick cards belong in this batch, because opening another window meant going back and loading the leagues again.
- **What changed:** every "?" opens a quick card over the app; "Show me more" and Start here open the guide in the same sheet. Six short guides and a quick start page, about 1,750 words with pictures. `HELP_REFERENCE.md` has all ten old guides (every word compared; only the repeated page headers and "Return" links are left out). The old addresses redirect. `capture_help_images.js` retakes the pictures.
- **Decisions (assistant, changeable):** a card is read from its guide section, so the text exists once; guides follow the app's light or dark choice, the pictures are always dark; the link about practice reports opens the guide without a card.
- **Files:** Added: `HELP_REFERENCE.md`, `help_cards.js`, `capture_help_images.js`, `help/guide.css`, `help/guide.js`, `help/images/`, `help/index.html`, `help/lineups.html`, `help/games.html`, `help/trades.html`, `help/teams.html`, `help/players.html`, `help/leagues.html`. Replaced by redirects: the ten old guides. Deleted: `help/help.css`. Modified: `index.html`, `app.js`, `nav.js`, `nav.css`, `prepare_command_center_pages.js`, `test_command_center_browser.js`, `README.md`, `ARCHITECTURE.md`, `AGENTS.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1137 of 1137, browser 315 of 315, packaging ran. New: 5 browser tests (Start here and its coin; every guide link, anchor, picture, length and width; every "?" card; a card that cannot load; old addresses). Cards and guides viewed at 390 and 320px and 1280px dark, and 390px light. No Python changed, so Python was not run.
- **Known limitations:** pictures show one day in one account and have to be retaken when a screen changes; Monday Night Miracles has no picture yet, because it only opens on Mondays. The architecture explorer (`docs/architecture/`) is a snapshot and still lists the old guides.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `e555987` (#192). CI passed on the pull request and on `main`. Deployment succeeded; every changed live file matched, all 18 cards opened with their pictures at 390 and 1280px without errors, four old addresses redirected, and the full reference opens.

### GAMEDAY-CHANNELS.1 — TV channels for wheresbaldo69 (2026-12-26)

- **Objective (owner request):** wheresbaldo69 sees the TV channel numbers in GameDay, like nytman and codeinedreamer.
- **Branch / baseline:** `feature/tv-channels-user` from `main` at `bfbb661`.
- **What changed:** one username added to the list in `nfl_gameday_channels.js`. The channel numbers and networks are the same for all three.
- **Files:** `nfl_gameday_channels.js`, `test_nfl_gameday.js`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1137 of 1137, the 9 GameDay browser tests, packaging ran. With real data wheresbaldo69 saw 979 and 910 on LAR at SEA, and weezul93 (not listed) saw no channels on any game. The full browser suite was not run locally; CI runs it. No Python changed, so Python was not run.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `11f4236` (#190). CI passed on the pull request and on `main`. Deployment succeeded; wheresbaldo69 saw 979 and 910 on LAR at SEA on the live site, and weezul93 none.

### TEAM-OUTLOOK.3 — Records in the team lists, and a box around mine (2026-12-26)

- **Objective (owner request):** show each team's record and place in the list under a position box, the record after each name in "All 12 teams", both colored, and a purple box around "You".
- **Branch / baseline:** `feature/outlook-records` from `main` at `04b2868`.
- **What changed:** as asked, with the record, estimated place and colors of the Portfolio table (`teamRecord`, `portfolioRankColor`). An unreadable record shows nothing. **(Assistant, changeable):** the FLEX and Picks lists show it too; the purple box is also in Projected standings, which shares the design; at 360px or narrower the record goes under the name.
- **Files:** `team_outlook_view.js`, `season_forecast_view.js`, `team_outlook.css`, `test_command_center_browser.js`, `help/portfolio-summary.html`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1137 of 1137, browser 310 of 310, packaging ran. The Team Outlook browser test now also checks records, colors, the box and column alignment at 1280, 390 and 320px. Checked in one real league at 1280 and 390 dark and 320 light, without errors or sideways overflow. No Python changed, so Python was not run.
- **Known limitations:** place is estimated from wins and then points, so a league with other tiebreakers can differ.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `bfbb661` (#189). CI passed on the pull request and on `main`. Deployment succeeded; six live files matched, and one real league showed all 12 records in both lists at 1280, 390 and 320px without errors.

### TRADE-TARGETS.1 — Sell Now and Buy Now (2026-12-26)

- **Objective (owner request):** player-focused sections on Teams: players to trade away now and players to acquire now, based on the player and on the team that has him, with leagues, a manager, recent trades and an offer.
- **Branch / baseline:** `feature/trade-targets` from `main` at `3dfbfa1`.
- **What changed:** two sections under Trade Suggestions. A player opens to his recent trades in other leagues and a fair trade per league, which opens in the calculator and has a way back.
- **Decisions (owner):** Sell Now has only fading players, rated 3 or lower for age next season; Buy Now covers building and win now teams by goal; closed leagues are shown and marked; building teams may buy young running backs still in their prime next season, in this list only. **(Assistant, approved in the plan, changeable):** 40 points to sell and 80 to buy; "helps little today" is hurt, under three games, or a scoring rank deeper than 1.5 times the market rank plus 6; the player is the most valuable piece on his side; three trades per league; recent trades where he was alone for up to three pieces come first.
- **Also decided (assistant, changeable):** tight ends for building teams only in the top 6, and no 1st for another 1st, as in Trade Suggestions.
- **Defect fixed:** Prime from TEAM-OUTLOOK.2 did not move on a year (see its status). This changes some labels, goals and suggested trades on the live site.
- **Real leagues (owner's 21 dynasty leagues):** Sell Now 25 players, 8 with a fair trade; Buy Now 31 for building teams, 24 with one, and 32 for win now teams, 17 with one. All 151 trades agreed with the calculator. Trade Suggestions gives exactly the same 87 trades as `main` with only the Prime fix.
- **Speed:** both lists in 4 to 5 seconds when a section is first opened, longest single task about 0.2 seconds.
- **Files:** Added: `trade_targets.js`, `trade_targets_view.js`, `trade_targets.css`, `test_trade_targets.js`. Modified: `team_outlook_view.js`, `trade_partners.js`, `trade_partners_view.js`, `trade_partners.css`, `app.js`, `index.html`, `prepare_command_center_pages.js`, `test_command_center_browser.js`, `help/navigation.html`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1137 of 1137, browser 310 of 310, packaging ran. New: 13 Node tests and 10 browser tests. No Python changed, so Python was not run. Real leagues opened at 1280 and 390 dark and 320 light without errors or sideways overflow.
- **Known limitations:** "out" doesn't say how long; a player who scores less than his value may be falling, not a bargain; recent trades show what others paid, not what a leaguemate accepts; a 1st shows its highest value over all leagues on the row.
- **Rollback:** revert the commit; keep the `Number(info.age)` line in `team_outlook_view.js`.
- **Status:** Merged by the owner as `7dce3b9` (#188). CI passed on the pull request and on `main` (four browser parts, 1m39 to 3m03). Deployment succeeded; 10 live files matched, both lists filled in about 4 seconds, all 151 trades opened as fair, and age ratings now change by year.

### FUTURE-PICKS.1 — A 2028 pick is worth an average 2027 pick (2026-12-26)

- **Objective (owner request):** a 2028 1st at 187 is too low; it should be between the 2027 1.05 and 1.06 until a few games into 2027 show if it is early or late.
- **What changed:** a pick two drafts out has the average value of the next draft's same round, or its price in trades if that is higher. Same branch and pull request as TEAM-OUTLOOK.2.
- **Evidence:** the average 2027 1st is between the 1.05 and the 1.06 in the 2, 4 and 8-week values. In trades a 2028 1st goes for about 187 (204 trades in 4 weeks), so this is an owner decision above the market, and the pick's card shows both numbers.
- **Decisions (assistant, changeable):** rounds 2 to 4 follow the same rule; 2029 picks keep their price in trades; the nightly files are not changed.
- **Known limitations:** once the 2027 rookie drafts are over there are no 2027 picks to compare with, so between then and the first weeks of the 2027 season a 2028 pick goes by its price in trades. Leaguemates who go by the market may value the pick lower than the calculator does.
- **Files:** `player_market_values.js`, `app.js`, `test_player_market_values.js`, `test_command_center_browser.js`, `help/navigation.html`, `help/portfolio-summary.html`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1124 of 1124 and browser 300 of 300 with both changes; packaging ran. No Python changed, so Python was not run again after TEAM-OUTLOOK.2. The 21 dynasty leagues opened without errors; 34 of 34 suggested trades agreed with the calculator.
- **Rollback:** remove `futurePicks` from `periodRows`.
- **Status:** merged with TEAM-OUTLOOK.2 as `3dfbfa1` (#187) and live: a 2028 1st shows 244, between the 2027 1.05 (260) and 1.06 (232).

### TEAM-OUTLOOK.2 — A team rating that follows how you win (2026-12-26)

- **Objective (owner request):** rate a team by high performing starters, market value, useful depth and how long its core stays in its prime, and show it when a starter is hurt.
- **Branch / baseline:** `feature/team-rating` from `main` at `9b8dbba`.
- **What changed:** new formula for all four parts of Team Outlook; position scores with FLEX and "healthy"; lines for injuries, prime over three years, top players and extras. Trade Suggestions uses the same outlook, also for next season.
- **Decisions (owner):** parts 40/30/15/15; Lineup by points 55, market value 30, against the league 15; hurt players fade by games missed; prime is an age rating of 4 or 5; superflex is a second quarterback spot. **(Assistant, changeable):** the last starter in the league is worth about 50; normal backups are 1 QB, 2 RB, 2 WR and 1 TE; an extra needs 40 market points; a short window is under half the lineup in its prime in two years; "healthy" shows from 5 points.
- **Changed from the plan:** players are put on spots by points and market value together, so a better player never lowers the score; flex is graded among all RB, WR and TE; the weekly stats load with the other data instead of after the first scores, so no number changes on screen.
- **Evidence:** 2,280 checks of teams after Weeks 5, 7 and 9 in 64 past leagues, against their later scoring: Lineup .671 (was .661), Depth .514 (was .226). Market value was preseason dynasty ADP there, because old market values don't exist, and injuries were not part of it. Value and Prime can't be tested on the past.
- **Injury shares:** 619 cases from 2023 to 2025, bye weeks not counted.
- **Found on real leagues:** a quarterback who lost his job (Aaron Rodgers, 17.5 points a game) was the best free agent and wiped out Depth in several leagues; a free agent now must have played in one of his team's last two games.
- **Files:** `team_outlook.js`, `team_outlook_view.js`, `team_outlook.css`, `trade_partners_view.js`, `test_team_outlook.js`, `test_command_center_browser.js`, `help/portfolio-summary.html`, `help/navigation.html`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1123 of 1123, browser 300 of 300, Python 717 of 717, packaging ran. New: 10 Node tests and 1 browser test (a quarterback out one week, five weeks, and failed weekly stats). The owner's 21 dynasty leagues opened at 1280, 390 dark and 320 light without errors or sideways overflow; 39 of 39 suggested trades opened in the calculator agreed.
- **Effect on real leagues:** of 250 teams, 46 changed label, 33 changed trade goal and 36 moved more than 5 points (FUTURE-PICKS.1 included). 42 are marked as a short title window.
- **Speed:** all 21 scores in 1.2 to 2.8 seconds; all trade suggestions in about 5 seconds, as before.
- **Known limitations:** an injury share is an average and doesn't know a return date; a rostered player who lost his job but is not hurt still counts by his season average; scores compare teams within one league; labels and trade goals change for some teams.
- **Next (own plan):** a trade's effect on playoff chances and draft pick (#182).
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `3dfbfa1` (#187). CI passed on the pull request and on `main`. Deployment succeeded; 8 live files matched, 21 leagues were scored in about 3 seconds and 34 of 34 opened trades agreed with the calculator.
- **Defect found after the merge:** Prime was the same for all three years, because the age arrived as text and "28.4" + 1 became "28.41". Of 250 teams, 5 have a wrong label and 4 a wrong goal on the live site; no score is off by more than 4 points. Fixed in TRADE-TARGETS.1 with a regression test.

### FASTER-CI.1 — Browser tests on four machines, and every Node test in CI (2026-12-25)

- **Objective (owner request):** make the "Test Command Center Browser" workflow faster.
- **Branch / baseline:** `chore/faster-browser-ci` from `main` at `3a31553`.
- **Root cause:** 321 of 367 seconds were 299 browser tests running one at a time on one machine.
- **What changed:** the browser tests are split over four machines; `browser-regression` stays as the one result and passes only if every part passes. No test was removed or shortened. The Node steps moved to their own job, which checks every script and runs every Node test file.
- **Gap found:** six Node test files were in no workflow: `test_season_forecast.js`, `test_team_outlook.js`, `test_trade_partners.js`, `test_roster_availability.js`, `test_player_intelligence_pages.js` and `test_player_intelligence_preview.js`. They had only been run locally, also for #179 to #181.
- **Not chosen:** four tests at a time on one machine. They compete for the processor: locally that took 4 minutes.
- **Files:** `.github/workflows/test-command-center-browser.yml`, `playwright.config.js`, `LOCAL_TESTING.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** two full parallel browser runs, 299 of 299 each; Node 1113 of 1113 in a clean copy; the four parts together list all 299 tests, none twice.
- **Risk:** test setup only; nothing on the site changes.
- **Status:** Merged by the owner as `b9a0ac7` (#185). The pull request's browser workflow took 191 seconds and the one on `main` 168, against about 367 before; 299/299 browser tests over the four parts, 1113/1113 Node.

### TRADE-PARTNERS.1 — Who to trade with, and a fair trade to start from (2026-12-25)

- **Objective (owner request, #30):** find trade partners from ratings, direction, strengths, value, depth and lineup.
- **Branch / baseline:** `feature/trade-partners` from `main` at `07f1eb6`.
- **What changed:** Trade Suggestions is the first section on the Teams tab: every dynasty league with its goal and a trade count. An open league shows up to five leaguemates, why they fit, and up to three fair trades each that help both teams. A trade opens in the calculator, which has a button back.
- **Owner review (2026-12-25):** the first version was a box inside the Trade view; the owner found it buried and asked for it on Teams, as a league list with counts, and for Win now or Build to be chosen for every league. A team in the middle used to start on Both; it now starts on its stronger side (lineup or total value). The two outdated coming-soon boxes on Teams are removed. The owner then asked for the Team Outlook score and bars at the top of an open league, above the goal they explain.
- **Decisions (owner):** reasons plus examples; suggested goal that can be switched; up to two pieces a side; on the Teams tab. **(Assistant, approved in the plan, changeable):** gains of 1 point a week or 100 market points; pieces from 40 points; 24 pieces per team.
- **Calculator fix:** lineup impact used full-PPR points per game; it now uses the league's scoring, needs 3 games, and leaves out injured players only during the regular season.
- **Evidence:** in 39 player-for-pick trades since Week 4 in the owner's 21 dynasty leagues, the buyer was higher in the standings 34 times (4th against 9th on average). This shows the pattern, not that a manager will accept.
- **Review of real ideas:** the first version offered a 2028 1st for another 2028 1st and used the same second piece in every idea; both are ruled out. The owner's age ratings mark a prime, not youth (Josh Allen counts), so the screen says "prime players".
- **Owner review of real trades (2026-12-25):** in one league the owner was offered Geno Smith with four good quarterbacks already there. He only evened out the values, and 70 cases like it (150 trades checked with the day's injuries) had a player who would sit on the bench. Now every player must add 1 point a week to the lineup of the team getting him, or be in his prime for a team not on Win now; and a team with more quarterbacks worth 40 points than quarterback spots gets one only when it sends one. 129 trades remained in the app (126 in the check, none with either problem), and every league still had at least one.
- **Next season (owner request, 2026-12-25):** once a team is out of the title race, suggestions turn to the next season, and running backs of 30 or more are a poor idea unless the team is a player away. **(Assistant, changeable):** a league that can no longer trade turns too, because a trade there can't help this season; judged team by team, so a finalist can still be offered a veteran by a team that is out; "past his prime" is an age rating of 0 or 1 next season; "a player away" is a top-three lineup for next season, one such player at most.
- **How points for next season are set:** 1,802 player seasons from 2016 to 2026. Share of points per game kept the next season, by age now: RB 23 or younger .91, 24 to 26 .80, 27 to 28 .68, 29 or older .58; WR .99, .88, .79, .67; TE .84, .73, .63; QB .92, .81, .65. Tested on each season with a table from the other nine: typical miss 4.92 points a game, against 5.01 with one cut for all ages and 5.58 for "the same as this year"; better than the one cut in 9 of 10 seasons. A modest gain overall; the main one is older backs, who were 5 points a game too high. It uses points per catch scoring, applied to every league's own points.
- **Effect on real leagues:** suggestions with a back of 28 or older fell from 10 to 4 of 102. Two are in a league where the owner's team is still in the title race; two are McCaffrey for a team a player away.
- **Running backs (owner rule, 2026-12-25):** a running back, above all one over 26, is a move for a league that starts two when the rest of the team is good; a team that builds should build around QB, WR and elite TE. **(Assistant, changeable):** "starts two" means two RB spots, flex not counted; "good" is no bottom-third rank at QB, WR or TE, and the top half at all three for a back of 27 or older; "elite" is a top-6 market rank at TE. It holds for both teams in a trade; one back for another that is not 27 or older is not adding one. Result: 73 trades. Backs come in only on Win, in four leagues, all with two RB spots; four leagues have no trade under their goal.
- **Agreement:** 38 of 38 trades opened in seven real leagues showed the same fairness and lineup change in the calculator, and the way back landed on the same trade.
- **Speed:** all 21 leagues in about 5 seconds, the first in about 1; on a phone profile slowed six times, 22 seconds and 3, longest single task 0.5 seconds. Lineups took nearly all the time, so `bestLineup` now stops once every slot is filled and players who could never start are skipped: same trades in all 21 leagues, and no difference in 200,000 random lineups.
- **Requests:** picks, drafts and team names of each listed league (as Dynasty Draft Picks already does), four leagues at a time, only once the section is open.
- **Files:** Added: `trade_partners.js`, `trade_partners_view.js`, `trade_partners.css`, `test_trade_partners.js`. Modified: `app.js`, `best_ball.js`, `team_outlook.js`, `team_outlook_view.js`, `team_outlook.css`, `trade_calculator.js`, `trade_view.js`, `index.html`, `prepare_command_center_pages.js`, `help/navigation.html`, `test_trade_calculator.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1113 of 1113, browser 299 of 299, Python 717 of 717, packaging ran. New: 16 partner tests, 1 calculator test, 1 outlook test and 8 browser tests (1280, 390 and 320px, dark and light, closed deadline, no superflex, failed season stats, failed picks). Real leagues checked at 1280, 390 dark and 320 light without errors or sideways overflow.
- **Known limitations:** it can't know how managers value their own players; a label is not a manager's plan; points per game cover the whole season; a season-ending injury is treated like a short one; next season's points know age and position, not a new role, team or this year's rookies; a team out of reach before the playoffs start still goes by this season; ideas rest on 2026 scoring until the app moves to 2027.
- **Next (each needs its own plan):** a trade's effect on playoff chances and draft pick; counter offers (#50); best partner across all leagues.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `3a31553` (#181). CI passed on the pull request and on `main` (browser tests 299/299). Deployment succeeded; 12 live files matched, and all 21 leagues opened on the live site without errors (73 trades, 38 of 38 opened ones matched the calculator).

### SEASON-FORECAST.1 — Projected record, place and playoff chances (2026-12-25)

- **Objective (owner request):** project each team's record, place and playoff chance before the season from projections and rosters, with confidence growing each week; the base for showing what a trade does to playoff chances or a draft pick.
- **Branch / baseline:** `feature/season-forecast` from `main` at `22b22b6`.
- **What changed:** under Team Outlook, an open dynasty league shows playoff chance, projected record with a likely range, place, the next first-round pick, chances by week, and projected standings. After the regular season it is the season's story.
- **Decisions (owner):** starts before Week 1; season story while no games are left; dynasty leagues only; trade effects in the next release. **(Assistant, changeable):** its own section under the "All teams" table instead of above it, because Team Outlook can't show anything before Week 4; no title chances, which were no better than going by seed (0.135 against 0.136 on the error score).
- **How it was tested:** 64 finished leagues of the owner (2024 to 2026), each season forecast with a mix fitted on the other two. Error score is the Brier score; always saying the average chance scores 0.249.

| Forecast made | Playoff teams right | Error score | Wins off by | Place off by |
|---|---|---|---|---|
| Before Week 1 | 74% | .176 | 1.8 | 2.2 |
| After Week 3 | 80% | .134 | 1.4 | 1.8 |
| After Week 5 | 83% | .119 | 1.3 | 1.5 |
| After Week 8 | 87% | .093 | 0.9 | 1.1 |
| After Week 11 | 92% | .056 | 0.6 | 0.7 |

- **Chances are honest:** before Week 1, teams given about 9%, 30%, 51%, 69% and 89% made it 11%, 28%, 56%, 66% and 88% of the time. The likely range held the real wins 85% of the time or more.
- **Draft pick:** the chance of a top-3 pick beats today's method at every point tried, before Week 1 included (error .140 against .227; after Week 8 .072 against .116).
- **Finding:** in 13 of the 64 seasons the bracket did not match the standings. All 13 gave the last spot to the highest-scoring team not already in, and no league switched rules between seasons. Sleeper's settings don't list this, so it is read from past brackets. One of the owner's teams (6-8, made it) went from 12% to 78% before the last week.
- **Speed:** a league's forecast is ready in about 1 second at normal speed and 3 to 5 seconds on a phone profile slowed six times, longest single task 0.4 seconds.
- **Files:** Added: `season_forecast.js`, `season_forecast_view.js`, `season_forecast.css`, `test_season_forecast.js`. Modified: `app.js`, `index.html`, `playoff_status.js` (exports two helpers), `prepare_command_center_pages.js`, `help/portfolio-summary.html`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1095/1095 (14 new), Python 717/717, browser 290/290 on the full run (10 new), packaging OK. One small fix and one test came after that run; the 54 browser tests for this part of the page, the new one included, passed on the final code. Checked by eye with real leagues at 320 and 390px, light and dark; no page errors, no sideways scrolling.
- **Known limitations:** rosters are assumed to stay as they are; a new injury moves it slowly, because season projections don't drop; past projections may have been edited after a season began (Week 1's own projections gave almost the same accuracy); whether Sleeper posts future opponents early is not confirmed, so unposted ones are random; the mix comes from the owner's leagues and should be checked again after 2027. A live preseason forecast can't be tried until Sleeper posts 2027 projections.
- **Next (each needs its own plan):** playoff chances and draft pick before and after a trade; trade partners and ideas (#30, #50, #108); next year and the year after.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `07f1eb6` (#180). CI passed on the pull request and on `main` (browser tests 291/291). Deployment succeeded; eight live files matched, and two leagues opened on the live site in about a second without errors. Owner check pending, including whether the last-spot rule is right for each league.

### TEAM-OUTLOOK.1 — One score for every team in a dynasty league (2026-12-25)

- **Objective (owner request):** evaluate my team and leaguemates' teams (points now, value, depth, age, strength by position, contending or rebuilding), as the base for later trade ideas and partners (#30, #50, #108).
- **Branch / baseline:** `feature/team-outlook` from `main` at `c6d93e4`.
- **What changed:** an open dynasty league starts with Team Outlook: a 0 to 100 score, a label, four parts, position ranks, a draft capital rank, and every team in the league.
- **Decisions (owner):** one score; the name; my team plus the league table; "now" is healthy today, with full strength when it differs. **(Assistant, approved in the plan, changeable):** weights 45/35/10/10; labels by thirds of the league; no score without superflex, because the market values come from such leagues.
- **Owner review:** keeps the name "Prime", with an asterisk and a note at the bottom of the section; asked for a number at the end of each bar, for a list of every team's players when a position is tapped (built for Picks too), and for the score on the closed league rows: a Score column after Max. "Looking really good" otherwise. Removed the line naming bench players other teams would start; added a Picks rank beside the positions. Next year's picks now count at their estimated slot's price: a projected 1.01 was priced as an early 1st (300 points) and is 514.
- **Evidence:** 21 dynasty leagues, 250 teams. League scoring from season stats matched Sleeper exactly (120 of 120 players in each of three leagues). Best lineup by points per game follows Max PF (0.90) and wins (0.87); both cover the same season, so this is agreement, not prediction. Lineup and value follow each other only partly (0.62). Scores ran from 14 to 86 before slot prices; those then moved no score by more than 3 points and changed the label of one of the owner's 21 teams (38 Rebuilding to 41 On the rise, picks 3rd to 1st).
- **Speed:** on a phone profile slowed six times, a league's first outlook took 157 to 198 ms and a redraw 3 to 4 ms. With all 21 leagues, the Score column fills in 0.6 seconds at normal speed and 3.9 seconds on that slow phone, longest single task 0.25 seconds. Opening Portfolio Summary now makes the three pick requests per dynasty league that opening a league or Dynasty Draft Picks made before (shared, four leagues at a time), and loads the draft history file (106 KB).
- **Files:** Added: `team_outlook.js`, `team_outlook_view.js`, `team_outlook.css`, `test_team_outlook.js`. Modified: `app.js`, `player_rankings.js`, `portfolio_picks.js`, `index.html`, `prepare_command_center_pages.js`, `help/portfolio-summary.html`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1081/1081 (17 new), Python 717/717, browser 280/280 (11 new), packaging OK. Checked by eye with three real leagues at 320, 390 and 1280px, dark and light; no page errors, no sideways scrolling.
- **Known limitations:** at 320px league names are cut shorter to make room for the Score column; points per game cover the whole season; a season-ending injury looks like a short one in "with everyone healthy"; a label can't know a manager's plan.
- **Next (owner ideas, each needs its own plan):** trade partners from score, direction, strengths, value, depth and lineup (#30); record, mostly in the regular season; a projected final record and whether a trade raises the chance to win games or make the playoffs; for tanking teams, how much a trade improves the draft pick and the team next year and the year after.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `22b22b6` (#179). CI passed on the pull request (browser tests 280/280) and on `main`. Deployment succeeded; eight live files matched, and on the live site 29 leagues loaded with 21 scores in 0.7 s and no errors. Owner liked the local version; owner check of the live site pending.

### VALUE-CHART.1 — Pick lines, round shading, high and low on the value chart (2026-12-25)

- **Objective (owner request):** show a second draft pick as a full line, more dates, and a green high and red low with their values.
- **Branch / baseline:** `feature/value-chart` from `main` at `44cb77f`.
- **What changed:** the value chart follows mockup option C: shading for what each round's picks cost today, a dashed line for his draft slot, a solid line for a second pick, up to seven dates, and marked high and low. Tapping, hovering or the arrow keys read a day; before, the numbers needed a mouse. A line above says "Worth about a 1.02 today".
- **Decisions (owner):** option C as shown in the mockup. **(Assistant, changeable):** the second pick is the same slot in whichever other round is closest to his value today, which can be more than one round away; players without a draft slot get the closest of 1.01, 2.01, 3.01 and 4.01; picks under 10 points get no second line; pick cards get the shading only.
- **Files:** Modified: `pick_history.js`, `value_history.js`, `pick_view.js`, `pick_view.css`, `help/navigation.html`, `test_pick_history.js`, `test_value_history.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1064/1064 (6 new), Python 717/717, browser 269/269, packaging OK. Checked by eye with eight real players, signed out: 390px dark and 320px light.
- **Owner review:** the first version had a dark outline around the labels, which looked heavy, and one low label sat on the dates. Labels are now plain, smaller and placed clear of lines. Checked for all 278 players with a chart: none touches a pick line, another label or the edge; in 7 his own line still crosses a label slightly.
- **Known limitation:** the shading and pick lines are today's prices, also behind past days. A reading disappears when the card redraws.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `0ff4472` (#178). CI passed on the pull request (browser tests 269/269) and on `main`. Deployment succeeded; five live files matched and the signed-out page had no errors. The chart itself was not opened on the live site. Owner check pending.

### SCHEDULE-RECOVERY.1 — Recover from "NFL schedule unverified" (2026-12-25)

- **Objective (owner report, screenshot at 3:02 PM Central):** the page said "NFL schedule unverified" during GB at CHI and showed no suggestions.
- **Branch / baseline:** `fix/schedule-recovery` from `main` at `92a03b2`.
- **Root cause:** one live game with an unknown status word rejects the whole week. At 21:05:59Z a 10-second recorder caught Sleeper sending `metadata.status` `in_game` instead of `inprogress`, gone at the next check, while every other flag said live. That error was never retried at once, and the page looks again only every 5 minutes. The owner's own load was a few minutes earlier and was not captured, so the same cause is likely, not proven.
- **What changed:** `in_game` counts as live when all other flags agree. An unclear game state or a failed request now gets up to three tries, 1 and 2 seconds apart. While the schedule or projections are missing, the page looks again every 30 seconds, ten times, then at the normal pace; the week's own schedule is reloaded too. The message adds "trying again".
- **Safeguards:** canceled, contradictory and unknown states are still rejected after the retries, and suggestions stay hidden. The collectors share the accepted word but not the retries.
- **Evidence:** in about 40 minutes of recording, one check every 10 seconds, the old code failed four times: once late in GB at CHI and three times in the first minutes of BUF at DEN, always on the same word. All four captures fail on `main` and pass on this branch. The end of the first game and the second kickoff brought nothing else new.
- **Files:** Modified: `nfl_sleeper_weekly_schedule.js`, `app.js`, `test_nfl_sleeper_weekly_schedule.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1058/1058 (3 new), Python 717/717, browser 269/269 (3 new), packaging OK.
- **Known limitation:** another unknown word would still hide the schedule until Sleeper changes it back. GameDay gets the three tries, but not the 30-second rechecks.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `44cb77f` (#177). CI passed on the pull request (browser tests 269/269) and the schedule checks passed on `main`. Deployment succeeded; live files matched, the signed-out page had no errors, and 29 leagues loaded on the live site during a game. Owner check pending.

### TOP-VALUES.1 — Higher top values, sorted trades, no trade inbox (2026-12-25)

- **Objective (owner request):** the best players closer to 1,000 than 800, with the low end about as it is; each side of a recent trade sorted by value; no "Trades in your Inbox", which is not possible.
- **Branch / baseline:** `feature/top-values` from `main` at `c9f9af1`.
- **What changed:** shown points are `p + p * p / 3500`, where `p` is the value above waiver level. Recent trades sort each side by value. The trade calculator adds nothing for a star. Both inbox placeholders, their link code and styles, and the help text are gone.
- **Decisions (assistant, changeable):** a rising curve instead of raising everything by the same share, which would also lift the low end by 24%; a fixed amount, so one player's rise never lowers the others; the player being looked at is sorted with the rest.
- **Evidence:** first place 809 to 996; tier 2 527-582 to 606-679; tier 3 437-499 to 492-570; tier 4 347-404 to 381-451; from tier 10 down, at most 4 points. With the 13% rule removed as well, 93.7% of 2,608 real 4-week trades keep their verdict; the favored side changes in 59.
- **Decision (owner):** the 13% extra for a side with the only top-24 asset is gone, because top values are already raised. In 254 such real trades the elite side comes out a median 12.1% ahead, against 19.3% before this batch and 21.9% with both. The typical gap over all trades is 9.4% (9.8% with the 13%).
- **Files:** Modified: `player_market_values.js`, `value_history.js`, `trade_calculator.js`, `trade_view.js`, `trade_view.css`, `app.js`, `nav.js`, `index.html`, `ux_improvements.css`, `help/navigation.html`, four test files, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1055/1055 (1 new), Python 717/717, browser 266/266, packaging OK.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `66c156a` (#176). CI passed on the pull request and on `main` (pull request browser tests 266/266). Deployment succeeded; ten live files matched, and values, sorted trades and a trade were checked on the live site, signed out. Owner check pending.

### KICKOFF-SPEED.1 — Format each kickoff once (2026-12-25)

- **Objective (owner request):** the site takes a while to load, noticed on Players. Speed it up without changing any Thursday, Friday or Saturday suggestion.
- **Branch / baseline:** `fix/kickoff-speed` from `main` at `2e9ac17`.
- **Root cause:** not market values. Lineup suggestions asked for the same few kickoff days and times many thousands of times per load, and every request built a new date formatter.
- **What changed:** `kickoffText()` in `app.js` keeps the wording of each exact moment for `kickoffWeekday()`, `scheduleInfo()` and `shortTime()`. Suggestion rules, schedule checks and locked/upcoming checks are untouched.
- **Safeguards:** the key is the exact kickoff moment, the wording style and the device's time offset, so a moved kickoff or a changed time zone gets a fresh answer. Whether a game has started is never kept.
- **Evidence (29 leagues, same saved Sleeper answers, laptop speed, one run each):** ready in 2.7 s instead of 25.1 s; page frozen 1.7 s instead of 16.0 s.
- **Same results:** old and new code gave identical suggestions and identical suggestion sections in 14 of 14 comparisons with those leagues: Tuesday to Sunday of week 16, four reshuffled Thursday to Monday schedules, in Central and Tokyo time.
- **Files:** Modified: `app.js`, `test_thursday_suggestions.js`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1054/1054 (2 new), Python 717/717, browser 266/266, packaging OK. The new tests compare remembered and fresh answers all season in seven time zones.
- **Known limitation:** load time still depends on Sleeper. The remaining work is mostly schedule checks and league scoring.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `c9f9af1` (#175). CI passed on the pull request (browser tests 266/266). Deployment succeeded; the live file matched, the signed-out live page had no errors, and 29 leagues loaded on the live site in 4.3 s (one run, laptop speed). Owner check pending.

### WAIVER-LEVEL.1 — Market values in points above waiver level (2026-12-25)

- **Objective (owner request):** low-end values felt too high. Show every value above what a free agent is worth.
- **Branch / baseline:** `feature/waiver-level` from `main` at `e99dc09`.
- **What changed:** the app subtracts the 4-week roster-spot cost (110 today) from every value it shows; at or below it, "Waiver level". Trends, charts, pick gainers and trade gaps are in points. Trade sides add up with no roster-spot line. The data files and the nightly job do not change.
- **Decisions (owner):** points instead of percentages; the words "Waiver level". **(Assistant, changeable):** the 4-week level for every period and for past days; verdict limits stay 10% and 25% of full values, because on shown points small trades would look lopsided over tiny gaps.
- **Evidence:** in 241 leagues the five best unrostered players with a value averaged 129 to 132 in full values, against 140 for a 2027 3rd. The 4-week level was 104 to 126 on 12 dates since October and moved about a point a day in the last week.
- **Behavior change:** 90.6% of 2,608 real 4-week trades keep their verdict. The rest change mostly because a throw-in at waiver level now adds nothing instead of a fifth of its value. Both rules fit held-out trades about equally (median gap 10.4% against 10.3%, 6 random splits).
- **Files:** Modified: `player_market_values.js`, `player_market_values.css`, `trade_calculator.js`, `trade_view.js`, `trade_view.css`, `value_history.js`, `pick_history.js`, `pick_view.js`, `app.js`, `help/navigation.html`, five test files, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1052/1052, Python 717/717, browser 266/266 (1 new), packaging OK. Checked by eye with real values, signed out: 390px dark and light, 320px dark.
- **Known limitation:** the level is one number for all leagues; free agents are worth less in deep leagues. It moves with the nightly fit, so all shown values can shift by a point or two together.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `2e9ac17` (#174). CI passed on the pull request and on `main` (pull request browser tests 266/266). Deployment succeeded; live files matched and the signed-out live page loaded at 390 and 1280px without errors. Owner check with real leagues pending.

### AGE-TRADE.1 — Age colors, roster spots in trades, and the player in Recent trades (2026-12-25)

- **Objective (owner request):** color every player age by the owner's age-by-position table; stop charging both sides of an even trade for roster spots; make the player stand out in Recent trades.
- **Branch / baseline:** `feature/age-colors-trade-rule` from `main` at `dace4aa`.
- **What changed:** ages on Portfolio rosters and in the Players list use the six record colors; only the side with more pieces pays, one roster-spot cost per extra piece, off its smallest pieces; the player in Recent trades is in the accent color.
- **Decisions (owner):** the table; equal counts pay nothing; purple. **(Assistant, changeable):** picks count as pieces; ages under 20 and over 40 use the ends of the table.
- **Evidence:** 4 random splits of 8 weeks of trades, values fitted on 80% and tested on about 1,340 others. In even trades of two or more pieces the median gap fell from 10.1% to 7.6%; over all trades it went from 11.3% to 10.3%, with a slightly worse fit score (2.261 against 2.246) that is expected because the values were fitted with the old rule. Counting only players, not picks, fitted much worse (2.713; median gap 25.8%).
- **Open question for the owner:** the bottom of the value scale. In 241 leagues the five best unrostered players with a value average about 130 (owner's 21 leagues: 132), against 140 for a 2027 3rd and a roster-spot cost of 110. Prices match real trades; the scale just does not start at waiver level. Not changed here.
- **Files:** Modified: `player_rankings.js`, `player_rankings.css`, `player_market_values.css`, `app.js`, `trade_calculator.js`, `help/navigation.html`, `test_player_rankings.js`, `test_trade_calculator.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1050/1050, Python 717/717, browser 265/265, packaging OK. Checked by eye with real values at 390px, dark and light.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `e99dc09` (#173). CI passed on the pull request (browser tests 265/265). Deployment succeeded; live files matched and the signed-out live page loaded without errors.

### PICK-SCREENS.1 — Picks by slot, past pick results and value over time (2026-12-25)

- **Objective (owner request):** the screens from the approved mockup: market values broken out from 1.01 to 4.12, what a pick turned into, a Sankey, and a value chart on player cards. Last of three batches.
- **Branch / baseline:** `feature/pick-screens` from `main` at `9158f27`.
- **What changed:** Players > Market lists the next rookie draft by slot in Tiers and Board; a slot opens to percentages, gainers and busts; the Picks button adds the Sankey; the market part of a card shows Value over time, with the player's draft slot when most drafts took him.
- **Decisions (assistant, changeable):** slots replace the generic 2027 picks inside the tiers instead of a separate list; Trending, Volume and the trade calculator keep early, mid and late, which is how trades name them; the Sankey starts collapsed; result bars only with the Picks button.
- **Files:** Added: `pick_view.js`, `pick_view.css`, `value_history.js`, `test_value_history.js`. Modified: `app.js`, `index.html`, `pick_history.js`, `prepare_command_center_pages.js`, `test_pick_history.js`, `test_command_center_browser.js`, two test workflows, `help/navigation.html`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Root cause noted:** objects list number-like keys first, which put "More than 1.01" below "A 4th"; the order is now an array.
- **Tests (locally run by the assistant):** Node 1048/1048, Python 717/717, browser 265/265 (5 new), packaging OK. Checked by eye with the real data at 320, 390 and 1280px, dark and light, signed out.
- **Known limitation:** the value history grows by about 3.5 KB a day and is downloaded whole when a card opens. Before December 24 it has weekly points only.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `7db00d2` (#172). CI passed on the pull request and on `main` (browser tests 265/265). Deployment succeeded; pick slots, Sankey, a slot's history and the value chart were checked on the live site, signed out, at 320, 390 and 1280px. Owner check with real leagues pending.

### PICK-HISTORY.1 — Past rookie picks and a price for every slot (2026-12-24)

- **Objective (owner request):** show what past rookie picks turned into, and split the generic pick values into 1.01 to 4.12. Second of three batches; the screens follow.
- **Branch / baseline:** `feature/pick-history` from `main` at `b7472af`.
- **What changed:** a yearly collector, the file it writes (`rookie_draft_history.json`), and the app-side calculations for slot prices, percentages, gainers, busts, Sankey shares and a player's draft slot. No screen uses them yet.
- **Decisions (owner approved with the mockup):** "about the same" is within 15%; results compare with today's slot price; 12-team drafts; classes 2021 to 2025. Percentages give each year the same weight (owner, 2026-12-24): 2025 has 628 drafts and 2021 has 61, and counting every pick made results look better than they were. **(Assistant, changeable):** the 2026 class is saved but counts from February 15, 2027; run by hand once a year.
- **Files:** Added: `collect_rookie_drafts.py`, `rookie_drafts.py`, `rookie_draft_history.json`, `pick_history.js`, `test_rookie_drafts.py`, `test_pick_history.js`. Modified: `collect_market_trades.py` (finding managers is now shared), `.github/workflows/test-player-market-values.yml`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1041/1041, Python 717/717, browser 260/260, packaging OK (neither new file is deployed). The collector ran in full on December 24: 10,117 requests, 15.5 minutes, 2,448 drafts (61 in 2021 to 721 in 2026) and 21,494 spring trades. Slot prices run from 584 at 1.01 to 93 at 4.12.
- **Known limitation:** five classes, so one star can move a slot. "No market value" means fewer than four trades in the period. Slot prices assume the shape of the last two springs.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `9158f27` (#171). CI passed on the pull request and on `main` (browser tests 260/260). Deployment succeeded; the signed-out live page loaded at 390 and 1280px without errors. First nightly run with the shared manager lookup pending.

### VALUE-HISTORY.1 — Save every player and pick value each day (2026-12-24)

- **Objective (owner request):** start tracking values over time, for a later chart on the player cards. First of three planned batches; pick history with a price for each slot, then the screens, follow.
- **Branch / baseline:** `feature/value-history` from `main` at `65f0e96`.
- **What changed:** the nightly market job adds one line a day to a new file, `player_value_history.jsonl`, with every 28-day value. It starts with 12 weekly dates rebuilt from saved trades (October 1 to December 17) and the published values of December 24. No screen changes, and the file is not deployed.
- **Decisions (assistant, changeable):** daily lines; the 28-day period only, the app's default; a day without enough trades is left out; rebuilt dates are marked; a damaged file stops the job and keeps the last good files.
- **Files:** Added: `player_value_history.jsonl`. Modified: `market_values.py`, `collect_market_trades.py`, `test_market_values.py`, `.github/workflows/refresh-player-market-values.yml`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node 1031/1031, Python 706/706 (7 new), Playwright 1.51.1 260/260 with three workers, packaging completed. Published values are identical before and after the code change on the test data. December 24 rebuilt from saved trades: the same assets as the published file, largest difference 4.8%.
- **Known limitation:** rebuilt dates use today's age and search rank, which matters only for thinly traded players. The job's commit step runs only on GitHub, so its first nightly run after the merge needs a check.
- **Rollback:** revert the commit; the job then stops adding lines.
- **Status:** Merged by the owner as `b7472af` (#170). CI passed on the pull request (browser tests 260/260) and on `main`. Deployment succeeded. First nightly save pending.

### ROSTER-MARKET.1 — Market ranks on dynasty rosters only, whole league arrow (2026-12-24)

- **Objective (owner request):** the Market position rank on Portfolio Summary rosters only matters in dynasty leagues; remove it for other league types. Also fix the cut-off arrow beside an open league in the Portfolio list.
- **Branch / baseline:** `fix/roster-market-dynasty-only` from `main` at `9401551`.
- **What changed:** Redraft, Keeper, Chopped and unknown league types no longer show the Market column or its note, and opening them no longer loads the values file. The freed width goes to player names. Dynasty rosters are unchanged. The league arrow is drawn whole, open and closed, in the same place.
- **Root cause (arrow):** the league name clips its overflow so long names end in an ellipsis, and the arrow was placed 3px outside that box. The box now starts 5px further left with matching padding.
- **Files:** Modified: `app.js`, `portfolio.css`, `test_command_center_browser.js`, `help/portfolio-summary.html`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`. No additions, deletions or renames.
- **Tests (locally run by the assistant):** Node 1031/1031, Python 699/699, Playwright 1.51.1 260/260 with three workers (5 new, all failing on the baseline: Redraft, Keeper and unknown type at 320px, and the arrow at 320 and 1440px). The existing market rank test now uses a dynasty league. Packaging completed. Fixture screenshots checked at 390px in the light theme; not checked with the owner's leagues.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `6ae692f` (#167). CI passed on the pull request (browser tests 260/260) and on `main`. Deployment succeeded; the signed-out live page loaded at 390 and 1280px without errors. Owner check with real leagues pending.

### WORKFLOW.2 — Browser tests on every pull request (2026-12-24)

- **Objective (owner request):** give every branch browser test coverage, whatever its name.
- **Branch / baseline:** `chore/browser-tests-on-prs` from `main` at `837aad9`.
- **What changed:** the browser workflow now runs on pull requests to `main` and on pushes to `main`. Before, it ran on pushes to `feature/`, `fix/` and `hotfix/` branches, so `docs/` and `chore/` pull requests had no browser tests.
- **Decisions (assistant, changeable):** branch pushes no longer start it, which avoids running the same tests twice per pull request; three old branch names were removed from the trigger. It can still be started by hand for any branch.
- **Files:** Modified: `.github/workflows/test-command-center-browser.yml`, `DEVELOPMENT_LOG.md`. Test steps are unchanged.
- **Tests:** workflow YAML parsed locally. The pull request itself is the real test of the new trigger.
- **Rollback:** revert the commit.
- **Status:** Merged by the owner as `9401551` (#165). CI passed on the pull request (browser tests 255/255) and on `main`. Deployment succeeded; the signed-out live page loaded at 390 and 1280px without errors.

### WORKFLOW.1 — Branches and pull requests replace ZIP delivery (2026-12-24)

- **Objective (owner request):** fit the development process to an assistant that works directly in the local clone.
- **Branch / baseline:** `docs/local-workflow` from `main` at `17dedf3`.
- **Decisions (owner approved):** ZIP delivery is retired except on request; "open the PR" authorizes commit, push and pull request for one batch; the owner merges; the standards file is public in the repository; `main` gets branch protection.
- **Files:** Added: `COMMAND_CENTER_DEVELOPMENT_STANDARDS.md` (previously kept outside the repository), `LOCAL_TESTING.md`, `.gitignore`. Modified: `AGENTS.md`, `README.md`, `DEVELOPMENT_LOG.md`. No application, test or workflow changes.
- **Tests (locally run by the assistant, on the baseline):** Node 1031/1031, Python 699/699, Playwright 1.51.1 with its own Chromium 255/255 using three workers, packaging completed. Not repeated for these documentation changes.
- **Known limitation:** `docs/architecture/check_architecture.py` already fails; the architecture catalog needs a separate refresh.
- **Next:** run browser tests on every pull request (WORKFLOW.2); consider archiving older log entries.
- **Status:** Merged by the owner as `837aad9` (#164). CI passed on the pull request and on `main`, including browser tests on `main`. Deployment succeeded; the signed-out live page loaded at 390 and 1280px without errors.

### SHARES.1 — Share bars sized by number of shares (2026-12-24)

- **Objective (owner request):** in the Players tab's Shares view, the bar's size changes with the number of shares, as in the approved mockup. Before, every bar had the same length.
- **Branch / baseline:** `main` at `6827ffa` (archive "sleeper-nytman-main 15"); suggested branch `feature/share-bar-length`, created from `main`.
- **Decisions (assistant, changeable):** the player with the most shares fills the bar; bars start at the same left edge; search, position and the Only show filters do not change the scale, except Trades open, which recounts the shares. The league filter does too.
- **Files:** Modified: `app.js`, `players_list.css`, `test_command_center_browser.js`, `help/navigation.html`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No additions, deletions or renames.
- **Tests (locally run by the assistant):** Node suites 1031/1031. Playwright 1.63.0 with local Google Chrome (CI uses 1.51.1): 254/255 in the full run. The failure was the older test "bench injury monitoring includes reported players", which failed 6 of 12 repeats on the unchanged baseline: it repainted before the browser reported the opened report. The test now waits for that, and passed all 20 repeats. Owner's recorded leagues at 390px: bar lengths follow the counts, no page errors.
- **Rollback:** revert the commit.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### TRADE.1 — Trade calculator on the Players tab, market ranks on rosters (2026-12-24)

- **Objective (owner requests):** a trade section on the Players tab: add players and picks to two sides from market values, say whether it is even or lopsided, suggest pieces to even it out, and do not call several small pieces equal to one star. League trades narrow to two teams' rosters; custom trades take anything. An elite asset on one side only must count. Portfolio roster rows gain the market position rank beside the season rank. The owner approved the design mockups ("Let's roll").
- **Branch / baseline:** built on the uploaded archive `sleeper-nytman-main_14.zip` (no git metadata; includes PLAYERS.1); suggested branch `feature/trade-calculator`, created from `main`.
- **What changed:** a fifth Players view, Trade; "You send" / "You get" buttons in the player card; a Market column in Portfolio Summary rosters. The nightly market fit now fits a roster-spot cost with the values.
- **Model change (changes published values):** a side is its best piece in full plus each other piece less the cost, never under a fifth of that piece. Values and cost are fitted together on the same real trades. The cost is about 93 to 104 (2, 4 and 8 weeks). On three 80/20 holdout splits of 8 weeks of trades the loss was lower with the cost than without it (2.643/2.673/2.701 against 2.683/2.703/2.745). Star values fall (Jahmyr Gibbs, 4 weeks, about 1,135 to 924) and cheap picks rise.
- **Elite bonus (weak evidence):** when only one side has a top-24 asset, that asset counts 13% more. Holdout tests of an earlier flat-cost model favored it in 5 of 6 splits, but the gain was about a hundredth of the roster-spot cost's. There is a step between rank 24 and 25.
- **Decisions (assistant, changeable):** Fair within 10%, Leans within 25%; suggestions are up to two adds and two swaps in league trades, three adds in custom trades, and two-piece adds only when no single move works; a pick with no estimated slot is priced as a middle pick; lineup impact uses this season's full-PPR points per game; the trade is not saved between visits, the League/Custom choice is.
- **Interim data:** `player_market_values.json` in this batch was refitted locally from the saved `player_market_trades.json` (the old value order stands in for Sleeper's `search_rank`; trend, volume and trade counts are carried over). The next run of the refresh workflow replaces it.
- **Files:** Added: `trade_calculator.js`, `trade_view.js`, `trade_view.css`, `test_trade_calculator.js`. Modified: `app.js`, `index.html`, `players_list.js`, `players_list.css`, `portfolio.css`, `market_values.py`, `player_market_values.json`, `prepare_command_center_pages.js`, `.github/workflows/test-command-center-browser.yml`, `.github/workflows/test-player-market-values.yml`, `test_command_center_browser.js`, `test_market_values.py`, `help/navigation.html`, `help/portfolio-summary.html`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** Node suites 1031/1031 (10 new). Python 16/16 (2 new). Playwright full run 255/255 with the installed local version (CI uses 1.51.1). Trade view checked in screenshots at 320 and 390px. `market_values.build` run on the saved state file (13,006 trades): about 6 minutes on two cores.
- **Limitations:** not tried on a real phone; the refresh workflow has not run with the new fit; on the same saved history the new fit showed somewhat fewer trend arrows than the old one (2/4/8 weeks: 0/11/57 against 2/17/62); league trades are dynasty only, and values come from superflex TE premium leagues (other formats get a warning); FAAB and three-team trades are not covered.
- **Rollback:** revert the commit; the older app ignores the new fields, and the next refresh writes the old values.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### PLAYERS.1 — One Players list with four views and one player card (2026-12-24)

- **Objective (owner request):** reorganize the Players tab so it is easier to use and navigate. The owner chose design A, "One list", from four mockups, with design C's portfolio map to follow as a second batch. Added requests: league glyphs beside league names, symbols instead of words for trades open and closed, the playoff glyph (title, 5th place, consolation, out, bye) for the owner and the other manager, and the Market Value board stays available.
- **Branch / baseline:** `main` at `8b5c12c` (#160, ONE-DAY.1), rebuilt from `860c628`; suggested branch `feature/players-one-list`, created from `main`.
- **What changed:** Player Exposure, Player Performance and Player Market Values are one list with the views Shares, Season, Market and Week, one search, one row of position buttons, one Sort and filter sheet and one player card. The market tiers, Rookies, Trending, Volume and Board are in the Market view.
- **Decisions (assistant, changeable):** Shares and Week start with My players, Season and Market with Everyone; a search always covers everyone; one position at a time (Player Exposure allowed several); the Week view shows Sleeper's full-PPR projection before kickoff; recent trades need a tap outside the Market view; the words for the symbols are behind "What the symbols mean"; from 901px the Shares rows have the old table's columns. Saved sort, position and trades-open choices of the three old sections start over once.
- **Files:** Added: `players_list.js`, `players_list.css`, `test_players_list.js`. Modified: `app.js`, `index.html`, `nav.js`, `player_rankings.js`, `player_rankings.css`, `player_market_values.css`, `ui_polish.css`, `exposure_sort.js`, `prepare_command_center_pages.js`, `.github/workflows/test-command-center-browser.yml`, `test_command_center_browser.js`, `test_player_rankings.js`, `help/navigation.html`, `help/filters.html`, `help/data-controls.html`, `help/lineup-alerts.html`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** Node suites 1021/1021 (7 new). Playwright 1.63.0 with local Google Chrome (CI uses 1.51.1): 246/247. The one failure is the older test "bench injury monitoring includes reported players", which sometimes fails (2 of 10 repeats here, 3 of 12 on the unchanged baseline): it repaints before the browser reports the opened report; not changed here. Owner's recorded Week 15 leagues at 320, 390 and 1280px, with a light theme check at 320px: no page errors or sideways page overflow.
- **Limitations:** not tried on a real iPhone. Practice reports were not in the recorded data, so they were checked only with test data. In the Week view, players nobody has in the owner's leagues show no points until the week is over.
- **Rollback:** revert the commit; no stored data changes format.

### ONE-DAY.1 — One day's suggestions at a time (2026-12-24)

- **Objective (owner request):** on Thursday show only Thursday suggestions. When all its games lock, show Friday if there are Friday games, otherwise Saturday. Saturday waits until the Friday games lock.
- **Branch / baseline:** `main` at `860c628` (archive "sleeper-nytman-main 12"); suggested branch `feature/one-day-suggestions`, created from `main`.
- **Change:** `activeDeadlineSlate()` in `app.js` replaces the fixed weekday windows. This supersedes FRIDAY.1 (Friday from midnight Friday) and SATURDAY.1 (Saturday from Thursday).
- **Decisions (assistant, changeable):** a week without Thursday games starts with its next game day from Tuesday; the locked day keeps its "Locked · see them on Live" line and read-only copy until midnight. Lineup Suggestions still lists every change.
- **Files:** Modified: `app.js`, `help/lineup-suggestions.html`, `help/navigation.html`, `test_thursday_suggestions.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No additions, deletions or renames.
- **Tests (locally run by the assistant):** Node suites 1014/1014 (one new, three weekday-window tests removed or replaced). Playwright 1.51.1 with local Google Chrome 243/243. Owner's current leagues, week 16, 390px: Thursday morning shows only Thursday; clock set to Friday noon shows only Friday; Saturday morning only Saturday; no page errors.
- **Limitations:** the handoff follows the scheduled kickoff time and is checked once a minute.
- **Rollback:** revert the commit.

- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### MARKET.1 — Player Market Values from real Sleeper trades (2026-12-24)

- **Objective (owner requests):** build the trade market values into the Players tab as "Player Market Values": tiers, calmer tier colors, trend arrows; show when a player's trade volume is rising and let the user list players traded a lot recently; a date selector that chooses the weeks that values and trade counts cover.
- **Branch / baseline:** `main` at `64c9bdd` (#158, includes GAMEDAY-LIVE.2A); suggested branch `feature/player-market-values`, created from `main`.
- **Owner decisions:** dynasty, superflex, more than 1 point per tight end catch; trades from the owner's leagues and the leagues of league mates; a period of 2, 4 or 8 weeks.
- **Decisions (assistant, changeable):** only 10, 12 and 14 team leagues; 4 weeks is the default; an arrow needs a change of at least 10% and 2.8 standard errors; rising bars need at least 10 trades and 1.5 times the earlier share of all trades; picks appear in Volume only with the Picks button; values are scaled on ranks 5 to 60, so the top value is not a fixed number; ratios of ten or more read "10x+".
- **Nightly job:** `refresh-player-market-values.yml` runs at 09:43 UTC once merged to `main`, commits the two published files and `market_trades_state.jsonl` to `main` and starts the deploy workflow. It can also be started by hand. A failed run leaves the last good files in place.
- **Privacy:** the repository is public, so committed data holds players, picks and times only; no manager names, league names or league ids.
- **Files:** Added: `market_values.py`, `collect_market_trades.py`, `market_trades_state.jsonl`, `player_market_values.json`, `player_market_trades.json`, `player_market_values.js`, `player_market_values.css`, `test_market_values.py`, `test_player_market_values.js`, `.github/workflows/refresh-player-market-values.yml`, `.github/workflows/test-player-market-values.yml`. Modified: `app.js`, `index.html`, `player_rankings.css`, `prepare_command_center_pages.js`, `test_command_center_browser.js`, `.github/workflows/test-command-center-browser.yml`, `help/navigation.html`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** Python 14/14 on 3.11 with the pinned packages. Node suites 1016/1016. Playwright 1.63 (CI uses 1.51.1): full run 242/243; the one failure was the old Players tab section order, updated and passed alone. After the last display fixes only the six MARKET.1 browser tests were run again: 6/6. Collector run for real: about 7 minutes, 2,260 requests, 1,808 leagues, 2,723 trades in 4 weeks. Owner's current leagues at 320, 390 and 1280px: no page errors or sideways page overflow.
- **Limitations:** the workflows have not run on GitHub. Two-week values are rough (100 of 245 rest on fewer than 10 trades). About one arrow in six can be chance. Trades between three or more teams and trades with waiver money are left out. The nightly commits slowly add to the repository's history.
- **Rollback:** revert the commit; nothing else reads these files.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### GAMEDAY-LIVE.2A — Highlighted My leagues box with bench leagues (2026-12-23)

- **Objective (owner request):** in an opened GameDay player, include bench leagues in my section with the dark green dot at the left, and highlight my section as Player Performance does, because it blended in with the opponents' section.
- **Branch / baseline:** `main` at `145def8` plus GAMEDAY-LIVE.2 (not merged yet); suggested branch `feature/gameday-dots`. The delivered zip contains both batches.
- **Decisions (assistant, changeable):** titled "My leagues", as in Player Performance, with a count such as "2 starting · 1 bench"; starts first. Bench rows show only the dark green dot, not a playoff glyph. IR and taxi leagues stay out, as before.
- **Files:** Modified: `nfl_player_exposure.js`, `nfl_gameday_starters.js`, `player_exposure.css`, `gameday.js`, `help/gameday.html`, `test_nfl_gameday.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No additions, deletions or renames.
- **Tests (locally run by the assistant):** Node suites 1008/1008 (1 new). Playwright 1.51.1 with local Google Chrome 237/237. Owner's current Week 16 leagues at 320 and 390px, dark and light: no page errors or sideways overflow.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### GAMEDAY-LIVE.2 — Dots on closed players, playoff glyphs inside, opponents included (2026-12-23)

- **Objective (owner request):** go back to bright green, dark green and red dots for my starters, my bench and opponents' starters; show the playoff glyph (title, 5th place, consolation, out, bye) when a player is opened, also for opponents.
- **Branch / baseline:** `main` at `145def8` (#157); suggested branch `feature/gameday-dots`, created from `main`.
- **Decisions (assistant, changeable):** one red dot per opponent start, as before GAMEDAY-LIVE.1A, instead of a number; the glyph takes the dot's place on an opened league row, and the headings tell my lineups from opponents'; the legend also covers glyphs that only opponents' rows use.
- **Files:** Modified: `nfl_player_exposure.js`, `player_exposure.css`, `gameday.js`, `help/gameday.html`, `help/playoffs.html`, `test_nfl_gameday.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No additions, deletions or renames.
- **Tests (locally run by the assistant):** Node suites 1007/1007. Playwright 1.51.1 with local Google Chrome 237/237. Owner's current Week 16 leagues at 320 and 390px, dark and light: glyphs on opponent rows, no page errors or sideways overflow.
- **Limitations:** the 5th place glyph also covers any lower placement game, like the filter tile.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### KICKERS.1A — The kicker switch also controls Lineup Alerts (2026-12-23)

- **Objective (owner request):** Lineup Alerts still showed kickers with the switch OFF; they should follow it too.
- **Branch / baseline:** `feature/kicker-filter` at `70f5228`, which holds KICKERS.1. Replaces that batch's decision to always keep kickers in Lineup Alerts.
- **Change:** OFF (still the default) also removes kickers and empty kicker slots from Lineup Alerts and its counts. The switch is now labeled "Kickers", with "Applies to Lineup Alerts and Suggestions". `suggestionSlots()` is renamed `reviewedSlots()`.
- **Files:** Modified: `app.js`, `index.html`, `help/filters.html`, `help/lineup-alerts.html`, `help/lineup-suggestions.html`, `test_thursday_suggestions.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No additions, deletions or renames.
- **Tests (locally run by the assistant):** Node suites 1008/1008. Playwright 1.51.1 with local Google Chrome 237/237 (2 updated); one help sentence was added afterwards. Owner's current leagues, week 16: Action needed 8 with kickers on and 7 off, To review 27 and 26; suggestions unchanged from KICKERS.1 (73 and 71).
- **Limitations:** while the switch is OFF, nothing warns about a kicker who is out, on bye or missing.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### KICKERS.1 — Kickers out of lineup suggestions by default (2026-12-23)

- **Objective (owner request):** a filter that leaves kickers out of all lineup suggestions by default and lets the user turn them back on.
- **Branch / baseline:** `main` at `2bf8d1e` (archive "sleeper-nytman-main 10", ZIP comment `2bf8d1e2ab966d166220b762f7951141338a1342`; includes SMALL-GAIN.1, merged as #156); suggested branch `feature/kicker-filter`, created from `main`.
- **Change:** a "Kicker suggestions" ON/OFF switch in Filters, OFF by default and remembered in the browser. It covers Lineup, Thursday Night, Friday and Saturday Suggestions.
- **Decisions (assistant, changeable):** OFF also hides replacements for a kicker who is out, on bye or missing, because the owner asked for all suggestions; Lineup Alerts still report those. OFF also hides bench kickers in the bench injury report and missing kicker projections in the data coverage notes. The switch does not mark the filter pill. Auto-Subs is unchanged.
- **Files:** Modified: `app.js`, `index.html`, `help/filters.html`, `help/lineup-suggestions.html`, `test_thursday_suggestions.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No additions, deletions or renames.
- **Tests (locally run by the assistant):** Node suites 1008/1008 (2 new; existing fixtures gained the new setting). Playwright 1.51.1 with local Google Chrome 237/237 (3 new, 1 updated). Owner's current leagues, week 16: 73 suggestions with kickers on, 71 with them off; the two removed were both kickers and every other suggestion was identical. No page errors; no sideways overflow at 390px.
- **Limitations:** a deadline section that is already locked keeps the copy saved before kickoff, whatever the switch says now.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### SMALL-GAIN.1 — Quieter small gains and bench injuries (2026-12-23)

- **Objective (owner request):** keep the bench injury report closed until the user expands it, because it confuses a quick scan; raise the Points threshold from 0.5 to 1.5, or, if less risky, give changes between 0.5 and 1.5 their own dot. Users should not do unnecessary review or changes.
- **Branch / baseline:** `main` at `80622e1` (archive "sleeper-nytman-main 9", ZIP comment `80622e18e6983ea1223a0054069086db43950e93`); suggested branch `feature/quieter-lineups`, created from `main`.
- **Threshold comparison (owner's 22 current leagues with a set lineup, week 16):** 74 suggestions today. Hiding only Points changes under 1.5 gives 70 and leaves 4.0 projected points unlisted. Raising `SMALL_GAIN` itself gives 65, leaves 15.4 unlisted and changes nine leagues, including lost two-step improvements of 2.8 points, because the solver also uses that number to price moves.
- **Decision (assistant, changeable):** the owner's darker green dot. Suggestions, counts, totals and day sections are unchanged; `CLEAR_GAIN` (1.5) is display only.
- **Decisions (assistant, changeable):** the dot is lighter than GameDay's bench dot so it can be seen at 5px; small gains also carry a "Small gain" tag; the bench report shows its player count while closed and stays open across refreshes once opened.
- **Files:** Modified: `app.js`, `index.html`, `theme.css`, `help/lineup-suggestions.html`, `test_ui_improvements.js`, `test_thursday_suggestions.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No additions, deletions or renames.
- **Tests (locally run by the assistant):** Node suites 1006/1006 (1 new, 2 updated). Playwright 1.51.1 with local Google Chrome 234/234 (1 new, 2 updated). Owner's current leagues: no page errors; no sideways overflow at 320 and 390px; dots checked in all four themes.
- **Limitations:** small gains still count toward the suggestion totals.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### BEST-LINEUP.1 — Suggestions from the best legal lineup (2026-12-22)

- **Objective (owner reports and request):** Fight Milk 3 suggested Kaytron Allen (4.0) for Saquon Barkley (OUT), and Fight Milk 4 suggested unprojected Brandon Aiyuk. Work out the best possible legal lineup from the starting positions and league scoring; show the changes that must be made Thursday, then Friday, then Saturday; Lineup Suggestions always has every change that can still be made; early days need as few changes as possible.
- **Branch / baseline:** `main` at `c534659` (archive "sleeper-nytman-main 8", ZIP comment `c5346595171ab718da0b1f74b3258ba3f7141804`); branch `fix/lineup-suggestions`, which holds the earlier OUTFLEX.1 and OUTFLEX.1A uploads (`69fac6e`). This batch replaces their approach.
- **Root causes:** slots were filled one at a time from bench players eligible for that exact slot; one unprojected bench player made the app ignore everyone's points; starters without a projection were skipped.
- **Fix:** exact assignment solver, split into independent changes. See ARCHITECTURE.md.
- **Owner decisions:** build from the best full lineup; early sections show only what cannot wait; list all changes that can still be made.
- **Decisions (assistant, changeable):** minimum 0.5 points for a change, an extra step, or acting on an earlier day (was 2.5 for Points); 2.5 for replacing a starter only because he has no projection; early cards say how many other suggestions can wait.
- **Files:** Modified: `app.js`, `index.html`, `help/lineup-suggestions.html`, `test_thursday_suggestions.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No additions, deletions or renames.
- **Tests (locally run by the assistant):** Node suites 1005/1005 (17 new). Playwright 1.51.1 with local Google Chrome 233/233 (2 new; 3 updated for the new minimum and the no-projection review). 1,200 random rosters: every result was a legal lineup within 2.5 points of the true best, exact in about three of four; making only Thursday's, then Friday's, then Saturday's changes ended at the same projected total every time. Owner's 22 current leagues with a set lineup: 0.8 of 266.7 possible points left out, all from differences under 0.5; no page errors or sideways overflow at 390px.
- **Limitations:** kickers, defenses and IDP have no league projection and are not optimized. A good player whose projection is missing by mistake ranks below projected players. Projections decide; matchup and injury risk are not weighed.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### GAMEDAY-LIVE.1B — Stacked names in GameDay player rows (2026-12-22)

- **Objective (owner request):** show names as Player Performance does, keep GameDay's position tile, remove the team abbreviation.
- **Branch / baseline:** `feature/gameday-redux`, which holds GAMEDAY-LIVE.1 and 1A.
- **Decision (assistant, changeable):** glyphs, dots and the red number follow the name, vertically centered. Screen readers still hear the team. Playoffs? Playoffs!!!, Monday Night Miracles and Player Exposure rows are unchanged.
- **Files:** Modified: `nfl_player_exposure.js`, `player_exposure.css`, `gameday.js`, `help/gameday.html`, `test_nfl_gameday.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No additions, deletions or renames.
- **Tests (locally run by the assistant):** Node suites 988/988 (1 new). Playwright 1.51.1 with local Google Chrome: 230 of 231 in the full run; the other found first and last name joined without a space, which was fixed, and it and all GameDay, exposure and Monday tests then passed twice. Owner's current leagues at 320 and 390px: no cut names in the opened game, page errors or sideways overflow.
- **Limitations:** very long last names end in an ellipsis on narrow phones.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### GAMEDAY-LIVE.1A — Opponent starts and network logos in GameDay (2026-12-22)

- **Objective (owner report and request):** opponent starts did not appear anywhere in GameDay; show them as a red number to save space; show TV networks as small logos instead of names.
- **Branch / baseline:** `feature/gameday-redux`, which holds GAMEDAY-LIVE.1.
- **Root cause:** opponents were paired by Sleeper's `matchup_id`, which was empty for every playoff league checked in week 16 (2026-12-22). GAMEDAY-LIVE.1 kept that older rule, and its testing did not notice the missing opponents. Playoffs? Playoffs!!! already used the bracket.
- **Fix:** GameDay takes playoff opponents from the bracket. Leagues outside the playoffs still use `matchup_id`.
- **Decisions (assistant, changeable):** only the player row uses a number; opened players still list each opponent. Shared games show the broadcast network (NBC for NBC/Peacock, CBS for CBS/Paramount+). NFL Network uses the NFL shield. Logos are inline, so nothing is fetched; they remain their owners' trademarks.
- **Files:** Added: `nfl_network_logos.js`. Modified: `.github/workflows/test-nfl-snapshot-validation.yml` (syntax check of the new file), `app.js`, `index.html`, `gameday.js`, `gameday.css`, `nfl_gameday_starters.js`, `nfl_player_exposure.js`, `player_exposure.css`, `help/gameday.html`, `test_nfl_gameday.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** Node suites 987/987 (3 new). Playwright 1.51.1 with local Google Chrome 231/231 (1 new); GameDay tests repeated after a last one-line change to the logo lookup. Owner's current leagues at 320 and 390px, dark and light: opponent starts match the bracket opponents, no page errors or sideways overflow.
- **Limitations:** a league whose bracket is unavailable, or whose opponent is not decided, shows no opponent starts. The live view was checked with simulated scores.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### GAMEDAY-LIVE.1 — GameDay inside the Live tab, day strip, playoff glyphs (2026-12-22)

- **Objective (owner request):** opening GameDay should not log the user out; put it on the Live tab; make it easy to look ahead (for example, Sunday late games seen on Thursday); replace "Other" with sections by day, splitting only Sunday; highlight the next games in purple like Thursday Suggestions; show the playoff filter categories as glyphs before the team abbreviation.
- **Branch / baseline:** `main` at `596b9cc` (includes LABELS.1, merged as #153); suggested branch `feature/gameday-live`, created from `main`.
- **Root cause of the logout:** GameDay was a separate page. Going back reloaded Command Center, which restores the username text but not the leagues.
- **Owner decisions:** option B (day strip) and one glyph per start, from mockups; purple for the next games; bright and darker green dots stay outside the playoffs.
- **Decisions (assistant, changeable):** Sunday Night is its own tile, and Sunday morning games get one when there are any; top game = two winning records and a spread of 3.5 or less; opens on live games, else the next; GameDay now follows all filters, so its own "Show all" is gone; Best Ball stays excluded; the Timberwolves card moved to the bottom of Live; Monday Night Miracles rows keep green dots.
- **Files:** Modified: `app.js`, `index.html`, `nav.js`, `gameday.html` (now a redirect), `gameday.js`, `gameday.css`, `gameday_wolves.js`, `nfl_gameday_games.js`, `nfl_player_exposure.js`, `nfl_sleeper_weekly_schedule.js`, `player_exposure.css`, `help/gameday.html`, `help/filters.html`, `help/navigation.html`, `help/playoffs.html`, `test_nfl_gameday.js`, `test_nba_wolves_next_game.js`, `test_command_center_browser.js`, `README.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No additions, deletions or renames.
- **Tests (locally run by the assistant):** Node suites 984/984 (5 new). Playwright 1.51.1 with local Google Chrome 230/230 (new at 320, 390 and 1440px: day tiles, look-ahead, refresh, filters, old links, no account). Owner's current leagues with the clock set to Thursday, December 24: no page errors or sideways overflow at 320 or 390px, dark and light.
- **Limitations:** scores update on Refresh, not by themselves. Reloading Command Center itself still asks for Load My Leagues, as before. End times are estimates. The live layout was checked with simulated scores, not a real live game. The architecture explorer catalog was already out of date and was not regenerated.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### LABELS.1 — Suggestion badges use the filter terms and colors (2026-12-22)

- **Objective (owner request):** Thursday, Friday, Saturday and overall Lineup Suggestions use the same playoff terms, colors and abbreviations as the Filters tiles, keeping 🏆 for title teams.
- **Branch / baseline:** supplied archive "sleeper-nytman-feature-player-performance-updates" (ZIP comment `0eda0072c53268766c8d0f170c57b54cae46e4d3`), identical in content to `main` at `543d98a`; suggested branch `feature/suggestion-labels`, created from `main`.
- **Finding:** leagues playing for 5th place still showed 🏆, because the badge used the bracket status and not the filter box added in PLAYOFF-FILTER.1.
- **Decisions (assistant, changeable):** toilet bowl reads "Consol." because that is its tile (the game is in the badge's tooltip); the seed stays; Lineup Alerts shares the badge and changes too; suggestion order, My Teams and Matchups are unchanged.
- **Files:** `app.js`, `playoff_status.js`, `playoffs.css`, `test_playoff_status.js`, `test_command_center_browser.js`, `help/playoffs.html`, `help/lineup-suggestions.html`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No additions, deletions or renames.
- **Tests (locally run by the assistant):** Node suites 979/979 (1 new). Playwright 1.51.1 with local Google Chrome 227/227 (9 new, 1 replaced); after a final badge-width change in CSS, the playoff, suggestion and alert browser tests were re-run and passed. Owner's current leagues with the clock set to Thursday, December 24: badges agree with the tiles, no sideways overflow at 320 or 390px.
- **Limitations:** at 320px more long league names end in "…" than before, because the badge is wider than the old seed and trophy.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### PERFORMANCE.1 — Player Performance: my leagues panel, title trophy, open-trades switch, search (2026-12-22)

- **Objective (owner request):** make the owner's leagues stand out from Other managers in the player card; show the owner's record in each Other managers league; mark both teams that are still alive for a 1st place championship; a switch to include only leagues whose trade deadline has not expired; a search box like Player Exposure's; rename Player Rankings to Player Performance.
- **Branch / baseline:** supplied archive "sleeper-nytman-main 7" (ZIP comment `9d3fbed19b5d167acfe35cd44844186e3d157c7f`, includes RANKINGS.1); suggested branch `feature/player-performance`, created from `main`.
- **Decisions (assistant, changeable):** the trophy from the Playoffs section is the "alive" symbol; teams playing for 3rd or 5th do not get it; Chopped teams get it until they are eliminated; it appears only once playoffs start (Chopped: all season); the switch starts OFF, is remembered and leaves out leagues with an unknown deadline; the search is not remembered; internal ids and file names keep "rankings".
- **Files:** Modified: `app.js`, `index.html`, `player_rankings.js`, `player_rankings.css`, `test_player_rankings.js`, `test_command_center_browser.js`, `help/navigation.html`, `help/filters.html`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No additions, deletions or renames.
- **Tests (locally run by the assistant):** Node suites 978/978. Playwright 1.51.1 with local Google Chrome 219/219 (3 new, 3 extended). Replay of the owner's leagues recorded 2026-12-17 at 320 and 390px, dark and light: no sideways overflow; trophies shown in bracket and Chopped leagues.
- **Limitations:** a team without a trophy may be out, or its bracket may not have loaded.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### RANKINGS.1 — Player Rankings: every player by position rank (2026-12-22)

- **Objective (owner request):** list players by position rank, including those the owner has no shares of; position buttons; sort by rank, first or last name; this season plus the last three; the Player Exposure card on tap; other managers' username, record and league; an indicator of whether each league can still trade.
- **Branch / baseline:** supplied archive "sleeper-nytman-main 42" (ZIP comment `6771dccac64bec2997c38e16f4b4363d93dc2bc1`, includes PLAYOFF-FILTER.1); suggested branch `feature/player-rankings`, created from `main`.
- **Owner decisions:** option A (rank grid) from three mockups; global league filters apply.
- **Decisions (assistant, changeable):** opens on All and then remembers the last buttons; kickers and defenses left out; 50 players at a time; Other managers puts leagues that can still trade first, then teams lowest in the standings; Filters change shares and managers, not the list of players; the trade indicator is only in Player Rankings, not Player Exposure.
- **Files:** New: `player_rankings.js`, `player_rankings.css`, `test_player_rankings.js`. Modified: `app.js`, `index.html`, `prepare_command_center_pages.js`, `help/navigation.html`, `help/filters.html`, `.github/workflows/test-command-center-browser.yml`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** Node suites 977/977. Playwright 1.51.1 with local Google Chrome 216/216 (6 new, at 320, 390 and 1280px). Replay of the owner's leagues recorded 2026-12-17 with current season stats: 637 players listed. Deadline rule compared with every completed trade in those leagues: none was made after its league's deadline week.
- **CI follow-up (run on `adad9e4`, 215 of 216 passed):** "FRIDAY.1 … at 390px" read the Friday section's tab once, one animation frame before `nav.js` moved it back to Lineups. A timing gap in the test, not in the app or in RANKINGS.1. The test now waits for the move (`test_command_center_browser.js`).
- **Limitations:** ranks are full PPR, not league-scored. Opening the first card requests usernames for each league that rosters the player.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### PLAYOFF-FILTER.1 — 5th place filter box, results before Sleeper posts them (2026-12-22)

- **Objective (owner request):** once no league has a bye, add a separate filter option for leagues still in the championship bracket that can no longer finish 1st or 3rd (round-one losers playing for 5th).
- **Branch / baseline:** supplied archive "sleeper-nytman-feature-friday-suggestions" (ZIP comment `a7984520ea1cbe8fd42745cb455e36dd2b4d8678`, includes FRIDAY.1); suggested branch `feature/fifth-place-filter`.
- **Finding:** on Tuesday of week 16 Sleeper's winners brackets had no round-one winners in any of the owner's leagues, so all 13 bracket leagues read "Semifinal · opponent pending". The box alone would have shown 0.
- **Decisions (assistant, changeable):** new filter key `placement` ("5th place", also 7th in larger brackets); 3rd-place games stay in Title. The box takes Bye's slot once no league has a bye and one is past round one; both show if both have leagues. The league keeps its championship status and 🏆 elsewhere. The section summary counts these separately from title races. Finished rounds are filled in from final weekly scores until Sleeper posts winners; ties and missing scores wait for Sleeper. An existing choice of Title off carries over to 5th place.
- **Files:** `playoff_status.js`, `app.js`, `gameday.js`, `index.html`, `nav.js`, `playoffs.css`, `theme.css`, `help/playoffs.html`, `help/filters.html`, `test_playoff_status.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** Node suites 971/971 (5 new). Playwright 1.51.1 with local Google Chrome 210/210 (4 new). Score-based results checked against 42 finished 2024 and 2025 owner leagues: every winner and every next-round pairing matched Sleeper, except one two-week-final league's 3rd-place game, which is deliberately left to Sleeper. Owner's current leagues: 10 Title, 3 5th place, 5 Consolation, 4 Out.
- **Open question:** the owner counted 4 leagues out of the title and 3rd; final week 15 scores show 3.
- **Limitations:** consolation and toilet bowl results still wait for Sleeper. No owner league has an 8-team bracket, so that shape is untested.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### FRIDAY.1 — Friday Suggestions section (2026-12-22)

- **Objective (owner request):** Week 16 has NFL games on Friday, December 25. Add Friday Suggestions that work just like Thursday and Saturday Suggestions, shown from midnight Friday morning until the game begins.
- **Branch / baseline:** supplied archive "sleeper-nytman-main 41" (ZIP comment `eeea6a29fdd7d6c61bf8fab60b97b1a2afc0ee21`; includes HOTFIX.5 and BESTBALL.1); suggested branch `feature/friday-suggestions`.
- **Decisions (assistant, changeable):** "Midnight" is the device's local time. With several Friday games the section stays until the last kickoff, counts down to the next one, then locks and moves to Live, as Thursday and Saturday do. Placed between Thursday and Saturday in Lineups, with a shortcut on Today. Saturday's purple highlight and countdown. Appears in any week with a Friday game (week 12 also had one).
- **Behavior change to note:** Friday starters now count as deadline players for FLEX priority and review notes all week in Lineup Suggestions, as Thursday and Saturday starters do.
- **Files:** `app.js`, `index.html`, `nav.js`, `nav.css`, `ux_improvements.css` (comments only), `help/lineup-suggestions.html`, `help/navigation.html`, `test_thursday_suggestions.js`, `test_ui_improvements.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** Node suites 966/966 (961 before, 5 new). Playwright 1.51.1 with local Google Chrome 206/206 (2 new, 320px and 390px: hidden 11:59 PM Thursday, shown at midnight, locked at kickoff, gone Saturday). Replay of the owner's leagues recorded 2026-12-17 with the clock set to December 24–26: section opened at midnight, moved through the 12:00, 3:30 and 7:15 PM Central kickoffs, locked after the last, and was gone Saturday; no page errors or sideways scrolling.
- **Limitations:** The replay used rosters and projections recorded 2026-12-17, so its suggestions are not this week's.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### BESTBALL.1 — Best ball totals and what Monday players must beat (2026-12-21)

- **Objective (owner request):** Monday Night Miracles showed a best ball matchup at 147.34 to 96.46 while Sleeper showed 209.24 to 183.37. Show best ball the way it works (players enter the lineup by passing someone), and use the same logic in Playoffs? Playoffs!!! Matchups.
- **Root cause:** until a week is finalized, Sleeper's matchup rows for best ball leagues total a placeholder lineup. The app trusted that total and that lineup in both sections.
- **Decisions (assistant, changeable):** cards list every rostered Monday player with "Counts above X", "X short of counting" or "Counts · adds X"; ruled-out players are marked and listed last, and left out of Players to Watch; the challenge gives the score one player alone would need. Playoffs matchups show the likely lineup using projections, and are final only when no available player is left.
- **Branch / baseline:** `hotfix/monday-miracles`, on top of HOTFIX.5 (archive `e14d012c09093275329507782504869d71c59ceb` + HOTFIX.5 files).
- **Files:** New: `best_ball.js`, `test_best_ball.js`. Modified: `app.js`, `index.html`, `monday_night_miracles.js`, `monday_matchup_view.js`, `monday_matchup.css`, `playoff_hub.js`, `help/monday-night-miracles.html`, `help/playoffs.html`, `.github/workflows/test-command-center-browser.yml`, `.github/workflows/test-monday-night-miracles.yml`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`, `test_command_center_browser.js`. No deletions or renames.
- **Tests (locally run by the assistant):** Best lineup rule checked against 360 finished or recorded team-weeks (weeks 1–15, both best ball leagues): 360/360 totals match Sleeper. Current week-15 rows reproduce the owner's Sleeper screenshot (209.24 to 183.37) in both sections. Node suites 959/959 (6 new). Playwright with local Google Chrome 204/204 (2 new, 320px and 390px); after a final change to how ruled-out players are marked, the 35 Monday / Playoffs browser tests were re-run and passed.
- **Limitations:** IR and taxi players in best ball are unverified (the owner's two best ball leagues have neither slot). GameDay still reads Sleeper's placeholder starters for best ball leagues. The Monday projected margin remains a generic PPR estimate.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### HOTFIX.5 — Monday Night Miracles empty cards, doubled icons, cards past the screen edge (2026-12-21)

- **Failure (owner screenshots, week 15 Monday):** many "Tracked matchup · data unavailable" cards, cards wider than the phone screen, and two league type icons before a league name.
- **Root causes:** (1) The watchlist remembers every matchup shown that week. A league later hidden by a filter had no data in the filtered render, so it was drawn as an unavailable card and counted. (2) The heading was rewritten only when its text changed; the icon has no text, so each repaint added another. (3) League names became one-line in UX.1, but the card's grid column could still grow to fit the full name.
- **Fix:** Tracked leagues without data get a card only when their own request failed, and that card names the league. Hidden leagues keep their saved place. One tracked entry per league, so a changed playoff opponent cannot leave an old card behind. Heading rebuilt on each paint; card column and title can shrink. Scoring, sections and order rules unchanged.
- **Branch / baseline:** `hotfix/monday-miracles`, supplied archive "sleeper-nytman-main 40" (ZIP comment `e14d012c09093275329507782504869d71c59ceb`).
- **Files:** `app.js`, `monday_matchup_view.js`, `monday_matchup.css`, `help/monday-night-miracles.html`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`, `test_monday_matchup_view.js`, `test_command_center_browser.js`. No deletions or renames.
- **Tests (locally run by the assistant):** Node suites 953/953 (2 new). Playwright with local Google Chrome 202/202 (2 new, at 320px and 390px: filtered league, returning league, failed league, single icon, no overflow). Replay of the owner's leagues recorded 2026-12-17 with the clock set to this Monday: with 11 of 29 leagues shown, the baseline drew 4 empty cards and the fix draws none.
- **Limitations:** The recorded data predates the weekend games, so scores in the replay were not the real Monday totals.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### HOTFIX.4 — Staging snapshot lookup skips runs without a snapshot (2026-12-20)

- **Failure:** After the POLISH.1 merge, Test NFL Reporting Calendar on `main` failed at "Retrieve previous NFL staging snapshot": `RuntimeError: Previous successful run does not contain exactly one eligible staging artifact`. The step failed before any test ran. It is not caused by the POLISH.1 code.
- **Root cause (from the log and workflow; run history not inspected, no GitHub access in this session):** the step took the newest *successful* run on the branch and required that run to hold the snapshot artifact. A successful run does not always produce one. The likely case is the scheduled runs (14:00, 17:00 and 22:00 Central): their job is skipped unless the publish variables are set, and GitHub still reports them as success with no artifacts.
- **Fix:** walk the successful runs, newest first (up to 30), and use the first with exactly one unexpired `nfl-injury-publishable-snapshot` (or legacy `nfl-injury-staging-snapshot`); log each run skipped and why, and the run used. Safeguards unchanged: same branches, same repository check, artifacts still expire after 7 days, and `main` still fails when no usable snapshot exists.
- **Files:** `.github/workflows/test-nfl-reporting-calendar.yml`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** YAML parses; the step's Python was run against a mocked `gh` (newest successful runs = two artifact-less scheduled runs, then a push run with a snapshot → uses the push run; all snapshots expired → fails on `main` with a clear message). Not run on GitHub.
- **Status:** Implemented and locally tested. Commit, CI and production validation pending.

### POLISH.1 — Header, Matchups rows, legends, empty leagues, exposure sort (2026-12-20)

- **Objective (owner request, 2026-12-20):** Playoff Matchups showed "…" for SF Auction Draft and The Fellowship; show every character that fits. Matchups second line: dots centered on the "v"; drop "First round · Live + projected"; a small symbol for title vs consolation games with a tiny legend next to Done / Playing / Yet to play. Light / Dark switch on Today (Home) only; signed out always reopens on Home; other tabs replace the big "Sleeper Command Center" with the small purple all-caps line (in place of "Fantasy Portfolio"); Home unchanged. Bigger Players tab picture. Filters: an expandable list of the empty leagues with glyphs, collapsed every time Filters opens. Home "To review" → "Review". Lineup Suggestions: drop "Starting lineup recommendations" from every league; one legend for the dot colors under the header, titled "Starting lineup suggestions", that scrolls away. Teams: "All Dynasty Picks" → "Dynasty Draft Picks". Player Exposure sort buttons: total count, starters, last name, this week's points, position rank.
- **Branch / baseline:** supplied archive "sleeper-nytman-main 39" (ZIP comment `c8a27d73db1825c46c05d412da81a6eb690ba0e6`, top log entry UX.1); suggested branch `feature/ui-polish`.
- **Root cause (missing names):** the Matchups name was an inline-block `.league-name-clip` inside a block that clipped with an ellipsis; when the whole name did not fit, the parent replaced the entire inline-block with "…". The row is now a flex row and the name a shrinking flex item, so it clips by character.
- **Decisions (assistant, changeable):** Symbols: gold trophy (title bracket, includes 3rd/5th-place games) and blue medal (consolation / toilet bowl), drawn in the bracket color; the round moved to the middle of the open game card and into the row's screen-reader label. "Signed out" = no saved Sleeper username (the app has no log-out button). The header switches after a press ends, so content never jumps under a finger or mid-swipe. Empty leagues: all loaded empty leagues regardless of type tiles, grouped by type, with "Chopped wk N" / "Not drafted yet" when Sleeper says why. Lineup Suggestions only: Thursday / Saturday cards keep their label (no legend there). Legend hidden when there are no suggestions. Sort labels Total, Starters, Last name, Week pts, Pos rank (full names in tooltips); Total is the original order; Week pts = the selected week's average league points (the table's Avg Pts); Pos rank = season full-PPR rank at the player's position, ties QB, RB, WR, TE; missing values last; choice saved per browser (`scc_exposure_sort_v1`). Only Today's tile reads "Review"; Lineup Alerts keeps "To review".
- **Files:** New: `exposure_sort.js`, `ui_polish.css`, `test_ui_polish.js`. Modified: `app.js`, `nav.js`, `index.html`, `prepare_command_center_pages.js`, `.github/workflows/test-command-center-browser.yml`, `help/navigation.html`, `help/playoffs.html`, `help/filters.html`, `help/lineup-suggestions.html`, `help/portfolio-summary.html`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`, `test_command_center_browser.js`. No deletions or renames.
- **Tests (locally run by the assistant):** Node suites 951/951 (945 + 6 new sort tests). Playwright 1.51.1 with local Google Chrome: full suite 200/200 (192 + 8 new: compact header on inner tabs and Review label and Dynasty Draft Picks title; signed-out start on Today; empty-league list with glyph, reason and collapse on reopen; no list without empty leagues; long Matchups name clipped by character with bracket symbol, centered "v", no round line, round in the open card; Lineup Suggestions legend; exposure sort order, one line at 390px, remembered after reload; bigger Players picture with aligned label). One existing assertion updated for the Matchups name markup. Dark-theme 390px screenshots inspected.
- **Limitations:** The empty-league reason depends on Sleeper's `settings.eliminated` and league `status`; others show no reason. Week pts is blank (sorted last) until that week's scores load. A very narrow phone (under 370px) uses smaller sort pills; if they still do not fit, the row scrolls sideways instead of wrapping.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### UX.1 — UX improvements across tabs (2026-12-19)

- **Objective (owner request, mockups approved 2026-12-19):** Trophy case league glyphs; Playoffs > Players sort (Impact, first name, last name, points); coming-soon placeholders (Players: Player Rankings, Waiver Suggestions; Teams: Trades in your Inbox, Trade Suggestions, Team Health Score; Today: Trades in your Inbox call-out) at the bottom of each tab; Player card status beside the points; league names on one line with "…" and "Dynasty League" / "Dynasty" / "Bestball" removed; live matchup points in green/red; Thursday/Saturday leave Today and show locked on Live once every game on the slate is underway; Trophy Case and All Dynasty Picks as their own Teams sections; Players tab picture = the account's best, most-owned player.
- **Branch / baseline:** `feature/ux-improvements`, archive `289d714f16c88c32fbb41897c9dab5680af81fb8` ("sleeper-nytman-main 38").
- **Decisions:** Owner picked every proposal in the mockups. All Dynasty Picks keeps today's look, just in its own section, no glyph (owner). Placeholders always last on their tab (owner). Names are shortened for every league type, anywhere in a list; panels keep the full name. Trophy glyph replaces the Chopped tag. Players picture: top 12 at position (season full PPR) and on ≥20% of loaded rosters, score = share × (13 − rank) / 12, ties by PPG; fallback most-owned top-24, then the helmet; team-theme accounts keep Jefferson / Caleb Williams. Live colors: mine green, opponent red; projections stay gray italic. Locked slates show the list as it stood before the last kickoff, saved on the device. Sleeper's public API has no pending trade offers, so Trades in your Inbox is a placeholder only.
- **Files:** New: `players_icon.js`, `ux_improvements.css`, `test_ux_improvements.js`. Modified: `app.js`, `nav.js`, `index.html`, `league_type_icons.js`, `nfl_player_exposure.js`, `player_exposure.css`, `playoff_hub.js`, `portfolio_history.js`, `prepare_command_center_pages.js`, `.github/workflows/test-command-center-browser.yml`, `help/navigation.html`, `help/playoffs.html`, `help/portfolio-summary.html`, `help/lineup-suggestions.html`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`, `test_command_center_browser.js`, `test_ui_improvements.js`, `test_thursday_suggestions.js`, `test_nfl_gameday.js`.
- **Tests (locally run by the assistant):** Node suites 945/945 (new: short names, Players picture scoring/fallbacks, player sorts, Trophy league types, locked Thursday snapshot); Playwright 192/192 (new: placeholders at the bottom and the Today jump, sort buttons and memory, live score colors, locked Saturday move/return and Today pointer, Players picture, one-line names and status column; updated Trophy Case / All Dynasty Picks placement, glyph instead of Chopped tag, headshot route in the fixture).
- **Limitations:** A locked section can only show what this device saved before kickoff. The Players picture waits for Sleeper's season ranks (helmet until then) and counts every loaded league regardless of filters. Live green/red was checked by rule and class in tests; the browser fixture only has pregame projections. `docs/architecture/check_architecture.py` was already failing on the baseline and was not updated.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### NAV.1A — Players tab picture, Portfolio-style exposure rows, Today dots (2026-12-19)

- **Objective (owner feedback on NAV.1):** Players tab shows Justin Jefferson's head for nytman, wheresbaldo69, codeinedreamer, skol33 and weezul93, Caleb Williams for formrfrogtownr and a side-view helmet for everyone else; Player Exposure league names drop a trailing "Dynasty" / "Dynasty League" like Portfolio Summary (owner revised: no rank tiles, keep the colored record); Review cards for a questionable starter show that starter's projected points next to the alternative's; Today shows the Portfolio rank dots and lineup suggestion dots; Monday Night Miracles appears on Today only on Mondays.
- **Branch / baseline:** on top of NAV.1 (archive `0c45cf87e66ddc73f6612a3d97d41dbec346e2f5` + NAV.1 files).
- **Decisions:** The account picture follows the existing account themes in `theme.js` (`data-griddy-account` → Jefferson, Sleeper id 6794; `data-iceman-account` → Caleb Williams, id 11560). Sleeper's headshot goes through the trading card's existing background removal (`getExposureHeadshot`) and is cropped to the head with CSS; if it fails, the helmet stays. The starter projection uses the same league projection as the alternative (`projectedPoints`, with "(est.)" for baseline estimates) and says "No projection" when there is none. A Lineup Suggestions row joins Today when it has dots. Monday is judged in Central time.
- **Files:** Modified: `nav.js`, `nav.css`, `index.html` (Players tab icon), `app.js` (`appendExposureLeagueName()` short name; starter projection on questionable Review cards), `help/navigation.html`, `test_command_center_browser.js`, `test_ui_improvements.js`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** Node suites 939/939; Playwright 187/187. New: helmet for other accounts, Jefferson for the five Vikings accounts, Caleb Williams for the Bears account; Today mirrors suggestion and Portfolio dots and hides Monday Night Miracles on a Thursday; shows it on a Monday; exposure names use the short name with the full name as a tooltip and keep the record, no tiles; the Thursday Review card shows the starter's projection.
- **Limitations:** The headshot crop is tuned by eye for Sleeper's standard portrait framing. The Players tab image needs sleepercdn.com to allow cross-origin reads for the cut-out (it does for the trading card); otherwise the plain photo is cropped instead.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### NAV.1 — Five swipeable tabs, filter sheet and open-section rules (2026-12-19)

- **Objective:** Make Command Center easier on a phone without losing any feature: group sections by job into tabs the owner can swipe between, make filters easy to change from any screen, make an open section obvious, make the alternative player in a Review card easy to spot, and reduce grey text.
- **Branch / baseline:** new feature branch (suggested `feature/nav-tabs`) from supplied archive `0c45cf87e66ddc73f6612a3d97d41dbec346e2f5` (ZIP comment; includes SATURDAY.1, CHOPPED-ROWS.1, UI-REDESIGN.1A).
- **Owner decisions:** Option A from the reorganization canvas (bottom tabs + sticky filter); swipe between tabs; preserve existing logic; highlight the swapped player's name; reduce grey text.
- **Decisions (assistant, changeable):** Tabs: Today (counts, shortcuts, username, Data Controls), Lineups (Alerts, Thursday, Saturday, Suggestions, Auto-Subs), Live (GameDay link, Playoffs, Monday Night Miracles), Teams (Portfolio), Players (Exposure). Playoffs sits in Live during the playoffs. Thursday/Saturday stay separate sections (merging is a logic change for later). Tab bar under the header above 900px. Remembered tab per browser. Subtitle line removed from the header. Owner's 23px phone top spacing kept on the new header. Filter note text hidden in the sheet (the guide explains it).
- **Files:** New: `nav.js`, `nav.css`, `help/navigation.html`. Modified: `index.html` (sections moved into tab panels, header, tab bar, filter sheet; no section markup changed), `app.js` (`appendSuggestionNote()` review-option box), `help/filters.html`, `prepare_command_center_pages.js` (ships `nav.css`, `help/navigation.html`), `test_command_center_browser.js`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** Node suites (all non-browser `test_*.js`) 939/939. Playwright 1.51.1 with local Google Chrome: full suite results recorded in the hand-off. Before the change the baseline passed 180/180. Existing tests updated for the new layout: filter helpers open and close the sheet; data-controls order now checks the Today tab; Iceman checks `#appHeader` inert and the body's own overflow style; top spacing reads the header; the playoff filter test opens the sheet; the Saturday flex test reopens Lineup Suggestions after Saturday closes it. New: tabs hold the sections and follow taps, swipes, arrow keys and reload (390 and 1440px); filter sheet open/Escape/backdrop with focus return and `inert`; one open section per tab with frame, sticky header and end cap; Today mirrors counts and jumps to Lineup Alerts; the Thursday review shows the alternative in `.review-option`; the production package includes the new assets.
- **Limitations:** Today mirrors existing summaries, so it shows nothing new until leagues load. Streaks and weekly recap from the canvas are not built. GameDay is still a separate page. Horizontal swipes that start on a sideways-scrolling table or tab row scroll that element instead of changing tabs. Brighter grey applies to the dashboard dark theme only, not GameDay.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### SATURDAY.1 — Saturday Suggestions section (2026-12-19)

- **Objective:** Week 16 has Saturday NFL games. Add a Saturday section that works exactly like Thursday Night Suggestions, with Saturday logic.
- **Branch / baseline:** supplied archive "sleeper-nytman-main 36" (ZIP comment `e3e280ac669ddb07c3917bae0a67cd96ae2b45bf`); branch not specified (suggested `feature/saturday-suggestions`).
- **Owner decisions:** Match the Thursday section with Saturday games. Collapsed header shows when the first Saturday game is and a countdown timer; purple countdown; purple highlight when there are suggestions to review.
- **Decisions (assistant, changeable):** Visible Thursday–Saturday (local), and only in weeks with a Saturday game, so it does not show "No Saturday games" all season. Title "Saturday Suggestions 🔥", placed below Thursday. Countdown moves to the next Saturday game after the first kickoff and hides after the last. FLEX priority, prerequisite chains, optional 5-point alternatives and "review before" notes now treat Saturday like Thursday (Thursday first when a week has both). A points upgrade that involves a Saturday player is no longer deferred behind a FLEX swap (same rule Thursday already had).
- **Files:** Modified: `app.js`, `index.html`, `help/lineup-suggestions.html`, `test_thursday_suggestions.js`, `test_ui_improvements.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** All non-browser Node suites 939/939 (919 before: section controller test rewritten for the shared slate controller; new tests for the Saturday window, Eastern-time Saturday relevance including 8:15 PM ET games, Saturday section states, Saturday FLEX swaps and chains, Saturday alternative review and 5-point floor, Saturday coverage wording and diagnostics, countdown first/next/started). Full Playwright suite (1.66.1 runner, local Google Chrome) 180/180; the existing Saturday FLEX scenario now expects "SAT – Higgins" and checks the Saturday section (highlight, summary, countdown in theme purple, dots, swap). Dark-theme 390px screenshots inspected.
- **Limitations:** The countdown uses the loaded schedule; flexed games are picked up on the next schedule refresh. Thursday-only field names were renamed (see ARCHITECTURE.md); nothing outside `app.js` and the tests read them.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### CHOPPED-ROWS.1 — Chopped leagues in the Portfolio Summary league list (2026-12-19)

- **Objective:** Show Chopped leagues in the Portfolio Summary list: leagues still alive at the top (expandable to the roster, teams left instead of ranks), eliminated leagues at the bottom with the final place.
- **Branch / baseline:** supplied archive "sleeper-nytman-main (35)" (ZIP comment `87fea6b25e79049dba1bf8de9517ca598f0daac9`; COMPACT-ROWS.1 merged, files match the delivered archive).
- **Owner decisions:** Chopped glyph on the rows; alive = dash for place (shown as "N teams left" across the rank columns, the owner's "even better"); eliminated = final place in Place, dash for PF and Max; no roster when an eliminated league is opened.
- **Data check (recorded 2026-12-17 snapshot, owner's 6 Chopped leagues):** Sleeper sets `settings.eliminated` = week on chopped rosters (and empties their players); never-chopped rosters have none. 18-team leagues had 4 left; the 32-team Vikings league chops two a week (5 left). Owner: alive in Guys being Dudes; out week 14 of Game of Games OG (5th), week 3 of GoG 2 (16th), week 7 of GoG 3 (12th), week 9 of Vikings (T15, shared with the other team chopped that week); GoG 4 Lyfe is pre-draft (18 left).
- **Decisions (assistant, changeable):** Teams chopped the same week share a place shown as T15 (15th–16th) rather than a guessed order. A league won outright sits with the finished leagues as 1. Eliminated leagues are listed even when "Hide empty leagues" is on (their rosters are empty), still following the type/playoff filters; Included leagues count unchanged. Summary dots leave Chopped out (unchanged). Opened eliminated league shows "Chopped in week N. You finished Xth of M."
- **Files:** Modified: `portfolio_history.js` (`choppedStanding`), `app.js`, `index.html` (note), `portfolio.css`, `help/portfolio-summary.html`, `test_portfolio_history.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** All non-browser Node suites 930/930 (new `choppedStanding` test: alive, out, shared week, won, unknown). Full Playwright suite (1.51.1, local Google Chrome) 180/180, including two new tests (alive: teams left, roster, no history; eliminated: place chip and dashes, note, no roster, listed with Hide empty on, hidden by the Chopped tile) and two existing tests updated from "Chopped excluded" to the new rule.
- **Limitations:** Ordering within a shared elimination week (by that week's score) is not modelled. Elimination comes from Sleeper's roster field only.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### COMPACT-ROWS.1 — One-line Portfolio Summary league rows (2026-12-19)

- **Objective:** Most Portfolio Summary league rows wrapped to two lines on a 390px phone. Fit them on one line.
- **Branch / baseline:** supplied archive "sleeper-nytman-main 34" (ZIP comment `878fe9bd4dab46097940ee75dad247c21520c252`).
- **Owner decisions:** Mockup option C approved (2026-12-19): ranks as plain numbers in tinted chips (2, not 2nd); "Rev Max" header shortened to "Max"; Dynasty league names drop a trailing "Dynasty" / "Dynasty League" (crown icon already says Dynasty) with the full name in the open panel; expand chevron 4px further left; commissioner indicator only once a league is opened.
- **Implementation:** `app.js` `renderPortfolioStandings` renders chip cells and the short name (`portfolioShortName`, Dynasty leagues only, never shorter than 2 characters), sets the row's accessible label to the full name plus ordinal ranks, and the name's title to the full name. `renderPortfolioLeagueDetail` adds a panel head (full name when shortened, `data-commissioner-league`). `paintCommissionerDots` paints a "Commissioner" tag into open panel heads; `loadPortfolioCommissioners` now collects ids from the ranked rows; opening a panel repaints. The commissioner legend was removed. CSS in `portfolio.css`: columns 44/40/44px (30/28/30px at 700px and below), nowrap + ellipsis names, chevron at -3px.
- **Files:** Modified: `app.js`, `index.html`, `portfolio.css`, `help/portfolio-summary.html`, `test_ui_improvements.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** All non-browser Node suites 929/929 (unit commissioner fixtures updated to panel heads; new short-name test). Full Playwright suite (1.51.1, local Google Chrome) 178/178, including three new tests (one-line rows at 320/390/1440px: headers, plain-number chips, short name with full title and label, nowrap/ellipsis, chevron inside the card, no row indicator, full name when open, no overflow) and the three UI-IMPROVE.1 commissioner scenarios rewritten for the open-panel tag.
- **Limitations:** Names are cut off with "…" when still too long; the full name is in the open panel (and the tooltip on desktop). Other league lists (alerts, GameDay) are unchanged.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### UI-REDESIGN.1A — Shared league type glyph styles for GameDay (2026-12-19)

- **Objective:** League type glyphs on GameDay drew at full page width (owner screenshot, Player Exposure rows). `gameday.html` loaded `league_type_icons.js` but not the glyph CSS, which lived in `filters_alerts.css` (dashboard only), so the unsized SVG filled its container.
- **Branch / baseline:** follow-up to UI-REDESIGN.1 (merged); supplied archive `sleeper-nytman-main (33).zip` (ZIP comment `2550af7284299c3002f14a01814cd4f03572f312`).
- **Changes:** New `league_type_icons.css` holds the glyph rules moved out of `filters_alerts.css`; loaded by `index.html` (before `filters_alerts.css`) and `gameday.html`, and added to the packaging list. `league_type_icons.js` gives every SVG `width="10" height="10"` so a page without the stylesheet still shows a small glyph.
- **Files:** New: `league_type_icons.css`. Modified: `filters_alerts.css`, `index.html`, `gameday.html`, `league_type_icons.js`, `prepare_command_center_pages.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** All non-browser Node suites 927/927. Full Playwright suite (1.51.1, local Google Chrome) 175/175 (174 before): new test "UI-REDESIGN.1 GameDay league type icons are small glyphs" (icon at most 16px in a GameDay exposure row, label present, league name visible), which fails with the old `gameday.html` and SVG markup; the packaging test now also expects `league_type_icons.css`.
- **Limitations:** None new. Dashboard styling is unchanged (same rules, now from a separate file).
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### UI-REDESIGN.1 — Filters panel, league type icons, compact Lineup Alerts (2026-12-19)

- **Objective:** Redesign the top of Command Center: one small Filters panel with League type count tiles beside the Playoff tiles, an obvious Best Ball ON/OFF switch, a league type icon before league names everywhere, and a much smaller Lineup Alerts section that opens to one card per player.
- **Branch / baseline:** supplied archive `sleeper-nytman-main (32).zip` (ZIP comment `e852408358bf6603cfbd2deb448618b7d223ab0c`; includes PLAYOFF-UI.1 and PORTFOLIO.4); branch not specified (suggested `feature/ui-redesign-filters-alerts`).
- **Owner decisions (from the design canvas):** League type tiles in the Playoff tile style: Dynasty, Redraft / Keeper (combined), Chopped, Other, with counts. Best Ball as a separate labeled switch with ON/OFF inside (option A), applying to every league type. Glyph icons in tinted outlined squares: crown (Dynasty, teal), reset arrow (Redraft / Keeper, pink), cleaver (Chopped, lime), "?" (Other, grey). Lineup Alerts collapsed to two summary boxes (Action needed red, To review orange). Player cards: chevron, position badge, name, team logo right after the name, opponent and game time, the Q/O pill in front of the injury text, league count, small Wed/Thu/Fri practice boxes; a card opens to its leagues with icon, record, place and playoff status. Player | League view pill. Portfolio Summary rank dots unchanged.
- **Changes:** New `league_type_icons.js` (`SCCLeagueTypeIcons`: type grouping, labels, DOM and HTML icons, shared by the dashboard and GameDay). New `filters_alerts.css`. `index.html`: new `#filtersPanel` (type tiles, Playoff tiles moved inside, Best Ball switch, "Hide empty leagues"), old League filters checkboxes and separate playoff bar removed; Lineup Alerts rebuilt as a collapsed `<details>` with summary boxes, view pill and group labels. `app.js`: filter state saved under `scc_league_filter_v1` (all types on, Best Ball on by default), tile counts and "Showing X of N leagues", icons in Playoff Standings, Playoff Hub players and matchups, Portfolio Summary, exposure rows, Monday Night Miracles, Lineup Suggestions, Auto-Subs and Weekly Fantasy Data; alert cards (`alertCardShell`, `restructureAlertPracticeCard`, `renderAlertSimpleCard`, mini practice boxes mirrored from the practice tiles, league rows with record/place/playoff badge, open state kept across re-renders); League view cards built from the same shell. `nfl_player_exposure.js` and `gameday.js`: optional league icon. `theme.css`: light-theme tokens. Packaging list and help updated.
- **Files:** New: `league_type_icons.js`, `filters_alerts.css`, `help/filters.html`. Modified: `app.js`, `index.html`, `nfl_player_exposure.js`, `gameday.js`, `gameday.html`, `theme.css`, `prepare_command_center_pages.js`, `help/lineup-alerts.html`, `test_ui_improvements.js`, `test_command_center_browser.js`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** All non-browser Node suites 927/927 (baseline 927/927; the exposure league-name test now checks the icon call). Full Playwright suite (1.51.1, local Google Chrome) 174/174 (baseline 168/168): existing filter and alert tests moved to the tiles, switch, collapsed section and short tags; six new tests (panel, counts, saved choices and Best Ball; Keeper icon label; summary boxes and cards with no overflow at 390 and 320px; red Out practice card and bye simple card; icons in suggestions; packaging includes the new files). Dark-theme 390px screenshots of the panel, open alerts, an open card and the League view were inspected. Light, Bears and Vikings themes and real account data were not exercised.
- **Limitations:** (1) The League view groups leagues inside the Action needed and To review lists, as before, instead of merging them into one list as in the mockup. (2) Filter choices are now remembered in the browser (previously reset on reload). (3) Red Out / IR / Doubtful starters now get the practice card too. (4) GameDay still follows only the Playoff boxes. (5) Bears and Vikings themes use the dark fallbacks for the new icon colors. (6) Old `.alert-box` CSS is left in place, unused.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### SUGGEST.DOTS.1 — Suggestion dots in collapsed section headers (2026-12-17)

- **Objective:** Show every suggestion at a glance before a section is expanded: one small dot per suggestion under the summary line of Lineup Suggestions and Thursday Night Suggestions, same color scheme as the league cards.
- **Branch / baseline:** follows SUGGEST.COLORS-SORT.1 (merged per the owner); baseline is that batch's delivered files, as the merged `main` hash was not available to the assistant.
- **Owner decisions:** From a mockup: 5px dots (smaller than the 8px league dots), under the summary line, wrapping instead of capping, hidden when the section is expanded, no dots when there are no suggestions.
- **Changes:** `index.html`: a `role="img"` dots element in each section summary and the CSS (`.section-suggestion-dots`, `.section-suggestion-dot`, hidden while `details[open]`). `app.js`: `renderSectionSuggestionDots()` (counts by type, draws in `lineupSuggestionSummaryRows` order and colors, sets the accessible label), called from `renderSuggestionCards()` for both sections and cleared on dashboard reset and when current-week data is unavailable. Help guide updated.
- **Files:** Modified: `app.js`, `index.html`, `help/lineup-suggestions.html`, `test_ui_improvements.js`, `test_thursday_suggestions.js`, `test_command_center_browser.js`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** All non-browser Node suites 928/928 (926/926 before this batch): two new tests in `test_ui_improvements.js` (counts, category order and colors, accessible label, re-render, empty and missing host; markup, size and collapsed-only CSS) and an added not-ready assertion in `test_thursday_suggestions.js`. Full Playwright suite 168/168 (164/164 before), on local Chromium through the installed Playwright runner, not the pinned 1.51.1 package; four new tests (one dot per suggestion in both headers, 5px size, all red for the fixture, hidden when open; large rows wrap inside the card with no page overflow at 1440, 390 and 320px). Dark-theme 390px screenshots of both headers were inspected. Bears and Vikings themes and real account data were not exercised.
- **Limitations:** At 5px, color differences are harder to see than on the 8px league dots; the summary count and the expanded cards carry the text. The Thursday title's help link wraps to a second line at 390px in the headless Chromium used for testing; this is identical with the dots hidden (font width) and was not changed.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### SUGGEST.COLORS-SORT.1 — Distinct suggestion colors and playoff-aware order (2026-12-17)

- **Objective:** Make Points, Flex and Review distinguishable in Lineup Suggestions and Thursday Night Suggestions (Points and Flex were both yellow; Review orange was close), and correct three ordering problems found while confirming the sort order.
- **Branch / baseline:** supplied archive `f5c05e84-sleeper-nytman-main_31.zip` (ZIP comment `bf39fd931259ab9ed008cf5c62ff8887f2990c0b`); branch not specified.
- **Owner decisions:** Option B colors (Alert red, Points green, Flex purple, Review orange; existing tokens only). Keep category-first ordering. Fix (1) league order ignoring playoff status, (2) the whole-list sort bypass when any Thursday-dependent suggestion exists, (3) unordered equal Points gains.
- **Root causes:** `lineupSuggestionSummaryRows`, the compact dot list and the tag map assigned `yellow` to Points and Flex. `sortLineupSuggestionsForDisplay` returned engine order for the whole list whenever one suggestion had `thursdayDependent`, so a Doubtful alert could land below a Sunday Points swap; a Points upgrade marked `afterThursdayFlex` sorted above the swap it says it follows; equal Points gains kept engine order; `sortSuggestionCardsByLeaguePriority` ignored playoff status.
- **Changes (`app.js`, `help/lineup-suggestions.html`):** colors as above (help examples and the example dot row, which listed dots out of category order, updated). `buildSuggestions` gives chain members a shared `chainKey`; the sort keeps each chain in engine order and sorts it as one unit by its highest-priority member. Equal Points gains break ties by the earlier of the two games' kickoffs. League cards: active Chopped first, then `playoffSortTier` (championship/bye, then regular/unknown/not applicable, then consolation, toilet bowl, out), then the shared place/win%/name/ID priority. The shared `compareLeaguePriority` and the other sections are unchanged.
- **Files:** Modified: `app.js`, `help/lineup-suggestions.html`, `test_ui_improvements.js`, `test_thursday_suggestions.js`, `test_command_center_browser.js`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** All non-browser Node suites 926/926 (baseline 921/921; five new tests in `test_ui_improvements.js` for the colors, chain sorting, after-swap upgrade, Points tie-break and playoff tier, which fail on the baseline `app.js`; chain-key assertions added to two existing Thursday tests; the existing league sort test updated for the tier). Full Playwright suite 164/164 (baseline 164/164) on local Chromium through the installed Playwright runner, not the pinned 1.51.1 package; the dot-order test now expects red, green, purple, orange, and the expanded-card test checks row colors. A light-theme screenshot of the compact dots, summary row and tags was inspected. Dark theme, Bears and Vikings themes, and real account data were not exercised.
- **Limitations:** Green also means Ready on cards without suggestions (those never show dots). Flex purple sits near the Thursday accent border in the standard theme. Dot shape is not varied, so red and green are the closest pair for red-green color blindness (text labels remain). The playoff tier uses the same status the pill shows; leagues whose bracket cannot be read stay in the middle tier.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.



### HOTFIX.3 — League-scored projections no longer depend on uncommon scoring rules (2026-12-18)

- **Objective:** A Thursday bench player projected more than 2.5 points above a starter must be suggested, in both Lineup Suggestions and the Thursday view. Owner report: Fight Milk Trade Addicts, week 15, Keenan Allen (SF, Thu, 8.52) was not suggested over Jalen Nailor (LV, Sun, FLEX, Q, 2.97). Owner decision after the first fix: remove dependencies on uncommon stats in every league, one archive.
- **Branch / baseline:** hotfix branch from supplied archive `6870785a67d2082fbc061178fded8525636f2540` (ZIP comment).
- **Root cause:** Any scoring rule the shared calculator does not support, or a rare stat Sleeper leaves out of a player's projection, made `scoreLeagueProjection()` return `incomplete`, and Points swaps (and the Thursday view built from them) were silently skipped. Recorded week 15 snapshot, 29 leagues, QB/RB/WR/TE projections with >1 PPR point: 14 leagues had no scored players at all (`kr_yd`/`pr_yd`/`def_pr_yd` in most Fight Milk dynasty leagues and Bushleague 2.0; `rec_td_50p` in 4th & inches and ROCK 'EM SOCK 'EM; reception buckets, 40+ plays, combined yardage and `bonus_fd_te` in #SFB16; combined yardage bonuses in The Fellowship), and in every league 21 players were withheld for missing `rec_2pt`/`fum_lost`/`rush_2pt`/`pass_2pt`. The suggestion logic itself was correct.
- **Fix (`nfl_league_projections.js` only; `monday_night_scoring.js` and actual scoring unchanged):** Rare events scored when projected, otherwise ignored. Rules the calculator does not support are scored from the projected stat of the same name, otherwise ignored; unprojected long-touchdown bonuses of any length are labeled estimates (existing 40+ TD policy). Yardage bonuses whose yardage is not projected for the player are ignored; `bonus_rush_rec_yd_100/200` scored from projected rushing + receiving yards. `bonus_fd_*` follows the first-down rule. `def_kr_yd`/`def_pr_yd` not applicable. Core stats (e.g. receiving yards for a receiver, RB/QB rushing) still withhold the score.
- **Verification on the snapshot:** all 316 players projected above 1 PPR point now score in all 29 leagues; overall 12,528 league/player projections score (was 5,166), and the rest have no core projected stats (no real projection). All 5,166 previously scored values are unchanged in points and status. Nailor 2.973 matches Sleeper's 2.97.
- **Files:** Modified: `nfl_league_projections.js`, `test_nfl_league_projections.js`, `test_thursday_suggestions.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** New end-to-end regression with the real league settings and Sleeper projected components through the real projection module and `buildSuggestions()`: Allen → FLEX for Nailor, Thursday-relevant (fails on baseline, passes now). Nine new projection unit tests; two existing tests updated to the new owner decision (an unprojected uncommon rule is now left out; the PLAYOFF-UI.1 partial-points example uses a missing core stat). Browser test "an unrecognized scoring rule still withholds Points suggestions" replaced by two tests (an uncommon rule is scored or left out and the swap is suggested; a missing core stat still withholds it, never PPR). All non-browser Node suites 919/919. Full Playwright suite (1.51.1, local Google Chrome) 164/164.
- **Limitations:** Left-out rules match Sleeper's displayed projection but a team returner's kick-return value is not counted where the league scores `kr_yd` (Sleeper projects it under `def_kr_yd`). Leagues with long-touchdown bonuses show `(est.)` labels.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### PORTFOLIO.3 — Draft Picks in expanded Portfolio Summary leagues (2026-12-17)

- **Objective:** Show the rookie picks a team owns for the next two drafts, with original owners for traded-in picks and an estimated slot for next year's picks, so the owner can judge draft capital when exploring a roster.
- **Branch / baseline:** `feature/portfolio-summary-updates`, from supplied archive `e5eb4b68e95b50d71cc8b3311b57997d73cc4e6f` (ZIP comment; PORTFOLIO.2 merged; its files match the delivered archive).
- **Owner decisions:** "Draft Picks" after Tight Ends with a purple badge; labels like "2027 1st"; original owner's username in parentheses; "estimated/projected" wording until Sleeper assigns the slot; no estimate two years out. Estimates: missed playoffs by Max PF (lowest = 1.01); playoff teams by finish (champion last). After reviewing the mockup the owner narrowed the ranges: 1st–4th place at any time by place (1.12–1.09); 5th–8th a range from their Max PF pick to 1.08 (5th) or 1.07 (6th–8th).
- **Data findings (real API, 21 owner dynasty leagues):** `/traded_picks` covers 2026–2029 with `roster_id` = original owner and `owner_id` = current; no 2027 draft exists yet (only completed 2026 drafts, `linear`). Re-seeded brackets leave round-two `t2` empty with no feed, so bracket ranges are derived from the bracket's shape. Checked on Fight Milk 2, Fight Milk 3 and Fantasy addicts (e.g. Fight Milk 3: 2027 1st from RisingCrust est. 1.02).
- **Decisions:** New pure `portfolio_picks.js`. Generalised for other bracket sizes: place band 1..P−2, range band P−1..P+2. During the playoffs bracket teams use their standings place clamped to the finishes still possible. Unknown standings or Max PF leave the slot blank. An assigned draft order (`slot_to_roster_id` for that season) replaces the estimate; snake drafts reverse even rounds. Dynasty leagues only.
- **Data:** Three Sleeper requests (`/traded_picks`, `/drafts`, `/users`) the first time a dynasty league is opened per account.
- **Files:** New: `portfolio_picks.js`, `test_portfolio_picks.js`. Modified: `app.js`, `index.html`, `portfolio.css`, `help/portfolio-summary.html`, `test_command_center_browser.js`, `.github/workflows/test-command-center-browser.yml`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`. No deletions or renames.
- **Tests (locally run by the assistant):** `node --test test_portfolio_picks.js` 6/6 (ownership with trades, regular-season place/range/Max PF bands, re-seeded playoff bracket ranges and clamping, final places, assigned order, unknown values, pre-draft seasons). All non-browser Node suites 910/910. Full Playwright suite (1.51.1, local Google Chrome) 162/162, including two new tests (group after Tight Ends with owner, estimates, accessible labels, no overflow, no refetch on re-render; hidden for non-dynasty leagues; failure message).
- **Limitations and risks:** (1) League lottery or custom draft-order rules are not modelled. (2) The Max PF of non-playoff teams is assumed final once the playoffs start. (3) Once the dashboard moves to the 2027 season the 2027 draft order comes from the new league's draft.
- **Acceptance tests for the owner:** Open Fight Milk 3: Draft Picks after Tight Ends shows 2027 1st/2nd/4th from RisingCrust est. x.02 and your own est. picks, then 2028 picks without estimates; compare a few traded picks with Sleeper's Trades/Draft Picks view.
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.

### PORTFOLIO.4 — All Dynasty Picks (2026-12-17)

- **Objective:** One expandable view of next year's rookie picks across every dynasty league, from the owner's sketch, above Trophy case.
- **Branch / baseline:** `feature/portfolio-summary-updates`, on top of PORTFOLIO.3 (baseline archive `e5eb4b68e95b50d71cc8b3311b57997d73cc4e6f`; PORTFOLIO.3 not yet reported merged, so this archive includes its files).
- **Owner decisions:** Rows 1.01 … with dots per pick (purple chosen over yellow, to match the Draft Picks badge), a slot opens to its leagues, thin dark line between rounds, slots past 12 only when a pick is held that deep.
- **Decisions (assistant, changeable):** Range estimates sit at the middle slot as a hollow dot; following seasons are summarised as a count line; follows league filters like the table; loads only on open.
- **Real data check:** 21 owner dynasty leagues: 87 picks for 2027 (rounds 1–5), 2028 22/21/21/21/3.
- **Files:** Modified (beyond PORTFOLIO.3): `portfolio_picks.js`, `app.js`, `index.html`, `portfolio.css`, `help/portfolio-summary.html`, `test_portfolio_picks.js`, `test_command_center_browser.js`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `DEVELOPMENT_LOG.md`.
- **Tests (locally run by the assistant):** `node --test test_portfolio_picks.js` 7/7. All non-browser Node suites 911/911. Full Playwright suite (1.51.1, local Google Chrome) 163/163, including one new test (loads on open above Trophy case, dot per pick, disabled empty slots, slot detail with owner and estimate, later-season line, no overflow, shared requests with the league panel).
- **Status:** Implemented and locally tested. Commit, CI, owner acceptance and production validation pending.
