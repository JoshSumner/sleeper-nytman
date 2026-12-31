"use strict";

// Lineup checks in the Commissioner section (COMMISSIONER.3): this week's starters who
// can't play, and a report by manager of those and of clearly wrong choices. The rules are in lineup_checks.js.
// Loads before commissioner_view.js, which draws these rows. Read-only.

const LINEUPS_KEY = "scc_lineups_v3", MANAGERS_SHOWN = 10;
const newLineupChecks = () => ({status:"idle",file:null,weeks:new Map(),failed:0,all:false,view:"manager",opened:new Set(),results:null,directory:null});

// Lineups of finished weeks don't change, so each is requested once per browser.
function savedLineups() {
  try {
    const saved = JSON.parse(localStorage.getItem(LINEUPS_KEY));
    if (saved?.season === SEASON && saved.leagues && typeof saved.leagues === "object") return saved;
  } catch (_) { /* private mode or damaged: load them again */ }
  return {season:SEASON,leagues:{}};
}

const isBestBallLeague = league => Number(league.settings?.best_ball) === 1;
// Best ball leagues have no lineup to set.
const checkedLeagues = leagues => leagues.filter(({item}) => !isBestBallLeague(item.league));

async function loadLineupChecks(state, leagues) {
  const checks = state.lineups, account = accountVersion, current = () => state === commissionerState && checks === state.lineups && account === accountVersion;
  // The choices need the players' positions.
  if (checks.status !== "idle" || !playerDatabase) return;
  checks.status = "loading";
  checks.failed = 0;
  try {
    const file = globalThis.SCCLineupChecks.read(await getData("player_week_status.json"),SEASON);
    if (!current()) return;
    checks.file = file;
    const saved = savedLineups(), waiting = [];
    for (const {id,item} of checkedLeagues(leagues)) {
      const own = saved.leagues[id] ||= {}, last = Math.min(globalThis.SCCLineupChecks.regularWeeks(item.league),file?.through || 0);
      checks.weeks.set(id,own);
      for (let week = 1; week <= last; week++) if (!Array.isArray(own[week])) waiting.push([id,own,week,item.league]);
    }
    const before = waiting.length, projections = new Map();
    const projected = week => projections.get(week) || projections.set(week,getData(`${API}/projections/nfl/regular/${SEASON}/${week}`)).get(week);
    await Promise.all(Array.from({length:8},async () => {
      while (waiting.length && current()) {
        const [id,own,week,league] = waiting.shift();
        try {
          const near = [week,week - 2,week - 1,week + 1,week + 2].filter(other => other > 0 && other <= 18);
          const [lineups,stats,...around] = await Promise.all([getData(`${API}/league/${encodeURIComponent(id)}/matchups/${week}`),...near.map(projected)]);
          if ([stats,...around].some(answer => !answer || typeof answer !== "object")) throw new Error("No projections");
          const rows = globalThis.SCCLineupChecks.compact(lineups,{status:file,week,teamless:confirmedTeamlessPlayer,canFill:benchFits(league),points:player => weekProjection(player,stats,around,league)});
          if (!rows) throw new Error("No lineups");
          own[week] = rows;
        } catch (error) {
          checks.failed++;
          console.warn(`Lineups of Week ${week} unavailable:`,error);
        }
      }
    }));
    if (!current()) return;
    if (before) try { localStorage.setItem(LINEUPS_KEY,JSON.stringify(saved)); } catch (_) { /* full or blocked: they stay for this visit */ }
    checks.status = "ready";
  } catch (error) {
    if (!current()) return;
    checks.status = "failed";
    console.warn("Weekly player status unavailable:",error);
  }
  renderCommissioner();
}

// Whether a player may play in the starting spot with that index.
function benchFits(league) {
  const {lineupSlots:slotsOf,canFill} = globalThis.SCCBestBall, slots = slotsOf(league);
  return (id, index) => Boolean(slots[index]) && canFill(playerInfo(id).eligible,slots[index]);
}

