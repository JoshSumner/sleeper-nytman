"use strict";

// Week (CHOPPED.2): the first part of an open Chopped league, while my team is in it. What to
// do with the money, my danger to be chopped this week, and all teams with both. Everyone
// with a Chopped league sees it. The math is in chopped_odds.js. It works with the week's
// projections the app has loaded anyway, and does not change with points already scored.
// Loads before chopped_view.js, which calls it.

const CHOPPED_PHASES = {hold:"Hold",build:"Build",push:"Push",danger:"In danger",final:"Final"};
const CHOPPED_SCORED = ["QB","RB","WR","TE"];
const choppedWeeks = new WeakMap();   // rosters -> {stats, players, week, result}
let choppedByes = null;               // team -> bye week, once loaded

const choppedPercent = risk => risk < .01 ? "<1%" : risk > .99 ? ">99%" : `${Math.round(risk * 100)}%`;
const choppedFaab = row => row.budget > 0 && Number(row.league.settings?.waiver_type) === 2;
const choppedAliveTeams = rosters => rosters.filter(team => !(Number(team.settings?.eliminated) > 0));

// A rehearsal of a finished week knows only today's injuries, so it leaves them out.
const choppedOut = id => !previewWeek && globalThis.SCCBestBall.isOut(playerInfo(id));

// A player's projection in the league's scoring. Kickers and defenses have Sleeper's
// standard points, because their scoring is not worked out in the app. No projection
// means he is not expected to play. unknown: there is one that can't be scored in full;
// Sleeper's own points then only tell whether he could be in the best lineup.
function choppedPoints(id, item) {
  const stats = currentProjectionStats.get(String(id)), info = playerInfo(id);
  if (!stats || choppedOut(id) || !(Number(stats.pts_ppr) > 0)) return {points:0};
  if (["K","DEF"].includes(info.position)) return {points:Number(stats.pts_ppr)};
  // A fullback or a two-way player counts where he can be started.
  const position = [info.position,...info.eligible].find(place => CHOPPED_SCORED.includes(place));
  if (!position) return {points:0};
  const result = globalThis.NFLLeagueProjections.scoreLeagueProjection(stats,item.league.scoring_settings,position);
  return ["complete","baseline"].includes(result.status) && Number.isFinite(result.points) ? {points:result.points,rough:result.estimated} : {points:Number(stats.pts_ppr),unknown:true};
}

// The week of a league I am still in: chopped_odds.js's week() and what is around it, or
// {why} when there is nothing to say. null when the season is over for my team.
function choppedWeek(row) {
  if (row.over || !row.item || row.chop?.status !== "alive" || !row.drafted) return null;
  const week = Number(currentNFLWeek), kept = choppedWeeks.get(row.rosters);
  if (kept && kept.stats === currentProjectionStats && kept.players === playerDatabase && kept.week === week) return kept.result;
  const result = workOutChoppedWeek(row,week);
  if (currentDataReady && playerDatabase) choppedWeeks.set(row.rosters,{stats:currentProjectionStats,players:playerDatabase,week,result});
  return result;
}

