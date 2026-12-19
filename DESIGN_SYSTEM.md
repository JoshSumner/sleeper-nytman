# Command Center design system

## Principles

Mobile-first, dark, compact and readable. Show actionable information first; use expandable details for evidence. Avoid redundant labels, empty sections and unnecessary settings. Preserve keyboard navigation, visible focus, semantic controls and meaningful status text. Do not rely on color alone. Use existing CSS tokens rather than introducing competing palettes.

## Reference tokens

Values inspected in `index.html` at feature baseline `cffdcfd698166afd1c204c1a5327b9fdf6327750`:

| Token / role | Value |
|---|---|
| Background | `#101319` |
| Primary text | `#f5f6fa` |
| Muted text | `#a0a7b5` |
| QB chart accent | `#d68fb0` |
| RB chart accent | `#70bea1` |
| WR chart accent | `#79b7dc` |
| TE chart accent | `#d9a665` |
| K chart accent | `#a99ad9` |
| DEF chart accent | `#aab4c2` |

Reuse existing status classes and position-tinted surfaces. These are reference values, not a replacement stylesheet. Review actual tokens before editing.

## Player Exposure

Collapsed cards remain concise: identity, rank, position/team, roster counts, injury designation and selected-week game/scoring context. Expanded order: trading card, league assignments, relevant current NFL week practice report, full-PPR chart. Keep desktop and mobile business rules consistent.

Trading card (approved Concept B): large centered transparent Sleeper portrait, faded jersey number without #, subtle original-color transparent team logo, name over lower jersey only, position/team beneath. Face and neck must remain unobstructed. Current reference: 480px max card width, 280px max portrait width, 13% logo opacity, 18% number opacity, 24px identity overlap. Long names wrap downward; test unusual portraits. Missing image/number/logo must degrade gracefully. Do not invent jersey numbers or use generated likenesses in place of real assets.

### Shared GameDay / Monday cards (MNM.1)

Use muted position-colored rounded rectangles, orange Q, red D/O/IR and a purple clipboard for current-week practice evidence without a designation. Keep accessible labels, green personal starts, faded green bench (GameDay only), red opponent starts, and nullable full-PPR summary scores. Expand for league-specific scores and qualified beta practice information.

## Practice reports

Show a section only when meaningful player-specific evidence or injury designation exists. A healthy player with no observations should not get an empty report. A player without a current designation can still have relevant practice history. Display actual injury description, abbreviated weekday/date, evenly spaced participation indicators (DNP, LP, FP, ?), and explicit unknown/conflict/estimated states. Never infer participation. Preserve beta qualification and explicit unknown/conflict states; ordinary collected candidate observations may use the shared beta disclosure and expandable evidence rather than repeating “Unverified” on each field. Association and source reliability details are expandable; show both names and rationale when association differs. Publisher logos are 28px square, transparent, beside muted regular-weight 12px team names; retain source links and evidence details.

## Scoring chart

Full regular-season PPR chart: solid position-colored actual bars, diagonal striped projections, dashed average line, one-decimal outside-end labels (neutral actual, position-colored projected), actual-only low/average/high. Negative bars extend below zero; zero is distinguishable from missing; missing weeks have no bar or label. Preserve tooltips and avoid overlapping labels. Current responsive chart height 180px, max width 640px; use available mobile width without distortion. Do not change scoring semantics as a cosmetic change.

## Help guides

Use this consistent structure:

1. What is this feature?
2. Why is it useful?
3. How does it work?
4. What does each control do?
5. When should I use it?
6. When is no action necessary?
7. Practical examples.
8. Data sources, safeguards and limitations.

Explain intelligent defaults and when manual intervention is needed. Use existing help styling, link from the relevant feature and validate deployment packaging.

## Visual acceptance

Check narrow mobile (including 320px), typical mobile and desktop, long names, missing images, multiple expanded cards, keyboard focus, touch interactions, status contrast and data labels. Compare against approved screenshots. Preserve visible focus even when refining its appearance. Obtain owner approval for meaningful design changes. Record accepted changes in DEVELOPMENT_LOG.md; update this reference rather than relying on conversation memory.

### MNM.1A disclosure and loading

