"use strict";

// Best Deals (BEST-DEALS.1): a section on the Teams tab, for the usernames in
// best_deals.js. One row per leaguemate with the trades that favor my team most,
// and what that manager's past trades and rosters show. Loads after
// trade_targets_view.js and uses the teams, goals and trade boxes of Trade
// Suggestions; the rules are in best_deals.js.
// Read-only: nothing is sent to Sleeper, and no profile leaves the browser.

const DEAL_TRADES_KEY = "scc_deal_trades_v1", DEAL_MANAGERS_KEY = "scc_deal_managers_v1";
const DEALS_SHOWN = 10;
const DEAL_ROSTERS = 20, DEAL_TRADE_LEAGUES = 10;   // other leagues of a manager that are read
const DEAL_KEPT_DAYS = 7, DEAL_KEPT_TIER = 12;      // how long, and which players of those leagues are kept
const dealResults = new WeakMap();                  // item -> {inputs, entries}
// history: trades of shared leagues, league season -> {owners, trades}. managers:
// owner -> {status, others, read, held, trades, leagues, liked: WeakMap item -> {inputs, ideas}}.
// view: "manager" or "rise"; players: opened in the second. rests: something was left
// unread because reading from Sleeper rests (sleeper_pace.js).
const newDealState = () => ({view:"manager",players:new Set(),open:new Set(),shown:DEALS_SHOWN,stuck:new Set(),managers:new Map(),profiles:new Map(),work:"",rests:false,
  history:{status:"",leagues:new Map(),done:0,total:0,failed:0}});
let dealState = newDealState();

const dealsAllowed = () => globalThis.SCCBestDeals.allowed(loadedUsername);
const dealsVisible = () => dealsAllowed() && $("bestDealsSection").open && document.body.dataset.activeTab === "teams";

// Takes its turn with all reading in the background, so that the app stays within Sleeper's limit.
const dealData = path => dealRead(() => globalThis.SCCSleeperPace.background(`${API}/${path}`,address => getData(address)));

async function dealRead(read) {
  const state = dealState;
  try {
    return await read();
  } catch (error) {
    if (error.resting) state.rests = true;
    throw error;
  }
}

// While reading rests, the jobs that are left would fail without being asked.
async function dealWork(jobs, run) {
  const state = dealState;
  await Promise.all(Array.from({length:6},async () => { while (jobs.length && !state.rests) await run(jobs.shift()); }));
}

// Reads again what did not load: when the section is opened again, and after a rest.
function retryDeals() {
  dealState.rests = false;
  dealState.stuck.clear();
  if (dealState.history.failed && dealState.history.status === "ready") dealState.history = newDealState().history;
  for (const [owner,entry] of dealState.managers) {
    if (entry.status === "failed") dealState.managers.delete(owner);
    else if (entry.trades === "rests") entry.trades = "";
  }
}

// ---- Deals ----

const dealInputs = (item, known) => [known.outlook,known.goal,known.market.period.days,marketFiles.values.data,tradePicks(item),tradeInSeason(item),known.season.key];
const sameInputs = (saved, inputs) => Boolean(saved?.inputs.every((input,i) => input === inputs[i]));

function savedDeals(item) {
  const known = tradeSuggestion(item);
  if (!known.mine) return known.status === "loading" ? null : [];
  const saved = dealResults.get(item);
  return sameInputs(saved,dealInputs(item,known)) ? saved.entries : null;
}

// 1: usually gains from now on, -1: usually loses, 0: nothing known.
const seasonSign = piece => { const season = pieceSeason(piece); return season ? season.up ? 1 : -1 : 0; };

async function findDeals(item) {
  const known = tradeSuggestion(item,false);
  if (!known.mine) return;
  const module = globalThis.SCCBestDeals, partners = globalThis.SCCTradePartners, {goal,config,season,mine} = known, inputs = dealInputs(item,known);
  const {now,me,others} = tradeLeagueTeams(item,known), entries = [], rise = risingPlayers();
  for (const team of others) {
    const owner = String(tradeRoster(item,team.row.rosterId)?.owner_id || "");
    if (!owner) continue;   // nobody to ask
    await new Promise(resolve => setTimeout(resolve,0));
    if (tradePartnerGoal(item,mine) !== goal) return;
    const {thin} = partners.reasons(team.shown.positions,now.teams.length);
    const search = (focus, edge = true, least) => partners.between({least,slots:now.slots,mine:me.pieces(),theirs:team.pieces(),goal,theirGoal:team.goal,config,focus,
      edge:edge ? {...module.EDGE,rate:idea => module.rate(idea,{thin:thin?.position,rise,season:seasonSign})} : null});
    entries.push({owner,item,goal,league:item.league.name || "Unnamed league",closed:season.closed || season.over,next:season.next(mine.rosterId),
      team,thin:thin?.position || null,thinRank:thin?.rank,teams:now.teams.length,ideas:search({}),search});
  }
  dealResults.set(item,{inputs,entries});
}

