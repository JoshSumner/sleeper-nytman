"use strict";

// Commissioner (COMMISSIONER.1): a section on the Teams tab for one username
// (commissioner_leagues.js) with the draft order and payouts of every dynasty league
// that manager runs. The rules are in commissioner.js; starters who can't play are in
// lineup_checks_view.js. Loads after app.js.
// Read-only: nothing is sent to Sleeper.

// members: league id -> {status, runs, names, champion, losers}, for one NFL week. open: opened leagues, "payouts", "alerts" and "lineups".
const newCommissionerState = () => ({members:new Map(),week:currentNFLWeek,open:new Set(["alerts"]),loading:false,lineups:newLineupChecks()});
let commissionerState = newCommissionerState();

const PRIZE_WORDS = {first:"1st place",second:"2nd place",third:"3rd place",points:"Most points",bye:"Top 2 seed",jackpot:"Jackpot"};
const PRIZE_TIERS = {first:"gold",second:"silver",third:"bronze"};
const dollars = amount => `$${amount.toLocaleString("en-US")}`;
const commissionerPoints = value => value == null ? "—" : value.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});

const isCommissionerUser = () => Boolean(loadedUsername) &&
  loadedUsername.trim().toLowerCase() === globalThis.SCCCommissionerLeagues.username;

// Every dynasty league in the season on screen. The filters don't count here.
const commissionerItems = () => leagueData.filter(item => !item.failed).map(seasonItem)
  .filter(item => item?.rosters && leagueType(item.league) === "Dynasty");

// What only some leagues need: last season's champion and the consolation bracket.
async function loadCommissionerExtras(item) {
  const {jackpot,bonus} = globalThis.SCCCommissioner.setup(globalThis.SCCCommissionerLeagues,item.league.name), extras = {};
  const before = String(item.league.previous_league_id || "0");
  if (jackpot && before !== "0") {
    const base = `${API}/league/${encodeURIComponent(before)}`;
    const [rosters,winners] = await Promise.all([getData(`${base}/rosters`),getData(`${base}/winners_bracket`)]);
    const id = winners?.find(game => Number(game.p) === 1)?.w;
    extras.champion = rosters?.find(roster => roster.roster_id === id)?.owner_id ?? null;
  }
  if (bonus) extras.losers = await globalThis.SCCPlayoffStatus.resolveBracket(item.league,item.playoff?.losers,leagueWeek(item.league),
    week => getData(`${API}/league/${encodeURIComponent(item.league.league_id)}/matchups/${week}`));
  return extras;
}

// One request per league the first time the section opens: who runs it, and the names.
async function loadCommissioner() {
  const state = commissionerState, account = accountVersion, userId = String(commissionerAccountId);
  if (!isCommissionerUser() || state.loading) return;
  const waiting = commissionerItems().filter(item => !state.members.has(String(item.league.league_id)));
  if (!waiting.length) return;
  state.loading = true;
  await Promise.all(Array.from({length:4},async () => {
    while (waiting.length && state === commissionerState && account === accountVersion) {
      const item = waiting.shift(), id = String(item.league.league_id);
      try {
        const users = await getData(`${API}/league/${encodeURIComponent(id)}/users`);
        const me = Array.isArray(users) ? users.find(user => String(user?.user_id) === userId) : null;
        if (typeof me?.is_owner !== "boolean" && me?.is_owner !== null) throw new Error("Commissioner unknown");
        const extras = me.is_owner ? await loadCommissionerExtras(item) : {};
        state.members.set(id,{...extras,status:"ready",runs:me.is_owner === true,names:new Map(users.map(user =>
          [String(user.user_id),String(user.display_name || user.username || "")]))});
      } catch (error) {
        state.members.set(id,{status:"failed"});
        console.warn("League managers unavailable:",error);
      }
    }
  }));
  if (state !== commissionerState) return;
  state.loading = false;
  renderCommissioner();
}

function appendPrizeIcon(host, key, size = 16) {
  if (PRIZE_TIERS[key]) return appendTrophyIcon(host,PRIZE_TIERS[key],size);
  if (key === "bye") {
    host.insertAdjacentHTML("beforeend",globalThis.NFL_PlayerExposure.stakeGlyph("bye",false));
    return host.lastChild;
  }
  const icon = appendTrophyIcon(host,"points",size);
  if (key === "jackpot") {
    icon.classList.add("trophy-jackpot");
    icon.firstChild.setAttribute("d","M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M15 9.4C14.5 8.5 13.4 8 12 8c-1.7 0-3 .7-3 2 0 2.7 6 1.3 6 4 0 1.3-1.3 2-3 2-1.4 0-2.5-.5-3-1.4 M12 6v12");
    return icon;
  }
  icon.firstChild.setAttribute("d","M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z");
  return icon;
}

