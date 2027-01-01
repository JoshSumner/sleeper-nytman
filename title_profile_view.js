"use strict";

// Title Profile (TITLE-PROFILE.1): a section on the Teams tab, for the usernames in
// best_deals.js. My chance to reach the championship game of each dynasty league in the
// next two seasons, and how my team compares with past finalists. The same chance is in Team Outlook of an open
// league. Loads after best_deals_view.js and uses the teams of Team Outlook; the math
// is in title_chance.js.
// Read-only: nothing is sent to Sleeper, and nothing extra is asked from it.

const titleResults = new WeakMap();   // item -> {inputs, result}
// view: "leagues" or "signs"; signs: players opened in the second (title_signs_view.js).
const newTitleState = () => ({view:"leagues",open:new Set(),stuck:new Set(),signs:new Set()});
let titleState = newTitleState();
let titleRunning = false;

const titleVisible = () => dealsAllowed() && $("titleProfileSection").open && document.body.dataset.activeTab === "teams";
const TITLE_SEASONS = [NEXT_SEASON,NEXT_SEASON + 1];
const TITLE_WHY = {
  type:"only dynasty leagues have one",
  points:`needs teams with players who have ${globalThis.SCCTeamOutlook.MIN_GAMES} games`,
  quarterback:"market values come from superflex leagues, and this league starts one quarterback",
  size:`tested in leagues of ${globalThis.SCCTitleChance.TEAMS.join(" to ")} teams only`
};

// Drafted in the last season played, or later.
function titleRookie(id) {
  const player = playerDatabase?.[id], year = Number(player?.metadata?.rookie_year);
  return year > 0 ? year >= Number(SEASON) : player?.years_exp === 0;
}

// status: "loading", "failed", "none" or "wait" (with why) or "ready" (with league and
// mine). Shown once my team goes by next season, as in Trade Suggestions, and never on
// the points of a few weeks. savedOnly: "loading" instead of working it out now.
function titleChance(item, savedOnly = true) {
  const module = globalThis.SCCTitleChance, id = Number(item.myRoster?.roster_id);
  if (leagueType(item.league) !== "Dynasty") return {status:"none",why:TITLE_WHY.type};
  if (!tradeSeason(item).next(id)) return {status:"wait",why:`your team can still win the ${SEASON} title`};
  if (!leagueAhead(item.league) && lastCompletedNFLWeek() < module.WEEKS) return {status:"wait",why:`the ${SEASON} season has to be nearly over first`};
  const {status,outlook} = teamOutlook(item,savedOnly);
  if (status !== "ready") return {status};
  const why = module.why({league:item.league,outlook});
  if (why) return {status:"none",why:TITLE_WHY[why]};
  // After the rookie draft Sleeper has the renewed league "in season".
  const drafted = leagueAhead(item.league) && item.league.status === "in_season", inputs = [outlook,drafted];
  let saved = titleResults.get(item);
  if (!saved || !saved.inputs.every((input,i) => input === inputs[i])) {
    if (savedOnly) return {status:"loading"};
    saved = {inputs,result:module.league({slots:outlook.slots,drafted,teams:outlook.teams.map(team => ({
      rosterId:team.rosterId, picks:team.raw.picks, players:team.players.map(player => ({...player,rookie:titleRookie(player.id)}))
    }))})};
    titleResults.set(item,saved);
  }
  const mine = saved.result.teams.find(team => team.rosterId === id);
  return mine ? {status:"ready",league:saved.result,mine} : {status:"none",why:"your team has no players to rate"};
}

const titleAverage = league => globalThis.SCCTitleChance.percent(league.average);
const titleSentence = ({league,mine}) => {
  const {percent} = globalThis.SCCTitleChance;
  return `Chance to reach the championship game: ${percent(mine.next)} in ${TITLE_SEASONS[0]}, ${percent(mine.after)} in ${TITLE_SEASONS[1]}. Average team: ${titleAverage(league)}.`;
};

// ---- In Team Outlook, under the score ----