// ---- What a manager's leagues show ----

// Shared dynasty leagues, whatever the filters say.
const dealLeagues = () => tradeLeagues().map(item => ({item,id:String(item.league.league_id)}));

function savedDealTrades() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEAL_TRADES_KEY));
    if (saved && typeof saved === "object" && !Array.isArray(saved)) return saved;
  } catch (_) { /* private mode or damaged: load them again */ }
  return {};
}

const rosterOwners = rosters => Object.fromEntries(rosters.filter(roster => roster?.owner_id).map(roster => [roster.roster_id,String(roster.owner_id)]));

// Trades of this season and last. A finished week never changes, so it is read
// once per browser; the current week and the one before are read every visit.
async function loadDealTrades() {
  const state = dealState, history = state.history, account = accountVersion, current = () => state === dealState && account === accountVersion;
  if (history.status) return;
  history.status = "loading";
  const saved = savedDealTrades(), jobs = [], kept = {};
  const read = (id, season, owners, last, finished, startup) => {
    const own = saved[id]?.weeks && (saved[id].startup ?? null) === startup ? saved[id] : {season,weeks:{}};
    own.startup = startup;
    if (owners) own.owners = owners;
    kept[id] = own;
    for (let week = 1; week <= last; week++) if (!Array.isArray(own.weeks[week]) || !finished && week >= last - 1) jobs.push({id,own,week,over:finished || week < last - 1});
  };
  const before = [], {startupOf} = globalThis.SCCBestDeals;
  for (const {item,id} of dealLeagues()) {
    if (item.previous) read(id,Number(item.league.season),rosterOwners(item.rosters),1,false,null);
    const played = seasonItem(item) || item, playedId = String(played.league.league_id);
    read(playedId,Number(SEASON),rosterOwners(played.rosters),Math.min(18,Math.max(1,Number(currentNFLWeek) || 1)),false,startupOf(played.league));
    const last = String(played.league.previous_league_id || "0");
    if (last !== "0") before.push(last);
  }
  await dealWork(before,async id => {
    if (!current()) return;
    try {
      let owners = saved[id]?.owners, startup = saved[id]?.startup;
      if (startup === undefined) startup = startupOf(await dealData(`league/${encodeURIComponent(id)}`));
      if (!owners) {
        const rosters = await dealData(`league/${encodeURIComponent(id)}/rosters`);
        if (!Array.isArray(rosters)) throw new Error("No rosters");
        owners = rosterOwners(rosters);
      }
      read(id,Number(SEASON) - 1,owners,18,true,startup);
    } catch (error) {
      history.failed++;
      console.warn("Last season's teams unavailable:",error);
    }
  });
  if (!current()) return;
  history.total = jobs.length;
  await dealWork(jobs,async ({id,own,week,over}) => {
    if (!current()) return;
    try {
      // Trade Grades keeps the same weeks, so neither reads what the other has.
      const trades = globalThis.SCCBestDeals.compact(await dealRead(() => recordStore.weekTrades(id,week,over)),
        new Map(Object.entries(own.owners).map(([roster,owner]) => [Number(roster),owner])),own.startup);
      if (!trades) throw new Error("No list of trades");
      own.weeks[week] = trades;
    } catch (error) {
      history.failed++;
      console.warn(`Trades of Week ${week} unavailable:`,error);
    }
    if (++history.done % 10 === 0) paintDealWork();
  });
  if (!current()) return;
  if (state.rests) history.failed++;
  for (const [id,own] of Object.entries(kept)) history.leagues.set(id,{shared:true,season:own.season,owners:[...new Set(Object.values(own.owners))],trades:Object.values(own.weeks).flat()});
  // Leagues that are no longer shared, and seasons before the last, leave.
  if (history.total) try { localStorage.setItem(DEAL_TRADES_KEY,JSON.stringify(kept)); } catch (_) { /* full or blocked: they stay for this visit */ }
  history.status = "ready";
  state.profiles.clear();
}

function savedDealManagers() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEAL_MANAGERS_KEY));
    if (saved?.season === SEASON && saved.managers && typeof saved.managers === "object") return saved.managers;
  } catch (_) { /* private mode or damaged: load them again */ }
  return {};
}

// A manager's dynasty leagues that we don't share.
async function otherDealLeagues(owner) {
  const leagues = await dealData(`user/${encodeURIComponent(owner)}/leagues/nfl/${SEASON}`);
  if (!Array.isArray(leagues)) throw new Error("No leagues");
  const shared = new Set(dealLeagues().map(({item}) => String((seasonItem(item) || item).league.league_id)));
  return leagues.filter(league => leagueType(league) === "Dynasty" && !shared.has(String(league.league_id)));
}

async function dealRosters(leagues) {
  const read = [];
  await dealWork([...leagues],async league => {
    try {
      const rosters = await dealData(`league/${encodeURIComponent(league.league_id)}/rosters`);
      if (Array.isArray(rosters)) read.push({league,rosters});
    } catch (error) { console.warn("Another league's rosters are unavailable:",error); }
  });
  // A few of their leagues would be kept for a week as if they were all.
  if (dealState.rests) throw new Error("Reading from Sleeper rests");
  return read;
}

