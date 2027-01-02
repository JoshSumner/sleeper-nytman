"use strict";

// Trade Suggestions (TRADE-PARTNERS.1): the first tool of the Trade Desk on Teams. One
// row per dynasty league with my goal and how many trades there are; an open row
// lists the leaguemates to trade with. Loads after trade_view.js and
// team_outlook_view.js; the math is in trade_partners.js.
// Read-only: nothing is sent to Sleeper.

const TRADE_GOALS_KEY = "scc_trade_goals_v1";
const tradePartnerResults = new WeakMap();   // item -> {inputs, partners, failed}
// open: league ids; more: "2 more ideas" lists; from: the idea last opened.
const tradeSuggestions = {open:new Set(),more:new Set(),from:null};

function savedTradeGoals() {
  try {
    const goals = JSON.parse(savedChoice(TRADE_GOALS_KEY,Boolean,"{}"));
    return goals && typeof goals === "object" ? goals : {};
  } catch (_) {
    return {};
  }
}

// A team still playing for the title wants to win now, whatever its label.
function suggestedTradeGoal(item, mine) {
  return tradeSeason(item).racing(mine.rosterId) ? "now" : globalThis.SCCTradePartners.suggest(mine);
}

function tradePartnerGoal(item, mine) {
  const saved = savedTradeGoals()[item.league.league_id];
  return Object.hasOwn(globalThis.SCCTradePartners.GOALS,saved) ? saved : suggestedTradeGoal(item,mine);
}

// next: the team goes by next season. "Win now · 2027" on a button, "Win now (2027)" in a text.
const goalSeason = next => next ? NEXT_SEASON : Number(SEASON);
const tradeGoalName = (goal, next) => globalThis.SCCTradePartners.goalText(goal,goalSeason(next));

function tradeSuggestionLeagues() {
  if (!loadedUsername) return [];
  const closed = item => leagueTrading(item.league).state === "closed";
  return selectedLeagues().filter(item => item.myRoster && leagueType(item.league) === "Dynasty")
    .sort((a,b) => Number(closed(a)) - Number(closed(b)) || String(a.league.name || "").localeCompare(String(b.league.name || "")));
}

// While a league can trade this season, a player who is out for long is worth something else
// to a team that builds than to one that wins now (INJURY-TRADES.1).
const injuryTrades = item => tradeInSeason(item) && !tradeSeason(item).closed;
const longOut = player => globalThis.SCCLongInjuries.isLong({injury:player.injury,out:player.out,missed:outlookMissed(player.id)});

// The calculator's own pieces for a team, with what the search needs to know.
// team: from this season's outlook. nextTeam: the same team in next season's, when
// it goes by that one. teams: how many the league has.
function tradePartnerTeam(item, team, teams, market, nextTeam = null) {
  const module = globalThis.SCCTeamOutlook, partners = globalThis.SCCTradePartners, inSeason = tradeInSeason(item), next = Boolean(nextTeam);
  const later = player => module.nextSeason(player.points,player.position,player.age);
  const past = player => {
    const rating = player.age ? globalThis.SCCPlayerRankings.ageRating(player.position,Number(player.age) + 1) : null;
    return rating !== null && rating <= partners.PAST;
  };
  const players = new Map(team.players.map(player => [player.id,player])), out = player => inSeason && player.out, trading = injuryTrades(item);
  return {
    rosterId:team.rosterId, next, positions:(nextTeam || team).positions, teams, close:next && nextTeam.ranks.lineup <= partners.CLOSE,
    active:team.players.filter(player => !player.taxi && (next || !out(player)))
      .map(player => next ? {...player,points:later(player)} : player),
    pieces:tradeTeamAssets(item,team.rosterId,market).map(entry => {
      const {value,points} = priced(entry,market), player = players.get(entry.id);
      return {key:entry.key,id:entry.id,name:entry.name,position:entry.position,entry,value,points,
        average:player?.points ?? null,next:player ? later(player) : null,
        rating:player?.rating ?? null,keeps:player?.ratings?.[1] >= 4,
        hurt:Boolean(player && trading && player.ratings?.[1] >= 4 && points >= globalThis.SCCTradeTargets.BUY_WORTH && longOut(player)),past:Boolean(player && past(player)),age:Number(player?.age) || null,
        elite:entry.position === "TE" && market.byId.get(entry.id)?.positionRank <= partners.ELITE_TE,eligible:player?.eligible,out:Boolean(player && out(player))};
    })
  };
}