function appendTitleChance(host, item) {
  if (!dealsAllowed()) return;
  const known = titleChance(item,false);
  if (known.status !== "ready") return;
  const line = append(host,"div","","title-line"), {percent} = globalThis.SCCTitleChance;
  line.setAttribute("role","group");
  line.setAttribute("aria-label",titleSentence(known));
  const name = append(line,"span","Championship game chance ","title-line-name");
  append(name,"span","Premium","deal-premium");
  [known.mine.next,known.mine.after].forEach((chance,i) => {
    const cell = append(line,"span","","title-line-chance");
    append(cell,"small",String(TITLE_SEASONS[i]));
    append(cell,"strong",percent(chance));
  });
  append(line,"small",`Average: ${titleAverage(known.league)}`,"title-line-average");
}

// ---- The section ----

const titleLeagues = () => tradeSuggestionLeagues().map(item => ({item,id:String(item.league.league_id),name:item.league.name || "Unnamed league",known:titleChance(item)}));

// A bar as long as the chance, against the best chance on screen; the mark is the average team.
function appendTitleBar(host, chance, average, top) {
  const bar = append(host,"span","","title-bar");
  bar.setAttribute("aria-hidden","true");
  append(bar,"span","","title-bar-fill").style.width = `${Math.max(1,100 * chance / top)}%`;
  append(bar,"span","","title-bar-average").style.left = `${100 * average / top}%`;
}

function titleOwn({key,own}) {
  if (key === "points") return `${own.toFixed(1)} a game`;
  if (key === "pickShare") return `${Math.round(100 * own)}% of your value is in picks`;
  if (key === "young") return `${Math.round(100 * own)}% of your value is under ${globalThis.SCCTitleChance.YOUNG} years old`;
  if (key === "rookies" || key === "veterans") return plural(own,"player");
  return `value ${tradeNumber(own)}`;
}

const TITLE_MATCH = [["Like a finalist","good"],["In between","middle"],["Not yet","gap"]];
const TITLE_TERMS = {
  points:`Your best lineup, ${SEASON} points`,
  value:"What your players would bring in trades",
  pickShare:"Finalists had their value in players, not in picks",
  rookies:`Drafted in ${SEASON} or later and worth something in trades`,
  veterans:`${Object.entries(globalThis.SCCTitleChance.VETERAN).map(([position,age]) => `${position} ${age}+`).join(", ")} with ${globalThis.SCCTitleChance.PRODUCES} points a game or more`
};

function appendTitleProfile(host, {league,mine}, season) {
  const later = season === "after", list = mine.profile.filter(row => row.season === season), matches = list.filter(row => !row.third).length;
  const box = append(host,"section","","title-profile-box");
  // The same names as the goals in Trade Suggestions, each for one season here.
  append(box,"h4",globalThis.SCCTradePartners.goalName(later ? "build" : "now",TITLE_SEASONS[0]));
  append(box,"p",`What teams had that reached the championship game ${later ? "two seasons later" : "the season after"}. For you that is ${TITLE_SEASONS[later ? 1 : 0]}. You match ${matches} of ${list.length}.`,"title-profile-count");
  const rows = append(box,"ul","","title-measures"), teams = league.teams.length;
  // What is missing first.
  for (const row of [...list].sort((a,b) => b.third - a.third)) {
    const item = append(rows,"li","",`title-measure is-${TITLE_MATCH[row.third][1]}`), [word] = TITLE_MATCH[row.third];
    append(item,"strong",row.name);
    append(item,"span",word,"title-measure-match");
    append(item,"span",`You: ${row.shared ? "tied " : ""}${ordinal(row.place)} of ${teams}, ${titleOwn(row)}`,"title-measure-own");
    append(item,"small",`${TITLE_TERMS[row.key] ? `${TITLE_TERMS[row.key]}. ` : ""}Got there: ${row.rates[0]}% of the top third, ${row.rates[2]}% of the bottom third`);
  }
}

