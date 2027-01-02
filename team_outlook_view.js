"use strict";

// Team Outlook (TEAM-OUTLOOK.1, TEAM-OUTLOOK.2): the section at the top of an open dynasty
// league in Portfolio Summary. Loads after app.js and uses its data and
// helpers; the math is in team_outlook.js.

// Per loaded league, so an account change starts fresh.
const outlookResults = new WeakMap();   // item -> {inputs, outlook}
const outlookOpen = new WeakMap();      // item -> {table, team}

function outlookOpenState(item) {
  if (!outlookOpen.has(item)) outlookOpen.set(item,{table:false,team:null,mine:{position:null},theirs:{position:null}});
  return outlookOpen.get(item);
}

// Who played in the last five finished weeks, for all leagues: how long a player
// has been out. If a week can't load there are none, and nobody has missed more
// than a game that we know of.
const OUTLOOK_WEEKS = 5;
const outlookWeeks = {status:"",key:"",weeks:[],pending:null};
const playedWeekData = new Map();       // "season:week" -> promise

// Everybody at QB, RB, WR and TE who played in a finished week: also read by Close calls.
function loadPlayedWeek(week) {
  const key = `${SEASON}:${week}`;
  if (!playedWeekData.has(key)) {
    const positions = globalThis.SCCTeamOutlook.POSITIONS.map(position => `position[]=${position}`).join("&");
    playedWeekData.set(key,getData(`${STATS_API}/${SEASON}/${week}?season_type=regular&${positions}`).then(rows => {
      const played = (Array.isArray(rows) ? rows : []).filter(row => Number(row?.stats?.gp) > 0);
      if (!played.length) throw new Error(`No stats for week ${week}`);
      return played.map(row => ({id:String(row.player_id),team:normalizeTeam(row.team),opponent:normalizeTeam(row.opponent),stats:row.stats}));
    }).catch(error => { playedWeekData.delete(key); throw error; }));
  }
  return playedWeekData.get(key);
}

const loadOutlookWeek = week => loadPlayedWeek(week).then(rows => ({played:new Set(rows.map(row => row.id)),teams:new Set(rows.map(row => row.team))}));

function loadOutlookWeeks() {
  const last = lastCompletedNFLWeek(), key = `${SEASON}:${last}`;
  if (outlookWeeks.key === key) return outlookWeeks.pending;
  outlookWeeks.key = key;
  outlookWeeks.pending = Promise.all(Array.from({length:Math.min(OUTLOOK_WEEKS,last)},(_,i) => loadOutlookWeek(last - i)))
    .then(weeks => ({status:"ready",weeks}),error => {
      console.warn("Games missed unavailable",error);
      return {status:"failed",weeks:[]};
    }).then(result => { if (outlookWeeks.key === key) Object.assign(outlookWeeks,result); });
  return outlookWeeks.pending;
}

const outlookMissed = id => globalThis.SCCTeamOutlook.gamesMissed(id,playerInfo(id).team,outlookWeeks.weeks);

// Free agents who could start, best first by PPR points per game: on a team,
// healthy, and in a game lately, so nobody who lost his job.
let outlookAgents = {inputs:[],list:[]};
function outlookFreeAgents(item, byId) {
  const module = globalThis.SCCTeamOutlook, inputs = [playerDatabase,seasonStats,outlookWeeks.weeks];
  if (!inputs.every((input,i) => input === outlookAgents.inputs[i])) {
    const list = [];
    for (const [id,stats] of seasonStats) {
      const position = String(playerDatabase[id]?.position || "").toUpperCase(), games = Number(stats?.gp);
      if (!playerDatabase[id]?.team || !module.POSITIONS.includes(position) || !(games >= module.MIN_GAMES)) continue;
      if (globalThis.SCCBestBall.isOut(playerInfo(id)) || outlookMissed(id) > 1) continue;
      list.push({id,position,average:(Number(stats.pts_ppr) || 0) / games});
    }
    outlookAgents = {inputs,list:list.sort((a,b) => b.average - a.average)};
  }
  const owned = new Set(item.rosters.flatMap(roster => (roster.players || []).map(String)));
  // The league's own scoring decides between the best few.
  return module.POSITIONS.map(position => outlookAgents.list.filter(agent => agent.position === position && !owned.has(agent.id)).slice(0,8)
    .map(agent => outlookPlayer(agent.id,item.league,byId,false)).filter(player => player && player.points !== null)
    .sort((a,b) => b.points - a.points)[0]).filter(Boolean);
}