// What is known about a league now. Works nothing out unless asked to.
// status: "loading", "failed", "none" (with why) or "ready" (with partners).
function tradeSuggestion(item, savedOnly = true) {
  const season = tradeSeason(item), next = season.next(Number(item.myRoster.roster_id));
  const {status,outlook} = (next ? nextTeamOutlook : teamOutlook)(item,savedOnly);
  if (status !== "ready") return {status};
  const mine = outlook?.teams.find(team => team.rosterId === Number(item.myRoster.roster_id));
  if (!mine) return {status:"none",why:`Suggestions need teams with players who have ${globalThis.SCCTeamOutlook.MIN_GAMES} games.`};
  if (!outlook.scored) return {status:"none",why:"No suggestions here: market values come from superflex leagues, and this league starts one quarterback."};
  const market = currentMarket(), config = globalThis.SCCTrade.settings(marketFiles.values.data,market.period);
  if (!config) return {status:"failed"};
  const goal = tradePartnerGoal(item,mine), known = {outlook,mine,goal,market,config,season,next};
  const inputs = [outlook,goal,market.period.days,marketFiles.values.data,tradePicks(item),tradeInSeason(item),season.key];
  const saved = tradePartnerResults.get(item);
  if (saved?.inputs.every((input,i) => input === inputs[i])) return {...known,status:saved.failed ? "failed" : "ready",partners:saved.partners};
  return {...known,inputs,status:"loading"};
}

// A league's teams, ready for the search. shown: the team as its label and ranks
// have it, from the season it goes by. pieces(): what it could send and start.
function tradeLeagueTeams(item, {mine,market,season}) {
  const now = teamOutlook(item).outlook, later = nextTeamOutlook(item).outlook;
  const teams = now.teams.map(row => {
    const next = season.next(row.rosterId), racing = season.racing(row.rosterId);
    const laterTeam = next ? later.teams.find(other => other.rosterId === row.rosterId) : null, shown = laterTeam || row;
    let ready = null;
    return {row,shown,next,racing,goal:racing ? "now" : globalThis.SCCTradePartners.goalOf(shown.label),
      pieces:() => ready ??= tradePartnerTeam(item,row,now.teams.length,market,laterTeam)};
  });
  return {now,me:teams.find(team => team.row.rosterId === mine.rosterId),others:teams.filter(team => team.row.rosterId !== mine.rosterId)};
}

// One team per turn of the event loop, so the page stays responsive.
async function findTradePartners(item, known) {
  const module = globalThis.SCCTradePartners, {mine,goal,config,inputs} = known, found = [];
  try {
    const {now,me,others} = tradeLeagueTeams(item,known);
    for (const {shown,next,racing,goal:theirGoal,pieces} of others) {
      await new Promise(resolve => setTimeout(resolve,0));
      // Switched meanwhile: the next pass starts over with the new goal.
      if (tradePartnerGoal(item,mine) !== goal) return;
      found.push({team:shown,next,racing,ideas:module.between({slots:now.slots,mine:me.pieces(),theirs:pieces(),goal,theirGoal,config})});
    }
    tradePartnerResults.set(item,{inputs,partners:module.rank(found)});
  } catch (error) {
    console.warn("Trade suggestions unavailable",error);
    tradePartnerResults.set(item,{inputs,partners:[],failed:true});
  }
}

const loadTradeInputs = () => Promise.all([
  marketFiles.values.status === "failed" || loadMarketFile("values","./player_market_values.json",globalThis.SCCMarketValues.validValues),
  marketFiles.picks.status === "failed" || loadPickHistory(),
  loadOutlookWeeks()
]);

