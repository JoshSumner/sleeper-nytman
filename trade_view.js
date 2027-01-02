"use strict";

// TRADE.1: the Trade view on the Players tab. The math is in
// trade_calculator.js; this file holds the choices and draws them. It runs after
// app.js and uses its loaded leagues, players, picks and market values.
// Read-only: nothing is sent to Sleeper.

const TRADE_MODE_KEY = "scc_trade_mode_v1";
const TRADE_PICKER_SHOWN = 8;

// Sides hold what each of the two teams sends.
// entry: {key, id (market asset id), name, meta}
const tradeState = {
  mode:"", leagueId:"", teams:[null,null],
  league:[[],[]], custom:[[],[]],
  picker:null, query:"", impactOpen:false, seasonOpen:false, fromDesk:false, counter:null, idea:"", note:""
};
let tradePainted = null, tradeSequence = 0;
const tradePicksAwaited = new Set();

function resetTradeView() {
  Object.assign(tradeState,{leagueId:"",teams:[null,null],league:[[],[]],custom:[[],[]],
    picker:null,query:"",impactOpen:false,seasonOpen:false,fromDesk:false,counter:null,idea:"",note:""});
  tradePainted = null;
  tradePicksAwaited.clear();
  $("tradeView")?.replaceChildren();
  text("tradeAnnounce","");
}

// Market values are dynasty values, so league trades are dynasty leagues only.
function tradeLeagues() {
  if (!loadedUsername) return [];
  return leagueData.filter(item => item?.myRoster && !item.failed && leagueType(item.league) === "Dynasty");
}

function tradeLeague() {
  const leagues = tradeLeagues();
  return leagues.find(item => String(item.league.league_id) === tradeState.leagueId) || leagues[0] || null;
}

function tradeMode() {
  if (!tradeState.mode) tradeState.mode = savedChoice(TRADE_MODE_KEY,value => ["league","custom"].includes(value),"");
  return tradeState.mode || (tradeLeagues().length ? "league" : "custom");
}

// Keep the chosen league and teams real: the trade is cleared when they change.
function syncTradeTeams(item) {
  const id = String(item.league.league_id);
  if (tradeState.leagueId !== id) Object.assign(tradeState,{leagueId:id,teams:[null,null],league:[[],[]],picker:null,query:""});
  const rosterIds = item.rosters.map(roster => Number(roster.roster_id));
  if (!rosterIds.includes(tradeState.teams[0])) tradeState.teams[0] = Number(item.myRoster.roster_id);
  if (!rosterIds.includes(tradeState.teams[1]) || tradeState.teams[1] === tradeState.teams[0]) {
    tradeState.teams[1] = rosterIds.find(rosterId => rosterId !== tradeState.teams[0]) ?? null;
    tradeState.league = [[],[]];
  }
}

// Before the playoffs a lineup is today's healthy one; after, full strength.
function tradeInSeason(item) {
  const playoffs = Number(item.league.settings?.playoff_week_start);
  return !leagueAhead(item.league) && Number.isInteger(currentNFLWeek) && (!(playoffs > 0) || currentNFLWeek < playoffs);
}

// Which season a trade is for. A team goes by this one only while its league can
// trade and it can still win the title; otherwise by the next. When the bracket
// can't tell, nobody is called out. A renewed league is all about the next.
const NEXT_SEASON = Number(SEASON) + 1;
const tradeSeasons = new WeakMap();   // item -> {inputs, season}
function tradeSeason(item) {
  const inputs = [currentNFLWeek,item.playoff,item.rosters,item.league], saved = tradeSeasons.get(item);
  if (saved?.inputs.every((input,i) => input === inputs[i])) return saved.season;
  const closed = leagueTrading(item.league).state === "closed", ahead = leagueAhead(item.league);
  const over = item.league.status === "complete", out = new Set(), racing = new Set();
  if (!ahead) for (const roster of item.rosters) {
    const {status,titleAlive} = globalThis.SCCPlayoffStatus.classify({
      league:item.league, rosters:item.rosters, myRoster:roster,
      winners:item.playoff?.resolvedWinners || item.playoff?.winners, losers:item.playoff?.losers,
      bracketError:!item.playoff || item.playoff.error, week:currentNFLWeek
    });
    const id = Number(roster.roster_id);
    if (titleAlive) racing.add(id);
    else if (["championship","consolation","eliminated"].includes(status)) out.add(id);
  }
  const season = {closed, over, ahead, next:id => ahead || closed || over || out.has(id), racing:id => !closed && !over && racing.has(id)};
  season.key = item.rosters.map(roster => Number(roster.roster_id)).map(id => season.next(id) ? "n" : season.racing(id) ? "r" : "-").join("");
  tradeSeasons.set(item,{inputs,season});
  return season;
}

