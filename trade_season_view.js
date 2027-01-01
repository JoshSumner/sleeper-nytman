"use strict";

// Season impact (TRADE-SEASON.1): the box under a league trade in the calculator. Before
// and during the regular season it plays the season with and without the trade; otherwise,
// and below that, it compares Team Outlook for the next two seasons, and estimates the
// spot of the 1st after the next one. Worked out only while the box
// is open. Loads after season_forecast_view.js; the moving is in trade_season.js.

const tradeSources = new WeakMap();   // item -> {season, why, entry}, see tradeSeasonSource()
const tradeReplays = new WeakMap();   // season read for the forecast, or outlook -> {key, result}

// A forecast says something while the league still plays for its playoff spots and can trade.
function tradeForecasts(item) {
  const season = tradeSeason(item);
  return !globalThis.SCCSeasonForecast.unsupported(item.league) && (season.ahead || tradeInSeason(item) && !season.closed && !season.over);
}

// entry: the league's forecast, or null with the reason why there is none.
async function tradeSeasonSource(item) {
  const season = tradeSeason(item), module = globalThis.SCCSeasonForecast, year = item.league.season;
  const without = why => ({season,why,entry:null});
  if (!tradeForecasts(item)) return without(season.closed && tradeInSeason(item) ? `This league can’t trade any more in ${year}, so this is about ${NEXT_SEASON} and ${NEXT_SEASON + 1}.`
    : module.unsupported(item.league) ? "There is no season forecast for this league."
    : `The ${SEASON} regular season is over, so this is about ${NEXT_SEASON} and ${NEXT_SEASON + 1}.`);
  const failed = "The season forecast is unavailable right now.";
  try {
    if (!module.validProjections(await loadSeasonProjections(year))) return without(`Playoff chances start when Sleeper posts ${year} projections.`);
  } catch { return {...without(failed),failed:true}; }
  // Drawn first once the coming week is worked out, and again at the end.
  await new Promise(resolve => {
    loadSeasonForecast(item,resolve);
    if (seasonForecasts.get(item).complete || seasonForecasts.get(item).status === "ready") resolve();
  });
  const entry = seasonForecasts.get(item);
  if (entry.status === "failed") return {...without(failed),failed:true};
  if (entry.status !== "ready" || entry.waiting) return without("There is no season forecast for this league yet.");
  if (entry.season.played === entry.season.games) return without(`The ${year} regular season is over, so this is about ${NEXT_SEASON} and ${NEXT_SEASON + 1}.`);
  return {season,why:"",entry};
}

// The same question again, for example after a score update, is not worked out again.
function tradeReplay(source, key, work) {
  const saved = tradeReplays.get(source);
  if (saved?.key === key) return saved.result;
  const result = work();
  tradeReplays.set(source,{key,result});
  return result;
}

// Next season before it has projections, by today's rosters: for the spot of the 1st after it.
// One per outlook. Null when the forecast itself is about that season, or can't be made.
const tradeEarlySeasons = new WeakMap();
function tradeEarlySeason(item, entry, outlook) {
  if (Number(entry?.league.season) === NEXT_SEASON) return null;
  if (!tradeEarlySeasons.has(outlook)) {
    const points = new Map(outlook.teams.flatMap(team => team.players).map(player => [player.id,player.points]));
    tradeEarlySeasons.set(outlook,globalThis.SCCSeasonForecast.early({
      league:item.league, rosters:item.rosters, points:id => points.get(String(id)) ?? null,
      player:id => playerInfo(id).eligible, rule:globalThis.SCCSeasonForecast.lastSpot({league:item.league,rosters:item.rosters,winners:item.playoff?.winners})
    }));
  }
  const season = tradeEarlySeasons.get(outlook);
  return season.error ? null : season;
}

// {before, after} for each: forecast (this season), early (next season's 1st), outlook and
// later (Team Outlook for the next two seasons); null without one.
function tradeSeasonResult(item, source, teams, sends) {
  const module = globalThis.SCCTradeSeason, key = JSON.stringify([teams,sends.map(list => list.map(entry => entry.key))]);
  const players = sends.map(list => list.filter(entry => entry.position !== "PICK").map(entry => entry.id));
  const picks = sends.map(list => list.filter(entry => entry.position === "PICK").map(entry => entry.key));
  const {entry} = source, {outlook} = nextTeamOutlook(item), {forecast} = globalThis.SCCSeasonForecast;
  const play = (season,week,before) => ({before,after:tradeReplay(season,key,() => forecast(season,week,
    {players:module.rostersAfter(season.ids,season.rosterAt(week),teams,players)}))});
  const rate = before => before && {before,after:tradeReplay(before,key,() => globalThis.SCCTeamOutlook.evaluate({
    league:item.league,wire:before.wire,teams:module.outlookAfter(before.teams,teams,players,picks)}))};
  const early = outlook && tradeEarlySeason(item,entry,outlook);
  if (early) early.before ??= forecast(early,0);
  return {
    picks, forecast:entry ? play(entry.season,entry.season.played,entry.weeks[entry.season.played]) : null,
    early:early ? play(early,0,early.before) : null, outlook:rate(outlook), later:rate(outlook && laterTeamOutlook(item))
  };
}