const keptDealManager = kept => Boolean(kept?.held?.counts) && Date.now() - kept.at < DEAL_KEPT_DAYS * 86400000;

// Who a manager has in other dynasty leagues, for the players they like. Kept for a week.
async function loadDealManager(owner, saved) {
  const state = dealState, kept = saved[owner], entry = {status:"loading",trades:"",leagues:[],liked:new WeakMap()};
  state.managers.set(owner,entry);
  try {
    if (!keptDealManager(kept)) {
      const others = await otherDealLeagues(owner), read = await dealRosters(others.slice(0,DEAL_ROSTERS)), tier = dealTier(currentMarket());
      const held = globalThis.SCCBestDeals.holdings(read.map(({rosters}) => rosters),owner);
      held.counts = Object.fromEntries(Object.entries(held.counts).filter(([id]) => tier(id) <= DEAL_KEPT_TIER));
      saved[owner] = {at:Date.now(),others:others.length,read:read.length,held};
    }
    Object.assign(entry,saved[owner],{status:"ready"});
  } catch (error) {
    entry.status = "failed";
    console.warn("A manager's other leagues are unavailable:",error);
  }
  state.profiles.delete(owner);
}

// This season's trades in some of those leagues, when the profile is opened.
async function loadDealManagerTrades(owner) {
  const state = dealState, account = accountVersion, entry = state.managers.get(owner), week = Math.min(18,Math.max(1,Number(currentNFLWeek) || 1));
  entry.trades = "loading";
  try {
    const read = await dealRosters((await otherDealLeagues(owner)).slice(0,DEAL_TRADE_LEAGUES));
    const leagues = read.map(({league,rosters}) => ({id:league.league_id,shared:false,owners:Object.values(rosterOwners(rosters)),
      byRoster:new Map(rosters.map(roster => [Number(roster.roster_id),roster.owner_id])),trades:[],failed:false,
      startup:globalThis.SCCBestDeals.startupOf(league)}));
    const jobs = leagues.flatMap(league => Array.from({length:week},(_,i) => ({league,week:i + 1})));
    await dealWork(jobs,async ({league,week:number}) => {
      if (state !== dealState || account !== accountVersion) return;
      try {
        const trades = globalThis.SCCBestDeals.compact(await dealData(`league/${encodeURIComponent(league.id)}/transactions/${number}`),league.byRoster,league.startup);
        if (!trades) throw new Error("No list of trades");
        league.trades.push(...trades);
      } catch (error) {
        league.failed = true;
      }
    });
    // A league with a week missing would count too few trades.
    entry.leagues = leagues.filter(league => !league.failed);
  } catch (error) {
    console.warn("A manager's other trades are unavailable:",error);
  }
  entry.trades = state.rests ? "rests" : "ready";
  state.profiles.delete(owner);
}

// Players whose value may rise, by the market and points on screen.
let dealRise = {inputs:[],found:new Map()};
function risingPlayers() {
  const market = currentMarket(), inputs = [marketFiles.values.data,market?.period.days,seasonStats,playerDatabase];
  if (!inputs.every((input,i) => input === dealRise.inputs[i])) dealRise = {inputs,found:globalThis.SCCBestDeals.rising((market?.rows || [])
    .filter(row => row.position !== "PICK").map(row => {
      const stats = seasonStats.get(row.id), games = Number(stats?.gp);
      return {id:row.id,position:row.position,age:Number(playerInfo(row.id).age),value:row.value,points:row.points,
        average:games >= globalThis.SCCTeamOutlook.MIN_GAMES ? (Number(stats.pts_ppr) || 0) / games : null};
    }))};
  return dealRise.found;
}

const dealTier = market => id => market?.byId.get(id)?.tier;
function dealProfile(owner) {
  const saved = dealState.profiles.get(owner), market = currentMarket(), files = [marketFiles.history.data,marketFiles.values.data,market?.period];
  if (saved && files.every((file,i) => file === saved.files[i])) return saved;
  const module = globalThis.SCCBestDeals, entry = dealState.managers.get(owner), shared = [...dealState.history.leagues.values()];
  const facts = module.profile(owner,[...shared,...entry?.leagues || []],{days:marketFiles.history.data || [],
    level:marketFiles.values.data ? globalThis.SCCMarketValues.waiverLevel(marketFiles.values.data) : 0,
    position:id => globalThis.SCCPlayerRankings.listPosition(playerDatabase?.[id]),me:String(commissionerAccountId || "")});
  const here = module.holdings(dealLeagues().map(({item}) => item.rosters),owner), held = entry?.held ? module.combine(here,entry.held) : here;
  const favorites = market ? module.favorites(held,dealTier(market)) : [];
  const profile = {files,facts,favorites,liked:new Set(favorites.map(player => player.id)),oneForMore:facts.oneForMore,
    activity:dealState.history.status === "ready" ? module.activity(facts,module.usual(shared)) : 1,
    leagues:held.leagues};
  dealState.profiles.set(owner,profile);
  return profile;
}