// Leagues one after another, open ones first, while the section shows. Picks
// load four leagues at a time. A redraw during a pass is picked up by it.
let tradeSuggestionsRunning = false;
async function fillTradeSuggestions() {
  const visible = () => $("tradeSuggestionsSection").open && document.body.dataset.activeTab === "teams";
  if (tradeSuggestionsRunning || !visible() || !seasonStats.size || !playerDatabase) return;
  const stuck = new Set();
  const waiting = () => tradeSuggestionLeagues().filter(item => !stuck.has(item) && tradeSuggestion(item).status === "loading");
  if (!waiting().length) return;
  tradeSuggestionsRunning = true;
  try {
    await loadTradeInputs();
    const queue = waiting().filter(portfolioHasPicks);
    for (let i = 0; i < 4; i += 1) void (async () => { while (queue.length && visible()) await loadPortfolioPicks(queue.shift()); })();
    while (visible()) {
      const left = waiting(), item = left.find(row => tradeSuggestions.open.has(String(row.league.league_id))) || left[0];
      if (!item) break;
      if (portfolioHasPicks(item)) await loadPortfolioPicks(item);
      await new Promise(resolve => setTimeout(resolve,0));
      const known = tradeSuggestion(item,false);
      if (known.inputs) await findTradePartners(item,known);
      else if (known.status === "loading") stuck.add(item);
      paintTradeSuggestion(item);
    }
  } finally {
    tradeSuggestionsRunning = false;
  }
  paintTradeSuggestionsSummary();
}

// ---- Between this section and the calculator ----

// origin: where the idea was, when not in Trade Suggestions: {name, prefix, open(focus)}.
function openTradeIdea(item, rosterId, idea, focus, origin = null) {
  tradeSuggestions.from = {id:String(item.league.league_id),focus,origin};
  tradeState.mode = "league";
  saveChoice(TRADE_MODE_KEY,"league");
  syncTradeTeams(item);
  Object.assign(tradeState,{teams:[Number(item.myRoster.roster_id),rosterId],league:[[],[]],picker:null,note:"",fromDesk:false});
  idea.sends.forEach(piece => addTradeEntry(0,piece.entry));
  idea.gets.forEach(piece => addTradeEntry(1,piece.entry));
  // The app's own idea is an offer of mine, not one to answer (TRADE-ANSWER.1).
  tradeState.idea = tradeSideKeys(tradeState.league);
  setPlayersPrefs({view:"trade"});
  globalThis.SCCNav.selectTab("players",{smooth:false});
  renderPlayers();
  $("exposureSection")?.scrollIntoView({block:"start"});
  $("tradeView").querySelector('[data-focus="trade-suggestions"]')?.focus({preventScroll:true});
}

// Back to the idea that was opened, or to this league's row.
function openTradeSuggestions(item) {
  const id = String(item.league.league_id), from = tradeSuggestions.from?.id === id ? tradeSuggestions.from.focus : null;
  tradeSuggestions.open.add(id);
  globalThis.SCCNav.openSection("tradeSuggestionsSection");
  renderTradeSuggestions();
  const row = tradeSuggestionRow(item);
  const target = from && row?.querySelector(`[data-focus="${CSS.escape(from)}"]`) || row?.querySelector(".suggest-toggle");
  target?.closest(".partner, .suggest-toggle").scrollIntoView({block:"center"});
  target?.focus({preventScroll:true});
}

// The way here from a league trade in the calculator.
function appendTradeSuggestionsLink(host, item) {
  if (!tradeSuggestionLeagues().includes(item)) return;
  const from = tradeSuggestions.from, back = from?.id === String(item.league.league_id);
  if (back && from.origin) {
    tradeButton(host,`‹ Back to ${from.origin.name}`,"trade-suggestions","suggest-link",() => from.origin.open(from.focus));
    return;
  }
  tradeButton(host,back ? "‹ Back to Trade Suggestions" : "See Trade Suggestions for this league","trade-suggestions","suggest-link",() => openTradeSuggestions(item));
}

// ---- Drawing ----