// A finished week's projection in the league's scoring. Sleeper has none for a backup
// quarterback, but it also deletes the one of a player who was hurt in the game. So none
// is 0 only for a quarterback without one two weeks before and after, else unknown.
function weekProjection(player, stats, around, league) {
  const has = week => Number(week[player]?.pts_ppr) > 0;
  if (!has(stats)) return playerInfo(player).position !== "QB" || around.some(has) ? null : 0;
  const result = globalThis.NFLLeagueProjections.scoreLeagueProjection(stats[player],league.scoring_settings,playerInfo(player).position);
  return ["complete","baseline"].includes(result.status) && Number.isFinite(result.points) ? Math.round(result.points * 10) / 10 : null;
}

function lineupHistory(checks, leagues) {
  // Counted again when the player directory changes.
  if (checks.directory !== playerDatabase) Object.assign(checks,{directory:playerDatabase,results:null});
  return checks.results ||= globalThis.SCCLineupChecks.history(checkedLeagues(leagues).map(({id,name,item}) => ({
    id,name,canFill:benchFits(item.league),owners:new Map(item.rosters.map(roster => [roster.roster_id,roster.owner_id])),
    weeks:Object.entries(checks.weeks.get(id) || {}).map(([week,rows]) => [Number(week),rows])
      .filter(([week]) => week <= Math.min(globalThis.SCCLineupChecks.regularWeeks(item.league),checks.file.through))
  })),checks.file,confirmedTeamlessPlayer);
}

// This week's stats, only when a flagged starter's game has begun. Kept for two minutes.
const startedStats = {key:"",at:0,data:null,loading:false};
function playedNow(id) {
  const key = `${SEASON}:${currentNFLWeek}`, fresh = startedStats.key === key && Date.now() - startedStats.at < 120000;
  if (!fresh && !startedStats.loading) {
    startedStats.loading = true;
    getData(`${API}/stats/nfl/regular/${SEASON}/${currentNFLWeek}`).then(data => data,() => null).then(data => {
      Object.assign(startedStats,{key,at:Date.now(),data,loading:false});
      renderCommissioner();
    });
  }
  if (startedStats.key !== key || !startedStats.data) return null;
  return Number(startedStats.data[id]?.gp) > 0;
}

// Leagues whose regular season is on, with this week's starters who can't play.
function lineupAlerts(checks, leagues) {
  const module = globalThis.SCCLineupChecks;
  const open = checkedLeagues(leagues).filter(({item}) => lineupOpen(item) && currentNFLWeek != null && currentNFLWeek <= module.regularWeeks(item.league));
  let unknown = 0;
  const found = open.map(({name,nameOf,item}) => ({name,managers:item.rosters.map(roster => {
    const players = (Array.isArray(roster.starters) ? roster.starters : []).map(id => {
      const timing = playoffTiming(id), injury = playerDatabase?.[String(id)]?.injury_status;
      const player = {teamless:confirmedTeamlessPlayer(id),bye:currentBye(id) === "bye",injury,squad:checks.file?.squad.has(String(id)),timing,played:null};
      let state = module.now(id,player);
      if (state?.started) state = module.now(id,{...player,played:playedNow(String(id))});
      if (state?.reason === "?") unknown++;
      return state && state.reason !== "?" ? {id,...state,timing} : null;
    }).filter(Boolean);
    return {name:nameOf({id:roster.roster_id,ownerId:String(roster.owner_id ?? "")}),ownerId:roster.owner_id || `${name}:${roster.roster_id}`,players};
  }).filter(manager => manager.players.length)})).filter(league => league.managers.length);
  return {open:open.length,found,unknown,managers:new Set(found.flatMap(league => league.managers.map(manager => manager.ownerId))).size};
}

const starterName = id => String(id) === "0" ? "Empty slot" : playerInfo(id).name;
const reasonWords = (id, reason) => String(id) === "0" ? "" : globalThis.SCCLineupChecks.REASONS[reason];