// Trades built around a player of mine that this manager likes.
function likedDeals(entry, liked) {
  const manager = dealState.managers.get(entry.owner), inputs = dealResults.get(entry.item)?.inputs, saved = manager?.liked.get(entry.item);
  if (!manager || !liked.size || !inputs) return [];
  if (saved?.inputs === inputs && saved.key === [...liked].join()) return saved.ideas;
  const ideas = entry.search({with:piece => liked.has(piece.id)});
  manager.liked.set(entry.item,{inputs,key:[...liked].join(),ideas});
  return ideas;
}

function dealRows() {
  const leagues = tradeSuggestionLeagues(), saved = leagues.map(savedDeals), entries = saved.flatMap(list => list || []), profiles = new Map();
  for (const {owner} of entries) if (!profiles.has(owner)) profiles.set(owner,dealProfile(owner));
  const found = entries.map(entry => ({...entry,ideas:[...entry.ideas,...likedDeals(entry,profiles.get(entry.owner).liked)]}));
  return {leagues,waiting:saved.filter((list,i) => list === null && !dealState.stuck.has(leagues[i])).length,profiles,rows:globalThis.SCCBestDeals.rows(found,profiles,risingPlayers(),seasonSign)};
}

function resumeDeals() {
  if (!dealState.rests) return;
  retryDeals();
  renderBestDeals();
}

// One pass: deals in every league, then past trades, then the managers on screen.
let dealsRunning = false;
async function fillBestDeals() {
  if (dealsRunning || !dealsVisible() || !seasonStats.size || !playerDatabase) return;
  dealsRunning = true;
  const state = dealState, on = () => state === dealState && dealsVisible();
  const says = work => { state.work = work; paintDealWork(); };
  try {
    await Promise.all([loadTradeInputs(),loadValueHistory()]);
    // The picks of several leagues load at a time, while deals are worked out.
    const queue = tradeSuggestionLeagues().filter(portfolioHasPicks);
    for (let i = 0; i < 4; i += 1) void (async () => { while (queue.length && on()) await loadPortfolioPicks(queue.shift()); })();
    for (;;) {
      const leagues = tradeSuggestionLeagues(), item = on() && leagues.find(row => !state.stuck.has(row) && savedDeals(row) === null);
      if (!item) break;
      says(`Checking ${plural(leagues.length,"league")}…`);
      if (portfolioHasPicks(item)) await loadPortfolioPicks(item);
      const goal = tradeSuggestion(item,false).goal;
      try {
        await findDeals(item);
      } catch (error) {
        console.warn("Best deals unavailable",error);
        state.stuck.add(item);
      }
      if (savedDeals(item) === null && tradeSuggestion(item).goal === goal) state.stuck.add(item);
    }
    await findRises(on);
    if (on()) {
      says("Reading past trades…");
      drawBestDeals();
      await loadDealTrades();
      if (on()) drawBestDeals();
    }
    // Everybody's favorites, those on screen first; an opened profile goes before the rest.
    const saved = savedDealManagers();
    let fresh = false;
    const keep = () => { try { localStorage.setItem(DEAL_MANAGERS_KEY,JSON.stringify({season:SEASON,managers:saved})); } catch (_) { /* full or blocked */ } };
    // Those of an earlier visit need no request.
    if (on()) await Promise.all([...dealRows().profiles.keys()].filter(owner => !state.managers.has(owner) && keptDealManager(saved[owner])).map(owner => loadDealManager(owner,saved)));
    while (on()) {
      await findRises(on);
      const {rows,profiles} = dealRows(), known = state.managers;
      const open = [...state.open].find(owner => known.get(owner)?.status === "ready" && !known.get(owner).trades);
      const waiting = [...new Set([...state.open,...rows.map(row => row.owner),...profiles.keys()])].filter(owner => !known.has(owner));
      if (open) {
        await loadDealManagerTrades(open);
        if (on()) drawBestDeals();
        continue;
      }
      if (!waiting.length) break;
      says(`Looking for players they like: ${Math.round(100 * known.size / (known.size + waiting.length))}%. The order can still change.`);
      const now = performance.now();
      await Promise.all(waiting.slice(0,6).map(owner => loadDealManager(owner,saved)));
      if (performance.now() - now > 50) fresh = true;
      if (fresh && known.size % 30 < 6) keep();
      // Only what is on screen is drawn again, so rows don't jump all the time.
      if (on() && (waiting.slice(0,6).some(owner => state.open.has(owner)) || known.size <= state.shown)) drawBestDeals();
    }
    if (fresh) keep();
  } finally {
    dealsRunning = false;
    if (state === dealState) says("");
    if (state.rests) void globalThis.SCCSleeperPace.afterRest(resumeDeals);
  }
  // Something changed meanwhile, such as a goal or a filter.
  if (on() && dealRows().waiting) void fillBestDeals();
  else if (dealsVisible()) drawBestDeals();
}