function tradeRoster(item, rosterId) {
  return item.rosters.find(roster => Number(roster.roster_id) === rosterId);
}

function tradePicks(item) {
  return portfolioPicksCache.get(String(item.league.league_id)) || null;
}

// Picks, drafts and team names come with Portfolio Summary's loader.
function awaitTradePicks(item) {
  const id = String(item.league.league_id);
  if (tradePicks(item)?.status === "ready" || tradePicks(item)?.status === "failed" || tradePicksAwaited.has(id)) return;
  tradePicksAwaited.add(id);
  void loadPortfolioPicks(item).then(() => { tradePicksAwaited.delete(id); renderPlayers(); });
}

function tradeTeamName(item, rosterId) {
  if (rosterId === Number(item.myRoster.roster_id)) return "My team";
  const users = tradePicks(item)?.users || [];
  return portfolioUsernames(item,users).get(rosterId) || `Team ${rosterId}`;
}

// ---- What can be traded ----

function tradePlayer(id, market) {
  const info = playerInfo(id), priced = market?.byId.get(id);
  const position = String(priced?.position || globalThis.SCCPlayerRankings.listPosition(info)).toUpperCase();
  const team = info.team || priced?.team || "";
  return {
    key:id, id, position, name:priced?.name || info.name || `Player ${id}`,
    meta:[team || "No team",priced ? `${position}${priced.positionRank} in market` : "No market value"].join(" · ")
  };
}

// The price of a pick whose slot is its name; null to go by its round.
function tradePickPrice(pick, teams, market) {
  if (!pick.named || !market || marketFiles.picks.status !== "ready") return null;
  const {season,prices} = pickMarket(market.rows,market.period);
  return prices && globalThis.SCCTeamOutlook.pickPoints(pick,teams,{season,points:prices},null);
}

// Every player and pick one team in the league can send.
function tradeTeamAssets(item, rosterId, market) {
  const roster = tradeRoster(item,rosterId);
  const assets = [...new Set((roster?.players || []).map(String))].map(id => tradePlayer(id,market));
  const entry = tradePicks(item);
  if (entry?.status === "ready") {
    const module = globalThis.SCCTrade;
    const rows = module.rosterPicks({
      league:item.league, rosters:item.rosters, winners:item.playoff?.winners, previous:lastResults(item), order:ownDraftOrder(item),
      traded:entry.traded, drafts:entry.drafts, rosterId, usernames:portfolioUsernames(item,entry.users)
    });
    for (const pick of rows) {
      const {id,tier} = module.pickAsset(pick,item.rosters.length,market?.byId);
      const price = tradePickPrice(pick,item.rosters.length,market);
      const where = pick.text && !pick.named ? `${pick.estimated ? "est. " : ""}${pick.text}` : "";
      assets.push({
        key:`pick:${pick.season}:${pick.round}:${pick.originalRosterId}`, id, position:"PICK",
        name:globalThis.SCCPortfolioPicks.pickName(pick), where, price,
        meta:[pick.from ? `from ${pick.from}` : "Own pick",where,
          price == null && tier && id.endsWith(tier) ? `priced as ${tier}` : ""].filter(Boolean).join(" · ")
      });
    }
  }
  return assets;
}

function tradeAllAssets(market) {
  return (market?.rows || []).map(row => row.position === "PICK"
    ? {key:row.id,id:row.id,position:"PICK",name:row.name,meta:"Draft pick"}
    : tradePlayer(row.id,market));
}

function priced(entry, market) {
  const row = market?.byId.get(entry.id);
  if (entry.price != null) return {...entry,value:entry.price,points:marketPoints(entry.price),overall:1 + market.rows.filter(other => other.value > entry.price).length};
  return {...entry,value:row ? row.value : null,points:row ? row.points : null,overall:row ? row.overall : Infinity};
}

function byTradeValue(a, b) {
  return (b.value ?? -1) - (a.value ?? -1) || a.name.localeCompare(b.name);
}

