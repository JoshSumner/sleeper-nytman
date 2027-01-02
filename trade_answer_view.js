"use strict";

// Your answer (TRADE-ANSWER.1, #183): the box under the verdict when my team is in a league
// trade. Says whether to take the offer, and if not, shows fair counters close to it.
// Loads after trade_partners_view.js, whose teams and goals it uses. The rules are in
// trade_answer.js.

const tradeAnswerTeams = new WeakMap();   // outlook -> {inputs, teams, results}
let tradeAnswerReady = false;

// The league's teams as Trade Suggestions sees them, or null when it can't judge there.
function tradeAnswerLeague(item) {
  const known = tradeSuggestion(item,false), {outlook,goal,market,config,season} = known;
  if (!goal || !["loading","ready"].includes(known.status)) return null;
  const inputs = [goal,market.period.days,marketFiles.values.data,tradePicks(item),tradeInSeason(item),season.key];
  const saved = tradeAnswerTeams.get(outlook);
  if (saved?.inputs.every((input,i) => input === inputs[i])) return saved;
  const made = {inputs,goal,config,...tradeLeagueTeams(item,known),results:new Map()};
  tradeAnswerTeams.set(outlook,made);
  return made;
}

// sends: the two sides of the calculator; side: mine.
function tradeAnswer(item, sends, side) {
  const league = tradeAnswerLeague(item), them = league?.others.find(team => team.row.rosterId === Number(tradeState.teams[1 - side]));
  if (!them) return null;
  const keys = [sends[side],sends[1 - side]].map(list => list.map(entry => entry.key)), id = JSON.stringify([them.row.rosterId,keys]);
  if (!league.results.has(id)) league.results.set(id,globalThis.SCCTradeAnswer.answer({
    slots:league.now.slots,mine:league.me.pieces(),theirs:them.pieces(),goal:league.goal,theirGoal:them.goal,config:league.config,sends:keys[0],gets:keys[1]
  }));
  const found = league.results.get(id);
  return found && {...found,league,them};
}

// The counter that is filled in now, with the offer it answers.
const tradeCounterUsed = () => tradeState.counter?.key === tradeSideKeys(tradeState.league) ? tradeState.counter : null;

function useTradeCounter(counter, side) {
  const offer = tradeCounterUsed()?.offer || tradeState.league.map(list => [...list]);
  changeTrade(() => {
    const sides = [];
    sides[side] = counter.sends.map(piece => piece.entry);
    sides[1 - side] = counter.gets.map(piece => piece.entry);
    Object.assign(tradeState,{league:sides,picker:null,counter:{key:tradeSideKeys(sides),offer,helps:counter.helps}});
  });
  $("tradeView").querySelector('[data-focus="answer-back"]')?.focus({preventScroll:true});
}

function appendAnswerCheck(list, good, label, words) {
  const row = append(list,"li","",good === null ? "" : good ? "is-good" : "is-bad");
  append(row,"span",good === null ? "•" : good ? "✓" : "✗","answer-mark").setAttribute("aria-hidden","true");
  const body = append(row,"span");
  append(body,"strong",label);
  body.append(` ${words}`);
}

const answerEffect = (change, next) => `${tradeSigned(change.lineup,1)} points a week${next ? ` in ${NEXT_SEASON}` : ""}, ${tradeSigned(change.prime)} future value`;

// Why the offer does not fit my goal, in words.
function answerWhy({why,piece,lineup,prime}, goal, next) {
  const name = piece?.name, year = goalSeason(next);
  return {
    crowded:`you already have a quarterback for every spot, so ${name} would sit`,
    unwanted:piece?.position === "TE" ? `${name} is no top-${globalThis.SCCTradePartners.ELITE_TE} tight end, so no piece to build with`
      : goal === "build" ? `${name} is a running back, and they lose value first` : `${name} is a running back, and other positions come first`,
    gain:goal === "now" ? lineup < 0 ? "makes your lineup worse" : "your lineup gets too little from it"
      : goal === "build" ? prime < 0 ? "costs you future value" : "you gain too little future value"
      : lineup < 0 && prime < 0 ? "costs you now and later" : "you gain too little, now or later",
    past:`${name} is past his prime in ${year}`,
    unknown:`${name} has too few games to count on`,
    idle:`${name} adds less than a point a week to your lineup`
  }[why];
}