// ---- Drawing ----

function paintDealWork() {
  const {work,history} = dealState, line = $("bestDealsBody").querySelector(".deal-work");
  if (!line) return;
  const words = work && history.status === "loading" && history.total ? `Reading past trades: ${Math.round(100 * history.done / history.total)}%. The order can still change.` : work || (dealState.rests ? globalThis.SCCSleeperPace.note() : "");
  line.textContent = words;
  line.hidden = !words;
}

const dealCount = (counts, order = ["QB","RB","WR","TE","1st"]) => order.filter(kind => counts[kind])
  .map(kind => `${counts[kind]} ${kind}${counts[kind] === 1 ? "" : "s"}`).join(", ");

function appendDealProfile(host, row, profile) {
  const {facts,favorites,activity,leagues} = profile, module = globalThis.SCCBestDeals, manager = dealState.managers.get(row.owner), {history} = dealState;
  const box = append(host,"section","","deal-profile");
  append(box,"h4","What their trades show");
  const list = append(box,"dl","","deal-facts"), line = (name, words) => { append(list,"dt",name); append(list,"dd",words); };
  if (history.status !== "ready") line("Trades","Reading past trades…");
  else {
    const other = facts.trades - facts.shared;
    line("Trades",`${facts.shared} in ${plural(facts.seasons,"season")} of the leagues you share, since ${Number(SEASON) - 1} (${facts.seasons ? module.often(activity) === "about average" ? "about average" : `trades ${module.often(activity)}` : "new here"})` +
      `${facts.withMe ? `, ${facts.withMe} with you` : ""}.${facts.others ? ` ${other} this season in ${plural(facts.others,"other league")}.` : manager?.trades === "loading" ? " Reading other leagues…" : ""}`);
    if (facts.average === null) line("Value",`Too little to judge: ${plural(facts.priced,"trade")} with known values, ${module.JUDGE} needed.`);
    else {
      const pct = Math.round(100 * facts.average);
      line("Value",`${Math.abs(pct) >= 3 ? `${pct < 0 ? "Gave up" : "Got"} ${Math.abs(pct)}% more than they ${pct < 0 ? "got" : "gave"}` : "About even"} on average, in ${plural(facts.priced,"trade")}.` +
        `${facts.accepted ? ` ${facts.costly} of ${plural(facts.accepted,"accepted offer")} cost them over ${Math.round(100 * module.EDGE.min)}%.` : ""}`);
    }
    const shape = [facts.oneForMore && `gave several pieces for one ${facts.oneForMore}×`,facts.moreForOne && `gave one for several ${facts.moreForOne}×`].filter(Boolean).join(", ");
    if (shape) line("Shape",`${shape[0].toUpperCase()}${shape.slice(1)}.`);
    const got = dealCount(facts.got), gave = dealCount(facts.gave);
    if (got || gave) line("Pieces",`Got ${got || "none"}. Gave ${gave || "none"}.`);
  }
  if (!manager || manager.status === "loading") line("Likes","Looking through their other leagues…");
  else {
    const names = favorites.slice(0,5).map(({id,count}) => `${playerInfo(id).name} (${count})`).join(", ");
    line("Likes",`${names ? `${names} of ${plural(leagues,"league")}; ${favorites[0].usual.toFixed(1)} is usual.` : `No player stands out in ${plural(leagues,"league")}.`}` +
      `${manager.status === "failed" ? " Their other leagues did not load." : manager.read < manager.others ? ` ${manager.others - manager.read} more were not read.` : ""}`);
  }
  if (history.failed) append(box,"p","Some weeks could not be read, so counts may be low.","partner-note");
}

const riseWords = id => {
  const {scoring,price} = risingPlayers().get(id), {position,age} = playerInfo(id);
  return `${Math.floor(Number(age))}, scores ${position}${scoring}, priced ${position}${price}`;
};

// Why they could say yes, the strongest first, what it means for me, or why no. What each team gains is above it.
function dealPitch({idea,thin,thinRank,teams}, profile) {
  const module = globalThis.SCCBestDeals, reasons = [];
  for (const piece of module.brings(idea,profile.liked)) {
    const {count,usual} = profile.favorites.find(player => player.id === piece.id);
    reasons.push(`They seem to like ${piece.name}: ${count} of ${plural(profile.leagues,"league")}, where ${usual.toFixed(1)} is usual.`);
  }
  if (module.fills(idea,thin)) reasons.push(`They are thin at ${thin}: ${ordinal(thinRank)} of ${teams}.`);
  if (module.split(idea)) reasons.push(`They get one better piece for two${profile.oneForMore >= module.HABIT ? `, as they did ${profile.oneForMore}× before` : ""}.`);
  // Under Could rise the row says it.
  if (dealState.view !== "rise") for (const piece of module.gains(idea,risingPlayers())) reasons.push(`${piece.name} could rise: ${riseWords(piece.id)}.`);
  const good = module.timing(idea,seasonSign), seasons = new Set((good ? [...idea.gets.map(piece => [piece,1]),...idea.sends.map(piece => [piece,-1])] : [])
    .filter(([piece,side]) => seasonSign(piece) * side === good).map(([piece]) => pieceSeason(piece)));
  for (const season of seasons) reasons.push(`${good > 0 ? "Good" : "Bad"} timing: ${season.name} usually ${season.up ? "gain" : "lose"} until ${season.until}.`);
  for (const piece of module.asks(idea,profile.liked)) reasons.push(`Harder to get: they seem to like ${piece.name}.`);
  return reasons;
}