// Each level has its own shape as well: a dot, a diamond and a ring. Filled was avoidable.
const LEVEL_WORDS = {red:["Red","Healthy replacement on the bench"],orange:["Orange","Much better player on the bench"],yellow:["Yellow","No replacement, or a late scratch"]};
function appendLevel(host, level, count = null) {
  const mark = append(host,"span","",`lineup-level is-${level}`);
  append(mark,"span",LEVEL_WORDS[level][0],"players-hidden-text");
  if (count !== null) append(mark,"strong",count);
}
// The one number of a manager, league or week.
function appendAvoidable(host, levels) {
  const words = append(host,"span","","lineup-count"), count = globalThis.SCCLineupChecks.avoidable(levels);
  append(words,"strong",count);
  words.append(" avoidable");
  if (!count) words.classList.add("is-none");
}

function appendStarters(host, players, extra) {
  const list = append(host,"ul","","lineup-starters");
  for (const player of players) {
    const line = append(list,"li");
    if (player.level) appendLevel(line,player.level);
    append(line,"span",starterName(player.id),"lineup-starter");
    const words = [reasonWords(player.id,player.reason),extra?.(player)].filter(Boolean).join(" · ");
    if (words) append(line,"span",words,"lineup-reason");
  }
}

function renderLineupAlerts(host, alerts) {
  if (!alerts.found.length) append(host,"p","Every starter in your leagues can play as of now.","commissioner-note");
  for (const league of alerts.found) {
    appendLeagueNameLabel(host,league.name,"h4","lineup-league");
    for (const manager of league.managers) {
      const box = append(host,"div","","lineup-manager");
      append(box,"span",manager.name,"commissioner-name");
      appendStarters(box,manager.players,player => player.started ? (player.timing === "final" ? "did not play" : "game started")
        : player.timing === "upcoming" ? shortTime(playerInfo(player.id).team,currentSchedule) : "");
    }
  }
  if (alerts.unknown) append(host,"p",`${alerts.unknown} ${alerts.unknown === 1 ? "starter" : "starters"} could not be checked after kickoff.`,"commissioner-note");
  append(host,"p","From Sleeper's status right now. Lineups can still change until each kickoff.","commissioner-note");
}

const times = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

// One manager over all leagues: whether it could be avoided, where, when and why.
function renderReportCard(host, manager, last) {
  const module = globalThis.SCCLineupChecks, card = module.card(manager), box = append(host,"div","","report-card");
  const facts = append(box,"dl","","report-facts");
  for (const level of module.LEVELS) {
    const line = append(facts,"div"), name = append(line,"dt");
    appendLevel(name,level,manager[level]);
    append(name,"span",LEVEL_WORDS[level][1]);
    append(line,"dd",`${manager.with[level]} of ${times(manager.lineups,"lineup")}`);
  }
  const grid = append(box,"div"), axis = append(grid,"div","","report-weeks report-axis");
  axis.setAttribute("aria-hidden","true");
  axis.style.setProperty("--weeks",last);
  for (let week = 1; week <= last; week++) append(axis,"span",week);
  for (const own of card.leagues) {
    const line = append(grid,"div","","report-league");
    appendLeagueNameLabel(line,own.league);
    appendAvoidable(line,own);
    const strip = append(grid,"div","","report-weeks");
    strip.style.setProperty("--weeks",last);
    strip.setAttribute("role","img");
    strip.setAttribute("aria-label",[...own.weeks].sort((a,b) => a[0] - b[0]).map(([week,found]) =>
      `Week ${week}: ${module.LEVELS.filter(level => found[level]).map(level => `${found[level]} ${level}`).join(", ")}`).join("; "));
    for (let week = 1; week <= last; week++) {
      const found = own.weeks.get(week), column = append(strip,"div");
      // One box per level, never a mixed one: each color adds up to its number above.
      for (const level of module.LEVELS) if (found?.[level]) append(column,"span",found[level],`is-${level}`);
      if (!found) append(column,"span","");
    }
  }
  const clean = manager.leagues - card.leagues.length;
  if (clean) append(box,"p",`Nothing in ${clean} other ${clean === 1 ? "league" : "leagues"} you run.`,"commissioner-note");
  const line = (name, words) => {
    const row = append(box,"p","","report-line");
    append(row,"span",name);
    row.append(words);
  };
  const {worst} = card;
  if (module.avoidable(worst)) line("Worst lineup",`Week ${worst.week}, ${module.avoidable(worst)} avoidable`);
  if (card.reasons.length) line("Could not play",card.reasons.map(([reason,count]) => `${module.REASONS[reason]} ${count}`).join(" · "));
  const often = (name, list) => list.length && line(name,list.slice(0,5).map(([id,count]) => `${starterName(id)} ${count}×`).join(", ") + (list.length > 5 ? ` and ${list.length - 5} more` : ""));
  often("Started again",card.repeats);
  often("Benched again",card.benched);
}

