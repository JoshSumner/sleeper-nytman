"use strict";

// Chopped (CHOPPED.1): a section of its own on Teams, for everyone with a Chopped league.
// One row per league; an open one shows this week (chopped_week_view.js), every waiver bid of
// every week, its season in money
// against a typical finalist, and the roster while there is one. Seasons that are over come
// from Sleeper once and are then kept (trade_record_store.js); the rules are in chopped.js.
// Loads after trade_record_view.js. Read-only: nothing leaves the browser.

const CHOPPED_PARTS = [["week","Week"],["players","Players"],["rivals","Rivals"],["bids","Bids"],["season","Season"],["roster","Roster"]], CHOPPED_BIDS = 8;
const CHOPPED_FRESH = 10 * 60000;                   // after that, opening the section looks for new bids
const CHOPPED_WHY = {roster:"no free roster spot",budget:"not enough money",other:"not possible"};
const choppedStore = pastSeasons();
// open: league ids; part: the last one picked, for all leagues; week: league id -> week of its
// bids; shown: lists and bids that are open; seasons: league id -> {status, played, people};
// past: year -> [{league, rosters}], rosters null until the section was open; years: open ones.
const newChoppedState = () => ({open:new Set(),part:"",week:new Map(),shown:new Set(),seasons:new Map(),past:new Map(),years:new Set(),at:0,looking:false,rests:false,failed:false});
let choppedState = newChoppedState();

const choppedVisible = () => $("choppedSection").open && document.body.dataset.activeTab === "teams";
const choppedYears = () => Array.from({length:Math.max(0,Number(SEASON) - globalThis.SCCChopped.FIRST)},(_,i) => Number(SEASON) - 1 - i);
const choppedMoney = amount => `${amount < 0 ? "−" : ""}$${Math.abs(Math.round(amount)).toLocaleString("en-US")}`;

// ---- Leagues ----

// This season's leagues, as filtered. A chopped team has no players left, so "Hide empty
// leagues" never hides it. A renewed league shows the season that was played.
function choppedRows() {
  const loaded = loadedUsername ? leagueData.filter(item => item?.myRoster && !item.failed && leagueType(item.league) === "Chopped")
    .filter(item => !item.empty || !$("excludeEmptyLeagues").checked || isEliminatedChoppedRoster(item)) : [];
  const shown = loaded.filter(item => leagueFilterIncludes(item) && playoffFilterIncludes(item));
  const rows = shown.map(item => ({item,played:seasonItem(item)})).filter(({played}) => played?.myRoster)
    .map(({item,played}) => choppedRow(played.league,played.rosters,played.myRoster,item));
  return {rows,hidden:loaded.length - shown.length,any:loaded.length > 0};
}

function choppedRow(league, rosters, mine, item = null) {
  const over = !item || !seasonRunning() || globalThis.SCCSeasonClock.leagueFinished(league);
  const budget = Number(league.settings?.waiver_budget) || 0, leftOf = team => budget - (Number(team.settings?.waiver_budget_used) || 0);
  return {id:String(league.league_id),league,rosters,mine,item,over,budget,leftOf,name:league.name || "Unnamed league",
    chop:globalThis.SCCPortfolioHistory.choppedStanding(rosters,mine.roster_id),
    // The bids are for a season that was drafted.
    drafted:!item || !item.empty || isEliminatedChoppedRoster(item)};
}

const choppedPastRows = year => (choppedState.past.get(year) || []).filter(entry => entry.rosters).map(({league,rosters}) => {
  const mine = globalThis.SCCPortfolioHistory.findUserRoster(rosters,commissionerAccountId);
  return mine && choppedRow(league,rosters,mine);
}).filter(Boolean).sort(choppedByPlace);
const choppedByPlace = (a, b) => (a.chop?.place ?? Infinity) - (b.chop?.place ?? Infinity) || a.name.localeCompare(b.name);

// ---- Reading ----

// Which past years had Chopped leagues: one call a year, once per browser. Their teams
// follow when the section is open.
async function fillChopped() {
  const state = choppedState, me = commissionerAccountId, on = () => state === choppedState && document.body.dataset.activeTab === "teams";
  if (state.looking || state.rests || !me || !on()) return;
  state.looking = true;
  try {
    state.failed = false;
    for (const year of choppedYears()) if (!state.past.has(year)) {
      const leagues = await choppedStore.leagues(me,year);
      if (state !== choppedState) return;
      state.past.set(year,leagues.filter(league => leagueType(league) === "Chopped").map(league => ({league,rosters:null})));
      drawChopped();
    }
    for (const entry of [...state.past.values()].flat()) if (!entry.rosters && choppedVisible()) {
      entry.rosters = await choppedStore.teams(entry.league.league_id);
      if (state !== choppedState) return;
      drawChopped();
    }
  } catch (error) {
    if (error.resting) restChopped(state);
    else state.failed = true;
    console.warn("Past Chopped leagues are unavailable:",error);
    if (state === choppedState) drawChopped();
  } finally {
    state.looking = false;
  }
}