Players to Watch is an independent native disclosure, initially open, with its state retained during rendering. Injury/practice badges immediately follow the player name, before position and team. Monday analysis loads automatically; Refresh Scores is a secondary optional action. Loading, pending and failed retrieval are distinct from confirmed empty results. The approved MNM pregame/live branded matchup cards, scoring and watchlist lifecycle remain MNM.2–3 scope, not implemented by this correction.

### MNM.2–3 branded matchup cards

Approved design: compact screenshot-ready card, uppercase purple feature label, league heading and supplied SCC logo (32 CSS px), team names, records and available standings, prominent actual totals, centered NFL matchup/time or live clock, signed current margin with centered zero and fixed ±40-point bar (cap fill, not numeric margin), green My Starters/red Opponent Starters headings and shared rectangular position badges, Tonight’s Challenge panel and subtle SCC footer. No hashtag or sharing overlay. Pregame projections explicitly labeled PPR estimates; live cards show actual league-specific points tonight and suppress projections. Expanded scoring details retain state. Narrow screens stack the game context above the two team columns. Use text alongside margin colors, no fabricated score, projection or clock. Keep Long Shots collapsed by default.

### Release UI polish
Shared exposure position badges precede player names; injury badges follow names. Inline parenthesized personal team records follow league names in Lineup Suggestions and GameDay exposure, using existing six portfolio rank colors; omit chopped or unavailable records. Monday matchup logo uses transparency and doubles as a labeled 44px minimum refresh button; retain the section refresh control.


Monday Full Lineups is a separate native disclosure, collapsed initially and retained on keyed refresh. My starters left, shared roster slot badge center, opponent right; actual points adjacent to the badge, compact names on mobile, authoritative totals below.

### UI-PLUS.3 — Portfolio and suggestion typography
Portfolio rank groups use twelve equal columns with muted labels beneath the dots, including empty ranks. The refresh timestamp and chevron share a row. Suggestion league headings use 18px (17px at narrow widths) and 12px records; other league headings are unchanged.

### Lineup Alerts and Player Exposure league priority (ENH.1)

Use one shared league priority across Potential Action Needed and Questionable / Review, in both By Player and By League. Active Chopped leagues (explicitly not eliminated) appear first, followed by current place ascending, winning percentage descending, league name and ID. Unavailable standings remain unranked rather than receiving a fabricated place. In Player Exposure player cards, group league assignments by lineup status first (Starting, Bench/Not Starting, IR, Taxi), then apply the same league priority within each status. Display the user's record immediately after the league name on the same line where space permits, using the existing six-tier portfolio rank colors; preserve the established omission of Chopped or unavailable records. Do not move or re-color status labels. For suggestion cards within a league, show critical availability first, then Points, Flex and Questionable in both the expanded detail rows and the visible category summary; preserve prerequisite order for Thursday-dependent recommendations (see SUGGEST.COLORS-SORT.1 for how an ordered chain sorts). Sort league cards by the shared competitive priority, not by suggestion counts (Lineup Suggestions adds a playoff tier first; see SUGGEST.COLORS-SORT.1). In official practice-report affected-league lists, display an axe emoji (🪓) instead of a place for Chopped leagues; expose an accessible text label that explains place is not applicable. Points and Thursday recommendation comparisons use league-specific projected points from Sleeper scoring settings, not the generic full-PPR headline. Do not display a recommendation score when the league settings or required projected stat components are unavailable or unsupported. The first supported projection positions are QB/RB/WR/TE; K and DEF remain explicitly unsupported.

### League alert grouping
Player View remains default. League View uses purple outlined pressed buttons, shared record colors and compact three-column practice cards. Beta disclosure is section-level; estimated, retained, conflict and refresh warnings remain visible. Source details remain accessible.

### UI-PLUS.1 visual correction
League View uses a compact three-column row: medium-weight player name and colored position, centered weekday labels above fixed 24px participation boxes and the existing trend heading, right-aligned injury above muted designation. Detailed explanations and sources remain in By Player. Awaiting/upcoming/unavailable/conflicting states use short labels with full accessible text. Confirmed bye alerts do not need practice boxes. League header count stacks above Alerts. Preserve feature-level beta disclosure.