// What a team won, or the game it still plays: [glyph writer, words].
function commissionerPrizes(row, prizes) {
  // Places without money have no glyph.
  const paid = {1:"first",2:"second",3:"third"}, places = [...new Set(row.places.map(place => prizes.some(prize => prize.key === paid[place]) ? place : 0))].sort();
  const list = [], sure = places.length === 1;
  const won = paid[places[0]];
  if (sure && won) list.push([host => appendPrizeIcon(host,won),PRIZE_WORDS[won]]);
  else if (!sure && places.length) {
    // Playing for 1st only in the final: 2nd is then the worst that can happen.
    const key = places.includes(1) ? (row.places.join() === "1,2" ? "first" : "championship") : places.includes(3) ? "third" : "";
    if (key) list.push([host => host.insertAdjacentHTML("beforeend",globalThis.NFL_PlayerExposure.stakeGlyph(key,false)),
      key === "championship" ? "Can still win the title" : globalThis.NFL_PlayerExposure.STAKES[key][0]]);
  }
  if (row.bye) list.push([host => appendPrizeIcon(host,"bye"),PRIZE_WORDS.bye]);
  if (row.points) list.push([host => appendPrizeIcon(host,"points"),PRIZE_WORDS.points]);
  return list;
}

function pickWords(picks) {
  if (!picks.length) return "—";
  if (picks.length < 4) return picks.length === 1 ? String(picks[0]) : `${picks.slice(0,-1).join(", ")} or ${picks.at(-1)}`;
  return `${picks[0]}–${picks.at(-1)}`;
}

const ordinals = places => places.map(place => globalThis.SCCPortfolioHistory.ordinal(place)).join(", ");

function commissionerStatus(result) {
  if (result.status === "final") return "Final";
  if (result.status === "open") return `${result.open} ${result.open === 1 ? "game" : "games"} left`;
  return result.status === "season" ? "Regular season" : "Order unknown";
}

function renderCommissionerLeague(host, {result, nameOf}) {
  const note = words => append(host,"p",words,"commissioner-note");
  if (result.status === "season") note("The draft order and prizes show here when the regular season is over. Max PF so far:");
  if (result.status === "unknown") note("The playoff games or Max PF are not known yet, so there is no draft order. Lowest Max PF first:");
  const table = append(host,"table","","commissioner-table"), head = append(append(table,"thead"),"tr"), body = append(table,"tbody");
  for (const word of ["Pick","Team","Max PF"]) append(head,"th",word).scope = "col";
  for (const row of result.rows) {
    const line = append(body,"tr"), prizes = commissionerPrizes(row,result.prizes);
    append(line,"td",pickWords(row.picks),row.picks.length > 1 ? "commissioner-pick is-open" : "commissioner-pick");
    const team = append(append(line,"td"),"div","","commissioner-team");
    append(team,"span",nameOf(row),"commissioner-name").title = nameOf(row);
    for (const [draw,words] of prizes) {
      const glyph = append(team,"span","","commissioner-glyph");
      glyph.setAttribute("role","img");
      glyph.setAttribute("aria-label",words);
      glyph.title = words;
      draw(glyph);
    }
    append(line,"td",commissionerPoints(row.maxPf));
  }
  if (result.bonus && result.status !== "season") {
    const line = append(body,"tr"), {pick,teams} = result.bonus, names = teams.map(id => nameOf(result.rows.find(row => row.id === id)));
    append(line,"td",String(pick),"commissioner-pick");
    append(append(line,"td"),"div",names.length && names.length < 3 ? names.join(" or ") : "Not decided",names.length === 1 ? "commissioner-name" : "commissioner-name is-open");
    append(line,"td","Bonus","commissioner-bonus");
    note(`Pick ${pick} is the bonus pick for the winner of the consolation bracket.`);
  }
  if (result.ownRule) note(`This league's order: everyone else by Max PF, then the teams that finished ${ordinals(result.last)}.`);
  if (["season","unknown"].includes(result.status)) return;
  const list = append(host,"ul","","commissioner-prizes");
  list.setAttribute("aria-label","Prizes");
  for (const prize of result.prizes) {
    const line = append(list,"li"), names = prize.teams.map(id => nameOf(result.rows.find(row => row.id === id)));
    appendPrizeIcon(line,prize.key,14);
    append(line,"span",prize.name || PRIZE_WORDS[prize.key],"commissioner-prize");
    append(line,"span",prize.tied ? `Tie: ${names.join(", ")}` : prize.final ? names[0] : names.length === 2 ? names.join(" or ")
      : prize.key !== "jackpot" ? "Not decided" : prize.lost ? "Not won this year" : names.length ? `If ${names[0]} wins again` : "Not known",
      prize.final ? "commissioner-winner" : "commissioner-winner is-open");
    append(line,"strong",dollars(prize.amount));
  }
  // The pot goes on: what next season's champion plays for.
  const pot = result.prizes.find(prize => prize.lost);
  if (pot) note(`Nobody can win the ${pot.name.toLowerCase()} this year. In ${result.season + 1} it is ${dollars(pot.next)}, if this year's champion wins again.`);
}