// ---- Changing the trade ----

function changeTrade(change) {
  tradeState.note = "";
  change();
  renderPlayers();
}

function tradeSides() {
  return tradeState[tradeMode()];
}

// Which pieces are on which side, whatever their order.
const tradeSideKeys = sides => JSON.stringify(sides.map(list => list.map(entry => entry.key).sort()));

function addTradeEntry(side, entry) {
  const sides = tradeSides();
  // A custom trade may name the same kind of pick twice.
  const key = entry.position === "PICK" && tradeMode() === "custom" ? `${entry.id}#${++tradeSequence}` : entry.key;
  if (sides.flat().some(item => item.key === key)) return;
  sides[side] = [...sides[side],{...entry,key}];
}

// "You send" and "You get" on a player card. Uses the league trade when he is
// on the right roster, and a custom trade otherwise.
function addToTrade(assetId, side) {
  const market = currentMarket();
  const has = roster => (roster?.players || []).map(String).includes(assetId);
  let target = null;
  if (market?.byId.get(assetId)?.position !== "PICK") {
    const leagues = tradeLeagues();
    const chosen = tradeLeague();
    for (const item of chosen ? [chosen,...leagues.filter(other => other !== chosen)] : []) {
      const mine = Number(item.myRoster.roster_id);
      const roster = side === 0 ? (has(item.myRoster) ? item.myRoster : null)
        : item.rosters.find(other => Number(other.roster_id) !== mine && has(other));
      if (roster) { target = {item,mine,rosterId:Number(roster.roster_id)}; break; }
    }
  }
  tradeState.note = "";
  tradeState.picker = null;
  if (target && tradeMode() === "league") {
    const {item,mine,rosterId} = target;
    syncTradeTeams(item);
    // My team is Team 1; getting a player also sets whose he is.
    if (tradeState.teams[0] !== mine || (side === 1 && tradeState.teams[1] !== rosterId)) {
      tradeState.teams = [mine,side === 1 ? rosterId : tradeState.teams[1] === mine ? tradeState.teams[0] : tradeState.teams[1]];
      tradeState.league = [[],[]];
      syncTradeTeams(item);
    }
    addTradeEntry(side,tradePlayer(assetId,market));
    awaitTradePicks(item);
  } else {
    if (tradeMode() === "league") tradeState.note = "Added to a custom trade: no league roster fits this side.";
    tradeState.mode = "custom";
    saveChoice(TRADE_MODE_KEY,"custom");
    addTradeEntry(side,market?.byId.get(assetId)?.position === "PICK"
      ? {key:assetId,id:assetId,position:"PICK",name:market.byId.get(assetId).name,meta:"Draft pick"}
      : tradePlayer(assetId,market));
  }
  setPlayersPrefs({view:"trade"});
  renderPlayers();
  $("exposureSection")?.scrollIntoView({block:"start"});
}

// ---- Drawing ----

function tradeButton(host, label, focus, className, change) {
  const button = append(host,"button",label,className);
  button.type = "button";
  button.dataset.focus = focus;
  button.addEventListener("click",change);
  return button;
}

function tradeNumber(value) {
  return value === null ? "–" : Math.round(value).toLocaleString("en-US");
}

// Points above waiver level; a dash when he has no market value.
function tradePoints(entry) {
  return entry.points === null || entry.points === undefined ? "–" : marketPointsText(entry.points);
}

function tradeCount(points) {
  return `${tradeNumber(points)} ${Math.round(points) === 1 ? "point" : "points"}`;
}

function appendTradePosition(host, position) {
  const name = position === "PICK" ? "Pick" : position || "?";
  const style = position === "PICK" ? "k" : ["QB","RB","WR","TE","K","DEF"].includes(position) ? position.toLowerCase() : "";
  append(host,"span",name,`exposure-position trade-position${style ? ` pos-${style}` : ""}`);
}

function appendTradeSelect(host, label, focus, options, value, change) {
  const wrap = append(host,"label","","trade-field");
  append(wrap,"span",label);
  const select = append(wrap,"select");
  select.dataset.focus = focus;
  select.setAttribute("aria-label",label);
  for (const [id,name] of options) {
    const option = append(select,"option",name);
    option.value = String(id);
  }
  select.value = String(value);
  select.addEventListener("change",() => changeTrade(() => change(select.value)));
  return select;
}