### UI-PLUS.2 — Thursday suggestions
Use a separate native disclosure titled Thursday Night Suggestions 🔥 immediately above Lineup Suggestions, sharing its league card typography, colors and spacing. Hide outside local Tuesday–Thursday; during that window retain the disclosure even with zero suggestions. Use theme accent border and lightly tinted panel only when suggestions exist; use explicit text for clear, incomplete, no eligible leagues, no Thursday games, and games underway/completed. Dependent recommendations display execution guidance. Thursday-specific critical gaps use the existing collapsed incomplete group; limited-only coverage uses muted summary text, without a league card or green all-clear. Known unrelated weekly gaps do not appear in the Thursday view. Count actionable leagues and use singular/plural agreement.

### THEME.1 dashboard appearance

Approved two-button purple segmented selector at the upper right, with sun and original `nightman.JPG` clipped to a circular icon. Each target is 44px, with accessible pressed state and visible keyboard focus. First visit follows OS preference; explicit choice persists locally. Dark palette remains the fallback; light palette adapts surfaces, position colors, charts and semantic status text. Saturated participation chips retain white labels. Standalone GameDay and help pages remain unchanged in this batch. No theme animation is required.

### ICEMAN.1 — Chicago Bears dashboard variant

For the qualifying loaded account, keep the original two 44px theme targets and Nightman JPEG. Standard dark is the default; replace the sun with the Sleeper Chicago Bears logo (32px contained, no circular crop; CHI text fallback). The Bears option has a descriptive accessible name and pressed state. Bears mode uses navy background `#0b162a`, navy panels `#14243a`, orange accent `#ff934c`, light text and readable dark-orange primary buttons. Preserve positional colors, practice status chips, charts' semantics and all data layouts. This palette is a modified dark mode, not a new light theme. Other users retain THEME.1 unchanged.

On entering Bears mode, replay the owner-approved V2 cutout with the eight-second rising player, two snow layers, icy tint, edge frost, mist and exit. The effect never starts on account load alone. Returning to Nightman is immediate; re-entering Bears replays. The overlay must be keyboard dismissible, prevent accidental dashboard input while visible, restore focus and scroll afterward, and respect reduced-motion preferences with the still and short fade. No audio. The palette remains after the effect ends. Re-entering the account starts in standard dark; the normal user preference is untouched.

### UI-IMPROVE.1 alert and portfolio consistency

