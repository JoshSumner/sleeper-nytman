"use strict";

// Today while no lineups are set (YEAR.4): next drafts, leagues renewed and waiting,
// and the biggest value moves of my dynasty players. nav.js puts the box under the
// season note. Loads after app.js, which calls renderTodayOffseason. Asks Sleeper only
// for the drafts of renewed leagues, once per visit.

const TODAY_DRAFTS = 3;
let todayDrafts = {account:null,answers:new Map(),asked:new Set()};
const todayOpen = new Set();   // lists the user opened

// The leagues the filters show. A renewed league without teams yet counts as empty
// elsewhere, but its draft still belongs here.
function todayLeagues() {
  return leagueData.filter(item => !item.failed && item.myRoster && leagueFilterIncludes(item) && playoffFilterIncludes(item) &&
      (leagueAhead(item.league) || !$("excludeEmptyLeagues").checked || !item.empty))
    .map(item => ({item,id:String(item.league.league_id),name:item.league.name || "Unnamed league",type:leagueType(item.league),season:item.league.season,
      ahead:leagueAhead(item.league),trades:leagueTrading(item.league).state}));
}

function loadTodayDrafts(leagues) {
  if (todayDrafts.account !== accountVersion) todayDrafts = {account:accountVersion,answers:new Map(),asked:new Set()};
  const own = todayDrafts, missing = leagues.filter(league => league.ahead && !own.asked.has(league.id));
  if (!missing.length) return;
  missing.forEach(league => own.asked.add(league.id));
  void Promise.all(missing.map(async ({id}) => {
    const answer = await getData(`${API}/league/${encodeURIComponent(id)}/drafts`).catch(() => null);
    own.answers.set(id,Array.isArray(answer) ? answer : null);
  })).then(() => { if (own === todayDrafts) renderTodayOffseason(); });
}