function appendTradeLeague(host, item) {
  const box = append(host,"div","","trade-box trade-setup");
  const leagues = tradeLeagues();
  appendTradeSelect(box,"League","trade-league",
    leagues.map(other => [other.league.league_id,other.league.name || "Unnamed league"]),
    item.league.league_id,value => syncTradeTeams(leagues.find(other => String(other.league.league_id) === value)));
  const teams = append(box,"div","","trade-teams");
  const names = item.rosters.map(roster => Number(roster.roster_id))
    .map(rosterId => [rosterId,tradeTeamName(item,rosterId)])
    .sort((a, b) => Number(b[1] === "My team") - Number(a[1] === "My team") || a[1].localeCompare(b[1]));
  for (const side of [0,1]) {
    appendTradeSelect(teams,`Team ${side + 1}`,`trade-team-${side}`,names,tradeState.teams[side],value => {
      const rosterId = Number(value);
      if (rosterId === tradeState.teams[1 - side]) tradeState.teams[1 - side] = tradeState.teams[side];
      tradeState.teams[side] = rosterId;
      tradeState.league = [[],[]];
      tradeState.picker = null;
    });
  }
  const trade = leagueTrading(item.league);
  if (trade.state === "closed") append(box,"p",`${trade.label}. This league cannot trade right now.`,"trade-warning");
  const slots = (item.league.roster_positions || []).map(slot => String(slot).toUpperCase());
  const superflex = slots.includes("SUPER_FLEX") || slots.filter(slot => slot === "QB").length > 1;
  const premium = Number(item.league.scoring_settings?.bonus_rec_te) > 0;
  if (!superflex || !premium) {
    const missing = [superflex ? "" : "superflex",premium ? "" : "TE premium"].filter(Boolean).join(" or ");
    append(box,"p",`Values come from superflex TE premium leagues. This league has no ${missing}, so ` +
      `${[superflex ? "" : "QB",premium ? "" : "TE"].filter(Boolean).join(" and ")} values run high here.`,"trade-warning");
  }
  const entry = tradePicks(item);
  if (entry?.status !== "ready") {
    append(box,"p",entry?.status === "failed" ? "Draft picks and team names did not load." : "Loading draft picks and team names…","rankings-none");
    if (entry?.status === "failed") {
      tradeButton(box,"Try again","trade-picks-retry","rankings-more",() => changeTrade(() => {
        portfolioPicksCache.delete(String(item.league.league_id));
      }));
    }
  }
}

function appendTradePicker(card, side, pool) {
  const box = append(card,"div","","trade-picker");
  const input = append(box,"input");
  input.type = "search";
  input.value = tradeState.query;
  input.placeholder = tradeMode() === "league" ? "Filter this roster" : "Player, team or pick";
  input.setAttribute("aria-label",`Find a player or pick to add to side ${side + 1}`);
  input.autocomplete = "off";
  input.dataset.focus = `trade-search-${side}`;
  const list = append(box,"ul","","trade-options");
  const fill = () => {
    list.replaceChildren();
    const words = tradeState.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const found = pool.filter(entry => {
      const haystack = `${entry.name} ${entry.position === "PICK" ? "pick" : entry.position} ${entry.meta}`.toLowerCase();
      return words.every(word => haystack.includes(word));
    });
    // A roster is short enough to list; everyone is not.
    const shown = tradeMode() === "league" ? found : found.slice(0,TRADE_PICKER_SHOWN);
    for (const entry of shown) {
      const row = append(list,"li");
      const button = tradeButton(row,"",`trade-add-${entry.key}`,"trade-option",() => changeTrade(() => {
        addTradeEntry(side,entry);
        tradeState.query = "";
      }));
      appendTradePosition(button,entry.position);
      const name = append(button,"span","","trade-name");
      append(name,"span",entry.name);
      append(name,"small",entry.meta);
      append(button,"strong",tradePoints(entry),entry.points === 0 ? "market-waiver" : "");
    }
    if (!shown.length) append(list,"li",words.length ? "Nothing matches." : "Nothing left to add.","rankings-none");
    else if (shown.length < found.length) append(list,"li",`Search to see the other ${found.length - shown.length}.`,"rankings-none");
  };
  input.addEventListener("input",() => { tradeState.query = input.value; fill(); });
  fill();
}