function appendDeal(host, deal, index, profile, origin) {
  const {item,idea,team,next,closed} = deal, box = append(host,"section","","target-league"), title = append(box,"h4","","league-name-row");
  prependLeagueTypeIcon(title,String(item.league.league_id));
  appendLeagueNameLabel(title,deal.league);
  if (dealState.view === "rise") append(box,"p",`${tradeTeamName(item,team.row.rosterId)} has him`,"partner-note");
  const gain = append(box,"p","","deal-gain");
  append(gain,"strong",idea.value ? `${tradeSigned(idea.value)} value` : "Fair trade");
  gain.append(idea.value ? ` for you, ${Math.round(100 * idea.pct)}% in your favor` : ` by market value${idea.little ? ", helps you more than them" : ""}`);
  append(box,"p",`Your goal here: ${tradeGoalName(deal.goal,next)}.${closed ? " Trading closed. A plan for when it opens." : ""}`,"partner-note");
  appendTradeTeam(box,item,tradeSuggestion(item).mine,{next,who:"You"});
  appendTradeTeam(box,item,team.shown,{next:team.next,racing:team.racing,who:"They"});
  const list = append(box,"ul","","partner-ideas");
  appendTradeIdea(list,item,team.shown,idea,index,next,team.next,origin);
  const reasons = dealPitch(deal,profile), pitch = document.createElement("ul");
  pitch.className = "deal-pitch";
  pitch.setAttribute("aria-label","For your pitch");
  for (const reason of reasons) append(pitch,"li",reason);
  if (reasons.length) list.lastElementChild.querySelector(".trade-apply").before(pitch);
}

function drawDealRow(host, row, profile) {
  const open = dealState.open.has(row.owner), [first] = row.deals, item = append(host,"li","",`suggest-league${open ? " is-open" : ""}`);
  item.dataset.deal = row.owner;
  const name = tradeTeamName(first.item,first.team.row.rosterId), module = globalThis.SCCBestDeals;
  const toggle = tradeButton(item,"",`deal-${row.owner}`,"suggest-toggle",() => {
    dealState.open[open ? "delete" : "add"](row.owner);
    drawBestDeals();
    void fillBestDeals();
  });
  toggle.setAttribute("aria-expanded",String(open));
  const label = append(toggle,"span","","suggest-text");
  append(label,"span",name,"suggest-name");
  const liked = row.deals.flatMap(deal => module.brings(deal.idea,profile.liked))[0], often = module.often(profile.activity);
  append(label,"small",[plural(row.all,"deal"),row.closed && "trading closed",dealState.history.status === "ready" && often !== "about average" && `trades ${often}`,
    liked && `likes ${liked.name}`,!liked && first.thin && module.fills(first.idea,first.thin) && `thin at ${first.thin}`].filter(Boolean).join(" · "));
  const best = append(toggle,"span","","suggest-count has-trades");
  append(best,"strong",tradeSigned(first.idea.value));
  append(best,"small","value");
  append(toggle,"span","⌄","suggest-chevron").setAttribute("aria-hidden","true");
  if (!open) return;
  const body = append(item,"div","","suggest-body");
  body.id = `deal-body-${row.owner}`;
  toggle.setAttribute("aria-controls",body.id);
  appendDealProfile(body,row,profile);
  const origin = {name:"Best Deals",prefix:`deal-open-${row.owner}`,open:focus => openBestDeal("manager",row.owner,focus)};
  row.deals.forEach((deal,i) => appendDeal(body,deal,i,profile,origin));
}

// ---- Could rise ----

// Players whose value may rise, on other teams of my leagues. The widest gap
// between scoring and price first.
function riseRows() {
  const entries = tradeSuggestionLeagues().map(item => [item,savedDeals(item) || []]);
  return [...risingPlayers().values()].map(player => {
    const {id} = player, has = roster => (roster?.players || []).some(other => String(other) === id);
    return {...player,mine:entries.filter(([item]) => has(item.myRoster)).length,
      leagues:entries.flatMap(([item,list]) => list.filter(entry => has(tradeRoster(item,entry.team.row.rosterId))))};
  }).filter(row => row.leagues.length).sort((a,b) => (b.price - b.scoring) / b.price - (a.price - a.scoring) / a.price || a.id.localeCompare(b.id));
}

