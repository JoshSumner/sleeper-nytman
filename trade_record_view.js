"use strict";

// Trade Grades (TRADE-RECORD.2 and .3): a row of the Trade Desk, for everyone. My trades:
// every trade you made in your dynasty leagues, newest first, with its grade on the trade
// date and now. Seasons: each year with and without all your trades. What works: the grades
// by position. trade_record_store.js reads, trade_replay.js replays the weeks,
// trade_record.js and trade_seasons.js have the rules. Loads after best_deals_view.js.
// Read-only: nothing leaves the browser.

const RECORD_VIEWS = [["trades","My trades"],["seasons","Seasons"],["works","What works"]], RECORD_SEASONS = 4, RECORD_INSIDE = 5;
const RECORD_SHOWN = 10, RECORD_FIRST = 2022, RECORD_OLDER_KEY = "scc_trade_record_older_v1";
const RECORD_FRESH = 10 * 60000;                    // after that, opening the section looks for new trades
// The local previews show seasons that did not happen, so nothing of them is kept.
const pastSeasons = () => globalThis.SCCTradeStore.create({
  read:path => globalThis.SCCSleeperPace.background(`${API}/${path}`,address => getData(address)),
  saved:globalThis.SCCSeasonClock.preview() ? {get:async () => null,put:async () => {}} : globalThis.SCCTradeStore.browser
});
const recordStore = pastSeasons();
// leagues: id -> league of any season; next: id -> the same league a season later; items:
// id -> loaded league; seasons: id -> promise of a league season for the grades. entries:
// league season id -> its trades; years: the same id -> that season without them, or null.
// failed: league seasons that could not be read. view: one of RECORD_VIEWS; all: the lists
// of Seasons and What works that are shown to the end. open: trades and, in those two views,
// the lines whose trades are shown. flow: the grade picked in the diagram of My trades, as
// {side: "from" or "to", grade}; the list then has only its trades.
const newRecordState = () => ({status:"",work:"",at:0,rests:false,older:savedChoice(RECORD_OLDER_KEY,value => value === "1","") === "1",shown:RECORD_SHOWN,
  leagues:new Map(),next:new Map(),items:new Map(),seasons:new Map(),entries:new Map(),years:new Map(),failed:new Set(),view:"trades",all:new Set(),open:new Set(),dates:new Map(),without:false,flow:null});
let recordState = newRecordState(), recordRunning = false;

const recordVisible = () => $("tradeRecordSection").open && document.body.dataset.activeTab === "teams";
const recordItems = () => loadedUsername ? leagueData.filter(item => item?.myRoster && !item.failed && leagueType(item.league) === "Dynasty") : [];
const recordId = league => String(league.league_id);
const recordYears = state => Array.from({length:Math.max(0,Number(SEASON) - RECORD_FIRST + 1)},(_,i) => Number(SEASON) - i).filter(year => year >= Number(SEASON) - 1 || state.older);

// ---- Reading ----

// Two leagues at a time: the first trades show soon, and no turn is lost while one waits for an answer.
async function recordWork(state, jobs, run) {
  await Promise.all(Array.from({length:2},async () => { while (jobs.length && state === recordState && !state.rests && recordVisible()) await run(jobs.shift()); }));
}

const loadOlderValues = () => loadMarketFile("older","./player_value_history_2022.jsonl",globalThis.SCCValueHistory.valid,async file => {
  const response = await fetch(file,{cache:"no-cache"});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return globalThis.SCCValueHistory.parse(await response.text());
});

// Who could play in a season: the file of the running season, or the one under its year.
const recordLetters = new Map();
function lettersOf(year) {
  if (!recordLetters.has(year)) {
    const load = (async () => {
      const {read} = globalThis.SCCLineupChecks, file = await getData("./player_week_status.json","no-cache"), now = read(file,year);
      if (now) return now;
      // Before the first week of a season is over, the file is still last season's. Only in
      // the local previews of a past season is it a later one's.
      if (year === Number(SEASON) && !(Number(file?.season) > year)) return {through:0,players:{}};
      const old = read(await getData(`./player_week_status_${year}.json`,"no-cache"),year);
      if (!old) throw new Error(`No player status for ${year}`);
      return old;
    })();
    recordLetters.set(year,load);
    load.catch(() => recordLetters.delete(year));
  }
  return recordLetters.get(year);
}

const recordPositions = id => { const player = playerDatabase?.[id]; return (player?.fantasy_positions || [player?.position]).filter(Boolean).map(position => String(position).toUpperCase()); };

// One league season: from the loaded league while it can change, else from the store.
function recordSeason(state, league) {
  const id = recordId(league);
  if (!state.seasons.has(id)) {
    const load = (async () => {
      const item = state.items.get(id), ahead = leagueAhead(league), over = !item || !seasonRunning() && !ahead;
      let core;
      if (item) {
        await loadPortfolioPicks(item);
        const entry = portfolioPicksCache.get(id), {slimRoster,slimTraded} = globalThis.SCCTradeStore;
        if (entry?.status !== "ready") throw new Error("Picks unavailable");
        core = {rosters:item.rosters.map(slimRoster),bracket:item.playoff?.resolvedWinners || item.playoff?.winners || [],traded:slimTraded(entry.traded),drafts:await recordStore.drafts(entry.drafts)};
      } else core = await recordStore.core(id);
      const trades = await recordStore.trades(id,over ? {over} : {last:ahead ? 1 : Math.min(18,Math.max(1,Number(currentNFLWeek) || 1))});
      return {id,league,...core,trades,replay:null,over,ahead,item};
    })();
    state.seasons.set(id,load);
    load.catch(() => state.seasons.delete(id));
  }
  return state.seasons.get(id);
}

// The last week of a league season that can be replayed.
async function recordLast(season) {
  const leg = globalThis.SCCTradeReplay.lastLeg(season.league,season.bracket);
  return season.ahead ? 0 : Math.min(leg,(await lettersOf(Number(season.league.season))).through,season.item ? lastCompletedNFLWeek() : leg);
}