function restChopped(state) {
  if (state.rests) return;
  state.rests = true;
  void globalThis.SCCSleeperPace.afterRest(() => {
    state.rests = false;
    if (state === choppedState) renderChopped();
  });
}

// The bids and the people of a league, when it is opened.
function choppedSeason(row) {
  const state = choppedState, known = state.seasons.get(row.id);
  if (known) return known;
  const entry = {status:"loading"}, {WEEKS,slim,season} = globalThis.SCCChopped;
  state.seasons.set(row.id,entry);
  const last = row.over ? WEEKS : Math.min(WEEKS,Math.max(1,Number(currentNFLWeek) || 1));
  void Promise.all([choppedStore.moves(row.id,last,row.over,slim),choppedStore.people(row.id,row.over)]).then(([moves,people]) => {
    Object.assign(entry,{status:"ready",played:season(moves,{minimum:Number(row.league.settings?.waiver_bid_min) || 0}),people});
  }).catch(error => {
    entry.status = "failed";
    if (error.resting) { state.seasons.delete(row.id); restChopped(state); }
    console.warn("A Chopped league's bids are unavailable:",error);
  }).finally(() => { if (state === choppedState) drawChopped(); });
  return entry;
}

// ---- Words ----

const choppedPlace = chop => `${chop.tied ? "T" : ""}${ordinal(chop.place)}`;

// The line under a league's name.
function choppedNews({chop,rosters,mine,budget,leftOf,drafted,item}, week) {
  if (!drafted) return emptyLeagueReason(item) || "Not drafted yet";
  if (!chop) return "Standing unknown";
  if (chop.status === "won") return "Last team standing";
  if (chop.status === "out") return `Chopped in week ${chop.week}`;
  if (!budget) return week ? `${plural(chop.teamsLeft,"team")} left` : "Still alive";
  const left = leftOf(mine), count = week ? `${plural(chop.teamsLeft,"team")} left · ` : "", more = rosters.filter(team => !(Number(team.settings?.eliminated) > 0) && leftOf(team) > left).length;
  return `${count}${choppedMoney(left)}${count ? "" : " left"}, ${more ? `${ordinal(more + 1)} most` : "the most"}`;
}

function choppedHeadline(rows, hidden) {
  const alive = rows.filter(row => row.chop?.status === "alive" && row.drafted).length, won = rows.filter(row => row.chop?.status === "won").length, out = rows.length - alive;
  const danger = rows.filter(row => choppedWeek(row)?.danger).length;
  if (alive) return `${plural(alive,"league")} alive${danger ? `, ${danger} in danger` : ""}${out ? `, ${out} out` : ""}`;
  if (rows.length) return `${plural(rows.length,"league")} in ${SEASON}${won ? `, ${won} won` : rows[0].chop?.place ? `, best finish ${ordinal(rows[0].chop.place)}` : ""}`;
  if (hidden) return "Hidden by your filter";
  const past = [...choppedState.past].filter(([,leagues]) => leagues.length);
  return past.map(([year,leagues]) => `${year}: ${plural(leagues.length,"league")}`).join(" · ");
}

// A team by its manager's name; mine is "You".
function choppedName(row, entry, team) {
  if (team === Number(row.mine.roster_id)) return "You";
  const owner = row.rosters.find(other => Number(other.roster_id) === team)?.owner_id;
  return entry.people?.[owner]?.name || `Team ${team}`;
}

// ---- Drawing ----

function toggleChopped(set, key) {
  if (set.has(key)) set.delete(key);
  else set.add(key);
  drawChopped();
}

