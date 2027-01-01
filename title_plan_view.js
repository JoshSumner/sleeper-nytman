"use strict";

// "Build my plan" (TITLE-PROFILE.2): in an open league of Title Profile, up to three
// fair trades that raise my chance to reach the championship game most for the league's
// goal, when to make each, and what would lower the chance. Loads after title_profile_view.js; the teams, goals
// and trade boxes are those of Trade Suggestions, the math is in title_plan.js.
// Read-only: nothing is sent to Sleeper, and nothing extra is asked from it.

const PLAN_TIME_KEY = "scc_plan_ms_v1";
const PLAN_MS = 230;                  // for one manager on a phone, until this device has made a plan
const PLAN_BIG = .15;                 // a jump that few teams of the test made
const titlePlans = new WeakMap();     // item -> Map goal -> {inputs, plan} or {inputs, failed}
let titlePlanRun = null;              // the plan being worked out: {item, goal, move, checked, of, per, left}

const planPercent = chance => globalThis.SCCTitleChance.percent(chance);

// "about 1 in 6 to 1 in 4", from the percents on screen; in percent where that would say
// the same twice or be far off, as "1 in 2" for 40%.
function planOdds(before, after) {
  const round = chance => Math.max(1,Math.round(100 * chance)), [from,to] = [before,after].map(chance => Math.round(100 / round(chance)));
  return from === to || Math.max(before,after) > .35 ? `${planPercent(before)} to ${planPercent(after)}` : `about 1 in ${from} to 1 in ${to}`;
}

// "8% → 12%"; under one point is about the same.
function planChange(before, after) {
  if (Math.abs(after - before) < .01) return `${planPercent(before)}, about the same`;
  return `${planPercent(before)} → ${planPercent(after)}`;
}

// What a plan depends on besides the goal: a new day can change when to trade.
const planInputs = (item, known, league) => [league,known.market.period.days,marketFiles.values.data,tradePicks(item),known.season.key,new Date().toDateString()];

function savedTitlePlan(item, known, league) {
  const saved = titlePlans.get(item)?.get(known.goal);
  return sameInputs(saved,planInputs(item,known,league)) ? saved : null;
}

function planTime() {
  const saved = Number(savedChoice(PLAN_TIME_KEY,Boolean,""));
  return saved > 0 ? saved : PLAN_MS;
}

const planSeconds = ms => `about ${plural(Math.max(1,Math.round(ms / 1000)),"second")}`;
// Every manager once per trade, without those already in the plan.
const planSearches = (managers, move = 0) => Array.from({length:globalThis.SCCTitlePlan.MOVES - move},(_,i) => Math.max(0,managers - move - i)).reduce((a,b) => a + b,0);

// ---- Working it out ----