// One line of the table: for each team the value before and after. way: better or worse.
function appendSeasonLine(table, label, cells, under) {
  if (cells.some(cell => !cell)) return;
  const row = append(table,"tr");
  const head = append(row,"th",label);
  head.scope = "row";
  if (under) append(head,"small",under);
  for (const {before,after,way,same = before === after,says = "no change",note} of cells) {
    const cell = append(row,"td");
    append(cell,"span",same ? before : `${before} → ${after}`,same ? "" : way > 0 ? "trade-up" : way < 0 ? "trade-down" : "");
    if (same) {
      cell.append(" ");
      append(cell,"small",says);
    }
    if (note) cell.append(" ");
    if (note) append(cell,"small",note,"trade-season-note");
  }
}

function appendSeasonTable(host, item, source, {forecast,early,outlook,later,picks}, teams) {
  const module = globalThis.SCCTradeSeason, mine = Number(item.myRoster.roster_id), name = id => id === mine ? "You" : tradeTeamName(item,id);
  const table = append(host,"table","","trade-season-table"), head = append(append(table,"thead"),"tr");
  append(head,"td");
  for (const id of teams) append(head,"th",name(id)).scope = "col";
  // The lines of one season under its name.
  let body = null, year = null;
  const about = season => {
    if (season === year) return;
    year = season;
    body = append(table,"tbody");
    const title = append(append(body,"tr","","trade-season-year"),"th",`${season} season`);
    title.colSpan = 3;
    title.scope = "rowgroup";
  };
  const line = (label,{before,after},draw,under) => appendSeasonLine(body,label,teams.map(id => {
    const [was,now] = [before,after].map(at => at?.teams.find(team => team.rosterId === id));
    return was && now ? draw(was,now,id) : null;
  }),under);
  // The team's own 1st after that season, and who has it. An earlier pick is good for
  // whoever that is, so it has no color.
  const known = tradePicks(item), {slotLabel} = globalThis.SCCPortfolioPicks;
  const pickLine = (draft,result,under) => {
    if (!portfolioHasPicks(item) || known?.status !== "ready") return;
    line(`${draft} 1st`,result,(was,now,id) => {
      const sold = known.traded.find(row => String(row.season) === String(draft) && Number(row.round) === 1 && Number(row.roster_id) === id);
      const owner = Number(sold?.owner_id ?? id), to = module.ownerAfter(`pick:${draft}:1:${id}`,owner,teams,picks);
      return {before:slotLabel(1,Math.round(was.slot)),after:slotLabel(1,Math.round(now.slot)),way:0,
        note:to === id ? "" : `${to === owner ? "belongs" : "goes"} to ${to === mine ? "you" : name(to)}`};
    },under);
  };
  if (forecast) {
    const {percent} = globalThis.SCCSeasonForecast, {games} = forecast.before;
    const record = team => { const wins = Math.round(team.wins); return `${wins}-${games - wins}`; };
    about(Number(source.entry.league.season));
    line("Playoffs",forecast,(was,now) => {
      const way = module.chanceShift(was.chance,now.chance);
      return {before:percent(was.chance,true),after:percent(now.chance,true),way,same:!way,says:"about the same"};
    });
    line("Record",forecast,(was,now) => ({before:record(was),after:record(now),way:module.shift(was.wins,now.wins)}));
    line("Place",forecast,(was,now) => ({before:ordinal(was.place),after:ordinal(now.place),way:module.shift(was.place,now.place,true)}));
    pickLine(year + 1,forecast);
  }
  for (const [season,result] of [[NEXT_SEASON,outlook],[NEXT_SEASON + 1,later]]) {
    if (!result?.after) continue;
    about(season);
    if (result.before.scored) line("Score",result,(was,now) => {
      const way = module.chanceShift(was.score,now.score,module.SAME_SCORE);
      return {before:String(was.score),after:String(now.score),way,same:!way,says:was.score === now.score ? "no change" : "about the same"};
    });
    line("Rank",result,(was,now) => ({before:ordinal(was.rank),after:ordinal(now.rank),way:module.shift(was.rank,now.rank,true)}),`of ${result.before.teams.length}`);
    if (season === NEXT_SEASON && early) pickLine(season + 1,early,"estimate");
  }
  if (!body) table.remove();
  return Boolean(body);
}