// The best trade for him in a league: in my favor, or else a fair one that helps
// both teams, or else a fair one that helps mine and does little for theirs (owner,
// 2026-12-31). Null when there is none.
function riseDeal(entry, id) {
  const saved = entry.rise ||= new Map();
  if (!saved.has(id)) {
    const get = piece => piece.id === id, first = (...rules) => entry.search({get},...rules)[0];
    let idea = first() || first(false);
    if (!idea && (idea = first(false,globalThis.SCCBestDeals.SMALL))) idea = {...idea,little:true};
    saved.set(id,idea || null);
  }
  return saved.get(id);
}

const riseWaiting = rows => rows.flatMap(({id,leagues}) => leagues.filter(entry => !entry.rise?.has(id)).map(entry => [entry,id]));

// Every trade before the list is shown, so that a row only opens when it has one.
async function findRises(on) {
  let last = performance.now();
  for (const [entry,id] of riseWaiting(riseRows())) {
    if (performance.now() - last > 30) {
      await new Promise(resolve => setTimeout(resolve,0));
      if (!on()) return;
      last = performance.now();
    }
    riseDeal(entry,id);
  }
}

const RISES_SHOWN = 3;   // trades of a player before "Show more"

function drawRiseRow(host, row, market) {
  const {id,found,mine} = row, open = dealState.players.has(id), info = playerInfo(id), item = append(host,"li","",`suggest-league${open ? " is-open" : ""}`);
  item.dataset.rise = id;
  const toggle = tradeButton(item,"",`rise-${id}`,"suggest-toggle",() => {
    dealState.players[open ? "delete" : "add"](id);
    drawBestDeals();
  });
  toggle.setAttribute("aria-expanded",String(open));
  const label = append(toggle,"span","","suggest-text"), name = append(label,"span","","suggest-name"), best = found[0].idea.value, now = found.filter(entry => !entry.closed).length;
  append(name,"span",info.name);
  append(name,"span",` ${riseFacts(id,market)}`,"target-facts");
  append(label,"small",[`Scores ${info.position}${row.scoring}, priced ${info.position}${row.price}`,best && `best ${tradeSigned(best)} value`,now < found.length && (now ? `${now} to offer now` : "trading closed"),mine && `yours in ${plural(mine,"league")}`].filter(Boolean).join(" · "));
  const count = append(toggle,"span","","suggest-count has-trades");
  append(count,"strong",found.length);
  append(count,"small",found.length === 1 ? "trade" : "trades");
  append(toggle,"span","⌄","suggest-chevron").setAttribute("aria-hidden","true");
  if (!open) return;
  const body = append(item,"div","","suggest-body"), key = `all-${id}`, shown = dealState.players.has(key) ? found : found.slice(0,RISES_SHOWN);
  body.id = `rise-body-${id}`;
  toggle.setAttribute("aria-controls",body.id);
  for (const entry of shown) appendDeal(body,entry,0,dealProfile(entry.owner),
    {name:"Best Deals",prefix:`rise-open-${id}-${entry.owner}-${entry.item.league.league_id}`,open:focus => openBestDeal("rise",id,focus)});
  if (shown.length < found.length) tradeButton(body,`Show ${found.length - shown.length} more`,`rise-more-${id}`,"rankings-more",() => {
    dealState.players.add(key);
    drawBestDeals();
  });
}

const riseFacts = (id, market) => {
  const {position,age} = playerInfo(id);
  return `${position} · ${Math.floor(Number(age))} · value ${tradeNumber(market.byId.get(id).points)}`;
};

// Players with a trade, those of leagues that can trade now first; the others in one closed line, by name only.
function drawRises(body, says) {
  const rows = riseRows(), market = currentMarket();
  if (!rows.length) return says("No such player on the other teams of your leagues right now.");
  if (riseWaiting(rows).length) return says("Looking for trades…");
  const found = rows.map(row => ({...row,found:row.leagues.map(entry => ({...entry,idea:entry.rise.get(row.id)})).filter(entry => entry.idea)
    .sort((a,b) => Number(a.closed) - Number(b.closed) || (b.idea.value || 0) - (a.idea.value || 0) || Number(Boolean(a.idea.little)) - Number(Boolean(b.idea.little)))}));
  const open = row => Number(row.found.some(entry => !entry.closed));
  const list = found.filter(row => row.found.length).sort((a,b) => open(b) - open(a)), rest = found.filter(row => !row.found.length);
  if (list.length) {
    const host = append(body,"ul","","suggest-list");
    for (const row of list) drawRiseRow(host,row,market);
  } else says("None of them can be had in a fair trade that helps you right now.");
  if (!rest.length) return;
  const more = append(body,"details","","partner-more");
  more.open = dealState.players.has("rest");
  more.addEventListener("toggle",() => dealState.players[more.open ? "add" : "delete"]("rest"));
  append(more,"summary",`${plural(rest.length,"more player")} could rise, without a trade for now`).dataset.focus = "rise-rest";
  const lines = append(more,"ul","","partner-ideas");
  for (const {id} of rest) {
    const line = append(lines,"li","","target-rest");
    append(line,"strong",playerInfo(id).name);
    append(line,"span",riseFacts(id,market));
  }
}