function workOutChoppedWeek({item,league,rosters,mine}, week) {
  if (!currentDataReady || !playerDatabase) return {why:"This week's projections are not loaded yet."};
  const odds = globalThis.SCCChoppedOdds, ball = globalThis.SCCBestBall, slots = ball.lineupSlots(league), alive = choppedAliveTeams(rosters);
  if (!slots.length || slots.some(slot => !ball.canFill([...CHOPPED_SCORED,"K","DEF"],slot))) return {why:"This league starts defensive players, and there are no projections for them."};
  const gone = rosters.map(team => Number(team.settings?.eliminated) || 0), last = Math.max(0,...gone);
  // The chop of this week is done. One that came late is filed under this week too, but
  // then the week before has none.
  if (last === week && (week === 1 || gone.includes(week - 1))) return {why:`The chop of week ${week} is done and you are still in. Your danger in week ${week + 1} shows once that week begins.`};
  let rough = false, unknown = false;
  const teams = alive.map(team => {
    const players = new Map((team.players || []).map(String).map(id => [id,{id,eligible:playerInfo(id).eligible,...choppedPoints(id,item)}]));
    const best = ball.bestLineup(slots,[...players.values()]);
    for (const id of best.ids) {
      if (players.get(id)?.unknown) unknown = true;
      if (players.get(id)?.rough) rough = true;
    }
    return {id:Number(team.roster_id),points:best.total,team};
  });
  if (unknown) return {why:"Some projections can't be scored with this league's rules."};
  const found = odds.week(teams,Number(mine.roster_id),odds.chopsAWeek(rosters,alive.length));
  if (!found) return {why:"A team has no projected points this week, so the danger is unknown."};
  return {...found,week,left:alive.length,rough,late:last > 0 && last < week - 1 ? week - 1 : 0,phase:odds.phase(alive.length,found.chops,found.danger)};
}

// Without them nothing is said about byes.
function loadChoppedByes() {
  if (!choppedByes) void loadSeasonByes().then(byes => { if (!choppedByes) { choppedByes = byes; drawChopped(); } }).catch(() => {});
}

// My usual starters, by points a game, whose team is off this week.
function choppedOnBye({league,mine}, week) {
  if (!choppedByes) return [];
  const ball = globalThis.SCCBestBall, players = (mine.players || []).map(String).filter(id => !choppedOut(id))
    .map(id => ({id,eligible:playerInfo(id).eligible,points:seasonPprRanks.get(id)?.ppg ?? null}));
  return ball.bestLineup(ball.lineupSlots(league),players).ids.filter(id => id !== "0" && choppedByes.get(normalizeTeam(playerInfo(id).team)) === week);
}

// {head, text}: what to do with the money.
function choppedAdvice(row, found) {
  const {phase,left,chops} = found, money = choppedFaab(row), spent = money ? Math.round(100 - 100 * row.leftOf(row.mine) / row.budget) : 0;
  const part = globalThis.SCCChopped.typical(row.rosters.length)?.[found.week - 1], compared = part === undefined ? `You have spent ${spent}%.` : `You have spent ${spent}%, a typical finalist ${Math.round(100 - 100 * part)}% by now.`;
  if (phase === "final") return {head:"You are in the final.",text:money ? "Only the higher score counts now. Use all the money you have left." : "Only the higher score counts now."};
  if (phase === "danger") {
    const more = Math.ceil(found.even - found.mine.points), need = more > 0 ? `About ${plural(more,"more point")} would make you as safe as the average team. ` : "";
    const head = `you are ${found.place === 1 ? "the most likely" : `the ${ordinal(found.place)} most likely`} to be chopped.`;
    if (!money) return {head:head[0].toUpperCase() + head.slice(1),text:need.trim()};
    if (row.leftOf(row.mine) <= 0) return {head:head[0].toUpperCase() + head.slice(1),text:`${need}You have no money left, so look for free players.`};
    return {head:`Spend now: ${head}`,text:`${need}${globalThis.SCCChoppedOdds.phase(left,chops,false) === "hold" ? "Spend enough for that, but not everything: up to a fifth of the budget worked best." : "Good players are cheap by now, so get the points you need."}`};
  }
  if (!money) return null;
  if (phase === "hold") return {head:"Hold your money.",text:`You look safe enough this week, and prices fall fast ${row.rosters.length === 18 ? "after week 8" : "as teams leave"}. ${compared}`};
  if (phase === "build") return {head:"Build your final lineup.",text:`Good players cost far less than in September. Buy starters who will still help at the end. ${compared}`};
  return {head:"Push: use all of it.",text:`Money left after the final is worth nothing. Buy for this week's games. ${compared}`};
}