function appendTradeSide(host, side, {title,entries,result,pool}) {
  const card = append(host,"section","","trade-box trade-side");
  card.dataset.tradeSide = String(side);
  card.setAttribute("aria-label",title);
  const head = append(card,"div","","trade-side-head");
  append(head,"h3",title);
  append(head,"strong",entries.length ? tradeNumber(result.total) : "0","trade-total");
  for (const entry of entries) {
    const row = append(card,"div","","trade-asset");
    appendTradePosition(row,entry.position);
    const name = append(row,"span","","trade-name");
    append(name,"span",entry.name);
    append(name,"small",entry.meta);
    append(row,"strong",tradePoints(entry),entry.points === 0 ? "market-waiver" : "");
    const remove = tradeButton(row,"×",`trade-remove-${entry.key}`,"trade-remove",() => changeTrade(() => {
      const sides = tradeSides();
      sides[side] = sides[side].filter(item => item.key !== entry.key);
    }));
    remove.setAttribute("aria-label",`Remove ${entry.name}`);
  }
  const open = tradeState.picker === side;
  const add = tradeButton(card,open ? "Close" : "+ Add player or pick",`trade-picker-${side}`,"trade-add",() => changeTrade(() => {
    tradeState.picker = open ? null : side;
    tradeState.query = "";
  }));
  add.setAttribute("aria-expanded",String(open));
  if (open) appendTradePicker(card,side,pool);
}

// How the two totals come about. The pieces above already have both adjustments.
function appendTradeSums(box, sides, names, config) {
  if (!config.level) return;
  const table = append(box,"table","","trade-sums"), signed = (sign,n) => n ? `${sign}${tradeNumber(n)}` : "0";
  append(table,"caption","What each side sends, added up");
  const row = (label,cells,className = "",tag = "td") => {
    const line = append(append(table,tag === "th" ? "thead" : "tbody"),"tr","",className);
    append(line,"th",label).scope = tag === "th" ? "col" : "row";
    for (const cell of cells) {
      const made = append(line,tag,cell);
      if (tag === "th") made.scope = "col";
    }
  };
  row("Points",names.map(name => name === "you" ? "You" : name),"","th");
  const parts = globalThis.SCCTrade.breakdown(sides), payer = parts.findIndex(part => part.extra);
  row("Value",parts.map(part => tradeNumber(part.base)));
  if (payer >= 0) row("Extra roster spots",parts.map(part => part.extra ? signed("−",part.extra) : ""),"trade-sums-spots");
  row("Star boost",parts.map(part => signed("+",part.boost)),"trade-sums-boost");
  row("Total",parts.map(part => tradeNumber(part.total)),"trade-sums-total");
  const {more} = parts[payer] || {}, who = names[payer];
  append(box,"div",(payer < 0 ? "" : `${who === "you" ? "You send" : `${who} sends`} ${more} more ${more === 1 ? "piece" : "pieces"}, and each extra roster spot costs up to ${tradeNumber(config.level)} points. `) +
    "The boost grows with the value.","trade-sums-note");
}

function appendTradeVerdict(host, result, names, config) {
  const who = result.favors === null ? "" : names[result.favors];
  const uncounted = tradeSides().flat().filter(entry => !currentMarket()?.byId.has(entry.id)).map(entry => entry.name);
  let title = "Add to both sides", body = "Put at least one player or pick on each side.";
  if (result.level === "incomplete") {
    title = "Verdict incomplete";
    body = `${uncounted.join(", ")} ${uncounted.length === 1 ? "has" : "have"} no market value, so this trade cannot be judged.`;
  } else if (result.level === "fair") {
    title = "Fair trade";
    body = result.diff ? `The sides are ${tradeCount(result.diff)} apart.` : "The sides are even.";
  } else if (result.level !== "empty") {
    title = `${result.level === "lopsided" ? "Lopsided toward" : "Leans toward"} ${who}`;
    body = `The edge to ${who} is ${tradeCount(result.diff)}.`;
  }
  const box = append(host,"section",undefined,`trade-box trade-verdict trade-verdict-${result.level}`);
  box.textContent = "";
  box.setAttribute("aria-label","Verdict");
  append(box,"h3",title);
  append(box,"p",body);
  const judged = ["fair","leans","lopsided"].includes(result.level);
  if (judged) {
    const gauge = append(box,"div","","trade-gauge");
    gauge.setAttribute("aria-hidden","true");
    const mark = append(gauge,"span","","trade-gauge-mark");
    // Right of center favors the first team, which sends less.
    const lean = result.favors === 0 ? result.pct : result.favors === 1 ? -result.pct : 0;
    mark.style.left = `${Math.max(2,Math.min(98,50 + lean * 100))}%`;
    const ends = append(box,"div","","trade-gauge-ends");
    ends.setAttribute("aria-hidden","true");
    append(ends,"span",`Favors ${names[1]}`);
    append(ends,"span","Fair");
    append(ends,"span",`Favors ${names[0]}`);
    appendTradeSums(box,result.sides,names,config);
  }
  const announced = result.level === "empty" ? "" : `${title}. ${body}`;
  if ($("tradeAnnounce").textContent !== announced) text("tradeAnnounce",announced);
}