async function loadRecordReplay(season) {
  if (season.replay) return;
  const year = Number(season.league.season), last = await recordLast(season), running = seasonRunning();
  // Sleeper corrects points until some days after a week.
  const [weeks,before,letters] = await Promise.all([recordStore.weeks(season.id,last,week => season.over || !running || week < currentNFLWeek - 1),recordStore.averages(year - 1),season.ahead ? {players:{}} : lettersOf(year)]);
  season.replay ||= globalThis.SCCTradeReplay.season({league:season.league,rosters:season.rosters,bracket:season.bracket,weeks,letters:letters.players,before,eligible:recordPositions,last});
}

// The picks of every team as Portfolio Summary shows them: "season|round|roster" -> {slot, sure}.
function recordSpots(item) {
  const spots = new Map(), entry = portfolioPicksCache.get(recordId(item.league));
  if (entry?.status !== "ready") return null;
  const order = ownDraftOrder(item);
  for (const roster of item.rosters) for (const row of globalThis.SCCPortfolioPicks.pickRows({league:item.league,rosters:item.rosters,winners:item.playoff?.winners,previous:lastResults(item),
    order,traded:entry.traded,drafts:entry.drafts,myRosterId:roster.roster_id,usernames:new Map()})) {
    if (row.named && row.slot != null) spots.set(`${row.season}|${row.round}|${row.originalRosterId}`,{slot:Math.round((row.slot + (row.slotMax ?? row.slot)) / 2),sure:!row.estimated});
  }
  return spots;
}

// A short code of everything a league's grades depend on.
function recordSign(parts) {
  const words = JSON.stringify(parts);
  let code = 5381;
  for (let i = 0; i < words.length; i += 1) code = Math.imul(code,33) ^ words.charCodeAt(i);
  return `${words.length}-${code >>> 0}`;
}

// The grades of one league season. What is final, or unchanged since the last visit, is not worked out again.
async function readRecord(state, league) {
  const module = globalThis.SCCTradeRecord, whole = globalThis.SCCTradeSeasons, id = recordId(league), me = String(commissionerAccountId), saved = await recordStore.results(id,me);
  const first = await recordSeason(state,league), roster = module.mine(first,me), year = Number(league.season);
  const trades = roster === null ? [] : first.trades.filter(trade => trade.roster_ids.includes(roster) && module.dayOf(trade.created) >= module.FIRST_DAY);
  const chain = [first];
  if (trades.length) for (let later = state.next.get(id); later; later = state.next.get(recordId(later))) {
    const season = await recordSeason(state,later);
    if (module.mine(season,me) !== roster) break;
    chain.push(season);
  }
  const newest = chain.at(-1), {history,older,picks} = marketFiles, left = Number(newest.league.season) < Number(SEASON), today = {on:module.dayOf(Date.now()),season:Number(SEASON),
    over:!seasonRunning() || Number(currentNFLWeek) > (Number(newest.league.settings?.playoff_week_start) || 15) - 1,spots:newest.item ? recordSpots(newest.item) : null};
  const sign = recordSign([module.RULES,today.on,history.data.at(-1).date,left,[...today.spots || []],await Promise.all(chain.map(async season => [season.id,season.rosters,season.bracket,season.traded,season.drafts.length,season.trades.map(trade => trade.transaction_id),await recordLast(season)]))]);
  const known = saved?.rules === module.RULES ? saved.results : {}, results = {}, keep = result => result && (saved.sign === sign || result.final);
  const open = trades.filter(trade => !keep(known[trade.transaction_id]));
  for (const trade of trades) if (keep(known[trade.transaction_id])) results[trade.transaction_id] = known[trade.transaction_id];
  const old = saved?.season, keepSeason = old?.rules === whole.RULES && (saved.sign === sign || old.final), replayed = trades.some(trade => module.without(trade,first) !== "startup");
  if (open.some(trade => !module.without(trade,first))) {
    // A grade is final after two years, so later seasons need no weeks.
    for (const season of chain) if (Number(season.league.season) <= year + 2) await loadRecordReplay(season);
  } else if (!keepSeason && replayed) await loadRecordReplay(first);
  // The season before says where a pick falls.
  const before = state.leagues.get(String(league.previous_league_id || "")), earlier = before && open.some(trade => trade.draft_picks.length) ? await recordSeason(state,before) : null;
  let last = performance.now();
  for (const trade of open) {
    results[trade.transaction_id] = module.grade({trade,chain,before:earlier,roster,prices:recordPrices(),position:id => playerDatabase?.[id]?.position,today,left});
    if (performance.now() - last > 30) {
      await new Promise(resolve => setTimeout(resolve,0));
      last = performance.now();
    }
  }
  const played = keepSeason ? old.result : replayed ? whole.season({chain,roster,today,left}) : null;
  if (state !== recordState) return;
  state.entries.set(id,Object.values(results));
  state.years.set(id,played);
  if (open.length || !keepSeason || Object.keys(known).length !== trades.length || saved?.sign !== sign) await recordStore.keepResults(id,me,{rules:module.RULES,sign,results,season:{rules:whole.RULES,final:played ? played.final : year < Number(SEASON),result:played}});
}

let recordPriced = null;
function recordPrices() {
  const files = [marketFiles.history.data,marketFiles.older.data,marketFiles.picks.data];
  if (!recordPriced || files.some((file,i) => file !== recordPriced.files[i])) recordPriced = {files,prices:globalThis.SCCTradeRecord.prices(files[0],files[1],files[2].curve.values)};
  return recordPriced.prices;
}

// The leagues of the years that are read, with how they follow each other.
async function loadRecordLeagues(state) {
  const add = league => {
    state.leagues.set(recordId(league),league);
    if (String(league.previous_league_id || "0") !== "0") state.next.set(String(league.previous_league_id),league);
  };
  for (const item of recordItems()) {
    add(item.league);
    state.items.set(recordId(item.league),item);
    if (item.previous) add(item.previous.league);
  }
  for (const year of recordYears(state)) if (year < Number(SEASON)) for (const league of await recordStore.leagues(commissionerAccountId,year)) if (leagueType(league) === "Dynasty") add(league);
}