// The words beside a player of a finished week. Only red has the bare reason.
const caseWords = player => player.level === "orange" ? `over ${starterName(player.over)} +${(player.overPoints - player.points).toFixed(1)}`
  : player.level === "red" || player.reason === globalThis.SCCLineupChecks.LATE ? "" : player.bench ? "no replacement" : "bench not known";

// A row of the report that opens and stays open when it is drawn again. draw null: nothing to open.
function reportRow(list, checks, key, name, levels, draw) {
  const line = append(list,"li"), box = append(line,draw ? "details" : "div","","lineup-person"), head = append(box,draw ? "summary" : "div","",draw ? "" : "lineup-empty");
  box.dataset.lineupRow = key;
  append(head,"span",name,"commissioner-name");
  appendAvoidable(head,levels);
  if (!draw) return;
  const body = append(box,"div","","lineup-weeks");
  box.open = checks.opened.has(key);
  if (box.open) draw(body);
  box.addEventListener("toggle",() => {
    checks.opened[box.open ? "add" : "delete"](key);
    if (box.open && !body.hasChildNodes()) draw(body);
  });
}

const focusReport = selector => $("commissionerBody").querySelector(selector)?.focus({preventScroll:true});

function renderManagers(host, checks, result, nameOf) {
  const list = append(host,"ul","","lineup-people"), shown = checks.all ? result.managers : result.managers.slice(0,MANAGERS_SHOWN);
  for (const manager of shown) reportRow(list,checks,manager.key,nameOf(manager),manager,body => {
    renderReportCard(body,manager,result.last);
    append(body,"h4","Week by week","lineup-league");
    for (const entry of manager.entries) {
      const block = append(body,"div","","lineup-week"), line = append(block,"div","","lineup-week-head");
      append(line,"strong",`Week ${entry.week}`);
      appendLeagueNameLabel(line,entry.league);
      appendStarters(block,entry.players,caseWords);
    }
  });
  if (result.managers.length <= shown.length) return;
  const more = append(host,"button",`Show all ${result.managers.length} managers`,"rankings-more");
  more.type = "button";
  more.addEventListener("click",() => {
    const next = result.managers[shown.length].key;
    checks.all = true;
    renderCommissioner();
    focusReport(`[data-lineup-row="${CSS.escape(next)}"] summary`);
  });
}

function renderWeeks(host, checks, result, nameOf) {
  const list = append(host,"ul","","lineup-people");
  for (const week of globalThis.SCCLineupChecks.byWeek(result,result.last)) reportRow(list,checks,`week-${week.week}`,`Week ${week.week}`,week,week.leagues.length ? body => {
    for (const {league,managers} of week.leagues) {
      appendLeagueNameLabel(body,league,"h4","lineup-league");
      for (const {manager,players} of managers) {
        const box = append(body,"div","","lineup-manager");
        append(box,"span",nameOf(manager),"commissioner-name");
        appendStarters(box,players,caseWords);
      }
    }
  } : null);
}

