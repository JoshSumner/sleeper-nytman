"use strict";

// "Could outscore their price" (TITLE-PROFILE.3): the second view of Title Profile, and
// up to three of these players under a plan. Loads after title_plan_view.js; who has a
// sign is decided in title_signs.js, by last season's points and market prices.
// Read-only: nothing is sent to Sleeper. Asks it for the weeks from Week 10 on, once.

const SIGN_LEAGUES = 3, SIGN_PLAN = 3;   // leagues of a player before "Show more"; players under a plan
const SIGN_HELPS = .5;                   // points a week he has to add to my lineup to be named under a plan
const signWeeks = {status:"",key:"",late:null,pending:null};
let signFound = {inputs:[],list:[]};

const signLastWeek = () => Math.min(globalThis.SCCTitleSigns.WEEKS[1],lastCompletedNFLWeek());
// A whole season is needed: not before Week 14 is over.
const signsReady = () => lastCompletedNFLWeek() >= globalThis.SCCTitleChance.WEEKS;

function loadSignWeeks() {
  const [first] = globalThis.SCCTitleSigns.WEEKS, last = signLastWeek(), key = `${SEASON}:${last}`;
  if (signWeeks.key === key && signWeeks.status !== "failed") return signWeeks.pending;
  Object.assign(signWeeks,{key,status:"loading",late:null});
  signWeeks.pending = Promise.all(Array.from({length:last - first + 1},(_,i) => loadPlayedWeek(first + i)))
    .then(weeks => ({status:"ready",late:globalThis.SCCTitleSigns.late(weeks.map(rows => rows.map(row => ({id:row.id,points:Number(row.stats.pts_ppr) || 0}))))}),error => {
      console.warn("Weekly points unavailable:",error);
      return {status:"failed",late:null};
    }).then(result => { if (signWeeks.key === key) Object.assign(signWeeks,result); });
  return signWeeks.pending;
}

// The players with a sign, or null while something is missing.
function signPlayers() {
  const market = currentMarket(), module = globalThis.SCCTitleSigns;
  if (!market || !signWeeks.late || !seasonStats.size || !playerDatabase || !signsReady()) return null;
  const inputs = [marketFiles.values.data,market.period.days,seasonStats,playerDatabase,signWeeks.late];
  if (!inputs.every((input,i) => input === signFound.inputs[i])) {
    const seasons = new Map([...seasonStats].map(([id,stats]) => [id,module.season(stats)]).filter(([,season]) => season));
    signFound = {inputs,list:module.find({priced:market.rows.filter(row => row.position !== "PICK"),seasons,lates:signWeeks.late,
      backs:[...seasons.keys()].filter(id => playerDatabase[id]?.position === "RB").map(id => ({id,team:playerInfo(id).team}))})};
  }
  return signFound.list;
}

const signOf = id => (signPlayers() || []).find(player => player.id === id) || null;

// Where he is in a league, and what he would add to my lineup there: points a week next
// season, by the league's scoring. gain null when the league's teams are not known yet, or
// it is not asked for.
function signPlace(item, id, asked = true) {
  const roster = item.rosters.find(row => (row.players || []).some(other => String(other) === id)), rosterId = roster ? Number(roster.roster_id) : null;
  const mine = rosterId === Number(item.myRoster?.roster_id), {status,outlook} = asked ? teamOutlook(item) : {};
  let gain = null;
  if (!mine && status === "ready") {
    const own = outlook.teams.find(team => team.rosterId === Number(item.myRoster?.roster_id)), him = outlookPlayer(id,item.league,currentMarket().byId,false), {lineup} = globalThis.SCCTitleChance;
    if (own && him?.points != null) gain = lineup([...own.players,him],outlook.slots,1) - lineup(own.players,outlook.slots,1);
  }
  return {item,rosterId,mine,gain,name:item.league.name || "Unnamed league"};
}

// ---- Words ----

const signPoints = n => n.toFixed(1);
const signFacts = ({id,position}) => {
  const {age} = playerInfo(id);
  return `${position} · ${Number(age) > 0 ? `${Math.floor(Number(age))} · ` : ""}value ${tradeNumber(currentMarket().byId.get(id).points)}`;
};
const signScored = player => `Scored ${signPoints(player.season.points)} a game, ${signPoints(player.usual)} is usual at his price`;