async function fillTradeRecord() {
  if (recordRunning || !recordVisible() || !playerDatabase || !commissionerAccountId || recordState.status === "ready") return;
  recordRunning = true;
  const state = recordState, on = () => state === recordState && recordVisible();
  const says = work => { state.work = work; paintRecordWork(); };
  try {
    state.status = "loading";
    state.at = Date.now();
    says("Looking for your trades…");
    await Promise.all([loadPickHistory(),loadValueHistory(),loadOlderValues()]);
    if (["picks","history","older"].some(name => marketFiles[name].status !== "ready")) throw new Error("No market values");
    await loadRecordLeagues(state);
    if (!on()) return;
    // What was worked out at the last visit shows at once.
    const me = String(commissionerAccountId), known = [...state.leagues.values()].filter(league => !state.entries.has(recordId(league)));
    await Promise.all(known.map(async league => {
      const saved = await recordStore.results(recordId(league),me);
      if (saved?.rules !== globalThis.SCCTradeRecord.RULES || state.entries.has(recordId(league))) return;
      state.entries.set(recordId(league),Object.values(saved.results));
      if (saved.season?.rules === globalThis.SCCTradeSeasons.RULES) state.years.set(recordId(league),saved.season.result);
    }));
    if (!on()) return;
    drawTradeRecord();
    for (const year of [Number(SEASON) + 1,...recordYears(state)]) {
      const leagues = [...state.leagues.values()].filter(league => Number(league.season) === year), jobs = [...leagues];
      let done = 0;
      const progress = () => says(`Reading your ${year} trades: ${done} of ${plural(leagues.length,"league")}`);
      if (jobs.length) progress();
      await recordWork(state,jobs,async league => {
        try {
          await readRecord(state,league);
          state.failed.delete(recordId(league));
        } catch (error) {
          if (error.resting) state.rests = true;
          else state.failed.add(recordId(league));
          console.warn("A league's trades are unavailable:",error);
        }
        done++;
        if (!on()) return;
        progress();
        drawTradeRecord();
      });
      if (!on() || state.rests) return;
    }
    state.status = "ready";
  } catch (error) {
    if (error.resting) state.rests = true;
    else state.status = "failed";
    console.warn("Trade Grades unavailable:",error);
  } finally {
    recordRunning = false;
    if (state.status === "loading") state.status = "";
    says("");
    if (state.rests) void globalThis.SCCSleeperPace.afterRest(resumeTradeRecord);
    if (recordVisible()) drawTradeRecord();
  }
  // The account or the years changed meanwhile.
  if (recordState !== state && recordVisible()) void fillTradeRecord();
}

function resumeTradeRecord() {
  if (!recordState.rests) return;
  recordState.rests = false;
  renderTradeRecord();
}

// Looks for new trades; everything that is over stays read.
function readRecordAgain() {
  recordState.status = "";
  recordState.rests = false;
  recordState.seasons.clear();
  recordStore.forget();
  renderTradeRecord();
}

// ---- Words ----

const recordMonth = day => { const date = new Date(`${day}T12:00:00Z`); return `${date.toLocaleDateString("en-US",{month:"short",timeZone:"UTC"})} ’${day.slice(2,4)}`; };
const recordDay = day => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"});
const recordLabel = (result, i) => i === 2 && !result.final ? "Today" : recordMonth(result.columns[i].on);
const recordSpot = (round, slot) => `${round}.${String(slot).padStart(2,"0")}`;
const recordRound = round => ["","1st","2nd","3rd"][round] || `${round}th`;
const withoutSuffix = name => name.replace(/ (Jr\.?|Sr\.?|II|III|IV)$/,"");
// "B. Bowers", as on the player card; a defense by its team's name.
const recordBrief = ({name,position}) => position === "DEF" ? name.split(" ").at(-1) : globalThis.SCCPlayerCard.shortName({name:withoutSuffix(name),position});
const recordWide = () => innerWidth >= 1000;
const recordSorted = pieces => [...pieces].sort((a, b) => (b.at?.[0]?.value ?? 0) - (a.at?.[0]?.value ?? 0));

// "B. Bowers, D. Henry, K. Allen" or "2027 1.07, 1.11": everything, so a line may wrap, but
// never inside a name, nor between a year's first two picks.
function recordNames(pieces) {
  let season = "", before = 0;
  return recordSorted(pieces).map((piece, i) => {
    const gap = i ? ", " : "";
    if (!piece.pick) { season = ""; const info = playerInfo(piece.id); return gap + (recordWide() ? info.name : recordBrief(info)).replaceAll(" ","\u00a0"); }
    const {pick} = piece, at = piece.at?.findLast(Boolean), slot = at?.slot ?? at?.spot?.slot, words = slot ? recordSpot(pick.round,slot) : recordRound(pick.round), same = season === pick.season;
    season = pick.season;
    before = same ? before + 1 : 0;
    return same ? `${before === 1 ? ",\u00a0" : gap}${words}` : `${gap}${pick.season}\u00a0${words}`;
  }).join("");
}

const recordPlaces = places => places.map(([place,season]) => `${place === "1st" ? "Title" : place} ’${season.slice(2)}`).join(", ");

// A piece on one of the dates: its name that day and what became of it.
function recordPiece(piece, i) {
  const at = piece.at[i], {pick} = piece, result = {position:pick ? "PICK" : playerInfo(piece.id).position,sub:[],points:at.points,then:piece.at[0].points,use:piece.use[i],player:Boolean(at.id)};
  result.name = pick ? `${pick.season} ${at.spot ? recordSpot(pick.round,at.spot.slot) : recordRound(pick.round)}` : playerInfo(piece.id).name;
  if (pick && at.spot && !at.spot.sure) result.sub.push("estimated");
  if (pick && at.id) {
    result.sub.push(`${pick.season} ${recordSpot(pick.round,at.slot)}`);
    Object.assign(result,{name:playerInfo(at.id).name,position:playerInfo(at.id).position});
  }
  if (at.again) result.sub.push(`traded ${recordMonth(at.again)}`);
  if (at.dropped) result.sub.push("dropped");
  return result;
}

