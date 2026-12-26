"use strict";

// Season forecast (SEASON-FORECAST.1): the section under Team Outlook in an
// open dynasty league. Loads after app.js, pick_view.js and
// team_outlook_view.js; the math is in season_forecast.js.

const seasonProjections = new Map();     // season -> promise of the file, shared by all leagues
const seasonForecasts = new WeakMap();   // item -> entry, see seasonForecast()
const forecastOpen = new WeakMap();      // item -> {week, table, team}
const FORECAST_CHART = {left:36,right:318,top:12,bottom:122};

function loadSeasonProjections(season) {
  if (!seasonProjections.has(season)) {
    const promise = getData(`${API}/projections/nfl/regular/${encodeURIComponent(season)}`);
    seasonProjections.set(season,promise);
    // A failed file is asked for again the next time a league opens.
    promise.catch(() => seasonProjections.delete(season));
  }
  return seasonProjections.get(season);
}

// The league's season before this one, for the months without projections.
async function forecastPreviousSeason(league) {
  const id = String(league.previous_league_id ?? "");
  if (!id || id === "0") return null;
  const base = `${API}/league/${encodeURIComponent(id)}`;
  const [past,rosters,winners] = await Promise.all([getData(base),getData(`${base}/rosters`),getData(`${base}/winners_bracket`).catch(() => null)]);
  return past && Array.isArray(rosters) ? {league:past,rosters,winners} : null;
}

// Teams in the real playoffs, once Sleeper has set the bracket; otherwise null.
function forecastEntrants({league,winners}) {
  if (!Array.isArray(winners) || league.status === "in_season") return null;
  const {all} = globalThis.SCCPlayoffStatus.bracketEntrants(winners);
  return all.size === Number(league.settings.playoff_teams) ? new Set([...all].map(Number)) : null;
}

// Who gets the league's last playoff spot, from the newest season that tells:
// this one if it is over, or up to three before it. Null when none does.
async function forecastLastSpot(source) {
  const module = globalThis.SCCSeasonForecast, over = source.league.status !== "in_season";
  for (let season = source, tries = 0; season; tries++) {
    const rule = season !== source || over ? module.lastSpot(season) : null;
    if (rule || tries === 3) return rule;
    // An old season that was deleted leaves the rule unknown, nothing more.
    season = await forecastPreviousSeason(season.league).catch(() => null);
  }
  return null;
}

async function workOutForecast(item, entry, draw) {
  const module = globalThis.SCCSeasonForecast;
  let source = {league:item.league,rosters:item.rosters,winners:item.playoff?.winners};
  let projections = await loadSeasonProjections(source.league.season);
  if (!module.validProjections(projections)) {
    entry.waiting = String(source.league.season);
    source = await forecastPreviousSeason(source.league);
    if (source) projections = await loadSeasonProjections(source.league.season);
    if (!source || !module.validProjections(projections) || module.unsupported(source.league)) {
      entry.status = "waiting";
      return;
    }
  }
  const {league,rosters} = source, count = module.regularWeeks(league);
  const [rule,...weeks] = await Promise.all([forecastLastSpot(source),...Array.from({length:count},(_,i) =>
    getData(`${API}/league/${encodeURIComponent(league.league_id)}/matchups/${i + 1}`).then(rows => Array.isArray(rows) ? rows : []))]);
  const completed = Math.max(Number(league.settings.last_scored_leg) || 0,String(league.season) === SEASON ? lastCompletedNFLWeek() : 0);
  const season = module.read({league,rosters,weeks,completed,projections,rule,player:id => {
    const info = playerInfo(id);
    return info.eligible.length ? info.eligible : [String(info.position).toUpperCase()];
  }});
  if (season.error === "weeks") throw new Error("A finished week has no scores");
  if (season.error) {
    entry.status = season.error;
    return;
  }
  Object.assign(entry,{league,rosters,season,weeks:[],made:season.played === season.games ? forecastEntrants(source) : null});
  // The week on screen first, then the story, with a pause after each week so
  // the page stays responsive.
  for (const week of [season.played,...Array.from({length:season.played},(_,i) => i)]) {
    entry.weeks[week] = module.forecast(season,week,week === season.games ? {runs:1} : {});
    entry.status = "ready";
    if (week === season.played) draw();
    await new Promise(resolve => setTimeout(resolve,0));
  }
  entry.complete = true;
}

