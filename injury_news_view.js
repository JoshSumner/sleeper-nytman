"use strict";

// Long injuries (INJURY-TRADES.1, #124): what Sell Now and Buy Now know about one, and the
// news that a player went on injured reserve, in the Trade Desk and on Today. Loads before
// trade_targets_view.js, which lists the players; the rules are in long_injuries.js.
// Read-only: nothing is sent to Sleeper.

// The finished weeks of this season, a letter for each player and week. Without the file
// the games he missed decide.
const injuryWeeks = {status:"",file:null,pending:null};
function loadInjuryWeeks() {
  if (injuryWeeks.status === "ready" || injuryWeeks.pending) return injuryWeeks.pending || Promise.resolve();
  return injuryWeeks.pending = getData("./player_week_status.json","no-cache").then(file => globalThis.SCCLineupChecks.read(file,SEASON),error => {
    console.warn("Weekly player status unavailable",error);
    return null;
  }).then(file => { Object.assign(injuryWeeks,{status:"ready",file,pending:null}); });
}

// {facts, fresh, healthy}: healthy, the last week he could play; null when not known.
function injuryOf(id) {
  const {file} = injuryWeeks, known = file && globalThis.SCCLongInjuries.weeks(file.players[id],file.through);
  const facts = globalThis.SCCLongInjuries.facts({injury:playerInfo(id).injury,missed:outlookMissed(id)},known);
  return {facts,fresh:facts.fresh,healthy:known ? known.healthy : null};
}

// His price before the injury, in the points shown everywhere; null while it isn't known.
function injuryPriceBefore(id) {
  const {history,values} = marketFiles, {healthy} = injuryOf(id), module = globalThis.SCCLongInjuries, past = globalThis.SCCValueHistory;
  if (healthy === null || history.status !== "ready" || values.status !== "ready") return null;
  return module.priceOn(past.series(history.data,id,globalThis.SCCMarketValues.waiverLevel(values.data)),module.lastGoodDay(past.seasonSpan(Number(SEASON)).start,healthy));
}

// ---- News ----

// item -> {inputs, found}: who is new on injured reserve there and worth a trade.
const injuryNews = new WeakMap();
let injuryNewsRunning = false;

// Only Sleeper's status and his age: a league without such a player needs nothing else.
function injuryCandidate(id) {
  if (!globalThis.SCCLongInjuries.onReserve(playerDatabase[id]?.injury_status)) return false;
  const {age,position} = playerInfo(id);
  return globalThis.SCCPlayerRankings.ageRating(position,Number(age) + 1) >= 4;
}
const freshCandidate = id => injuryCandidate(id) && injuryOf(String(id)).fresh;

// Everybody's players while the Trade Desk is open, else only my own.
const deskShows = () => document.body.dataset.activeTab === "teams" && $("tradeDeskSection").open;
function injuryNewsLeagues(test = freshCandidate) {
  if (!playerDatabase || !seasonRunning()) return [];
  return tradeSuggestionLeagues().filter(item => injuryTrades(item) &&
    (deskShows() ? item.rosters : [item.myRoster]).some(roster => (roster.players || []).some(id => test(String(id)))));
}

// Null while it has to be worked out.
function savedInjuryNews(item) {
  const known = tradeSuggestion(item), saved = injuryNews.get(item);
  if (!known.mine) return known.status === "loading" ? null : [];
  return saved?.inputs.every((input,i) => input === [known.outlook,known.goal,tradePicks(item)][i]) ? saved.found : null;
}

async function fillInjuryNews() {
  if (injuryNewsRunning || document.hidden || !injuryNewsLeagues(injuryCandidate).length) return;
  injuryNewsRunning = true;
  const stuck = new Set(), account = accountVersion;
  try {
    await loadInjuryWeeks();
    const waiting = () => injuryNewsLeagues().filter(item => !stuck.has(item) && savedInjuryNews(item) === null);
    if (waiting().length) await loadTradeInputs();
    while (account === accountVersion && seasonStats.size) {
      const [item] = waiting();
      if (!item) break;
      if (portfolioHasPicks(item)) await loadPortfolioPicks(item);
      await new Promise(resolve => setTimeout(resolve,0));
      const known = tradeSuggestion(item,false);
      if (known.mine) injuryNews.set(item,{inputs:[known.outlook,known.goal,tradePicks(item)],found:leagueTargets(item,known).found.filter(target => target.fresh && target.player?.hurt)});
      if (savedInjuryNews(item) === null) stuck.add(item);
    }
  } catch (error) {
    console.warn("Injury news unavailable",error);
  } finally {
    injuryNewsRunning = false;
  }
  paintInjuryNews();
}

// Today (nav.js) shows the line of the Trade Desk as it is.
function paintInjuryNews() {
  const found = injuryNewsLeagues(id => injuryWeeks.status === "ready" && freshCandidate(id)).flatMap(item => (savedInjuryNews(item) || []).map(target => ({...target,item})));
  const of = kind => found.filter(target => target.kind === kind), ids = list => [...new Set(list.map(target => target.id))];
  const mine = of("replace"), names = ids(mine);
  const say = (id, words) => {
    const element = $(id);
    element.hidden = !words;
    text(id,words);
  };
  say("tradeDeskNews",!names.length ? "" : `New on IR: ${names.length === 1 ? playerInfo(names[0]).name : `${names.length} starters`} in ${plural(new Set(mine.map(target => target.item)).size,"league")}`);
  for (const [id,list] of [["sellNowNews",mine],["buyNowNews",of("hurt")]]) say(id,list.length ? `${ids(list).length} new on IR` : "");
}

// Called with every redraw, and when a goal changes.
function renderInjuryNews() {
  paintInjuryNews();
  void fillInjuryNews();
}

$("tradeDeskSection").addEventListener("toggle",renderInjuryNews);
document.addEventListener("scc:tab",renderInjuryNews);
