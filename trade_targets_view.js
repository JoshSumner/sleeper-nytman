"use strict";

// Sell Now and Buy Now (TRADE-TARGETS.1): two sections on the Teams tab, under
// Trade Suggestions. One row per player with the leagues to trade him in. Loads
// after trade_partners_view.js and uses its teams, trade boxes and goals; the
// rules are in trade_targets.js.
// Read-only: nothing is sent to Sleeper.

const targetResults = new WeakMap();    // item -> {inputs, entries}
const TARGET_SECTIONS = {
  sell:{id:"sellNow",name:"Sell Now",kinds:["sell"]},
  buy:{id:"buyNow",name:"Buy Now",kinds:["build","win"]}
};
const TARGETS_SHOWN = 10;
// open: "kind:player" rows; more: opened lists; shown: rows per kind.
const newTargetState = () => ({open:new Set(),more:new Set(),shown:{}});
const targetState = newTargetState();

// What Trade Suggestions knows about this league decides; it also has the goal.
// null while something is still loading.
function savedTargets(item) {
  const known = tradeSuggestion(item), saved = targetResults.get(item);
  if (!known.mine) return known.status === "loading" ? null : [];
  const inputs = [known.outlook,known.goal,known.market.period.days,marketFiles.values.data,tradePicks(item),tradeInSeason(item),known.season.key];
  return saved?.inputs.every((input,i) => input === inputs[i]) ? saved.entries : null;
}

// Every player to sell or buy in one league, with up to three fair trades. It
// pauses every few players, so the page stays responsive.
async function findTargets(item) {
  const known = tradeSuggestion(item,false);
  if (!known.mine) return;
  const module = globalThis.SCCTradeTargets, {goal,config,market,season,mine} = known;
  const inputs = [known.outlook,goal,market.period.days,marketFiles.values.data,tradePicks(item),tradeInSeason(item),season.key];
  const {now,me,others} = tradeLeagueTeams(item,known), entries = [];
  const teams = [me,...others], byRoster = new Map(teams.map(team => [team.row.rosterId,team]));
  const eliteId = id => market.byId.get(id)?.positionRank <= globalThis.SCCTradePartners.ELITE_TE;
  const pickOf = piece => ({...piece,season:piece.entry.id.slice(0,4),round:Number(piece.entry.id[6])});
  const found = module.targets({goal,starts:now.starts,seasons:[NEXT_SEASON,NEXT_SEASON + 1],teams:teams.map(team => ({
    rosterId:team.row.rosterId, mine:team === me, goal:team.goal, players:team.row.players.map(player => player.position === "TE" ? {...player,elite:eliteId(player.id)} : player),
    picks:team.pieces().pieces.filter(piece => piece.position === "PICK").map(pickOf)
  }))});
  let paused = performance.now();
  for (const target of found) {
    if (performance.now() - paused > 12) {
      await new Promise(resolve => setTimeout(resolve,0));
      paused = performance.now();
      // Switched meanwhile: the next pass starts over with the new goal.
      if (tradePartnerGoal(item,mine) !== goal) return;
    }
    const holder = byRoster.get(target.rosterId), pieces = holder.pieces().pieces;
    const piece = target.pick ? target.pick : pieces.find(entry => entry.id === target.id);
    if (!piece) continue;
    const isHim = target.pick ? entry => entry.position === "PICK" && entry.name === piece.name : entry => entry.id === target.id;
    const selling = target.kind === "sell", ideas = [];
    for (const team of selling ? others.filter(row => row.goal !== "build") : [holder]) {
      for (const idea of globalThis.SCCTradePartners.between({slots:now.slots,mine:me.pieces(),theirs:team.pieces(),goal,theirGoal:team.goal,config,
        focus:selling ? {send:isHim} : {get:isHim}})) ideas.push({team,idea});
    }
    ideas.sort((a,b) => b.idea.score - a.idea.score);
    const wants = selling ? others.filter(row => row.goal !== "build") : [];
    const points = team => team.next ? piece.next : piece.average;
    const fit = ideas.length ? null : selling
      ? wants.map(team => ({gain:module.bestFit(now.slots,{id:piece.id,eligible:piece.eligible,points:points(team)},[team.pieces()])?.gain || 0,team})).filter(row => row.gain).sort((a,b) => b.gain - a.gain)[0] || null
      : {team:holder,gain:null};
    entries.push({...target,item,leagueId:String(item.league.league_id),league:item.league.name || "Unnamed league",closed:season.closed,goal,next:season.next(mine.rosterId),
      name:target.pick ? target.id : target.player.name,value:piece.points,ideas:ideas.slice(0,module.IDEAS),fit});
  }
  targetResults.set(item,{inputs,entries});
}