function drawChoppedRow(list, row) {
  const state = choppedState, open = state.open.has(row.id), {chop} = row, box = append(list,"article","",`suggest-league${open ? " is-open" : ""}`), id = `chopped-detail-${row.id}`;
  // This week, when its danger is known.
  const about = choppedWeek(row), now = about && !about.why ? about : null;
  box.dataset.choppedLeague = row.id;
  const button = tradeButton(box,"",`chopped-${row.id}`,"suggest-toggle",() => toggleChopped(state.open,row.id));
  button.setAttribute("aria-expanded",String(open));
  button.setAttribute("aria-controls",id);
  const words = append(button,"span","","suggest-text"), name = append(words,"span","","suggest-name league-name-row");
  prependLeagueTypeIcon(name,row.league);
  appendLeagueNameLabel(name,row.name);
  append(words,"small",choppedNews(row,now));
  if (now && (choppedFaab(row) || now.danger || now.final)) append(words,"span",CHOPPED_PHASES[now.phase],`chopped-phase is-${now.phase}`);
  if (now && !now.final) {
    const end = append(button,"span","","suggest-count chopped-place");
    append(end,"strong",choppedPercent(now.mine.risk),now.danger ? "is-danger" : "");
    append(end,"small","danger");
  } else if (row.drafted && chop) {
    const end = append(button,"span","","suggest-count chopped-place");
    append(end,"strong",chop.status === "alive" ? String(chop.teamsLeft) : choppedPlace(chop),chop.status === "alive" ? "" : portfolioRankColor(chop.place));
    append(end,"small",chop.status === "alive" ? "teams left" : `of ${chop.total}`);
  }
  append(button,"span","⌄","suggest-chevron").setAttribute("aria-hidden","true");
  if (!open) return;

  const body = append(box,"div","","suggest-body chopped-body");
  body.id = id;
  const head = append(body,"div","","portfolio-league-head");
  appendLeagueLogo(head,row.league);
  if (shortLeagueName(row.name) !== row.name) append(head,"span",row.name,"portfolio-league-fullname");
  if (!row.drafted) return;
  const entry = choppedSeason(row);
  if (entry.people?.[commissionerAccountId]?.runs) appendCommissionerTag(head);
  if (chop?.tied) append(body,"p",`You share ${ordinal(chop.place)} to ${ordinal(chop.placeTo)}: ${chop.placeTo - chop.place + 1} teams were chopped that week.`,"chopped-says");
  const parts = CHOPPED_PARTS.filter(([key]) => key === "week" ? about : key === "players" || key === "rivals" ? choppedBeta(row,about) : key !== "roster" || row.item && row.mine.players?.length);
  const usual = chop?.status === "alive" ? about ? "week" : "bids" : "season", part = parts.some(([key]) => key === state.part) ? state.part : usual;
  const views = append(body,"div","","record-views chopped-parts");
  views.setAttribute("role","group");
  views.setAttribute("aria-label",`Parts of ${row.name}`);
  for (const [key,label] of parts) {
    const button = tradeButton(views,label,`chopped-${row.id}-${key}`,"",() => { state.part = key; drawChopped(); });
    button.setAttribute("aria-pressed",String(key === part));
    if (key === "players" || key === "rivals") append(button,"span","Beta","beta-tag");
  }
  if (["week","players","rivals"].includes(part)) {
    loadChoppedByes();
    return void {week:drawChoppedWeek,players:drawChoppedPlayers,rivals:drawChoppedRivals}[part](body,row,entry);
  }
  if (part === "roster") return void renderPortfolioRoster(append(body,"section","","portfolio-roster"),row.item);
  if (entry.status === "ready") return void (part === "bids" ? drawChoppedBids : drawChoppedSeason)(body,row,entry);
  append(body,"p",entry.status === "loading" ? state.rests ? globalThis.SCCSleeperPace.note() : "Reading every bid of the season…" : "The bids are unavailable right now.","status").setAttribute("role","status");
  if (entry.status === "failed") tradeButton(body,"Try again",`chopped-${row.id}-again`,"rankings-more",() => { state.seasons.delete(row.id); drawChopped(); });
}

const choppedPlayer = id => { const info = playerInfo(id); return {...info,brief:recordBrief(info)}; };

function appendChoppedWeeks(host, row, week, last) {
  const pick = value => { choppedState.week.set(row.id,value); drawChopped(); }, nav = append(host,"div","","chopped-weeks");
  const step = (label, words, change) => {
    const button = tradeButton(nav,label,`chopped-${row.id}-${change}`,"",() => pick(week + change));
    button.setAttribute("aria-label",words);
    // Not disabled: at the first or last week the focus stays on the button.
    button.setAttribute("aria-disabled",String(week + change < 1 || week + change > last));
    return button;
  };
  step("‹","Week before",-1);
  const select = append(nav,"select");
  select.setAttribute("aria-label","Week of the bids");
  select.dataset.focus = `chopped-${row.id}-week`;
  for (let i = 1; i <= last; i++) append(select,"option",`Week ${i}`).value = String(i);
  select.value = String(week);
  select.addEventListener("change",() => pick(Number(select.value)));
  step("›","Week after",1);
}