function paintTradeAnswer(box, item, found, side) {
  const {answer,asked,result,mine,counters,league,them} = found, used = tradeCounterUsed(), next = league.me.next;
  const sends = tradeState.league[side], gets = tradeState.league[1 - side], year = goalSeason(next);
  const title = used ? "Your counter" : {take:"Take it",counter:"Counter",pass:"Pass"}[answer];
  box.classList.add(used ? "is-counter" : `is-${answer}`);
  const head = append(box,"h3");
  if (!used) append(head,"small","Your answer");
  head.append(title);
  const checks = append(box,"ul","","answer-checks");
  const gap = tradeCount(result.diff);
  appendAnswerCheck(checks,result.level === "fair" || result.favors === 0,"Price:",
    result.level === "fair" ? "fair" : result.favors === 0 ? `${gap} in your favor` : `${gap} too little for you`);
  // A counter that only helps a little was offered as one, so it is no fault now.
  const little = Boolean(mine.why && used && !used.helps), effect = answerEffect(mine,next);
  appendAnswerCheck(checks,little ? null : !mine.why,`${tradeGoalName(league.goal,next)}:`,
    little ? `helps a little (${effect})` : mine.why ? `${answerWhy(mine,league.goal,next)} (${effect})` : effect);
  // The position my team is thinnest at, when the trade touches it.
  const {positions} = league.me.shown, teams = league.now.teams.length, {thin} = globalThis.SCCTradePartners.reasons(positions,teams);
  const [out,into] = [sends,gets].map(list => list.some(entry => entry.position === thin?.position));
  if (thin && out !== into) appendAnswerCheck(checks,into,"Need:",`${into ? "helps" : "takes from"} your thinnest position, ${thin.position} (${ordinal(thin.rank)} of ${teams})`);
  // Said, not judged: nobody knows here when he is back.
  for (const [list,team] of [[sends,league.me],[gets,them]]) for (const entry of list) {
    const info = entry.position === "PICK" ? null : playerInfo(entry.id);
    if (!info || !globalThis.SCCBestBall.isOut(info)) continue;
    const zero = tradeInSeason(item) && !next, builds = team === them ? league.goal : them.goal;
    // Who gets him builds: about equal value is enough (INJURY-TRADES.1).
    const wanted = builds === "build" && team.pieces().pieces.some(piece => piece.key === entry.key && piece.hurt);
    appendAnswerCheck(checks,null,`${entry.name}:`,`listed as ${info.injury}, ${zero ? "counted as 0 points a week" : `counted as healthy for ${year}`}${
      wanted ? `. In his prime in ${NEXT_SEASON}, so a team that builds takes him for about equal value` : ""}`);
  }
  if (used) {
    tradeButton(box,"‹ Back to the offer","answer-back","suggest-link",() => {
      changeTrade(() => Object.assign(tradeState,{league:used.offer,counter:null,picker:null}));
      $("tradeView").querySelector('[data-focus^="answer-use-"]')?.focus({preventScroll:true});
    });
    return;
  }
  if (answer === "take" && mine.why) append(box,"p","Not for your goal, but you get much more value than you give, and it costs your lineup and your future little.","answer-note");
  if (answer === "pass") append(box,"p",`No fair counter within ${globalThis.SCCTradeAnswer.CHANGES} changes helps your goal.`,"answer-note");
  if (answer === "counter") {
    append(box,"p",`They want ${asked.position === "PICK" ? "your " : ""}${asked.name}. Fair counters close to their offer:`,"answer-note");
    const list = append(box,"ul","","answer-counters");
    counters.forEach((counter,i) => {
      const row = append(list,"li"), body = append(row,"div"), before = new Set([...sends,...gets].map(entry => entry.key));
      if (!counter.helps) append(body,"p","Fair, helps a little","answer-tag");
      // My side only when it is not the one they asked for.
      const same = counter.sends.length === sends.length && counter.sends.every(piece => before.has(piece.key));
      for (const [label,pieces] of [...(same ? [] : [["You send",counter.sends]]),["You get",counter.gets]]) {
        const line = append(body,"p","","partner-pieces");
        append(line,"span",label,"partner-side");
        const names = append(line,"span");
        pieces.forEach((piece,at) => {
          if (at) names.append(" + ");
          const name = append(names,"span","","partner-piece");
          append(name,before.has(piece.key) ? "span" : "strong",piece.entry.where ? `${piece.name}, ${piece.entry.where}` : piece.name);
          name.append(" ");
          append(name,"small",tradeNumber(piece.points));
          if (!piece.out) return;
          name.append(" ");
          append(name,"small",playerInfo(piece.id).injury,"partner-hurt");
        });
      }
      tradeButton(row,"Use",`answer-use-${i}`,"trade-apply",() => useTradeCounter(counter,side))
        .setAttribute("aria-label",`Use: ${counter.sends.map(piece => piece.name).join(" and ")} for ${counter.gets.map(piece => piece.name).join(" and ")}`);
      append(row,"p",`You: ${answerEffect(counter,next)}`,"answer-effect");
      append(row,"p",`They: ${answerEffect({lineup:counter.theirLineup,prime:counter.theirPrime},them.next)}`,"answer-effect");
    });
    append(box,"p","New pieces are in bold. Nothing is sent to Sleeper.","answer-note");
  }
}

// fallback: draws what the calculator shows where no answer can be worked out.
function appendTradeAnswer(host, item, sends, side, fallback) {
  const place = append(host,"div","","answer-place");
  const paint = () => {
    place.replaceChildren();
    let found = null;
    try { found = tradeAnswer(item,sends,side); } catch (error) { console.warn("Trade answer unavailable",error); }
    if (!found) { fallback(place); return; }
    const box = append(place,"section","","trade-box trade-answer");
    box.setAttribute("aria-label","Your answer");
    paintTradeAnswer(box,item,found,side);
  };
  if (tradeAnswerReady && (!portfolioHasPicks(item) || tradePicks(item))) { paint(); return; }
  append(append(place,"section","","trade-box trade-answer"),"p","Working out your answer…","answer-note").setAttribute("role","status");
  void (async () => {
    await Promise.all([loadTradeInputs(),portfolioHasPicks(item) ? loadPortfolioPicks(item) : null].map(load => Promise.resolve(load).catch(() => null)));
    tradeAnswerReady = true;
    if (place.isConnected) paint();
  })();
}

if (globalThis.SCCPlayersList && playersPrefs.view === "trade") { tradePainted = null; renderPlayers(); }
