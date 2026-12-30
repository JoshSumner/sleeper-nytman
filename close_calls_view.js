"use strict";

// CLOSE-CALLS.1, CLOSE-CALLS.2: draws what close_calls.js finds in the Lineup Suggestions
// league cards. Uses the helpers of app.js, the bars of the player card and the played
// weeks of Team Outlook.

// The lineup once every suggestion is followed, so a close call never argues with one.
function suggestedLineup(item, suggestions) {
  const slots = reviewedSlots(item).map(slot => ({...slot}));
  const seat = (index,id) => { const slot = slots.find(entry => entry.index === index); if (slot) slot.id = String(id); };
  for (const suggestion of suggestions) {
    if (!suggestion.incomingPlayerId) continue;
    for (const move of suggestion.moves || []) seat(move.toIndex,move.id);
    seat(suggestion.entrySlotIndex ?? suggestion.lineupSlotIndex,suggestion.incomingPlayerId);
  }
  return slots;
}

function buildCloseCalls(item, suggestions) {
  if (!currentDataReady || !playerDatabase || !item.myRoster) return [];
  const ids = value => (value || []).map(String), lineup = suggestedLineup(item,suggestions);
  // A starter a suggestion benches is an option like the others.
  const skip = new Set([...ids(item.myRoster.reserve),...ids(item.myRoster.taxi),...lineup.map(slot => slot.id)]);
  const open = id => isVerifiedLineupReplacement(id) && Number.isFinite(projectedPoints(id,item));
  return globalThis.SCCCloseCalls.find({
    slots:lineup.filter(slot => slot.id && slot.id !== "0" && open(slot.id)).map(slot => ({...slot,points:projectedPoints(slot.id,item)})),
    bench:[...new Set(ids(item.myRoster.players))].filter(id => !skip.has(id) && open(id)).map(id => ({id,points:projectedPoints(id,item)})),
    eligible:eligibleFor
  });
}

// ---- CLOSE-CALLS.2: what the players in a close call did this season ----

// "id:season:week" -> promise of his finished games, oldest first: {week, season, opponent, stats, projection}.
const closeCallGames = new Map();
// Opponents that are open, so drawing the list again keeps them open.
const closeCallOpen = new Set();
const CLOSE_CALL_WEEKS = 5, CLOSE_CALL_PAST = 2;

// Two small answers per player and season, shared by all leagues.
function loadCloseCallGames(id, season) {
  // A new week adds a game to this season.
  const key = `${id}:${season}:${season === SEASON ? currentNFLWeek : ""}`;
  if (!closeCallGames.has(key)) {
    const url = base => `${base}/player/${encodeURIComponent(id)}?season_type=regular&season=${encodeURIComponent(season)}&grouping=week`;
    closeCallGames.set(key,Promise.all([
      getData(url(STATS_API)),
      // Without his projections the points still stand.
      getData(url(PROJ_API)).catch(() => null)
    ]).then(([stats,projections]) => {
      if (!stats || typeof stats !== "object") throw new Error("Invalid games");
      return Object.entries(stats).filter(([,row]) => Number(row?.stats?.gp) > 0).map(([week,row]) => ({
        week:Number(week),season:String(season),opponent:normalizeTeam(row.opponent),stats:row.stats,projection:projections?.[week]?.stats ?? null
      })).sort((a,b) => a.week - b.week);
    }).catch(error => { closeCallGames.delete(key); throw error; }));
  }
  return closeCallGames.get(key);
}

// In the league's own scoring, like the projection next to his name.
function scoredCloseCallGame(game, position, item) {
  const settings = item.league.scoring_settings;
  const result = game.projection && globalThis.NFLLeagueProjections?.scoreLeagueProjection(game.projection,settings,position);
  return {...game,points:globalThis.SCCCloseCalls.leaguePoints(game.stats,settings),
    projected:["complete","baseline"].includes(result?.status) && Number.isFinite(result.points) ? result.points : null};
}