function todayDraftWhen(time, now) {
  const days = globalThis.SCCTodayOffseason.daysUntil(time,now), date = new Date(time);
  return [date.toLocaleString("en-US",{weekday:"short",month:"short",day:"numeric",...(date.getFullYear() !== new Date(now).getFullYear() && {year:"numeric"}),hour:"numeric",minute:"2-digit"}),
    days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`];
}

function todayBox(host, title, note = "") {
  const box = append(host,"section","","today-box"), head = append(box,"div","","today-box-head");
  append(head,"h3",title);
  if (note) append(head,"span",note);
  return box;
}

function todayLeagueRow(list, {name,type}, when = "", note = "") {
  const row = append(list,"li","","today-league"), label = append(row,"span","","today-league-name league-name-row");
  appendLeagueNameLabel(label,name);
  if (globalThis.SCCLeagueTypeIcons) label.prepend(globalThis.SCCLeagueTypeIcons.createIcon(document,type));
  if (!when) return;
  const side = append(row,"span","","today-league-when");
  append(side,"strong",when);
  if (note) append(side,"span",note);
}

// A closed list that stays open when Today is drawn again.
function todayMore(box, key, title) {
  const more = append(box,"details","","today-more");
  more.open = todayOpen.has(key);
  more.addEventListener("toggle",() => { if (more.isConnected) todayOpen[more.open ? "add" : "delete"](key); });
  append(more,"summary",title).dataset.todayFocus = key;
  return append(more,"ul","","today-leagues");
}

function appendTodayDrafts(host, leagues) {
  const now = Date.now(), {live,dated,undated,failed,loading} = globalThis.SCCTodayOffseason.nextDrafts(leagues,todayDrafts.answers,now);
  if (!leagues.some(league => league.ahead) || !(live.length || dated.length || undated.length || failed.length || loading)) return;
  const box = todayBox(host,"Next drafts");
  if (loading) {
    append(box,"p","Loading draft dates…","today-box-text");
    return;
  }
  const rows = [...live.map(({league,paused}) => [league,paused ? "Paused" : "Drafting now"]),...dated.map(({league,time}) => [league,...todayDraftWhen(time,now)])];
  if (rows.length) {
    const list = append(box,"ul","","today-leagues");
    rows.slice(0,TODAY_DRAFTS).forEach(row => todayLeagueRow(list,...row));
  }
  if (rows.length > TODAY_DRAFTS) {
    const list = todayMore(box,"drafts",`${rows.length - TODAY_DRAFTS} more`);
    rows.slice(TODAY_DRAFTS).forEach(row => todayLeagueRow(list,...row));
  }
  if (undated.length) {
    const list = todayMore(box,"undated",`No date yet: ${plural(undated.length,"league")}`);
    undated.forEach(({league}) => todayLeagueRow(list,league));
  }
  if (failed.length) append(box,"p",`The draft dates of ${plural(failed.length,"league")} could not be loaded.`,"today-box-text");
}

function appendTodayRenewals(host, leagues) {
  const {renewed,waiting,total,open} = globalThis.SCCTodayOffseason.renewals(leagues), year = Number(SEASON) + 1;
  if (!total) return;
  const box = todayBox(host,`Your ${year} leagues`,`${renewed.length} of ${total} ready`);
  const bar = append(box,"div","","today-progress");
  bar.setAttribute("aria-hidden","true");
  append(bar,"span").style.width = `${renewed.length / total * 100}%`;
  append(box,"p",open.length ? `Trades are open in ${plural(open.length,"league")}.` : "Trading opens when a league is renewed in Sleeper.","today-box-text");
  if (!waiting.length) return;
  const list = todayMore(box,"waiting",`Not renewed yet: ${plural(waiting.length,"league")}`);
  waiting.sort((a,b) => a.name.localeCompare(b.name)).forEach(league => todayLeagueRow(list,league));
}

// His card in the Market view of the Players tab.
function openTodayPlayer(row) {
  setPlayersPrefs({view:"market",position:"All"});
  saveChoice(MARKET_VIEW_KEY,"everyone");
  Object.assign(playersState,CLOSED_PLAYER,{shown:PLAYERS_PAGE,query:row.name,open:row.id});
  $("playerSearch").value = row.name;
  globalThis.SCCNav?.selectTab("players",{smooth:false});
  renderPlayers();
  $("playersList").querySelector(`[data-focus="${CSS.escape(`player-${row.id}`)}"]`)?.focus();
}

function appendTodayMoves(host, leagues) {
  const dynasty = leagues.filter(league => league.type === "Dynasty"), owned = new Map();
  for (const {item} of dynasty) for (const id of new Set((item.myRoster.players || []).map(String))) owned.set(id,(owned.get(id) || 0) + 1);
  if (!owned.size) return;
  if (!marketFiles.values.status) void loadMarketFile("values","./player_market_values.json",globalThis.SCCMarketValues.validValues).then(() => renderTodayOffseason());
  else if (marketFiles.values.status === "loading") void marketFiles.values.promise.then(() => renderTodayOffseason());
  const market = currentMarket(), {up,down} = globalThis.SCCTodayOffseason.valueMoves(market?.rows,owned);
  if (!up.length && !down.length) return;
  const box = todayBox(host,"Biggest value moves","your dynasty players"), columns = append(box,"div","","today-moves");
  for (const [title,rows] of [["Up",up],["Down",down]]) {
    if (!rows.length) continue;
    const group = append(columns,"div");
    append(group,"h4",title);
    for (const row of rows) {
      const button = append(group,"button","","today-move");
      button.type = "button";
      button.dataset.todayFocus = `move-${row.id}`;
      append(button,"span",row.position,`exposure-position pos-${row.position.toLowerCase()}`);
      const who = append(button,"span","","today-move-name");
      append(who,"strong",row.name);
      append(who,"span",plural(row.leagues,"league"));
      append(button,"span",marketTrendLabel(row),row.move > 0 ? "market-up" : "market-down");
      button.setAttribute("aria-label",`${row.name}, ${row.position}, ${row.move > 0 ? "up" : "down"} ${Math.abs(row.move)} points, in ${plural(row.leagues,"league")}. Open his card`);
      button.addEventListener("click",() => openTodayPlayer(row));
    }
  }
  append(box,"p","Market value, recent weeks against the weeks before.","today-box-text");
}

function renderTodayOffseason() {
  const host = $("todayOffseason");
  if (!host) return;
  const focus = host.contains(document.activeElement) ? document.activeElement.dataset.todayFocus : null;
  host.replaceChildren();
  const leagues = lineupsResting && loadedUsername ? todayLeagues() : [];
  if (leagues.length) {
    loadTodayDrafts(leagues);
    appendTodayDrafts(host,leagues);
    appendTodayRenewals(host,leagues);
    appendTodayMoves(host,leagues);
  }
  host.hidden = !host.childElementCount;
  if (focus) host.querySelector(`[data-today-focus="${CSS.escape(focus)}"]`)?.focus({preventScroll:true});
}

renderTodayOffseason();