// Both sections come from one pass over the leagues, while one of them shows.
let targetsRunning = false, targetsFailed = 0;
const targetsVisible = () => document.body.dataset.activeTab === "teams" && Object.values(TARGET_SECTIONS).some(({id}) => $(`${id}Section`).open);
async function fillTradeTargets() {
  if (targetsRunning || !targetsVisible() || !seasonStats.size || !playerDatabase) return;
  const stuck = new Set();
  const waiting = () => tradeSuggestionLeagues().filter(item => !stuck.has(item) && savedTargets(item) === null);
  if (!waiting().length) return;
  targetsRunning = true;
  try {
    await loadTradeInputs();
    const queue = waiting().filter(portfolioHasPicks);
    for (let i = 0; i < 4; i += 1) void (async () => { while (queue.length && targetsVisible()) await loadPortfolioPicks(queue.shift()); })();
    while (targetsVisible()) {
      const [item] = waiting();
      if (!item) break;
      if (portfolioHasPicks(item)) await loadPortfolioPicks(item);
      await new Promise(resolve => setTimeout(resolve,0));
      const goal = tradeSuggestion(item,false).goal;
      try {
        await findTargets(item);
      } catch (error) {
        console.warn("Trade targets unavailable",error);
        stuck.add(item);
      }
      // Nothing came of it, and not because the goal was switched.
      if (savedTargets(item) === null && tradeSuggestion(item).goal === goal) stuck.add(item);
      paintTargetSummaries();
    }
  } finally {
    targetsRunning = false;
  }
  drawTradeTargets(stuck.size);
}

// ---- Drawing ----

const targetSectionOf = kind => kind === "sell" ? TARGET_SECTIONS.sell : TARGET_SECTIONS.buy;

// What a piece usually does from now on: a season of market_calendar.js, or null.
const pieceSeason = ({id,position,age}) => globalThis.SCCMarketCalendar.of({position,age,
  first:position === "PICK" && / R1\b/.test(id),second:position === "PICK" && / R2\b/.test(id),
  rookie:position !== "PICK" && Number(playerInfo(id).years_exp) === 0},new Date());

// One line on the time of year, only when something usually moves. up: gains, losses or both.
function appendSeasonNote(host, up = null) {
  const module = globalThis.SCCMarketCalendar, list = module.on(new Date()).filter(season => up === null || season.up === up);
  if (list.length) append(host,"p",`Time of year: ${list.map(module.words).join("; ")} (against other players, last four years).`,"partner-note market-season");
}

// {ready, waiting, rows: {kind: [...]}} from what is known now.
function targetRows() {
  const leagues = tradeSuggestionLeagues(), saved = leagues.map(savedTargets), entries = saved.flatMap(list => list || []);
  const rows = Object.fromEntries(["sell","build","win"].map(kind => [kind,globalThis.SCCTradeTargets.rows(entries.filter(entry => entry.kind === kind))]));
  // Leagues without an outlook or market values have an empty list; say so.
  const states = leagues.map(item => tradeSuggestion(item)), without = status => states.filter(known => !known.mine && known.status === status).length;
  return {leagues,waiting:saved.filter(list => list === null).length,failed:without("failed"),none:without("none"),rows};
}

function paintTargetSummaries({leagues,waiting,failed,none,rows} = targetRows()) {
  for (const {id,kinds} of Object.values(TARGET_SECTIONS)) {
    const list = kinds.flatMap(kind => rows[kind]), names = new Set(list.map(row => row.id)).size;
    const fair = new Set(list.filter(row => row.trades).map(row => row.id)).size;
    text(`${id}Summary`,waiting + failed + none >= leagues.length ? id === "sellNow" ? "Fading players who still score, on your building teams" : "Players to go after, by each team's goal"
      : waiting > targetsFailed ? `Checked ${leagues.length - waiting} of ${leagues.length} leagues…`
      : `${plural(names,"player")}, ${fair} with a fair trade`);
  }
}