// Every team as a dot over its projected points.
function drawChoppedStrip(host, found) {
  const points = found.rows.map(team => team.points), low = Math.min(...points,found.even) - 3, high = Math.max(...points,found.even) + 3, at = value => `${(100 * (value - low) / (high - low)).toFixed(1)}%`;
  const strip = append(host,"div","","chopped-strip"), dot = (value, kind) => { append(strip,"i","",kind).style.left = at(value); };
  strip.setAttribute("role","img");
  strip.setAttribute("aria-label",`Projected points of all ${found.left} teams, from ${Math.round(Math.min(...points))} to ${Math.round(Math.max(...points))}. You: ${Math.round(found.mine.points)}. Average danger: ${Math.round(found.even)}.`);
  for (const team of found.rows) if (team !== found.mine) dot(team.points,"is-team");
  dot(found.even,"is-even");
  dot(found.mine.points,"is-you");
  const legend = append(host,"p","","chopped-legend chopped-strip-key");
  append(legend,"span","You","is-you");
  append(legend,"span","Other teams","is-team");
  append(legend,"span","Average danger","is-even");
}

function drawChoppedWeek(host, row, entry) {
  const found = choppedWeek(row);
  if (found.why) return append(host,"p",found.why,"status");
  const {rows,mine,final,chops,week,left} = found, money = choppedFaab(row), advice = choppedAdvice(row,found);
  if (advice) {
    const box = append(host,"p","",`chopped-advice is-${found.phase}`);
    append(box,"strong",advice.head);
    box.append(` ${advice.text}`);
  }
  const off = choppedOnBye(row,week);
  if (off.length) append(host,"p",`On bye: ${off.map(id => choppedPlayer(id).brief.replaceAll(" ","\u00a0")).join(", ")}.`,"partner-note");
  if (!final) {
    const numbers = append(host,"div","","chopped-numbers"), number = (value,words,kind = "") => { const box = append(numbers,"p"); append(box,"b",value,kind); append(box,"span",words); };
    number(choppedPercent(mine.risk),`danger to be chopped in week ${week}`,found.danger ? "is-danger" : "");
    number(String(Math.round(mine.points)),"your projected points");
    number(String(Math.round(found.even)),"is average danger");
    drawChoppedStrip(host,found);
  }
  const table = append(host,"table","","chopped-table chopped-teams"), heads = append(append(table,"thead"),"tr"), body = append(table,"tbody");
  for (const words of ["Team","Points",...(final ? [] : ["Danger"]),...(money ? ["Money"] : [])]) append(heads,"th",words).scope = "col";
  for (const team of [...rows].sort((a,b) => final ? b.points - a.points : b.risk - a.risk)) {
    const line = append(body,"tr","",team === mine ? "is-mine" : ""), rest = row.leftOf(team.team);
    append(line,"th",choppedName(row,entry,team.id)).scope = "row";
    append(line,"td",String(Math.round(team.points)));
    if (!final) append(line,"td",choppedPercent(team.risk),team === mine && found.danger ? "is-danger" : "");
    if (!money) continue;
    const cell = append(line,"td",choppedMoney(rest));
    append(append(cell,"i"),"i").style.width = `${Math.max(0,Math.min(100,100 * rest / row.budget))}%`;
  }
  const notes = [];
  if (money) notes.push(`The most anyone can bid against you is ${choppedMoney(Math.max(0,...rows.filter(team => team !== mine).map(team => row.leftOf(team.team))))}.`);
  if (!final) notes.push(`A final score of ${Math.round(found.safe)} should be safe 19 times in 20.`);
  if (chops > 1) notes.push(`This league usually chops ${chops} teams a week.`);
  if (found.late) notes.push(`The chop of week ${found.late} is not in yet, so there may be a team too many.`);
  if (found.rough) notes.push("Some projections are estimates, because Sleeper doesn't project everything this league scores.");
  notes.push("Points are projections of each team's best lineup. They don't change with points already scored.");
  append(host,"p",notes.join(" "),"partner-note chopped-small");
}
