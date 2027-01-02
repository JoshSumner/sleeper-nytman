"use strict";

// Sell Now and Buy Now (TRADE-TARGETS.1): two sections on the Teams tab, under
// Trade Suggestions. One row per player with the leagues to trade him in. Loads
// after trade_partners_view.js and uses its teams, trade boxes and goals; the
// rules are in trade_targets.js.
// Read-only: nothing is sent to Sleeper.

const targetResults = new WeakMap();    // item -> {inputs, entries}
const TARGET_SECTIONS = {
  sell:{id:"sellNow",name:"Sell Now",kinds:["replace","sell"]},
  buy:{id:"buyNow",name:"Buy Now",kinds:["hurt","build","win"]}
};
const TARGET_KINDS = Object.values(TARGET_SECTIONS).flatMap(section => section.kinds);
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

// Who is listed in one league, before any trade is worked out. Quick.
function leagueTargets(item, known) {
  const {goal,market} = known, {now,me,others} = tradeLeagueTeams(item,known), teams = [me,...others], trading = injuryTrades(item);
  const eliteId = id => market.byId.get(id)?.positionRank <= globalThis.SCCTradePartners.ELITE_TE;
  const pickOf = piece => ({...piece,season:piece.entry.id.slice(0,4),round:Number(piece.entry.id[6])});
  const found = globalThis.SCCTradeTargets.targets({goal,slots:now.slots,starts:now.starts,seasons:[NEXT_SEASON,NEXT_SEASON + 1],teams:teams.map(team => {
    const {pieces} = team.pieces(), hurt = new Set(pieces.filter(piece => piece.hurt).map(piece => piece.id));
    return {
      rosterId:team.row.rosterId, mine:team === me, goal:team.goal, next:team.next, picks:pieces.filter(piece => piece.position === "PICK").map(pickOf),
      players:team.row.players.map(player => ({...player,elite:player.position === "TE" && eliteId(player.id),long:trading && longOut(player),hurt:hurt.has(player.id)}))
    };
  })}).map(target => ["hurt","replace"].includes(target.kind) ? {...target,...injuryOf(target.id)} : target);
  return {now,me,others,found};
}