function signLines(player) {
  const {season,late,rank,position,usual,backfield} = player, [first] = globalThis.SCCTitleSigns.WEEKS, lines = [];
  lines.push(`${signPoints(season.points)} PPR points a game in ${SEASON}, in ${plural(season.games,"game")}. Players at his price (${position}${rank}) usually score ${signPoints(usual)} the season after.`);
  if (late) lines.push(`${signPoints(late.points)} a game since Week ${first}.`);
  if (backfield) lines.push(`Led his backfield with ${signPoints(season.chances)} carries and targets a game. ${backfield.rival ? `Next on ${playerInfo(player.id).team} now: ${playerInfo(backfield.rival.id).name} with ${signPoints(backfield.rival.chances)} last season.` : `Nobody else on ${playerInfo(player.id).team} had any last season.`}`);
  if (!playerInfo(player.id).team) lines.push("No NFL team right now.");
  const when = signWhen(player);
  if (when) lines.push(when);
  return lines;
}

// The time of year for asking about him; "" when nothing usually moves.
function signWhen({id,position}) {
  const season = pieceSeason({id,position,age:Number(playerInfo(id).age)});
  return season ? `${season.up ? "Better soon" : `Usually cheaper from ${season.until}`}: ${globalThis.SCCMarketCalendar.words(season)} (against other players, last four years).` : "";
}

const signOdds = () => {
  const {sign,none} = globalThis.SCCTitleSigns.ODDS;
  return `About 1 in ${sign} did, against 1 in ${none} without a sign`;
};

// ---- The view ----

function openSignTrade(item, rosterId, id, focus) {
  openTradeIdea(item,rosterId,{sends:[],gets:[{entry:tradePlayer(id,currentMarket())}]},focus,{name:"Title Profile",open:back => openTitleSign(id,back)});
}

function openTitleSign(id, focus) {
  titleState.view = "signs";
  titleState.signs.add(id);
  $("titleProfileSection").open = true;
  globalThis.SCCNav.selectTab("teams",{smooth:false});
  renderTitleProfile();
  const body = $("titleProfileBody"), target = body.querySelector(`[data-focus="${CSS.escape(focus)}"]`) || body.querySelector(`[data-focus="${CSS.escape(`sign-${id}`)}"]`);
  target?.scrollIntoView({block:"center"});
  target?.focus({preventScroll:true});
}

function drawSignRow(host, player, leagues) {
  const {id} = player, open = titleState.signs.has(id), {name} = playerInfo(id), item = append(host,"li","",`suggest-league${open ? " is-open" : ""}`);
  const places = leagues.map(league => signPlace(league,id,open)), mine = places.filter(place => place.mine);
  // Free agents first, then where he helps me most.
  const others = places.filter(place => !place.mine).sort((a,b) => Number(a.rosterId !== null) - Number(b.rosterId !== null) || (b.gain ?? -1) - (a.gain ?? -1) || a.name.localeCompare(b.name));
  item.dataset.sign = id;
  const toggle = tradeButton(item,"",`sign-${id}`,"suggest-toggle",() => {
    titleState.signs[open ? "delete" : "add"](id);
    drawTitleProfile();
  });
  toggle.setAttribute("aria-expanded",String(open));
  const label = append(toggle,"span","","suggest-text"), title = append(label,"span","","suggest-name");
  append(title,"span",name);
  append(title,"span",` ${signFacts(player)}`,"target-facts");
  const free = others.filter(place => place.rosterId === null).length;
  append(label,"small",[player.points ? signScored(player) : "Led his backfield, no strong rival",mine.length && `yours in ${mine.length} of ${plural(leagues.length,"league")}`,free && `free agent in ${free}`].filter(Boolean).join(" · "));
  if (player.points) {
    const count = append(toggle,"span","","suggest-count has-trades");
    append(count,"strong",tradeSigned(player.season.points - player.usual,1));
    append(count,"small","a game");
  }
  append(toggle,"span","⌄","suggest-chevron").setAttribute("aria-hidden","true");
  if (!open) return;
  const body = append(item,"div","","suggest-body");
  body.id = `sign-body-${id}`;
  toggle.setAttribute("aria-controls",body.id);
  for (const line of signLines(player)) append(body,"p",line,"sign-line");
  if (others.length) append(body,"h4","In your leagues","sign-title");
  const key = `all-${id}`, shown = titleState.signs.has(key) ? others : others.slice(0,SIGN_LEAGUES), list = append(body,"ul","","sign-leagues");
  for (const place of shown) {
    const row = append(list,"li"), text = append(row,"div"), head = append(text,"strong","","league-name-row"), leagueId = String(place.item.league.league_id);
    prependLeagueTypeIcon(head,leagueId);
    appendLeagueNameLabel(head,place.name);
    append(text,"span",[place.rosterId === null ? "Free agent" : `${tradeTeamName(place.item,place.rosterId)} has him`,
      place.gain !== null && (place.gain >= .05 ? `${tradeSigned(place.gain,1)} points a week for your lineup in ${NEXT_SEASON}` : "would not start for you")].filter(Boolean).join(" · "));
    if (place.rosterId === null) continue;
    const focus = `sign-open-${id}-${leagueId}`;
    tradeButton(row,"Open in calculator",focus,"trade-apply",() => openSignTrade(place.item,place.rosterId,id,focus)).setAttribute("aria-label",`Open in calculator: ${name} in ${place.name}`);
  }
  if (shown.length < others.length) tradeButton(body,`Show ${others.length - shown.length} more`,`sign-more-${id}`,"rankings-more",() => {
    titleState.signs.add(key);
    drawTitleProfile();
  });
  if (mine.length) append(body,"p",`On your team in ${mine.map(place => place.name).join(", ")}.`,"partner-note");
}