// His trades in other leagues, the easiest to compare first.
function appendTargetRecent(host, row, draw) {
  const module = globalThis.SCCTradeTargets, file = marketFiles.trades, values = marketFiles.values.data, market = currentMarket();
  const box = append(host,"div","","target-recent");
  append(box,"h4","Recent trades in other leagues");
  if (file.status !== "ready") {
    if (!file.status) void loadMarketFile("trades","./player_market_trades.json",globalThis.SCCMarketValues.validTrades).then(draw);
    append(box,"p",file.status === "failed" ? "The trades did not load." : "Loading trades…","partner-note");
    if (file.status === "failed") tradeButton(box,"Try again",`target-retry-${row.id}`,"trade-apply",() => { file.status = ""; draw(); });
    return;
  }
  // A 1st is traded as early, mid or late; one trade can hold two of them.
  const pick = row.leagues[0].pick, round = `${row.id.slice(0,4)} R1`;
  const ids = pick ? [...market.byId.keys()].filter(id => id === round || id.startsWith(`${round} `)) : [row.id];
  const all = new Map(ids.flatMap(id => globalThis.SCCMarketValues.tradesFor(file.data,id,market.byId))
    .map(trade => [`${trade.time}:${[...trade.mine.assets,...trade.other.assets].map(asset => asset.id).sort()}`,trade]));
  const trades = module.comparable([...all.values()].sort((a,b) => b.time - a.time));
  if (!trades.length) append(box,"p","None in the last 8 weeks.","partner-note");
  const list = append(box,"ul","","partner-ideas");
  for (const trade of trades) {
    const line = append(list,"li","","target-trade");
    append(line,"time",marketDay(trade.time)).dateTime = new Date(trade.time * 1000).toISOString();
    const sides = append(line,"span");
    [trade.mine,trade.other].forEach((side,i) => {
      if (i) append(sides,"span"," for ","partner-side");
      side.assets.forEach((asset,n) => {
        if (n) sides.append(" + ");
        const piece = append(sides,"span","","partner-piece");
        append(piece,"span",asset.name);
        piece.append(" ");
        append(piece,"small",asset.value === null ? "–" : marketPointsText(asset.value));
      });
    });
  }
  if (!pick && trades.length) tradeButton(box,`All trades of ${row.name}`,`target-all-${row.id}`,"target-link",() => openTargetCard(row));
}

function openTargetCard(row) {
  saveChoice(MARKET_VIEW_KEY,"everyone");
  setPlayersPrefs({view:"market",position:"All"});
  Object.assign(playersState,CLOSED_PLAYER,{open:row.id,query:row.name,only:{}});
  $("playerSearch").value = row.name;
  globalThis.SCCNav.selectTab("players",{smooth:false});
  renderPlayers();
  $("playersList").querySelector(`[data-focus="${CSS.escape(`player-${row.id}`)}"]`)?.focus();
}

function appendTargetIdea(host, entry, {team,idea}, index, origin) {
  const {item,next} = entry, teams = teamOutlook(item).outlook.teams.length, row = append(host,"li","","target-idea");
  append(row,"h5",tradeTeamName(item,team.row.rosterId));
  append(row,"p",`${globalThis.SCCTeamOutlook.LABELS[team.shown.label]}, ${ordinal(team.shown.rank)} of ${teams} ${team.next ? `for ${NEXT_SEASON}` : "in Team Outlook"}`,"partner-note");
  appendTradeReasons(row,team.shown,teams);
  appendTradeIdea(append(row,"ul","","partner-ideas"),item,team.shown,idea,index,next,team.next,origin);
}

function appendTargetLeague(host, row, entry, origin, draw) {
  const box = append(host,"section","","target-league"), title = append(box,"h4","","league-name-row");
  prependLeagueTypeIcon(title,entry.leagueId);
  appendLeagueNameLabel(title,entry.league);
  if (entry.closed) append(box,"p",`Trading closed. A plan for when it opens, by ${NEXT_SEASON}'s points.`,"partner-note");
  const list = append(box,"ul","","partner-ideas");
  appendTargetIdea(list,entry,entry.ideas[0],0,origin);
  if (entry.ideas.length === 1) return;
  const key = `${entry.kind}:${row.id}:${entry.leagueId}`, more = append(box,"details","","partner-more");
  more.open = targetState.more.has(key);
  more.addEventListener("toggle",() => targetState.more[more.open ? "add" : "delete"](key));
  append(more,"summary",plural(entry.ideas.length - 1,"more trade")).dataset.focus = `target-more-${key}`;
  const rest = append(more,"ul","","partner-ideas");
  entry.ideas.slice(1).forEach((idea,i) => appendTargetIdea(rest,entry,idea,i + 1,origin));
}