async function buildTitlePlan(item, titled) {
  const module = globalThis.SCCTitlePlan, account = titleState, known = tradeSuggestion(item,false), {goal} = known;
  if (titlePlanRun || !known.mine) return;
  const inputs = planInputs(item,known,titled.league), {outlook} = teamOutlook(item), {now,me,others} = tradeLeagueTeams(item,known), id = me.row.rosterId;
  const run = titlePlanRun = {item,goal,move:0,checked:0,of:others.length,left:planTime() * planSearches(others.length)};
  // Stops when it is cancelled, the goal is switched or another account loads.
  const on = () => titlePlanRun === run && account === titleState && tradePartnerGoal(item,known.mine) === goal;
  const save = entry => titlePlans.set(item,(titlePlans.get(item) || new Map()).set(goal,{inputs,...entry}));
  paintTitlePlan(item,"cancel");
  lockTitlePlans(true);
  void fillTitleSigns();
  try {
    const start = module.begin({slots:outlook.slots,drafted:titled.league.drafted,teams:outlook.teams.map(team => ({rosterId:team.rosterId,players:team.players,picks:team.raw.picks}))});
    let state = start, mine = me.pieces(), left = [...others], spent = 0, usual = 0;
    const found = [];
    // First the promising trades of every manager. When none of them helps, all trades,
    // so that "no trade" is true.
    let deep = false;
    while (found.length < module.MOVES && left.length) {
      Object.assign(run,{move:found.length,checked:0,of:left.length,deep});
      let best = null, pass = 0;
      for (const team of left) {
        // One manager per turn, so the page and Cancel keep working.
        await new Promise(resolve => setTimeout(resolve,0));
        if (!on()) return;
        const from = performance.now(), idea = module.search(state,{me:id,mine,theirs:team.pieces(),goal,theirGoal:team.goal,config:known.config,slots:now.slots,deep});
        pass += performance.now() - from;
        run.checked++;
        if (!deep) usual = pass / run.checked;
        run.left = pass / run.checked * (left.length - run.checked) + usual * planSearches(others.length,found.length + 1);
        paintTitlePlanWork(item);
        if (idea && (!best || idea.score > best.idea.score)) best = {team,idea};
      }
      spent += pass;
      if (!best && deep) break;
      deep = !best;
      if (!best) continue;
      const {team,idea} = best;
      found.push({team,them:team.row.rosterId,sends:idea.sends,gets:idea.gets,idea});
      state = module.commit(state,id,team.row.rosterId,idea.sends,idea.gets);
      mine = module.after(mine,idea);
      left = left.filter(other => other !== team);
    }
    await new Promise(resolve => setTimeout(resolve,0));
    if (!on()) return;
    const moves = module.schedule(found,pieceSeason), {steps,lineups} = module.path(start,id,moves,{mine:me.pieces(),slots:now.slots});
    // A player the plan sends is no example of whom to keep.
    const sent = new Set(moves.flatMap(move => move.sends.map(piece => piece.key)));
    moves.forEach((move,i) => { move.idea = {...move.idea,lineup:lineups[i]}; });
    save({plan:{moves,steps,warnings:module.warnings(start,{me:id,goal,pieces:me.pieces().pieces.filter(piece => !sent.has(piece.key)),others:others.map(team => ({rosterId:team.row.rosterId,pieces:team.pieces().pieces}))})}});
    if (spent) saveChoice(PLAN_TIME_KEY,String(Math.round(10 * spent / planSearches(others.length)) / 10));
  } catch (error) {
    console.warn("Title plan unavailable:",error);
    save({failed:true});
  } finally {
    if (titlePlanRun === run) {
      titlePlanRun = null;
      paintTitlePlan(item,"result");
      lockTitlePlans(false);
    }
  }
}

function stopTitlePlan() {
  const {item} = titlePlanRun;
  titlePlanRun = null;
  paintTitlePlan(item,"build");
  lockTitlePlans(false);
}

// One plan at a time: the buttons of other open leagues wait.
const lockTitlePlans = wait => $("titleProfileBody").querySelectorAll(".plan-build").forEach(button => { button.disabled = wait; });

// ---- Drawing ----

const titlePlanBox = item => $("titleProfileBody").querySelector(`[data-title-plan="${CSS.escape(String(item.league.league_id))}"]`);

// then: where the keyboard goes when its button is gone: "build", "cancel" or "result".
function paintTitlePlan(item, then = "") {
  const box = titlePlanBox(item);
  if (!box) return;
  const inside = box.contains(document.activeElement);
  keepSuggestionFocus(box,() => {
    box.replaceChildren();
    drawTitlePlan(box,item,titleChance(item));
  });
  if (inside && then && !box.contains(document.activeElement)) box.querySelector(`[data-focus^="plan-${then}-"]`)?.focus({preventScroll:then !== "result"});
}

const planWork = run => ({
  says:`${run.deep ? "Looking closer for trade" : "Trade"} ${run.move + 1} of up to ${globalThis.SCCTitlePlan.MOVES}: ${run.checked} of ${plural(run.of,"manager")} checked, ${planSeconds(run.left)} left`,
  done:(run.move + run.checked / run.of) / globalThis.SCCTitlePlan.MOVES
});