function drawTitleSigns(body, leagues, says) {
  const {RANKS,ABOVE,LATE,WEEKS} = globalThis.SCCTitleSigns;
  append(body,"p",`Backs, receivers and tight ends below the top of their position who scored well above their price in ${SEASON}, or led their backfield without a strong rival. ${signOdds()}: 4 or more points a game above the price in the season after. A hint, not a forecast.`,"partner-note");
  if (!signsReady()) return says(`This goes by a whole season and comes back after Week ${globalThis.SCCTitleChance.WEEKS}.`);
  if (signWeeks.status === "failed" || marketFiles.values.status === "failed") return says("The points or market values did not load. Close and open Title Profile to try again.");
  const list = signPlayers();
  if (!list) return says("Reading the last weeks…");
  if (!list.length) return says("Nobody has a sign right now.");
  const host = append(body,"ul","","suggest-list sign-list");
  for (const player of list) drawSignRow(host,player,leagues);
  const sure = append(body,"details","","partner-more");
  sure.open = titleState.open.has("sign-sure");
  sure.addEventListener("toggle",() => titleState.open[sure.open ? "add" : "delete"]("sign-sure"));
  append(sure,"summary","How sure is this?").dataset.focus = "title-sign-sure";
  for (const line of [`Two signs count. He scored at least ${ABOVE} PPR points a game more than players at his price usually do, and at least ${signPoints(LATE)} more since Week ${WEEKS[0]}. Or he led his backfield and nobody on his team now had ${globalThis.SCCTitleSigns.RIVAL} or more carries and targets a game.`,
    `Tested on the seasons 2022 to 2026, for ${Object.entries(RANKS).map(([position,[first,last]]) => `${position}${first} to ${position}${last}`).join(", ")} by market value. With a sign, 26% beat their price by 4 or more points a game with January prices, 29% with May prices and 29% with August prices. Without one it was 6, 11 and 13%.`,
    "They also failed less often: 10 to 14% scored 3 or more points below their price or hardly played, against 31 to 39%.",
    "Three of four still don't make it, and in 2025 the signs helped little. The second sign is less sure: only about 25 players had it without the first.",
    "Most of them are 27 or older. Market values fall with age faster than points, so they help next season's lineup, not the years after.",
    "Not for quarterbacks, where the signs made no difference, and not for rookies. This is about points. Could rise in Best Deals is about market value."]) append(sure,"p",line,"partner-note");
}

// ---- Under a plan ----

// Up to three on other teams who would add most to my lineup next season, not for a
// plan that builds: they are mostly older players.
function appendPlanSigns(host, item, goal, moves) {
  const list = goal === "build" ? null : signPlayers(), taken = new Set(moves.flatMap(move => move.gets.map(piece => piece.id)));
  if (!list) return;
  const found = list.filter(player => player.points && !taken.has(player.id)).map(player => ({player,place:signPlace(item,player.id)}))
    .filter(({place}) => !place.mine && place.gain >= SIGN_HELPS).sort((a,b) => b.place.gain - a.place.gain).slice(0,SIGN_PLAN);
  if (!found.length) return;
  append(host,"h5","Could outscore their price","plan-title");
  append(host,"p",`Others to ask about, now or later. ${signOdds()}.`,"partner-note");
  const rows = append(host,"ul","","plan-warnings");
  for (const {player,place} of found) {
    const row = append(rows,"li"), title = append(row,"strong",playerInfo(player.id).name), when = signWhen(player);
    append(title,"span",` ${signFacts(player)}`,"target-facts");
    append(row,"p",`${place.rosterId === null ? "Free agent" : `${tradeTeamName(item,place.rosterId)} has him`}. ${tradeSigned(place.gain,1)} points a week for your lineup before this plan. ${signScored(player)}.`,"partner-effect");
    if (when) append(row,"p",when,"partner-effect");
  }
}

// For a plan or the view: the weeks, then what waits for them.
async function fillTitleSigns() {
  if (!titleVisible() || !signsReady() || signWeeks.status === "ready" && signWeeks.key === `${SEASON}:${signLastWeek()}`) return;
  const wait = signWeeks.status === "loading";
  await Promise.all([loadSignWeeks(),loadTradeInputs()]);
  if (!wait && titleVisible()) drawTitleProfile();
}