function appendDealViews(host) {
  const views = append(host,"div","","partner-goals");
  views.setAttribute("role","group");
  views.setAttribute("aria-label","Best Deals view");
  for (const [view,name] of [["manager","By manager"],["rise","Could rise"]]) {
    tradeButton(views,name,`deal-view-${view}`,"",() => {
      dealState.view = view;
      drawBestDeals();
    }).setAttribute("aria-pressed",String(dealState.view === view));
  }
}

function drawBestDeals() {
  const section = $("bestDealsSection"), body = $("bestDealsBody");
  $("betaSection").hidden = section.hidden = !dealsAllowed();
  if (section.hidden || !section.open) return body.replaceChildren();
  const {leagues,waiting,profiles,rows} = dealRows(), states = leagues.map(item => tradeSuggestion(item));
  const deals = rows.reduce((sum,row) => sum + row.all,0);
  text("bestDealsSummary",rows.length && !waiting ? `${plural(deals,"deal")} with ${plural(rows.length,"manager")}` : "Trades that favor you, by manager");
  keepSuggestionFocus(body,() => {
    body.replaceChildren();
    const says = message => append(body,"p",message,"status");
    if (!leagues.length) return says("No dynasty leagues here. Best Deals follows your league filters.");
    const {min,max} = globalThis.SCCBestDeals.EDGE, rise = dealState.view === "rise";
    appendDealViews(body);
    append(body,"p",rise ? "Players of 25 or younger who score clearly above their market price. More of them gained 20% within six weeks than of all players: 35% against 24% last winter, 25% against 21% this fall. A hint, not a forecast."
      : `Trades that favor you by ${Math.round(100 * min)} to ${Math.round(100 * max)}% of market value and still help the other team by its goal. Expect a no more often than in Trade Suggestions.`,"partner-note");
    if (!rise) appendSeasonNote(body);
    append(body,"p","","partner-note deal-work").setAttribute("role","status");
    paintDealWork();
    if (waiting) return waiting && !dealsRunning ? says("Best Deals starts once your leagues are loaded.") : undefined;
    const failed = leagues.filter((item,i) => dealState.stuck.has(item) || !states[i].mine && states[i].status === "failed").length;
    if (failed === leagues.length) return says("Best Deals is unavailable right now.");
    if (states.every(known => !known.mine)) return says("This needs a superflex league, and players with at least 3 games.");
    if (failed) append(body,"p",`${plural(failed,"league")} could not be checked.`,"partner-note");
    if (rise) return drawRises(body,says);
    if (!rows.length) return says("No trade favors you that much and still helps the other team. Another goal in Trade Suggestions may change that.");
    const list = append(body,"ul","","suggest-list");
    for (const row of rows.slice(0,dealState.shown)) drawDealRow(list,row,profiles.get(row.owner));
    const left = rows.length - dealState.shown;
    if (left > 0) tradeButton(body,`Show ${Math.min(left,DEALS_SHOWN)} more of ${rows.length}`,"deal-more","rankings-more",() => {
      dealState.shown += DEALS_SHOWN;
      drawBestDeals();
      void fillBestDeals();
    });
    append(body,"p","The order counts the value you gain, how often a manager trades, players they seem to like, thin spots, whether they get one piece for two, players who could rise, and the time of year. Past trades are a record, not a promise.","partner-note");
  });
}

// Called with every redraw of the Teams tab, and when a goal changes.
function renderBestDeals() {
  drawBestDeals();
  void fillBestDeals();
}

function openBestDeal(view, key, focus) {
  dealState.view = view;
  dealState[view === "rise" ? "players" : "open"].add(key);
  globalThis.SCCNav.openSection("bestDealsSection");
  renderBestDeals();
  const body = $("bestDealsBody"), target = body.querySelector(`[data-focus="${CSS.escape(focus)}"]`) || body.querySelector(`[data-focus="${CSS.escape(`${view === "rise" ? "rise" : "deal"}-${key}`)}"]`);
  target?.closest(".target-league, .suggest-toggle")?.scrollIntoView({block:"center"});
  target?.focus({preventScroll:true});
}

function resetBestDeals() {
  dealState = newDealState();
  $("bestDealsSection").open = $("betaSection").open = false;
  renderBestDeals();
}

$("bestDealsSection").addEventListener("toggle",() => {
  // Opening again retries what did not load.
  if ($("bestDealsSection").open) retryDeals();
  renderBestDeals();
});
document.addEventListener("scc:tab",event => {
  if (event.detail === "teams") void fillBestDeals();
});
renderBestDeals();