Both grouping views use shared position boxes and outlined uppercase status tags. The grouping entity is primary text; nested entities are softer. League View retains compact three-column participation boxes between player identity and injury/status, with opponent/kickoff on a secondary line and a two-column fallback at very narrow widths. Team logos are inline, approximately one em, transparent where supported; use abbreviation on failure. Trend symbols retain existing semantic colors and accessible labels; mixed uses ⇄. Keep the shared beta qualification visible and report evidence accessible in By Player. Portfolio ranked rows stay on one line (COMPACT-ROWS.1): ranks are plain numbers in tinted chips of their rank color (unknown is a muted dash), headers League / Place* / PF / Max, names nowrap with an ellipsis, Dynasty names drop a trailing "Dynasty" / "Dynasty League" (full name in the row's title, accessible label and the open panel), and the chevron sits 4px left of the name's start. Chopped leagues (CHOPPED-ROWS.1) use the cleaver glyph: still-alive leagues lead the list with "N teams left" in the Chopped lime, 12px semibold, right-aligned across the Place/PF/Max columns; eliminated leagues close the list with a place chip (T15 when shared) and muted dashes for PF and Max. The commissioner indicator is a purple outlined "Commissioner" tag at the top of an open league panel only, never on the collapsed row; there is no legend. Mobile headers receive additional top spacing and GameDay back link has a 44px touch target.


### UI-IMPROVE.2 — compact alert layout refinement

Potential Action Needed and Questionable / Review By Player display the transparent Sleeper team logo immediately after each player name (abbreviation fallback), with no individual starting-lineup count. Section totals and affected league lists remain. Questionable practice cards place opponent/kickoff directly beneath the identity and use a one-em logo. Compact alert names use 1.08-em logos. By League (ALERTS.UI.1) places the larger player identity at upper left and matchup/kickoff at upper right; the next row contains practice boxes followed by the existing trend symbol and label, with injury above status at right. League headings are 19px and player names 16px. On narrow screens the trend may wrap below the boxes. A missing injury description is an em dash with an explanatory tooltip; conflicts and explicitly unavailable reports retain their wording. Questionable / Review By League uses an outlined Q with the full accessible designation; By Player and other statuses retain their original wording. The three practice boxes remain together at all widths. Preserve actual trend/evidence colors, period validation, shared beta disclosure and full evidence in By Player.

### ICEMAN.2 — Bears-colored nail polish

The existing Iceman cutout uses alternating Bears navy (`#0b162a`) and orange (`#ff6a13`) on visible fingernails, beginning with navy at the thumb and alternating through the little finger on each hand. Retain original hand motion, transparency, silhouette, uniform, overlay timing, snow, frost, focus and reduced-motion behavior. Match the static artwork; keep the polish subtle and avoid painting indistinct or occluded nail areas.

### GRIDDY.1 — Vikings dashboard variant

Reuse the two existing theme targets and Nightman JPEG. The alternate control uses the 32px Sleeper Vikings logo with MIN fallback. Dark palette: background #181224, panels #271d3b, border #614788, text #f6f2fc, muted #c7bcd9, accent #ffc62f, primary buttons #4f2683 with white text. Preserve semantic colors. Use approved V4 player sizing, frame timing and diagonal right-to-left motion; play LockChime once at midpoint. Provide Mute and Skip with 44px targets, Escape and focus containment; reduced motion is silent. The selected palette remains after dismissal.

### HOTFIX.3 — availability and Thursday coverage
Use the existing red high-priority Alert treatment and `NO NFL TEAM` reason for a confirmed teamless starter, with "No game this week" or a verified replacement; never show a teamless bench player as incomplete kickoff coverage. Keep missing optional projections in the limited-coverage summary instead of the critical incomplete group. Retain the existing Thursday theme accent, counts, Tuesday–Thursday visibility and disclosure layout. Use existing Review/Alert recommendation notes for conditional Thursday alternatives; state explicitly when an alternative is not assigned and when its projection is unavailable. No new color or control is introduced.

### HOTFIX.3A — Thursday suggestion quality
Keep the existing Thursday disclosure and status treatments. Do not create optional deadline reviews for alternatives below 5 projected PPR or when equally good or better eligible healthy later-game options remain. Direct Thursday injury reviews and required actions retain existing presentation. The Thursday question-mark link opens the dedicated `#thursday-night` section of the shared lineup suggestions help guide, using existing help cards and the eight-section guide structure.

### ALERTS.UI.2 — Questionable / Review By Player

Use full-width identity and matchup above a separate row with the full designation badge at left and injury description at right. Center both vertically, allow long text to wrap, and retain the existing responsive practice tiles, evidence and affected leagues. By League is unchanged.


### ENH.2A — separate availability from projection coverage

Keep required availability actions visible when a starter is OUT/IR/doubtful/on bye or a starting slot is empty and an eligible, verified bench option exists, even if the league-scored projection is unavailable or zero. Show the replacement as an availability action, not a Points improvement, and explicitly label unavailable league projection rather than substituting PPR or zero. Do not rank scored and unscored alternatives as though their points are comparable. When a league-scored projection is a baseline estimate (a material unprojected event omitted, such as 40+ yard touchdown bonuses, or first-down scoring replaced by 1 point per reception; kicker, special-teams and receiver-rushing rules that do not apply are not estimates), append `(est.)` after the league points shown on Points and availability cards; exact scores carry no label, and unavailable scores stay explicitly unavailable. Missing league-scored values use the existing limited-data treatment; unknown identity, team, kickoff, schedule or roster data that prevents an availability decision retains the existing incomplete/alert treatment.

### ENH.2C — retain visible empty starting slots

When Sleeper supplies a structurally valid starting lineup containing an explicit empty starter (`"0"`), retain the empty-slot Alert and league suggestion card even when the roster has zero remaining players and no replacement can be recommended. Show the unresolved slot and explain that no qualifying bench replacement was identified; do not hide the league or imply the slot is covered. Continue requiring a valid roster players array, starter array, league roster positions and verified current-week NFL schedule, and retain Best Ball and eliminated-Chopped exclusions. Points comparison labels in Lineup Suggestions use “league points”, not generic PPR wording.


### UI-IMPROVE.3 — FLEX swap card
A FLEX recommendation is one swap, so it is drawn as one unit. The title reads `Swap <earlier player's last name> ⇄ <later player's last name>`. Below it, the two players appear side by side in the same two-column pattern as the Points comparison, separated by a divider with a centered ⇄ icon. The icon is decorative (`aria-hidden`); the container is a labeled group (`role="group"`, `Swap <full name> and <full name>`) so assistive technology announces one swap. Each column shows the slot that player moves to in green (`FLEX → WR`, `WR → FLEX`) above the full name, position, team and kickoff. One note follows: "Both players stay in your lineup and trade slots. Preserves lineup flexibility for later games." Do not number, sequence or repeat the players, and do not add "one swap" wording. Keep the yellow FLEX category badge and any Questionable badge and warning. The swap is capped at 560px on wide screens and keeps at least 17px of clearance between the icon and either column's text on phones (verified at 320, 390 and 1280px).

### WOLVES.1 — Timberwolves Next Game card

Owner-approved Option A (scoreboard). A native disclosure titled Timberwolves · Next Game sits at the bottom of GameDay, below the NFL windows and above the footnote, collapsed initially, using the existing `.window` / `.section-toggle` styling with the tip-off date and time in the description line. Inside: one `.game.favorite` card with a "Next game" label and Upcoming state, away logo and record, centered AT, home logo and record (shared GameDay team block; abbreviation fallback when a logo fails, with provider-alias retries), bold kickoff line in the viewer's time zone, arena and city, then WHERE TO WATCH. Channel tiles reuse the GameDay channel-grid style: one tile for the away team and one for the home team labeled with the team code (for example `UTA · AWAY TV` showing the call letters KJZZ), plus a NATIONAL tile only when a national broadcaster exists. A tile's large chips are its TV stations; the same market's streaming services appear as an "Also streaming: …" caption, or become the chips (label ends in STREAMING, play icon) when the market has no TV station. Long names use 21px; tiles stack in one column at 420px and narrower. Logos come from ESPN (dark-background version) with Sleeper logos and then the team code as fallbacks. When ESPN has not confirmed a tip-off time the line reads "Time to be announced". WOLVES.1A changed only the data source and these tile contents; layout, colors and tokens are unchanged. Sections and tiles with no data are hidden; a missing TV listing says "TV listing not published yet." and a missing record says "Record unavailable". The footnote states the record source, that tip-off, logos and TV come from the ESPN schedule feed and its update date, that channels vary by TV market, and that listings are not verified. No new colors or tokens.


### PLAYOFF.1 — Playoff status and standings

Owner-selected Option A. League filters gains a "Playoff status" group after Additional format, with five checkboxes (Championship bracket, First-round bye, Consolation / toilet bowl, Eliminated / done, Playoffs not started), each with a small status mark, label and count. Status colors reuse existing tokens: Championship gold (`f0c568` on `2b271d`), Bye purple (`b9a1f7` on `29243b`), Consolation/Toilet bowl blue (`8ab4e8` on `1c2733`), Eliminated muted (`a0a7b5`), Not started outlined, Unknown orange (`ffb765`). Status is always written as text, never color alone; the pill says Championship, Bye, Consolation or Toilet bowl, and the detail line names the game (First round, Semifinal, Championship, 3rd-place game). The standings section, titled "Playoffs? Playoffs!!!" (owner choice), is a native disclosure placed before Portfolio Summary, collapsed by default and hidden until any league's playoffs have begun. It lists bye and championship-bracket leagues first; consolation, toilet bowl, eliminated, not-started and unknown leagues sit in a nested native disclosure ("N consolation / toilet bowl · N eliminated"), collapsed by default, with its own chevron and 44px summary, open state kept across re-renders. Rows: seed column (bold, tabular; muted "—" when Sleeper's seed cannot be read, with the reason in its accessible label), league name with this week's game and opponent seed, right-aligned status pill. Rows hidden by the filter stay listed at 45% opacity. Narrow screens (≤380px) tighten the seed column and pill. Lineup Suggestions and Thursday Night Suggestions show the same seed (12px bold) beside a compact status pill (10px; 🏆 for championship since PLAYOFF.2) in place of the "Suggestions" label under the count (owner request; the count keeps an "N suggestions" accessible label); cards without suggestions show seed and pill after the record. Shown only once that league's playoffs have begun; the pill title carries this week's game. GameDay shows a one-line note under the account status only when the shared filter hides leagues, with a 36px Show all / Apply filter button and an Edit filters link.