function outlookPlayer(id, league, byId, taxi) {
  const info = playerInfo(id), module = globalThis.SCCTeamOutlook;
  const skill = position => module.POSITIONS.includes(position);
  const position = [String(info.position).toUpperCase(),...info.eligible].find(skill);
  if (!position) return null;
  const out = globalThis.SCCBestBall.isOut(info), rate = years => globalThis.SCCPlayerRankings.ageRating(position,Number(info.age) + years);
  return {
    id, name:info.name, position, age:info.age, eligible:info.eligible.length ? info.eligible : [position],
    points:module.pointsPerGame(seasonStats.get(id),league.scoring_settings),
    value:byId.get(id)?.points ?? null,
    tier:byId.get(id)?.tier ?? null,
    rating:globalThis.SCCPlayerRankings.ageRating(position,info.age),
    // This season, and two more than Prime looks at, for the outlooks of the next two.
    ratings:Number(info.age) > 0 ? Array.from({length:module.YEARS + 2},(_,years) => rate(years)) : null,
    injury:info.injury, out, share:out ? module.playShare(info.injury,outlookMissed(id)) : 1, taxi
  };
}

// {status: "loading" | "failed" | "ready", outlook}. outlook is null when the
// season has too few games, or the league too few teams with players.
// savedOnly: "loading" instead of working it out now.
function teamOutlook(item, savedOnly = false) {
  const picks = portfolioHasPicks(item) ? portfolioPicksCache.get(String(item.league.league_id)) : {status:"ready",none:true};
  const values = marketFiles.values;
  const settled = !["Loading","Not loaded"].includes(seasonRanksStatus);
  if (settled && (!seasonStats.size || !playerDatabase) || values.status === "failed" || picks?.status === "failed") return {status:"failed"};
  // Slot prices are a refinement: if they cannot load, picks keep their round's price.
  const history = marketFiles.picks;
  if (!playerDatabase || !seasonStats.size || values.status !== "ready" || picks?.status !== "ready" ||
      !picks.none && !["ready","failed"].includes(history.status) || !outlookWeeks.status) return {status:"loading"};
  const inputs = [item.rosters,item.playoff?.winners,item.previous,playerDatabase,seasonStats,values.data,picks.none || picks,history.data,outlookWeeks.weeks];
  const saved = outlookResults.get(item);
  if (saved && saved.inputs.every((input,i) => input === inputs[i])) return {status:"ready",outlook:saved.outlook};
  if (savedOnly) return {status:"loading"};

  const market = globalThis.SCCMarketValues, trade = globalThis.SCCTrade;
  // Always the 4-week values, whatever is chosen on the Players tab.
  const byId = new Map(market.periodRows(values.data,market.pickPeriod(values.data,market.DEFAULT_PERIOD)).map(row => [row.id,row]));
  const priced = history.status === "ready"
    ? globalThis.SCCPickHistory.slotPrices(history.data,new Map([...byId].map(([id,row]) => [id,row.value]))) : null;
  const level = market.waiverLevel(values.data);
  const slots = priced && {season:priced.season,points:priced.prices.map(price => market.above(price,level))};
  const order = ownDraftOrder(item);
  const teams = item.rosters.map(roster => {
    const taxi = new Set((roster.taxi || []).map(String));
    const owned = picks.none ? [] : trade.rosterPicks({
      league:item.league, rosters:item.rosters, winners:item.playoff?.winners, previous:lastResults(item), order,
      traded:picks.traded, drafts:picks.drafts, rosterId:roster.roster_id
    });
    const pickList = owned.map(pick => ({
      key:`pick:${pick.season}:${pick.round}:${pick.originalRosterId}`, season:String(pick.season), estimated:pick.estimated, name:pick.text || globalThis.SCCPortfolioPicks.roundName(pick.round),
      points:globalThis.SCCTeamOutlook.pickPoints(pick,item.rosters.length,slots,
        byId.get(trade.pickAsset(pick,item.rosters.length,byId).id)?.points || 0)
    }));
    return {
      rosterId:Number(roster.roster_id), pickList,
      players:[...new Set((roster.players || []).map(String))].map(id => outlookPlayer(id,item.league,byId,taxi.has(id))).filter(Boolean),
      picks:pickList.reduce((total,pick) => total + pick.points,0)
    };
  });
  const outlook = globalThis.SCCTeamOutlook.evaluate({league:item.league,teams,wire:outlookFreeAgents(item,byId)});
  outlookResults.set(item,{inputs,outlook});
  return {status:"ready",outlook};
}