// All bids of one week: the dearest first, what nobody paid for in one line.
function drawChoppedBids(host, row, entry) {
  const {lastWeek,ofWeek} = globalThis.SCCChopped, {played} = entry, last = lastWeek(played), me = Number(row.mine.roster_id), state = choppedState;
  if (!last) return append(host,"p","No waiver bids in this league yet.","status");
  const week = Math.min(last,Math.max(1,state.week.get(row.id) ?? row.chop?.week ?? last));
  appendChoppedWeeks(host,row,week,last);
  const all = ofWeek(played,week), dear = all.filter(auction => auction.paid > 0), free = all.filter(auction => !auction.paid);
  if (!all.length) return append(host,"p",`No player was claimed for week ${week}.`,"partner-note");
  const sum = key => dear.reduce((total,auction) => total + auction[key],0), key = `${row.id}-${week}`, whole = state.shown.has(key);
  if (dear.length) append(host,"p",`${plural(dear.length,"player")} for ${choppedMoney(sum("paid"))}, ${sum("over") ? `${choppedMoney(sum("over"))} more than needed` : "not a dollar too much"}.`,"partner-note");
  const list = append(host,"ul","","chopped-bids"), name = team => choppedName(row,entry,team);
  // My bids always show.
  const first = dear.filter((auction,i) => whole || i < CHOPPED_BIDS || auction.bids.some(bid => bid.team === me));
  for (const auction of first) {
    const {player,paid,over,bids,failed} = auction, info = playerInfo(player), item = append(list,"li"), top = append(item,"div","","chopped-top"), spot = bids.findIndex(bid => bid.team === me);
    append(top,"span",info.position,`exposure-position pos-${info.position.toLowerCase()}`);
    append(top,"strong",info.name);
    append(top,"b",choppedMoney(paid));
    const says = append(item,"p","","partner-note"), winner = name(bids[0].team);
    if (bids.length === 1) says.append(`${winner} ${spot === 0 ? "were" : "was"} the only one to bid.`);
    else if (!over) says.append(`${winner} paid exactly what was needed.`);
    else {
      says.append(`${winner} paid `);
      append(says,"strong",`${choppedMoney(over)} more than needed`,over > paid / 4 && over > row.budget / 100 ? "is-over" : "");
      says.append(".");
    }
    if (spot > 0) append(says,"span",` Your ${choppedMoney(bids[spot].amount)} was ${ordinal(spot + 1)} of ${bids.length}.`,"is-mine");
    if (bids.length === 1 && !failed.length) continue;
    const open = `${key}-${player}`, more = append(item,"details","","partner-more");
    more.open = state.shown.has(open);
    more.addEventListener("toggle",() => more.open ? state.shown.add(open) : state.shown.delete(open));
    append(more,"summary",bids.length > 1 ? `All ${bids.length} bids` : "Bids that did not count").dataset.focus = `chopped-${open}`;
    const rows = append(more,"ul","","chopped-list");
    for (const bid of bids.length > 1 ? bids : []) {
      const line = append(rows,"li","",bid.team === me ? "is-mine" : "");
      append(line,"span",name(bid.team));
      append(append(line,"i"),"i").style.width = `${Math.round(100 * bid.amount / paid)}%`;
      append(line,"b",choppedMoney(bid.amount));
    }
    if (failed.length) append(more,"p",`Did not count: ${failed.map(bid => `${name(bid.team)} ${choppedMoney(bid.amount)} (${CHOPPED_WHY[bid.why]})`).join(", ")}.`,"partner-note");
  }
  if (first.length < dear.length) tradeButton(host,`Show all ${dear.length}`,`chopped-${key}-all`,"rankings-more",() => toggleChopped(state.shown,key));
  if (free.length) append(host,"p",`For $0: ${free.map(({player,bids}) => `${choppedPlayer(player).brief.replaceAll(" ","\u00a0")}${bids[0].team === me ? "\u00a0(you)" : ""}`).join(", ")}.`,"partner-note chopped-free");
}