// Only the line and the bar: the button to cancel stays the same one.
function paintTitlePlanWork(item) {
  const box = titlePlanBox(item)?.querySelector(".plan-work");
  if (!box) return;
  const {says,done} = planWork(titlePlanRun);
  box.querySelector(".plan-says").textContent = says;
  box.querySelector("progress").value = done;
}

function appendPlanWork(host, id) {
  const box = append(host,"div","","plan-work"), {says,done} = planWork(titlePlanRun);
  append(box,"p",says,"plan-says");
  const bar = append(box,"progress");
  bar.max = 1;
  bar.value = done;
  bar.setAttribute("aria-label","Building your plan");
  tradeButton(box,"Cancel",`plan-cancel-${id}`,"plan-cancel",stopTitlePlan);
}

// Why this trade: where I am thin, where they are, and the time of year.
function planWhy({team,sends,gets,reason,when}, mine, teams) {
  const {reasons} = globalThis.SCCTradePartners, thin = positions => reasons(positions,teams).thin, own = thin(mine.positions), theirs = thin(team.shown.positions), lines = [];
  if (own && gets.some(piece => piece.position === own.position)) lines.push(`Helps where you are thin: ${own.position}, ${ordinal(own.rank)} of ${teams}.`);
  if (theirs && sends.some(piece => piece.position === theirs.position)) lines.push(`Helps them at ${theirs.position}, where they are ${ordinal(theirs.rank)} of ${teams}.`);
  if (reason) {
    const {season,side,piece} = reason, {words} = globalThis.SCCMarketCalendar;
    lines.push(`Better ${when === "now" ? "soon" : `from ${season.until}`}: you ${side > 0 ? "get" : "send"} ${piece.name}, and ${words(season)} (against other players, last four years).`);
  }
  return lines;
}

const PLAN_GROUPS = {now:"Now",soon:"In the next 30 days",later:"Later"};
// The groups with their trades. A league that can't trade yet has no "now".
function planGroups(moves, closed) {
  const groups = [];
  for (const [i,move] of moves.entries()) {
    const name = move.group === "later" ? `Later, from ${move.reason.season.until}` : closed ? "Once your league is renewed" : PLAN_GROUPS[move.group];
    if (groups.at(-1)?.name !== name) groups.push({name,moves:[]});
    groups.at(-1).moves.push({move,i});
  }
  return groups;
}

function appendPlanChances(host, before, after) {
  const list = append(host,"dl","","plan-chances");
  TITLE_SEASONS.forEach((season,i) => {
    const key = i ? "after" : "next";
    append(list,"dt",String(season));
    append(list,"dd",planChange(before[key],after[key]));
  });
}

function openTitlePlan(item, focus) {
  titleState.open.add(String(item.league.league_id));
  $("titleProfileSection").open = true;
  globalThis.SCCNav.selectTab("teams",{smooth:false});
  renderTitleProfile();
  const target = $("titleProfileBody").querySelector(`[data-focus="${CSS.escape(focus)}"]`) || $("titleProfileBody").querySelector(`[data-focus="${CSS.escape(`title-${item.league.league_id}`)}"]`);
  target?.scrollIntoView({block:"center"});
  target?.focus({preventScroll:true});
}