// entry: {status, waiting, league, rosters, season, weeks, made, complete}.
// weeks[n] is the forecast after n weeks. waiting is the season without
// projections; the entry then holds the season before it.
function loadSeasonForecast(item, draw) {
  const saved = seasonForecasts.get(item);
  if (saved && saved.status !== "failed") {
    if (!saved.complete) void saved.promise.then(draw);
    return;
  }
  const entry = {status:"loading"};
  seasonForecasts.set(item,entry);
  entry.promise = workOutForecast(item,entry,draw).catch(error => {
    console.warn("Season forecast unavailable",error);
    entry.status = "failed";
  }).then(() => { entry.complete = true; });
  void entry.promise.then(draw);
}

const forecastWhen = week => week ? `after Week ${week}` : "before Week 1";

function forecastRecord(entry, team, week) {
  if (week === entry.season.games) {
    const {wins,losses,ties} = entry.rosters.find(roster => Number(roster.roster_id) === team.rosterId).settings;
    return `${wins}-${losses}${Number(ties) ? `-${ties}` : ""}`;
  }
  const wins = Math.round(team.wins);
  return `${wins}-${entry.weeks[week].games - wins}`;
}

// One team's chance before Week 1 and after each week. The last one is what
// happened, and is missing until the bracket is set.
function forecastChances(entry, rosterId) {
  return entry.weeks.map(at => at.left ? at.teams.find(team => team.rosterId === rosterId).chance
    : entry.made ? Number(entry.made.has(rosterId)) : null).filter(chance => chance !== null);
}

function forecastSentence(context, team, week) {
  const {entry} = context, module = globalThis.SCCSeasonForecast;
  if (week === entry.season.games) {
    return `Finished ${forecastRecord(entry,team,week)}, ${ordinal(team.place)}` +
      (entry.made ? `. ${entry.made.has(team.rosterId) ? "Made" : "Missed"} the playoffs.` : ".");
  }
  const when = forecastWhen(week);
  return `${when[0].toUpperCase()}${when.slice(1)}: ${module.percent(team.chance)} to make the playoffs, projected ${forecastRecord(entry,team,week)}, ${ordinal(team.place)}.`;
}