// Leagues without a fair trade, one line each: who to talk to anyway.
function appendTargetRest(host, row, kind, list) {
  const key = `${kind}:${row.id}:rest`, box = append(host,"details","","partner-more");
  box.open = targetState.more.has(key);
  box.addEventListener("toggle",() => targetState.more[box.open ? "add" : "delete"](key));
  append(box,"summary",`No fair trade found in ${plural(list.length,"league")}`).dataset.focus = `target-more-${key}`;
  const lines = append(box,"ul","","partner-ideas");
  for (const {item,league,closed,fit,next} of list) {
    const line = append(lines,"li","","target-rest"), who = fit && tradeTeamName(item,fit.team.row.rosterId);
    append(line,"strong",league);
    append(line,"span",`${closed ? "Trading closed. " : ""}${kind !== "sell" ? `${who} has ${row.leagues[0].pick ? "one" : "him"}.`
      : who ? `Best fit: ${who}, ${tradeSigned(fit.gain,1)} points a week${fit.team.next || next ? ` in ${NEXT_SEASON}` : ""}.` : "No other team would start him."}`);
  }
}

function drawTargetRow(host, row, kind, draw) {
  const key = `${kind}:${row.id}`, open = targetState.open.has(key), [first] = row.leagues, player = first.player;
  const item = append(host,"li","",`suggest-league${open ? " is-open" : ""}`), focus = `target-${key}`;
  item.dataset.target = key;
  const toggle = tradeButton(item,"",focus,"suggest-toggle",() => {
    targetState.open[open ? "delete" : "add"](key);
    draw();
  });
  toggle.setAttribute("aria-expanded",String(open));
  const label = append(toggle,"span","","suggest-text"), name = append(label,"span","","suggest-name");
  append(name,"span",row.name);
  append(name,"span",` ${player ? `${player.position} · ${player.age ? `${Math.floor(Number(player.age))} · ` : ""}` : "Pick · "}value ${tradeNumber(row.value)}`,"target-facts");
  append(label,"small",globalThis.SCCTradeTargets.reason(first,Number(SEASON)));
  const fair = row.leagues.filter(entry => entry.ideas.length), count = append(toggle,"span","",`suggest-count${fair.length ? " has-trades" : ""}`);
  append(count,"strong",String(fair.length));
  append(count,"small",`of ${plural(row.leagues.length,"league")}`);
  toggle.setAttribute("aria-label",`${row.name}, ${globalThis.SCCTradeTargets.reason(first,Number(SEASON))} Fair trades in ${fair.length} of ${plural(row.leagues.length,"league")}`);
  append(toggle,"span","⌄","suggest-chevron").setAttribute("aria-hidden","true");
  if (!open) return;
  const body = append(item,"div","","suggest-body"), section = targetSectionOf(kind);
  body.id = `target-body-${kind}-${row.id.replace(/\W/g,"-")}`;
  toggle.setAttribute("aria-controls",body.id);
  appendTargetRecent(body,row,draw);
  const origin = {name:section.name,prefix:`target-open-${key}`,open:back => openTradeTarget(section,key,back)};
  for (const entry of fair) appendTargetLeague(body,row,entry,origin,draw);
  const rest = row.leagues.filter(entry => !entry.ideas.length);
  if (rest.length) appendTargetRest(body,row,kind,rest);
}

// Why a list is empty.
function targetsEmpty(kind, leagues) {
  const goals = leagues.map(item => tradeSuggestion(item).goal).filter(Boolean);
  const builds = goals.some(goal => goal !== "now"), wins = goals.some(goal => goal !== "build");
  if (kind === "sell") return builds ? "No fading starters on your building teams right now." : "None of your teams is building. You can change a team's goal in Trade Suggestions.";
  return !builds && !wins ? "No team to buy for." : "Nobody to go after right now.";
}