function paintTradeSeason(body, item, source, teams, sends) {
  const result = tradeSeasonResult(item,source,teams,sends), {forecast,early,outlook} = result;
  const note = words => append(body,"p",words,"rankings-none");
  body.replaceChildren();
  append(body,"p",source.entry ? `The rest of the ${source.entry.league.season} season, ${forecastWhen(source.entry.season.played)}, played ${globalThis.SCCSeasonForecast.RUNS.toLocaleString("en-US")} times with and without this trade.` : source.why);
  if (!appendSeasonTable(body,item,source,result,teams)) append(body,"p","Team Outlook has too little to compare these teams.");
  if (forecast) note("Any forecast can be well off for a single team, so take small changes lightly.");
  if (outlook?.after) note(`Score and rank: Team Outlook${outlook.before.scored ? ", where 50 is an average team in this league" : ""}, by today’s rosters with points lowered by age. ${outlook.before.scored ? "Traded picks count; rookies" : "Rookies"} you draft are not in it, so ${NEXT_SEASON + 1} is a rough look.`);
  if (early && portfolioHasPicks(item)) note(`${NEXT_SEASON + 1} 1st: where it would land by these lineups. In past leagues such an estimate was 2 to 3 spots off on average.`);
}

function appendTradeSeason(host, item, sends) {
  const box = append(host,"details","","trade-box trade-season"), summary = append(box,"summary"), body = append(box,"div"), teams = [...tradeState.teams];
  summary.dataset.focus = "trade-season";
  append(summary,"strong","Season impact, both teams");
  append(summary,"small",tradeForecasts(item) && !tradeSeason(item).ahead ? "Playoff chance, record, place and next 1st" : `${NEXT_SEASON} and ${NEXT_SEASON + 1}: score, rank and next 1st`);
  let running = false;
  const fill = async () => {
    if (running || body.childElementCount && !tradeSources.get(item)?.failed) return;
    running = true;
    const known = tradeSources.get(item);
    body.replaceChildren();
    append(body,"p","Working out the season…").setAttribute("role","status");
    try {
      const source = known?.season === tradeSeason(item) && !known.failed ? known : await tradeSeasonSource(item);
      tradeSources.set(item,source);
      await Promise.all([loadPickHistory(),loadOutlookWeeks(),portfolioHasPicks(item) ? loadPortfolioPicks(item) : null].map(load => Promise.resolve(load).catch(() => null)));
      // Lets the box open before the work starts.
      await new Promise(resolve => setTimeout(resolve,0));
      if (box.isConnected) paintTradeSeason(body,item,source,teams,sends);
    } catch (error) {
      console.warn("Season impact unavailable",error);
      if (box.isConnected) {
        body.replaceChildren();
        append(body,"p","This could not be worked out right now.");
      }
    }
    running = false;
  };
  box.addEventListener("toggle",() => {
    tradeState.seasonOpen = box.open;
    if (box.open) void fill();
  });
  box.open = tradeState.seasonOpen;
}

// ---- The calculator as a row of Trade Desk ----

function openTradeCalculator() {
  tradeSuggestions.from = null;
  Object.assign(tradeState,{fromDesk:true,picker:null});
  setPlayersPrefs({view:"trade"});
  globalThis.SCCNav.selectTab("players",{smooth:false});
  renderPlayers();
  $("exposureSection")?.scrollIntoView({block:"start"});
  $("tradeView").querySelector('[data-focus="trade-desk"]')?.focus({preventScroll:true});
}

function appendTradeDeskLink(host) {
  tradeButton(host,"‹ Back to Trade Desk","trade-desk","suggest-link",() => {
    tradeState.fromDesk = false;
    renderTradeView();
    globalThis.SCCNav.openSection("tradeDeskSection");
    $("tradeDeskSection").open = true;
    $("tradeCalculatorRow").scrollIntoView({block:"center"});
    $("tradeCalculatorRow").focus({preventScroll:true});
  });
}

$("tradeCalculatorRow").addEventListener("click",openTradeCalculator);