// The same teams as they look for next season: everyone healthy, and points per
// game lowered by what players of that age keep. Kept with the outlook it is from.
const nextOutlooks = new WeakMap();
function nextTeamOutlook(item, savedOnly = false) {
  const now = teamOutlook(item,savedOnly), module = globalThis.SCCTeamOutlook;
  if (!now.outlook) return now;
  if (!nextOutlooks.has(now.outlook)) {
    if (savedOnly) return {status:"loading"};
    const later = player => ({...player,out:false,ratings:player.ratings?.slice(1) ?? null,points:module.nextSeason(player.points,player.position,player.age)});
    nextOutlooks.set(now.outlook,module.evaluate({league:item.league,wire:now.outlook.wire.map(later),teams:now.outlook.teams.map(team => ({
      rosterId:team.rosterId, pickList:team.pickList, picks:team.raw.picks,
      players:team.players.map(later)
    }))}));
  }
  return {status:"ready",outlook:nextOutlooks.get(now.outlook)};
}

// And one season further, players another year older. Values and picks are today's.
const laterOutlooks = new WeakMap();
function laterTeamOutlook(item) {
  const next = nextTeamOutlook(item).outlook, module = globalThis.SCCTeamOutlook;
  if (!next) return null;
  if (!laterOutlooks.has(next)) {
    const older = player => ({...player,ratings:player.ratings?.slice(1) ?? null,
      points:module.nextSeason(player.points,player.position,Number(player.age) > 0 ? Number(player.age) + 1 : null)});
    laterOutlooks.set(next,module.evaluate({league:item.league,wire:next.wire.map(older),teams:next.teams.map(team => ({
      rosterId:team.rosterId, pickList:team.pickList, picks:team.raw.picks, players:team.players.map(older)
    }))}));
  }
  return laterOutlooks.get(next);
}

function appendOutlookPart(host, label, rank, teams, part) {
  const row = append(host,"li","","outlook-part");
  // The note at the bottom of the section explains Prime.
  append(row,"span",label === "Prime" ? "Prime*" : label,"outlook-part-name");
  append(row,"span",ordinal(rank),`outlook-part-rank ${portfolioRankColor(rank)}`);
  const bar = append(row,"span","","outlook-bar");
  bar.setAttribute("aria-hidden","true");
  append(bar,"span","",`outlook-bar-fill ${portfolioRankColor(rank)}`).style.width = `${Math.max(3,Math.round(part))}%`;
  append(row,"span",String(Math.round(part)),`outlook-part-score ${portfolioRankColor(rank)}`);
  row.setAttribute("aria-label",`${label}: ${ordinal(rank)} of ${teams}, ${Math.round(part)} out of 100`);
}

// The score line and the four bars. Trade Suggestions shows them too.
// record: wins and losses, where no row above has them.
function appendOutlookHead(host, team, teams, record = "") {
  const label = globalThis.SCCTeamOutlook.LABELS[team.label], head = append(host,"p","","outlook-head");
  append(head,"span",String(team.score),`outlook-score ${portfolioRankColor(team.rank)}`);
  append(head,"span",label,"outlook-label");
  append(head,"span",`${ordinal(team.rank)} of ${teams}${record && ` · ${record}`}`,"outlook-place");
  head.setAttribute("aria-label",`Score ${team.score} of 100, ${label}, ${ordinal(team.rank)} of ${teams}${record && `, record ${record}`}`);
  head.setAttribute("role","group");
}

function appendOutlookParts(host, outlook, team) {
  const teams = outlook.teams.length;
  const list = append(host,"ul","","outlook-parts");
  for (const [key,label] of [["lineup","Lineup"],["value","Value"],["depth","Depth"],["prime","Prime"]]) {
    if (!outlook.scored && (key === "value" || key === "prime")) continue;
    appendOutlookPart(list,label,team.ranks[key],teams,team.parts[key]);
  }
}

const outlookNames = list => list.length < 3 ? list.join(" and ") : `${list.slice(0,-1).join(", ")} and ${list.at(-1)}`;