function renderLineupHistory(host, state, result, nameOf) {
  const checks = state.lineups, byWeek = checks.view === "week";
  const views = append(host,"div","","rankings-sorts lineup-views");
  views.setAttribute("role","group");
  views.setAttribute("aria-label","Show the lineup report");
  for (const [view,words] of [["manager","By manager"],["week","By week"]]) {
    const button = append(views,"button",words);
    button.type = "button";
    button.dataset.lineupView = view;
    button.setAttribute("aria-pressed",String(checks.view === view));
    button.addEventListener("click",() => {
      checks.view = view;
      renderCommissioner();
      focusReport(`[data-lineup-view="${view}"]`);
    });
  }
  append(host,"p",`Weeks 1–${result.last} of the regular season.${byWeek ? "" : " Each column is a week, with a box and a number for each mark. Hollow boxes don't count as avoidable."}`,"commissioner-note");
  const key = append(host,"ul","","lineup-key");
  for (const [level,words] of [["red","Avoidable: could not play, and a healthy bench player fitted the spot"],["orange",`Avoidable: could play, but a bench player was projected for ${globalThis.SCCLineupChecks.GAP} or more points more`],
    ["yellow","Not avoidable: nobody on the bench fitted, or a late scratch (inactive shortly before kickoff, not listed as out)"]]) {
    const line = append(key,"li");
    appendLevel(line,level);
    append(line,"span",words);
  }
  (byWeek ? renderWeeks : renderManagers)(host,checks,result,nameOf);
  if (result.unknown) append(host,"p",`${times(result.unknown,"starter")} could not be checked and ${result.unknown === 1 ? "is" : "are"} not counted.`,"commissioner-note");
  append(host,"p","This does not improve a draft pick: Max PF counts the best possible lineup. Weekly status from nflverse.","commissioner-note");
}

// Draws both rows. leagues: [{id, name, nameOf, item}]; row: commissionerRow.
function renderLineupChecks(host, state, leagues, nameOf, row) {
  const checks = state.lineups;
  if (!checkedLeagues(leagues).length) return;
  void loadLineupChecks(state,leagues);
  const alerts = lineupAlerts(checks,leagues);
  if (alerts.open) row(host,"alerts",`Week ${currentNFLWeek} alerts`,alerts.managers ? times(alerts.managers,"manager") : "None",body => renderLineupAlerts(body,alerts),alerts.managers ? "is-alert" : "");
  if (["idle","loading"].includes(checks.status)) {
    row(host,"lineups","Lineup report","Counting…",body => append(body,"p","Reading the lineups of every finished week…","status"));
    return;
  }
  const result = checks.file ? {...lineupHistory(checks,leagues),last:Math.min(checks.file.through,Math.max(...checkedLeagues(leagues).map(({item}) => globalThis.SCCLineupChecks.regularWeeks(item.league))))} : null;
  const failed = checks.status === "failed" || checks.failed > 0;
  row(host,"lineups","Lineup report",checks.status === "failed" ? "Unavailable" : result ? `${result.red + result.orange} avoidable` : "No finished week yet",body => {
    if (result) renderLineupHistory(body,state,result,nameOf);
    else if (!failed) append(body,"p","The count starts when Week 1 is over.","commissioner-note");
    if (!failed) return;
    append(body,"p",checks.failed ? `${times(checks.failed,"lineup week")} could not be loaded and ${checks.failed === 1 ? "is" : "are"} missing from the count.` : "The weekly player status could not be loaded.","status");
    const retry = append(body,"button","Try again","rankings-more");
    retry.type = "button";
    retry.addEventListener("click",() => {
      Object.assign(checks,{status:"idle",results:null});
      renderCommissioner();
    });
  });
}