const closeCallSeason = (id, item, season = SEASON) => loadCloseCallGames(id,season).then(games =>
  games.filter(game => season !== SEASON || game.week < currentNFLWeek).map(game => scoredCloseCallGame(game,playerInfo(id).position,item)));

// The last weeks of everybody who played, for all the players of a league card.
function closeCallWeeks(item) {
  const last = lastCompletedNFLWeek(), settings = item.league.scoring_settings, module = globalThis.SCCCloseCalls;
  return Promise.all(Array.from({length:Math.min(CLOSE_CALL_WEEKS,last)},(_,i) => loadPlayedWeek(last - i).then(rows => ({week:last - i,rows:rows.map(row => ({
    id:row.id,team:row.team,opponent:row.opponent,points:module.leaguePoints(row.stats,settings),
    position:globalThis.SCCPlayerRankings.listPosition({position:playerDatabase?.[row.id]?.position,fantasy_positions:playerDatabase?.[row.id]?.fantasy_positions})
  }))}))));
}

function appendCloseCallSeason(host, name, season) {
  const {NAMES} = globalThis.SCCCloseCalls;
  if (!season) { append(host,"p","No games this season.","close-call-none"); return; }
  const count = `${season.games} ${season.games === 1 ? "game" : "games"}`;
  appendShareBar(host,season.shares,NAMES,`${name}, ${count} this season`,{unit:"",least:.01});
  append(host,"p",`${count}, ${season.average.toFixed(1)} points a game`,"close-call-none");
  const table = append(host,"table","","close-call-games"), head = append(append(table,"thead"),"tr"), body = append(table,"tbody");
  append(head,"th",season.last.length === 1 ? "Last game" : `Last ${season.last.length}`).scope = "col";
  for (const game of season.last) { const cell = append(head,"th",`W${game.week}`); cell.scope = "col"; cell.setAttribute("aria-label",`Week ${game.week}`); }
  const points = append(body,"tr"), projected = append(body,"tr");
  append(points,"th","Points").scope = append(projected,"th","Projected").scope = "row";
  for (const game of season.last) {
    append(points,"td",formatPoints(game.points),game.projected === null ? "" : game.points >= game.projected ? "market-up" : "market-down");
    append(projected,"td",formatPoints(game.projected));
  }
}

// "vs PIT": what the best at his position scored against his next opponent, and his own last game there.
function appendCloseCallOpponent(host, {id,position,name}, weeks, item) {
  const game = scheduleInfo(playerInfo(id).team,currentSchedule), team = game.opponent;
  const found = team && globalThis.SCCCloseCalls.against(weeks,team,position);
  if (!found) return;
  const key = `${item.league.league_id}:${id}`, box = append(host,"details","","close-call-opponent"), summary = append(box,"summary");
  const place = found.place <= found.fromMost ? [found.place,"fewest"] : [found.fromMost,"most"];
  append(summary,"b",`${game.home ? "vs" : "@"} ${team}`);
  const top = globalThis.SCCCloseCalls.TOP[position], best = top === 1 ? `top ${position}` : `top ${top} ${position}s`;
  summary.append(` ${best} ${top === 1 ? "averages" : "average"} ${found.average.toFixed(1)}, ${place[0] === 1 ? "" : `${ordinal(place[0])} `}${place[1]}`);
  box.open = closeCallOpen.has(key);
  box.addEventListener("toggle",() => { closeCallOpen[box.open ? "add" : "delete"](key); });
  drawWhenOpen(box,() => {
    const own = append(box,"p","Loading earlier games…","close-call-last"), list = append(box,"table","","close-call-against");
    append(list,"caption",`${best[0].toUpperCase()}${best.slice(1)} against ${team}, last ${found.games.length === 1 ? "game" : `${found.games.length} games`}`);
    const body = append(list,"tbody");
    for (const {week,best} of found.games) (best.length ? best : [null]).forEach((row,i) => {
      const line = append(body,"tr");
      if (!i) Object.assign(append(line,"th",`W${week}`),{scope:"row",rowSpan:best.length || 1});
      const who = append(line,"td",row ? playerInfo(row.id).name : `No ${position} played`);
      if (row) append(who,"span",` ${row.team}`);
      append(line,"td",row ? formatPoints(row.points) : "—");
    });
    lastCloseCallMeeting(id,team,item).then(({game,since}) => {
      own.textContent = game ? `${name} last faced ${team} in Week ${game.week}${game.season === SEASON ? "" : ` of ${game.season}`}: ${formatPoints(game.points)} points${game.projected === null ? "" : `, projected ${formatPoints(game.projected)}`}.`
        : `${name} has not faced ${team} in ${since}, ${since + 1} or ${SEASON}.`;
    }).catch(() => { own.textContent = `${name}'s earlier games did not load.`; });
  });
}