// Which injuries lower which position scores, one line for the same players:
// "Drake Maye (Out) lowers QB from 80 to 60."
function outlookInjuries(outlook, team) {
  const lines = new Map();
  for (const group of outlook.groups) {
    const {hurt,score,healthy} = team.groups[group];
    if (!hurt.length) continue;
    const names = outlookNames(hurt.map(player => `${player.name} (${player.injury})`));
    if (!lines.has(names)) lines.set(names,{many:hurt.length > 1,drops:[]});
    lines.get(names).drops.push(`${group} from ${Math.round(healthy)} to ${Math.round(score)}`);
  }
  return [...lines].map(([names,{many,drops}]) => `${names} ${many ? "lower" : "lowers"} ${outlookNames(drops)}.`);
}

// What is behind the parts, in words. season: the one this outlook is for.
// brief: injuries and prime only, for the card in Trade Suggestions.
function appendOutlookFacts(host, outlook, team, season, {brief = false, mine = true} = {}) {
  const module = globalThis.SCCTeamOutlook, facts = outlookInjuries(outlook,team).map(line => ["Injuries",line]);
  if (outlook.scored && team.primeOf) {
    const years = team.prime.map((n,i) => i ? `${n} in ${season + i}` : `${n} of ${team.primeOf} ${season === Number(SEASON) ? "now" : `in ${season}`}`);
    facts.push(["In prime",`${years.join(", ")}${team.shortWindow ? ". Short title window." : ""}`]);
  }
  if (!brief) {
    if (outlook.scored) facts.push(["Top players",`${team.topTier} in market tiers 1 to ${module.TOP_TIER}`]);
    const extra = Object.entries(team.surplus).map(([position,players]) =>
      `${players.slice(0,3).map(player => player.name).join(", ")}${players.length > 3 ? ` and ${players.length - 3} more` : ""} (${position})`);
    if (extra.length) facts.push(["Extra",`${extra.join("; ")}. ${mine ? "You could trade them for lineup points." : "They could trade them."}`]);
    if (team.ranks.full !== team.ranks.lineup) facts.push(["Healthy",`Lineup would rank ${ordinal(team.ranks.full)} with nobody hurt in the league`]);
    if (team.noPoints.length) facts.push(["Not counted",`Under ${module.MIN_GAMES} games: ${team.noPoints.join(", ")}`]);
  }
  if (!facts.length) return;
  const list = append(host,"dl","","outlook-facts");
  facts.forEach(([name,text],i) => {
    // Two injury lines, one name.
    append(list,"dt",i && facts[i - 1][0] === name ? "" : name);
    append(list,"dd",text);
  });
}

// Every team at one position (or its picks): who is behind the score, in bold,
// and who else they have. Numbers are points per game, or a pick's points.
function appendOutlookLeague(host, context, position) {
  const {outlook,mine,nameOf,recordOf} = context, picks = position === "PICK";
  append(host,"p",picks ? "Each team's picks, and what each is worth in points." +
    (outlook.teams.some(team => team.pickList.some(pick => pick.estimated)) ? " Next year's slots are estimates." : "")
    : position === "FLEX" ? "Points per game. Flex starters are in bold, then the best of the bench."
    : `Points per game at ${position}. The score counts the players in bold.`,"outlook-note");
  const list = append(host,"ol","","outlook-league");
  for (const {team,rank,counted,others,more} of globalThis.SCCTeamOutlook.leagueAt(outlook,position)) {
    const row = append(list,"li","",team === mine ? "is-mine outlook-mine-box" : "");
    append(row,"span",ordinal(rank),`outlook-league-rank ${portfolioRankColor(rank)}`);
    const body = append(row,"div"), heading = append(body,"div","","outlook-league-heading"), season = recordOf(team.rosterId);
    append(heading,"span",`${team === mine ? "You" : nameOf(team.rosterId)}${picks ? "" : ` · ${Math.round(team.groups[position].score)}`}`,"outlook-team-name");
    if (season) append(heading,"span",`${season.record}${season.rank ? ` · ${ordinal(season.rank)}` : ""}`,
      `inline-league-record ${portfolioRankColor(season.rank)}`).title = `Record and estimated place in ${SEASON}`;
    // Name and number stay together on a line.
    const add = (line,entry,behindRank) => {
      const span = append(line,"span","",`outlook-entry${behindRank ? " counts" : ""}`);
      append(span,"span",entry.name);
      span.append(" ");
      append(span,"small",(entry.points === null ? "–" : picks ? Math.round(entry.points).toLocaleString("en-US") : entry.points.toFixed(1)) +
        (picks ? "" : entry.taxi ? " taxi" : entry.out ? " out" : ""));
      line.append(" ");
    };
    let line = null;
    if (picks) {
      for (const season of [...new Set(counted.map(pick => pick.season))].sort()) {
        line = append(body,"p","","outlook-league-players");
        append(line,"span",`${season}:`,"outlook-season");
        line.append(" ");
        counted.filter(pick => pick.season === season).forEach(pick => add(line,pick,true));
      }
    }
    line ??= append(body,"p","","outlook-league-players");
    if (!picks) {
      counted.forEach(player => add(line,player,true));
      others.forEach(player => add(line,player,false));
    }
    if (more) append(line,"small",counted.length || others.length ? `+${more} more` : `${more} at waiver level`);
    else if (!counted.length && !others.length) line.append(picks ? "No picks" : "Nobody");
  }
}