function drawTitleLeague(host, item, known) {
  const {league,mine} = known, {percent} = globalThis.SCCTitleChance, teams = league.teams.length;
  const facts = append(host,"dl","","title-chances");
  for (const [i,chance,rank] of [[0,mine.next,mine.nextRank],[1,mine.after,mine.afterRank]]) {
    append(facts,"dt",String(TITLE_SEASONS[i]));
    const own = append(facts,"dd");
    append(own,"strong",percent(chance));
    own.append(` ${ordinal(rank)} of ${teams}`);
  }
  append(host,"p",`Your chance to reach the championship game. An average team here has ${titleAverage(league)}.`,"partner-note");
  appendTitlePlan(host,item,known);
  append(host,"h4","You next to past finalists","title-compare");
  append(host,"p","As their teams looked in January. The percents say how many teams in the best and the worst third of their league reached the championship game (leagues of 12, average 17%).","partner-note");
  appendTitleProfile(host,known,"next");
  appendTitleProfile(host,known,"after");
}

function drawTitleRow(host, row, top) {
  const {id,name,known} = row, {league,mine} = known, {percent} = globalThis.SCCTitleChance, open = titleState.open.has(id);
  const item = append(host,"li","",`suggest-league${open ? " is-open" : ""}`);
  item.dataset.titleLeague = id;
  const toggle = tradeButton(item,"",`title-${id}`,"suggest-toggle title-toggle",() => {
    titleState.open[open ? "delete" : "add"](id);
    drawTitleProfile();
  });
  toggle.setAttribute("aria-expanded",String(open));
  toggle.setAttribute("aria-label",`${name}. ${titleSentence(known)}`);
  const title = append(toggle,"span","","suggest-name league-name-row");
  prependLeagueTypeIcon(title,id);
  appendLeagueNameLabel(title,name);
  append(toggle,"span",percent(mine.next),"title-next");
  append(toggle,"span",percent(mine.after),"title-after");
  append(toggle,"span","⌄","suggest-chevron").setAttribute("aria-hidden","true");
  appendTitleBar(toggle,mine.next,league.average,top);
  if (!open) return;
  const body = append(item,"div","","suggest-body");
  body.id = `title-body-${id}`;
  toggle.setAttribute("aria-controls",body.id);
  drawTitleLeague(body,row.item,known);
}

function appendTitleViews(host) {
  const views = append(host,"div","","partner-goals");
  views.setAttribute("role","group");
  views.setAttribute("aria-label","Title Profile view");
  for (const [view,name] of [["leagues","My leagues"],["signs","Could outscore their price"]]) {
    tradeButton(views,name,`title-view-${view}`,"",() => {
      titleState.view = view;
      renderTitleProfile();
    }).setAttribute("aria-pressed",String(titleState.view === view));
  }
}