// ---- Drawing ----

function recordArrow(host, direction, words = direction > 0 ? "up" : "down") {
  if (!direction) return append(host,"span","","record-arrow");
  const arrow = svgNode(host,"svg",{viewBox:"0 0 10 10",class:`record-arrow ${direction > 0 ? "is-up" : "is-down"}`,role:"img","aria-label":words});
  svgNode(arrow,"path",{d:direction > 0 ? "M5 1l4.5 8h-9z" : "M5 9L.5 1h9z"});
  return arrow;
}

const recordTone = letter => `tone-${letter[0].toLowerCase()}`;
const signed = value => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value)}`;
const recordSteps = (host, value, plain = false) => append(host,"strong",signed(value),plain || !value ? "record-flat" : value > 0 ? "record-plus" : "record-minus");

function recordCell(row, value = "", className = "", tag = "td") {
  const cell = append(row,tag,value,className);
  if (tag === "th") cell.scope = "row";
  return cell;
}

function recordTable(host, className, heads) {
  const table = append(host,"table","",`record-table ${className}`), row = append(append(table,"thead"),"tr");
  for (const [words,kind = ""] of heads) append(row,"th",words,kind).scope = "col";
  return append(table,"tbody");
}

// You against them: number, bar, number, and what it does to the grade.
function appendVersus(host, result, i) {
  const column = result.columns[i], body = recordTable(host,"record-versus",[["You","is-you"],[""],["Them"],["Grade"]]);
  const duel = (name, a, b, steps) => {
    const row = append(body,"tr");
    recordCell(row,a.toLocaleString("en-US"),a >= b ? "is-more" : "");
    const middle = recordCell(row,name,"","th"), bar = append(middle,"span","","record-bar");
    bar.setAttribute("aria-hidden","true");
    append(bar,"span").style.flexGrow = String(a || (b ? 0 : 1));
    append(bar,"span").style.flexGrow = String(b || (a ? 0 : 1));
    recordCell(row,b.toLocaleString("en-US"),b >= a ? "is-more" : "");
    recordSteps(recordCell(row),steps);
  };
  const note = (name, sub, steps, className = "") => {
    const row = append(body,"tr");
    recordCell(row);
    const middle = recordCell(row,name,className,"th");
    if (sub) append(middle,"small",sub);
    recordCell(row);
    recordSteps(recordCell(row),steps);
  };
  duel(i === 2 && !result.final ? "Value today" : `Value ${recordLabel(result,i)}`,Math.max(0,Math.round(column.me)),Math.round(column.them),column.steps.value);
  if (!i) {
    if (result.goal) {
      const change = result.goal.lineup;
      note(`Goal: ${result.goal.win ? "Win now" : "Build"}`,Math.abs(change) < .05 ? "same lineup" : `lineup ${change > 0 ? "+" : "−"}${Math.abs(change).toFixed(1)} a week`,column.steps.goal);
    }
  } else {
    if (column.points) duel("Points from starts",...column.points,column.steps.points);
    if (column.places.length) note(recordPlaces(column.places),"",column.steps.title,"record-place");
  }
  append(host,"p","Even trade = B. +1 is one step up: B+.","record-note");
}

// The same seasons, replayed without the trade.
function appendRecordTeam(host, result, i) {
  const column = result.columns[i];
  if (!i || !column.record.games) return;
  const body = recordTable(host,"record-team",[["Your team","is-title"],["With it"],["Est. without"],[""]]);
  const line = (name, sub, a, b, change, plain = false) => {
    const row = append(body,"tr"), head = recordCell(row,name,"","th");
    if (sub) append(head,"small",sub);
    recordCell(row,a,"is-more");
    recordCell(row,b);
    const cell = recordCell(row);
    recordSteps(cell,change,plain);
    append(cell,"span"," ");
    recordArrow(cell,plain ? 0 : Math.sign(change),change > 0 ? "better with it" : "worse with it");
  };
  const wins = ({won,games}) => `${won}–${games - won}`;
  // Losing more is no harm to a team that builds.
  for (const [name,tally] of [["Record",column.record],["Playoffs",column.knockout]]) if (tally.games)
    line(name,"",wins(tally),`${tally.without}–${tally.games - tally.without}`,tally.won - tally.without,name === "Record" && result.goal?.win === false && tally.won < tally.without);
  const {own} = column;
  if (own) line(`Own ${own.season} 1st`,own.worth ? `worth ${signed(Math.round(own.worth))}, in Value` : "no change",recordSpot(1,own.at),recordSpot(1,own.was),own.was - own.at);
}

function appendRecordPieces(host, result, side, i) {
  const body = recordTable(host,`record-pieces ${i ? "" : "is-first"} is-${side}`,[[side === "me" ? "You got" : "They got","is-title"],[recordLabel(result,0)],...i ? [[recordLabel(result,i)],["Starts"],["Out"],["Wins"]] : []]);
  for (const piece of recordSorted(result.sides[side])) {
    const shown = recordPiece(piece,i), row = append(body,"tr"), head = recordCell(row,"","","th"), box = append(head,"div","","record-piece"), {use} = shown;
    append(box,"span",shown.position === "PICK" ? "PK" : shown.position,`exposure-position pos-${shown.position === "PICK" ? "picks" : shown.position.toLowerCase()}`);
    const words = append(box,"div");
    if (shown.position === "PICK" || !i) append(words,"span",shown.name);
    else {
      // The short name on a phone, the full one where there is room.
      append(words,"span",recordBrief(shown),"record-brief");
      append(words,"span",shown.name,"record-full");
    }
    if (shown.sub.length) append(words,"small",shown.sub.join(", "));
    recordCell(row,shown.then,i ? "" : "is-more");
    if (!i) continue;
    const now = recordCell(row,"","is-now");
    append(now,"strong",shown.points);
    append(now,"span"," ");
    recordArrow(now,Math.sign(shown.points - shown.then));
    if (!shown.player || !use.games) { for (let n = 0; n < 3; n += 1) recordCell(row,"–"); continue; }
    recordCell(row,use.healthy ? `${Math.round(100 * use.starts / use.healthy)}%` : "–","is-plain");
    recordCell(row,use.out,use.out ? "is-plain" : "");
    recordSteps(recordCell(row),use.wins);
  }
}

function drawRecordTrade(row, entry, i, key) {
  const body = append(row,"div","","record-body"), left = append(body,"div","","record-column"), dates = append(left,"div","","record-dates");
  dates.setAttribute("role","group");
  dates.setAttribute("aria-label","Grade on");
  entry.columns.forEach((column,n) => {
    if (!column) return;
    const button = tradeButton(dates,"",`record-${key}-${n}`,"",() => {
      recordState.dates.set(entry.id,n);
      drawTradeRecord();
    });
    append(button,"span",recordLabel(entry,n));
    append(button,"strong",column.letter,recordTone(column.letter));
    button.setAttribute("aria-pressed",String(n === i));
  });
  // Too new: one big game would decide today's grade.
  if (entry.next) {
    const next = append(dates,"div","","record-next");
    append(next,"span","Next grade");
    append(next,"strong",recordDay(entry.next));
  }
  appendVersus(left,entry,i);
  appendRecordTeam(append(body,"div","","record-column record-results"),entry,i);
  appendRecordPieces(append(body,"div","","record-column record-mine"),entry,"me",i);
  appendRecordPieces(append(body,"div","","record-column record-theirs"),entry,"them",i);
}

// The league's name today: it may have had another one.
function recordLeagueName(id) {
  let league = recordState.leagues.get(id);
  for (let later = league; later; later = recordState.next.get(recordId(later))) league = later;
  return String(league?.name || "").trim();
}

// A trade that opens. inside: in a line of Seasons or What works, as {key, league: with its
// name, value, unit}; what the trade did there then takes the place of its first grade.
function drawRecordRow(list, entry, inside = null) {
  const key = inside ? `${inside.key}-${entry.id}` : entry.id, open = recordState.open.has(key), row = append(list,"article","",`record-trade${open ? " is-open" : ""}`), {latest,trend} = globalThis.SCCTradeRecord, now = latest(entry), first = entry.columns[0];
  row.dataset.trade = key;
  const head = tradeButton(row,"",`record-${key}`,"record-head",() => {
    recordState.open[open ? "delete" : "add"](key);
    drawTradeRecord();
  });
  head.setAttribute("aria-expanded",String(open));
  const names = append(head,"span","","record-names");
  append(names,"strong",recordNames(entry.sides.me));
  append(names,"span",`for\u00a0${recordNames(entry.sides.them)}`);
  // A long league name gives way, not the title. Inside a line the date stands here too, and
  // goes to the next line when both don't fit.
  const sub = append(names,"small");
  if (!inside || inside.league) append(sub,"span",`${recordLeagueName(entry.leagueId)}${inside ? " ·\u00a0" : ""}`);
  const last = inside ? append(sub,"i",recordMonth(entry.date).replace(" ","\u00a0")) : sub;
  if (now.places?.length) append(last,"b",` · ${recordPlaces(now.places)}`);
  if (!open) {
    if (inside) drawRecordEffect(head,inside);
    else {
      const then = append(head,"span","","record-then");
      append(then,"b",first.letter);
      append(then,"small",recordMonth(entry.date));
      recordArrow(head,trend(entry),trend(entry) > 0 ? "better, now" : "worse, now");
    }
    const today = append(head,"span","","record-now");
    if (trend(entry) === null) {
      append(today,"b","–","is-waiting");
      append(today,"small",entry.next ? recordDay(entry.next) : "you left");
      if (entry.next) today.title = `Next grade on ${recordDay(entry.next)}`;
    } else {
      append(today,"b",now.letter,recordTone(now.letter));
      append(today,"small",recordLabel(entry,2));
    }
  }
  append(head,"span","⌄","suggest-chevron").setAttribute("aria-hidden","true");
  const chosen = recordState.dates.get(entry.id);
  if (open) drawRecordTrade(row,entry,entry.columns[chosen] ? chosen : entry.columns[2] ? 2 : 0,key);
}

// "+3" over "wins".
function drawRecordEffect(host, {value,unit}) {
  const effect = append(host,"span","","record-effect");
  if (value === null) append(effect,"b","–","record-flat");
  else append(effect,"b",signed(value),!value ? "record-flat" : value > 0 ? "record-plus" : "record-minus");
  append(effect,"small",Math.abs(value) === 1 ? unit : `${unit}s`);
}

// Trades without a grade, by reason, in one closed line.
function drawUngraded(body, entries) {
  const {WHY} = globalThis.SCCTradeRecord, more = append(body,"details","","partner-more record-without");
  more.open = recordState.without;
  more.addEventListener("toggle",() => { recordState.without = more.open; });
  append(more,"summary",`${plural(entries.length,"trade")} without a grade`).dataset.focus = "record-without";
  for (const why of Object.keys(WHY)) {
    const found = entries.filter(entry => entry.why === why);
    if (!found.length) continue;
    append(more,"h4",`${WHY[why]} (${found.length})`);
    const list = append(more,"ul","","partner-ideas");
    for (const entry of found) {
      const line = append(list,"li","","target-rest");
      append(line,"strong",`${recordNames(entry.sides.me) || "Budget money"} for ${recordNames(entry.sides.them) || "budget money"}`);
      append(line,"span",`${recordLeagueName(entry.leagueId)} · ${recordMonth(entry.date)}`);
    }
  }
}

// What to show, as on the Players tab.
function drawRecordViews(body, state) {
  const views = append(body,"div","","record-views");
  views.setAttribute("role","group");
  views.setAttribute("aria-label","What to show");
  for (const [id,label] of RECORD_VIEWS) tradeButton(views,label,`record-view-${id}`,"",() => {
    state.view = id;
    drawTradeRecord();
  }).setAttribute("aria-pressed",String(state.view === id));
}

// The headings above the lines of a card. Hidden from screen readers: each line says it all.
function recordHeads(card, words, title = "") {
  const row = append(card,"div","","record-line record-heads");
  if (title) append(row,"h4",title);
  for (const word of words) append(row,"span",word).setAttribute("aria-hidden","true");
}

// A line that shows its trades when it is tapped. says: the whole line in words.
function recordLine(card, key, says, fill, trades) {
  const open = recordState.open.has(key), part = append(card,"article","",`record-part${open ? " is-open" : ""}`);
  part.dataset.line = key;
  const button = tradeButton(part,"",`record-line-${key}`,"record-line",() => {
    recordState.open[open ? "delete" : "add"](key);
    drawTradeRecord();
  });
  button.setAttribute("aria-expanded",String(open));
  button.setAttribute("aria-label",says);
  fill(button);
  append(button,"span","⌄","suggest-chevron").setAttribute("aria-hidden","true");
  if (open) trades(append(part,"div","","record-list"));
}

// "Show all 46" and back.
function recordAll(host, key, count) {
  const all = recordState.all.has(key);
  tradeButton(host,all ? "Show fewer" : `Show all ${count}`,`record-all-${key}`,"record-all",() => {
    recordState.all[all ? "delete" : "add"](key);
    drawTradeRecord();
  }).setAttribute("aria-expanded",String(all));
}

// The newest season first. A league's name has a line of its own, so it is never cut; its
// numbers are below.
function drawRecordSeasons(host, {list,total}, win, notes) {
  const {gain} = globalThis.SCCTradeSeasons, key = win ? "win" : "build", units = value => `${win ? "win" : "draft spot"}${Math.abs(value) === 1 ? "" : "s"}`;
  const card = append(host,"section","",`record-card is-seasons is-${key}`), head = append(card,"h4","","record-total");
  append(head,"span",win ? "Win now" : "Build");
  append(head,"small",plural(list.length,"season"));
  append(head,"strong",`${signed(total)} ${units(total)}`,!total ? "record-flat" : total > 0 ? "record-plus" : "record-minus");
  if (list.length) recordHeads(card,["Newest first",win ? "Record" : "Own 1st","Est. without",win ? "Wins" : "Spots"]);
  for (const one of recordState.all.has(key) ? list : list.slice(0,RECORD_SEASONS)) {
    const change = gain(one), year = `’${String(one.year).slice(2)}`, name = recordLeagueName(one.leagueId), finish = one.finish === "1st" ? "Title" : one.finish, trades = plural(one.deals.length,"trade");
    const real = win ? `${one.won}–${one.games - one.won}` : recordSpot(1,one.own.at), other = win ? `${one.without}–${one.games - one.without}` : recordSpot(1,one.own.was);
    const says = `${name} ${year}, ${trades}${one.running ? " so far" : ""}${finish ? `, ${finish}` : ""}: ${real}, estimated ${other} without your trades, ${signed(change)} ${units(change)}`;
    recordLine(card,`season-${one.leagueId}-${one.year}`,says,button => {
      append(button,"strong",`${name}\u00a0${year}`);
      const sub = append(button,"small",`${trades}${one.running ? " so far" : ""}`);
      if (finish) append(sub,"b",` · ${finish}`);
      append(button,"b",real);
      append(button,"span",other);
      const cell = append(button,"span");
      recordSteps(cell,change);
      append(cell,"span"," ");
      recordArrow(cell,Math.sign(change),"");
    },inside => drawSeasonTrades(inside,one,win));
  }
  if (list.length > RECORD_SEASONS) recordAll(card,key,list.length);
  for (const note of notes) append(card,"p",note,"record-note");
}

// The trades of a season, newest first, with what each of them did in that season.
function drawSeasonTrades(list, one, win) {
  const {WHY,FIRST_DAY} = globalThis.SCCTradeRecord, found = new Map((recordState.entries.get(one.leagueId) || []).map(entry => [entry.id,entry]));
  for (const deal of one.deals) {
    const entry = found.get(deal.id);
    if (entry && !entry.why) {
      drawRecordRow(list,entry,{key:"season",league:false,value:win ? entry.inSeason.wins : entry.inSeason.spots,unit:win ? "win" : "spot"});
      continue;
    }
    const row = append(list,"div","","record-trade record-plain"), names = append(append(row,"div","","record-head"),"span","","record-names");
    row.dataset.trade = `season-${deal.id}`;
    append(names,"strong",recordNames(deal.sides.me) || "Budget money");
    append(names,"span",`for\u00a0${recordNames(deal.sides.them) || "budget money"}`);
    append(append(names,"small"),"i",`${recordMonth(deal.date)} · No grade: ${entry ? WHY[entry.why].replace(/^[A-Z](?![A-Z])/,letter => letter.toLowerCase()) : deal.date < FIRST_DAY ? "no prices before April 2022" : "not read yet"}`);
  }
  if (one.deals.length > 1) append(list,"p",`Each trade by itself${win ? "" : ", in spots of your own 1st"}. Together they can do more or less.`,"record-note");
}

function drawRecordYears(body, state) {
  const {win,build} = globalThis.SCCTradeSeasons.groups([...state.years.values()].filter(Boolean)), notes = [];
  if (build.sold) notes.push(`${plural(build.sold,"more season")} without your own 1st.`);
  if (build.open) notes.push(`${plural(build.open,"more season")} once the regular season is over.`);
  const cards = append(body,"div","","record-cards");
  if (win.list.length) drawRecordSeasons(cards,win,true,[]);
  if (build.list.length || notes.length) drawRecordSeasons(cards,build,false,notes);
  if (win.list.length || build.list.length) append(body,"p","Each season replayed without any of your trades that year. Tap one to see them.","record-note");
  else if (!notes.length && state.status === "ready") append(body,"p","No season with a trade before its playoffs yet.","status");
}

// Your trades by the best piece you got, and by the best one you gave. Tapped, a position
// shows its trades, newest first.
function drawRecordPatterns(body, graded) {
  const {patterns,winsOf} = globalThis.SCCTradeSeasons, cards = append(body,"div","","record-cards");
  for (const [side,title] of [["me","Best piece you got"],["them","Best piece you gave"]]) {
    const list = patterns(graded,side,id => playerInfo(id).position);
    if (!list.length) continue;
    const card = append(cards,"section","","record-card is-works");
    recordHeads(card,["B or better","Wins"],title);
    for (const {position,entries,good,wins} of list) {
      const key = `${side}-${position}`, share = Math.round(100 * good), tenths = wins === null ? null : Math.round(10 * wins) / 10, label = position === "PICK" ? "PK" : position, trades = plural(entries.length,"trade");
      const added = tenths === null ? "–" : `${tenths > 0 ? "+" : tenths < 0 ? "−" : ""}${Math.abs(tenths).toFixed(1)}`;
      recordLine(card,key,`${title}, ${position === "PICK" ? "pick" : position}: ${trades}, ${share}% are a B or better${tenths === null ? "" : `, ${added} wins on average`}`,button => {
        const name = append(button,"span","","record-piece");
        append(name,"span",label,`exposure-position pos-${position === "PICK" ? "picks" : position.toLowerCase()}`);
        append(name,"span",trades,"record-count");
        const cell = append(button,"span","","record-share");
        append(append(cell,"span","","record-track"),"span").style.width = `${share}%`;
        append(cell,"strong",`${share}%`);
        append(button,"strong",added,!tenths ? "record-flat" : tenths > 0 ? "record-plus" : "record-minus");
      },inside => {
        for (const entry of recordState.all.has(key) ? entries : entries.slice(0,RECORD_INSIDE)) drawRecordRow(inside,entry,{key,league:true,value:winsOf(entry),unit:"win"});
        if (entries.length > RECORD_INSIDE) recordAll(inside,key,entries.length);
      });
    }
  }
  if (cards.childElementCount) append(body,"p","Wins: what a trade added to your team’s record, on average. Tap a line for its trades, newest first.","record-note");
  else if (recordState.status === "ready") append(body,"p","No trade has a later grade yet. The first one comes six weeks after the trade.","status");
}

const recordGrades = entry => {
  const {gradeOf} = globalThis.SCCTradeFlow;
  return {from:gradeOf(entry.columns[0].letter),to:gradeOf(entry.columns.at(-1).letter)};
};

// From the grade on the trade date to the grade now (TRADE-RECORD.4): a band for each way,
// as thick as it has trades. A tapped grade shows its bands and its trades only.
function drawRecordFlow(body, later, fresh) {
  const {GRADES,flows,fits,count,layout,band} = globalThis.SCCTradeFlow, state = recordState, pick = state.flow;
  const list = flows(later.map(entry => [entry.columns[0].letter,entry.columns.at(-1).letter])), plan = layout(list), chosen = flow => fits(flow,pick);
  const name = grade => grade === "D" ? "D/F" : grade, key = one => `record-flow-${one.side}-${one.grade}`;
  const box = append(body,"div","","record-flow"), words = append(box,"p","","record-moves");
  const ways = [[1,"up a letter"],[0,"same"],[-1,"down a letter"]].map(([way,says]) => {
    const part = append(words,"span");
    if (way > 0) recordArrow(part,way,"").setAttribute("aria-hidden","true");
    append(part,"strong",count(list,flow => chosen(flow) && flow.way === way));
    append(part,"span",says);
    return [way,part];
  });
  recordArrow(ways[2][1],-1,"").setAttribute("aria-hidden","true");
  const dates = append(box,"p","","record-flow-dates"), chart = append(box,"div","","record-flow-chart");
  append(dates,"span","Trade date");
  append(dates,"span","Now");
  chart.style.height = `${plan.height}px`;
  // The picked grade is drawn from the same place, so nothing moves under the finger.
  const side = id => {
    const column = append(chart,"div","","record-flow-side");
    column.setAttribute("role","group");
    column.setAttribute("aria-label",id === "from" ? "Grade on the trade date" : "Grade now");
    for (const one of plan[id]) {
      const own = pick?.side === id, on = own && pick.grade === one.grade, n = own || !pick ? one.n : count(list,flow => chosen(flow) && flow[id] === one.grade);
      const button = tradeButton(column,"",key({side:id,grade:one.grade}),`${recordTone(one.grade)}${pick && !on && (own || !n) ? " is-faded" : ""}`,() => {
        Object.assign(state,{flow:on ? null : {side:id,grade:one.grade},shown:RECORD_SHOWN});
        drawTradeRecord(keepSuggestionFocus);
      });
      Object.assign(button.style,{top:`${one.top}px`,height:`${one.height}px`});
      button.setAttribute("aria-pressed",String(on));
      button.setAttribute("aria-label",`${id === "from" ? "Trade date" : "Now"} ${name(one.grade)}: ${plural(n,"trade")}`);
      const label = append(button,"span");
      append(label,"strong",name(one.grade));
      append(label,"small",n);
      append(button,"i").style.height = `${Math.max(3,one.size)}px`;
    }
  };
  side("from");
  const svg = svgNode(chart,"svg",{viewBox:`0 0 100 ${plan.height}`,preserveAspectRatio:"none",role:"img","aria-label":`From the trade date to now: ${list.map(flow => `${flow.n} ${name(flow.from)} to ${name(flow.to)}`).join(", ")}`});
  // Bands that are not picked lie behind the others.
  for (const flow of [...plan.bands].sort((a,b) => chosen(a) - chosen(b) || Math.abs(a.way) - Math.abs(b.way)))
    svgNode(svgNode(svg,"path",{d:band(flow),class:!chosen(flow) ? "is-dim" : flow.way > 0 ? "is-up" : flow.way < 0 ? "is-down" : "is-same"}),"title",{},`${plural(flow.n,"trade")} from ${name(flow.from)} to ${name(flow.to)}`);
  side("to");
  const foot = append(box,"div","","record-flow-foot");
  if (!pick) {
    append(foot,"span",`Tap a grade to see its trades.${fresh ? ` ${fresh} ${fresh === 1 ? "is" : "are"} still too new.` : ""}`);
    return;
  }
  const other = pick.side === "from" ? "to" : "from", n = count(list,chosen), which = pick.grade === "A" ? "an A" : pick.grade === "D" ? "a D or F" : `a ${pick.grade}`;
  const parts = GRADES.map(grade => [grade,count(list,flow => chosen(flow) && flow[other] === grade)]).filter(([,many]) => many).map(([grade,many]) => `${many}\u00a0${name(grade)}`).join(", ");
  append(foot,"b",pick.side === "from" ? `${n} started as ${which}. Now ${parts}.` : `${n} ${n === 1 ? "is" : "are"} ${which} now. Started as ${parts}.`);
  tradeButton(foot,"Show all","record-flow-all","",() => {
    Object.assign(state,{flow:null,shown:RECORD_SHOWN});
    drawTradeRecord(keepSuggestionFocus);
    body.querySelector(`[data-focus="${key(pick)}"]`)?.focus({preventScroll:true});
  });
}

function paintRecordWork() {
  const line = $("tradeRecordBody").querySelector(".record-work");
  if (!line) return;
  const words = recordState.work || (recordState.rests ? globalThis.SCCSleeperPace.note() : "");
  line.textContent = words;
  line.hidden = !words;
}

// New rows come in above while you read: what you look at stays where it is.
function keepRecordPlace(body, draw) {
  const top = element => element?.getBoundingClientRect().top, rows = [...body.querySelectorAll("[data-trade]")], start = rows[0] && top(rows[0]);
  const anchor = start < 60 ? rows.find(row => row.getBoundingClientRect().bottom > 100) : rows.find(row => row.classList.contains("is-open") && top(row) < innerHeight);
  const id = anchor?.dataset.trade, before = top(anchor);
  keepSuggestionFocus(body,draw);
  const after = id && top(body.querySelector(`[data-trade="${CSS.escape(id)}"]`)), panel = body.closest(".tab-panel");
  if (after != null && after !== before) panel.scrollTop += after - before;
}

function drawTradeRecord(keep = keepRecordPlace) {
  const section = $("tradeRecordSection"), body = $("tradeRecordBody"), state = recordState;
  if (!section.open) return body.replaceChildren();
  const all = [...state.entries.values()].flat().sort((a, b) => b.time - a.time), graded = all.filter(entry => !entry.why), skipped = all.filter(entry => entry.why), oldest = graded.at(-1)?.date;
  text("tradeRecordSummary",graded.length ? `${plural(graded.length,"trade")} since ${new Date(`${oldest}T12:00:00Z`).toLocaleDateString("en-US",{month:"long",year:"numeric",timeZone:"UTC"})}` : "How your trades turned out");
  keep(body,() => {
    body.replaceChildren();
    const says = message => append(body,"p",message,"status");
    if (!recordItems().length) return says(loadedUsername ? "No dynasty leagues here. Trade Grades is for trades in dynasty leagues." : "Load your leagues to see your trades.");
    if (state.status === "failed" && !graded.length) {
      says("Trade Grades is unavailable right now.");
      tradeButton(body,"Try again","record-again","rankings-more",readRecordAgain);
      return;
    }
    const view = graded.length ? state.view : "trades", mine = view === "trades";
    if (graded.length) drawRecordViews(body,state);
    const later = graded.filter(entry => entry.columns.at(-1)), fits = entry => globalThis.SCCTradeFlow.fits(recordGrades(entry),state.flow);
    // A picked grade can be empty after a new reading.
    if (state.flow && !later.some(fits)) state.flow = null;
    // Too new: a second grade comes. In a league you left, it does not.
    if (mine && later.length) drawRecordFlow(body,later,graded.filter(entry => !entry.columns.at(-1) && entry.next).length);
    append(body,"p","","partner-note record-work").setAttribute("role","status");
    paintRecordWork();
    if (state.failed.size && state.status === "ready") {
      append(body,"p",`${plural(state.failed.size,"league season")} could not be read.`,"partner-note");
      tradeButton(body,"Try again","record-again","rankings-more",readRecordAgain);
    }
    if (view === "seasons") drawRecordYears(body,state);
    if (view === "works") drawRecordPatterns(body,graded);
    const list = append(body,"div","","record-list");
    const trades = state.flow ? later.filter(fits) : graded;
    if (mine) for (const entry of trades.slice(0,state.shown)) drawRecordRow(list,entry);
    const left = mine ? trades.length - state.shown : 0;
    if (left > 0) tradeButton(body,`Show ${Math.min(left,RECORD_SHOWN)} more of ${trades.length}`,"record-more","rankings-more",() => {
      state.shown += RECORD_SHOWN;
      drawTradeRecord();
    });
    if (!graded.length && state.status === "ready" && !state.failed.size) says("No trades to grade here.");
    if (!playerDatabase && !all.length) says("Waiting for Sleeper's player list…");
    if (mine && !state.flow && skipped.length) drawUngraded(body,skipped);
    if (state.status === "ready" && !state.older && Number(SEASON) - 2 >= RECORD_FIRST) tradeButton(body,`Read ${Number(SEASON) - 2 > RECORD_FIRST ? `${RECORD_FIRST} to ` : ""}${Number(SEASON) - 2}`,"record-older","rankings-more",() => {
      saveChoice(RECORD_OLDER_KEY,"1");
      state.older = true;
      state.status = "";
      renderTradeRecord();
    });
  });
}

// Called with every redraw of the Teams tab.
function renderTradeRecord() {
  drawTradeRecord();
  void fillTradeRecord();
}

function resetTradeRecord() {
  recordState = newRecordState();
  recordStore.forget();
  $("tradeRecordSection").open = false;
  renderTradeRecord();
}

$("tradeRecordSection").addEventListener("toggle",() => {
  const old = recordState.status === "ready" && Date.now() - recordState.at > RECORD_FRESH;
  if ($("tradeRecordSection").open && (old || recordState.failed.size || recordState.status === "failed" || recordState.rests)) return readRecordAgain();
  renderTradeRecord();
});
document.addEventListener("scc:tab",event => {
  if (event.detail === "teams") void fillTradeRecord();
});
renderTradeRecord();