// One team's parts, position and pick ranks, and what is left out. `open` holds
// the position whose league list is open.
function appendOutlookTeam(host, context, team, open) {
  const {outlook} = context, module = globalThis.SCCTeamOutlook, teams = outlook.teams.length;
  appendOutlookParts(host,outlook,team);
  const boxes = append(host,"ul","","outlook-positions");
  boxes.setAttribute("aria-label",outlook.hasPicks ? "Position scores and draft pick rank" : "Position scores");
  const panel = append(host,"div","","outlook-league-panel"), buttons = [];
  const paint = () => {
    panel.replaceChildren();
    for (const [position,button] of buttons) button.setAttribute("aria-expanded",String(open.position === position));
    if (open.position) appendOutlookLeague(panel,context,open.position);
  };
  // group: a position's score, rank and what it is with everyone healthy.
  const box = (position,label,rank,ink,group) => {
    const button = append(append(boxes,"li"),"button","","outlook-position");
    button.type = "button";
    append(button,"span",label,ink);
    if (group) append(button,"strong",String(Math.round(group.score)),portfolioRankColor(rank));
    append(button,"span",ordinal(rank),portfolioRankColor(rank));
    if (group?.hurt.length) append(button,"small",`${Math.round(group.healthy)} healthy`);
    button.setAttribute("aria-label",`${label}: ${group ? `${Math.round(group.score)} out of 100, ` : ""}${ordinal(rank)} of ${teams}` +
      `${group?.hurt.length ? `, ${Math.round(group.healthy)} when healthy` : ""}. Compare all teams`);
    button.addEventListener("click",() => {
      open.position = open.position === position ? null : position;
      paint();
    });
    buttons.push([position,button]);
  };
  for (const group of outlook.groups) box(group,group,team.groups[group].rank,`pos-ink-${group.toLowerCase()}`,team.groups[group]);
  if (outlook.hasPicks) box("PICK","Picks",team.ranks.picks,"outlook-picks");
  if (buttons.every(([position]) => position !== open.position)) open.position = null;
  paint();
  appendOutlookFacts(host,outlook,team,context.season,{mine:team === context.mine});
}

function appendOutlookTable(host, context, state) {
  const {outlook,mine,nameOf,recordOf} = context;
  const module = globalThis.SCCTeamOutlook;
  const box = append(host,"details","","outlook-table");
  box.open = state.table;
  append(box,"summary",`All ${outlook.teams.length} teams`);
  box.addEventListener("toggle",() => { state.table = box.open; });
  const list = append(box,"ol","","outlook-teams");
  const show = (item,button,team) => {
    const open = state.team === team.rosterId;
    button.setAttribute("aria-expanded",String(open));
    item.querySelector(".outlook-team-detail")?.remove();
    if (open) appendOutlookTeam(append(item,"div","","outlook-team-detail"),context,team,state.theirs);
  };
  const rows = [];
  for (const team of outlook.teams) {
    const item = append(list,"li","",team === mine ? "outlook-mine-box" : ""), name = team === mine ? "You" : nameOf(team.rosterId), season = recordOf(team.rosterId);
    const button = append(item,"button","",`outlook-team${team === mine ? " is-mine" : ""}`);
    button.type = "button";
    append(button,"span",String(team.rank),"outlook-team-rank");
    const who = append(button,"span","","outlook-team-who");
    append(who,"span",name,"outlook-team-name").title = name;
    if (season) append(who,"span",`(${season.record})`,`inline-league-record ${portfolioRankColor(season.rank)}`);
    if (outlook.scored) {
      append(button,"span",module.LABELS[team.label],"outlook-team-label");
      append(button,"span",String(team.score),`outlook-team-score ${portfolioRankColor(team.rank)}`);
    }
    button.setAttribute("aria-label",`${ordinal(team.rank)}: ${name}` +
      (season ? `, record ${season.record}${season.rank ? `, ${ordinal(season.rank)} place` : ""}` : "") +
      (outlook.scored ? `, score ${team.score}, ${module.LABELS[team.label]}` : ""));
    button.addEventListener("click",() => {
      state.team = state.team === team.rosterId ? null : team.rosterId;
      state.theirs.position = null;
      for (const row of rows) show(...row);
    });
    rows.push([item,button,team]);
    show(item,button,team);
  }
}