function appendTitlePlanResult(host, item, known, {moves,steps,warnings}) {
  const {goal,mine} = known, module = globalThis.SCCTitlePlan, teams = known.outlook.teams.length, id = String(item.league.league_id), says = (message, kind = "partner-note") => append(host,"p",message,kind);
  const title = append(host,"h5",moves.length ? `Your plan: ${plural(moves.length,"trade")}` : "No trade to suggest","plan-title");
  title.tabIndex = -1;
  title.dataset.focus = `plan-result-${id}`;
  const first = steps[0], last = steps.at(-1);
  if (!moves.length) says(`No fair trade raises your chance for this goal by 2 points or more right now. Try another goal, or look again when values or rosters change.`,"plan-says");
  else {
    appendPlanChances(host,first,last);
    const odds = {now:["next"],build:["after"],both:["next","after"]}[goal].map(key => `from ${planOdds(first[key],last[key])} for ${TITLE_SEASONS[key === "next" ? 0 : 1]}`);
    says(`With ${["this trade","both trades"][moves.length - 1] || `all ${moves.length} trades`} your estimated chance goes ${odds.join(" and ")}. Each trade is fair by market value and helps the other team too, but a manager can still say no.`,"plan-says");
    if (Math.max(last.next - first.next,last.after - first.after) >= PLAN_BIG) says("A jump of 15 points or more is less sure: few teams in the test made one, and they got there less often than expected.");
    for (const {name,moves:list} of planGroups(moves,leagueTrading(item.league).state === "closed")) {
      append(host,"h6",name,"plan-when");
      const rows = append(host,"ol","","plan-moves");
      rows.start = list[0].i + 1;
      for (const {move,i} of list) {
        const row = append(rows,"li","","plan-move");
        append(row,"strong",`${i + 1}. ${tradeTeamName(item,move.them)}`,"plan-manager");
        append(row,"p",`${globalThis.SCCTeamOutlook.LABELS[move.team.shown.label]}, ${ordinal(move.team.shown.rank)} of ${teams}${move.team.next ? ` for ${NEXT_SEASON}` : ""}`,"partner-note");
        appendPlanChances(row,steps[i],steps[i + 1]);
        for (const line of planWhy(move,mine,teams)) append(row,"p",line,"partner-effect");
        appendTradeIdea(append(row,"ul","","partner-ideas"),item,move.team.shown,move.idea,i,known.next,move.team.next,
          {name:"Title Profile",prefix:"plan-open",open:focus => openTitlePlan(item,focus)});
      }
    }
  }
  appendPlanSigns(host,item,goal,moves);
  if (!warnings.length) return;
  append(host,"h5","What would lower your chance","plan-title");
  const list = append(host,"ul","","plan-warnings");
  for (const {kind,sends,gets,next,after} of warnings) {
    const row = append(list,"li");
    append(row,"strong",kind === "sell" ? `${sends[0].name} for picks of the same value` : `${sends[0].name} for ${gets[0].name}, ${Math.floor(gets[0].age)}`);
    appendPlanChances(row,first,{next:first.next + next,after:first.after + after});
  }
}

function drawTitlePlan(host, item, titled) {
  const known = titled.status === "ready" ? tradeSuggestion(item,false) : null, id = String(item.league.league_id);
  append(host,"h4","How to raise your chance");
  if (!known?.mine) return append(host,"p","A plan is unavailable right now.","partner-note");
  appendTradeGoals(host,item,known.mine,known.goal,known.next,{prefix:"plan-goal",meaning:globalThis.SCCTitlePlan.meaning(known.goal,TITLE_SEASONS[0])});
  if (titlePlanRun?.item === item && titlePlanRun.goal === known.goal) return appendPlanWork(host,id);
  const saved = savedTitlePlan(item,known,titled.league);
  if (saved?.plan) return appendTitlePlanResult(host,item,known,saved.plan);
  if (saved?.failed) append(host,"p","The plan could not be worked out.","partner-note");
  const button = tradeButton(host,saved?.failed ? "Try again" : "Build my plan",`plan-build-${id}`,"plan-build",() => void buildTitlePlan(item,titleChance(item,false)));
  append(button,"small",planSeconds(planTime() * planSearches(known.outlook.teams.length - 1)));
  button.disabled = Boolean(titlePlanRun);
  append(host,"p","Up to three fair trades with different managers that raise your chance most, and when to make each.","partner-note");
}

// In an open league of Title Profile, under its chances.
function appendTitlePlan(host, item, titled) {
  const box = append(host,"section","","title-plan");
  box.dataset.titlePlan = String(item.league.league_id);
  drawTitlePlan(box,item,titled);
}