// Every player to sell or buy in one league, with up to three fair trades. It
// pauses every few players, so the page stays responsive.
async function findTargets(item) {
  const known = tradeSuggestion(item,false);
  if (!known.mine) return;
  if (injuryTrades(item)) await loadInjuryWeeks();
  const module = globalThis.SCCTradeTargets, {goal,config,market,season,mine} = known;
  const inputs = [known.outlook,goal,market.period.days,marketFiles.values.data,tradePicks(item),tradeInSeason(item),season.key];
  const {now,me,others,found} = leagueTargets(item,known), entries = [];
  const byRoster = new Map([me,...others].map(team => [team.row.rosterId,team]));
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
    // A hurt starter goes to a team that can wait for him, for the most points a week.
    const replacing = target.kind === "replace", selling = target.kind === "sell" || replacing, ideas = [];
    const wants = !selling || replacing && !target.player.hurt ? [] : others.filter(row => row.goal !== (replacing ? "now" : "build"));
    for (const team of selling ? wants : [holder]) {
      for (const idea of globalThis.SCCTradePartners.between({slots:now.slots,mine:me.pieces(),theirs:team.pieces(),goal,theirGoal:team.goal,config,
        rate:replacing ? idea => idea.lineup / (idea.sends.length + idea.gets.length) : null,focus:selling ? {send:isHim} : {get:isHim}})) ideas.push({team,idea});
    }
    ideas.sort((a,b) => b.idea.score - a.idea.score);
    const points = team => team.next ? piece.next : piece.average;
    const fit = ideas.length || replacing ? null : selling
      ? wants.map(team => ({gain:module.bestFit(now.slots,{id:piece.id,eligible:piece.eligible,points:points(team)},[team.pieces()])?.gain || 0,team})).filter(row => row.gain).sort((a,b) => b.gain - a.gain)[0] || null
      : {team:holder,gain:null};
    entries.push({...target,item,mine,leagueId:String(item.league.league_id),league:item.league.name || "Unnamed league",closed:season.closed,goal,next:season.next(mine.rosterId),
      name:target.pick ? target.id : target.player.name,value:piece.points,ideas:ideas.slice(0,module.IDEAS),fit,
      builders:wants.length,ownFirst:me.pieces().pieces.some(own => own.key === `pick:${NEXT_SEASON}:1:${mine.rosterId}`)});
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

const targetSectionOf = kind => TARGET_SECTIONS.sell.kinds.includes(kind) ? TARGET_SECTIONS.sell : TARGET_SECTIONS.buy;
const targetReason = row => globalThis.SCCTradeTargets.reason(row.leagues[0],Number(SEASON),row.leagues[0].facts ? injuryPriceBefore(row.id) : null);

// What a piece usually does from now on: a season of market_calendar.js, or null.
const pieceSeason = ({id,position,age}) => globalThis.SCCMarketCalendar.of({position,age,
  first:position === "PICK" && / R1\b/.test(id),second:position === "PICK" && / R2\b/.test(id),
  rookie:position !== "PICK" && playerDatabase?.[id]?.years_exp === 0},new Date());

// One line on the time of year, only when something usually moves. up: gains, losses or both.
function appendSeasonNote(host, up = null) {
  const module = globalThis.SCCMarketCalendar, list = module.on(new Date()).filter(season => up === null || season.up === up);
  if (list.length) append(host,"p",`Time of year: ${list.map(module.words).join("; ")} (against other players, last four years).`,"partner-note market-season");
}

// {ready, waiting, rows: {kind: [...]}} from what is known now.
function targetRows() {
  const leagues = tradeSuggestionLeagues(), saved = leagues.map(savedTargets), entries = saved.flatMap(list => list || []);
  const rows = Object.fromEntries(TARGET_KINDS.map(kind => [kind,globalThis.SCCTradeTargets.rows(entries.filter(entry => entry.kind === kind))]));
  // Leagues without an outlook or market values have an empty list; say so.
  const states = leagues.map(item => tradeSuggestion(item)), without = status => states.filter(known => !known.mine && known.status === status).length;
  return {leagues,waiting:saved.filter(list => list === null).length,failed:without("failed"),none:without("none"),rows};
}

function paintTargetSummaries({leagues,waiting,failed,none,rows} = targetRows()) {
  for (const {id,kinds} of Object.values(TARGET_SECTIONS)) {
    const list = kinds.flatMap(kind => rows[kind]), names = new Set(list.map(row => row.id)).size;
    const fair = new Set(list.filter(row => row.trades).map(row => row.id)).size;
    text(`${id}Summary`,waiting + failed + none >= leagues.length ? id === "sellNow" ? "Players to move, by each team's goal" : "Players to go after, by each team's goal"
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
  const {item,next} = entry, row = append(host,"li","","target-idea");
  append(row,"h5",tradeTeamName(item,team.row.rosterId));
  appendTradeTeam(row,item,team.shown,{next:team.next,racing:team.racing});
  appendTradeReasons(row,team.shown,teamOutlook(item).outlook.teams.length);
  appendTradeIdea(append(row,"ul","","partner-ideas"),item,team.shown,idea,index,next,team.next,origin);
  // What fewer points now are good for.
  if (entry.kind === "hurt" && !next && idea.lineup <= -1) append(row,"p",entry.ownFirst ? `Scoring less now also helps your own ${NEXT_SEASON} 1st.`
    : `Your own ${NEXT_SEASON} 1st is gone, so scoring less now brings you nothing.`,"partner-note");
}

function appendTargetLeague(host, row, entry, origin, draw) {
  const box = append(host,"section","","target-league"), title = append(box,"h4","","league-name-row");
  prependLeagueTypeIcon(title,entry.leagueId);
  appendLeagueNameLabel(title,entry.league);
  appendTradeTeam(box,entry.item,entry.mine,{next:entry.next,who:"You"});
  if (entry.kind === "replace") append(box,"p",targetLoss(entry),"partner-note");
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

const targetLoss = ({loss}) => loss === null ? "He has played under three games, so what he adds is not known." : `Your lineup scores ${tradeNumberOne(loss)} points a week less without him.`;
const tradeNumberOne = n => n.toLocaleString("en-US",{minimumFractionDigits:1,maximumFractionDigits:1});

// Leagues without a fair trade, one line each: who to talk to anyway.
function appendTargetRest(host, row, kind, list) {
  const key = `${kind}:${row.id}:rest`, box = append(host,"details","","partner-more");
  box.open = targetState.more.has(key);
  box.addEventListener("toggle",() => targetState.more[box.open ? "add" : "delete"](key));
  append(box,"summary",`No fair trade found in ${plural(list.length,"league")}`).dataset.focus = `target-more-${key}`;
  const lines = append(box,"ul","","partner-ideas");
  for (const entry of list) {
    const {item,league,closed,fit,next} = entry, line = append(lines,"li","","target-rest"), who = fit && tradeTeamName(item,fit.team.row.rosterId);
    append(line,"strong",league);
    if (kind === "replace") {
      append(line,"span",`${targetLoss(entry)} ${!entry.player.hurt ? "He is no piece to build with: too old or too little value. Trade Suggestions finds other ways to get points."
        : entry.builders ? "No building team has a fair trade for him." : "No other team here is building."}`);
      continue;
    }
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
  if (row.fresh && first.facts) {
    name.append(" ");
    append(name,"span","New","injury-new");
  }
  append(name,"span",` ${player ? `${player.position} · ${player.age ? `${Math.floor(Number(player.age))} · ` : ""}` : "Pick · "}value ${tradeNumber(row.value)}`,"target-facts");
  append(label,"small",targetReason(row));
  const fair = row.leagues.filter(entry => entry.ideas.length), count = append(toggle,"span","",`suggest-count${fair.length ? " has-trades" : ""}`);
  append(count,"strong",String(fair.length));
  append(count,"small",`of ${plural(row.leagues.length,"league")}`);
  toggle.setAttribute("aria-label",`${row.name}${row.fresh && first.facts ? ", new on IR" : ""}, ${targetReason(row)} Fair trades in ${fair.length} of ${plural(row.leagues.length,"league")}`);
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
  const hurt = leagues.some(item => tradeSuggestion(item).goal !== "build" && injuryTrades(item)) ? " No starter of your win now teams has a long injury." : "";
  if (kind === "sell") return `${builds ? "No fading starters on your building teams right now." : "None of your teams is building. You can change a team's goal in Trade Suggestions."}${hurt}`;
  return !builds && !wins ? "No team to buy for." : "Nobody to go after right now.";
}

// "2027", or "2028 and later" for teams that build: the seasons these rows are for.
function targetYears(rows, kind) {
  const years = rows.flatMap(row => row.leagues.map(entry => globalThis.SCCTradePartners.goalYears(["win","replace"].includes(kind) ? "now" : "build",goalSeason(entry.next))));
  return `${[...new Set(years)].sort().join(" + ")}${["win","replace"].includes(kind) ? "" : " and later"}`;
}

// The name of each list, and a line on what it is for.
const TARGET_WORDS = {
  replace:years => [`Your injured starters (win now teams, ${years})`,"You need the points now; a team that builds can wait for him. His price usually falls about 3% in the first days and 13% within four weeks, so ask early."],
  sell:years => [`Fading players (${years})`,`Players scoring now who will be past their prime when your team is ready (${years}). Leagues that can trade come first.`],
  hurt:years => [`Long injuries, still in their prime (building teams, ${years})`,"On IR means at least 4 games out, usually about 7; 4 in 10 play again the same season. Prices usually fall for about four weeks. He costs you points now, not later."],
  build:years => [`For your building teams (${years})`,"Players and picks with a future who won't win you games now, so your own pick stays high."],
  win:years => [`For your win now teams (${years})`,"Scorers past or leaving their prime, on teams that aren't set on winning now."]
};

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
    if (!kinds.length) return says(targetsEmpty(section === TARGET_SECTIONS.sell ? "sell" : "build",leagues));
    // The prices before an injury come with the value history; the rows don't wait for it.
    if (kinds.some(kind => ["hurt","replace"].includes(kind)) && !marketFiles.history.status) void loadValueHistory().then(() => drawTargetSection(section));
    for (const kind of kinds) {
      const [title,note] = TARGET_WORDS[kind](targetYears(rows[kind],kind));
      // Fading players alone need no name.
      if (kind !== "sell" || kinds.length > 1) append(body,"h3",title,"target-heading");
      append(body,"p",note,"partner-note");
      const list = append(body,"ul","","suggest-list"), shown = targetState.shown[kind] || TARGETS_SHOWN;
      for (const row of rows[kind].slice(0,shown)) drawTargetRow(list,row,kind,draw);
      const left = rows[kind].length - shown;
      if (left > 0) tradeButton(body,`Show ${Math.min(left,TARGETS_SHOWN)} more of ${rows[kind].length}`,`target-show-${kind}`,"rankings-more",() => {
        targetState.shown[kind] = shown + TARGETS_SHOWN;
        draw();
      });
    }
    append(body,"p","Every trade is fair by market value and helps both teams by their goal. Depth is how well the bench covers a missing starter, from 0 to 100. A manager may still see it differently.","partner-note");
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
  globalThis.renderInjuryNews?.();
}

// Back from the calculator, to the trade that was opened.
function openTradeTarget(section, key, focus) {
  targetState.open.add(key);
  globalThis.SCCNav.openSection(`${section.id}Section`);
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