function renderTeamOutlook(host, item) {
  host.replaceChildren();
  const heading = append(host,"div","","portfolio-detail-heading");
  const next = !seasonRunning();
  append(heading,"h3",next ? `${NEXT_SEASON} Outlook` : "Team Outlook","portfolio-detail-title");
  const {status,outlook} = portfolioOutlook(item);
  if (status !== "ready") {
    append(host,"p",status === "failed" ? "Team Outlook is unavailable right now." : "Loading Team Outlook…","status");
    return;
  }
  if (!outlook) {
    append(host,"p",`Team Outlook needs at least ${globalThis.SCCTeamOutlook.MIN_TEAMS} teams with players, and players with ${globalThis.SCCTeamOutlook.MIN_GAMES} games.`,"status");
    return;
  }
  const module = globalThis.SCCTeamOutlook, teams = outlook.teams.length;
  const mine = outlook.teams.find(team => team.rosterId === Number(item.myRoster?.roster_id));
  const entry = portfolioPicksCache.get(String(item.league.league_id));
  const names = portfolioUsernames(item,entry?.users || []), state = outlookOpenState(item);
  const context = {outlook,mine,nameOf:id => names.get(id) || `Team ${id}`,
    // {record, rank} in the season on screen, as in the Portfolio table; null when unknown.
    season:next ? Number(NEXT_SEASON) : Number(SEASON),
    recordOf:id => leagueRecord(item,item.rosters.find(roster => Number(roster.roster_id) === id))};
  if (mine) {
    if (outlook.scored) {
      appendOutlookHead(host,mine,teams);
      globalThis.appendTitleChance?.(host,item);
    }
    appendOutlookTeam(host,context,mine,state.mine);
  } else append(host,"p","Your team has no players to rate.","status");
  if (!outlook.scored) {
    append(host,"p","No score here: market values come from superflex leagues, and this league starts one quarterback.","outlook-note");
  }
  appendOutlookTable(host,context,state);
  if (next) append(host,"p",`For ${NEXT_SEASON}, with everyone healthy: ${SEASON} points per game, lowered by what players of that position and age usually lose by the next season.`,"outlook-note");
  if (outlook.scored) {
    append(host,"p","* Prime: how much of the lineup is at a good age for its position (rated 4 or 5) this year and the next two. " +
      "For the score and the bars, 50 is an average team in this league. For a position, 100 is the league's best players in every spot.","outlook-note outlook-footnote");
  }
}

// What Portfolio Summary goes by: once the season is over, the next one.
function portfolioOutlook(item, savedOnly = false) {
  return (seasonRunning() ? teamOutlook : nextTeamOutlook)(item,savedOnly);
}

// My team's rank for next season, the same way: undefined while it is worked out.
function outlookRowRank(item) {
  if (leagueType(item.league) !== "Dynasty") return null;
  const {status,outlook} = portfolioOutlook(item,true);
  if (status === "loading") return undefined;
  return outlook?.teams.find(team => team.rosterId === Number(item.myRoster?.roster_id))?.rank ?? null;
}

// The score in a closed league row: "…" until it is worked out, a dash when
// there is none.
function appendOutlookScore(row, item) {
  const cell = append(row,"span","","portfolio-standing-place outlook-row-score");
  if (leagueType(item.league) !== "Dynasty") {
    append(cell,"span","—","portfolio-rank-empty");
    return;
  }
  cell.dataset.outlookScore = String(item.league.league_id);
  paintOutlookScore(cell,item,true);
}

// The score a league row shows: undefined until it is worked out, null without one.
function outlookRowScore(item) {
  const {status,outlook} = portfolioOutlook(item,true);
  if (status === "loading") return undefined;
  const mine = outlook?.scored && outlook.teams.find(team => team.rosterId === Number(item.myRoster?.roster_id));
  return mine ? mine.score : null;
}