function renderCommissionerPayouts(host, sums, nameOf) {
  if (!sums.people.length) {
    append(host,"p","No prize is decided yet.","commissioner-note");
    return;
  }
  const list = append(host,"ul","","commissioner-people");
  for (const person of sums.people) {
    const line = append(list,"li"), top = append(line,"div","","commissioner-person");
    append(top,"span",nameOf(person),"commissioner-name");
    append(top,"strong",dollars(person.amount));
    const won = append(line,"ul");
    for (const prize of person.prizes) {
      const row = append(won,"li");
      appendPrizeIcon(row,prize.key,13);
      append(row,"span",`${PRIZE_WORDS[prize.key]}, `,"players-hidden-text");
      appendLeagueNameLabel(row,prize.league);
      append(row,"span",dollars(prize.amount));
    }
  }
}

// One row that opens; it stays open when the section is drawn again.
function commissionerRow(host, key, name, words, draw, tone = "") {
  const state = commissionerState, box = append(host,"details","","commissioner-row"), head = append(box,"summary");
  box.dataset.commissioner = key;
  appendLeagueNameLabel(head,name,"span","commissioner-title");
  append(head,"span",words,`commissioner-status ${tone}`.trim());
  const body = append(box,"div","","commissioner-body");
  box.open = state.open.has(key);
  if (box.open) draw(body);
  box.addEventListener("toggle",() => {
    state.open[box.open ? "add" : "delete"](key);
    if (box.open && !body.hasChildNodes()) draw(body);
  });
}

function renderCommissioner() {
  const section = $("commissionerSection");
  section.hidden = !isCommissionerUser();
  if (section.hidden || !section.open) return;
  const module = globalThis.SCCCommissioner, settings = globalThis.SCCCommissionerLeagues, state = commissionerState;
  const host = $("commissionerBody"), focused = host.contains(document.activeElement) ? document.activeElement.closest("[data-commissioner]")?.dataset.commissioner : null;
  const items = commissionerItems(), member = item => state.members.get(String(item.league.league_id));
  host.replaceChildren();
  // A new week can finish the consolation bracket.
  if (!state.loading && state.week !== currentNFLWeek) Object.assign(state,{week:currentNFLWeek,members:new Map(),lineups:newLineupChecks()});
  void loadCommissioner();
  if (state.loading) {
    append(host,"p","Checking which leagues you run…","status");
    return;
  }
  const leagues = items.filter(item => member(item)?.runs).map(item => {
    const names = member(item).names;
    return {id:String(item.league.league_id),name:item.league.name,item,
      nameOf:row => names.get(row.ownerId) || `Team ${row.id ?? row.rosterId}`,
      result:module.league({league:item.league,rosters:item.rosters,winners:item.playoff?.error ? null : item.playoff?.resolvedWinners || item.playoff?.winners,
        losers:member(item).losers,champion:member(item).champion,
        week:leagueWeek(item.league),settings})};
  }).sort((a,b) => a.name.localeCompare(b.name));
  const failed = items.filter(item => member(item)?.status === "failed");
  if (leagues.length) {
    const sums = module.payouts(leagues), everyone = new Map(leagues.flatMap(league => league.result.rows.map(row => [row.ownerId,league.nameOf(row)])));
    const nameOf = person => everyone.get(person.ownerId) || `Team ${person.rosterId}`;
    renderLineupChecks(host,state,leagues,nameOf,commissionerRow);
    commissionerRow(host,"payouts","Payouts by person",`${dollars(sums.decided)} of ${dollars(sums.total)} decided`,
      body => renderCommissionerPayouts(body,sums,nameOf));
    append(host,"h3",`${leagues.length} ${leagues.length === 1 ? "league" : "leagues"}`,"commissioner-heading");
    for (const league of leagues) commissionerRow(host,league.id,league.name,commissionerStatus(league.result),body => renderCommissionerLeague(body,league));
    append(host,"p","Pick is next year's rookie draft. Max PF is the regular season only.","commissioner-note");
  } else if (!failed.length) append(host,"p","You don't run a dynasty league this season.","status");
  if (failed.length) {
    append(host,"p",`${failed.length} ${failed.length === 1 ? "league" : "leagues"} could not be checked.`,"status");
    const retry = append(host,"button","Try again","rankings-more");
    retry.type = "button";
    retry.addEventListener("click",() => {
      for (const item of failed) state.members.delete(String(item.league.league_id));
      renderCommissioner();
    });
  } else {
    // A renamed league would lose its own prizes and rule without a word.
    const lost = module.unmatched(settings,leagues.map(league => league.name));
    if (lost.length) append(host,"p",`Saved settings without a league: ${lost.join(", ")}. Was it renamed?`,"status commissioner-warning");
  }
  if (focused) host.querySelector(`[data-commissioner="${CSS.escape(focused)}"] summary`)?.focus({preventScroll:true});
}

function resetCommissioner() {
  commissionerState = newCommissionerState();
  $("commissionerSection").open = false;
  $("commissionerSection").hidden = true;
  $("commissionerBody").replaceChildren();
}

$("commissionerSection").addEventListener("toggle",renderCommissioner);