### PLAYOFF.2 — Players and Matchups tabs

Owner-selected "Mix" (Option B tabs with Option C's matchup card). Inside "Playoffs? Playoffs!!!" a segmented tablist (Standings, Players, Matchups; 38px buttons on a `181c25` track, selected card surface (`--theme-surface-222631`, so light and team themes stay readable) with `f5f6fa` ink and a 1px border; ARIA tabs with arrow/Home/End keys; last tab remembered) sits above the panels. Players and Matchups open with a status line and a Refresh scores button. Players reuses the Player Exposure row (position badge, name, team, green own / red opponent dots, expandable detail) with the right column showing net stakes (+ green, − red, signed with a true minus); detail rows add round and opponent. Matchups opens with a scoreboard: a large gold "N of M" title-bracket games ahead, a counts line, then one compact row per game ("#6 v #3 · League", signed margin in green/red) on that status's surface color. Each game card reuses the Monday Night Miracles card (`mnm-card`, teams, margin bar, Full Lineups) with the brand line replaced by the round and week in the status ink (e.g. "FIRST ROUND · WEEK 15"), the status pill in the header, and seeds before team names. Margin labels say Final or Projected, and "estimate" when projections are used. Suggestions badge (owner request): championship-bracket leagues now show 🏆 on the same line as the bold seed instead of the Championship pill (accessible label "Championship"); other statuses keep their pill on that same line.

### PLAYOFF-UI.1 — Status tiles, highlighted section, game rows

Owner chose "Count tiles" from three mockups. Four equal tiles in one row directly above the section (Title, Bye, Consol., Out; full labels from 620px): big tabular count (22px) over a bold 11px label. Selected = solid 1.5px status-ink border plus 1px inset ring on the status surface, ink text; not selected = dashed `3b4352` border, transparent, muted text. Heading "Show leagues where I'm…" (12px caps, muted) with the help link, then a 12px muted note that the tiles apply across Command Center. The tiles are removed from League filters. The section header is highlighted like Thursday Night's action state but in championship gold (border, 10% gold tint, gold title) and the title starts with 🏆. Tabs: Standings is renamed My Teams; the selected tab keeps a 2px inset accent-purple outline. My Teams detail lines end with the opponent's @username in `b2a2f9` at 80% opacity. Players uses the GameDay Player Exposure row exactly (dots, full-PPR score, expandable league rows) with a mini status pill (9.5px, CHAMP / 3RD / CONS / TOILET) in place of the record and a 12px game line ("Sun 12:00 PM vs CIN") at the top of the detail. Matchups replaces separate cards with expandable rows on the status surface: line one "#6 v #3 · League", signed margin (green/red), chevron; line two round + Projected / Live + projected / Final, and status dots (7px; green mine, red opponent; filled done, filled with ring playing, hollow yet to play) — at most about two lines (≤110px). Opening a row shows the teams (seed, name, @username · record, points, Proj), a centered headline above the bar's zero line (signed margin only, 20px, green/red like the summary; owner: no "projected ahead" words, which stay in the accessible label), the margin bar and the lineup directly, with opponent names right-aligned; yet-to-play players show their projection in muted italics with a hollow dot. A dot legend sits under the scoreboard counts.

### PORTFOLIO.1 — Expandable Portfolio Summary leagues

Approved Option A "Finish bars" (2026-12-16). The collapsed table is unchanged apart from a small muted chevron before each league name (right when closed, down when open; the open league name is semibold). The panel is an inset rounded card. Current roster first: uppercase muted heading with player count, a muted Age / PPG / Rank column header, then position groups in QB, RB, WR, TE (then K, DEF) order using the shared `exposure-position` badges with the full group name and count. Rows: name, inline team logo (team code fallback), IR/Taxi outlined tag; whole-number age, one-decimal PPG, and the position-colored rank (QB7) right-aligned; unknown values show "—". Franchise history below, newest first, with "N titles · N playoff trips" beside the heading. Each season is one line: year, 8px bar on a muted track, place, record. Bar length = (teams − place + 1) / teams. Gold, silver and bronze bars end in a 24px trophy disc; other playoff finishes are purple, missed playoffs grey, the live season striped purple; unknown places have no fill and "—". A one-line legend explains the colors. Rows carry full text accessible labels; bars are decorative. Chopped leagues are not shown.

### PORTFOLIO.2 — Trophy case

Approved mockup (2026-12-17). A native disclosure under the ranked league table, above its note, with the same small chevron as league rows, "Trophy case" in 14px bold and, once checked on this device, right-aligned gold/silver/bronze totals (14px trophy outline icons with counts). Open: a slim accent progress bar with "Checking N of M leagues…" while loading; then one row per year, newest first: chevron, year in 14px bold, and an 18px trophy per finish (gold, then silver, then bronze), wrapping. A year opens to rows of 14px trophy, colored place (1st/2nd/3rd), league name (ellipsis) and an outlined Chopped tag where relevant. Muted 10px note on scope, the Chopped rule and when it was checked. Trophy icons use the history bar tier colors with a 28% fill; text carries the meaning through accessible labels.

### PORTFOLIO.3 — Draft Picks

After Tight Ends in an open dynasty league, a "Draft Picks" group heading in the shared badge style with the purple practice tint (`pos-picks`) and a count. Rows: "2027 1st" in primary text, the original owner's username in muted parentheses for traded-in picks, and a right-aligned purple slot (1.07, or a range 1.07–1.10) preceded by a small muted "est." while it is an estimate; "—" when there is no estimate. A small gap separates seasons. A muted legend explains "est." when any estimate shows.

### PORTFOLIO.4 — All Dynasty Picks

From the owner's sketch: a disclosure styled like Trophy case, directly above it, with "2027 · N picks" on the right. One compact row per slot: chevron (only when picks exist), slot label (1.01) in 13px semibold, then 7px purple dots, one per pick (hollow for range estimates); empty slots are muted with "—" and not interactive. Rounds are separated by a thin border line. A slot opens to its leagues: dot, league name (original owner in muted parentheses), right-aligned muted "est. 1.02".

### SUGGEST.COLORS-SORT.1 — Distinct suggestion colors and playoff-aware order

Owner-approved (2026-12-17). Lineup Suggestions and Thursday Night Suggestions share one category palette using existing tokens only: Alert red, Points green (matches the green projected gain), Flex purple, Review orange (matches the orange Q). Yellow is no longer a suggestion color, so it stays reserved for incomplete-data warnings and the championship gold. The compact dots, expanded summary rows and row tags use the same colors; the text label always carries the meaning. Order within a league is unchanged by category (Alert, Points, Flex, Review); an Alert sorts Out/Bye/IR/empty slot, then Doubtful, then earliest kickoff, Points by larger projected gain then earlier lock, Flex and Review by earliest kickoff. An ordered chain (required replacement, the FLEX swap that depends on it, an upgrade that waits for the swap) stays together in its execution order and sorts as one unit by its highest-priority member, so unrelated alerts are never pushed below it. League cards keep active Chopped first; then, once playoffs have begun, championship or bye leagues, then regular-season, unknown and not-applicable leagues (never demoted for missing bracket data), then consolation, toilet bowl, and finished leagues; the shared place, win percentage, name and ID priority orders leagues within each tier. The shared priority used by Potential Action Needed, Questionable / Review and Player Exposure is unchanged.

### SUGGEST.DOTS.1 — Suggestion dots in collapsed section headers

Owner-approved from a mockup (2026-12-17). While Lineup Suggestions or Thursday Night Suggestions is collapsed, a row of 5px dots (3px gap, 8px above) sits under the summary line, one dot per suggestion across all leagues, in the league card category colors and order (Alert red, Points green, Flex purple, Review orange). The row wraps in the card's text column rather than capping, so 28 suggestions are 28 dots. Thursday counts only Thursday suggestions. Hidden when there are no suggestions and while the section is open; the summary text stays the count of record. The row is one `role="img"` element with a label such as "28 suggestions: 3 alerts, 9 points, 4 flex, 12 review"; the dots are decorative. No new colors or tokens.

### UI-REDESIGN.1 — Filters panel, league type icons, compact Lineup Alerts

Owner-approved from the mockup canvas (2026-12-19). Page order: account, Filters, Portfolio Summary, Playoffs? Playoffs!!!, Lineup Alerts, Thursday Night. **Filters** is one panel: League type count tiles (Dynasty, Redraft / Keeper combined, Chopped, Other) styled like the playoff tiles but smaller (52px, 18px count), the playoff tiles below them (shown only once playoffs start), then Best Ball on its own row as an ON/OFF switch with the word inside (green solid when ON, dashed grey when OFF), then a one-line note and Hide empty leagues. Solid tile = shown, dashed = hidden. **League type icons**: a 16px outlined square (1.5px border, 4px radius, never filled) with a stroke glyph: crown Dynasty (teal #5fc9be), reset arrow Redraft / Keeper (pink #e891c4), cleaver Chopped (lime #b8d46a), ? Other (grey). Placed before league names in Portfolio rows, Playoff standings and matchups, Lineup Alerts, Suggestion cards, Auto-Subs, Monday Night Miracles, Player Exposure league lists, Weekly Fantasy Data and GameDay exposure rows. Light-theme tokens added. **Lineup Alerts** is a collapsible section whose header shows two summary boxes (Action needed red, To review orange; dashed grey at zero). Opened: legend, a small Player | League pill, then group labels and cards in the existing subtle red/orange surfaces. Player card header: chevron button, position badge, name, team logo after the name, opponent and kickoff, short designation (Q, O, D, IR, BYE, EMPTY, 0 PTS) in front of the injury, a league count chip and small Wed/Thu/Fri boxes (DNP red, LP amber, FP green) mirrored from the full report. The body lists leagues (type icon, name, record · estimated place in the portfolio rank colors, playoff badge), then the full practice report and Report details. League cards show the type icon, name, record · place, playoff badge and player count, and open to the compact practice rows. Open cards persist across re-renders.

### SATURDAY.1 — Saturday Suggestions

Owner request (2026-12-19): a Saturday section that matches Thursday Night Suggestions with Saturday logic. A separate native disclosure titled Saturday Suggestions 🔥 sits directly below Thursday Night Suggestions and reuses its league cards, dots, summary wording (with "Saturday") and incomplete/limited treatments. Visible local Thursday–Saturday, and only in weeks with a Saturday game (Saturday games are a late-season exception). Owner: the collapsed header shows "First game Sat 3:30 PM · starts in 4h 06m 55s" (then "Next game" once the first has started; hidden after the last kickoff), with the countdown in bold theme purple (`--purple`, tabular numbers, no wrapping); seconds tick only inside the last day. When suggestions exist the header uses the Thursday action treatment in `--purple` instead of `--accent` (purple border, 10% purple tint, purple title). The Flex category summary labels deadline players by day ("THU – Higgins", "SAT – Godwin"). No new tokens.

### NAV.1 — Tabs, filter sheet and open-section rules

Owner direction (2026-12-19, Option A of the phone reorganization canvas): five bottom tabs grouped by job — Today, Lineups, Live, Teams, Players — that the user can swipe between; on wide screens the tab bar sits under the header. Filters open as a bottom sheet from the header pill ("X of Y leagues", orange dot when any box is off) on every tab. Open-section rules apply to every top-level section in a tab: one open section per tab, a 2px frame in the section's accent color with a lightly tinted body, a sticky header inside the tab's scroll, and an "End of … · Close" bar. Today mirrors section counts and summaries only (no new logic). Dark-theme secondary text is brighter (`#c6ccd7`, was `#a0a7b5`) to reduce grey text; light and team themes keep their values. A deadline review alternative appears in its own purple box (label, bold name, position · team, points) instead of inside the note sentence. Tab icons are stroke SVG; touch targets stay at least 44px.

NAV.1A: the Players tab icon is a cut-out player head for account themes (Jefferson for the Vikings accounts, Caleb Williams for the Bears account) and a stroke side-view helmet otherwise. Player Exposure league names reuse the Portfolio Summary short name and keep the colored record. Questionable Review cards show the starter's projected points (bold, primary text) so the alternative's points have context. Today rows mirror the sections' suggestion dots and the Portfolio rank-dot track; Monday Night Miracles shows on Today only on Mondays (Central time).