function paintOutlookScore(cell, item, savedOnly = false) {
  const {status,outlook} = portfolioOutlook(item,savedOnly);
  const mine = outlook?.teams.find(team => team.rosterId === Number(item.myRoster?.roster_id));
  const scored = mine && outlook.scored;
  cell.replaceChildren();
  cell.className = `portfolio-standing-place outlook-row-score ${scored ? portfolioRankColor(mine.rank) : ""}`.trim();
  cell.toggleAttribute("data-waiting",status === "loading");
  append(cell,"span",scored ? String(mine.score) : status === "loading" ? "…" : "—",scored ? "outlook-row-number" : "portfolio-rank-empty");
  const row = cell.closest(".portfolio-standing-toggle"), place = row?.querySelector("[data-outlook-rank]");
  if (place) {
    place.className = `portfolio-standing-place ${mine ? portfolioRankColor(mine.rank) : ""}`.trim();
    place.replaceChildren();
    append(place,"span",mine ? String(mine.rank) : status === "loading" ? "…" : "—",mine ? "portfolio-rank-chip" : "portfolio-rank-empty");
    if (mine) row.setAttribute("aria-label",`${row.getAttribute("aria-label")}, ranked ${ordinal(mine.rank)} of ${outlook.teams.length} for ${NEXT_SEASON}`);
  }
  if (!scored) return;
  const label = globalThis.SCCTeamOutlook.LABELS[mine.label];
  cell.title = `${label}, ${ordinal(mine.rank)} of ${outlook.teams.length}`;
  if (row) row.setAttribute("aria-label",`${row.getAttribute("aria-label")}, Team Outlook score ${mine.score}, ${label}`);
}

// Scores for the rows on screen, four leagues' picks at a time, with a pause
// after each league so the page stays responsive. A redraw calls this again;
// what is saved is painted at once, and the running pass finds the new rows.
let outlookFilling = false;
async function fillOutlookScores() {
  const visible = () => $("portfolioSection").open && document.body.dataset.activeTab === "teams";
  if (outlookFilling || !visible() || !seasonStats.size || !playerDatabase) return;
  const itemOf = cell => leagueData.find(item => String(item.league?.league_id) === cell.dataset.outlookScore);
  const waiting = () => [...$("portfolioStandings").querySelectorAll("[data-outlook-score][data-waiting]")];
  if (!waiting().length) return;
  outlookFilling = true;
  try {
    await Promise.all([
      marketFiles.values.status === "failed" || loadMarketFile("values","./player_market_values.json",globalThis.SCCMarketValues.validValues),
      marketFiles.picks.status === "failed" || loadPickHistory(),
      loadOutlookWeeks()
    ]);
    const taken = new Set();
    await Promise.all(Array.from({length:4},async () => {
      while (visible()) {
        const item = waiting().map(itemOf).find(found => found && !taken.has(found));
        if (!item) return;
        taken.add(item);
        if (portfolioHasPicks(item)) await loadPortfolioPicks(item);
        await new Promise(resolve => setTimeout(resolve,0));
        const cell = waiting().find(found => itemOf(found) === item);
        if (cell) paintOutlookScore(cell,item);
      }
    }));
    if (!waiting().length) {
      reorderPortfolioDynasties();
      renderPortfolioPlaces();
    }
  } finally {
    outlookFilling = false;
  }
}

document.addEventListener("scc:tab",event => {
  if (event.detail === "teams") void fillOutlookScores();
});

// Dynasty leagues only. The roster below asks for the values and the picks;
// season stats redraw the whole dashboard when they arrive.
function appendTeamOutlook(host, item) {
  if (leagueType(item?.league || {}) !== "Dynasty") return;
  const section = append(host,"section","","team-outlook");
  const draw = () => { if (section.isConnected) renderTeamOutlook(section,item); };
  renderTeamOutlook(section,item);
  if (portfolioOutlook(item).status !== "loading") return;
  void loadOutlookWeeks().then(draw);
  void loadMarketFile("values","./player_market_values.json",globalThis.SCCMarketValues.validValues).then(draw);
  if (!portfolioHasPicks(item)) return;
  void loadPortfolioPicks(item).then(draw);
  if (!marketFiles.picks.status || marketFiles.picks.status === "loading") void loadPickHistory().then(draw);
}