function appendTradeFixes(host, {mode,sends,pools,config,names}) {
  const short = globalThis.SCCTrade.evaluate(sends,config).favors;
  const found = globalThis.SCCTrade.suggestions(sends,short === null ? [] : pools[short],config,
    mode === "league" ? {adds:2,swaps:2} : {adds:3,swaps:0});
  if (!found) return;
  const box = append(host,"section","","trade-box trade-fixes");
  const owner = names[found.short];
  const title = !found.moves.length ? "One or two more pieces cannot even this out."
    : mode === "league" ? `Even it out from ${owner === "you" ? "your" : `${owner}’s`} roster`
    : `${owner} is ${tradeNumber(found.gap)} short. For example:`;
  box.setAttribute("aria-label","Ways to even it out");
  append(box,"h3",title);
  for (const move of found.moves) {
    const row = append(box,"div","","trade-fix");
    const label = append(row,"span","","trade-name");
    const added = item => `${item.name} (${tradePoints(item).toLowerCase()})`;
    append(label,"span",move.drop ? `Swap ${move.drop.name} for ${move.add.name}`
      : move.also ? `Add ${added(move.add)} and ${added(move.also)}` : `Add ${added(move.add)}`);
    append(label,"small",move.diff ? `Gap becomes ${tradeCount(move.diff)}` : "Even trade");
    const apply = tradeButton(row,"Apply",`trade-apply-${move.kind}-${move.add.key}-${move.drop?.key || move.also?.key || ""}`,"trade-apply",() => changeTrade(() => {
      const sides = tradeSides();
      if (move.drop) sides[found.short] = sides[found.short].filter(entry => entry.key !== move.drop.key);
      addTradeEntry(found.short,move.add);
      if (move.also) addTradeEntry(found.short,move.also);
      tradeState.picker = null;
    }));
    apply.setAttribute("aria-label",`Apply: ${label.firstChild.textContent}`);
  }
}