function appendForecastChart(host, context, rosterId, name, picked, onPick) {
  const {entry} = context, module = globalThis.SCCSeasonForecast, {left,right,top,bottom} = FORECAST_CHART;
  const box = append(host,"div","","value-chart forecast-chart");
  if (!entry.complete) {
    append(box,"p","Working out the season…","status");
    return;
  }
  const chances = forecastChances(entry,rosterId), swing = module.swing(chances), games = entry.season.games;
  const says = (chance,week) => week === games ? chance ? "made it" : "missed" : module.percent(chance);
  append(box,"h4","Playoff chances by week");
  if (swing) {
    append(box,"p",`${swing.to > swing.from ? "▲" : "▼"} Biggest swing: Week ${swing.week}, ${says(swing.from,swing.week - 1)} to ${says(swing.to,swing.week)}`,
      `forecast-swing ${swing.to > swing.from ? "market-up" : "market-down"}`);
  }
  const x = week => left + week / games * (right - left), y = chance => bottom - chance * (bottom - top);
  const svg = svgNode(box,"svg",{viewBox:"0 0 328 146",role:"img",tabindex:0,
    "aria-label":`${name}: chance to make the playoffs, from ${says(chances[0],0)} before Week 1 to ${says(chances[chances.length - 1],chances.length - 1)} after Week ${chances.length - 1}. Left and right arrow keys read each week.`});
  for (const chance of [0,.5,1]) {
    svgNode(svg,"line",{x1:left,x2:right,y1:y(chance),y2:y(chance),class:"value-grid"});
    svgNode(svg,"text",{x:left - 6,y:y(chance) + 4,"text-anchor":"end"},`${chance * 100}%`);
  }
  for (let week = 0; week <= games; week += 2) {
    svgNode(svg,"text",{x:x(week),y:bottom + 17,"text-anchor":"middle",class:"value-day"},week ? String(week) : "Pre");
  }
  const path = (from,to) => chances.slice(from,to + 1).map((chance,i) => `${i ? "L" : "M"}${x(from + i).toFixed(1)} ${y(chance).toFixed(1)}`).join("");
  svgNode(svg,"path",{d:path(0,chances.length - 1),class:"value-line"});
  if (swing) svgNode(svg,"path",{d:path(swing.week - 1,swing.week),class:`forecast-swing-line ${swing.to > swing.from ? "is-up" : "is-down"}`});
  const guide = svgNode(svg,"line",{x1:left,x2:left,y1:top,y2:bottom,class:"value-guide",visibility:"hidden"});
  chances.forEach((chance,week) => svgNode(svg,"circle",{cx:x(week).toFixed(1),cy:y(chance).toFixed(1),r:3.5,class:"value-dot"}));
  const read = append(box,"p","Tap the chart to read a week.","value-read");
  read.setAttribute("aria-live","polite");

  let shown = picked ?? chances.length;
  const show = (week,tell = true) => {
    const next = Math.max(0,Math.min(chances.length - 1,week));
    if (tell && next === shown) return;
    shown = next;
    guide.setAttribute("x1",x(shown));
    guide.setAttribute("x2",x(shown));
    guide.setAttribute("visibility","visible");
    read.textContent = forecastSentence(context,entry.weeks[shown].teams.find(team => team.rosterId === rosterId),shown);
    if (tell) onPick?.(shown);
  };
  if (picked !== null && picked < chances.length) show(picked,false);
  const point = event => {
    const frame = svg.getBoundingClientRect();
    show(Math.round(((event.clientX - frame.left) / frame.width * 328 - left) / (right - left) * games));
  };
  svg.addEventListener("pointermove",point);
  svg.addEventListener("pointerdown",point);
  svg.addEventListener("keydown",event => {
    const step = {ArrowLeft:-1,ArrowRight:1}[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    show(shown + step);
  });
}

// Where the team's next first-round pick should land, and who has it.
function appendForecastPick(host, context, team) {
  const {item,entry,picks,nameOf,mine} = context;
  if (entry.waiting || !portfolioHasPicks(item) || picks?.status !== "ready") return;
  const season = Number(entry.league.season) + 1;
  const sold = picks.traded.find(row => String(row.season) === String(season) && Number(row.round) === 1 && Number(row.roster_id) === team.rosterId);
  const owner = Number(sold?.owner_id ?? team.rosterId);
  const row = append(host,"p","","forecast-fact");
  append(row,"span",`${season} 1st`,"forecast-fact-name");
  append(row,"span",`about ${globalThis.SCCPortfolioPicks.slotLabel(1,Math.round(team.slot))}` +
    (team.top3 >= .01 ? `, top 3: ${globalThis.SCCSeasonForecast.percent(team.top3)}` : "") +
    (owner === team.rosterId ? "" : `, traded to ${owner === mine ? "you" : nameOf(owner)}`));
}

// One team: the forecast now, or how the season ended, then its story.
function appendForecastTeam(host, context, rosterId, picked = null, onPick) {
  const {entry,nameOf,mine} = context, week = entry.season.played, at = entry.weeks[week];
  const team = at.teams.find(row => row.rosterId === rosterId), teams = at.teams.length, over = !at.left;
  const made = over && entry.made ? entry.made.has(rosterId) : null, record = forecastRecord(entry,team,week);
  const head = append(host,"p","","outlook-head");
  append(head,"span",over ? record : globalThis.SCCSeasonForecast.percent(team.chance),"outlook-score forecast-main");
  append(head,"span",!over ? "to make the playoffs" : made === null ? "Regular season over" : made ? "Made the playoffs" : "Missed the playoffs","outlook-label");
  append(head,"span",`${ordinal(team.place)} of ${teams}`,"outlook-place");
  if (!over) {
    const row = append(host,"p","","forecast-fact");
    append(row,"span","Projected","forecast-fact-name");
    append(row,"span",`${record}, likely ${Math.round(team.low)} to ${Math.round(team.high)} wins`);
    appendForecastPick(host,context,team);
  } else if (entry.weeks[0]) {
    const first = entry.weeks[0].teams.find(row => row.rosterId === rosterId);
    append(host,"p",forecastSentence(context,first,0),"outlook-note");
  }
  if (week) appendForecastChart(host,context,rosterId,rosterId === mine ? "You" : nameOf(rosterId),picked,onPick);
}

function appendForecastTable(host, context, state) {
  const {entry,nameOf,mine} = context, module = globalThis.SCCSeasonForecast;
  const box = append(host,"details","","outlook-table");
  box.open = state.table;
  const summary = append(box,"summary",""), note = append(box,"p","","outlook-note"), list = append(box,"ol","","outlook-teams");
  box.addEventListener("toggle",() => { state.table = box.open; });
  const paint = () => {
    const week = state.week ?? entry.season.played, at = entry.weeks[week], over = !at.left;
    summary.textContent = over ? "Final standings" : week === entry.season.played ? "Projected standings" : week ? `Week ${week} projections` : "Preseason projections";
    note.textContent = over ? "Regular season, by wins and then points scored." : `Projected record and chance to make the playoffs, ${forecastWhen(week)}.`;
    list.replaceChildren();
    const rows = [];
    const show = (row,button,team) => {
      const open = state.team === team.rosterId;
      button.setAttribute("aria-expanded",String(open));
      row.querySelector(".outlook-team-detail")?.remove();
      if (open) appendForecastTeam(append(row,"div","","outlook-team-detail"),context,team.rosterId);
    };
    for (const team of at.teams) {
      const row = append(list,"li","",team.rosterId === mine ? "outlook-mine-box" : ""), name = team.rosterId === mine ? "You" : nameOf(team.rosterId), record = forecastRecord(entry,team,week);
      const button = append(row,"button","",`outlook-team forecast-team${team.rosterId === mine ? " is-mine" : ""}`);
      const made = over && entry.made ? entry.made.has(team.rosterId) : null;
      button.type = "button";
      append(button,"span",String(team.place),"outlook-team-rank");
      append(button,"span",name,"outlook-team-name").title = name;
      append(button,"span",record,"forecast-team-record");
      append(button,"span",over ? made === null ? "" : made ? "In" : "Out" : module.percent(team.chance,true),"outlook-team-score");
      button.setAttribute("aria-label",`${ordinal(team.place)}: ${name}, ${over ? "finished" : "projected"} ${record}` +
        (!over ? `, ${module.percent(team.chance)} to make the playoffs` : made === null ? "" : made ? ", made the playoffs" : ", missed the playoffs"));
      button.addEventListener("click",() => {
        state.team = state.team === team.rosterId ? null : team.rosterId;
        for (const line of rows) show(...line);
      });
      rows.push([row,button,team]);
      show(row,button,team);
    }
  };
  paint();
  return paint;
}

function renderSeasonForecast(host, item) {
  const entry = seasonForecasts.get(item) || {status:"loading"};
  // A redraw must not take the keyboard away from the chart.
  const focused = host.contains(document.activeElement) && document.activeElement.matches("svg") && !document.activeElement.closest(".outlook-team-detail");
  host.replaceChildren();
  host.hidden = entry.status === "playoffs";
  const heading = append(host,"div","","portfolio-detail-heading");
  const over = entry.status === "ready" && entry.season.played === entry.season.games;
  append(heading,"h3",over ? "Season story" : "Season forecast","portfolio-detail-title");
  const waiting = `The ${entry.waiting} forecast starts when Sleeper posts season projections.`;
  if (entry.status !== "ready") {
    append(host,"p",{
      loading:"Loading season forecast…", waiting,
      rosters:"The forecast starts once every team can fill its starting lineup.",
      start:"No forecast: this league started after Week 1."
    }[entry.status] || "Season forecast is unavailable right now.","status");
    return;
  }
  append(heading,"span",over ? String(entry.league.season) : forecastWhen(entry.season.played),"forecast-when");
  const picks = portfolioPicksCache.get(String(item.league.league_id));
  const names = portfolioUsernames({rosters:entry.rosters},picks?.users || []);
  const me = item.myRoster?.owner_id;
  const mine = Number(entry.waiting
    ? entry.rosters.find(roster => me && (roster.owner_id === me || (roster.co_owners || []).includes(me)))?.roster_id
    : item.myRoster?.roster_id);
  const context = {item,entry,picks,mine,nameOf:id => names.get(id) || `Team ${id}`};
  if (!forecastOpen.has(item)) forecastOpen.set(item,{week:null,table:false,team:null});
  const state = forecastOpen.get(item);
  let paintTable = () => {};
  if (entry.season.ids.includes(mine)) {
    appendForecastTeam(host,context,mine,state.week,week => { state.week = week; paintTable(); });
  }
  if (!over && entry.weeks[entry.season.played].random) append(host,"p","Sleeper has not posted every opponent yet, so the forecast draws them at random.","outlook-note");
  if (!over && ["pre_draft","drafting"].includes(entry.league.status)) append(host,"p","The rookie draft is not done, so its players are not counted yet.","outlook-note");
  if (entry.season.pointsSpot) append(host,"p","Going by past brackets, this league gives its last playoff spot to the highest-scoring team not already in.","outlook-note");
  paintTable = appendForecastTable(host,context,state);
  if (entry.waiting) append(host,"p",waiting,"outlook-note");
  if (focused) host.querySelector("svg")?.focus();
}

// Dynasty leagues with playoffs only.
function appendSeasonForecast(host, item) {
  if (leagueType(item?.league || {}) !== "Dynasty" || globalThis.SCCSeasonForecast.unsupported(item.league) === "playoffs" || !playerDatabase) return;
  const section = append(host,"section","","team-outlook season-forecast");
  const draw = () => { if (section.isConnected) renderSeasonForecast(section,item); };
  loadSeasonForecast(item,draw);
  renderSeasonForecast(section,item);
  // Names and traded picks.
  if (portfolioHasPicks(item)) void loadPortfolioPicks(item).then(draw);
}