// This season, then the two before it, one at a time.
async function lastCloseCallMeeting(id, team, item) {
  const first = Number(SEASON) - CLOSE_CALL_PAST;
  for (let season = Number(SEASON); season >= first; season -= 1) {
    const game = (await closeCallSeason(id,item,String(season))).filter(game => game.opponent === team).pop();
    if (game) return {game};
  }
  return {game:null,since:first};
}

// players: {id, label, start, points, note}. Each with his projection, his season and his opponent.
function appendCloseCallPlayers(parent, players, item, weeks) {
  const {POSITIONS,NAMES,season} = globalThis.SCCCloseCalls, host = append(parent,"div","","start-chances");
  const list = append(host,"div","","start-chance-list");
  for (const {id,label,start,points,note} of players) {
    const player = playerInfo(id), row = append(list,"div","","start-chance"), head = append(row,"div","","start-chance-head"), line = append(head,"div","","start-chance-line");
    append(line,"small",label,start ? "green" : "");
    append(line,"strong",player.name);
    append(line,"span",[player.position,player.team,note].filter(Boolean).join(" · "),"start-chance-meta");
    if (injuryPriority(player.injury) === "questionable") append(line,"span","Q","tag orange").setAttribute("aria-label","Questionable");
    append(head,"b",`${formatPoints(points)}${estimateTag(id,item)}`,"start-chance-points").setAttribute("aria-label",`${formatPoints(points)} projected points${estimateTag(id,item)}`);
    if (!POSITIONS.includes(player.position)) continue;
    const own = append(row,"div","","close-call-season"), opponent = append(row,"div","","close-call-against-host");
    append(own,"p","Loading games…","close-call-none");
    closeCallSeason(id,item).then(games => { own.replaceChildren(); appendCloseCallSeason(own,player.name,season(games)); })
      .catch(() => { own.replaceChildren(); append(own,"p","This season's games did not load.","close-call-none"); });
    weeks.then(data => appendCloseCallOpponent(opponent,{id,position:player.position,name:player.name},data,item))
      .catch(() => append(opponent,"p","The opponent's last games did not load.","close-call-none"));
  }
  appendShareKey(host,NAMES);
}

function appendCloseCalls(section, calls, item) {
  append(section,"h4","Close calls");
  append(section,"p","Within 2 projected points of a starter. The bars show each player's games this season in this league's scoring.","suggestion-note");
  const weeks = closeCallWeeks(item);
  for (const call of calls) {
    const group = append(section,"div","","close-call");
    append(group,"div",displayPosition(call.slot),"close-call-slot");
    appendCloseCallPlayers(group,[
      {id:call.id,label:"START",start:true,points:call.points},
      ...call.options.map(({id,points,steps}) => ({id,label:"BENCH",points,note:steps > 1 ? `${steps} moves` : ""}))
    ],item,weeks);
  }
}

const closeCallCount = count => `${count} close ${count === 1 ? "call" : "calls"}`;

// Drawn when a league card opens, so a page of closed cards stays quick.
function drawWhenOpen(card, draw) {
  let drawn = false;
  const run = () => { if (card.open && !drawn) { drawn = true; draw(); } };
  card.addEventListener("toggle",run);
  run();
}