function appendTradeImpact(host, item, sends) {
  const box = append(host,"details","","trade-box trade-impact");
  box.open = tradeState.impactOpen;
  const summary = append(box,"summary");
  summary.dataset.focus = "trade-impact";
  append(summary,"strong","Lineup impact, both teams");
  append(summary,"small","Who starts before and after");
  box.addEventListener("toggle",() => { tradeState.impactOpen = box.open; });
  if (!seasonStats.size) {
    append(box,"p",`${SEASON} points per game are not loaded yet.`,"rankings-none");
    return;
  }
  // The same rules as Trade Suggestions, so both show the same change.
  const season = tradeSeason(item), inSeason = tradeInSeason(item), nexts = tradeState.teams.map(season.next);
  const player = next => id => {
    const points = globalThis.SCCTeamOutlook.pointsPerGame(seasonStats.get(id),item.league.scoring_settings);
    const skill = next && outlookPlayer(id,item.league,new Map(),false);
    return {
      eligible:(playerDatabase?.[id]?.fantasy_positions || [playerDatabase?.[id]?.position]).filter(Boolean),
      points:skill ? globalThis.SCCTeamOutlook.nextSeason(points,skill.position,skill.age) : points
    };
  };
  const hurt = id => inSeason && globalThis.SCCBestBall.isOut(playerInfo(id));
  const names = ids => ids.map(id => playerInfo(id).name || `Player ${id}`).join(", ");
  const players = sends.map(list => list.filter(entry => entry.position !== "PICK").map(entry => entry.id));
  for (const side of [0,1]) {
    const impact = globalThis.SCCTrade.lineupImpact({
      league:item.league, roster:tradeRoster(item,tradeState.teams[side]),
      sends:players[side], gets:players[1 - side], player:player(nexts[side]), out:nexts[side] ? () => false : hurt
    });
    const block = append(box,"div","","trade-impact-team");
    append(block,"h4",`${tradeTeamName(item,tradeState.teams[side])}${nexts[side] ? `, ${NEXT_SEASON}` : ""}`);
    if (!impact) {
      append(block,"p","This lineup could not be worked out.");
      continue;
    }
    // Written by the same function as in Trade Suggestions, so both round alike.
    const shown = tradeSigned(impact.after - impact.before,1), change = {"+":1,"−":-1}[shown[0]] || 0;
    append(block,"p",`${impact.before.toFixed(1)} → ${impact.after.toFixed(1)} points a week ` +
      `(${shown})`,
      change > 0 ? "trade-up" : change < 0 ? "trade-down" : "");
    if (impact.starts.length) append(block,"p",`Moves into the lineup: ${names(impact.starts)}`);
    if (impact.benched.length) append(block,"p",`Leaves the lineup: ${names(impact.benched)}`);
    if (impact.cuts) append(block,"p",`Would need to cut ${impact.cuts} ${impact.cuts === 1 ? "player" : "players"}.`);
    if (impact.unknown.length) append(block,"p",`Under ${globalThis.SCCTeamOutlook.MIN_GAMES} games in ${SEASON}, so not counted: ${names(impact.unknown)}`);
  }
  if (nexts.includes(false)) append(box,"p",`Best lineup by ${SEASON} points per game in this league’s scoring, ${inSeason ? "without players who are out today" : "with everyone healthy"}. Byes are not considered.`,"rankings-none");
  if (nexts.includes(true)) append(box,"p",`${season.ahead || season.over ? `The ${NEXT_SEASON} season is next` : `${NEXT_SEASON} is for a team that ${season.closed ? "can't trade any more this season" : "is out of the title race"}`}: ${SEASON} points per game, lowered by what players of that position and age usually lose by the next season. Rookies you draft are not in it.`,"rankings-none");
}

function drawTrade(host, market, config, mode, item) {
  if (tradeState.fromDesk) appendTradeDeskLink(host);
  const modes = append(host,"div","","trade-modes");
  modes.setAttribute("role","group");
  modes.setAttribute("aria-label","Trade type");
  for (const [id,label] of [["league","League trade"],["custom","Custom trade"]]) {
    const button = tradeButton(modes,label,`trade-mode-${id}`,"",() => changeTrade(() => {
      Object.assign(tradeState,{mode:id,picker:null,query:""});
      saveChoice(TRADE_MODE_KEY,id);
    }));
    button.setAttribute("aria-pressed",String(mode === id));
  }
  if (tradeState.note) append(host,"p",tradeState.note,"trade-note");
  if (mode === "league" && !item) {
    append(host,"p",loadedUsername ? "No dynasty leagues are loaded. Custom trade works without them."
      : "Load your leagues to use league trades. Custom trade works without them.","status");
    return;
  }
  if (!market) {
    const failed = marketFiles.values.status === "failed";
    append(host,"p",failed ? "Market values did not load." : "Loading market values…","status");
    if (failed) tradeButton(host,"Try again","trade-values-retry","rankings-more",() => changeTrade(() => { marketFiles.values.status = ""; }));
    return;
  }
  if (!config) {
    append(host,"p","The trade calculator needs the next nightly market update.","status");
    return;
  }
  if (mode === "league") {
    appendTradeLeague(host,item);
    appendTradeSuggestionsLink(host,item);
  }

  const data = marketFiles.values.data, module = globalThis.SCCMarketValues;
  const about = append(host,"div","","trade-about");
  appendTradeSelect(about,"Prices from","trade-period",
    data.periods.map(period => [period.days,`last ${period.days / 7} weeks`]),market.period.days,
    value => saveChoice(MARKET_PERIOD_KEY,value));
  append(about,"p",mode === "league" ? "Only what these two teams own." : "Any player or pick, no rosters needed.");
  if (module.isStale(data,Date.now())) {
    append(host,"p",`These values are from ${marketDay(data.generatedAt)}; the nightly update has not run since.`,"trade-warning");
  }

  const entries = tradeSides().map(list => list.map(entry => priced(entry,market)));
  const used = new Set(entries.flat().map(entry => entry.key));
  const pools = [0,1].map(side => (mode === "league"
    ? tradeTeamAssets(item,tradeState.teams[side],market) : tradeAllAssets(market))
    .map(entry => priced(entry,market)).sort(byTradeValue));
  const mine = mode === "league" ? tradeState.teams.indexOf(Number(item.myRoster.roster_id)) : -1;
  const names = [0,1].map(side => mode === "custom" ? `Side ${side + 1}`
    : side === mine ? "you" : tradeTeamName(item,tradeState.teams[side]));
  const titles = [0,1].map(side => side === mine ? "You send"
    : mine >= 0 ? `You get (${names[side]} sends)` : `${names[side]} sends`);
  const result = globalThis.SCCTrade.evaluate(entries,config);
  for (const side of [0,1]) {
    appendTradeSide(host,side,{title:titles[side],entries:entries[side],result:result.sides[side],
      pool:pools[side].filter(entry => entry.position === "PICK" && mode === "custom" || !used.has(entry.key))});
  }
  appendTradeVerdict(host,result,names,config);
  const judged = ["fair","leans","lopsided"].includes(result.level);
  const fixes = place => { if (judged && result.level !== "fair") appendTradeFixes(place,{mode,sends:entries,pools,config,names}); };
  // An offer to my team gets an answer with counters instead; its script loads last.
  if (judged && mine >= 0 && tradeState.idea !== tradeSideKeys(tradeState.league) && globalThis.SCCTradeAnswer && typeof appendTradeAnswer === "function") appendTradeAnswer(host,item,entries,mine,fixes);
  else fixes(host);
  if (mode === "league" && entries[0].length && entries[1].length) {
    appendTradeSeason(host,item,entries);
    appendTradeImpact(host,item,entries);
  }
  if (entries.flat().length) {
    tradeButton(host,"Clear trade","trade-clear","trade-clear",() => changeTrade(() => {
      tradeState[mode] = [[],[]];
      tradeState.picker = null;
    }));
  }
}