// The money of a season, week by week, against a typical finalist.
function drawChoppedSeason(host, row, entry) {
  const {played} = entry, {left,summary,typical,lastWeek,WEEKS} = globalThis.SCCChopped, {budget,chop} = row, me = Number(row.mine.roster_id);
  if (!budget || !played.auctions.length) return append(host,"p","No waiver bids in this league yet.","status");
  const mine = summary(played,me,{budget,used:budget - row.leftOf(row.mine)}), won = mine.won.length;
  const numbers = append(host,"div","","chopped-numbers"), number = (value,words) => { const box = append(numbers,"p"); append(box,"b",value); append(box,"span",words); };
  number(choppedMoney(mine.paid),`paid for ${plural(won,"player")}`);
  number(choppedMoney(mine.over),"more than needed");
  number(choppedMoney(mine.left),chop?.status === "alive" ? "left now" : "left at the end");

  const end = Math.max(1,chop?.status === "out" ? chop.week : row.over ? WEEKS : Math.max(lastWeek(played),Number(currentNFLWeek) || 1)), weeks = left(played,me,{budget,last:Math.min(WEEKS,end)});
  const other = typical(row.rosters.length)?.map(part => part * budget) || null;
  drawChoppedMoney(host,weeks,other,budget);

  const notes = [];
  if (mine.lost) notes.push(`${plural(mine.lost,"bid")} lost${mine.near ? `, ${mine.near} of them by less than a fifth of the price` : ""}.`);
  if (mine.failed) notes.push(`${plural(mine.failed,"claim")} did not count, for example without a free roster spot.`);
  if (mine.unknown) notes.push(`Sleeper counts ${choppedMoney(Math.abs(mine.unknown))} ${mine.unknown > 0 ? "more" : "less"} than these bids, for example after a change by the commissioner.`);
  if (notes.length) append(host,"p",notes.join(" "),"partner-note");

  const key = `${row.id}-table`, more = append(host,"details","","partner-more");
  more.open = choppedState.shown.has(key);
  more.addEventListener("toggle",() => more.open ? choppedState.shown.add(key) : choppedState.shown.delete(key));
  append(more,"summary","Week by week").dataset.focus = `chopped-${key}`;
  const table = append(more,"table","","chopped-table"), heads = append(append(table,"thead"),"tr"), rows = append(table,"tbody");
  for (const words of ["Week","Left","Bought"]) append(heads,"th",words).scope = "col";
  weeks.forEach((rest,i) => {
    const line = append(rows,"tr"), bought = mine.won.filter(auction => auction.week === i + 1);
    append(line,"th",String(i + 1)).scope = "row";
    append(line,"td",choppedMoney(rest));
    append(line,"td",bought.map(({player,paid}) => `${choppedPlayer(player).brief} ${choppedMoney(paid)}`.replaceAll(" ","\u00a0")).join(", ") || "–");
  });
}