const tradeSigned = (n, digits = 0) => {
  const text = Math.abs(n).toLocaleString("en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits});
  return Number(text.replace(/,/g,"")) ? `${n > 0 ? "+" : "−"}${text}` : text;
};

// The record of a team in the season on screen, "" before its first game. season: say which.
function tradeRecord(item, rosterId, season = false) {
  const record = leagueRecord(item,tradeRoster(item,rosterId))?.record;
  return record && record !== "0-0" ? `${record}${season ? ` in ${SEASON}` : ""}` : "";
}

// How good a team is, in one line: "24 Rebuilding · 11th of 12 · 3-11". team: as its label and
// ranks have it; next: it goes by next season; who: a name in front.
function appendTradeTeam(host, item, team, {next = false,racing = false,who = ""} = {}) {
  const teams = teamOutlook(item).outlook.teams.length, label = globalThis.SCCTeamOutlook.LABELS[team.label], record = tradeRecord(item,team.rosterId,next);
  const line = append(host,"p","","trade-team");
  if (who) append(line,"span",who,"trade-team-who");
  append(line,"strong",String(team.score),portfolioRankColor(team.rank));
  append(line,"span",label,"trade-team-label");
  const rest = [`${ordinal(team.rank)} of ${teams}${next ? ` for ${NEXT_SEASON}` : ""}`,record,racing && "still playing for the title"].filter(Boolean);
  append(line,"span",rest.join(" · "),"trade-team-rest");
  line.setAttribute("role","group");
  line.setAttribute("aria-label",`${who ? `${who}: ` : ""}Team Outlook score ${team.score} of 100, ${label}, ${rest[0]}${record ? `, record ${record}` : ""}${racing ? ", still playing for the title" : ""}`);
}

// Depth of both teams before and after a trade, each by the season it goes by:
// [{before: {score, rank}, after}, the same for them]. Kept per outlook, because every
// trade means rating the whole league again (about 9 ms on a computer).
const tradeDepthResults = new WeakMap();   // outlook -> Map of trade -> teams
const tradeDepthKey = (item, theirId, idea) => JSON.stringify([theirId,...[idea.sends,idea.gets].map(list => list.map(piece => piece.key))]);
function tradeDepths(item, theirId, idea, nexts, savedOnly = false) {
  const sides = [Number(item.myRoster.roster_id),theirId], key = tradeDepthKey(item,theirId,idea), found = [];
  for (const [i,id] of sides.entries()) {
    const {outlook} = (nexts[i] ? nextTeamOutlook : teamOutlook)(item);
    if (!outlook) return null;
    if (!tradeDepthResults.has(outlook)) tradeDepthResults.set(outlook,new Map());
    const saved = tradeDepthResults.get(outlook);
    if (!saved.has(key)) {
      if (savedOnly) return null;
      const lists = [idea.sends,idea.gets], ids = lists.map(list => list.filter(piece => piece.position !== "PICK").map(piece => piece.id));
      const picks = lists.map(list => list.filter(piece => piece.position === "PICK").map(piece => piece.key));
      saved.set(key,globalThis.SCCTeamOutlook.evaluate({league:item.league,wire:outlook.wire,teams:globalThis.SCCTradeSeason.outlookAfter(outlook.teams,sides,ids,picks)}).teams);
    }
    const [before,after] = [outlook.teams,saved.get(key)].map(teams => teams.find(team => team.rosterId === id)).map(team => ({score:Math.round(team.parts.depth),rank:team.ranks.depth}));
    found.push({before,after});
  }
  return found;
}

// "Depth: you 61 → 55 (4th → 5th), they 40, no change"
function appendTradeDepth(host, item, theirId, idea, nexts) {
  const line = append(host,"p","Depth: …","partner-effect trade-depth");
  const paint = found => {
    line.replaceChildren("Depth: ");
    found.forEach(({before,after},i) => {
      if (i) line.append(", ");
      // One team is never split over two lines.
      const side = append(line,"span",i ? "they " : "you ","trade-depth-side");
      const same = before.score === after.score, place = before.rank === after.rank ? ordinal(after.rank) : `${ordinal(before.rank)} → ${ordinal(after.rank)}`;
      append(side,"span",same ? `${after.score}` : `${before.score} → ${after.score}`,same ? "" : after.score > before.score ? "trade-up" : "trade-down");
      side.append(same ? ", no change" : ` (${place})`);
    });
  };
  const saved = tradeDepths(item,theirId,idea,nexts,true);
  if (saved) return paint(saved);
  // One at a time, so that a tap on a player with many trades answers at once.
  setTimeout(() => {
    if (!line.isConnected) return;
    try {
      const found = tradeDepths(item,theirId,idea,nexts);
      if (found) return paint(found);
    } catch (error) { console.warn("Depth after a trade unavailable",error); }
    line.remove();
  },0);
}

// origin.depth false: this trade comes after others, so today's depth says nothing.
function appendTradeIdea(host, item, team, idea, index, mineNext, theirNext, origin = null) {
  const box = append(host,"li","","partner-idea");
  for (const [label,pieces] of [["You send",idea.sends],["You get",idea.gets]]) {
    const row = append(box,"p","","partner-pieces");
    append(row,"span",label,"partner-side");
    const list = append(row,"span");
    pieces.forEach((piece,i) => {
      if (i) list.append(" + ");
      const name = append(list,"span","","partner-piece");
      append(name,"strong",piece.entry.where ? `${piece.name}, ${piece.entry.where}` : piece.name);
      name.append(" ");
      append(name,"small",tradeNumber(piece.points));
      if (piece.out) {
        name.append(" ");
        append(name,"small",playerInfo(piece.id).injury,"partner-hurt");
      }
    });
  }
  for (const [label,lineup,prime,next] of [["You",idea.lineup,idea.prime,mineNext],["They",idea.theirLineup,-idea.prime,theirNext]]) {
    append(box,"p",`${label}: ${tradeSigned(lineup,1)} points a week${next ? ` in ${NEXT_SEASON}` : ""}, ${tradeSigned(prime)} future value`,"partner-effect");
  }
  if (origin?.depth !== false) appendTradeDepth(box,item,team.rosterId,idea,[mineNext,theirNext]);
  if (idea.hurt) append(box,"p",`${idea.hurt.name} is out for long, but in his prime in ${NEXT_SEASON}: a team that builds takes him for about equal value.`,"partner-effect");
  for (const [pieces,next,whose] of [[idea.gets,mineNext,"you are"],[idea.sends,theirNext,"they are"]]) {
    for (const piece of next ? pieces.filter(entry => entry.past) : []) {
      append(box,"p",`${piece.name} (${Math.floor(Number(playerInfo(piece.id).age))}) is past his prime. Here because ${whose} a player away: a top-${globalThis.SCCTradePartners.CLOSE} lineup for ${NEXT_SEASON}.`,"partner-effect partner-past");
    }
  }
  const focus = `${origin?.prefix || "partner-open"}-${item.league.league_id}-${team.rosterId}-${index}`;
  const open = tradeButton(box,"Open in calculator",focus,"trade-apply",() => openTradeIdea(item,team.rosterId,idea,focus,origin));
  open.setAttribute("aria-label",`Open in calculator: ${idea.sends.map(piece => piece.name).join(" and ")} for ${idea.gets.map(piece => piece.name).join(" and ")}`);
}

// prefix and meaning: for the same buttons in Title Profile, where a goal is about the
// chance to get far and not about points and value. The goal itself is one per league.
function appendTradeGoals(host, item, mine, goal, next, {prefix = "partner-goal",meaning = globalThis.SCCTradePartners.goalMeaning(goal,goalSeason(next))} = {}) {
  const module = globalThis.SCCTradePartners, suggested = suggestedTradeGoal(item,mine), id = String(item.league.league_id);
  const goals = append(host,"div","","partner-goals");
  goals.setAttribute("role","group");
  goals.setAttribute("aria-label","My goal");
  append(goals,"span","My goal","partner-goal-name");
  for (const choice of Object.keys(module.GOALS)) {
    const button = tradeButton(goals,module.goalName(choice,goalSeason(next)),`${prefix}-${id}-${choice}`,"",() => {
      const saved = savedTradeGoals();
      if (choice === suggested) delete saved[id];
      else saved[id] = choice;
      saveChoice(TRADE_GOALS_KEY,JSON.stringify(saved));
      paintTradeSuggestion(item);
      void fillTradeSuggestions();
      globalThis.renderTradeTargets?.();
      globalThis.renderBestDeals?.();
      globalThis.renderTitleProfile?.();
    });
    button.setAttribute("aria-pressed",String(choice === goal));
  }
  append(host,"p",meaning,"partner-note partner-meaning");
  const because = tradeSeason(item).racing(mine.rosterId) ? "your team is still playing for the title" : mine.label === "middle"
    ? `your team is in the middle, and ${suggested === "now" ? "its lineup" : "its total value"} is its stronger side`
    : `your team is ${globalThis.SCCTeamOutlook.LABELS[mine.label]}${next ? ` for ${NEXT_SEASON}` : ""}`;
  append(host,"p",goal === suggested ? `${tradeGoalName(goal,next)} is chosen because ${because}.`
    : `You chose ${tradeGoalName(goal,next)}. We suggest ${tradeGoalName(suggested,next)} because ${because}.`,"partner-note");
}

// "Strong at TE (1st), thin at WR (10th)"
function appendTradeReasons(host, team, teams) {
  const {strong,thin} = globalThis.SCCTradePartners.reasons(team.positions,teams);
  const parts = [strong && `strong at ${strong.position} (${ordinal(strong.rank)})`,thin && `thin at ${thin.position} (${ordinal(thin.rank)})`].filter(Boolean).join(", ");
  if (parts) append(host,"p",`${parts[0].toUpperCase()}${parts.slice(1)}`,"partner-why");
}

function drawTradeSuggestion(host, item, {status,why,outlook,mine,goal,partners,season,next}) {
  const says = message => append(host,"p",message,"partner-note");
  if (mine) {
    // My team first: it is what the goal goes by.
    const card = append(host,"section","","suggest-outlook");
    append(card,"h3",next ? `${NEXT_SEASON} Outlook` : "Team Outlook","portfolio-detail-title");
    appendOutlookHead(card,mine,outlook.teams.length,tradeRecord(item,mine.rosterId,next));
    appendOutlookParts(card,outlook,mine);
    appendTradeReasons(card,mine,outlook.teams.length);
    appendOutlookFacts(card,outlook,mine,next ? Number(NEXT_SEASON) : Number(SEASON),{brief:true});
    if (next) append(card,"p",`These trades are for ${NEXT_SEASON}: ${season.over ? `the ${SEASON} season is over, and trading opens when the league is renewed` : season.ahead ? `the league is renewed, so the ${NEXT_SEASON} season is next` : season.closed ? "this league can't trade any more this season" : `your team is out of the ${SEASON} title race`}. ` +
      `Points are ${SEASON}'s, lowered by what players of that position and age usually lose by the next season.`,"partner-note");
    append(card,"p","* Prime: how much of the lineup is at a good age for its position (rated 4 or 5), this year and the next two.","partner-note");
    appendTradeGoals(host,item,mine,goal,next);
  }
  if (status === "failed") return says("Trade suggestions are unavailable right now.");
  if (status === "none") return says(why);
  if (status === "loading") return says("Looking for trades that help both teams…");
  if (!partners.length) return says("No fair trade helps both teams right now. Try another goal.");
  const list = append(host,"ol","","partner-list"), teams = outlook.teams.length;
  for (const {team,ideas,next:theirNext,racing} of partners) {
    const row = append(list,"li","","partner");
    append(row,"h4",tradeTeamName(item,team.rosterId));
    appendTradeTeam(row,item,team,{next:theirNext,racing});
    appendTradeReasons(row,team,teams);
    const shown = append(row,"ul","","partner-ideas");
    appendTradeIdea(shown,item,team,ideas[0],0,next,theirNext);
    if (ideas.length === 1) continue;
    const key = `${item.league.league_id}-${team.rosterId}`, more = append(row,"details","","partner-more");
    more.open = tradeSuggestions.more.has(key);
    more.addEventListener("toggle",() => tradeSuggestions.more[more.open ? "add" : "delete"](key));
    append(more,"summary",`${ideas.length - 1} more ${ideas.length === 2 ? "trade" : "trades"} with this team`).dataset.focus = `partner-more-${key}`;
    const rest = append(more,"ul","","partner-ideas");
    ideas.slice(1).forEach((idea,i) => appendTradeIdea(rest,item,team,idea,i + 1,next,theirNext));
  }
  says("Every trade is fair by market value and helps both teams by their goal. Future value is market points in picks and players in their prime. Depth is how well the bench covers a missing starter, from 0 to 100. A manager may still see it differently.");
}

const tradeSuggestionCount = known => known.status === "ready" ? known.partners.reduce((total,row) => total + row.ideas.length,0) : null;
const tradeSuggestionRow = item => $("tradeSuggestionsBody").querySelector(`[data-suggest-league="${CSS.escape(String(item.league.league_id))}"]`);

function drawTradeSuggestionRow(row, item) {
  const id = String(item.league.league_id), known = tradeSuggestion(item), count = tradeSuggestionCount(known);
  const trade = leagueTrading(item.league), open = tradeSuggestions.open.has(id), name = item.league.name || "Unnamed league";
  row.replaceChildren();
  row.classList.toggle("is-open",open);
  const toggle = tradeButton(row,"",`suggest-${id}`,"suggest-toggle",() => {
    tradeSuggestions.open[open ? "delete" : "add"](id);
    paintTradeSuggestion(item);
    void fillTradeSuggestions();
  });
  toggle.setAttribute("aria-expanded",String(open));
  const text = append(toggle,"span","","suggest-text"), title = append(text,"span","","suggest-name league-name-row");
  prependLeagueTypeIcon(title,id);
  appendLeagueNameLabel(title,name);
  const facts = [known.mine && globalThis.SCCTeamOutlook.LABELS[known.mine.label],
    known.goal && `Goal: ${tradeGoalName(known.goal,known.next)}`,
    trade.state === "closed" && (trade.over ? "Not renewed yet" : "Trading closed")].filter(Boolean);
  append(text,"small",facts.join(" · "));
  const total = append(toggle,"span","",`suggest-count${count ? " has-trades" : ""}`);
  append(total,"strong",count === null ? known.status === "loading" ? "…" : "–" : String(count));
  append(total,"small",count === 1 ? "trade" : "trades");
  append(toggle,"span","⌄","suggest-chevron").setAttribute("aria-hidden","true");
  if (!open) return;
  const body = append(row,"div","","suggest-body");
  body.id = `suggest-body-${id}`;
  toggle.setAttribute("aria-controls",body.id);
  drawTradeSuggestion(body,item,known);
}

// Redraw without losing the keyboard's place.
function keepSuggestionFocus(host, draw) {
  const focus = host.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  draw();
  if (focus) host.querySelector(`[data-focus="${CSS.escape(focus)}"]`)?.focus({preventScroll:true});
}

function paintTradeSuggestion(item) {
  const row = tradeSuggestionRow(item);
  if (row) keepSuggestionFocus(row,() => drawTradeSuggestionRow(row,item));
  paintTradeSuggestionsSummary();
}

function paintTradeSuggestionsSummary() {
  const counts = tradeSuggestionLeagues().map(item => tradeSuggestion(item)), ready = counts.filter(known => known.status === "ready");
  const waiting = counts.filter(known => known.status === "loading").length;
  const trades = ready.reduce((total,known) => total + tradeSuggestionCount(known),0);
  text("tradeSuggestionsSummary",!ready.length ? "Fair trades that help both teams"
    : waiting ? `Checked ${counts.length - waiting} of ${counts.length} leagues…`
      : `${trades} fair ${trades === 1 ? "trade" : "trades"} in ${ready.length} ${ready.length === 1 ? "league" : "leagues"}`);
}

// Called with every redraw of the Teams tab.
function renderTradeSuggestions() {
  const body = $("tradeSuggestionsBody"), leagues = tradeSuggestionLeagues();
  paintTradeSuggestionsSummary();
  if (!$("tradeSuggestionsSection").open) return body.replaceChildren();
  keepSuggestionFocus(body,() => {
    body.replaceChildren();
    if (!leagues.length) {
      append(body,"p",loadedUsername ? "No dynasty leagues here. Trade Suggestions follows your league filters." : "Load your leagues to see trade suggestions.","status");
      return;
    }
    const list = append(body,"ul","","suggest-list");
    for (const item of leagues) {
      const row = append(list,"li","","suggest-league");
      row.dataset.suggestLeague = String(item.league.league_id);
      drawTradeSuggestionRow(row,item);
    }
  });
  void fillTradeSuggestions();
}

function resetTradeSuggestions() {
  Object.assign(tradeSuggestions,{open:new Set(),more:new Set(),from:null});
  $("tradeSuggestionsSection").open = false;
  renderTradeSuggestions();
}

$("tradeSuggestionsSection").addEventListener("toggle",() => {
  // Opening again retries leagues whose picks did not load.
  if ($("tradeSuggestionsSection").open) {
    for (const item of tradeSuggestionLeagues()) {
      if (tradePicks(item)?.status === "failed") portfolioPicksCache.delete(String(item.league.league_id));
    }
  }
  renderTradeSuggestions();
});
document.addEventListener("scc:tab",event => {
  if (event.detail === "teams") void fillTradeSuggestions();
});
renderTradeSuggestions();