function drawTitleProfile() {
  const section = $("titleProfileSection"), body = $("titleProfileBody");
  section.hidden = !dealsAllowed();
  if (section.hidden || !section.open) return body.replaceChildren();
  const leagues = titleLeagues(), ready = leagues.filter(row => row.known.status === "ready").sort((a,b) => b.known.mine.next - a.known.mine.next || a.name.localeCompare(b.name));
  const failed = leagues.filter(row => row.known.status === "failed" || row.known.status === "loading" && titleState.stuck.has(row.item));
  const waiting = leagues.filter(row => row.known.status === "loading" && !titleState.stuck.has(row.item)), without = leagues.filter(row => ["none","wait"].includes(row.known.status));
  const above = ready.filter(({known}) => known.mine.next > known.league.average).length;
  text("titleProfileSummary",ready.length && !waiting.length ? `Above average in ${above} of ${plural(ready.length,"league")} for ${TITLE_SEASONS[0]}` : "Your chance to reach the championship game");
  keepSuggestionFocus(body,() => {
    body.replaceChildren();
    const says = message => append(body,"p",message,"status");
    if (!leagues.length) return says("No dynasty leagues here. Title Profile follows your league filters.");
    appendTitleViews(body);
    if (titleState.view === "signs") return drawTitleSigns(body,leagues.map(row => row.item),says);
    if (failed.length === leagues.length) return says("Title Profile is unavailable right now.");
    append(body,"p","Your chance to reach the championship game. Two teams get there, so an average team in a league of 12 has 17%, about 1 season in 6. The line on each bar marks the average team.","partner-note");
    if (ready.length) {
      const head = append(body,"div","","title-head");
      append(head,"span",ready.length > 1 ? "Best chance first" : "");
      for (const season of TITLE_SEASONS) append(head,"span",String(season));
      const list = append(body,"ul","","suggest-list"), top = Math.max(.4,...ready.map(({known}) => known.mine.next));
      for (const row of ready) drawTitleRow(list,row,top);
    }
    if (waiting.length) says(`Working out ${plural(waiting.length,"league")}…`);
    if (failed.length) append(body,"p",`${plural(failed.length,"league")} could not be checked.`,"partner-note");
    if (without.length) {
      const box = append(body,"details","","partner-more");
      box.open = titleState.open.has("without");
      box.addEventListener("toggle",() => titleState.open[box.open ? "add" : "delete"]("without"));
      append(box,"summary",`${plural(without.length,"league")} without a number`).dataset.focus = "title-without";
      const lines = append(box,"ul","","partner-ideas");
      for (const {name,known} of without) {
        const line = append(lines,"li","","target-rest");
        append(line,"strong",name);
        append(line,"span",`${known.why[0].toUpperCase()}${known.why.slice(1)}.`);
      }
    }
    if (!ready.length) return;
    const sure = append(body,"details","","partner-more");
    sure.open = titleState.open.has("sure");
    sure.addEventListener("toggle",() => titleState.open[sure.open ? "add" : "delete"]("sure"));
    append(sure,"summary","How sure is this?").dataset.focus = "title-sure";
    for (const line of ["It is a chance, not a promise. Even at 40%, your team misses the championship game 3 times out of 5.",
      "Learned from 2,945 dynasty leagues: how each team looked in January and which two teams reached the next championship game. Who wins it is up to one week, so that is not counted. It counts the points your best lineup should score at your players' ages, their market value and your picks, always against your own league.",
      "Tested by learning without 2026 first, then comparing with 1,176 leagues of that year: 40% of the teams at about 37% got there, 16% of those at about 16% and 3% of those at about 5%. The season after was tested the same way on 657 leagues of 2025.",
      "What a trade does was measured on its own, with about 8,500 trades of the 2025 offseason. Teams whose trades raised their chance by 5 points or more went from 18% to 28%, and 28% of them got there. Picks did nothing for the next season and little for the one after, so a plan counts them that way.",
      "It doesn't know about injuries, trades and lineups still to come. Rookies count with their value, not with points."]) append(sure,"p",line,"partner-note");
  });
}

// The leagues' picks load four at a time; one league per turn, so the page stays responsive.
async function fillTitleProfile() {
  if (titleRunning || !titleVisible() || !seasonStats.size || !playerDatabase) return;
  const state = titleState, on = () => state === titleState && titleVisible(), left = () => titleLeagues().filter(row => row.known.status === "loading" && !state.stuck.has(row.item));
  if (!left().length) return;
  titleRunning = true;
  try {
    await loadTradeInputs();
    const queue = left().map(row => row.item);
    await Promise.all(Array.from({length:4},async () => {
      while (queue.length && on()) {
        const item = queue.shift();
        try {
          if (portfolioHasPicks(item)) await loadPortfolioPicks(item);
          await new Promise(resolve => setTimeout(resolve,0));
          if (on() && titleChance(item,false).status === "loading") state.stuck.add(item);
        } catch (error) {
          console.warn("Championship game chance unavailable:",error);
          state.stuck.add(item);
        }
      }
    }));
  } finally {
    titleRunning = false;
  }
  drawTitleProfile();
  // Left and opened again meanwhile, perhaps with another account: what is still missing.
  void fillTitleProfile();
}

// Called with every redraw of the Teams tab.
function renderTitleProfile() {
  drawTitleProfile();
  void fillTitleProfile();
  if (titleState.view === "signs") void fillTitleSigns();
}

function resetTitleProfile() {
  titleState = newTitleState();
  $("titleProfileSection").open = false;
  renderTitleProfile();
}

$("titleProfileSection").addEventListener("toggle",() => {
  // Opening again retries what did not load.
  if ($("titleProfileSection").open) titleState.stuck.clear();
  renderTitleProfile();
});
document.addEventListener("scc:tab",event => {
  if (event.detail === "teams") void fillTitleProfile();
});
renderTitleProfile();