// Two lines over the weeks. The line above reads the week you touch.
function drawChoppedMoney(host, weeks, other, budget) {
  const box = append(host,"div","","chopped-chart"), read = append(box,"p","","value-read"), width = 328, left = 44, right = width - 8, top = 10, bottom = 150;
  read.setAttribute("aria-live","polite");
  const count = Math.max(weeks.length,other?.length || 0,4), most = Math.max(budget,...weeks), x = i => left + (right - left) * i / (count - 1), y = value => bottom - (bottom - top) * Math.max(0,value) / most;
  const svg = svgNode(box,"svg",{viewBox:`0 0 ${width} 176`,role:"img",tabindex:0,
    "aria-label":`Money left before the games of each week. You: ${choppedMoney(weeks[0])} in week 1, ${choppedMoney(weeks.at(-1))} in week ${weeks.length}.${other ? ` A typical finalist: ${choppedMoney(other[Math.min(weeks.length,other.length) - 1])} in week ${Math.min(weeks.length,other.length)}.` : ""} Left and right arrow keys read each week.`});
  for (const part of [0,.5,1]) {
    svgNode(svg,"line",{x1:left,x2:right,y1:y(part * budget),y2:y(part * budget),class:"value-grid"});
    svgNode(svg,"text",{x:left - 6,y:y(part * budget) + 4,"text-anchor":"end"},choppedMoney(part * budget));
  }
  for (let i = 0; i < count; i += 2) svgNode(svg,"text",{x:x(i),y:bottom + 18,"text-anchor":"middle"},String(i + 1));
  const line = (values,kind) => svgNode(svg,"path",{d:values.map((value,i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(value).toFixed(1)}`).join(""),class:kind});
  if (other) line(other,"is-typical");
  line(weeks,"is-you");
  svgNode(svg,"circle",{cx:x(weeks.length - 1),cy:y(weeks.at(-1)),r:4.5,class:"is-you"});
  const guide = svgNode(svg,"line",{y1:top,y2:bottom,class:"value-guide",visibility:"hidden"});
  let shown = weeks.length - 1;
  const show = (i, mark = true) => {
    shown = Math.max(0,Math.min(count - 1,i));
    const parts = [weeks[shown] === undefined ? "" : `you had ${choppedMoney(weeks[shown])}`,other?.[shown] === undefined ? "" : `a typical finalist ${choppedMoney(other[shown])}`].filter(Boolean);
    read.textContent = `Week ${shown + 1}: ${parts.join(", ") || "no number"}`;
    if (!mark) return;
    for (const at of ["x1","x2"]) guide.setAttribute(at,x(shown));
    guide.setAttribute("visibility","visible");
  };
  const point = event => { const frame = svg.getBoundingClientRect(); show(Math.round(((event.clientX - frame.left) / frame.width * width - left) / (right - left) * (count - 1))); };
  svg.addEventListener("pointermove",point);
  svg.addEventListener("pointerdown",point);
  svg.addEventListener("keydown",event => {
    const step = {ArrowLeft:-1,ArrowRight:1}[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    show(shown + step);
  });
  show(shown,false);
  const legend = append(box,"p","","chopped-legend");
  append(legend,"span","You","is-you");
  if (other) append(legend,"span","Typical finalist","is-typical");
  append(box,"p",`Money left before the games of each week.${other ? " Typical finalist: the middle one of 427 leagues of 18 teams without trades, 2025 and 2026." : ""}`,"partner-note");
}

function drawChopped() {
  const section = $("choppedSection"), body = $("choppedBody"), state = choppedState, {rows,hidden,any} = choppedRows(), past = [...state.past].filter(([,leagues]) => leagues.length);
  section.hidden = !any && !past.length;
  if (section.hidden) section.open = false;
  const alive = rows.filter(row => row.chop?.status === "alive").sort((a, b) => (choppedWeek(b)?.mine?.risk ?? -1) - (choppedWeek(a)?.mine?.risk ?? -1) || a.chop.teamsLeft - b.chop.teamsLeft || a.name.localeCompare(b.name));
  const out = rows.filter(row => !alive.includes(row)).sort(choppedByPlace);
  text("choppedSummary",section.hidden ? "" : choppedHeadline([...out,...alive],hidden));
  if (!section.open) return body.replaceChildren();
  keepSuggestionFocus(body,() => {
    body.replaceChildren();
    if (hidden) append(body,"p",`Your filter hides ${plural(hidden,"Chopped league")}.`,"partner-note");
    for (const row of alive) drawChoppedRow(body,row);
    if (alive.length && out.length) append(body,"h4","Out this season","chopped-group");
    for (const row of out) drawChoppedRow(body,row);
    for (const [year,leagues] of past) {
      const before = choppedPastRows(year), won = before.filter(row => row.chop?.status === "won").length, group = append(body,"details","","portfolio-finished chopped-year");
      group.open = state.years.has(year);
      group.addEventListener("toggle",() => group.open ? state.years.add(year) : state.years.delete(year));
      append(group,"summary",`${year}: ${plural(leagues.length,"league")}${won ? `, ${won} won` : ""}`).dataset.focus = `chopped-year-${year}`;
      for (const row of before) drawChoppedRow(group,row);
      if (before.length < leagues.length && !state.failed) append(group,"p",state.rests ? globalThis.SCCSleeperPace.note() : "Reading…","status");
    }
    if (state.failed) {
      append(body,"p","Your Chopped leagues of past seasons are unavailable right now.","partner-note");
      tradeButton(body,"Try again","chopped-again","rankings-more",() => void fillChopped());
    }
  });
}

// Called with every redraw of the Teams tab.
function renderChopped() {
  drawChopped();
  void fillChopped();
}

function resetChopped() {
  choppedState = newChoppedState();
  choppedStore.forget();
  $("choppedSection").open = false;
  renderChopped();
}

$("choppedSection").addEventListener("toggle",() => {
  const state = choppedState;
  if ($("choppedSection").open) {
    trackEvent("open_chopped");
    // New bids of a running season; everything that is over stays read.
    if (state.at && Date.now() - state.at > CHOPPED_FRESH) {
      state.seasons.clear();
      choppedStore.forget();
    }
    state.at = Date.now();
  }
  renderChopped();
});
document.addEventListener("scc:tab",event => {
  if (event.detail === "teams") void fillChopped();
});
renderChopped();