// "2027", or "2028 and later" for teams that build: the seasons these rows are for.
function targetYears(rows, kind) {
  const years = rows.flatMap(row => row.leagues.map(entry => globalThis.SCCTradePartners.goalYears(kind === "win" ? "now" : "build",goalSeason(entry.next))));
  return `${[...new Set(years)].sort().join(" + ")}${kind === "win" ? "" : " and later"}`;
}

function drawTargetSection(section, known) {
  const body = $(`${section.id}Body`), draw = () => drawTargetSection(section);
  if (!$(`${section.id}Section`).open) return body.replaceChildren();
  known ??= targetRows();
  const {leagues,waiting,none,rows} = known, failed = known.failed + waiting;
  keepSuggestionFocus(body,() => {
    body.replaceChildren();
    const says = message => append(body,"p",message,"status");
    if (!leagues.length) return says(loadedUsername ? `No dynasty leagues here. ${section.name} follows your league filters.` : "Load your leagues to see players.");
    if (waiting && targetsRunning || waiting > targetsFailed) return says(`Looking through your ${plural(leagues.length,"dynasty league")}…`);
    if (failed === leagues.length) return says(`${section.name} is unavailable right now.`);
    if (none === leagues.length) return says("This needs a superflex league, and players with at least 3 games.");
    if (failed) append(body,"p",`${plural(failed,"league")} could not be checked.`,"partner-note");
    const kinds = section.kinds.filter(kind => rows[kind].length);
    appendSeasonNote(body,section === TARGET_SECTIONS.buy);
    if (!kinds.length) return says(targetsEmpty(section.kinds[0],leagues));
    for (const kind of kinds) {
      const years = targetYears(rows[kind],kind);
      if (section.kinds.length > 1) append(body,"h3",kind === "build" ? `For your building teams (${years})` : `For your win now teams (${years})`,"target-heading");
      append(body,"p",kind === "sell" ? `Players scoring now who will be past their prime when your team is ready (${years}). Leagues that can trade come first.`
        : kind === "build" ? "Players and picks with a future who won't win you games now, so your own pick stays high." : "Scorers past or leaving their prime, on teams that aren't set on winning now.","partner-note");
      const list = append(body,"ul","","suggest-list"), shown = targetState.shown[kind] || TARGETS_SHOWN;
      for (const row of rows[kind].slice(0,shown)) drawTargetRow(list,row,kind,draw);
      const left = rows[kind].length - shown;
      if (left > 0) tradeButton(body,`Show ${Math.min(left,TARGETS_SHOWN)} more of ${rows[kind].length}`,`target-show-${kind}`,"rankings-more",() => {
        targetState.shown[kind] = shown + TARGETS_SHOWN;
        draw();
      });
    }
    append(body,"p","Every trade is fair by market value and helps both teams by their goal. A manager may still see it differently.","partner-note");
  });
}

function drawTradeTargets(failed = targetsFailed) {
  targetsFailed = failed;
  const known = targetRows();
  paintTargetSummaries(known);
  for (const section of Object.values(TARGET_SECTIONS)) drawTargetSection(section,known);
}

// Called with every redraw of the Teams tab, and when a goal changes.
function renderTradeTargets() {
  targetsFailed = 0;
  drawTradeTargets();
  void fillTradeTargets();
}

// Back from the calculator, to the trade that was opened.
function openTradeTarget(section, key, focus) {
  targetState.open.add(key);
  $(`${section.id}Section`).open = true;
  globalThis.SCCNav.selectTab("teams",{smooth:false});
  renderTradeTargets();
  const body = $(`${section.id}Body`), target = body.querySelector(`[data-focus="${CSS.escape(focus)}"]`) || body.querySelector(`[data-focus="${CSS.escape(`target-${key}`)}"]`);
  target?.closest(".target-idea, .suggest-toggle")?.scrollIntoView({block:"center"});
  target?.focus({preventScroll:true});
}

function resetTradeTargets() {
  Object.assign(targetState,newTargetState());
  for (const {id} of Object.values(TARGET_SECTIONS)) $(`${id}Section`).open = false;
  renderTradeTargets();
}

for (const {id} of Object.values(TARGET_SECTIONS)) $(`${id}Section`).addEventListener("toggle",renderTradeTargets);
document.addEventListener("scc:tab",event => {
  if (event.detail === "teams") void fillTradeTargets();
});
renderTradeTargets();