// Called by renderPlayers() when the Trade view is chosen.
function renderTradeView() {
  const host = $("tradeView");
  if (!host || !globalThis.SCCTrade) return;
  const mode = tradeMode();
  const item = mode === "league" ? tradeLeague() : null;
  if (item) syncTradeTeams(item);
  if (playersTabActive()) {
    if (!marketFiles.values.status) void loadMarketFile("values","./player_market_values.json",globalThis.SCCMarketValues.validValues);
    if (item) awaitTradePicks(item);
  }
  const market = currentMarket();
  const config = market ? globalThis.SCCTrade.settings(marketFiles.values.data,market.period) : null;
  // Scores and refreshes repaint often; redraw only when something shown changed.
  const painted = JSON.stringify([mode,tradeState.leagueId,tradeState.teams,tradeState.league,tradeState.custom,
    tradeState.picker,tradeState.note,tradeState.fromDesk,marketFiles.values.status,market?.period.days,marketFiles.values.data?.generatedAt,
    loadedUsername,accountVersion,currentNFLWeek,seasonStats.size,seasonRanksStatus,Boolean(playerDatabase),item && tradeSeason(item).key,
    tradeLeagues().map(other => other.league.league_id),
    item ? [tradePicks(item)?.status,tradeState.teams.map(rosterId => tradeRoster(item,rosterId)?.players)] : null]);
  if (painted === tradePainted && host.firstChild) return;
  tradePainted = painted;
  const active = host.contains(document.activeElement) ? document.activeElement : null;
  const focus = active?.dataset.focus, caret = active?.type === "search" ? active.selectionStart : null;
  host.replaceChildren();
  drawTrade(host,market,config,mode,item);
  if (!focus) return;
  // A removed or applied row is gone: fall back to the picker buttons.
  const next = host.querySelector(`[data-focus="${CSS.escape(focus)}"]`) ||
    host.querySelector('[data-focus^="trade-search-"]') || host.querySelector('[data-focus="trade-picker-0"]');
  next?.focus({preventScroll:true});
  if (caret !== null && next?.type === "search") next.setSelectionRange(caret,caret);
}

if (globalThis.SCCPlayersList && playersPrefs.view === "trade") renderPlayers();
