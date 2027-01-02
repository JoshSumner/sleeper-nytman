
/* =========================================
   NFL Injury Report Data Loader
   ========================================= */

let nflInjuryData = null;
let nflInjuryLoadError = null;

async function loadNFLInjuryData() {
  try {
    const response = await fetch(
      "./nfl_injuries_combined.json",
      { cache: "no-store" }
    );

    if (!response.ok) {
      throw new Error(
        `HTTP ${response.status}`
      );
    }

    const data = await response.json();

    if (
      !data ||
      !Array.isArray(data.teams) ||
      !data.coverage ||
      !Number.isInteger(data.season) ||
      !Number.isInteger(data.week)
    ) {
      throw new Error(
        "Invalid NFL injury report structure"
      );
    }

    nflInjuryData = data;
    nflInjuryLoadError = null;

    console.log(
      "NFL injury data loaded:",
      data.season,
      "Week",
      data.week,
      data.coverage.total_players,
      "players"
    );

    return data;

  } catch (error) {
    nflInjuryData = null;
    nflInjuryLoadError = error.message;

    console.warn(
      "NFL injury data unavailable:",
      error.message
    );

    return null;
  }
}

"use strict";

// YEAR.1: the season being played, or the last one played. Sleeper's own answer wins:
// see refreshCurrentWeek.
const SEASON = globalThis.SCCSeasonClock.startSeason();
const API = "https://api.sleeper.app/v1";
const STATS_API = "https://api.sleeper.com/stats/nfl";
const PROJ_API = "https://api.sleeper.com/projections/nfl";
const SLEEPER_SCHEDULE_API = "https://api.sleeper.app";
// Projected gain needed to review a starter who projects zero or not at all.
const MIN_GAIN = 2.5;
// Smallest change worth suggesting on the way to the best lineup, and what each
// extra move, or a move on an earlier day, must add.
const SMALL_GAIN = 0.5;
// Points changes below this are still listed, but marked as a small gain so a
// quick scan can skip them. Display only: it never affects who is suggested. The same
// as UNDER in close_calls.js, so "small" and "close" mean one thing.
const CLEAR_GAIN = 2;
const USERNAME_KEY = "sleeper_command_center_username";



// =========================================
// Google Analytics Feature Tracking
// =========================================

// Send anonymous feature usage events to GA4.
// Analytics failures must never interrupt the app.
function trackEvent(eventName, parameters = {}) {
  try {
    if (typeof window.gtag === "function") {
      window.gtag("event", eventName, parameters);
    }
  } catch (error) {
    console.warn("Analytics tracking unavailable:", error);
  }
}

// Prevent duplicate PPR chart-view events
// for the same player during one page visit.
const trackedChartViews = new Set();

function trackChartView(playerId) {
  const id = String(playerId);

  if (trackedChartViews.has(id)) return;

  trackedChartViews.add(id);
  trackEvent("view_ppr_chart");
}


const NFL_TEAMS = new Set([
  "ARI","ATL","BAL","BUF","CAR","CHI","CIN","CLE",
  "DAL","DEN","DET","GB","HOU","IND","JAX","KC",
  "LAC","LAR","LV","MIA","MIN","NE","NO","NYG",
  "NYJ","PHI","PIT","SEA","SF","TB","TEN","WAS"
]);

const $ = id => document.getElementById(id);

function text(id,value) {
  const el = $(id);
  if (el) el.textContent = String(value);
}

function append(parent,tag,value="",className="") {
  const el = document.createElement(tag);
  el.textContent = String(value);
  if (className) el.className = className;
  parent.appendChild(el);
  return el;
}

let leagueData = [];
let playerDatabase = null;
let seasonPprRanks = new Map();
// Sleeper's full season stats by player, from the same response (TEAM-OUTLOOK.1).
let seasonStats = new Map();
let seasonRanksStatus = "Not loaded";
const weeklyPprCache = new Map();

// Future PPR projection cache
const futurePprCache = new Map();

async function getFuturePpr(week) {
  const key = `${SEASON}:${week}`;

  if (!futurePprCache.has(key)) {
    const url =
      `${PROJ_API}/${SEASON}/${week}` +
      "?season_type=regular";

    const promise = getData(url)
      .then(rows => {
        if (!Array.isArray(rows)) {
          throw new Error(
            `Invalid Week ${week} projections`
          );
        }

        const points = new Map();

        for (const row of rows) {
          if (
            row.category !== "proj" ||
            String(row.season) !== SEASON ||
            Number(row.week) !== week
          ) {
            continue;
          }

          const value = row.stats?.pts_ppr;

          if (
            row.player_id != null &&
            typeof value === "number" &&
            Number.isFinite(value) &&
            value >= 0
          ) {
            points.set(
              String(row.player_id),
              value
            );
          }
        }

        return points;
      })
      .catch(error => {
        futurePprCache.delete(key);
        throw error;
      });

    futurePprCache.set(key, promise);
  }

  return futurePprCache.get(key);
}

let weeklyPprGeneration = 0;
let loadedUsername = "";
let rosterMode = "current";
let portfolioLastLoaded = null;
// PORTFOLIO.1 — expandable league rows. Open rows survive re-renders;
// past seasons are fetched once per league and account.
let portfolioExpanded = new Set();
let portfolioHistoryCache = new Map();
// PORTFOLIO.3 — draft picks data per league (traded picks, drafts, users).
let portfolioPicksCache = new Map();
let portfolioDraftCache = new Map();
let allPicksState = {status:"idle", account:null, openSlots:new Set()};
// PORTFOLIO.2 — Trophy case and the saved finished seasons it shares with
// the league history panels.
const SEASON_STORE_PREFIX = "scc_league_seasons_v1:";
const TROPHY_FIRST_SEASON = 2017;
let seasonStoreMemo = null;
let trophyState = newTrophyState();

let accountVersion = 0;
let commissionerAccountId = null;
let commissionerCache = new Map();
let commissionerPending = new Set();
let commissionerRunning = false;

// COMPACT-ROWS.1: the commissioner tag shows only inside an open league
// panel (its head carries data-commissioner-league), not on the row.
function paintCommissionerDots() {
  const host = $("portfolioStandings");
  for (const head of host.querySelectorAll("[data-commissioner-league]")) {
    const existing = head.querySelector(".commissioner-tag");
    if (commissionerCache.get(head.dataset.commissionerLeague) !== true) {
      existing?.remove();
      continue;
    }
    if (!existing) {
      const tag = append(head, "span", "", "commissioner-tag");
      append(tag, "span", "", "commissioner-dot").setAttribute("aria-hidden", "true");
      append(tag, "span", "Commissioner");
      tag.title = "You are this league's commissioner";
    }
  }
}

async function loadPortfolioCommissioners() {
  if (!$("portfolioSection").open || !commissionerAccountId) return;
  const account = accountVersion;
  const cache = commissionerCache;
  const pending = commissionerPending;
  pending.clear();
  for (const row of $("portfolioStandings").querySelectorAll("[data-portfolio-league]")) {
    const id = row.dataset.portfolioLeague;
    if (!cache.has(id)) pending.add(id);
  }
  if (commissionerRunning) return;
  commissionerRunning = true;
  try {
    // Four workers, with account isolation and no automatic failure retry loop.
    const userId = commissionerAccountId;
    await Promise.all(Array.from({length:4}, async () => {
      while (account === accountVersion && cache === commissionerCache && $("portfolioSection").open && pending.size) {
        const id = pending.values().next().value;
        pending.delete(id);
        if (cache.has(id)) continue;
        cache.set(id, null);
        try {
          const users = await getData(`${API}/league/${encodeURIComponent(id)}/users`);
          if (!Array.isArray(users)) continue;
          const member = users.find(u => String(u?.user_id) === userId);
          if (typeof member?.is_owner === "boolean") cache.set(id, member.is_owner);
        } catch (error) { /* Unknown is not a non-commissioner result. */ }
        if (account === accountVersion && cache === commissionerCache) paintCommissionerDots();
      }
    }));
  } finally {
    if (account === accountVersion && cache === commissionerCache) commissionerRunning = false;
  }
}

let historyVersion = 0;
let currentVersion = 0;

let weeklyData = new Map();
let weeklyDataFailures = new Map();
let scoreWeek = null;
let selectedSchedule = new Map();
let selectedScheduleWeek = null;


let currentNFLWeek = null;
// Which part of the year it is (season_clock.js), or null until Sleeper answers.
let seasonClock = null;

// Follow the current NFL week unless the user
// explicitly selects another week.
let manualWeekSelection = false;

let currentNFLReportingPeriod = null;
let currentSchedule = new Map();
let currentProjections = new Map();
let currentProjectionStats = new Map();
let currentDataReady = false;
let currentDataError = "";

let mondayMiraclesData = [];
let mondayLatestSchedule = null;

// PLAYOFF.1 — playoff status filter. Every box starts checked, so the
// filter changes nothing until the user clears a box.
const PLAYOFF_FILTER_KEY =
  globalThis.SCCPlayoffStatus?.FILTER_KEY || "scc_playoff_filter_v1";
let playoffFilter = loadPlayoffFilter();
let playoffStatusCache = new WeakMap();
let mondayMiraclesLoading = false;
let mondayMiraclesLoadedWeek = null;
let mondayMiraclesLoadedAccount = null;
let mondayMiraclesRequest = 0;

let mondayMiraclesLastRefreshed = null;
let mondayMiraclesError = "";
let mondayMiraclesPartial = false;
// Leagues whose last Monday request failed with no earlier result to show.
let mondayMiraclesUnavailable = new Set();


function normalizeTeam(team) {
  const t = String(team || "").toUpperCase();
  return ({
    WSH:"WAS",JAC:"JAX",LA:"LAR",
    OAK:"LV",SD:"LAC",STL:"LAR"
  })[t] || t;
}

function formatPoints(value) {
  return value == null || !Number.isFinite(Number(value))
    ? "—" : Number(value).toFixed(1);
}

function ordinal(n) {
  if (!Number.isInteger(n) || n < 1) return "—";
  const suffix = n%100 >= 11 && n%100 <= 13
    ? "th"
    : ({1:"st",2:"nd",3:"rd"})[n%10] || "th";
  return `${n}${suffix}`;
}

function rankColor(rank) {
  if (rank == null) return "";
  return rank <= 5 ? "green" :
    rank <= 8 ? "yellow" : "red";
}

function portfolioRankColor(rank) {
  return globalThis.NFL_PlayerExposure.rankColor(rank);
}


// Shows next season's leagues as just renewed in the local previews (?season=).
const previewAnswer = globalThis.SCCSeasonClock.previewRenewed() ? globalThis.SCCLeagueSeasons.asRenewed(Number(SEASON) + 1) : null;

// cache "no-cache": the browser keeps the answer, but asks each time whether it is still
// the newest (SPEED.1). For large files that seldom change.
async function getData(url, cache = "no-store") {
  const response = await fetch(url,{cache});
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const data = await response.json();
  return previewAnswer ? previewAnswer(url,data) : data;
}

// ----------------------------------
// USERNAME PERSISTENCE
// ----------------------------------

function saveUsername(username) {
  try {
    localStorage.setItem(USERNAME_KEY,username);
  } catch(error) {
    console.warn("Username could not be saved",error);
  }
}

function restoreUsername() {
  try {
    const saved = localStorage.getItem(USERNAME_KEY);
    if (saved) $("sleeperUsername").value = saved;
  } catch(error) {
    console.warn("Username could not be restored",error);
  }
}

// ----------------------------------
// LEAGUE FILTERS
// ----------------------------------

function leagueType(league) {
  if (league.settings?.type == null) return "Other";
  return ({
    0:"Redraft",
    1:"Keeper",
    2:"Dynasty",
    3:"Chopped"
  })[Number(league.settings.type)] || "Other";
}

// YEAR.2: a renewed league is loaded in its new season, with the one on screen as
// item.previous (league_seasons.js).
const leagueAhead = league => globalThis.SCCLeagueSeasons.isAhead(league,SEASON);

// The league as it was played in the season on screen: records, places, results.
const seasonItem = item => globalThis.SCCLeagueSeasons.inSeason(item,SEASON);

// The league's own week: a new season has not begun, whatever week the NFL is in.
const leagueWeek = league => leagueAhead(league) && currentNFLWeek != null ? 1 : currentNFLWeek;
const leagueTrading = league => globalThis.SCCPlayerRankings.tradeStatus(league,leagueWeek(league));

// {record, rank} of a team in the season on screen, or null.
function leagueRecord(item, roster = item?.myRoster) {
  const played = seasonItem(item);
  const team = played === item ? roster : played?.rosters.find(other => String(other.roster_id) === String(roster?.roster_id));
  return played && team ? globalThis.NFL_PlayerExposure.teamRecord(played.league,team,played.rosters) : null;
}

// The results that decide the draft order of a renewed league, or null.
function lastResults(item) {
  const played = leagueAhead(item.league) ? item.previous : null;
  return played ? {league:played.league,rosters:played.rosters,winners:played.playoff?.resolvedWinners || played.playoff?.winners} : null;
}

// The draft order of a dynasty league I run, by its own rule (commissioner.js), as
// Map roster id -> {min, max} pick; null for other leagues or while it is unknown.
function ownDraftOrder(item) {
  if (!isCommissionerUser() || !portfolioHasPicks(item)) return null;
  const users = portfolioPicksCache.get(String(item.league.league_id))?.users || [];
  if (users.find(user => String(user?.user_id) === String(commissionerAccountId))?.is_owner !== true) return null;
  const {league,rosters,winners} = lastResults(item) || {league:item.league,rosters:item.rosters,winners:item.playoff?.resolvedWinners || item.playoff?.winners};
  const {rows} = globalThis.SCCCommissioner.league({league,rosters,winners,week:leagueWeek(league),settings:globalThis.SCCCommissionerLeagues});
  return rows.length && rows.every(row => row.picks.length) ? new Map(rows.map(row => [row.id,{min:row.picks[0],max:row.picks.at(-1)}])) : null;
}

// Finished for good: a redraft or Chopped roster means nothing after its season.
const rosterExpired = item => globalThis.SCCSeasonClock.leagueFinished(item.league) && ["Redraft","Chopped"].includes(leagueType(item.league));

function isBestBall(league) {
  return Number(league.settings?.best_ball) === 1;
}

function isEmptyLeague(rosters, myRoster) {
  return SCCRosterAvailability.isEmptyLeagueEntry(
    rosters,
    myRoster
  );
}

// League type tiles and the Best Ball switch (UI-REDESIGN.1). Redraft and
// Keeper share one tile. Saved in this browser like the playoff boxes.
// kickers (KICKERS.1) does not choose leagues: it only decides whether Lineup
// Alerts and suggestions cover kickers, and is off until the user turns it on.
const LEAGUE_FILTER_KEY = "scc_league_filter_v1";
const LEAGUE_TYPE_GROUPS = ["dynasty","redraft","chopped","other"];

function loadLeagueFilter() {
  const fallback = {types:{dynasty:true,redraft:true,chopped:true,other:true},bestBall:true,kickers:false};
  try {
    const saved = JSON.parse(localStorage.getItem(LEAGUE_FILTER_KEY));
    if (!saved || typeof saved !== "object") return fallback;
    const types = {};
    for (const group of LEAGUE_TYPE_GROUPS) types[group] = saved.types?.[group] !== false;
    return {types,bestBall:saved.bestBall !== false,kickers:saved.kickers === true};
  } catch {
    return fallback;
  }
}

let leagueFilter = loadLeagueFilter();

function saveLeagueFilter() {
  try { localStorage.setItem(LEAGUE_FILTER_KEY,JSON.stringify(leagueFilter)); } catch {}
}

function leagueTypeGroup(league) {
  return globalThis.SCCLeagueTypeIcons
    ? globalThis.SCCLeagueTypeIcons.typeGroup(leagueType(league))
    : String(leagueType(league)).toLowerCase();
}

function leagueFilterIncludes(item) {
  return leagueFilter.types[leagueTypeGroup(item.league)] !== false &&
    (leagueFilter.bestBall || !isBestBall(item.league));
}

// Small outlined glyph before a league name, matching its League type tile.
function leagueTypeIcon(leagueOrId) {
  const icons = globalThis.SCCLeagueTypeIcons;
  if (!icons) return null;
  const league = leagueOrId && typeof leagueOrId === "object"
    ? leagueOrId
    : leagueData.find(x => String(x.league?.league_id) === String(leagueOrId))?.league;
  if (!league) return null;
  return icons.createIcon(document,leagueType(league));
}

function leagueTypeIconHtml(league) {
  const icons = globalThis.SCCLeagueTypeIcons;
  const item = leagueData.find(x => String(x.league?.league_id) === String(league?.id ?? league?.leagueId));
  return icons && item ? icons.iconHtml(leagueType(item.league)) : "";
}

function prependLeagueTypeIcon(host, leagueOrId) {
  const icon = leagueTypeIcon(leagueOrId);
  if (icon && host) host.prepend(icon);
  return icon;
}

// POLISH.1: the Filters sheet names its empty leagues (type glyph + name,
// with why when Sleeper says: chopped, not drafted yet). nav.js closes the
// list each time Filters opens.
function emptyLeagueReason(item) {
  const eliminated = Number(item.myRoster?.settings?.eliminated);
  if (Number.isFinite(eliminated) && eliminated > 0) return `Chopped wk ${eliminated}`;
  const status = String(item.league?.status || "");
  if (status === "pre_draft" || status === "drafting") return "Not drafted yet";
  if (!item.myRoster) return "No roster";
  return "";
}

function renderEmptyLeagueList() {
  const details = $("emptyLeagueList");
  const host = $("emptyLeagueItems");
  if (!details || !host) return;
  const groupOrder = {dynasty:0,redraft:1,chopped:2,other:3};
  const icons = globalThis.SCCLeagueTypeIcons;
  const group = item => icons?.typeGroup ? icons.typeGroup(leagueType(item.league)) : "other";
  const empty = leagueData.filter(item => item.empty).sort((a,b) =>
    (groupOrder[group(a)] ?? 9) - (groupOrder[group(b)] ?? 9) ||
    String(a.league?.name || "").localeCompare(String(b.league?.name || "")));
  host.replaceChildren();
  details.hidden = !empty.length;
  text("emptyLeagueListTitle",
    `${empty.length === 1 ? "Show the empty league" : `Show the ${empty.length} empty leagues`}`);
  for (const item of empty) {
    const li = append(host,"li","","filter-empty-item league-name-row");
    prependLeagueTypeIcon(li,item.league);
    appendLeagueNameLabel(li,item.league?.name || "Unnamed league");
    const reason = emptyLeagueReason(item);
    if (reason) append(li,"span",reason,"filter-empty-reason");
  }
}

function selectedLeagueLoadEntries() {
  return leagueData.filter(item =>
    leagueFilterIncludes(item) &&
    (!$("excludeEmptyLeagues").checked || !item.empty)
  );
}

function selectedLeagues() {
  return leagueData.filter(item =>
    !item.failed &&
    leagueFilterIncludes(item) &&
    (!$("excludeEmptyLeagues").checked || !item.empty) &&
    playoffFilterIncludes(item)
  );
}

// ----------------------------------
// PLAYOFF STATUS (PLAYOFF.1)
// ----------------------------------

function loadPlayoffFilter() {
  const module = globalThis.SCCPlayoffStatus;
  if (!module) return null;
  try {
    return module.normalizeFilter(
      JSON.parse(localStorage.getItem(PLAYOFF_FILTER_KEY))
    );
  } catch(_) {
    return module.defaultFilter();
  }
}

function savePlayoffFilter() {
  try {
    localStorage.setItem(PLAYOFF_FILTER_KEY,JSON.stringify(playoffFilter));
  } catch(_) {}
}

// Brackets are optional enrichment: a failed request marks the league's
// playoff status unknown and never fails the league itself.
async function loadPlayoffBrackets(league) {
  if (Number(league?.settings?.type) === 3) {
    return {winners:null,losers:null,error:false};
  }
  const base = `${API}/league/${league.league_id}`;
  const [winners,losers] = await Promise.allSettled([
    getData(`${base}/winners_bracket`),
    getData(`${base}/losers_bracket`)
  ]);
  return {
    winners:winners.status === "fulfilled" ? winners.value : null,
    losers:losers.status === "fulfilled" ? losers.value : null,
    error:winners.status !== "fulfilled"
  };
}

// PLAYOFF-FILTER.1: until Sleeper writes a finished round's winners into the
// bracket, fill them in from that round's final scores (playoff_status.js).
// Each league is tried once per NFL week; item.playoff.winners stays Sleeper's.
async function resolvePlayoffBrackets() {
  const module = globalThis.SCCPlayoffStatus;
  const week = currentNFLWeek;
  if (!module || week == null) return;
  const pending = leagueData.map(seasonItem).filter(item =>
    item && !item.failed && item.playoff && !item.playoff.error && item.playoff.resolvedWeek !== week
  );
  let changed = false;
  await Promise.all(pending.map(async item => {
    item.playoff.resolvedWeek = week;
    if (!module.weeksToScore(item.league,item.playoff.winners,week).length) return;
    const winners = await module.resolveBracket(item.league,item.playoff.winners,week,
      w => getData(`${API}/league/${item.league.league_id}/matchups/${w}`));
    if (item.playoff.resolvedWeek !== week) return;
    item.playoff.resolvedWinners = winners;
    playoffStatusCache.delete(item);
    changed = true;
  }));
  return changed;
}

function playoffStatus(item) {
  const module = globalThis.SCCPlayoffStatus;
  if (!module || !item || item.failed) return null;
  const played = seasonItem(item);
  if (played && played !== item) return playoffStatus(played);
  const cached = playoffStatusCache.get(item);
  if (cached && cached.week === currentNFLWeek) return cached.result;
  const result = module.classify({
    league:item.league,
    rosters:item.rosters,
    myRoster:item.myRoster,
    winners:item.playoff?.resolvedWinners || item.playoff?.winners,
    losers:item.playoff?.losers,
    bracketError:!item.playoff || item.playoff.error,
    week:leagueWeek(item.league)
  });
  playoffStatusCache.set(item,{week:currentNFLWeek,result});
  return result;
}

// TITLE-GAMES.1: "first" or "third" in the week this team plays for that
// place, else "". The keys of the filled glyphs in nfl_player_exposure.js.
function gameKey(row) {
  return ({1:"first",3:"third"})[row?.playingFor] || "";
}

function leagueGame(item) {
  return gameKey(playoffStatus(item));
}

// LIVE-OFFSEASON.1: the boxes show only while a league still plays. After that a
// choice made in December must not hide leagues with no way back.
const playoffBoxesCount = () => seasonRunning() && leagueData.some(item => !item.failed && item.myRoster && lineupOpen(item));

function playoffFilterIncludes(item) {
  const module = globalThis.SCCPlayoffStatus;
  if (!module || !playoffFilter || !playoffBoxesCount()) return true;
  return module.matchesFilter(playoffStatus(item),playoffFilter);
}

function playoffFilterIncludesLeagueId(leagueId) {
  const item = leagueData.find(x =>
    String(x.league?.league_id) === String(leagueId)
  );
  return !item || playoffFilterIncludes(item);
}

function updatePlayoffFilterCounts() {
  const module = globalThis.SCCPlayoffStatus;
  const panel = $("playoffFilterBar");
  if (!module || !panel) return;
  const results = leagueData
    .filter(item => !item.failed)
    .map(playoffStatus)
    .filter(Boolean);
  const counts = module.countByFilter(results);
  const tiles = module.visibleTiles(results);
  for (const status of module.FILTER_KEYS) {
    text(
      `countPlayoff_${status}`,
      loadedUsername ? String(counts[status]) : "—"
    );
  }
  for (const tile of document.querySelectorAll("#playoffFilters [data-status]")) {
    const status = tile.dataset.status;
    // Bye gives its place to 5th place once no league has a bye.
    if (status in tiles) tile.hidden = !tiles[status];
    tile.setAttribute("aria-pressed",String(playoffFilter?.[status] !== false));
    tile.setAttribute(
      "aria-label",
      `${module.LABELS?.[status] || tile.title}${loadedUsername ? `, ${plural(counts[status],"league")}` : ""}`
    );
  }
  const hiddenCount = leagueData.filter(item =>
    !item.failed && !playoffFilterIncludes(item)
  ).length;
  const unknown = counts.unknown;
  text(
    "playoffFilterStatus",
    !loadedUsername ? "" :
      (currentNFLWeek ? `Week ${currentNFLWeek}. ` : "Waiting for the current NFL week. ") +
      (hiddenCount ? `${plural(hiddenCount,"league")} hidden by playoff status. ` : "") +
      (unknown ? `${plural(unknown,"league")} with unknown playoff status always show.` : "")
  );
}

// Seed and status badge for a league in Suggestions and Lineup Alerts. It
// uses the word and colors of the filter tile the league is counted under.
// Shown only once the league's playoffs have begun.
function playoffInlineBadge(item) {
  const module = globalThis.SCCPlayoffStatus;
  const row = playoffStatus(item);
  // A 3rd-place game counts under the Title tile, but says what it is.
  const third = row?.place === 3;
  const key = third ? "third" : module?.filterKey(row);
  const label = third ? "3rd place" : module?.TILE_LABELS[key];
  if (!label) return null;
  const wrap = document.createElement("span");
  wrap.className = `playoff-inline playoff-${key}`;
  wrap.title = row.detail || row.label;
  if (row.seed) {
    const seed = document.createElement("span");
    seed.className = "playoff-inline-seed";
    seed.textContent = `#${row.seed}`;
    seed.setAttribute("aria-label",`Seed ${row.seed}`);
    wrap.append(seed);
  }
  const pill = document.createElement("span");
  pill.className = "playoff-pill";
  if (gameKey(row)) {
    pill.innerHTML = globalThis.NFL_PlayerExposure.stakeGlyph(gameKey(row),false);
  } else if (key === "championship") {
    const trophy = document.createElement("span");
    trophy.className = "playoff-inline-trophy";
    trophy.textContent = "🏆";
    trophy.setAttribute("aria-hidden","true");
    pill.append(trophy);
  }
  pill.append(label);
  wrap.append(pill);
  return wrap;
}

function plural(count,word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function renderPlayoffStandings() {
  const module = globalThis.SCCPlayoffStatus;
  const section = $("playoffStandingsSection");
  const list = $("playoffStandingsList");
  const more = $("playoffOtherLeagues");
  const otherList = $("playoffOtherList");
  if (!module || !section || !list) return;
  const rows = leagueData
    .filter(item => !item.failed && item.myRoster)
    .map(item => ({
      item,
      leagueName:item.league?.name || "Unnamed league",
      ...playoffStatus(item)
    }))
    .filter(row => row.status && row.status !== "not_applicable");
  const started = rows.some(row =>
    !["regular","unknown"].includes(row.status)
  );
  // Hide the section until at least one league's playoffs have begun.
  section.hidden = !loadedUsername || !started || !rows.some(row => lineupOpen(row.item));
  const filterBar = $("playoffFilterBar");
  if (filterBar) filterBar.hidden = section.hidden;
  if (section.hidden) {
    list.replaceChildren();
    otherList?.replaceChildren();
    renderPlayoffHub();
    return;
  }
  rows.sort(module.compareStandings);
  const counts = module.countByFilter(rows);
  const playing = rows.filter(row => ["bye","championship","consolation"].includes(row.status));
  const finals = playing.some(row => row.playingFor) ? module.groupGames(playing) : [];
  text(
    "playoffStandingsSummary",
    finals.length ? [
      `Week ${currentNFLWeek}`,
      ...finals.map(group => group.key === "race" ? plural(group.rows.length,"title race") :
        `${group.rows.length} ${({first:"for 1st",third:"for 3rd",placement:"for 5th place",consolation:"consolation"})[group.key]}`)
    ].join(" · ") : [
      `Week ${currentNFLWeek}`,
      plural(counts.championship + counts.bye,"title race"),
      module.visibleTiles(rows).bye
        ? plural(counts.bye,"bye")
        : `${counts.placement} for 5th place`,
      `${counts.consolation} consolation`
    ].join(" · ")
  );
  const rowElement = row => {
    const el = document.createElement("div");
    const placement = module.filterKey(row) === "placement";
    const third = row.place === 3;
    el.className = `playoff-row playoff-${third ? "third" : placement ? "placement" : row.status}`;
    if (!playoffFilterIncludes(row.item)) el.classList.add("playoff-row-filtered");

    const seed = document.createElement("span");
    seed.className = row.seed ? "playoff-seed" : "playoff-seed playoff-seed-unknown";
    seed.textContent = row.seed ? `#${row.seed}` : "—";
    seed.title = row.seed
      ? "Seed from Sleeper's playoff bracket"
      : (row.seedReason || "Seed unavailable");
    seed.setAttribute(
      "aria-label",
      row.seed ? `Seed ${row.seed}` : `Seed unavailable${row.seedReason ? `: ${row.seedReason}` : ""}`
    );

    const body = document.createElement("span");
    body.className = "playoff-league";
    const name = document.createElement("span");
    name.className = "playoff-league-name league-name-row";
    appendLeagueNameLabel(name,row.leagueName);
    prependLeagueTypeIcon(name,row.item?.league);
    const detail = document.createElement("span");
    detail.className = "playoff-league-detail";
    detail.textContent = row.detail || "";
    const game = playoffHubLoaded() ? playoffHubData.games.get(String(row.item.league?.league_id)) : null;
    if (game?.opponentUsername) {
      const user = document.createElement("span");
      user.className = "playoff-opponent-user";
      user.textContent = ` @${game.opponentUsername}`;
      detail.append(user);
    }
    body.append(name,detail);

    const pill = document.createElement("span");
    pill.className = "playoff-pill";
    pill.textContent = placement || third ? `${ordinal(row.place)} place` : row.shortLabel;
    pill.title = placement ? module.LABELS.placement : third ? row.roundName : row.label;

    el.append(seed,body,pill);
    return el;
  };
  // Title-bracket leagues first; everything else sits behind a second,
  // collapsed disclosure whose open state survives re-renders.
  const primary = rows.filter(row => ["bye","championship"].includes(row.status));
  const others = rows.filter(row => !["bye","championship"].includes(row.status));
  if (primary.length) {
    list.replaceChildren();
    for (const group of module.groupGames(primary)) {
      appendPlayoffGroup(list,group,String(group.rows.length));
      list.append(...group.rows.map(rowElement));
    }
  } else {
    const empty = document.createElement("p");
    empty.className = "status";
    empty.textContent = "No leagues in a championship bracket this week.";
    list.replaceChildren(empty);
  }
  if (more && otherList) {
    more.hidden = !others.length;
    const otherCounts = module.countByStatus(others);
    text(
      "playoffOtherSummary",
      [
        otherCounts.consolation ? `${otherCounts.consolation} consolation / toilet bowl` : "",
        otherCounts.eliminated ? `${otherCounts.eliminated} eliminated` : "",
        otherCounts.regular ? `${otherCounts.regular} not started` : "",
        otherCounts.unknown ? `${otherCounts.unknown} unknown` : ""
      ].filter(Boolean).join(" · ")
    );
    otherList.replaceChildren(...others.map(rowElement));
  }
  renderPlayoffHub();
  maybeLoadPlayoffHub();
}

// TITLE-GAMES.1: the heading of one kind of game, once finals are played.
function appendPlayoffGroup(host, group, note) {
  if (!group.label) return;
  const head = append(host,"h4","",`playoff-group playoff-group-${group.key}`);
  if (["first","third"].includes(group.key)) head.innerHTML = globalThis.NFL_PlayerExposure.stakeGlyph(group.key,false);
  append(head,"span",group.label);
  append(head,"span",note,"playoff-group-note");
}

// Loads once per account and week when the Players or Matchups tab is
// showing; Refresh fetches again.
function maybeLoadPlayoffHub() {
  if (
    $("playoffStandingsSection")?.open &&
    loadedUsername &&
    Number.isInteger(currentNFLWeek) &&
    playoffHubAttempt !== `${loadedUsername}|${currentNFLWeek}`
  ) loadPlayoffHub();
}

// ----------------------------------
// PLAYOFF HUB TABS (PLAYOFF.2)
// ----------------------------------

const PLAYOFF_TAB_KEY = "scc_playoff_tab_v1";
const PLAYOFF_TABS = ["standings","players","matchups"];
let playoffHubTab = (() => {
  try {
    const saved = localStorage.getItem(PLAYOFF_TAB_KEY);
    return PLAYOFF_TABS.includes(saved) ? saved : "standings";
  } catch(_) {
    return "standings";
  }
})();
let playoffHubData = null; // {week, account, games:Map, failures:Map, loadedAt}
let playoffHubLoading = false;
let playoffHubRequest = 0;
let playoffHubAttempt = "";
const playoffHubOpenPlayers = new Set();

function resetPlayoffHub() {
  ++playoffHubRequest;
  playoffHubAttempt = "";
  playoffHubData = null;
  playoffHubLoading = false;
  playoffHubOpenPlayers.clear();
}

// live / final split of the dashboard's "locked" timing.
function playoffTiming(id) {
  const state = currentTiming(id);
  if (state !== "locked") return state;
  const game = scheduleInfo(playerInfo(id).team,currentSchedule);
  return game.state === "Final" ? "final" : "live";
}

function playoffGameItems() {
  const hub = globalThis.SCCPlayoffHub;
  if (!hub) return [];
  return leagueData.filter(item =>
    !item.failed && item.myRoster && !leagueAhead(item.league) && hub.hasGame(playoffStatus(item))
  );
}

function playoffHubLoaded() {
  return Boolean(
    playoffHubData &&
    playoffHubData.week === currentNFLWeek &&
    playoffHubData.account === loadedUsername
  );
}

// Fetches this week's matchup rows and team names for every league with a
// playoff game. Rendering applies the league and playoff filters, so
// toggling a box never refetches.
async function loadPlayoffHub(force = false) {
  const hub = globalThis.SCCPlayoffHub;
  const week = currentNFLWeek;
  const account = loadedUsername;
  if (!hub || !account || !Number.isInteger(week) || playoffHubLoading) return;
  if (!force && playoffHubLoaded()) return;
  const items = playoffGameItems();
  const request = ++playoffHubRequest;
  const accountRequest = accountVersion;
  playoffHubAttempt = `${account}|${week}`;
  playoffHubLoading = true;
  renderPlayoffHub();
  try {
    if (force) weeklyPprCache.delete(`${SEASON}:${week}`);
    const statsRequest = getWeeklyPpr(week).catch(() => null);
    const results = await Promise.allSettled(items.map(async item => {
      const base = `${API}/league/${item.league.league_id}`;
      const [records,users] = await Promise.allSettled([
        getData(`${base}/matchups/${week}`),
        getData(`${base}/users`)
      ]);
      if (records.status !== "fulfilled" || !Array.isArray(records.value)) {
        throw new Error("Matchup request failed.");
      }
      return {records:records.value,users:users.status === "fulfilled" && Array.isArray(users.value) ? users.value : []};
    }));
    if (request !== playoffHubRequest || accountRequest !== accountVersion || week !== currentNFLWeek) return;
    const prior = playoffHubLoaded() ? playoffHubData : null;
    const games = new Map();
    const failures = new Map();
    results.forEach((result,index) => {
      const item = items[index];
      const id = String(item.league.league_id);
      if (result.status === "fulfilled") {
        try {
          const game = hub.buildGame({
            league:item.league,
            rosters:item.rosters,
            users:result.value.users,
            records:result.value.records,
            myRosterId:item.myRoster.roster_id,
            status:playoffStatus(item),
            getPlayer:playerId => playerInfo(playerId),
            timing:playoffTiming,
            projection:playerId => playoffProjection(playerId,item)
          });
          if (game) games.set(id,game);
          return;
        } catch(error) {
          failures.set(id,error.message || "Matchup unavailable.");
        }
      } else {
        failures.set(id,result.reason?.message || "Matchup request failed.");
      }
      // Keep the last good game for a league that failed this time.
      if (prior?.games.has(id)) games.set(id,{...prior.games.get(id),stale:true});
    });
    const stats = await statsRequest;
    if (request !== playoffHubRequest || accountRequest !== accountVersion || week !== currentNFLWeek) return;
    playoffHubData = {week,account,games,failures,stats,loadedAt:new Date()};
  } catch(error) {
    console.warn("Playoff hub unavailable:",error);
  } finally {
    if (request === playoffHubRequest) {
      playoffHubLoading = false;
      // Standings rows pick up opponent usernames from this data.
      renderPlayoffStandings();
    }
  }
}

function playoffHubVisibleGames() {
  const hub = globalThis.SCCPlayoffHub;
  if (!hub || !playoffHubLoaded()) return [];
  const selected = new Set(selectedLeagues().map(item => String(item.league.league_id)));
  return [...playoffHubData.games.values()]
    .filter(game => selected.has(game.leagueId))
    .sort(hub.compareGames);
}

function selectPlayoffTab(tab,focus = false) {
  if (!PLAYOFF_TABS.includes(tab)) return;
  playoffHubTab = tab;
  try { localStorage.setItem(PLAYOFF_TAB_KEY,tab); } catch(_) {}
  renderPlayoffHub();
  if (focus) $(`playoffTab_${tab}`)?.focus();
  maybeLoadPlayoffHub();
}

function renderPlayoffHub() {
  const hub = globalThis.SCCPlayoffHub;
  const section = $("playoffStandingsSection");
  if (!hub || !section) return;
  for (const tab of PLAYOFF_TABS) {
    const button = $(`playoffTab_${tab}`);
    const panel = $(`playoffPanel_${tab}`);
    const on = tab === playoffHubTab;
    if (button) {
      button.setAttribute("aria-selected",String(on));
      button.tabIndex = on ? 0 : -1;
    }
    if (panel) panel.hidden = !on;
  }
  const gameLeagues = playoffGameItems().length;
  const games = playoffHubVisibleGames();
  const loaded = playoffHubLoaded();
  const failures = loaded ? playoffHubData.failures.size : 0;
  const statusText = playoffHubLoading ? "Loading playoff matchups..."
    : !gameLeagues ? "No playoff games this week. Byes and eliminated teams have no game."
    : !loaded ? "Open this section to load this week's playoff matchups."
    : [
      `Week ${playoffHubData.week} · ${plural(games.length,"playoff game")} shown`,
      failures ? `${plural(failures,"league")} unavailable` : "",
      `Updated ${playoffHubData.loadedAt.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})}`
    ].filter(Boolean).join(" · ");
  for (const id of ["playoffPlayersStatus","playoffMatchupsStatus"]) text(id,statusText);
  for (const id of ["refreshPlayoffPlayers","refreshPlayoffMatchups"]) {
    const button = $(id);
    if (button) {
      button.disabled = playoffHubLoading || !gameLeagues;
      button.hidden = !gameLeagues;
    }
  }
  renderPlayoffPlayers(loaded ? games : null);
  renderPlayoffMatchups(loaded ? games : null);
}

function playoffScore(value) {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(2) : "—";
}

function playoffSigned(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(2)}`;
}

// Matchup estimate for one player in one league, for Playoffs? Playoffs!!!
// only (never alerts or suggestions): the league-scored projection when it
// is complete; otherwise the scorable part of it; otherwise Sleeper's full-PPR
// projection (kickers, defenses); otherwise 0, as Sleeper shows for a player
// with no projection. Null only while projections have not loaded.
function playoffProjection(id,item) {
  if (!currentDataReady) return null;
  const result = leagueProjectionResult(id,item);
  if ((result?.status === "complete" || result?.status === "baseline") && Number.isFinite(result.points)) {
    return result.points;
  }
  if (Number.isFinite(result?.partialPoints)) return result.partialPoints;
  const ppr = currentProjections.get(String(id));
  return Number.isFinite(ppr) ? ppr : 0;
}

// "Sun 12:00 PM vs CIN" for this week's NFL game.
function playoffGameLine(team) {
  const game = scheduleInfo(team,currentSchedule);
  if (!game?.date || !game.opponent) return game?.text || "";
  const date = new Date(game.date);
  if (Number.isNaN(date.getTime())) return "";
  const when = new Intl.DateTimeFormat(undefined,{weekday:"short",hour:"numeric",minute:"2-digit"}).format(date);
  const state = game.state === "Final" ? " · Final" : game.state === "Live" ? " · Live" : "";
  return `${when} ${game.home ? "vs" : "@"} ${game.opponent}${state}`;
}

const PLAYOFF_SORT_KEY = "scc_playoff_players_sort_v1";
const PLAYOFF_SORTS = [["impact","Impact"],["first","First name"],["last","Last name"],["points","Points"]];

function playoffPlayersSort() {
  try {
    const value = localStorage.getItem(PLAYOFF_SORT_KEY);
    return PLAYOFF_SORTS.some(([id]) => id === value) ? value : "impact";
  } catch (_) {
    return "impact";
  }
}

function renderPlayoffPlayersSort(current) {
  const list = $("playoffPlayersList");
  if (!list) return;
  let bar = $("playoffPlayersSort");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "playoffPlayersSort";
    bar.className = "playoff-sort";
    bar.setAttribute("role","group");
    bar.setAttribute("aria-label","Sort players");
    append(bar,"span","Sort","playoff-sort-label").setAttribute("aria-hidden","true");
    for (const [id,label] of PLAYOFF_SORTS) {
      const button = append(bar,"button",label,"playoff-sort-button");
      button.type = "button";
      button.dataset.sort = id;
      button.addEventListener("click", () => {
        try { localStorage.setItem(PLAYOFF_SORT_KEY,id); } catch (_) { /* private mode */ }
        renderPlayoffPlayers(playoffHubLastGames);
      });
    }
    list.before(bar);
  }
  for (const button of bar.querySelectorAll("button[data-sort]")) {
    button.setAttribute("aria-pressed",String(button.dataset.sort === current));
  }
}

let playoffHubLastGames = null;

function renderPlayoffPlayers(games) {
  playoffHubLastGames = games;
  const hub = globalThis.SCCPlayoffHub;
  const E = globalThis.NFL_PlayerExposure;
  const list = $("playoffPlayersList");
  if (!hub || !E || !list) return;
  if (!games) {
    list.replaceChildren();
    $("playoffPlayersSort")?.remove();
    return;
  }
  const stats = playoffHubData?.stats;
  const players = hub.exposurePlayers(
    games,
    id => playerInfo(id),
    id => stats ? extractWeeklyPpr(stats,id) : null
  );
  if (!players.length) {
    list.replaceChildren();
    $("playoffPlayersSort")?.remove();
    append(list,"p",games.length ? "No starters found in these games." : "No playoff games match your filters.","status");
    return;
  }
  const esc = E.esc;
  // UX.1: Impact (most starts, Sleeper order) or a saved alternative sort.
  const sort = playoffPlayersSort();
  renderPlayoffPlayersSort(sort);
  const order = sort === "impact" ? null : hub.sortPlayers(players, sort).map(p => p.id);
  const view = E.render(players,{
    order,
    prefix:"playoff-player",
    open:playoffHubOpenPlayers,
    showBench:false,
    pprUnavailable:!stats,
    designation:p => playerDatabase?.[p.id]?.injury_status || "",
    leagueIcon:leagueTypeIconHtml,
    leagueTag:l => l.badge
      ? ` <span class="playoff-pill playoff-mini-pill playoff-${esc(l.badge.status)}" title="${esc(l.badge.label)}">${esc(l.badge.text)}</span>`
      : "",
    detailTop:p => {
      const line = playoffGameLine(p.team);
      return line ? `<div class="playoff-game-line">${esc(line)}</div>` : "";
    },
    emptyMessage:"No playoff games match your filters."
  });
  list.innerHTML = view.body;
  for (const details of list.querySelectorAll("details.exposure-player")) {
    details.classList.add("playoff-player");
    details.addEventListener("toggle",() => {
      if (details.open) playoffHubOpenPlayers.add(details.dataset.id);
      else playoffHubOpenPlayers.delete(details.dataset.id);
    });
  }
  const sortNote = {impact:"Most starts first", first:"By first name", last:"By last name", points:"Most points first (not started yet last)"}[sort] || "Most starts first";
  append(list,"p",`${sortNote}: each playoff game your playoff boxes allow counts once. The right column is full-PPR points this week; each league row shows that league's own scoring. — means not available yet.`,"status");
}

const playoffOpenGames = new Set();

// POLISH.1: bracket symbols for the Matchups rows and legend. Colored by the
// row's bracket (gold title, blue consolation) through currentColor.
const PLAYOFF_BRACKET_LABELS = {championship:"Title bracket", consolation:"Consolation"};
const PLAYOFF_BRACKET_PATHS = {
  // Trophy cup.
  championship:'<path d="M7 4h10v4a5 5 0 0 1-10 0z"/><path d="M7 6H4.5a2.5 2.5 0 0 0 2.8 3.6M17 6h2.5a2.5 2.5 0 0 1-2.8 3.6"/><path d="M12 13v3M8.5 20h7l-.8-4h-5.4z"/>',
  // Ribbon medal.
  consolation:'<path d="M8.5 3l2.5 6M15.5 3L13 9"/><circle cx="12" cy="14.5" r="5"/><path d="M12 12.3v4.4"/>'
};

function playoffBracketSymbol(status) {
  const span = document.createElement("span");
  span.className = `playoff-bracket-symbol playoff-bracket-${status === "championship" ? "championship" : "consolation"}`;
  span.setAttribute("aria-hidden","true");
  span.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${PLAYOFF_BRACKET_PATHS[status] || PLAYOFF_BRACKET_PATHS.consolation}</svg>`;
  return span;
}

function playoffDots(parent,progress,side) {
  const wrap = append(parent,"span","",`playoff-dots playoff-dots-${side}`);
  const parts = [];
  for (const [state,label] of [["done","done"],["live","playing"],["upcoming","yet to play"],["unknown","unknown"]]) {
    const count = progress?.[state] || 0;
    if (count) parts.push(`${count} ${label}`);
    for (let i = 0; i < count; i++) append(wrap,"span","",`playoff-dot playoff-dot-${state}`).setAttribute("aria-hidden","true");
  }
  wrap.setAttribute("role","img");
  wrap.setAttribute("aria-label",`${side === "mine" ? "My" : "Opponent"} starters: ${parts.join(", ") || "none"}`);
  return wrap;
}

function renderPlayoffMatchups(games) {
  const hub = globalThis.SCCPlayoffHub;
  const E = globalThis.NFL_PlayerExposure;
  const list = $("playoffMatchupsList");
  const overview = $("playoffMatchupsOverview");
  if (!hub || !E || !list || !overview) return;
  list.replaceChildren();
  overview.replaceChildren();
  if (!games) return;
  if (!games.length) {
    append(list,"p","No playoff games match your filters.","status");
    return;
  }
  const s = hub.summarize(games);
  const head = append(overview,"div","","playoff-overview-head");
  append(head,"strong",s.title ? `${s.titleAhead} of ${s.title}` : `${s.ahead} of ${s.games}`,"playoff-overview-number");
  append(head,"span",s.title ? "title-bracket games ahead" : "games ahead","playoff-overview-label");
  append(overview,"div",[
    plural(s.games,"game"),
    `${s.ahead} ahead`,
    `${s.behind} behind`,
    s.tied ? `${s.tied} tied` : "",
    s.unknown ? `${s.unknown} unknown` : ""
  ].filter(Boolean).join(" · "),"playoff-overview-counts");
  const legend = append(overview,"div","","playoff-dot-legend");
  for (const [state,label] of [["done","Done"],["live","Playing"],["upcoming","Yet to play"]]) {
    const item = append(legend,"span");
    append(item,"span","",`playoff-dot playoff-dot-${state}`).setAttribute("aria-hidden","true");
    append(item,"span",label);
  }
  // POLISH.1: the bracket symbol in front of each game, in its bracket
  // color, explained on the same legend line.
  legend.classList.add("playoff-bracket-legend");
  const groups = globalThis.SCCPlayoffStatus.groupGames(games), named = groups.some(group => group.label);
  for (const status of named ? [] : ["championship","consolation"]) {
    if (!games.some(game => game.status === status)) continue;
    const item = append(legend,"span","",`playoff-bracket-key playoff-${status}`);
    item.append(playoffBracketSymbol(status));
    append(item,"span",PLAYOFF_BRACKET_LABELS[status]);
  }

  for (const group of groups) for (const [index,game] of group.rows.entries()) {
    if (!index) appendPlayoffGroup(list,group,`${hub.summarize(group.rows).ahead} of ${group.rows.length} ahead`);
    const value = game.final ? game.margin : game.projectedMargin;
    const tone = value > 0 ? "mnm-ahead" : value < 0 ? "mnm-behind" : "";
    const row = append(list,"details","",`playoff-game playoff-${game.place === 3 ? "third" : game.status}`);
    row.dataset.leagueId = game.leagueId;
    row.open = playoffOpenGames.has(game.leagueId);
    row.addEventListener("toggle",() => {
      if (row.open) playoffOpenGames.add(game.leagueId);
      else playoffOpenGames.delete(game.leagueId);
    });
    if (game.stale) row.classList.add("playoff-game-stale");
    const summary = append(row,"summary","","playoff-game-summary");
    const top = append(summary,"span","","playoff-game-top");
    // POLISH.1: a flex row, so the league name keeps every character that
    // fits and only then ends in "…" (a clipped inline-block vanished).
    const gameName = append(top,"span","","playoff-game-name league-name-row");
    if (!named) gameName.append(playoffBracketSymbol(game.status));
    append(gameName,"span",`${game.mySeed ? "#" + game.mySeed : "—"} v ${game.opponentSeed ? "#" + game.opponentSeed : "—"} ·`,"playoff-game-seeds");
    const gameLeague = leagueTypeIcon(game.leagueId);
    if (gameLeague) gameName.append(gameLeague);
    appendLeagueNameLabel(gameName,game.leagueName);
    append(top,"strong",playoffSigned(value),`playoff-game-margin ${tone}`);
    append(top,"span","","playoff-more-chevron").setAttribute("aria-hidden","true");
    // POLISH.1: the round line is gone (the symbol and color say which
    // bracket; the open card names the round). Dots centered on the "v".
    summary.setAttribute("aria-label",[
      `${PLAYOFF_BRACKET_LABELS[game.status] || "Playoff"}: ${game.roundName || "Playoff game"}`,
      `${game.mySeed ? "#" + game.mySeed : "unseeded"} versus ${game.opponentSeed ? "#" + game.opponentSeed : "unseeded"}`,
      game.leagueName,
      value == null ? "projection unavailable" : `${game.final ? "final" : "projected"} ${playoffSigned(value)}`
    ].join(", "));
    const sub = append(summary,"span","","playoff-game-sub");
    const dots = append(sub,"span","","playoff-game-dots");
    playoffDots(dots,game.myProgress,"mine");
    append(dots,"span","v","playoff-dots-vs");
    playoffDots(dots,game.opponentProgress,"opponent");

    const body = append(row,"div","","playoff-game-body");
    const teams = append(body,"div","","mnm-teams");
    const side = (cls,seed,name,user,recordText,points,projected) => {
      const el = append(teams,"div","",`mnm-team ${cls}`);
      append(el,"div",`${seed ? "#" + seed + " " : ""}${name}`,"mnm-team-name");
      append(el,"div",[user ? `@${user}` : "",recordText || ""].filter(Boolean).join(" · ") || "Record unavailable","mnm-record");
      append(el,"div",playoffScore(points),"mnm-total");
      append(el,"div",game.final ? "Final" : `Proj ${playoffScore(projected)}`,"mnm-tonight");
    };
    side("mnm-team-mine",game.mySeed,game.myTeamName,null,game.myRecord,game.myPoints,game.myProjected);
    const middle = append(teams,"div","","mnm-games");
    append(middle,"div",game.roundName || "Playoff game","playoff-game-round");
    append(middle,"div",game.final ? "Final" : game.pregame ? "Not started" : "In progress");
    side("mnm-team-opponent",game.opponentSeed,game.opponentTeamName,game.opponentUsername,game.opponentRecord,game.opponentPoints,game.opponentProjected);
    const margin = append(body,"div","","mnm-margin");
    // Owner request: the margin sits centered above the bar's zero line,
    // colored like the rest of the card.
    const word = value > 0 ? "ahead" : value < 0 ? "behind" : "tied";
    const headline = append(margin,"div","",`mnm-margin-number playoff-margin-headline ${tone}`);
    if (value == null) {
      headline.textContent = "Projection unavailable";
    } else {
      // Owner: the colored signed number alone is clear; the words stay
      // available to screen readers.
      append(headline,"span",playoffSigned(value),"playoff-margin-value");
      headline.setAttribute("aria-label",`${game.final ? (value > 0 ? "Won" : value < 0 ? "Lost" : "Tied") : `Projected ${word}`} ${playoffSigned(value)}`);
    }
    const bar = append(margin,"div","","mnm-bar");
    bar.setAttribute("aria-hidden","true");
    const fill = append(bar,"div","",`mnm-bar-fill ${tone}`);
    const width = value == null ? 0 : Math.min(Math.abs(value),40) / 40 * 50;
    fill.style.width = `${width}%`;
    fill.style.left = `${value < 0 ? 50 - width : 50}%`;
    append(bar,"span","","mnm-zero");
    append(margin,"div",
      value == null ? "Waiting for projections to load"
        : game.final ? "Final · every starter has played"
        : game.pregame ? "Estimate from league projections"
        : "Points so far + projections for players yet to play · estimate",
      "mnm-margin-label");

    const content = append(body,"div","","mnm-lineup-content playoff-lineup");
    const labels = append(content,"div","","mnm-lineup-labels");
    append(labels,"span","MY STARTERS");
    append(labels,"span","OPPONENT STARTERS");
    for (const r of game.lineup || []) {
      const line = append(content,"div","","mnm-lineup-row");
      const name = player => {
        const el = append(line,"span","",`mnm-lineup-name playoff-player-${player.state || "unknown"}`);
        const dot = append(el,"span","",`playoff-dot playoff-dot-${player.state === "final" || player.state === "bye" || player.state === "no_game" ? "done" : player.state === "live" ? "live" : player.state === "upcoming" ? "upcoming" : "unknown"}`);
        dot.setAttribute("aria-hidden","true");
        append(el,"span",player.name,"mnm-lineup-full-name");
        const parts = player.name.split(/\s+/);
        append(el,"span",parts.length > 1 && player.id ? `${parts[0][0]}. ${parts.slice(1).join(" ")}` : player.name,"mnm-lineup-short-name");
        el.title = `${player.name}${player.state === "upcoming" ? " · yet to play" : player.state === "live" ? " · playing" : ""}`;
      };
      const points = player => {
        if (player.state === "upcoming") {
          const el = append(line,"strong",playoffScore(player.projection),"playoff-projected");
          el.title = "Projected · yet to play";
        } else {
          // UX.1: live and final points in the side's color (mine green,
          // opponent red); bye / no game / unknown stay plain.
          const counted = (player.state === "live" || player.state === "final") &&
            Number.isFinite(Number(player.points)) && player.points !== null;
          append(line,"strong",playoffScore(player.points),
            counted ? `playoff-live-score ${player === r.mine ? "playoff-live-mine" : "playoff-live-opponent"}` : "");
        }
      };
      name(r.mine);
      points(r.mine);
      append(line,"span","","mnm-lineup-slot").innerHTML = E.positionBadge(r.slot);
      points(r.opponent);
      name(r.opponent);
    }
    if (!game.lineup?.length) append(content,"div","Starting lineups unavailable.","mnm-footer");
    const totals = append(content,"div","","mnm-lineup-labels mnm-lineup-totals");
    append(totals,"strong",playoffScore(game.myPoints));
    append(totals,"span","TOTAL");
    append(totals,"strong",playoffScore(game.opponentPoints));
    append(content,"div",game.bestBall
      ? "Best ball · likely best lineup. Italic = projection for a player yet to play. Total = best lineup so far."
      : "Sleeper league points · italic = projection for a player yet to play","mnm-footer");
    if (game.stale) append(body,"p","This league failed to refresh. Showing the last scores loaded.","status");
  }
  append(list,"p",
    "Before kickoff the margin is projected. Once games start it adds points scored so far to projections for players yet to play, and it is final when every starter has played. Projections use each league's scoring where Sleeper's projection covers it, and Sleeper's full-PPR projection otherwise.",
    "status");
}

// Counts are based on loaded leagues before filters.
// They remain stable when checkboxes change.
function updateLeagueFilterCounts(shownCount = null) {
  const counts = {dynasty:0,redraft:0,chopped:0,other:0};
  let bestBall = 0;
  let loaded = 0;

  for (const item of leagueData) {
    if (item.failed) continue;
    loaded++;
    counts[leagueTypeGroup(item.league)]++;
    if (isBestBall(item.league)) bestBall++;
  }

  const ready = !!loadedUsername;
  for (const tile of document.querySelectorAll("#leagueTypeFilters [data-league-type]")) {
    const group = tile.dataset.leagueType;
    const label = tile.querySelector(".type-tile-label")?.textContent || group;
    tile.setAttribute("aria-pressed",String(leagueFilter.types[group] !== false));
    tile.setAttribute("aria-label",ready ? `${label}, ${plural(counts[group],"league")}` : label);
    text(`countType_${group}`,ready ? String(counts[group]) : "—");
  }

  for (const [id,on] of [["bestBallToggle",leagueFilter.bestBall],["kickersToggle",leagueFilter.kickers]]) {
    const toggle = $(id);
    if (!toggle) continue;
    toggle.setAttribute("aria-checked",String(on));
    const word = toggle.querySelector(".bestball-word");
    if (word) word.textContent = on ? "ON" : "OFF";
  }
  text("bestBallSummary",
    ready
      ? `${plural(bestBall,"league")} · applies to every league type`
      : "Applies to every league type"
  );

  text("filterShowingStatus",
    ready && shownCount != null ? `Showing ${shownCount} of ${plural(loaded,"league")}` : ""
  );
}

function initLeagueFilterTiles() {
  const icons = globalThis.SCCLeagueTypeIcons;
  for (const slot of document.querySelectorAll("#leagueTypeFilters [data-icon-type]")) {
    if (icons && !slot.firstChild) slot.replaceWith(icons.createIcon(document,slot.dataset.iconType,{decorative:true}));
  }
  for (const tile of document.querySelectorAll("#leagueTypeFilters [data-league-type]")) {
    tile.addEventListener("click",() => {
      const group = tile.dataset.leagueType;
      leagueFilter = {...leagueFilter,types:{...leagueFilter.types,[group]:leagueFilter.types[group] === false}};
      saveLeagueFilter();
      updateLeagueFilterCounts();
      renderDashboard();
    });
  }
  for (const [id,key] of [["bestBallToggle","bestBall"],["kickersToggle","kickers"]]) {
    $(id)?.addEventListener("click",() => {
      leagueFilter = {...leagueFilter,[key]:!leagueFilter[key]};
      saveLeagueFilter();
      updateLeagueFilterCounts();
      renderDashboard();
    });
  }
  updateLeagueFilterCounts();
}

// ----------------------------------
// PLAYERS AND INJURIES
// ----------------------------------

async function loadPlayerDatabase() {
  if (playerDatabase) return;

  const data = await getData(`${API}/players/nfl`,"no-cache");

  if (!data || typeof data !== "object" ||
      Array.isArray(data)) {
    throw new Error("Invalid player directory");
  }

  playerDatabase = data;
  playerDatabaseAt = Date.now();
}

// INJURY-TRADES.1: a page that stays open asks for the directory again after an hour, because
// a player can go on injured reserve any day. Everything is drawn again only when something
// changed for a player on a roster here.
const PLAYER_STATUS_AGE = 60 * 60 * 1000;
let playerDatabaseAt = 0, playerStatusLoading = false;
function playerStatusChanged(next) {
  const keys = ["injury_status","team","position","status"];
  return leagueData.some(item => (item.rosters || []).some(roster => (roster.players || []).some(id =>
    keys.some(key => (playerDatabase[id]?.[key] ?? null) !== (next[id]?.[key] ?? null)))));
}

async function refreshPlayerStatus() {
  if (!playerDatabase || !loadedUsername || document.hidden || !seasonRunning() || playerStatusLoading ||
      Date.now() - playerDatabaseAt < PLAYER_STATUS_AGE) return;
  playerStatusLoading = true;
  // Also after a failure: the next try is an hour later, the old status stays.
  playerDatabaseAt = Date.now();
  try {
    const data = await getData(`${API}/players/nfl`,"no-cache");
    if (!data || typeof data !== "object" || Array.isArray(data) || !Object.keys(data).length) throw new Error("Invalid player directory");
    if (!playerStatusChanged(data)) return;
    playerDatabase = data;
    renderDashboard();
  } catch (error) {
    console.warn("Player status could not be refreshed:",error);
  } finally {
    playerStatusLoading = false;
  }
}

// Calculate player age to one decimal place
function playerAge(player) {
  const birthDate = player.birth_date;

  if (birthDate) {
    const birth = new Date(birthDate + "T00:00:00Z");

    if (!Number.isNaN(birth.getTime())) {
      const now = new Date();

      const age =
        (now.getTime() - birth.getTime()) /
        (365.2425 * 24 * 60 * 60 * 1000);

      if (age >= 0 && age < 100) {
        return age.toFixed(1);
      }
    }
  }

  // Fallback if Sleeper provides age but no birth date
  const age = Number(player.age);

  if (Number.isFinite(age) && age > 0 && age < 100) {
    return age.toFixed(1);
  }

  return null;
}

function playerInfo(id) {
  const p = playerDatabase?.[String(id)] || {};

  return {
    id:String(id),
    name:p.full_name ||
      [p.first_name,p.last_name].filter(Boolean).join(" ") ||
      `Player ${id}`,
    
position:p.position || "—",
team:normalizeTeam(p.team),
age:playerAge(p),

injury:p.injury_status || "—",

depthChartPosition:
  String(p.depth_chart_position || "")
    .trim()
    .toUpperCase() || null,

depthChartOrder:
  p.depth_chart_order != null &&
  p.depth_chart_order !== "" &&
  Number.isInteger(Number(p.depth_chart_order)) &&
  Number(p.depth_chart_order) > 0
    ? Number(p.depth_chart_order)
    : null,


    eligible:Array.isArray(p.fantasy_positions)
      ? p.fantasy_positions.map(x =>
          String(x).toUpperCase())
      : p.position
        ? [String(p.position).toUpperCase()]
        : []
  };
}

function injuryPriority(value) {
  const s = String(value || "").trim().toLowerCase();

  if ([
    "out","o","ir","injured reserve",
    "doubtful","d"
  ].includes(s)) return "high";

  if (["questionable","q"].includes(s)) {
    return "questionable";
  }

  return "none";
}

function injuryClass(value) {
  const priority = injuryPriority(value);

  if (priority === "high") return "injury-out";
  if (priority === "questionable") {
    return "injury-questionable";
  }

  return value === "—" ? "injury-healthy" : "injury-other";
}

function statusClass(status) {
  return ({
    Starting:"status-starting",
    Bench:"status-bench",
    "Not Starting":"status-not-starting",
    IR:"status-ir",
    Taxi:"status-taxi"
  })[status] || "";
}

// ----------------------------------
// SEASON-TO-DATE FULL-PPR POSITION RANKS
// ----------------------------------

// Full-PPR season game log, loaded lazily when a player is expanded.
function lastCompletedNFLWeek() {
  if (!Number.isInteger(currentNFLWeek)) return 0;
  if (!seasonRunning()) return globalThis.SCCSeasonClock.LAST_WEEK;
  const games = [...currentSchedule.values()];
  const allFinal = games.length > 0 && games.every(g => g.state === "Final");
  return Math.max(0, Math.min(18, currentNFLWeek - (allFinal ? 0 : 1)));
}

function extractWeeklyPpr(data, playerId) {
  let record;
  if (Array.isArray(data)) {
    record = data.find(r => String(r?.player_id) === String(playerId));
  } else if (data && typeof data === "object") {
    record = data[String(playerId)];
    if (!record && Array.isArray(data.data)) {
      record = data.data.find(r => String(r?.player_id) === String(playerId));
    }
  }
  if (!record || typeof record !== "object") return null;
  const raw = record.stats?.pts_ppr ?? record.pts_ppr;
  if (raw == null || raw === "") return null;
  const points = Number(raw);
  return Number.isFinite(points) ? points : null;
}

async function getWeeklyPpr(week) {
  const key = `${SEASON}:${week}`;
  if (!weeklyPprCache.has(key)) {
    const url = `${STATS_API}/${SEASON}/${week}?season_type=regular`;
    const promise = getData(url).catch(error => {
      weeklyPprCache.delete(key);
      throw error;
    });
    weeklyPprCache.set(key,promise);
  }
  return weeklyPprCache.get(key);
}

// A player's full-PPR points in the season's 17 weeks: played ones, and projections
// for the rest. null is a week without a score;
// incomplete says that a played week could not be read. Rejects when no week could be read.
async function loadSeasonPoints(playerId) {
  const currentWeek = currentNFLWeek, generation = weeklyPprGeneration;
  if (!Number.isInteger(currentWeek)) throw new Error("Current NFL week is unavailable");
  const played = Array.from({length:Math.min(17,lastCompletedNFLWeek())},(_,i) => i + 1);
  const ahead = Array.from({length:Math.max(0,18 - currentWeek)},(_,i) => currentWeek + i);
  const [actualResults,projectedResults] = await Promise.all([
    Promise.allSettled(played.map(getWeeklyPpr)),
    Promise.allSettled(ahead.map(getFuturePpr))
  ]);
  const results = [...actualResults,...projectedResults];
  if (generation !== weeklyPprGeneration || results.length && results.every(result => result.status === "rejected")) throw new Error("Weekly points are unavailable");
  const actual = Array(17).fill(null), projected = Array(17).fill(null);
  actualResults.forEach((result,i) => { if (result.status === "fulfilled") actual[played[i] - 1] = extractWeeklyPpr(result.value,playerId); });
  projectedResults.forEach((result,i) => { if (result.status === "fulfilled") projected[ahead[i] - 1] = result.value.get(String(playerId)) ?? null; });
  // His team in each week that is over, for his bye: null in a week without him.
  const teams = actualResults.map(result => result.status === "fulfilled" ? weeklyTeam(result.value,playerId) : null);
  return {actual,projected,teams,incomplete:actualResults.some(result => result.status === "rejected")};
}

function weeklyTeam(data, playerId) {
  const rows = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : null;
  const row = rows ? rows.find(entry => String(entry?.player_id) === String(playerId)) : data?.[String(playerId)];
  return normalizeTeam(row?.team) || null;
}

// Every team's week off, from the season's schedule.
let seasonByes = null;
function loadSeasonByes() {
  seasonByes ||= getData(`${SLEEPER_SCHEDULE_API}/schedule/nfl/regular/${SEASON}`).then(games => globalThis.SCCPlayerCard.byeWeeks(
    (Array.isArray(games) ? games : []).map(({week,home,away}) => ({week,home:normalizeTeam(home),away:normalizeTeam(away)}))
  )).catch(error => { seasonByes = null; throw error; });
  return seasonByes;
}

// WEEKLY-FINISHES.1: his finish at his position in every week that is over, from the
// same answers. Rejects when a week is missing, because its games would be left out.
const weeklyFinishes = new WeakMap();

async function loadWeeklyFinishes(playerId, position) {
  const module = globalThis.SCCWeeklyFinishes, last = Math.min(17,lastCompletedNFLWeek());
  if (!module.KINDS[position] || !last) return null;
  const weeks = await Promise.all(Array.from({length:last},(_,i) => getWeeklyPpr(i + 1)));
  return module.summary(weeks.map(data => {
    if (!data || typeof data !== "object") throw new Error("A week's points are missing");
    if (!weeklyFinishes.has(data)) weeklyFinishes.set(data,module.rankWeek(weeklyEntries(data)));
    return weeklyFinishes.get(data);
  }),playerId,position);
}

function weeklyEntries(data) {
  const rows = Array.isArray(data) ? data : Array.isArray(data.data) ? data.data : Object.entries(data).map(([id,row]) => ({player_id:id,...row}));
  const number = value => value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
  return rows.filter(row => row && typeof row === "object" && row.player_id != null).map(row => {
    const id = String(row.player_id), known = playerDatabase?.[id], stats = row.stats || row;
    return {id,points:number(stats.pts_ppr),games:number(stats.gp),position:globalThis.SCCPlayerRankings.listPosition({
      position:known?.position || row.player?.position,fantasy_positions:known?.fantasy_positions || row.player?.fantasy_positions})};
  });
}

function seasonStatsRows() {
  return getData(`${STATS_API}/${SEASON}?season_type=regular` +
    `&position[]=QB&position[]=RB&position[]=WR` +
    `&position[]=TE&position[]=K&order_by=pts_ppr`,"no-cache");
}

async function loadSeasonPprRanks(request, loading = seasonStatsRows()) {
  // This is an optional enhancement: a stats failure must not
  // interrupt league loading, alerts or the optimizer.
  seasonPprRanks = new Map();
  seasonStats = new Map();
  seasonRanksStatus = "Loading";

  try {
    const data = await loading;
    if (request !== accountVersion) return;
    const rows = Array.isArray(data) ? data :
      (Array.isArray(data?.data) ? data.data :
      (data && typeof data === "object" ? Object.values(data) : []));
    const next = new Map(), stats = new Map(), module = globalThis.SCCPlayerRankings;
    const byPosition = {}, ranked = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const id = row.player_id ?? row.player?.player_id;
      if (id != null && row.stats && typeof row.stats === "object") stats.set(String(id),row.stats);
      const own = String(
        row.player?.position || row.position ||
        playerDatabase?.[String(id)]?.position || ""
      ).toUpperCase();
      const position = module.listPosition({
        position:own,
        fantasy_positions:playerDatabase?.[String(id)]?.fantasy_positions || row.player?.fantasy_positions
      });
      const rank = Number(row.stats?.pos_rank_ppr ?? row.pos_rank_ppr);
      if (id == null || !["QB","RB","WR","TE","K"].includes(position) ||
          !Number.isInteger(rank) || rank < 1) continue;
      // PORTFOLIO.1: average PPR points per game played, from the same
      // season row. Unknown (no games or no points) stays null, never 0.
      const seasonPoints = Number(row.stats?.pts_ppr ?? row.pts_ppr);
      const gamesPlayed = Number(row.stats?.gp ?? row.gp);
      const ppg = Number.isFinite(seasonPoints) && Number.isFinite(gamesPlayed) && gamesPlayed > 0
        ? seasonPoints / gamesPlayed : null;
      // Sleeper's rank of a two-way player is among defensive backs.
      if (position !== own) {
        if (ppg !== null) ranked.push([String(id),position,seasonPoints,ppg]);
        continue;
      }
      if (ppg !== null) (byPosition[position] ||= []).push(seasonPoints);
      next.set(String(id),{position,value:rank,ppg});
    }
    for (const [id,position,points,ppg] of ranked) {
      next.set(id,{position,value:module.rankAmong(points,byPosition[position] || []),ppg});
    }
    seasonPprRanks = next;
    seasonStats = stats;
    seasonRanksStatus = `${next.size} PPR ranks loaded`;
    updatePlayersTabPick();
    renderPlayers();
  } catch (error) {
    if (request !== accountVersion) return;
    seasonRanksStatus = `PPR ranks unavailable: ${error.message}`;
    console.warn(seasonRanksStatus);
    renderPlayers();
  }
  if (request === accountVersion) renderDashboard();
}

// ----------------------------------
// BYE-WEEK LOGIC
// ----------------------------------


function byeStatus(team,week) {
  const code = normalizeTeam(team);
  if (!NFL_TEAMS.has(code) ||
      !hasVerifiedNFLSchedule(week,currentSchedule)) {
    return "unknown";
  }
  return currentSchedule.byeTeams.includes(code)
    ? "bye" : "not_bye";
}


function currentBye(id) {
  if (currentNFLWeek == null) return "unknown";

  return byeStatus(
    playerInfo(id).team,
    currentNFLWeek
  );
}

function playerReasons(id) {
  const info = playerInfo(id);
  const reasons = [];

  if (confirmedTeamlessPlayer(id)) reasons.push("NO NFL TEAM");

  if (currentBye(id) === "bye") {
    reasons.push("BYE WEEK");
  }

  const priority = injuryPriority(info.injury);

  if (priority !== "none") {
    reasons.push(String(info.injury).toUpperCase());
  }

  return reasons;
}

function playerAlertPriority(id) {
  if (confirmedTeamlessPlayer(id) || currentBye(id) === "bye") return "high";
  return injuryPriority(playerInfo(id).injury);
}

// ----------------------------------
// NFL SCHEDULE
// ----------------------------------

function parseSchedule(result,week) {
  if (!result.valid) {
    throw new Error("Sleeper schedule validation failed: " +
      result.errors.map(error => error.code).join(", "));
  }
  const games = new Map();
  const states = {SCHEDULED:"Scheduled",LIVE:"Live",FINAL:"Final"};
  for (const game of result.schedule.games) {
    const h = game.home_team;
    const a = game.away_team;
    const date = game.kickoff;
    const state = states[game.game_state];
    const progress = result.enrichment?.games?.find(entry => String(entry.sleeper_game_id) === String(game.sleeper_game_id))?.game_progress ?? null;
    const common = {date,state,progress,id:game.sleeper_game_id};
    games.set(h,{...common,home:true,opponent:a});
    games.set(a,{...common,home:false,opponent:h});
  }
  games.week = week;
  games.statusLagCount = result.diagnostics?.reconciled_statuses?.length || 0;
  games.byeTeams = Object.freeze([...result.schedule.teams_without_games]);
  if (!hasVerifiedNFLSchedule(week,games)) {
    throw new Error("Incomplete validated NFL schedule");
  }
  return games;
}

async function fetchSchedule(week) {
  const result = await globalThis.NFL_SleeperWeeklySchedule.loadBrowserWeeklySchedule(
    () => getData(`${SLEEPER_SCHEDULE_API}/schedule/nfl/regular/${SEASON}`),
    () => getData(`${SLEEPER_SCHEDULE_API}/scores/nfl/regular/${SEASON}/${week}`),
    {season:Number(SEASON),week,season_type:"REG"}
  );
  return parseSchedule(result,week);
}

function scheduleInfo(team,schedule) {
  const game = schedule.get(normalizeTeam(team));

  if (!game) {
    return {
      state:"Unknown",
      date:null,
      text:"Game / bye unverified"
    };
  }

  const date = new Date(game.date);

  const time = Number.isNaN(date.getTime())
    ? "Time unavailable"
    : kickoffText("full",date,undefined,{
        weekday:"short",
        month:"short",
        day:"numeric",
        hour:"numeric",
        minute:"2-digit"
      });

  return {
    ...game,
    text:`${game.home ? "vs" : "@"} ` +
      `${game.opponent} · ${time}`
  };
}

function shortTime(team,schedule) {
  const game = scheduleInfo(team,schedule);

  if (!game.date) return game.text;

  const date = new Date(game.date);

  if (Number.isNaN(date.getTime())) {
    return "Time unavailable";
  }

  return kickoffText("short",date,undefined,{
    weekday:"short",
    hour:"numeric",
    minute:"2-digit"
  });
}

function timing(team,schedule) {
  const game = scheduleInfo(team,schedule);
  const kickoff = Date.parse(game.date || "");

  if (!Number.isFinite(kickoff)) return "unknown";

  if (
    game.state === "Live" ||
    game.state === "Final" ||
    Date.now() >= kickoff
  ) return "locked";

  return game.state === "Scheduled"
    ? "upcoming" : "unknown";
}

function currentTiming(id) {
  if (confirmedTeamlessPlayer(id)) return "no_game";
  if (currentBye(id) === "bye") return "bye";

  return timing(
    playerInfo(id).team,
    currentSchedule
  );
}

function gameInfo(team) {
  return scheduleInfo(team,selectedSchedule);
}

// ----------------------------------
// CURRENT NFL WEEK AND PROJECTIONS
// ----------------------------------


function loadNFLState() {
  return globalThis.SCCSeasonClock.load(() => getData(`${API}/state/nfl`));
}

// While weeks are being played; true as well while that is still unknown, so
// nothing is hidden because an answer is late.
function seasonRunning() {
  return !seasonClock || seasonClock.phase === "season";
}

// Lineups can still matter in this league: the season is on, and the league is
// neither finished nor already renewed.
function lineupOpen(item) {
  return seasonRunning() && !leagueAhead(item?.league) && !globalThis.SCCSeasonClock.leagueFinished(item?.league);
}

// Outside the season, or once every league shown is finished, Lineups and Live say
// when they are back instead of showing sections with nothing to say.
let lineupsResting = false;
function renderSeasonNotes(items = loadedUsername ? selectedLeagues() : []) {
  const mine = items.filter(item => item.myRoster), over = !seasonRunning();
  const finished = !over && mine.length > 0 && !mine.some(lineupOpen);
  lineupsResting = over || finished;
  const opening = seasonClock?.starts ? new Date(`${seasonClock.starts}T12:00:00`) : null;
  const starts = opening ? ` The season starts ${opening.toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"})}.` : "";
  const rehearsal = globalThis.SCCSeasonClock.preview() ? ` This page is a rehearsal with the ${SEASON} season.` : "";
  const title = over ? `The ${SEASON} season is over` : "These leagues are finished";
  for (const [id,shown,back] of [["lineupsSeasonNote",lineupsResting,"Lineups are back"],["liveSeasonNote",over,"Games and scores are back"]]) {
    const note = $(id);
    if (!note) continue;
    note.hidden = !shown;
    note.querySelector("h2").textContent = title;
    note.querySelector("p").textContent = `${back} for Week 1 of ${Number(SEASON) + 1}.${starts}${rehearsal}`;
  }
  globalThis.renderSeasonResults?.(over);
  for (const id of ["lineupAlertsSection","suggestionsSection","autoSubsSection","mondayMiraclesSection"]) $(id).hidden = lineupsResting;
  $("gamedaySection").hidden = over;
  globalThis.renderTodayOffseason?.();
}

async function refreshCurrentWeek() {
  const request = ++currentVersion;
  const previousPracticePeriod =
    getStagingReportingPeriod();

  currentDataReady = false;
  currentNFLWeek = null;
  currentNFLReportingPeriod = null;
  currentSchedule = new Map();
  currentProjections = new Map();
  currentProjectionStats = new Map();
  currentDataError = "";

  text(
    "currentWeekStatus",
    "Checking current NFL week..."
  );

  renderDashboard();

  try {
    const clock = globalThis.SCCSeasonClock.read(await loadNFLState());

    if (request !== currentVersion) return;

    if (!clock) throw new Error("Sleeper's NFL season status could not be read.");

    // A new season began, or the date guessed wrong: start again with the right one.
    if (String(clock.season) !== SEASON) {
      if (globalThis.SCCSeasonClock.adopt(clock.season)) {
        location.reload();
        return;
      }
      throw new Error(`Sleeper is in the ${clock.season} season. Load this page again.`);
    }

    seasonClock = clock;
    // Once the season is over this stays its last week.
    const week = clock.week;
    currentNFLWeek = week;

// Practice reports are for a week that is still to be played.
currentNFLReportingPeriod = seasonRunning() ? {
  season: clock.season,
  week,
  season_type: "regular"
} : null;

const nextPracticePeriod =
  getStagingReportingPeriod();

if (
  JSON.stringify(previousPracticePeriod) !==
  JSON.stringify(nextPracticePeriod)
) {
  invalidatePracticeSnapshotCaches();
}

    const results = await Promise.allSettled([
      fetchSchedule(week),
      getData(
        `${PROJ_API}/${SEASON}/${week}` +
        "?season_type=regular"
      )
    ]);

    if (request !== currentVersion) return;

    
    // Schedule selection should not depend
    // on the availability of projections.
    if (results[0].status === "fulfilled") {
      currentSchedule = results[0].value;
    }

    syncDefaultNFLWeek();

    if (results.some(r =>
      r.status !== "fulfilled"
    )) {
      throw new Error(
        "Current schedule or projections unavailable."
      );
    }


    
    const schedule = results[0].value;
    const rows = results[1].value;

    // Resolve the default scoring week using
    // verified schedule completion.
    currentSchedule = schedule;

    syncDefaultNFLWeek();


    if (!Array.isArray(rows)) {
      throw new Error("Invalid projection response");
    }

    const next = new Map();
    const nextStats = new Map();

    for (const row of rows) {
      if (
        String(row.season) !== SEASON ||
        Number(row.week) !== week ||
        row.category !== "proj"
      ) continue;

      const pts = row.stats?.pts_ppr;

      if (row.player_id && row.stats && typeof row.stats === "object" && !Array.isArray(row.stats)) {
        nextStats.set(String(row.player_id), row.stats);
      }

      if (
        row.player_id &&
        typeof pts === "number" &&
        Number.isFinite(pts)
      ) {
        next.set(String(row.player_id),pts);
      }
    }

    if (!next.size) {
      throw new Error("No usable PPR projections");
    }

    currentSchedule = schedule;
    currentProjections = next;
    currentProjectionStats = nextStats;
    currentDataReady = true;

    const byeTeams = schedule.byeTeams;

    const byeNote = byeTeams
      ? `${byeTeams.length} verified bye teams`
      : "Bye schedule unverified";

    text("currentWeekStatus",
      (seasonRunning() ? `Current NFL week: ${week} · ${byeNote}.` : `The ${SEASON} season is over. Week ${week} was its last week.`) +
      (schedule.statusLagCount ? " Weekly scores used for delayed season game status." : "")
    );

    text("projectionStatus",
      `${next.size} current-week projection headlines and component stat lines loaded.`
    );

  } catch(error) {
    if (request !== currentVersion) return;

    currentDataError = error.message;

    text("currentWeekStatus",
      `Current-week data unavailable: ${error.message}`
    );

    text("projectionStatus","Projections not ready.");
  }

  renderDashboard();
}

// League-scored projection result for one player in one league. Statuses:
// complete, baseline (labeled estimate), incomplete, unavailable, unsupported.
// Only complete and baseline results carry points; never a generic PPR fallback.
function leagueProjectionResult(id, item) {
  if (!currentDataReady || !item) return null;

  return globalThis.NFLLeagueProjections?.scoreLeagueProjection(
    currentProjectionStats.get(String(id)),
    item.league?.scoring_settings,
    playerInfo(id).position
  ) ?? null;
}

function projectedPoints(id, item = null) {
  if (!currentDataReady) return null;
  if (!item) return currentProjections.get(String(id)) ?? null;

  const result = leagueProjectionResult(id, item);

  return (result?.status === "complete" || result?.status === "baseline") &&
    Number.isFinite(result.points)
    ? result.points
    : null;
}

// True when a player's league projection is a baseline estimate.
function projectionIsEstimate(id, item) {
  const result = leagueProjectionResult(id, item);
  return result?.status === "baseline" && Number.isFinite(result.points);
}

// Visible marker appended to league points that are baseline estimates.
// NAV.1: a deadline review alternative gets its own highlighted box, so the
// player's name is not lost in the note text. The note text is unchanged.
function appendSuggestionNote(parent,suggestion,boxParent=parent) {
  const meta = String(suggestion.meta || "");
  const marker = " · Review before ";
  const at = meta.indexOf(marker);
  const id = suggestion.deadlineReviewPlayerId;
  const review = at >= 0 ? meta.slice(at + 3) : "";
  const match = review.match(/^Review before (.+?): .+? is an? (eligible|possible) (\w+) (?:alternative|option)\b/);
  if (!id || !match) {
    append(parent,"div",meta,"suggestion-note");
    return;
  }
  if (at > 0) append(parent,"div",meta.slice(0,at),"suggestion-note");
  const player = playerInfo(id);
  const box = append(boxParent,"div","","review-option");
  box.dataset.reviewPlayerId = String(id);
  append(box,"div",`${match[3]} option · review before ${match[1]}`,"review-option-label");
  const line = append(box,"div","","review-option-player");
  append(line,"strong",player.name,"review-option-name");
  append(line,"span",[player.position,player.team].filter(Boolean).join(" · "),"review-option-meta");
  const points = review.match(/\(([\d.]+) league points( \(est\.\))?\)/);
  append(line,"span",points ? `${points[1]} pts${points[2] ? " (est.)" : ""}` : "No projection","review-option-points");
  append(box,"div",
    match[2] === "eligible"
      ? "Not an assigned replacement."
      : "Projection unavailable. Verify in Sleeper; not an assigned replacement.",
    "review-option-note");
}

function estimateTag(...ids) {
  const item = ids[ids.length - 1];
  return ids.slice(0, -1).some(id => projectionIsEstimate(id, item))
    ? " (est.)"
    : "";
}

function hasZeroProjectionConcern(id, item = null) {
  return Boolean(
    currentDataReady &&
    playerDatabase?.[String(id)] &&
    playerAlertPriority(id) === "none" &&
    currentTiming(id) === "upcoming" &&
    projectedPoints(id, item) === 0
  );
}
// ----------------------------------
// SELECTED-WEEK SCHEDULE AND SCORES
// ----------------------------------



// SPEED.1: one drawing asks this thousands of times. The answer is kept until the
// running code is done, and nothing can change a schedule in between.
let verifiedSchedules = null;
function hasVerifiedNFLSchedule(week, schedule) {
  if (!verifiedSchedules) {
    verifiedSchedules = new Map();
    queueMicrotask(() => { verifiedSchedules = null; });
  }
  const known = verifiedSchedules.get(schedule);
  if (known?.week === week) return known.verified;
  const verified = verifyNFLSchedule(week,schedule);
  verifiedSchedules.set(schedule,{week,verified});
  return verified;
}

function verifyNFLSchedule(week, schedule) {
  if (
    !Number.isInteger(week) ||
    week < 1 ||
    week > 18 ||
    !(schedule instanceof Map) ||
    !schedule.size
  ) {
    return false;
  }

  const byeTeams = schedule.byeTeams;

  if (schedule.week !== week || !Array.isArray(byeTeams)) return false;

  const byes = new Set(byeTeams);

  if (
    Array.isArray(byeTeams) &&
    byes.size !== byeTeams.length
  ) {
    return false;
  }

  if (
    [...byes].some(team => !NFL_TEAMS.has(team))
  ) {
    return false;
  }

  if (
    schedule.size + byes.size !== NFL_TEAMS.size
  ) {
    return false;
  }

  for (const team of NFL_TEAMS) {
    const scheduled = schedule.has(team);
    const bye = byes.has(team);

    if (scheduled === bye) return false;
  }

  for (const [team, game] of schedule) {
    if (!NFL_TEAMS.has(team)) return false;

    if (
      !game ||
      !NFL_TEAMS.has(game.opponent) ||
      game.opponent === team ||
      !Number.isFinite(Date.parse(game.date))
    ) {
      return false;
    }

    const opponent = schedule.get(game.opponent);

    if (
      !opponent ||
      opponent.opponent !== team ||
      opponent.state !== game.state ||
      opponent.date !== game.date ||
      typeof game.home !== "boolean" ||
      typeof opponent.home !== "boolean" ||
      opponent.home === game.home
    ) {
      return false;
    }
  }

  return true;
}

function isNFLWeekComplete(week, schedule) {
  return (
    hasVerifiedNFLSchedule(week, schedule) &&
    [...schedule.values()].every(
      game => game.state === "Final"
    )
  );
}

function resolveDefaultNFLWeek(
  reportingWeek,
  schedule
) {
  if (
    !Number.isInteger(reportingWeek) ||
    reportingWeek < 1 ||
    reportingWeek > 18
  ) {
    return null;
  }

  // Do not advance beyond the regular season.
  if (reportingWeek === 18) {
    return 18;
  }

  // Advance only when the entire reporting
  // week's schedule is confirmed complete.
  if (
    isNFLWeekComplete(
      reportingWeek,
      schedule
    )
  ) {
    return reportingWeek + 1;
  }

  return reportingWeek;
}

function isEliminatedChoppedRoster(item) {
  if (
    !item ||
    item.failed ||
    !item.league ||
    !item.myRoster ||
    leagueType(item.league) !== "Chopped"
  ) {
    return false;
  }

  const eliminated =
    item.myRoster.settings?.eliminated;

  return (
    typeof eliminated === "number" &&
    Number.isInteger(eliminated) &&
    eliminated > 0
  );
}

function renderWeeklyFantasyCoverage() {
  const container = $("weeklyFantasyCoverage");

  if (!container) return;

  container.replaceChildren();

  if (
    !loadedUsername ||
    $("loadButton").disabled ||
    $("refreshScores").disabled ||
    !hasSelectedNFLWeek() ||
    scoreWeek !== Number($("gameWeek").value)
  ) {
    return;
  }

  const selected = selectedLeagues();

  const selectedIds = new Set(
    selected.map(item =>
      String(item.league.league_id)
    )
  );

  function hasWeeklyRecord(item) {
    const match = weeklyData.get(
      String(item.league.league_id)
    );

    return (
      !!match &&
      Array.isArray(match.players) &&
      Array.isArray(match.starters)
    );
  }

  const available = selected.filter(
    hasWeeklyRecord
  );

  const selectedMissing =
    selected.length - available.length;

  const coverageRow = append(
    container,
    "div",
    "",
    "weekly-data-coverage-row"
  );

  append(
    coverageRow,
    "span",
    "Selected league records available"
  );

  append(
    coverageRow,
    "strong",
    `${available.length} of ${selected.length}`,
    !selected.length
      ? ""
      : selectedMissing === 0
        ? "green"
        : "yellow"
  );

  if (!selected.length) {
    append(
      container,
      "p",
      "No leagues selected by your filters.",
      "status"
    );

  } else if (selectedMissing === 0) {
    append(
      container,
      "p",
      "All selected league records available.",
      "green"
    );

  } else {
    append(
      container,
      "p",
      `${selectedMissing} selected ` +
        `${selectedMissing === 1 ? "league has" : "leagues have"} ` +
        "unavailable weekly data.",
      "yellow"
    );
  }

  const unavailable = leagueData.filter(item =>
    !item.failed &&
    item.myRoster &&
    !hasWeeklyRecord(item)
  );

  const selectedWithoutRoster = selected.filter(
    item => !item.myRoster
  );

  const missing = [
    ...unavailable,
    ...selectedWithoutRoster
  ];

  if (!missing.length) return;

  missing.sort((a, b) => {
    const aIncluded = selectedIds.has(
      String(a.league.league_id)
    );

    const bIncluded = selectedIds.has(
      String(b.league.league_id)
    );

    return (
      Number(bIncluded) - Number(aIncluded) ||
      (a.league.name || "").localeCompare(
        b.league.name || ""
      )
    );
  });

  const heading = append(
    container,
    "div",
    `Unavailable weekly data · ${missing.length} ` +
      `${missing.length === 1 ? "league" : "leagues"}`,
    "weekly-data-missing-heading"
  );

  if (selectedMissing > 0) {
    heading.classList.add("yellow");
  }

  for (const item of missing) {
    const id = String(item.league.league_id);

    const included = selectedIds.has(id);

    const row = append(
      container,
      "div",
      "",
      "weekly-data-missing-league"
    );

    prependLeagueTypeIcon(append(
      row,
      "strong",
      item.league.name || "Unnamed league",
      included ? "yellow" : ""
    ), item.league);

    const reason = !item.myRoster
      ? "Current roster record unavailable."
      : weeklyDataFailures.get(id) ||
        "Weekly roster record unavailable.";

    append(
      row,
      "p",
      reason,
      "status"
    );

    if (!included) {
      const emptyExcluded =
        $("excludeEmptyLeagues").checked &&
        item.empty;

      append(
        row,
        "p",
        emptyExcluded
          ? "Excluded by your filters · Empty league"
          : "Excluded by your current league filters",
        "status"
      );

    } else {
      append(
        row,
        "p",
        "Included in your selected leagues.",
        "status yellow"
      );
    }
  }

  if (
    selected.length > 0 &&
    selectedMissing === 0
  ) {
    append(
      container,
      "p",
      "These unavailable records do not affect " +
        "your selected leagues.",
      "status"
    );
  }
}


function renderCurrentRosterCoverage() {
  const container = $("currentRosterCoverage");
  const retrieved = $("currentRosterRetrieved");

  if (!container || !retrieved) return;

  container.replaceChildren();

  retrieved.textContent =
    "Current rosters not yet retrieved.";

  if ($("loadButton")?.disabled) {
    container.textContent =
      "Retrieving league and roster data...";
    return;
  }

  if (!loadedUsername) {
    container.textContent =
      "Load your leagues to check roster availability.";
    return;
  }

  const items = selectedLeagues();

  const eliminated = items.filter(
    isEliminatedChoppedRoster
  );

  const expected = items.filter(item =>
    !isEliminatedChoppedRoster(item)
  );

  const available = expected.filter(item =>
    !item.failed &&
    item.myRoster &&
    Array.isArray(item.myRoster.players) &&
    Array.isArray(item.myRoster.starters)
  );

  const successful = leagueData.filter(
    item => !item.failed
  ).length;

  function coverageRow(label, value, color = "") {
    const row = append(
      container,
      "div",
      "",
      "weekly-data-coverage-row"
    );

    append(row, "span", label);
    append(row, "strong", value, color);
  }

  coverageRow(
    "Leagues successfully retrieved",
    `${successful} of ${leagueData.length}`,
    successful === leagueData.length
      ? "green"
      : "yellow"
  );

  coverageRow(
    "Leagues included by filters",
    items.length
  );

  coverageRow(
    "Active rosters available",
    `${available.length} of ${expected.length}`,
    !expected.length
      ? ""
      : available.length === expected.length
        ? "green"
        : "yellow"
  );

  coverageRow(
    "Eliminated Guillotine teams",
    eliminated.length
  );

  if (eliminated.length) {
    append(
      container,
      "p",
      "Eliminated teams do not count as missing " +
        "current rosters. Historical records may " +
        "still be available.",
      "status"
    );
  }

  
  const failedLeagues = leagueData.filter(
    item => item.failed
  );

  const missingRosters = expected.filter(
    item =>
      !item.failed &&
      (
        !item.myRoster ||
        !Array.isArray(item.myRoster.players) ||
        !Array.isArray(item.myRoster.starters)
      )
  );

  function renderUnavailableLeagues(
    heading,
    affected,
    getReason
  ) {
    if (!affected.length) return;

    append(
      container,
      "div",
      `${heading} · ${affected.length} ` +
        `${affected.length === 1 ? "league" : "leagues"}`,
      "weekly-data-missing-heading yellow"
    );

    const sorted = [...affected].sort((a, b) =>
      (a.league?.name || "").localeCompare(
        b.league?.name || ""
      )
    );

    for (const item of sorted) {
      const row = append(
        container,
        "div",
        "",
        "weekly-data-missing-league"
      );

      append(
        row,
        "strong",
        item.league?.name || "Unnamed league",
        "yellow"
      );

      append(
        row,
        "p",
        getReason(item),
        "status"
      );
    }
  }

  renderUnavailableLeagues(
    "League retrieval failures",
    failedLeagues,
    () =>
      "League roster request failed. " +
      "Tap your name at the top, then Reload my leagues to retry."
  );

  renderUnavailableLeagues(
    "Unavailable current rosters",
    missingRosters,
    item =>
      !item.myRoster
        ? "No matching roster was identified."
        : "Current player or starting lineup " +
          "records are unavailable."
  );

  if (portfolioLastLoaded) {
    retrieved.textContent =
      "Current rosters last retrieved: " +
      portfolioLastLoaded.toLocaleString();
  }

}

function renderWeeklyFantasyData() {
  renderCurrentRosterCoverage();
  renderWeeklyFantasyCoverage();

  const summary = $("weeklyFantasyDataSummary");
  const note = $("modeNote");
  const selector = $("gameWeek");

  if (!summary || !note || !selector) return;

  const week = Number(selector.value);

  const validWeek =
    Number.isInteger(week) &&
    week >= 1 &&
    week <= 18;

  const weekLabel = validWeek
    ? `Week ${week}`
    : "Week unverified";

  const current = rosterMode === "current";

  const resolvedWeek = resolveDefaultNFLWeek(
    currentNFLWeek,
    currentSchedule
  );

  const defaultView =
    current &&
    !manualWeekSelection &&
    currentDataReady &&
    resolvedWeek !== null &&
    week === resolvedWeek;

  let rosterStatus = "";
  let summaryState = "neutral";

  if ($("loadButton")?.disabled) {
    rosterStatus = "Loading Rosters...";

  } else if (!loadedUsername) {
    rosterStatus = "Load your leagues to get started";

  } else {
        const items = selectedLeagues();
    const loadItems = selectedLeagueLoadEntries();

    const coverageItems = current
      ? loadItems.filter(item =>
          !isEliminatedChoppedRoster(item)
        )
      : loadItems;

    const currentAvailable = coverageItems.filter(item =>
      SCCRosterAvailability.isRetrievalSuccessful(item)
    );

    const expected = coverageItems.length;

        if (!items.length) {
      rosterStatus = "No Leagues Selected";
      summaryState = "attention";

    } else if (!expected) {
      rosterStatus = "No Active Current Rosters";
      summaryState = "neutral";

    } else if (current) {
      if (!currentAvailable.length) {
        rosterStatus = "Current Rosters Unavailable";
        summaryState = "attention";

      } else if (currentAvailable.length < expected) {
        rosterStatus = "Current Rosters Partially Loaded";
        summaryState = "attention";

      } else {
        rosterStatus = "Current Rosters Loaded";

        if (!hasVerifiedNFLSchedule(currentNFLWeek, currentSchedule)) {
          rosterStatus += currentDataError
            ? " · NFL schedule unverified · trying again"
            : " · NFL schedule unverified";
        } else if (!currentDataReady) {
          rosterStatus += " · Current-week projections unavailable";
        } else if (!defaultView) {
          rosterStatus += " · Non-default week selection";
        }

        summaryState = defaultView &&
          hasVerifiedNFLSchedule(currentNFLWeek, currentSchedule)
          ? "ready"
          : "attention";
      }

    } else if ($("refreshScores")?.disabled) {
      rosterStatus = "Loading Weekly Rosters...";

    } else {
      const available =
        validWeek &&
        scoreWeek === week &&
        weeklyData instanceof Map
          ? currentAvailable.filter(item => {
              const match = weeklyData.get(
                String(item.league.league_id)
              );

              return (
                match &&
                Array.isArray(match.players) &&
                Array.isArray(match.starters)
              );
            }).length
          : 0;

      if (!available) {
        rosterStatus = "Weekly Rosters Unavailable";

      } else if (available < expected) {
        rosterStatus = "Weekly Rosters Partially Loaded";

      } else {
        rosterStatus = "Weekly Rosters Loaded";
      }

      summaryState = "attention";
    }
  }

  summary.textContent =
    `${weekLabel} · ${rosterStatus}`;

  summary.classList.toggle(
    "weekly-data-summary-ready",
    summaryState === "ready"
  );

  summary.classList.toggle(
    "weekly-data-summary-attention",
    summaryState === "attention"
  );

  const accountSummary = $(
    "accountWeeklyFantasyDataSummary"
  );

  if (accountSummary) {
    accountSummary.textContent =
      summary.textContent;

    accountSummary.classList.toggle(
      "weekly-data-summary-ready",
      summaryState === "ready"
    );

    accountSummary.classList.toggle(
      "weekly-data-summary-attention",
      summaryState === "attention"
    );
  }

  const scoreLabel = validWeek
    ? `Week ${week}`
    : "the selected week";

  note.textContent = current
    ? "Shows your latest loaded roster assignments " +
      `with fantasy scores from ${scoreLabel}. ` +
      "Recommended for everyday lineup management. " +
      "To update current rosters, tap your name at the top and reload."
    : "Shows roster membership and starting lineups " +
      `recorded by Sleeper for ${scoreLabel}. ` +
      "Use this view to review weekly roster assignments. " +
      "Injury designations remain current. " +
      "Historical IR and Taxi assignments are unavailable.";
}



function renderNFLWeekSelection() {
  const indicator = $("nflCurrentWeekIndicator");
  const mode = $("nflWeekSelectionMode");
  const returnButton = $("returnToCurrentWeek");

  if (!indicator || !mode || !returnButton) {
    return;
  }

  const resolvedWeek = resolveDefaultNFLWeek(
    currentNFLWeek,
    currentSchedule
  );

  const selectedWeek = Number(
    $("gameWeek").value
  );

  indicator.textContent =
    resolvedWeek !== null
      ? seasonRunning() ? `Current: Week ${resolvedWeek}` : `Last week of ${SEASON}: Week ${resolvedWeek}`
      : "Current week unverified";

  mode.classList.toggle(
    "manual",
    manualWeekSelection
  );

  mode.classList.toggle(
    "unavailable",
    resolvedWeek === null
  );

    if (manualWeekSelection) {
    mode.textContent =
      "Viewing a manually selected week";
  } else if (resolvedWeek === null) {
    mode.textContent =
      "Current NFL week could not be verified";
  } else if (selectedWeek !== resolvedWeek) {
    mode.textContent =
      "Keeping the previously selected week";
  } else {
    mode.textContent = seasonRunning()
      ? "Automatically follows the current NFL week"
      : `Follows the NFL week again in ${Number(SEASON) + 1}`;
  }

    returnButton.hidden = !manualWeekSelection;
  returnButton.disabled = resolvedWeek === null;

  renderWeeklyFantasyData();
}



function syncDefaultNFLWeek(
  { allowBackward = false } = {}
) {
  if (manualWeekSelection) return false;

  const resolvedWeek = resolveDefaultNFLWeek(
    currentNFLWeek,
    currentSchedule
  );

  if (resolvedWeek === null) return false;

  const selector = $("gameWeek");

  if (!selector) return false;

  const previousWeek = Number(selector.value);

  if (
    !allowBackward &&
    hasSelectedNFLWeek() &&
    resolvedWeek < previousWeek
  ) {
    return false;
  }

  const nextWeek = String(resolvedWeek);

  if (selector.value === nextWeek) {
    return false;
  }

  selector.value = nextWeek;

  return selector.value === nextWeek;
}




function hasSelectedNFLWeek() {
  const value = $("gameWeek")?.value;
  const week = Number(value);

  return (
    !!value &&
    Number.isInteger(week) &&
    week >= 1 &&
    week <= 18
  );
}


async function loadSelectedSchedule(version) {
  if (!hasSelectedNFLWeek()) {
    text(
      "scheduleStatus",
      "Select an NFL week to load the schedule."
    );
    return;
  }

  const week = Number($("gameWeek").value);


  selectedSchedule = new Map();
  selectedScheduleWeek = null;

  text("scheduleStatus",
    `Loading Week ${week} schedule...`
  );

  try {
    const games = await fetchSchedule(week);

    if (version !== historyVersion) return;

    selectedSchedule = games;
    selectedScheduleWeek = week;

        text("scheduleStatus",
      `Week ${week}: ${games.size/2} NFL games retrieved.` +
      (games.statusLagCount ? " Weekly scores used for delayed season game status." : "")
    );
  } catch(error) {
    if (version !== historyVersion) return;

    text("scheduleStatus",
      `Schedule unavailable: ${error.message}`
    );
  }

  renderDashboard();
}

function weeklyMatchup(leagueId) {
  return weeklyData.get(String(leagueId)) || null;
}

function scoreForPlayer(leagueId,id) {
  if (
    scoreWeek !== Number($("gameWeek").value)
  ) return null;

  const scores =
    weeklyMatchup(leagueId)?.players_points;

  if (
    !scores ||
    !Object.prototype.hasOwnProperty.call(
      scores,String(id)
    )
  ) return null;

  const value = scores[String(id)];

  if (value == null || value === "") return null;

  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function loadScores(version) {
  if (!loadedUsername) return;

  if (!hasSelectedNFLWeek()) {
    text(
      "scoreStatus",
      "Select an NFL week to load scores."
    );
    return;
  }


  const account = accountVersion;
  const week = Number($("gameWeek").value);

  const items = leagueData.filter(
    x => !x.failed && x.myRoster
  );

    weeklyData = new Map();
  weeklyDataFailures = new Map();
  scoreWeek = null;

  $("refreshScores").disabled = true;

    text("scoreStatus",
    `Retrieving Week ${week} fantasy scores and weekly rosters...`
  );

  text("scoreUpdated",
    "Fantasy data retrieval in progress."
  );

  renderWeeklyFantasyData();

  try {
    const results = await Promise.allSettled(
      items.map(async item => {
        // A renewed league's weeks were played in the league before it.
        const played = seasonItem(item);
        if (!played) throw new Error("Weekly roster unavailable");
        const rows = await getData(
          `${API}/league/${played.league.league_id}` +
          `/matchups/${week}`
        );

        if (!Array.isArray(rows)) {
          throw new Error("Invalid matchups");
        }

        const match = rows.find(r =>
          String(r.roster_id) ===
          String(item.myRoster.roster_id)
        );

        if (
          !match ||
          !Array.isArray(match.players) ||
          !Array.isArray(match.starters)
        ) {
          throw new Error("Weekly roster unavailable");
        }

        return [
          String(item.league.league_id),
          match
        ];
      })
    );

    if (
      version !== historyVersion ||
      account !== accountVersion
    ) return;

        const next = new Map();
    const failures = new Map();

    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        next.set(...result.value);
      } else {
        const item = items[index];

        const reason =
          result.reason?.message || "";

        const description =
          reason === "Weekly roster unavailable"
            ? "Weekly roster record unavailable."
            : reason === "Invalid matchups"
              ? "Invalid weekly matchup response."
              : "Weekly data request failed.";

        failures.set(
          String(item.league.league_id),
          description
        );
      }
    });

    weeklyData = next;
    weeklyDataFailures = failures;
    scoreWeek = week;
    // Fresh scores, fresh points on the Players tab; finished weeks do not change.
    if (playersWeek.week === week && week > lastCompletedNFLWeek()) loadPlayersWeek(week,true);

        const missing = items.length - next.size;

    text("scoreStatus",
      `Week ${week}: ${next.size} of ` +
      `${items.length} weekly league records available.` +
      (
        missing > 0
          ? ` ${missing} unavailable.`
          : ""
      )
    );

    text("scoreUpdated",
      next.size > 0
        ? "Fantasy data last retrieved: " +
          new Date().toLocaleString()
        : "No usable fantasy data retrieved."
    );

  } catch(error) {
    if (version === historyVersion) {
      text("scoreStatus",error.message);
    }
  } finally {
    if (version === historyVersion) {
      $("refreshScores").disabled = false;
      renderDashboard();
    }
  }
}

function refreshHistoricalData() {
  const version = ++historyVersion;

  return Promise.all([
    loadSelectedSchedule(version),
    loadScores(version)
  ]);
}

// ----------------------------------
// LEAGUE RANKINGS
// ----------------------------------

function scoreSetting(settings,field) {
  if (!settings || settings[field] == null) {
    return null;
  }

  const whole = Number(settings[field]);
  const decimal = Number(
    settings[field+"_decimal"] || 0
  );

  return Number.isFinite(whole) &&
    Number.isFinite(decimal)
    ? whole + decimal/100
    : null;
}

function leagueRanks(item) {
  const played = seasonItem(item);
  if (!played) return {record:"",standing:null,pf:null,maxPf:null};
  if (played !== item) return leagueRanks(played);
  const rosters = item.rosters || [];
  const settings = item.myRoster?.settings || {};
  const id = String(item.myRoster?.roster_id || "");

  const wins = Number(settings.wins || 0);
  const losses = Number(settings.losses || 0);
  const ties = Number(settings.ties || 0);

  const record = `${wins}-${losses}` +
    (ties ? `-${ties}` : "");

  function rank(field,ascending) {
    const mine = scoreSetting(settings,field);

    if (
      mine == null ||
      rosters.some(r =>
        scoreSetting(r.settings,field) == null
      )
    ) return null;

    return 1 + rosters.filter(r => {
      const value = scoreSetting(r.settings,field);
      return ascending ? value < mine : value > mine;
    }).length;
  }

  const standings = [...rosters].sort((a,b) => {
    const x = a.settings || {};
    const y = b.settings || {};

    const wx = Number(x.wins || 0) +
      Number(x.ties || 0)/2;

    const wy = Number(y.wins || 0) +
      Number(y.ties || 0)/2;

    return wy-wx ||
      (scoreSetting(y,"fpts") || 0) -
      (scoreSetting(x,"fpts") || 0);
  });

  const standing = standings.findIndex(r =>
    String(r.roster_id) === id
  ) + 1;

  return {
    record,
    standing:standing || null,
    pf:rank("fpts",false),
    maxPf:rank("ppts",true)
  };
}

function leaguePriorityData(item) {
  const source = seasonItem(item);
  if (source && source !== item) return {...leaguePriorityData(source),activeChopped:false};
  const settings = item?.myRoster?.settings || {};
  const validCount = value => value != null && value !== "" &&
    Number.isInteger(Number(value)) && Number(value) >= 0;
  const validRoster = roster => {
    const record = roster?.settings || {};
    return validCount(record.wins) && validCount(record.losses) &&
      validCount(record.ties ?? 0);
  };
  const rosters = Array.isArray(item?.rosters) ? item.rosters : [];
  const completeStandings = rosters.length > 0 && rosters.every(validRoster) &&
    rosters.some(roster => String(roster.roster_id) === String(item?.myRoster?.roster_id));
  const played = Number(settings.wins) + Number(settings.losses) + Number(settings.ties || 0);
  const validMine = validRoster({settings});
  const winPercentage = validMine && played > 0
    ? (Number(settings.wins) + Number(settings.ties || 0) / 2) / played
    : null;
  return {
    // Match the application's authoritative elimination rule: a Chopped
    // roster is active unless Sleeper explicitly marks it eliminated.
    activeChopped:leagueType(item?.league || {}) === "Chopped" &&
      !isEliminatedChoppedRoster(item),
    place:completeStandings ? leagueRanks(item).standing : null,
    winPercentage
  };
}

// Lineup Suggestions only: once a league's playoffs have begun, leagues still
// playing for a title rank above consolation, toilet bowl and finished leagues.
// Leagues whose status is not playoff-based (regular season, unknown, Chopped,
// unavailable) share the middle tier, so missing bracket data never demotes one.
function playoffSortTier(row) {
  switch (row?.status) {
    case "championship":
    case "bye":
      return 0;
    case "consolation":
      return /toilet/i.test(row.bracketName || row.shortLabel || "") ? 3 : 2;
    case "eliminated":
      return 4;
    default:
      return 1;
  }
}

function sortSuggestionCardsByLeaguePriority(cards) {
  return cards
    .map(card => ({
      card,
      data:leaguePriorityData(card.item),
      tier:playoffSortTier(playoffStatus(card.item))
    }))
    .sort((a, b) =>
      Number(b.data.activeChopped) - Number(a.data.activeChopped) ||
      a.tier - b.tier ||
      globalThis.NFL_PlayerExposure.compareLeaguePriority(a.data,b.data)
    )
    .map(entry => entry.card);
}

function lineupSuggestionSummaryRows(counts) {
  return [
    ["Alert",counts.availability,"red","availability"],
    ["Points",counts.points,"green","points"],
    ["Flex",counts.flex,"purple","flex"],
    ["Review",counts.questionable,"orange","questionable"]
  ];
}

// Compares the gain as shown, so a card reading +1.5 is never a small gain.
function isSmallGain(suggestion) {
  return suggestion.type === "points" &&
    Number.isFinite(suggestion.projectedGain) &&
    Number(formatPoints(suggestion.projectedGain)) < CLEAR_GAIN;
}

// The dot colors for one category: small gains come after the other points.
function suggestionDotColors(count, color, type, smallGains) {
  return Array.from({length:count},(_,index) =>
    type === "points" && index >= count - smallGains ? "small-gain" : color
  );
}

function smallGainNote(count) {
  return count ? ` (${count} small ${count === 1 ? "gain" : "gains"})` : "";
}

// One 5px dot per suggestion in the collapsed section header, in the same
// category colors and order as the league card dots. Hidden when there are no
// suggestions (and by CSS while the section is open).
function renderSectionSuggestionDots(id, suggestions = []) {
  const host = $(id);
  if (!host) return;
  host.replaceChildren();
  const counts = {availability:0,points:0,flex:0,questionable:0};
  for (const suggestion of suggestions) {
    if (Object.prototype.hasOwnProperty.call(counts,suggestion.type)) counts[suggestion.type]++;
  }
  const rows = lineupSuggestionSummaryRows(counts);
  const total = rows.reduce((sum,row) => sum + row[1],0);
  host.hidden = total === 0;
  if (!total) {
    host.removeAttribute("aria-label");
    return;
  }
  const words = {availability:"alerts",points:"points",flex:"flex",questionable:"review"};
  const smallGains = suggestions.filter(isSmallGain).length;
  for (const [,count,color,type] of rows) {
    for (const dotColor of suggestionDotColors(count,color,type,smallGains)) {
      append(host,"span","",`section-suggestion-dot ${dotColor}`);
    }
  }
  host.setAttribute(
    "aria-label",
    `${total} ${total === 1 ? "suggestion" : "suggestions"}: ` +
      rows.filter(row => row[1] > 0)
        .map(row => `${row[1]} ${words[row[3]]}` +
          (row[3] === "points" ? smallGainNote(smallGains) : "")).join(", ")
  );
}

// ----------------------------------
// PORTFOLIO SUMMARY
// ----------------------------------

function updatePortfolioLoadedTime() {
  text("portfolioRefreshTime",
    portfolioLastLoaded
      ? "Last loaded: " +
        portfolioLastLoaded.toLocaleString(undefined,{
          month:"short",
          day:"numeric",
          hour:"numeric",
          minute:"2-digit"
        })
      : "Not loaded yet"
  );
}

function renderPortfolioHealth(ranked) {
  const indicator = $("portfolioHealthIndicator");
  const track = $("portfolioHealthTrack");

  track.replaceChildren();
  indicator.hidden = true;

  const places = ranked
    .map(league => league.place)
    .filter(place =>
      Number.isInteger(place) && place >= 1
    );

  if (!places.length) {
    indicator.setAttribute(
      "aria-label",
      "No estimated league standings available"
    );
    return;
  }

  const groups = Array.from(
    {length:12},
    () => []
  );

  for (const place of places) {
    groups[Math.min(place,12)-1].push(place);
  }

  for (const [index, group] of groups.entries()) {
    const rankGroup = document.createElement("span");
    rankGroup.className = "portfolio-health-rank";

    const dots = append(rankGroup,"span","","portfolio-health-dots");
    for (const place of group) {
      const dot = document.createElement("span");

      dot.className =
        `portfolio-health-dot ${portfolioRankColor(place)}`;

      dots.appendChild(dot);
    }

    append(rankGroup,"span",index === 11 ? "12+" : String(index+1),"portfolio-health-label");
    track.appendChild(rankGroup);
  }

  const distribution = groups
    .map((group,index) => {
      if (!group.length) return "";

      const label = index === 11
        ? "12th place or lower"
        : `${ordinal(index+1)} place`;

      return `${label}: ${group.length}`;
    })
    .filter(Boolean)
    .join(", ");

  indicator.setAttribute(
    "aria-label",
    `${seasonRunning() ? "Estimated standings" : `Ranks for ${NEXT_SEASON}`} for ${places.length} ranked teams. ${distribution}.`
  );

  indicator.hidden = false;
}

function comparePortfolioPlace(a, b) {
  return (a.place ?? Infinity) - (b.place ?? Infinity) ||
    (a.pf ?? Infinity) - (b.pf ?? Infinity) ||
    a.name.localeCompare(b.name);
}

// True only when the bracket shows the title is out of reach (or the season is
// over). An unknown bracket never moves a league down.
function portfolioTitleGone(item) {
  const status = playoffStatus(item);
  return ["championship","consolation","eliminated"].includes(status?.status) && !status.titleAlive;
}

// Best Team Outlook score first, leagues without one last. Until every score
// is in, the order stays by place, so rows move once and not one by one.
function sortPortfolioDynasties(rows) {
  const scores = new Map(rows.map(row => [row,outlookRowScore(row.item)]));
  if ([...scores.values()].includes(undefined)) return [...rows].sort(comparePortfolioPlace);
  return [...rows].sort((a,b) =>
    (scores.get(b) ?? -1) - (scores.get(a) ?? -1) || comparePortfolioPlace(a,b));
}

// Puts the Dynasty rows on screen in score order once the scores are in. The
// league being read or focused stays where it is on the screen.
function reorderPortfolioDynasties() {
  const container = $("portfolioStandings");
  const rows = [...container.querySelectorAll("[data-portfolio-league]")].map(row => {
    const item = leagueData.find(entry => String(entry?.league?.league_id) === row.dataset.portfolioLeague);
    if (!item || leagueType(item.league) !== "Dynasty") return null;
    const ranks = leagueRanks(item);
    return {row,item,name:item.league.name || "Unnamed league",place:ranks.standing,pf:ranks.pf};
  }).filter(Boolean);
  const sorted = sortPortfolioDynasties(rows);
  if (sorted.every((entry,index) => entry === rows[index])) return;

  const focused = container.contains(document.activeElement) ? document.activeElement : null;
  const keep = focused || container.querySelector('[data-portfolio-league][aria-expanded="true"]');
  const top = keep?.getBoundingClientRect().top;
  const detailOf = row => $(`portfolio-detail-${row.dataset.portfolioLeague}`);
  const last = rows.at(-1).row;
  const end = (detailOf(last) || last).nextSibling;
  for (const {row} of sorted) {
    const detail = detailOf(row);
    container.insertBefore(row,end);
    if (detail) container.insertBefore(detail,end);
  }
  focused?.focus({preventScroll:true});
  if (keep) keep.closest(".tab-panel")?.scrollBy({top:keep.getBoundingClientRect().top - top,behavior:"instant"});
}

function renderPortfolioStandings(items) {
  const container = $("portfolioStandings");
  container.replaceChildren();

  // CHOPPED-ROWS.1: Chopped leagues are not ranked by Place/PF/Max. Leagues
  // you are still alive in sit at the top (fewest teams left first); leagues
  // you were chopped from (or won) sit at the bottom by final place.
  // An eliminated Chopped team has no players, so "Hide empty leagues"
  // would drop it; the list keeps it so its final place still shows.
  const eliminatedEmpty = leagueData.filter(item =>
    item.empty && !items.includes(item) &&
    isEliminatedChoppedRoster(item) &&
    leagueFilterIncludes(item) &&
    playoffFilterIncludes(item));
  const chopped = [...items, ...eliminatedEmpty]
    .filter(item => item.myRoster && leagueType(item.league) === "Chopped")
    .map(item => ({
      id:String(item.league.league_id),
      item,
      name:item.league.name || "Unnamed league",
      chop:globalThis.SCCPortfolioHistory?.choppedStanding(item.rosters,item.myRoster.roster_id) ?? null
    }));
  const choppedFinished = row => row.chop?.status === "out" || row.chop?.status === "won";
  const running = seasonRunning(), closed = row => rosterExpired(row.item);
  const choppedAlive = chopped.filter(row => !choppedFinished(row) && !closed(row))
    .sort((a,b) =>
      (a.chop?.teamsLeft ?? Infinity) - (b.chop?.teamsLeft ?? Infinity) ||
      a.name.localeCompare(b.name));
  const choppedOut = chopped.filter(row => choppedFinished(row) && !closed(row))
    .sort((a,b) => a.chop.place - b.chop.place || a.name.localeCompare(b.name));

  const ranked = items
    .filter(item =>
      item.myRoster && !rosterExpired(item) &&
      leagueType(item.league) !== "Chopped"
    )
    .map(item => {
      const ranks = leagueRanks(item);
      const dynasty =
        leagueType(item.league) === "Dynasty";

      return {
        id:String(item.league.league_id),
        item,
        name:item.league.name || "Unnamed league",
        place:ranks.standing,
        pf:ranks.pf,
        maxPf:dynasty ? ranks.maxPf : null
      };
    })
    .sort(comparePortfolioPlace);

  // PORTFOLIO-SORT.1: alive Chopped leagues, then Redraft and Keeper leagues
  // still in the title race, Dynasty leagues by score, and the finished ones.
  const dynasties = sortPortfolioDynasties(
    ranked.filter(row => leagueType(row.item.league) === "Dynasty"));
  const seasonal = ranked.filter(row => leagueType(row.item.league) !== "Dynasty");
  const titleRace = seasonal.filter(row => !portfolioTitleGone(row.item));
  const titleGone = seasonal.filter(row => portfolioTitleGone(row.item));

  // Finished redraft and Chopped leagues, best finish first, in a closed group.
  const finished = [...items, ...eliminatedEmpty].filter(item => item.myRoster && rosterExpired(item))
    .map(item => ({
      id:String(item.league.league_id), item, name:item.league.name || "Unnamed league",
      chop:chopped.find(row => row.item === item)?.chop, result:portfolioCurrentSeason(item)
    }))
    .sort((a,b) => (a.result?.place ?? Infinity) - (b.result?.place ?? Infinity) || a.name.localeCompare(b.name));

  if (running) renderPortfolioHealth(ranked);
  else renderPortfolioPlaces();
  renderPortfolioNote();

  const header = append(
    container,"div","","portfolio-standing-row"
  );
  // TEAM-OUTLOOK.1: the Score column is there only with dynasty leagues.
  const scores = ranked.some(league => leagueType(league.item.league) === "Dynasty");
  container.classList.toggle("has-scores",scores);
  container.classList.toggle("is-offseason",!running);

  for (const [label,title] of [
    ["League",""],
    ...(running ? [
      ["Place*","Estimated place"],
      ["PF","Points for rank"],
      ["Max","Reverse Max PF rank (Dynasty leagues)"]
    ] : [[`${NEXT_SEASON}*`,`Rank for the ${NEXT_SEASON} season (Dynasty leagues)`]]),
    ...(scores ? [["Score","Team Outlook score, 0 to 100 (Dynasty leagues)"]] : [])
  ]) {
    const cell = append(
      header,"span",label,
      "portfolio-standing-header"
    );
    if (title) cell.title = title;
  }

  header.firstChild.classList.add("portfolio-standing-header-league");

  const addRow = (container,league) => {
    const expanded = portfolioExpanded.has(league.id);
    const detailId = `portfolio-detail-${league.id}`;
    const row = append(
      container,"button","","portfolio-standing-row portfolio-standing-toggle"
    );
    row.type = "button";
    row.dataset.portfolioLeague = league.id;
    row.setAttribute("aria-expanded",String(expanded));
    row.setAttribute("aria-controls",detailId);
    row.addEventListener("click", () => togglePortfolioLeague(league.id));

    const shortName = portfolioShortName(league.name,leagueType(league.item.league));
    const name = append(row,"span",shortName,"portfolio-standing-name");
    // TITLE-GAMES.1: no record or trophy in this row, so here the game for 1st
    // or 3rd takes the place of the league type (owner, 2026-12-29).
    const game = leagueGame(league.item);
    if (game) name.insertAdjacentHTML("afterbegin",globalThis.NFL_PlayerExposure.stakeGlyph(game,false));
    else prependLeagueTypeIcon(name,league.id);
    if (shortName !== league.name) name.title = league.name;
    const isChoppedRow = leagueType(league.item.league) === "Chopped";
    row.setAttribute("aria-label",`${league.name}. ${game ? `${globalThis.NFL_PlayerExposure.STAKES[game][0]}. ` : ""}${isChoppedRow
      ? portfolioChoppedSummary(league.chop)
      : closed(league) ? portfolioFinishText(league.result)
      : running ? portfolioRankSummary(league) : portfolioOffseasonText(league.item)}`);

    if (closed(league)) {
      const place = league.result?.place;
      append(row,"span",portfolioFinishText(league.result),`portfolio-finish ${portfolioRankColor(place)}`);
    } else if (!running) {
      const alive = isChoppedRow && league.chop?.status === "alive";
      const cell = append(row,"span","",`portfolio-standing-place${alive ? " portfolio-chopped-left" : ""}`);
      if (leagueType(league.item.league) === "Dynasty") cell.dataset.outlookRank = "";
      append(cell,"span",alive ? `${league.chop.teamsLeft} teams` : leagueType(league.item.league) === "Dynasty" ? "…" : "—","portfolio-rank-empty");
    } else if (isChoppedRow) {
      row.classList.add("portfolio-standing-chopped");
      renderPortfolioChoppedCells(row,league.chop);
    } else for (const rank of [
      league.place,
      league.pf,
      league.maxPf
    ]) {
      const cell = append(
        row,"span","",
        `portfolio-standing-place ${portfolioRankColor(rank)}`
      );
      append(
        cell,"span",Number.isInteger(rank) && rank > 0 ? String(rank) : "—",
        Number.isInteger(rank) && rank > 0 ? "portfolio-rank-chip" : "portfolio-rank-empty"
      );
    }
    if (scores && !closed(league) && !(isChoppedRow && league.chop?.status === "alive")) appendOutlookScore(row,league.item);

    if (expanded) {
      const detail = append(container,"div","","portfolio-league-detail");
      detail.id = detailId;
      renderPortfolioLeagueDetail(detail, league.item);
    }
  };
  // Outside the season there is no title race: the leagues with a rank come first.
  for (const league of running ? [...choppedAlive, ...titleRace, ...dynasties, ...titleGone, ...choppedOut]
    : [...dynasties, ...seasonal, ...choppedAlive, ...choppedOut]) addRow(container,league);
  if (finished.length) {
    const group = append(container,"details","","portfolio-finished");
    group.open = portfolioFinishedOpen;
    group.addEventListener("toggle",() => { portfolioFinishedOpen = group.open; });
    append(group,"summary",`Finished ${SEASON} leagues (${finished.length})`);
    for (const league of finished) addRow(group,league);
  }

  paintCommissionerDots();
  void loadPortfolioCommissioners();
  void fillOutlookScores();
  globalThis.renderTradeSuggestions?.();
  globalThis.renderTradeTargets?.();
  globalThis.renderBestDeals?.();
  globalThis.renderTitleProfile?.();
  globalThis.renderTradeRecord?.();
  renderTrophyCase();
  renderAllPicks();
  if (!ranked.length && !chopped.length) {
    append(
      container,"p",
      "No league standings available.",
      "status"
    );
  }
}

// COMPACT-ROWS.1 / UX.1: the league type glyph already says the type, so
// "Dynasty League", "Dynasty" and "Best Ball" are dropped from league names
// in every list, for every league type (type is kept for older callers).
// The full name shows in the open panel, the row's label and the tooltip.
function portfolioShortName(name, type) {
  return shortLeagueName(name);
}

function shortLeagueName(name) {
  const full = String(name ?? "");
  const icons = globalThis.SCCLeagueTypeIcons;
  return icons?.shortLeagueName ? icons.shortLeagueName(full) : full;
}

// UX.1: a league name on one line, cut with "…" when it does not fit; the
// full name is the tooltip.
function appendLeagueNameLabel(host, fullName, tag = "span", className = "") {
  const full = String(fullName ?? "");
  const short = shortLeagueName(full);
  const label = append(host,tag,short,`league-name-clip${className ? " " + className : ""}`);
  label.title = full;
  return label;
}

function portfolioChoppedPlace(chop) {
  if (!chop?.place) return "—";
  return chop.tied ? `T${chop.place}` : String(chop.place);
}

function portfolioChoppedSummary(chop) {
  if (!chop) return "Chopped league, standing unknown";
  if (chop.status === "alive") return `Chopped league, still alive, ${chop.teamsLeft} teams left`;
  if (chop.status === "won") return "Chopped league, finished 1st";
  return chop.tied
    ? `Chopped league, chopped in week ${chop.week}, tied ${ordinal(chop.place)} to ${ordinal(chop.placeTo)}`
    : `Chopped league, chopped in week ${chop.week}, finished ${ordinal(chop.place)}`;
}

// Alive: "N teams left" across the Place/PF/Max columns (no place yet).
// Finished: final place chip, then a dash for PF and Max.
function renderPortfolioChoppedCells(row, chop) {
  if (chop?.status === "alive") {
    append(row,"span",`${chop.teamsLeft} teams left`,"portfolio-chopped-left");
    return;
  }
  const finished = chop?.status === "out" || chop?.status === "won";
  for (let index = 0; index < 3; index++) {
    const cell = append(row,"span","",
      `portfolio-standing-place ${index === 0 && finished ? portfolioRankColor(chop.place) : ""}`);
    if (index === 0 && finished) append(cell,"span",portfolioChoppedPlace(chop),"portfolio-rank-chip");
    else append(cell,"span","—","portfolio-rank-empty");
  }
}

// The dots in the section's header, once the season is over: ranks for the next.
function renderPortfolioPlaces() {
  if (seasonRunning()) return;
  renderPortfolioHealth(selectedLeagues().filter(item => item.myRoster).map(item => ({place:outlookRowRank(item)})));
}

function portfolioFinishText(result) {
  return result?.place ? `${ordinal(result.place)} of ${result.teams}` : "Finished";
}

function portfolioOffseasonText(item) {
  if (leagueAhead(item.league)) return `Renewed for ${item.league.season}`;
  return item.league.status === "complete" ? `Not renewed for ${NEXT_SEASON} yet` : `Not finished for ${SEASON} yet`;
}

let portfolioFinishedOpen = false;
function renderPortfolioNote() {
  const running = seasonRunning();
  $("portfolioNoteSeason").hidden = !running;
  const note = $("portfolioNoteOffseason");
  note.hidden = running;
  note.textContent = running ? "" : `Tap a league to see your roster and franchise history. *${NEXT_SEASON} ranks your team for the next season, ` +
    `and Score rates it from 0 to 100, both with everyone healthy. PF and Max are back when games are played.`;
}

function portfolioRankSummary(league) {
  const parts = [`Place ${ordinal(league.place)}`, `PF ${ordinal(league.pf)}`];
  if (league.maxPf != null) parts.push(`Reverse Max PF ${ordinal(league.maxPf)}`);
  return parts.join(", ");
}

$("portfolioSection").addEventListener("toggle", () => {
  if (!$("portfolioSection").open) return;
  void loadPortfolioCommissioners();
  void fillOutlookScores();
});

// ----------------------------------
// PORTFOLIO LEAGUE DETAIL (PORTFOLIO.1)
// ----------------------------------

function togglePortfolioLeague(id) {
  if (portfolioExpanded.has(id)) portfolioExpanded.delete(id);
  else portfolioExpanded.add(id);
  const container = $("portfolioStandings");
  const row = container.querySelector(`[data-portfolio-league="${CSS.escape(id)}"]`);
  const existing = $(`portfolio-detail-${id}`);
  if (!row) return;
  const expanded = portfolioExpanded.has(id);
  row.setAttribute("aria-expanded",String(expanded));
  if (!expanded) { existing?.remove(); return; }
  const item = leagueData.find(entry => String(entry?.league?.league_id) === id);
  if (!item || existing) return;
  const detail = document.createElement("div");
  detail.className = "portfolio-league-detail";
  detail.id = `portfolio-detail-${id}`;
  row.after(detail);
  renderPortfolioLeagueDetail(detail, item);
  paintCommissionerDots();
}

// LEAGUE-LOGO.1: the league's picture on Sleeper. Decorative, because the name is in
// the row above; a league without one, or one that does not load, shows nothing.
function appendLeagueLogo(head, league) {
  if (!/^\w+$/.test(league.avatar || "")) return;
  const logo = append(head,"img","","portfolio-league-logo");
  logo.alt = "";
  // Size and place here too: right after an update a browser can still have the old portfolio.css.
  logo.width = logo.height = 62;
  logo.style.cssText = "float:right;margin-left:auto;order:1";
  logo.addEventListener("error",() => logo.remove());
  logo.src = `https://sleepercdn.com/avatars/${league.avatar}`;
}

function renderPortfolioLeagueDetail(host, item) {
  host.replaceChildren();
  const id = String(item.league.league_id);
  const head = append(host,"div","","portfolio-league-head");
  appendLeagueLogo(head, item.league);
  const fullName = item.league.name || "Unnamed league";
  if (portfolioShortName(fullName,leagueType(item.league)) !== fullName) {
    append(head,"span",fullName,"portfolio-league-fullname");
  }
  head.dataset.commissionerLeague = id;
  if (leagueType(item.league) === "Chopped") {
    // CHOPPED-ROWS.1: no franchise history; an eliminated team has no roster.
    const chop = globalThis.SCCPortfolioHistory?.choppedStanding(item.rosters,item.myRoster?.roster_id);
    if (chop?.status === "out") {
      const place = chop.tied
        ? `You share ${ordinal(chop.place)} to ${ordinal(chop.placeTo)} of ${chop.total}: ${chop.placeTo - chop.place + 1} teams were chopped that week.`
        : `You finished ${ordinal(chop.place)} of ${chop.total}.`;
      append(host,"p",`Chopped in week ${chop.week}. ${place}`,"portfolio-chopped-note");
      return;
    }
    if (chop?.status === "won") append(host,"p",`Last team standing of ${chop.total}.`,"portfolio-chopped-note");
    renderPortfolioRoster(append(host,"section","","portfolio-roster"), item);
    return;
  }
  appendTeamOutlook(host, item);
  appendSeasonForecast(host, item);
  renderPortfolioRoster(append(host,"section","","portfolio-roster"), item);
  const history = append(host,"section","","portfolio-history");
  history.dataset.portfolioHistory = String(item.league.league_id);
  renderPortfolioHistory(history, item);
  void loadPortfolioHistory(item);
}

function portfolioRosterPlayers(item) {
  const roster = item?.myRoster || {};
  const reserve = new Set((roster.reserve || []).map(String));
  const taxi = new Set((roster.taxi || []).map(String));
  return (roster.players || []).map(String).filter(id => id && id !== "0").map(id => {
    const info = playerInfo(id);
    const position = globalThis.SCCPlayerRankings.listPosition(info);
    const rank = seasonPprRanks.get(id);
    const ranked = rank && rank.position === position;
    // playerAge returns null when unknown; Number(null) would read as 0.
    const age = info.age == null ? NaN : Number(info.age);
    return {
      id,
      name:info.name,
      position,
      team:info.team,
      age:Number.isFinite(age) ? Math.floor(age) : null,
      rank:ranked ? rank.value : null,
      ppg:ranked && Number.isFinite(rank.ppg) ? rank.ppg : null,
      tag:reserve.has(id) ? "IR" : taxi.has(id) ? "Taxi" : ""
    };
  });
}

// DRAFT-COST.1: redraft and keeper rosters show what each player cost in this
// season's draft. Two requests, the first time such a league is opened.
function portfolioDraft(host, item) {
  const id = String(item?.league?.draft_id ?? "");
  if (!id || !["Redraft","Keeper"].includes(leagueType(item.league))) return null;
  let entry = portfolioDraftCache.get(id);
  if (!entry) {
    const cache = portfolioDraftCache, base = `${API}/draft/${encodeURIComponent(id)}`;
    entry = {status:"loading"};
    cache.set(id, entry);
    entry.promise = Promise.all([getData(base), getData(`${base}/picks`)]).then(([draft, picks]) => {
      if (!draft || !Array.isArray(picks)) throw new Error("Draft unavailable");
      entry.costs = globalThis.SCCPortfolioPicks.draftCosts(draft, picks);
      entry.status = "ready";
    }).catch(() => {
      entry.status = "failed";
      // Opening the league again tries again.
      cache.delete(id);
    });
  }
  if (entry.status === "loading") {
    void entry.promise.then(() => {
      if (!host.isConnected) return;
      host.replaceChildren();
      renderPortfolioRoster(host, item, entry);
    });
  }
  return entry;
}

// ROSTER-SORT.1: dynasty rosters are sorted by this season's rank or by market rank.
// One choice for all of them, kept in this browser.
const ROSTER_SORT_KEY = "scc_roster_sort_v1";
const rosterSort = () => savedChoice(ROSTER_SORT_KEY,value => ["rank","market"].includes(value),"rank");

function chooseRosterSort(host, by) {
  if (by === rosterSort()) return;
  saveChoice(ROSTER_SORT_KEY,by);
  trackEvent("sort_portfolio_roster",{sort_by:by});
  for (const roster of $("portfolioStandings").querySelectorAll(".portfolio-roster-market")) {
    const id = roster.closest('[id^="portfolio-detail-"]')?.id.slice("portfolio-detail-".length);
    const item = leagueData.find(entry => String(entry.league.league_id) === id);
    if (!item) continue;
    roster.replaceChildren();
    renderPortfolioRoster(roster,item);
  }
  host.querySelector(`[data-roster-sort="${by}"]`)?.focus({preventScroll:true});
}

function renderPortfolioRoster(host, item, draft = portfolioDraft(host, item)) {
  const players = portfolioRosterPlayers(item);
  const heading = append(host,"div","","portfolio-detail-heading");
  append(heading,"h3","Current roster","portfolio-detail-title");
  append(heading,"span",`${players.length} ${players.length === 1 ? "player" : "players"}`,"portfolio-detail-meta");
  if (!players.length) {
    append(host,"p","No players on this roster.","status");
    return;
  }
  const columns = append(host,"div","","portfolio-player-row portfolio-player-columns");
  // Market values come from dynasty trades, so only dynasty rosters show them.
  const showMarket = leagueType(item?.league || {}) === "Dynasty";
  host.classList.toggle("portfolio-roster-market",showMarket);
  // No column while the league has not drafted this season.
  const showDraft = Boolean(draft && (draft.status === "loading" || draft.costs));
  host.classList.toggle("portfolio-roster-draft",showDraft);
  for (const label of ["",...(showDraft ? ["Draft"] : []),"Age","PPG",SEASON,...(showMarket ? ["Market"] : [])]) {
    const by = showMarket ? {[SEASON]:"rank",Market:"market"}[label] : null, cell = append(columns,"span",by ? "" : label);
    if (!by) { cell.setAttribute("aria-hidden","true"); continue; }
    const button = append(cell,"button",label,"portfolio-sort");
    button.type = "button";
    button.dataset.rosterSort = by;
    button.setAttribute("aria-pressed",String(rosterSort() === by));
    button.setAttribute("aria-label",by === "rank" ? `Sort all dynasty rosters by ${SEASON} rank` : "Sort all dynasty rosters by market rank");
    button.addEventListener("click",() => chooseRosterSort(host,by));
  }
  const market = showMarket ? currentMarket() : null;
  if (showMarket && !marketFiles.values.status) {
    void loadMarketFile("values","./player_market_values.json",globalThis.SCCMarketValues.validValues);
  }
  if (showMarket && marketFiles.values.status === "loading") {
    void marketFiles.values.promise.then(() => {
      if (!host.isConnected) return;
      host.replaceChildren();
      renderPortfolioRoster(host,item);
    });
  }
  for (const player of players) player.market = market?.byId.get(player.id)?.positionRank ?? null;
  // Without market ranks the order stays the season's.
  for (const group of globalThis.SCCPortfolioHistory.rosterGroups(players,market ? rosterSort() : "rank")) {
    const pos = group.position.toLowerCase();
    const block = append(host,"div","","portfolio-position-group");
    const label = append(block,"div","","portfolio-position-heading");
    append(label,"span",group.label,`exposure-position pos-${pos}`);
    append(label,"span",String(group.players.length),"portfolio-detail-meta");
    const list = append(block,"ul","","portfolio-player-list");
    list.setAttribute("aria-label",group.label);
    for (const player of group.players) {
      const row = append(list,"li","","portfolio-player-row");
      const name = append(row,"span","","portfolio-player-name");
      append(name,"span",player.name,"portfolio-player-text");
      appendTeamLogo(name, player.team);
      if (player.tag) append(name,"span",player.tag,"portfolio-player-tag");
      if (showDraft) {
        const cost = draft.costs?.byId.get(player.id);
        const paid = append(row,"span",draft.costs ? cost?.label || "—" : "…","portfolio-player-draft");
        paid.setAttribute("aria-label",!draft.costs ? "Draft cost loading" : !cost ? "Not drafted"
          : !cost.label ? "Draft cost unknown" : `${cost.keeper ? "Kept for" : draft.costs.auction ? "Drafted for" : "Drafted at"} ${cost.label}`);
      }
      const age = append(row,"span",wholeAge(player.age) || "—",
        `portfolio-player-stat ${globalThis.SCCPlayerRankings.ageColor(player.position,player.age)}`.trim());
      age.setAttribute("aria-label",wholeAge(player.age) ? `Age ${wholeAge(player.age)}` : "Age unknown");
      const ppg = append(row,"span",player.ppg == null ? "—" : player.ppg.toFixed(1),"portfolio-player-stat");
      ppg.setAttribute("aria-label",player.ppg == null ? "Points per game unavailable" : `${player.ppg.toFixed(1)} PPR points per game`);
      const rank = append(row,"span",player.rank == null ? "—" : `${group.position}${player.rank}`,`portfolio-player-rank pos-ink-${pos}`);
      rank.setAttribute("aria-label",player.rank == null ? `No ${SEASON} rank` : `${group.position} rank ${player.rank} in ${SEASON}`);
      if (!showMarket) continue;
      const value = market?.byId.get(player.id);
      const priced = append(row,"span",value ? `${group.position}${value.positionRank}` : "—","portfolio-player-market");
      priced.setAttribute("aria-label",value ? `${group.position} market rank ${value.positionRank}`
        : marketFiles.values.status === "failed" ? "Market rank unavailable" : "No market rank");
    }
    if (group.position === "TE") appendPortfolioPicks(host, item);
  }
  if (!host.querySelector(".portfolio-picks")) appendPortfolioPicks(host, item);
  if (seasonRanksStatus.startsWith("PPR ranks unavailable")) {
    append(host,"p","Season ranks and PPG are unavailable right now.","status");
  }
  if (draft?.status === "failed") {
    append(host,"p","Draft results are unavailable right now. Close and open the league to try again.","status");
  } else if (draft?.costs) {
    append(host,"p",draft.costs.auction
      ? "Draft: what he cost in this league's auction, whoever bought him. A dash means he was not drafted."
      : "Draft: round and pick in this league's draft, whoever took him. A dash means he was not drafted.","portfolio-market-note");
  }
  if (showMarket && marketFiles.values.status === "failed") {
    append(host,"p","Market ranks are unavailable right now.","status");
  } else if (market) {
    append(host,"p",`Market: rank by trade value, last ${market.period.days / 7} weeks, superflex TE premium dynasty leagues.`,"portfolio-market-note");
  }
}

// ----------------------------------
// PORTFOLIO DRAFT PICKS (PORTFOLIO.3)
// ----------------------------------

// Rookie picks exist in dynasty leagues only.
function portfolioHasPicks(item) {
  return leagueType(item?.league || {}) === "Dynasty" &&
    Number(item?.league?.settings?.draft_rounds) > 0;
}

function appendPortfolioPicks(host, item) {
  if (!portfolioHasPicks(item)) return;
  const block = append(host,"div","","portfolio-position-group portfolio-picks");
  block.dataset.portfolioPicks = String(item.league.league_id);
  renderPortfolioPicks(block, item);
  void loadPortfolioPicks(item);
}

function loadPortfolioPicks(item) {
  const id = String(item?.league?.league_id ?? "");
  if (!id) return Promise.resolve();
  if (portfolioPicksCache.has(id)) return portfolioPicksCache.get(id).promise;
  const entry = {status:"loading"};
  portfolioPicksCache.set(id, entry);
  entry.promise = fetchPortfolioPicks(item, id, entry);
  return entry.promise;
}

async function fetchPortfolioPicks(item, id, entry) {
  const account = accountVersion;
  const cache = portfolioPicksCache;
  const base = `${API}/league/${encodeURIComponent(id)}`;
  try {
    const [traded, drafts, users] = await Promise.all([
      getData(`${base}/traded_picks`),
      getData(`${base}/drafts`),
      // Names are a nicety: without them the original team number shows.
      getData(`${base}/users`).catch(() => [])
    ]);
    if (account !== accountVersion || cache !== portfolioPicksCache) return;
    if (!Array.isArray(traded) || !Array.isArray(drafts)) throw new Error("Picks unavailable");
    Object.assign(entry, {status:"ready", traded, drafts, users:Array.isArray(users) ? users : []});
  } catch (error) {
    if (account !== accountVersion || cache !== portfolioPicksCache) return;
    entry.status = "failed";
  }
  const host = $("portfolioStandings")
    .querySelector(`[data-portfolio-picks="${CSS.escape(id)}"]`);
  if (host) renderPortfolioPicks(host, item);
}

function portfolioPickRows(item, entry) {
  return globalThis.SCCPortfolioPicks.pickRows({
    league:item.league,
    rosters:item.rosters,
    winners:item.playoff?.winners,
    previous:lastResults(item),
    order:ownDraftOrder(item),
    traded:entry.traded,
    drafts:entry.drafts,
    myRosterId:item.myRoster?.roster_id,
    usernames:portfolioUsernames(item, entry.users)
  });
}

// ----------------------------------
// ALL DYNASTY PICKS (PORTFOLIO.4)
// ----------------------------------


function allPicksLeagues() {
  return selectedLeagues().filter(item => item?.myRoster && !item.failed && portfolioHasPicks(item));
}

async function loadAllPicks() {
  if (!$("portfolioAllPicks").open) return;
  if (allPicksState.account === accountVersion &&
      ["loading","ready"].includes(allPicksState.status)) return;
  const account = accountVersion;
  const state = {status:"loading", account, openSlots:allPicksState.openSlots, done:0, total:0};
  allPicksState = state;
  const items = allPicksLeagues();
  state.total = items.length;
  renderAllPicks();
  const queue = [...items];
  await Promise.all(Array.from({length:4}, async () => {
    while (queue.length && state === allPicksState && account === accountVersion) {
      await loadPortfolioPicks(queue.shift());
      state.done += 1;
      renderAllPicks();
    }
  }));
  if (state !== allPicksState || account !== accountVersion) return;
  state.status = items.some(item =>
    portfolioPicksCache.get(String(item.league.league_id))?.status === "failed") ? "partial" : "ready";
  renderAllPicks();
}

function renderAllPicks() {
  const body = $("portfolioAllPicksBody");
  const meta = $("portfolioAllPicksMeta");
  if (!body || !meta) return;
  body.replaceChildren();
  meta.textContent = "";
  if (commissionerAccountId == null) {
    append(body,"p","Load your leagues to see your draft picks.","status");
    return;
  }
  const state = allPicksState.account === accountVersion ? allPicksState : {status:"idle", openSlots:new Set()};
  if (state.status === "idle") {
    append(body,"p","Open to gather the next draft's picks from every dynasty league.","status");
    return;
  }
  if (state.status === "loading") {
    append(body,"p",
      state.total ? `Checking ${state.done} of ${state.total} dynasty leagues…` : "Finding your dynasty leagues…",
      "status");
  }
  const leagues = [];
  for (const item of allPicksLeagues()) {
    const entry = portfolioPicksCache.get(String(item.league.league_id));
    if (entry?.status !== "ready") continue;
    leagues.push({
      leagueId:String(item.league.league_id),
      name:item.league.name || "Unnamed league",
      teams:(item.rosters || []).length,
      rows:portfolioPickRows(item, entry)
    });
  }
  const board = globalThis.SCCPortfolioPicks.allPicksBoard(leagues);
  if (board.season != null) meta.textContent = `${board.season} · ${board.count} ${board.count === 1 ? "pick" : "picks"}`;
  if (!board.rounds.length && state.status !== "loading") {
    append(body,"p","No picks in your next drafts.","status");
  }
  for (const round of board.rounds) {
    const list = append(body,"ul","","portfolio-allpicks-round");
    list.setAttribute("aria-label",`Round ${round.round}`);
    for (const slot of round.slots) {
      const key = slot.label;
      const open = state.openSlots.has(key) && slot.picks.length > 0;
      const li = append(list,"li","","portfolio-allpicks-slot");
      const button = append(li,"button","","portfolio-allpicks-toggle");
      button.type = "button";
      button.disabled = !slot.picks.length;
      button.setAttribute("aria-expanded",String(open));
      const exact = slot.picks.filter(p => !p.range).length;
      const ranged = slot.picks.length - exact;
      button.setAttribute("aria-label", slot.picks.length
        ? `${slot.label}: ${slot.picks.length} ${slot.picks.length === 1 ? "pick" : "picks"}` +
          (ranged ? `, ${ranged} from a range estimate` : "")
        : `${slot.label}: no picks`);
      append(button,"span",slot.label,"portfolio-allpicks-label");
      const dots = append(button,"span","","portfolio-allpicks-dots");
      dots.setAttribute("aria-hidden","true");
      if (!slot.picks.length) append(dots,"span","—","portfolio-allpicks-none");
      for (const pick of slot.picks) {
        append(dots,"span","",`portfolio-allpicks-dot${pick.range ? " is-range" : ""}`);
      }
      button.addEventListener("click", () => {
        if (state.openSlots.has(key)) state.openSlots.delete(key);
        else state.openSlots.add(key);
        renderAllPicks();
      });
      if (open) {
        const leaguesList = append(li,"ul","","portfolio-allpicks-leagues");
        for (const pick of slot.picks) {
          const row = append(leaguesList,"li","","portfolio-allpicks-league");
          append(row,"span","",`portfolio-allpicks-dot${pick.range ? " is-range" : ""}`).setAttribute("aria-hidden","true");
          const name = append(row,"span","","portfolio-trophy-name league-name-row");
          appendLeagueNameLabel(name,pick.league);
          if (pick.from) append(name,"span",` (${pick.from})`,"portfolio-pick-from");
          if (pick.estimated) append(row,"span",`est. ${pick.text}`,"portfolio-allpicks-est");
        }
      }
    }
  }
  const notes = [];
  if (board.unslotted.length) notes.push(`${board.unslotted.length} ${board.unslotted.length === 1 ? "pick has" : "picks have"} no estimate yet.`);
  if (board.later.length) {
    const bySeason = new Map();
    for (const row of board.later) {
      if (!bySeason.has(row.season)) bySeason.set(row.season, []);
      bySeason.get(row.season).push(`${row.count} ${globalThis.SCCPortfolioHistory.ordinal(row.round)}${row.count === 1 ? "" : "s"}`);
    }
    for (const [season, parts] of bySeason) notes.push(`${season}: ${parts.join(", ")}.`);
  }
  if (state.status === "partial") notes.push("Some leagues could not be loaded. Open again to retry.");
  for (const note of notes) append(body,"p",note,"status");
  if (board.rounds.length) {
    append(body,"p",
      "One dot per pick, by estimated slot until Sleeper sets each draft order. " +
      "A hollow dot is a range estimate, placed at the middle of its range. Follows your league filters.",
      "portfolio-history-legend");
  }
}

$("portfolioAllPicks").addEventListener("toggle", () => {
  if ($("portfolioAllPicks").open) {
    if (allPicksState.status === "partial" && allPicksState.account === accountVersion) {
      for (const item of allPicksLeagues()) {
        const id = String(item.league.league_id);
        if (portfolioPicksCache.get(id)?.status === "failed") portfolioPicksCache.delete(id);
      }
      allPicksState = {status:"idle", account:null, openSlots:allPicksState.openSlots};
    }
    renderAllPicks();
    void loadAllPicks();
  }
});

function portfolioUsernames(item, users) {
  const byUser = new Map(users.map(user => [String(user?.user_id), user]));
  const names = new Map();
  for (const roster of item.rosters || []) {
    const user = byUser.get(String(roster?.owner_id));
    const name = user?.display_name || user?.username;
    if (name) names.set(Number(roster.roster_id), String(name));
  }
  return names;
}

function renderPortfolioPicks(host, item) {
  host.replaceChildren();
  const entry = portfolioPicksCache.get(String(item.league.league_id)) || {status:"loading"};
  const label = append(host,"div","","portfolio-position-heading");
  append(label,"span","Draft Picks","exposure-position pos-picks");
  const count = append(label,"span","","portfolio-detail-meta");
  if (entry.status === "loading") {
    append(host,"p","Loading draft picks…","status");
    return;
  }
  if (entry.status === "failed") {
    append(host,"p","Draft picks could not be loaded.","status");
    return;
  }
  const rows = portfolioPickRows(item, entry);
  count.textContent = String(rows.length);
  if (!rows.length) {
    append(host,"p","No draft picks in the next two drafts.","status");
    return;
  }
  const list = append(host,"ul","","portfolio-player-list");
  list.setAttribute("aria-label","Draft Picks");
  let season = null;
  for (const pick of rows) {
    const row = append(list,"li","","portfolio-player-row portfolio-pick-row");
    if (season != null && pick.season !== season) row.classList.add("portfolio-pick-season-start");
    season = pick.season;
    const name = append(row,"span","","portfolio-player-name");
    append(name,"span",pick.label,"portfolio-player-text");
    if (pick.from) append(name,"span",`(${pick.from})`,"portfolio-pick-from");
    const slot = append(row,"span","","portfolio-pick-slot");
    if (pick.text) {
      if (pick.estimated) append(slot,"span","est.","portfolio-pick-est");
      append(slot,"span",pick.text,"portfolio-pick-value");
    } else append(slot,"span","—","portfolio-pick-none");
    row.setAttribute("aria-label",
      `${pick.label} pick` + (pick.from ? `, from ${pick.from}` : "") +
      (pick.text ? `, ${pick.estimated ? "estimated " : ""}pick ${pick.text}` : ", slot not estimated"));
  }
  if (rows.some(pick => pick.estimated)) {
    append(host,"p",
      "est. = projected slot until Sleeper sets the draft order. " + (ownDraftOrder(item)
        ? "By your draft order for this league, as under Commissioner. A range: playoff games still decide it."
        : "Missed playoffs: by Max PF, lowest picks first. Playoff places: by current place. Near the playoff line: a range between the two."),
      "portfolio-history-legend");
  }
}


// The current season, from data the dashboard already loaded.
function portfolioCurrentSeason(item) {
  const H = globalThis.SCCPortfolioHistory;
  const status = String(item?.league?.status || "");
  if (leagueAhead(item?.league) || !["in_season","post_season","complete"].includes(status)) return null;
  const userId = commissionerAccountId ?? item?.myRoster?.owner_id;
  const live = status !== "complete";
  return H.seasonResult({
    league:item.league,
    rosters:item.rosters,
    winners:item.playoff?.winners,
    userId,
    live,
    livePlace:live ? leagueRanks(item).standing : null
  });
}

async function loadPortfolioHistory(item) {
  const H = globalThis.SCCPortfolioHistory;
  const id = String(item?.league?.league_id ?? "");
  if (!id || portfolioHistoryCache.has(id)) return;
  const account = accountVersion;
  const cache = portfolioHistoryCache;
  const userId = commissionerAccountId ?? item?.myRoster?.owner_id;
  const entry = {status:"loading", rows:[]};
  cache.set(id, entry);
  const stale = () => account !== accountVersion || cache !== portfolioHistoryCache;
  const repaint = () => {
    if (stale()) return;
    const host = $("portfolioStandings")
      .querySelector(`[data-portfolio-history="${CSS.escape(id)}"]`);
    if (host) renderPortfolioHistory(host, item);
  };
  const seen = new Set([id]);
  let previous = item.league.previous_league_id;
  try {
    while (previous && String(previous) !== "0" && !seen.has(String(previous)) &&
        seen.size <= H.MAX_SEASONS) {
      const leagueId = String(previous);
      seen.add(leagueId);
      const saved = savedSeason(userId, leagueId);
      if (saved) {
        if (saved.row) entry.rows.push(saved.row);
        previous = saved.previous;
        continue;
      }
      const base = `${API}/league/${encodeURIComponent(leagueId)}`;
      let bracketFailed = false;
      const [league, rosters, winners] = await Promise.all([
        getData(base),
        getData(`${base}/rosters`),
        // A missing bracket leaves that season's place unknown only.
        getData(`${base}/winners_bracket`).catch(() => { bracketFailed = true; return null; })
      ]);
      if (stale()) return;
      if (!league || !Array.isArray(rosters)) throw new Error("Season unavailable");
      const row = H.seasonResult({league, rosters, winners, userId});
      if (row) entry.rows.push(row);
      if (!bracketFailed) rememberSeason(userId, league, row);
      previous = league.previous_league_id;
      repaint();
    }
    entry.status = "ready";
  } catch (error) {
    if (stale()) return;
    entry.status = "partial";
  }
  repaint();
}

// ----------------------------------
// SAVED SEASONS + TROPHY CASE (PORTFOLIO.2)
// ----------------------------------

// Finished seasons never change, so they are kept on this device per
// Sleeper account. Only complete leagues whose data loaded are saved.
function seasonStore(userId) {
  const key = SEASON_STORE_PREFIX + String(userId);
  if (seasonStoreMemo?.key === key) return seasonStoreMemo.data;
  let data = null;
  try { data = JSON.parse(localStorage.getItem(key)); } catch (_) {}
  if (!data || data.v !== 1 || typeof data.leagues !== "object" || !data.leagues) {
    data = {v:1, leagues:{}, updatedAt:null};
  }
  seasonStoreMemo = {key, data};
  return data;
}

function saveSeasonStore(userId) {
  try {
    localStorage.setItem(SEASON_STORE_PREFIX + String(userId),
      JSON.stringify(seasonStore(userId)));
  } catch (_) { /* Storage full or blocked: results stay for this visit. */ }
}

function savedSeason(userId, leagueId) {
  if (userId == null) return null;
  const saved = seasonStore(userId).leagues[String(leagueId)];
  return saved && typeof saved === "object" ? saved : null;
}

function rememberSeason(userId, league, row) {
  if (userId == null || league?.status !== "complete" || league?.league_id == null) return;
  seasonStore(userId).leagues[String(league.league_id)] = {
    row:row || null,
    previous:league.previous_league_id ? String(league.previous_league_id) : null
  };
  saveSeasonStore(userId);
}

function newTrophyState() {
  return {status:"idle", done:0, total:0, rows:new Map(), openYears:new Set(), account:null};
}

function savedTrophyRows(userId) {
  if (userId == null) return [];
  return Object.values(seasonStore(userId).leagues)
    .map(entry => entry?.row)
    .filter(row => row && !row.live);
}

async function loadTrophyCase() {
  const H = globalThis.SCCPortfolioHistory;
  const userId = commissionerAccountId;
  if (userId == null || !$("portfolioTrophyCase").open) return;
  // A partial result retries on the next open; a full one does not.
  if (trophyState.status === "loading" ||
      (trophyState.account === accountVersion && trophyState.status === "ready")) return;
  const account = accountVersion;
  const state = newTrophyState();
  state.openYears = trophyState.openYears;
  state.account = account;
  state.status = "loading";
  for (const row of savedTrophyRows(userId)) state.rows.set(row.leagueId, row);
  trophyState = state;
  renderTrophyCase();
  const stale = () => account !== accountVersion || state !== trophyState;
  let partial = false;

  const years = [];
  for (let year = Number(SEASON); year >= TROPHY_FIRST_SEASON; year--) years.push(year);
  const lists = await Promise.allSettled(years.map(year =>
    getData(`${API}/user/${encodeURIComponent(userId)}/leagues/nfl/${year}`)));
  if (stale()) return;
  const leagues = [];
  for (const list of lists) {
    if (list.status !== "fulfilled") { partial = true; continue; }
    for (const league of Array.isArray(list.value) ? list.value : []) {
      if (league?.status === "complete" && league.league_id != null) leagues.push(league);
    }
  }
  // UX.1: seasons saved before the Trophy case showed league glyphs have no
  // league type; the league list just fetched has it, so no extra requests.
  let patched = false;
  for (const league of leagues) {
    const saved = savedSeason(userId, league.league_id);
    if (saved?.row && !saved.row.leagueType) {
      saved.row.leagueType = H.leagueTypeOf(league);
      patched = true;
    }
  }
  if (patched) saveSeasonStore(userId);
  const pending = leagues.filter(league => !savedSeason(userId, league.league_id));
  state.total = leagues.length;
  state.done = leagues.length - pending.length;
  renderTrophyCase();

  await Promise.all(Array.from({length:4}, async () => {
    while (pending.length && !stale()) {
      const league = pending.shift();
      const base = `${API}/league/${encodeURIComponent(league.league_id)}`;
      try {
        const chopped = H.isChopped(league);
        let bracketFailed = false;
        const [rosters, winners] = await Promise.all([
          getData(`${base}/rosters`),
          chopped ? null : getData(`${base}/winners_bracket`)
            .catch(() => { bracketFailed = true; return null; })
        ]);
        if (stale()) return;
        if (!Array.isArray(rosters)) throw new Error("Rosters unavailable");
        const row = H.seasonResult({league, rosters, winners, userId});
        if (row) state.rows.set(row.leagueId, row);
        if (bracketFailed) partial = true;
        else rememberSeason(userId, league, row);
      } catch (_) {
        if (stale()) return;
        partial = true;
      }
      state.done += 1;
      renderTrophyCase();
    }
  }));
  if (stale()) return;
  state.status = partial ? "partial" : "ready";
  if (!partial) {
    seasonStore(userId).updatedAt = new Date().toISOString();
    saveSeasonStore(userId);
  }
  renderTrophyCase();
}

function appendTrophyIcon(host, tier, size = 18) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns,"svg");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("width",String(size));
  svg.setAttribute("height",String(size));
  svg.setAttribute("aria-hidden","true");
  svg.setAttribute("class",`trophy-icon trophy-${tier}`);
  const path = document.createElementNS(ns,"path");
  path.setAttribute("d",TROPHY_PATH);
  svg.appendChild(path);
  host.appendChild(svg);
  return svg;
}

function trophyCountText(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function renderTrophyCase() {
  const H = globalThis.SCCPortfolioHistory;
  const totalsHost = $("portfolioTrophyTotals");
  const body = $("portfolioTrophyBody");
  if (!totalsHost || !body || !H) return;
  totalsHost.replaceChildren();
  body.replaceChildren();
  const userId = commissionerAccountId;
  const rows = trophyState.account === accountVersion && trophyState.status !== "idle"
    ? [...trophyState.rows.values()]
    : savedTrophyRows(userId);

  const trophies = H.trophyCase(rows);
  const loadedNow = trophyState.account === accountVersion && trophyState.status !== "idle";
  // Saved totals count only after one full check; seasons saved by the
  // league panels alone would undercount.
  const known = rows.length > 0 &&
    (loadedNow || (userId != null && !!seasonStore(userId).updatedAt));

  if (known && trophyState.status !== "loading") {
    for (const tier of ["gold","silver","bronze"]) {
      const total = append(totalsHost,"span","","portfolio-trophy-total");
      appendTrophyIcon(total, tier, 14);
      append(total,"span",String(trophies.totals[tier]));
    }
    totalsHost.setAttribute("aria-label",
      `${trophyCountText(trophies.totals.gold,"title")}, ` +
      `${trophies.totals.silver} second, ${trophies.totals.bronze} third`);
  } else {
    totalsHost.removeAttribute("aria-label");
  }

  if (userId == null) {
    append(body,"p","Load your leagues to see your trophies.","status");
    return;
  }

  if (trophyState.status === "loading") {
    const progress = append(body,"div","","portfolio-trophy-progress");
    append(progress,"p",
      trophyState.total
        ? `Checking ${trophyState.done} of ${trophyState.total} leagues…`
        : "Finding your leagues…",
      "status");
    const bar = append(progress,"div","","portfolio-trophy-progress-track");
    bar.setAttribute("role","progressbar");
    bar.setAttribute("aria-label","Trophy case loading");
    bar.setAttribute("aria-valuemin","0");
    bar.setAttribute("aria-valuemax",String(trophyState.total || 1));
    bar.setAttribute("aria-valuenow",String(trophyState.done));
    append(bar,"span","","portfolio-trophy-progress-fill").style.width =
      `${trophyState.total ? Math.round(trophyState.done / trophyState.total * 100) : 0}%`;
  }

  if (trophies.years.length && (known || trophyState.status === "loading")) {
    const list = append(body,"ul","","portfolio-trophy-years");
    for (const year of trophies.years) {
      const open = trophyState.openYears.has(year.season);
      const item = append(list,"li","","portfolio-trophy-year");
      const button = append(item,"button","","portfolio-trophy-year-toggle");
      button.type = "button";
      button.setAttribute("aria-expanded",String(open));
      const counts = {1:0,2:0,3:0};
      for (const trophy of year.trophies) counts[trophy.place] += 1;
      button.setAttribute("aria-label",
        `${year.season}: ${[
          counts[1] ? trophyCountText(counts[1],"title") : "",
          counts[2] ? `${counts[2]} second` : "",
          counts[3] ? `${counts[3]} third` : ""
        ].filter(Boolean).join(", ")}`);
      append(button,"span",year.season,"portfolio-trophy-season");
      const icons = append(button,"span","","portfolio-trophy-icons");
      for (const trophy of year.trophies) appendTrophyIcon(icons, trophy.tier);
      button.addEventListener("click", () => {
        if (trophyState.openYears.has(year.season)) trophyState.openYears.delete(year.season);
        else trophyState.openYears.add(year.season);
        renderTrophyCase();
      });
      if (open) {
        const leagues = append(item,"ul","","portfolio-trophy-leagues");
        for (const trophy of year.trophies) {
          const row = append(leagues,"li","",`portfolio-trophy-league tier-${trophy.tier}`);
          appendTrophyIcon(row, trophy.tier, 14);
          append(row,"span",H.ordinal(trophy.place),"portfolio-trophy-place");
          // UX.1: league type glyph before the name (it replaces the old
          // "Chopped" tag) and the short, one-line name.
          const name = append(row,"span","","portfolio-trophy-name league-name-row");
          appendLeagueNameLabel(name,trophy.name);
          const type = trophy.leagueType || (trophy.chopped ? "Chopped" : null);
          const icons = globalThis.SCCLeagueTypeIcons;
          if (type && icons) name.prepend(icons.createIcon(document,type));
        }
      }
    }
  } else if (trophyState.status === "ready" || trophyState.status === "partial") {
    append(body,"p","No top-3 finishes yet.","status");
  } else if (trophyState.status === "idle" && !known) {
    append(body,"p","Open to check every Sleeper league you have finished.","status");
  }

  if (trophyState.status === "partial") {
    append(body,"p","Some leagues could not be checked. Open again later to retry.","status");
  }
  if (known || trophyState.status === "ready") {
    const updated = seasonStore(userId).updatedAt;
    append(body,"p",
      "Every Sleeper league you have finished, including leagues you have left. " +
      "Chopped: last team standing is 1st, then the latest teams chopped. " +
      "Saved on this device" + (updated
        ? ` · checked ${new Date(updated).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}.`
        : "."),
      "portfolio-history-legend");
  }
}

$("portfolioTrophyCase").addEventListener("toggle", () => {
  if ($("portfolioTrophyCase").open) {
    renderTrophyCase();
    void loadTrophyCase();
  }
});

const TROPHY_PATH = "M7 4h10v3a5 5 0 0 1-10 0V4z M7 5H4v1.5A3.5 3.5 0 0 0 7.5 10 " +
  "M17 5h3v1.5A3.5 3.5 0 0 1 16.5 10 M12 12v4 M8.5 20h7 M9.5 16h5v4h-5z";

function appendTrophy(host) {
  const ns = "http://www.w3.org/2000/svg";
  const badge = append(host,"span","","portfolio-history-trophy");
  badge.setAttribute("aria-hidden","true");
  const svg = document.createElementNS(ns,"svg");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("width","14");
  svg.setAttribute("height","14");
  const path = document.createElementNS(ns,"path");
  path.setAttribute("d",TROPHY_PATH);
  svg.appendChild(path);
  badge.appendChild(svg);
}

function renderPortfolioHistory(host, item) {
  const H = globalThis.SCCPortfolioHistory;
  host.replaceChildren();
  const entry = portfolioHistoryCache.get(String(item.league.league_id)) ||
    {status:"loading", rows:[]};
  const current = portfolioCurrentSeason(item);
  const rows = H.sortSeasons([...(current ? [current] : []), ...entry.rows]);

  const heading = append(host,"div","","portfolio-detail-heading");
  append(heading,"h3","Franchise history","portfolio-detail-title");
  if (rows.length) append(heading,"span",H.summarize(rows).text,"portfolio-detail-meta");

  if (rows.length) {
    const list = append(host,"ol","","portfolio-history-list");
    list.setAttribute("aria-label","Final place by season, newest first");
    for (const row of rows) {
      const li = append(list,"li","",`portfolio-history-row tier-${row.tier}`);
      li.setAttribute("aria-label",H.seasonDescription(row));
      append(li,"span",row.season,"portfolio-history-season").setAttribute("aria-hidden","true");
      const bar = append(li,"span","","portfolio-history-bar");
      bar.setAttribute("aria-hidden","true");
      const fill = append(bar,"span","","portfolio-history-fill");
      fill.style.width = `${row.pct}%`;
      if (["gold","silver","bronze"].includes(row.tier)) appendTrophy(bar);
      append(li,"span",H.seasonLabel(row),"portfolio-history-place").setAttribute("aria-hidden","true");
      append(li,"span",row.record || "—","portfolio-history-record").setAttribute("aria-hidden","true");
    }
  }

  if (entry.status === "loading") {
    append(host,"p","Loading past seasons…","status portfolio-history-status");
  } else if (entry.status === "partial") {
    append(host,"p","Some past seasons could not be loaded.","status portfolio-history-status");
  } else if (!rows.length) {
    append(host,"p","No seasons to show yet.","status portfolio-history-status");
  }

  if (rows.length) {
    append(host,"p",
      "Longer bar = better finish. Trophy = top 3 · purple = other playoff finish · " +
      "grey = missed the playoffs (placed by Max PF) · striped = in progress.",
      "portfolio-history-legend");
  }
}

// ----------------------------------
// POSITION ELIGIBILITY
// ----------------------------------

function displayPosition(slot) {
  const names = {
    WRT:"FLEX",
    FLEX:"FLEX",
    WRTQ:"SUPER FLEX",
    SUPER_FLEX:"SUPER FLEX",
    SUPERFLEX:"SUPER FLEX",
    REC_FLEX:"REC FLEX",
    WRRB_FLEX:"RB/WR FLEX"
  };

  const code = String(slot).toUpperCase();
  return names[code] || code;
}

function eligibleFor(id,slot) {
  const positions = playerInfo(id).eligible;
  const s = String(slot).toUpperCase();

  if (!positions.length) return false;
  if (positions.includes(s)) return true;

  const groups = {
    FLEX:["RB","WR","TE"],
    WRT:["RB","WR","TE"],
    SUPER_FLEX:["QB","RB","WR","TE"],
    SUPERFLEX:["QB","RB","WR","TE"],
    WRTQ:["QB","RB","WR","TE"],
    REC_FLEX:["WR","TE"],
    WRRB_FLEX:["WR","RB"]
  };

  return (groups[s] || []).some(
    p => positions.includes(p)
  );
}

function flexibleSlot(slot) {
  return [
    "FLEX","WRT",
    "SUPER_FLEX","SUPERFLEX",
    "WRTQ","REC_FLEX","WRRB_FLEX"
  ].includes(String(slot).toUpperCase());
}

// KICKERS.1: the starting slots that Lineup Alerts, suggestions and their data
// checks cover. Slots keep their original index.
function reviewedSlots(item) {
  return lineupSlots(item).filter(({slot}) =>
    leagueFilter.kickers || String(slot).toUpperCase() !== "K");
}

function getEmptyStartingSlots(item) {
  if (
    !currentDataReady ||
    !playerDatabase ||
    !item?.myRoster ||
    isBestBall(item.league) ||
    isEliminatedChoppedRoster(item) ||
    !Array.isArray(item.myRoster.players) ||
    !Array.isArray(item.myRoster.starters) ||
    !Array.isArray(item.league.roster_positions) ||
    !hasVerifiedNFLSchedule(
      currentNFLWeek,currentSchedule
    )
  ) return [];

  const hasUpcomingGame =
    [...currentSchedule.keys()].some(
      team => timing(team,currentSchedule) === "upcoming"
    );

  if (!hasUpcomingGame) return [];

  return reviewedSlots(item).filter(
    slot =>
      item.myRoster.starters[slot.index] === "0" ||
      item.myRoster.starters[slot.index] === 0
  );
}

function lineupSlots(item) {
  const positions =
    item.league.roster_positions || [];

  const starters =
    item.myRoster?.starters || [];

  const slots = [];
  let index = 0;

  for (const position of positions) {
    if (["BN","IR","TAXI"].includes(
      String(position).toUpperCase()
    )) continue;

    if (index >= starters.length) break;

    slots.push({
      id:String(starters[index] || ""),
      slot:position,
      index
    });

    index++;
  }

  return slots;
}

// ----------------------------------
// LINEUP OPTIMIZER
// ----------------------------------
function buildBenchInjuryMonitoring(
  item,
  suggestions = [],
  snapshot = null
) {
  if (
    !item?.myRoster ||
    !playerDatabase ||
    isBestBall(item.league)
  ) return [];

  const roster = item.myRoster;

  const starters = new Set(
    (roster.starters || []).map(String)
  );

  const reserve = new Set(
    (roster.reserve || []).map(String)
  );

  const taxi = new Set(
    (roster.taxi || []).map(String)
  );

  const recommended = new Set(
    suggestions
      .map(suggestion => suggestion.incomingPlayerId)
      .filter(Boolean)
      .map(String)
  );

  const period = getStagingReportingPeriod();

  const adapter =
    globalThis.NFLStagingPracticeAdapter;

  const practiceAvailable = Boolean(
    NFL_STAGING_PREVIEW &&
    snapshot &&
    period &&
    stagingSnapshotMatchesCurrentPeriod(snapshot) &&
    typeof adapter?.buildStagingPracticeCard ===
      "function"
  );

  const bench = [...new Set(
    (roster.players || []).map(String)
  )].filter(id =>
    id &&
    id !== "0" &&
    !starters.has(id) &&
    !reserve.has(id) &&
    !taxi.has(id) &&
    !recommended.has(id) &&
    (leagueFilter.kickers || playerInfo(id).position !== "K")
  );

  const monitored = [];

  for (const id of bench) {
    const player = playerInfo(id);

    const designation = String(
      player.injury || ""
    ).trim();

    const hasDesignation = ![
      "",
      "—",
      "-",
      "healthy",
      "active",
      "none",
      "n/a"
    ].includes(designation.toLowerCase());

    let practice = null;

    if (practiceAvailable) {
      try {
        practice = adapter.buildStagingPracticeCard(
          {
            player_id:player.id,
            name:player.name,
            team:normalizeTeam(player.team)
          },
          snapshot,
          period,
          new Date()
        );
      } catch (error) {
        console.warn(
          "Bench practice report unavailable:",
          player.id,
          error.message
        );
      }
    }

    const hasPracticeReport = Boolean(
      practice?.days?.some(day =>
        day.status === "UNVERIFIED" ||
        day.status === "CONFLICT"
      )
    );

    if (!hasDesignation && !hasPracticeReport) {
      continue;
    }

    monitored.push({
      playerId:id,
      name:player.name,
      position:player.position,
      team:player.team,
      designation:hasDesignation
        ? designation
        : null,
      injury:practice?.injury || null,
      injuryStatus:
        practice?.injury_status || "UNAVAILABLE",
      practice,
      hasPracticeReport,
      practiceAvailable,
      kickoff:scheduleInfo(
        player.team,currentSchedule
      ).date || null
    });
  }

  return monitored;
}
function buildSuggestions(item) {
  if (
    !currentDataReady ||
    isBestBall(item.league) ||
    !item.myRoster ||
    !playerDatabase
  ) return [];
  const roster = item.myRoster;
  const slots = reviewedSlots(item).map(s => ({...s}));
  const originalSlots = slots.map(s => ({...s}));
  const suggestions = [];

  const active = new Set(
    lineupSlots(item).map(s => s.id)
      .filter(id => id && id !== "0")
  );

  const reserve = new Set(
    (roster.reserve || []).map(String)
  );

  const taxi = new Set(
    (roster.taxi || []).map(String)
  );

  const bench = [...new Set(
    (roster.players || []).map(String)
  )].filter(id =>
    id && id !== "0" &&
    !active.has(id) &&
    !reserve.has(id) &&
    !taxi.has(id)
  );

  
  const changedSlots = new Set();
  const usedBench = new Set();
  const coveredQuestionable = new Set();
  const coveredAvailability = new Set();


  function isQuestionable(id) {
    return injuryPriority(
      playerInfo(id).injury
    ) === "questionable";
  }

  function safeBench(id) {
    return isVerifiedLineupReplacement(id);
  }

  // An upcoming starter nobody projects: neither this league's scoring nor
  // Sleeper's own headline. A player whose headline exists but whose league
  // score is withheld is missing data, not a missing projection.
  function noProjection(id) {
    return ["QB","RB","WR","TE"].includes(playerInfo(id).position) &&
      currentTiming(id) === "upcoming" &&
      playerAlertPriority(id) !== "high" &&
      projectedPoints(id,item) == null &&
      !(projectedPoints(id) > 0);
  }

  // Thursday, Friday, Saturday, then everything later.
  const deadlineKeys = deadlineSlateKeys();
  const scheduleVerified = hasVerifiedNFLSchedule(currentNFLWeek,currentSchedule);
  function deadlineRank(id) {
    if (!id || id === "0" || !scheduleVerified) return deadlineKeys.length;
    const key = deadlineGameSlate(scheduleInfo(playerInfo(id).team,currentSchedule));
    return key ? deadlineKeys.indexOf(key) : deadlineKeys.length;
  }

  // A move that uses a player on an earlier day than the starter he replaces has
  // to be made sooner, so it must be worth more than one that can wait.
  const earlier = (id,outgoingId) => deadlineRank(id) < deadlineRank(outgoingId);
  const kickoffOfPlayer = id => id && id !== "0"
    ? Date.parse(scheduleInfo(playerInfo(id).team,currentSchedule).date || "") || Infinity
    : Infinity;

  // Short names keep a title with two players readable on a phone.
  const shortName = id => playerDatabase?.[String(id)]?.last_name ||
    playerInfo(id).name;

  function availabilityProjectionMeta(candidate, player) {
    return Number.isFinite(candidate.points)
      ? `Projected ${formatPoints(candidate.points)} league points${estimateTag(candidate.id,item)} · ${shortTime(player.team,currentSchedule)}`
      : `Eligible replacement option · league projection unavailable · ${shortTime(player.team,currentSchedule)}`;
  }

  function add(type,title,detail,meta,ids=[],extra={}) {
    const questionableIds = [
      ...new Set(ids.filter(isQuestionable))
    ];

    for (const id of questionableIds) {
      coveredQuestionable.add(id);
    }

    suggestions.push({
      type,title,detail,meta,
      questionableIds,
      questionableNames:questionableIds.map(
        id => playerInfo(id).name
      ),
      ...extra
    });
  }

  // 1. BEST LEGAL LINEUP
  // Every starting slot that can still change, and why it must change.
  const emptyIndexes = new Set(getEmptyStartingSlots(item).map(empty => empty.index));
  function slotNeed(slot) {
    if (!slot.id || slot.id === "0") return emptyIndexes.has(slot.index) ? "empty" : null;
    const confirmedBye = currentBye(slot.id) === "bye";
    if (confirmedBye || confirmedTeamlessPlayer(slot.id)) return "required";
    if (currentTiming(slot.id) !== "upcoming") return null;
    if (playerAlertPriority(slot.id) === "high") return "required";
    if (hasZeroProjectionConcern(slot.id,item) || noProjection(slot.id)) return "review";
    return projectedPoints(slot.id,item) == null ? null : "optional";
  }

  const openSlots = slots.map(slot => ({slot,index:slot.index,outgoingId:slot.id,need:slotNeed(slot)}))
    .filter(entry => entry.need);
  const available = [
    ...openSlots.filter(entry => ["optional","review"].includes(entry.need))
      .map(entry => ({id:entry.outgoingId,from:entry})),
    ...bench.filter(safeBench).map((id,order) => ({id,from:null,order}))
  ];
  const outgoingPoints = entry => entry.need === "optional" ? projectedPoints(entry.outgoingId,item) : 0;

  // Filling a slot outranks points: a required action may use a player who
  // projects zero or below. A player nobody projects ranks just above zero, by
  // earliest kickoff, so he is used only when nobody eligible projects more.
  // Every move costs SMALL_GAIN, as does a move that must be made on an earlier
  // day. The last terms only break ties: the earliest starter moves out of FLEX.
  // Just under SMALL_GAIN, so a gain of exactly that is still taken.
  const moveCost = SMALL_GAIN-0.001;
  const byKickoff = [...available].sort((a,b) => kickoffOfPlayer(a.id)-kickoffOfPlayer(b.id) || 0);
  const kickoffOrder = new Map(byKickoff.map((entry,position) => [entry,position/byKickoff.length]));
  const assignment = bestLineupAssignment(openSlots.map(entry => available.map(player => {
    if (!eligibleFor(player.id,entry.slot.slot)) return null;
    const points = projectedPoints(player.id,item);
    const stays = player.from === entry;
    return 1000 + (points ?? 0.02-0.01*kickoffOrder.get(player)) -
      (stays ? 0 : moveCost + (earlier(player.id,entry.outgoingId) ? SMALL_GAIN : 0)) +
      (flexibleSlot(entry.slot.slot) ? 0.0001*kickoffOrder.get(player) : 0);
  })));
  const seated = openSlots.map((entry,row) => available[assignment[row]] ?? null);

  // Each bench player starts a chain: he takes a slot, its starter may move to
  // another slot, and so on until one starter leaves. Chains share no slots, so
  // any of them can be skipped or done later without breaking the others.
  const chains = [];
  seated.forEach((player,row) => {
    if (!player || player.from) return;
    const moves = [];
    let entry = openSlots[row];
    for (;;) {
      const next = seated.findIndex(seat => seat?.from === entry);
      if (next < 0) break;
      moves.unshift({
        id:String(entry.outgoingId),
        from:entry.slot.slot, fromIndex:entry.index,
        to:openSlots[next].slot.slot, toIndex:openSlots[next].index
      });
      entry = openSlots[next];
    }
    chains.push({incomingId:player.id,entry:openSlots[row],exit:entry,moves});
  });

  // The same lineup can pair its new starters differently. The starter who must
  // be replaced first gets the best one; then the lowest projected starter does.
  const urgency = {required:0,empty:0,review:1,optional:2};
  chains.sort((a,b) => urgency[a.exit.need]-urgency[b.exit.need] ||
    (a.exit.need === "optional"
      ? outgoingPoints(a.exit)-outgoingPoints(b.exit)
      : kickoffOfPlayer(a.exit.outgoingId) === kickoffOfPlayer(b.exit.outgoingId) ? 0
        : kickoffOfPlayer(a.exit.outgoingId)-kickoffOfPlayer(b.exit.outgoingId)) ||
    a.exit.index-b.exit.index);
  // Between two unavailable starters in the same kind of slot, the one who plays
  // on an earlier day gets the shorter chain, which leaves less to do that day.
  const leaveThrough = (chain,exit) => {
    chain.exit = exit;
    if (!chain.moves.length) chain.entry = exit;
    else Object.assign(chain.moves[0],{to:exit.slot.slot,toIndex:exit.index});
  };
  for (let i = 0; i < chains.length; i++) {
    for (let j = i+1; j < chains.length; j++) {
      const [first,second] = [chains[i],chains[j]];
      if (first.exit.need !== "required" || second.exit.need !== "required" ||
          first.exit.slot.slot !== second.exit.slot.slot ||
          first.moves.length <= second.moves.length ||
          !earlier(first.exit.outgoingId,second.exit.outgoingId)) continue;
      const exit = first.exit;
      leaveThrough(first,second.exit);
      leaveThrough(second,exit);
      [chains[i],chains[j]] = [second,first];
    }
  }

  const pointsOf = id => projectedPoints(id,item) ?? 0;
  for (let i = 0; i < chains.length; i++) {
    for (let j = i+1; j < chains.length; j++) {
      const [first,second] = [chains[i],chains[j]];
      if (pointsOf(second.incomingId) <= pointsOf(first.incomingId)) continue;
      if (!eligibleFor(second.incomingId,first.entry.slot.slot) ||
          !eligibleFor(first.incomingId,second.entry.slot.slot)) continue;
      const added = (chain,id) => earlier(id,chain.exit.outgoingId) && !earlier(chain.incomingId,chain.exit.outgoingId);
      if (added(first,second.incomingId) || added(second,first.incomingId)) continue;
      [first.incomingId,second.incomingId] = [second.incomingId,first.incomingId];
    }
  }

  // Required moves always count. The others are listed from SMALL_GAIN up, each
  // on its own, so one never disappears because another was made first. Replacing
  // a starter only because he has no projection needs MIN_GAIN.
  for (const chain of chains) {
    chain.points = projectedPoints(chain.incomingId,item);
    chain.gain = (chain.points ?? 0)-outgoingPoints(chain.exit);
  }
  // The tiny margin absorbs binary rounding (10.5 - 10 must count as 0.5).
  const plan = chains.filter(chain => urgency[chain.exit.need] === 0 ||
    (chain.points != null &&
      chain.gain >= (chain.exit.need === "review" ? MIN_GAIN : SMALL_GAIN)-1e-9));

  for (const chain of plan) {
    usedBench.add(chain.incomingId);
    changedSlots.add(chain.exit.index);
    chain.entry.slot.id = chain.incomingId;
    for (const move of chain.moves) {
      changedSlots.add(move.fromIndex);
      slots.find(slot => slot.index === move.toIndex).id = move.id;
    }
  }

  // Fields shared by every suggestion that starts a bench player.
  function chainFields(chain) {
    const {slot,outgoingId} = chain.exit;
    const incoming = playerInfo(chain.incomingId);
    return {
      incomingPlayerId:String(chain.incomingId),
      ...(outgoingId && outgoingId !== "0" ? {outgoingPlayerId:String(outgoingId)} : {}),
      ...(chain.moves.length ? {
        moves:chain.moves,
        entrySlot:chain.entry.slot.slot,
        entrySlotIndex:chain.entry.index
      } : {}),
      lineupSlot:slot.slot,
      lineupSlotIndex:slot.index,
      incomingProjection:chain.points,
      incomingKickoff:scheduleInfo(
        incoming.team,currentSchedule
      ).date || null
    };
  }
  const inSteps = chain => `in ${chain.moves.length+1} steps`;

  // 1A. REQUIRED REPLACEMENTS: unavailable starters, then empty slots
  for (const need of ["required","empty"]) {
    for (const chain of plan.filter(entry => entry.exit.need === need)) {
      const {slot,outgoingId} = chain.exit;
      const incoming = playerInfo(chain.incomingId);
      const slotName = displayPosition(slot.slot);
      const reasons = need === "required" ? playerReasons(outgoingId) : [];
      const reasonText = reasons.join(" + ");
      const outgoingName = need === "required" ? playerInfo(outgoingId).name : null;

      add(
        "availability",
        !chain.moves.length ? `${incoming.name} → ${slotName}`
          : outgoingName ? `Replace ${shortName(outgoingId)} ${inSteps(chain)}`
          : `Fill ${slotName} ${inSteps(chain)}`,
        chain.moves.length
          ? outgoingName ? `${outgoingName} (${reasonText}) is in your ${slotName} slot.` : `Your ${slotName} slot is empty.`
          : outgoingName ? `Replace ${outgoingName} (${reasonText}) with ${incoming.name}.` : `Fill empty ${slotName} slot with ${incoming.name}.`,
        (chain.moves.length ? `${incoming.name}: ` : "") +
          availabilityProjectionMeta({id:chain.incomingId,points:chain.points},incoming),
        outgoingName ? [chain.incomingId,outgoingId] : [chain.incomingId],
        {
          reason:need === "empty" ? "EMPTY SLOT REPLACEMENT"
            : currentBye(outgoingId) === "bye" ? "BYE REPLACEMENT" : "AVAILABILITY REPLACEMENT",
          ...(need === "required" ? {availabilityReasons:[...reasons]} : {}),
          ...chainFields(chain),
          projectionStatus:Number.isFinite(chain.points) ? "complete" : "unavailable"
        }
      );

      // The replacement recommendation already
      // addresses this starter's availability issue.
      if (need === "required") coveredAvailability.add(outgoingId);
    }
  }

  // 1B. EMPTY SLOTS NOBODY CAN FILL
  for (const {slot,need} of openSlots) {
    if (need !== "empty" || changedSlots.has(slot.index)) continue;

    let replacementUnverified = false;
    let replacementCommitted = false;

    for (const id of bench) {
      if (!playerDatabase[id]) {
        replacementUnverified = true;
        continue;
      }
      if (!eligibleFor(id,slot.slot)) continue;
      if (confirmedTeamlessPlayer(id) || playerAlertPriority(id) === "high") continue;
      if (currentTiming(id) === "unknown") {
        replacementUnverified = true;
        continue;
      }
      if (usedBench.has(id)) replacementCommitted = true;
    }

    const replacementStatus =
      replacementUnverified
        ? "unverified"
        : replacementCommitted
          ? "committed"
          : "unavailable";

    const replacementGuidance =
      replacementStatus === "unverified"
        ? "Replacement data incomplete. Review roster and waiver options."
        : replacementStatus === "committed"
          ? "Eligible replacement assigned elsewhere. Review competing lineup needs."
          : "No qualifying bench replacement identified. Explore waivers or free agency.";

    add(
      "availability",
      `Empty ${displayPosition(slot.slot)} slot`,
      "EMPTY STARTING SLOT",
      replacementGuidance,
      [],
      {
        reason:"UNRESOLVED EMPTY SLOT",
        unresolved:true,
        replacementStatus,
        replacementGuidance,
        lineupSlot:slot.slot,
        lineupSlotIndex:slot.index
      }
    );
    changedSlots.add(slot.index);
  }

  // 1C. ZERO-PROJECTION AND NO-PROJECTION REVIEWS
  // A starter without any projection is only reviewed when a better option exists.
  for (const chain of plan.filter(entry => entry.exit.need === "review")) {
    const {slot,outgoingId} = chain.exit;
    const incoming = playerInfo(chain.incomingId);
    const unprojected = noProjection(outgoingId);

    add(
      "questionable",
      chain.moves.length
        ? `Review ${shortName(outgoingId)} ${inSteps(chain)}`
        : `${incoming.name} → ${displayPosition(slot.slot)}`,
      `Review ${playerInfo(outgoingId).name} (${unprojected ? "no projection" : "0.0 baseline projected points"}). ` +
        `Consider starting ${incoming.name}.`,
      `${chain.moves.length ? `${incoming.name}: projected` : "Projected"} ` +
        `${formatPoints(chain.points)} league points${estimateTag(chain.incomingId,item)} · ` +
        shortTime(incoming.team,currentSchedule),
      [chain.incomingId,outgoingId],
      {
        reason:"ZERO PROJECTION REPLACEMENT",
        affectedPlayerId:String(outgoingId),
        ...(unprojected ? {unprojectedStarter:true} : {}),
        ...chainFields(chain),
        outgoingProjection:unprojected ? null : 0,
        projectedGain:chain.points,
        incomingEstimated:projectionIsEstimate(chain.incomingId,item)
      }
    );
  }

  for (const {slot,need} of openSlots) {
    if (need !== "review" || changedSlots.has(slot.index)) continue;
    if (!hasZeroProjectionConcern(slot.id,item)) continue;

    const outgoing = playerInfo(slot.id);
    let replacementUnverified = false;
    let replacementCommitted = false;

    for (const id of bench) {
      if (!playerDatabase[id]) {
        replacementUnverified = true;
        continue;
      }

      if (!eligibleFor(id,slot.slot)) continue;
      if (confirmedTeamlessPlayer(id) || playerAlertPriority(id) === "high") continue;

      const state = currentTiming(id);

      if (state === "unknown") {
        replacementUnverified = true;
        continue;
      }

      if (!safeBench(id)) continue;

      const pts = projectedPoints(id,item);

      if (!Number.isFinite(pts)) {
        replacementUnverified = true;
        continue;
      }

      if (pts >= MIN_GAIN && usedBench.has(id)) replacementCommitted = true;
    }

    const replacementStatus =
      replacementUnverified
        ? "unverified"
        : replacementCommitted
          ? "committed"
          : "unavailable";

    const replacementGuidance =
      replacementStatus === "unverified"
        ? "Replacement data incomplete. Review roster and waiver options."
        : replacementStatus === "committed"
          ? "Qualifying replacement assigned elsewhere. Review competing lineup needs."
          : "No qualifying bench upgrade identified. Review starter and waiver options.";

    add(
      "questionable",
      outgoing.name,
      `ZERO PROJECTION · ${displayPosition(slot.slot)}`,
      replacementGuidance,
      [],
      {
        reason:"ZERO PROJECTION REVIEW",
        unresolved:true,
        replacementStatus,
        replacementGuidance,
        affectedPlayerId:String(slot.id),
        lineupSlot:slot.slot,
        outgoingProjection:0
      }
    );
    changedSlots.add(slot.index);
  }

  // 2. PROJECTED-POINTS UPGRADES, largest gain first
  for (const chain of plan.filter(entry => entry.exit.need === "optional").sort((a,b) => b.gain-a.gain)) {
    const {slot,outgoingId} = chain.exit;
    const incoming = playerInfo(chain.incomingId);
    const outgoing = playerInfo(outgoingId);
    const current = projectedPoints(outgoingId,item);

    add(
      "points",
      chain.moves.length
        ? `Start ${shortName(chain.incomingId)} over ${shortName(outgoingId)} ${inSteps(chain)}`
        : `${incoming.name} → ${displayPosition(slot.slot)}`,
      `Start ${incoming.name}; bench ${outgoing.name}.`,
      `${formatPoints(chain.points)} vs ` +
        `${formatPoints(current)} league points · ` +
        `+${formatPoints(chain.gain)} projected points` +
        estimateTag(chain.incomingId,outgoingId,item),
      [chain.incomingId,outgoingId],
      {
        ...chainFields(chain),
        outgoingProjection:current,
        projectedGain:chain.gain,
        outgoingEstimated:projectionIsEstimate(outgoingId,item),
        incomingEstimated:projectionIsEstimate(chain.incomingId,item),
        outgoingKickoff:scheduleInfo(
          outgoing.team,currentSchedule
        ).date || null
      }
    );
  }

  // 3. FLEX AND SUPER FLEX KICKOFF OPTIMIZATION
  // Enumerate before claiming slots. Matching prioritizes earlier pre-Sunday
  // deadline (Thursday, Friday or Saturday) starters, then other earlier starters,
  // with deterministic player-ID ties.
  const candidates = [];
  const diagnostics = new URLSearchParams(globalThis.location?.search || "")
    .get("flexDiagnostics") === "1";
  const trace = (flex, fixed, reason) => {
    if (diagnostics) console.debug("FLEX optimization", {
      leagueId:item.league.league_id, flexId:flex.id,
      fixedId:fixed?.id, reason
    });
  };
  const replacementFor = slot => suggestions.find(s =>
    ((s.entrySlotIndex ?? s.lineupSlotIndex) === slot.index && s.incomingPlayerId === String(slot.id)) ||
    s.moves?.some(move => move.toIndex === slot.index && move.id === String(slot.id)));
  const blocked = slot => !slot.id || slot.id === "0" ||
    (changedSlots.has(slot.index) && !replacementFor(slot)) ||
    currentTiming(slot.id) !== "upcoming" || playerAlertPriority(slot.id) === "high";
  for (const flex of slots.filter(slot => flexibleSlot(slot.slot))) {
    if (blocked(flex)) { trace(flex, null, "unavailable or prior recommendation"); continue; }
    const flexTime = Date.parse(scheduleInfo(playerInfo(flex.id).team,currentSchedule).date || "");
    for (const fixed of slots.filter(slot => !flexibleSlot(slot.slot))) {
      if (blocked(fixed)) { trace(flex, fixed, "unavailable or prior recommendation"); continue; }
      if (!eligibleFor(fixed.id,flex.slot) || !eligibleFor(flex.id,fixed.slot)) {
        trace(flex, fixed, "position eligibility"); continue;
      }
      const fixedPlayer = playerInfo(fixed.id);
      const fixedTime = Date.parse(scheduleInfo(fixedPlayer.team,currentSchedule).date || "");
      const difference = fixedTime-flexTime;
      if (!flexKickoffDifferenceEligible(difference)) {
        trace(flex, fixed, "unknown kickoff or gap <= 60 minutes"); continue;
      }
      const prerequisites = [...new Set([replacementFor(flex),replacementFor(fixed)].filter(Boolean))];
      const deadline = suggestionDeadlineSlate({earlierPlayerId:flex.id});
      if (prerequisites.length && !deadline) continue;
      candidates.push({flex,fixed,fixedPlayer,difference,flexTime,deadline,prerequisites});
    }
  }
  const selectedFlexSwaps = selectFlexSwaps(candidates);
  const selectedCandidates = new Set(selectedFlexSwaps);
  for (const candidate of candidates) {
    if (!selectedCandidates.has(candidate)) trace(candidate.flex, candidate.fixed, "compatible higher-priority assignment selected");
  }
  for (const best of selectedFlexSwaps) {
    const flex = best.flex;
    trace(flex, best.fixed, "recommended");

    const earlier = playerInfo(flex.id);
    let later = best.fixedPlayer;
    let laterId = best.fixed.id;
    let prerequisites = best.prerequisites;
    // If the fixed-slot points upgrade can wait, swap the original starters
    // first and retarget the later upgrade to FLEX. Do not force a Sunday move.
    const prior = prerequisites.length === 1 ? prerequisites[0] : null;
    if (prior?.type === "points" && !prior.moves && prior.lineupSlotIndex === best.fixed.index &&
        !isDeadlineSuggestion(prior) && eligibleFor(prior.outgoingPlayerId,flex.slot) &&
        eligibleFor(prior.incomingPlayerId,flex.slot) &&
        currentTiming(prior.outgoingPlayerId) === "upcoming" &&
        playerAlertPriority(prior.outgoingPlayerId) !== "high" &&
        flexKickoffDifferenceEligible(Date.parse(prior.outgoingKickoff || "")-best.flexTime)) {
      laterId = prior.outgoingPlayerId;
      later = playerInfo(laterId);
      prior.lineupSlot = flex.slot;
      prior.lineupSlotIndex = flex.index;
      prior.title = `${playerInfo(prior.incomingPlayerId).name} → ${displayPosition(flex.slot)}`;
      prior.afterDeadlineFlex = true;
      prior.flexDeadline = best.deadline;
      prerequisites = [];
    }
    const linked = prerequisites.length > 0;
    if (linked) prerequisites.forEach(s => {
      s[`${best.deadline}Prerequisite`] = true;
      s.flexDeadline = best.deadline;
    });
    // Display sorting keeps an ordered chain together (prerequisites, then the
    // FLEX swap, then a later upgrade that waits for it) and sorts the chain
    // as one unit against every other suggestion.
    const chainKey = linked || prior?.afterDeadlineFlex
      ? (prerequisites.find(s => s.chainKey)?.chainKey || prior?.chainKey || `flex-chain-${flex.index}`)
      : null;
    if (chainKey) {
      prerequisites.forEach(s => { s.chainKey = chainKey; });
      if (prior?.afterDeadlineFlex) prior.chainKey = chainKey;
    }

    add(
      "flex",
      `Swap ${shortName(flex.id)} ⇄ ${shortName(laterId)}`,
      `Swap with ${earlier.name} in ` +
        `${displayPosition(best.fixed.slot)}.`,
      `${shortTime(earlier.team,currentSchedule)}` +
        ` → ${shortTime(later.team,currentSchedule)}`,
      [flex.id,laterId],
      {
        deadlineDependent:linked,
        ...(best.deadline ? {flexDeadline:best.deadline} : {}),
        ...(chainKey ? {chainKey} : {}),
        earlierPlayerId:String(flex.id),
        laterPlayerId:String(laterId),
        earlierFromSlot:flex.slot,
        earlierToSlot:best.fixed.slot,
        laterFromSlot:best.fixed.slot,
        laterToSlot:flex.slot,
        earlierKickoff:scheduleInfo(
          earlier.team,currentSchedule
        ).date || null,
        laterKickoff:scheduleInfo(
          later.team,currentSchedule
        ).date || null
      }
    );

    if (prior?.afterDeadlineFlex) {
      suggestions.splice(suggestions.indexOf(prior),1);
      suggestions.push(prior);
    }
    const oldId = flex.id;
    flex.id = best.fixed.id;
    best.fixed.id = oldId;
  }

  // 4. STANDALONE AVAILABILITY WARNINGS
  for (const slot of originalSlots) {
    if (!slot.id || slot.id === "0") continue;

    const info = playerInfo(slot.id);
    const priority = confirmedTeamlessPlayer(slot.id) ? "high" : playerAlertPriority(slot.id);
    const gameState = currentTiming(slot.id);

    if (priority === "none") continue;

    if (
      gameState === "locked" ||
      (gameState === "unknown" && !confirmedTeamlessPlayer(slot.id))
    ) continue;

    
    if (priority === "high") {
      // Do not duplicate an availability warning
      // when a replacement has already been suggested.
      if (coveredAvailability.has(slot.id)) continue;

      const reasons = playerReasons(slot.id);

      let replacementUnverified = false;
      let replacementCommitted = false;

      for (const id of bench) {
        if (!playerDatabase[id]) {
          replacementUnverified = true;
          continue;
        }

        if (!eligibleFor(id,slot.slot)) continue;
        if (confirmedTeamlessPlayer(id) || playerAlertPriority(id) === "high") continue;

        const candidateState = currentTiming(id);

        if (candidateState === "unknown") {
          replacementUnverified = true;
          continue;
        }

        if (candidateState !== "upcoming") continue;

        // A verified bench player already assigned to another required
        // action is committed regardless of whether league points exist.
        // Availability status must not be inferred from optional projections.
        if (usedBench.has(id)) {
          replacementCommitted = true;
          continue;
        }

        replacementUnverified = true;
      }

      const replacementStatus =
        replacementUnverified
          ? "unverified"
          : replacementCommitted
            ? "committed"
            : "unavailable";

      const replacementGuidance =
        replacementStatus === "unverified"
          ? "Replacement options unverified. Review roster and waiver options."
          : replacementStatus === "committed"
            ? "Eligible replacement assigned to another recommendation. Review competing lineup needs."
            : "No qualifying bench replacement identified. Explore waivers or free agency.";

      add(
        "availability",
        info.name,
        `${reasons.join(" + ")} · ` +
          displayPosition(slot.slot),
        (
          (gameState === "bye" || confirmedTeamlessPlayer(slot.id))
            ? "No game this week"
            : shortTime(info.team,currentSchedule)
        ) + " · " + replacementGuidance,
        [],
        {
          reason:"UNRESOLVED AVAILABILITY",
          unresolved:true,
          replacementStatus,
          replacementGuidance,
          affectedPlayerId:String(slot.id),
          lineupSlot:slot.slot,
          availabilityReasons:[...reasons],
          kickoff:scheduleInfo(
            info.team,currentSchedule
          ).date || null
        }
      );

    } else if (
      priority === "questionable" &&
      !coveredQuestionable.has(slot.id)
    ) {
      // Optional injury alternatives must be viable, not merely eligible.
      // Do not apply this floor to required replacements or deadline starters.
      // Slates are considered in order (Thursday, Friday, Saturday); an option on
      // one slate is dominated by an equal or better later option off it.
      const MIN_DEADLINE_ALTERNATIVE = 5;
      const starterGame = scheduleInfo(info.team,currentSchedule);
      const gameOf = id => scheduleInfo(playerInfo(id).team,currentSchedule);
      const kickoffOf = id => Date.parse(gameOf(id).date);
      const viableOptions = !thursdayGame(starterGame) &&
        Number.isFinite(Date.parse(starterGame.date)) &&
        hasVerifiedNFLSchedule(currentNFLWeek,currentSchedule)
        ? bench.filter(id => !usedBench.has(id) && safeBench(id) && eligibleFor(id,slot.slot) &&
            !isQuestionable(id) && Number.isFinite(projectedPoints(id,item)) &&
            projectedPoints(id,item) >= MIN_DEADLINE_ALTERNATIVE && Number.isFinite(kickoffOf(id)))
        : [];
      let deadlineOption, optionSlate;
      for (const key of deadlineSlateKeys()) {
        if (slateGame(key,starterGame)) continue;
        deadlineOption = viableOptions.filter(id =>
            slateGame(key,gameOf(id)) &&
            kickoffOf(id) < Date.parse(starterGame.date) &&
            !viableOptions.some(later =>
              !slateGame(key,gameOf(later)) &&
              kickoffOf(later) > kickoffOf(id) && projectedPoints(later,item) >= projectedPoints(id,item)))
          .sort((a,b) => projectedPoints(b,item)-projectedPoints(a,item) || String(a).localeCompare(String(b)))[0];
        if (deadlineOption) { optionSlate = key; break; }
      }
      const reviewNote = deadlineOption
        ? ` · Review before ${shortTime(playerInfo(deadlineOption).team,currentSchedule)}: ${playerInfo(deadlineOption).name} is an eligible ${deadlineSlate(optionSlate).label} alternative (${formatPoints(projectedPoints(deadlineOption,item))} league points${estimateTag(deadlineOption,item)}). Not an assigned replacement.`
        : "";
      add(
        "questionable",
        info.name,
        `QUESTIONABLE · ${displayPosition(slot.slot)}`,
        shortTime(info.team,currentSchedule) + reviewNote,
        [],
        {
          practicePlayerId:String(slot.id),
          deadlineReviewPlayerId:deadlineOption || undefined,
          affectedPlayerId:String(slot.id),
          lineupSlot:slot.slot,
          kickoff:scheduleInfo(
            info.team,currentSchedule
          ).date || null
        }
      );
    }
  }

  // Missing projections are never ranked. If an unresolved necessary action
  // has a real Thursday, Friday or Saturday option on a deadline the action is not
  // already part of, surface the earliest such deadline as a manual review.
  if (hasVerifiedNFLSchedule(currentNFLWeek,currentSchedule)) {
    const kickoffOf = id => Date.parse(scheduleInfo(playerInfo(id).team,currentSchedule).date);
    for (const suggestion of suggestions) {
      if (!suggestion.unresolved || !suggestion.lineupSlot) continue;
      const optionSlateFor = id => {
        const key = deadlineGameSlate(scheduleInfo(playerInfo(id).team,currentSchedule));
        return key && !isSlateSuggestion(key,suggestion) ? key : null;
      };
      const option = bench.filter(id => !usedBench.has(id) && safeBench(id) &&
        eligibleFor(id,suggestion.lineupSlot) && !Number.isFinite(projectedPoints(id,item)) &&
        optionSlateFor(id))
        .sort((a,b) => kickoffOf(a)-kickoffOf(b) || String(a).localeCompare(String(b)))[0];
      if (!option) continue;
      suggestion.deadlineReviewPlayerId = option;
      suggestion.meta += ` · Review before ${shortTime(playerInfo(option).team,currentSchedule)}: ${playerInfo(option).name} is a possible ${deadlineSlate(optionSlateFor(option)).label} option, but projection is unavailable. Verify in Sleeper; not an assigned replacement.`;
    }
  }

  return suggestions;
}

// Maximum-weight assignment (Hungarian method): one player per slot, each player
// at most once. weights[slot][player] is null when he may not fill the slot.
// Returns the player for each slot, or -1 when nobody can fill it.
function bestLineupAssignment(weights) {
  const rows = weights.length;
  if (!rows) return [];
  const players = weights[0].length;
  // One blank seat per slot, so a slot can stay unfilled at zero weight.
  const columns = players+rows;
  const cost = (row,column) => column < players
    ? weights[row][column] === null ? 1e7 : -weights[row][column]
    : 0;
  const rowPrice = Array(rows+1).fill(0);
  const columnPrice = Array(columns+1).fill(0);
  const owner = Array(columns+1).fill(0);
  const previous = Array(columns+1).fill(0);

  for (let row = 1; row <= rows; row++) {
    owner[0] = row;
    let column = 0;
    const slack = Array(columns+1).fill(Infinity);
    const visited = Array(columns+1).fill(false);
    do {
      visited[column] = true;
      const current = owner[column];
      let step = Infinity;
      let next = 0;
      for (let j = 1; j <= columns; j++) {
        if (visited[j]) continue;
        const reduced = cost(current-1,j-1)-rowPrice[current]-columnPrice[j];
        if (reduced < slack[j]) { slack[j] = reduced; previous[j] = column; }
        if (slack[j] < step) { step = slack[j]; next = j; }
      }
      for (let j = 0; j <= columns; j++) {
        if (visited[j]) { rowPrice[owner[j]] += step; columnPrice[j] -= step; }
        else slack[j] -= step;
      }
      column = next;
    } while (owner[column] !== 0);
    while (column) {
      owner[column] = owner[previous[column]];
      column = previous[column];
    }
  }

  const result = Array(rows).fill(-1);
  for (let j = 1; j <= players; j++) if (owner[j]) result[owner[j]-1] = j-1;
  return result;
}

// ----------------------------------
// ACCOUNT LOADING
// ----------------------------------

// UX.1: the Players tab picture for this account (players_icon.js). Every
// loaded league counts, whatever the filters, so the picture stays put while
// filters change. nav.js shows it unless a team theme picks the player.
function updatePlayersTabPick() {
  const root = document.documentElement;
  const chooser = globalThis.SCCPlayersIcon;
  const rosters = leagueData.filter(item => !item.failed && Array.isArray(item.myRoster?.players))
    .map(item => item.myRoster.players);
  const pick = chooser && rosters.length ? chooser.choose(rosters, seasonPprRanks) : null;
  if (!pick) {
    root.removeAttribute("data-players-icon-id");
    root.removeAttribute("data-players-icon-name");
    return null;
  }
  root.setAttribute("data-players-icon-name", playerInfo(pick.id)?.name || `Player ${pick.id}`);
  root.setAttribute("data-players-icon-id", pick.id);
  return pick;
}

// GAMEDAY-LIVE.1: what GameDay (gameday.js) may read. It never writes back.
globalThis.SCCGameDayHost = {
  data() {
    return {
      username:loadedUsername,
      userId:commissionerAccountId,
      account:loadedUsername ? accountVersion : null,
      directory:playerDatabase,
      // The season being played: GameDay asks for its lineups.
      items:leagueData.filter(item => !item.failed).map(seasonItem).filter(Boolean),
      failed:leagueData.filter(item => item.failed).map(item => item.league?.name || "Unnamed league")
    };
  },
  // Same rules as selectedLeagues().
  included:item => leagueFilterIncludes(item) &&
    (!$("excludeEmptyLeagues").checked || !item.empty) &&
    playoffFilterIncludes(item),
  // The filter tile a league is counted under, or "" outside the playoffs.
  stake(item) {
    const module = globalThis.SCCPlayoffStatus;
    const row = playoffStatus(item), key = module?.filterKey(row);
    if (gameKey(row)) return gameKey(row);
    return module?.TILE_LABELS[key] ? key : "";
  },
  // This week's opponent roster in the playoffs, from the bracket (null: no
  // game or not known). undefined outside the playoffs: use the matchup rows.
  opponent(item) {
    const status = playoffStatus(item);
    return !status || ["regular","not_applicable"].includes(status.status)
      ? undefined : status.opponentRosterId ?? null;
  },
  icon:item => globalThis.SCCLeagueTypeIcons?.iconHtml(leagueType(item.league)) || ""
};

function resetDashboard() {
  commissionerAccountId = null;
  portfolioExpanded = new Set();
  portfolioHistoryCache = new Map();
  portfolioPicksCache = new Map();
  portfolioDraftCache = new Map();
  allPicksState = {status:"idle", account:null, openSlots:new Set()};
  $("portfolioAllPicks").open = false;
  renderAllPicks();
  trophyState = newTrophyState();
  seasonStoreMemo = null;
  $("portfolioTrophyCase").open = false;
  renderTrophyCase();
  globalThis.resetCommissioner?.();
  commissionerCache = new Map();
  commissionerPending = new Set();
  commissionerRunning = false;
  window.SCCTheme?.setLoadedAccount(null);
  alertViewRows.clear();
  ++mondayMiraclesRequest;
  mondayLatestSchedule = null;
  mondayMiraclesPartial = false;
  mondayMiraclesLoading = false;
  mondayMiraclesData = [];
  mondayMiraclesUnavailable = new Set();
  mondayMiraclesLoadedWeek = null;
  mondayMiraclesLoadedAccount = null;
  mondayMiraclesLastRefreshed = null;
  mondayMiraclesError = "";
  for (const id of ["mondayMiraclesPlayers", "mondayMiraclesMatchups", "mondayMiraclesNeedle", "mondayMiraclesLongShotsList"]) $(id)?.replaceChildren();
  text("mondayMiraclesLastRefreshed", "Not refreshed yet.");
  renderPortfolioHealth([]);

  leagueData = [];
  globalThis.SCCGameDay?.sync();
  updatePlayersTabPick();
  playoffStatusCache = new WeakMap();
  resetPlayoffHub();
  // Current-week NFL schedule and projection data are account-independent.
  // Preserve them when switching/resetting Sleeper accounts; refreshCurrentWeek
  // owns their freshness and clears them only while a refresh is in progress.
  seasonPprRanks = new Map();
  seasonStats = new Map();
  seasonRanksStatus = "Not loaded";
  resetPlayers();
    ++weeklyPprGeneration;
  weeklyData = new Map();
  weeklyDataFailures = new Map();
  scoreWeek = null;
  portfolioLastLoaded = null;

  for (const id of [
    "leagueCount","uniqueCount",
    "highPriorityCount","highPriorityPlayers",
    "questionableCount","questionablePlayers","highPriorityLeagues","questionableLeagues"
  ]) text(id,"--");

  for (const id of [
    "portfolioStandings",
    "highPriorityList",
    "questionableList",
    "lockedList",
    "unverifiedList",
    "suggestionsList", ...deadlineSlateKeys().map(key => `${key}SuggestionsList`)
  ]) $(id).replaceChildren();

  updateLeagueFilterCounts();
  $("refreshScores").disabled = false;

  text("scoreStatus",
    "Load your leagues to retrieve fantasy scores and weekly rosters."
  );

  text("scoreUpdated",
    "Fantasy data not yet retrieved."
  );

  renderWeeklyFantasyData();
  // A new load starts with Lineup Alerts closed.
  $("lineupAlertsSection").open = false;
  expandedAlertCards.clear();
  for (const id of ["highPrioritySummary","questionableSummary"]) $(id)?.classList.remove("alert-summary-zero");

  updatePortfolioLoadedTime();

  for (const key of deadlineSlateKeys()) {
    const section = $(`${key}SuggestionsSection`);
    section.hidden = true;
    section.classList.remove(`${key}-action-needed`, `${key}-review-clear`);
    section.open = false;
    renderDeadlineCountdown(key, false);
    renderSectionSuggestionDots(`${key}SuggestionsSectionDots`);
  }
  if ($("suggestionsLegend")) $("suggestionsLegend").hidden = true;
  text("suggestionsSectionSummary",
    "Load leagues to see current-week suggestions."
  );
  renderSectionSuggestionDots("suggestionsSectionDots");

}

async function loadLeagues() {
  const username = $("sleeperUsername").value.trim();

  if (!username) {
    text("status","Enter a Sleeper username.");
    $("sleeperUsername").focus();
    return;
  }

  const request = ++accountVersion;
  ++historyVersion;

  loadedUsername = "";
  resetDashboard();

    $("loadButton").disabled = true;
  text("status",`Looking up ${username}...`);
  globalThis.SCCAccount?.set("loading",{name:username});
  let account = null;

  renderWeeklyFantasyData();

  try {
    const user = await getData(
      `${API}/user/${encodeURIComponent(username)}`
    );

    if (request !== accountVersion) return;

    if (!user?.user_id) {
      throw new Error(`no Sleeper account is named "${username}". Check the spelling.`);
    }

    const userId = String(user.user_id);

    // SPEED.1: the two large files load next to the rosters, not after them. A failure
    // is handled where they are used.
    const directory = loadPlayerDatabase(), seasonRows = seasonStatsRows();
    for (const loading of [directory,seasonRows]) loading.catch(() => {});

    const leagues = await getData(
      `${API}/user/${userId}/leagues/nfl/${SEASON}`
    );

    if (request !== accountVersion) return;

    if (!Array.isArray(leagues)) {
      throw new Error("Invalid league response");
    }

    // Next season's leagues exist once a league here is finished or the season is over.
    const seasons = globalThis.SCCLeagueSeasons, finished = globalThis.SCCSeasonClock.leagueFinished;
    let nextLeagues = [], nextFailed = false;
    if (globalThis.SCCSeasonClock.previewRenewed() ?? (!seasonRunning() || leagues.some(finished))) {
      nextLeagues = await getData(`${API}/user/${userId}/leagues/nfl/${Number(SEASON) + 1}`).catch(() => null);
      if (request !== accountVersion) return;
      nextFailed = !Array.isArray(nextLeagues);
    }
    const entries = seasons.join(leagues,nextFailed ? [] : nextLeagues);

    text("status",
      `Loading ${entries.length} rosters...`
    );

    let done = 0;
    const progress = () => {
      if (request === accountVersion) globalThis.SCCAccount?.set("loading",{done:done++,total:entries.length});
    };
    progress();
    const results = await Promise.allSettled(
      entries.map(async ({league,old}) => {
        const [rosters,playoff,oldRosters,oldPlayoff] = await Promise.all([
          getData(
            `${API}/league/${league.league_id}/rosters`
          ),
          loadPlayoffBrackets(league),
          // Without last season's rosters its places and pick estimates are unknown.
          old && getData(`${API}/league/${old.league_id}/rosters`).catch(() => null),
          old && loadPlayoffBrackets(old)
        ]).finally(progress);

        if (!Array.isArray(rosters)) {
          throw new Error("Invalid rosters");
        }

        const myRoster = rosters.find(r =>
          String(r.owner_id) === userId ||
          (r.co_owners || []).some(
            id => String(id) === userId
          )
        );

        return {
          league,
          rosters,
          myRoster,
          playoff,
          empty:isEmptyLeague(rosters, myRoster),
          ...(Array.isArray(oldRosters) && {previous:{
            league:old,
            rosters:oldRosters,
            // The same team: its number doesn't change when a league is renewed.
            myRoster:oldRosters.find(r => String(r.roster_id) === String(myRoster?.roster_id)),
            playoff:oldPlayoff
          }})
        };
      })
    );

    if (request !== accountVersion) return;

    leagueData = results.map((result,i) =>
      result.status === "fulfilled"
        ? result.value
        : {
            league:entries[i].league,
            failed:true
          }
    );

    // AUTO-SUB DIAGNOSTIC — DEVELOPMENT ONLY
    // Runs after all league requests have completed.
    if (globalThis.NFLAutoSubs) {
      const autoSubSummary =
        NFLAutoSubs.detectAutoSubLeagues(leagueData);

      console.log("AUTO-SUB LEAGUE DIAGNOSTIC");

      console.log({
        totalLeagues: autoSubSummary.totalLeagues,
        enabledLeagues: autoSubSummary.enabledLeagues,
        totalAllowedPairs:
          autoSubSummary.totalAllowedPairs,
        unknownLeagues: autoSubSummary.unknownLeagues
      });

      console.table(
        autoSubSummary.leagues
          .filter(league => league.enabled)
          .map(league => ({
            league: league.leagueName,
            maxSubs: league.maxSubs,
            startTimeRule: league.startTimeRule,
            starterActiveRule: league.starterActiveRule
          }))
      );
    } else {
      console.warn(
        "Auto-Sub detection module not loaded"
      );
    }

    // Before the first render, so the playoff counts do not change afterwards.
    await resolvePlayoffBrackets();
    if (request !== accountVersion) return;

    commissionerAccountId = userId;
    loadedUsername = username;
    saveUsername(username);
    const goals = seasons.moveChoices(savedTradeGoals(),leagueData.map(item => item.league));
    if (goals) saveChoice(TRADE_GOALS_KEY,JSON.stringify(goals));



// Track successful league loads
trackEvent("load_leagues", {
  league_count: leagueData.filter(
    item => !item.failed
  ).length
});

    portfolioLastLoaded = new Date();
    updatePortfolioLoadedTime();

    const failed = leagueData.filter(
      x => x.failed
    ).length;

    text("status",
      `Loaded ${entries.length-failed} of ` +
        `${entries.length} leagues for ${username}.`
    );
    account = {
      name:username, avatar:user.avatar, busy:true, done:entries.length-failed, total:entries.length, at:portfolioLastLoaded,
      warning:failed ? `${failed} ${failed === 1 ? "league" : "leagues"} did not load. Try Reload.`
        : nextFailed ? `Leagues renewed for ${Number(SEASON) + 1} did not load. Try Reload.` : ""
    };
    globalThis.SCCAccount?.set("in",account);

    const named = Boolean(playerDatabase);
    renderDashboard();

    try {
      await directory;

      if (request !== accountVersion) return;

    } catch(error) {
      console.warn("Player directory:",error);

      text("status",
        "Leagues loaded, but player directory unavailable."
      );
      account.warning = "Player names did not load. Try Reload.";
    }

    // Already drawn with names.
    if (!named) renderDashboard();

    if (request === accountVersion) {
      // Rankings are independent of the selected scoring week.
      await Promise.all([
        loadSeasonPprRanks(request,seasonRows),
        refreshHistoricalData()
      ]);
    }

    // Unlock cosmetic personalization only for a current, successful account load.
    // A valid empty league list is successful; a nonempty list with every roster request failed is not.
    if (request === accountVersion && (entries.length === 0 || failed < entries.length)) {
      window.SCCTheme?.setLoadedAccount(username);
    }

  } catch(error) {
    if (request !== accountVersion) return;

    loadedUsername = "";
    account = null;
    resetDashboard();
    text("status",`Error: ${error.message}`);
    globalThis.SCCAccount?.set("error",{name:username});

    } finally {
    if (request === accountVersion) {
      $("loadButton").disabled = false;
      if (account) globalThis.SCCAccount?.set("in",{...account, busy:false});

      renderWeeklyFantasyData();
    }
  }
}



function isMondayMiraclesAvailable(now = new Date()) {
  return seasonRunning() && globalThis.MondayMatchupView.available(now,mondayLatestSchedule?.week === currentNFLWeek ? mondayLatestSchedule : currentSchedule);
}

function mondayScheduleReady() {
  return Boolean(playerDatabase && hasVerifiedNFLSchedule(currentNFLWeek,currentSchedule));
}

// Ordering only: never persist scores, roster contents, or private team names.
const mondayWatchKey = "scc-monday-watch-v1";
let mondayWatchMemory = null;
function mondayWatchState() {
  const scope = JSON.stringify([String(loadedUsername).toLowerCase(),SEASON,currentNFLWeek]);
  if (mondayWatchMemory?.scope === scope) return mondayWatchMemory;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(mondayWatchKey)); } catch (_) {}
  mondayWatchMemory = saved?.scope === scope && Array.isArray(saved.entries) && Array.isArray(saved.players)
    ? saved : {scope,entries:[],players:[]};
  return mondayWatchMemory;
}
function saveMondayWatch(state) {
  mondayWatchMemory = state;
  try { localStorage.setItem(mondayWatchKey,JSON.stringify(state)); } catch (_) {}
}

function syncMondayMiraclesAvailability() {
  const section = $("mondayMiraclesSection");
  const summary = $("mondayMiraclesSectionSummary");

  const available = isMondayMiraclesAvailable();

  if (!section || !summary) return available;

  section.classList.toggle(
    "monday-unavailable",
    !available
  );

  section.querySelector("summary")?.setAttribute(
    "aria-disabled",
    String(!available)
  );

  if (!available) {
    section.open = false;

    summary.textContent =
      "Not available until Monday morning";

  } else if (
    summary.textContent.trim() ===
      "Not available until Monday morning"
  ) {
    summary.textContent = loadedUsername
      ? "Monday matchup analysis available"
      : "Load leagues to check Monday matchups.";
  }

  return available;
}

function hasMondayNFLGames(schedule) {
  if (!(schedule instanceof Map)) return false;

  return [...schedule.values()].some(game => {
    const date = new Date(game.date);

    return (
      game.date != null &&
      Number.isFinite(date.getTime()) &&
      new Intl.DateTimeFormat("en-US", {
        timeZone:"America/Chicago",
        weekday:"long"
      }).format(date) === "Monday"
    );
  });
}

async function loadMondayNightMiracles(force = false) {
  if (!syncMondayMiraclesAvailability()) return;

  
  
  if (
    !loadedUsername ||
    !mondayScheduleReady()
  ) {
    return;
  }



  if (!hasMondayNFLGames(currentSchedule)) {
    renderMondayNightMiracles();
    return;
  }

  const M = globalThis.MondayNightMiracles;

  if (typeof M?.buildMatchup !== "function") {
    return;
  }

  
  const account = loadedUsername;
  const week = currentNFLWeek;
  let schedule = currentSchedule;
  const currentRequest = currentVersion;
  const accountRequest = accountVersion;


  const eligibleItems = leagueData.filter(item =>
    !item.failed &&
    item.league &&
    item.myRoster &&
    !M.isChopped(item.league) &&
    lineupOpen(item)
  );

  
  if (!eligibleItems.length) {
    renderMondayNightMiracles();
    return;
  }


   
  
if (
  mondayMiraclesLoading ||
  (
    !force &&
    mondayMiraclesLoadedWeek === week &&
    mondayMiraclesLoadedAccount === account
  )
) {
  return;
}

  const request = ++mondayMiraclesRequest;
  mondayMiraclesLoading = true;
  mondayMiraclesError = "";
  mondayMiraclesPartial = false;
  renderMondayNightMiracles();

  try {
    
    const items = eligibleItems;
    // Refresh the validated NFL schedule as well as Sleeper matchup totals on demand.
    // Do not mutate the global current-week snapshot from this feature-specific request.
    if (force) {
      schedule = await fetchSchedule(week);
      if (!hasMondayNFLGames(schedule)) throw new Error("Monday schedule no longer available. Previous results preserved.");
      if (request !== mondayMiraclesRequest || currentRequest !== currentVersion || accountRequest !== accountVersion) return;
    }

    const results = await Promise.allSettled(
      items.map(async item => {
        
const league = item.league;
const leagueId = String(league.league_id);


        
const base =
  `https://api.sleeper.app/v1/league/${leagueId}`;

const [matchupResponse, usersResponse] =
  await Promise.allSettled([
    fetch(`${base}/matchups/${week}`,{cache:"no-store"}),
    fetch(`${base}/users`,{cache:"no-store"})
  ]);

if (matchupResponse.status !== "fulfilled") {
  throw new Error("Matchup request failed");
}

const response = matchupResponse.value;

if (!response.ok) {
  throw new Error(
    `Matchup HTTP ${response.status}`
  );
}

const records = await response.json();

if (!Array.isArray(records)) {
  throw new Error("Invalid matchup response");
}

const freshMine = records.find(record =>
  String(record.roster_id) ===
  String(item.myRoster.roster_id)
);

if (!freshMine) {
  throw new Error(
    "Your matchup was missing from the fresh response."
  );
}

let users = [];

if (
  usersResponse.status === "fulfilled" &&
  usersResponse.value.ok
) {
  try {
    const data = await usersResponse.value.json();

    if (Array.isArray(data)) {
      users = data;
      if (accountRequest === accountVersion && commissionerAccountId) {
        const member = users.find(u => String(u?.user_id) === commissionerAccountId);
        if (typeof member?.is_owner === "boolean") {
          commissionerCache.set(leagueId, member.is_owner);
          paintCommissionerDots();
        }
      }
    }
  } catch (error) {
    console.warn(
      "Monday Miracles users unavailable:",
      league.name,
      error
    );
  }
}


// PLAYOFF.2: in the playoffs the opponent comes from Sleeper's bracket, not
// matchup_id. Byes and eliminated teams have no game that matters.
const playoffRow = playoffStatus(item);
const inPlayoffs = ["championship","consolation","bye","eliminated"].includes(playoffRow?.status);
let opponentRow;
if (inPlayoffs) {
  if (!globalThis.SCCPlayoffHub?.hasGame(playoffRow)) return null;
  opponentRow = globalThis.SCCPlayoffHub.rowFor(records, playoffRow.opponentRosterId);
  if (!opponentRow) throw new Error("Playoff opponent matchup unavailable.");
} else if (freshMine.matchup_id != null && !M.findOpponent(freshMine, records)) {
  throw new Error("Opponent matchup unavailable or ambiguous.");
}
const matchup = M.buildMatchup({
  league,
  mine: freshMine,
  records,
  opponentRow,
  myRoster: item.myRoster,

  getRoster: rosterId =>
    item.rosters?.find(roster =>
      String(roster.roster_id) ===
      String(rosterId)
    ),

  getPlayer: id => playerInfo(id),

  
  getGame: team =>
    schedule.get(
      normalizeTeam(team)
    )

});

if (!matchup) return null;
function standing(rosterId) {
  const rosters = item.rosters || [];
  const roster = rosters.find(r=>String(r.roster_id)===String(rosterId));
  if (!roster || rosters.length < 2 || rosters.length !== Number(league.total_rosters || league.settings?.num_teams || rosters.length) || rosters.some(r => {
    const x=r.settings;
    return !x || [x.wins,x.losses].some(v=>globalThis.MondayMatchupView.number(v)===null) || scoreSetting(x,"fpts")===null;
  })) return null;
  return leagueRanks({...item,myRoster:roster}).standing;
}

function teamName(rosterId) {
  const roster = item.rosters?.find(r =>
    String(r.roster_id) === String(rosterId)
  );

  const user = users.find(u =>
    String(u.user_id) ===
    String(roster?.owner_id)
  );

  return (
    user?.metadata?.team_name ||
    user?.display_name ||
    user?.username ||
    `Roster ${rosterId}`
  );
}

return {
  ...matchup,
  myTeamName: teamName(matchup.myRosterId),
  opponentTeamName: teamName(matchup.opponentRosterId),
  myRank: standing(matchup.myRosterId),
  opponentRank: standing(matchup.opponentRosterId),
  leagueSize: item.rosters?.length ?? null
};

      })
    );

    
    if (
      request !== mondayMiraclesRequest ||
      account !== loadedUsername ||
      accountRequest !== accountVersion ||
      currentRequest !== currentVersion ||
      week !== currentNFLWeek ||
      !mondayScheduleReady() ||
      !globalThis.MondayMatchupView.available(new Date(),schedule)
    ) {
      return;
    }


    
    // Retain the last good data for failed leagues while accepting successful ones.
    const failures = results.filter(result=>result.status === "rejected");
    if (failures.length === results.length) throw new Error(`${failures.length} matchup requests failed.`);
    const prior = mondayMiraclesLoadedWeek === week && mondayMiraclesLoadedAccount === account
      ? new Map(mondayMiraclesData.map(m=>[String(m.leagueId),m])) : new Map();
    const next = [];
    const unavailable = new Set();
    results.forEach((result,index)=>{
      const id = String(items[index].league.league_id);
      if (result.status === "fulfilled") {
        if (result.value) next.push(result.value);
        else if (prior.has(id)) next.push({...prior.get(id),stale:true});
      } else if (prior.has(id)) {
        next.push({...prior.get(id),stale:true});
      } else {
        unavailable.add(id);
      }
    });
    mondayMiraclesData = next;
    mondayMiraclesUnavailable = unavailable;
    mondayMiraclesLoadedWeek = week;
    mondayMiraclesLoadedAccount = account;
    mondayMiraclesPartial = failures.length > 0;
    mondayMiraclesError = failures.length ? `${failures.length} league requests failed. Previous results preserved where available; scores may be stale.` : "";
    // Cache only the validated schedule enrichment for Monday's availability window.
    mondayLatestSchedule = schedule;
    if (failures.length) return true;

    // Record successful Monday matchup refresh
    mondayMiraclesLastRefreshed = new Date();

    const refreshedLabel =
      $("mondayMiraclesLastRefreshed");

    if (refreshedLabel) {
      refreshedLabel.textContent =
        "Last refreshed: " +
        mondayMiraclesLastRefreshed.toLocaleTimeString(
          [],
          {
            hour: "numeric",
            minute: "2-digit"
          }
        );
    }


    console.log(
      "MONDAY NIGHT MIRACLES LOADED",
      {
        week,
        matchups: mondayMiraclesData.length,
        failedRequests: results.filter(
          result => result.status === "rejected"
        ).length
      }
    );
    return true;
  
  } catch (error) {
    console.warn(
      "Monday Night Miracles load failed:",
      error
    );

    if (request === mondayMiraclesRequest && accountRequest === accountVersion && currentRequest === currentVersion) {
      mondayMiraclesError = "Matchup retrieval failed. " + (mondayMiraclesLoadedWeek === week && mondayMiraclesLoadedAccount === account ? "Previous results preserved; scores may be stale." : "Retry using Refresh Scores.");
    }

    return false;


  } finally {
    if (request === mondayMiraclesRequest) {
      mondayMiraclesLoading = false;
      renderMondayNightMiracles();
      if (currentRequest !== currentVersion && accountRequest === accountVersion) void loadMondayNightMiracles();
    }
  }
}


function renderMondayMiraclesPlayers(matchups) {
  const container = $("mondayMiraclesPlayers");
  if (!container) return;
  const M = globalThis.MondayNightMiracles;
  const E = globalThis.NFL_PlayerExposure;
  if (!M || !E) return;
  const previousSection = container.querySelector(".monday-players-section");
  const sectionOpen = previousSection ? previousSection.open : true;
  const open = new Set([...container.querySelectorAll(".exposure-player[open]")].map(d => d.dataset.id));
  const focused = container.contains(document.activeElement) ? document.activeElement.closest("details")?.dataset.id || "heading" : null;
  container.replaceChildren();
  const players = M.playersToWatch(matchups).map(p => {
    const rows = side => p.appearances.filter(a => a.side === side).map(a => {
      const opponent = side === "opponent";
      const starters = opponent ? a.matchup.opponentMonday : a.matchup.myMonday;
      const raw = starters.find(x => String(x.id) === p.id)?.points;
      return { id: String(a.leagueId), name: a.leagueName,
        points: raw != null && raw !== "" && Number.isFinite(Number(raw)) ? Number(raw) : null,
        opponent: opponent ? a.matchup.opponentTeamName : "" };
    }).sort((a,b) => String(a.name).localeCompare(String(b.name)));
    return {...p, mine: rows("mine"), opponents: rows("opponent"), bench: [], ppr: null};
  });
  if (!players.length) {
    append(container, "div", "No Monday-night starters identified.", "status");
    return;
  }
  const state = mondayWatchState();
  const order = [...new Set([...state.players,...players.map(p=>p.id)])];
  saveMondayWatch({...state,players:order});
  const section = append(container, "details", "", "monday-players-section");
  section.open = sectionOpen;
  const heading = append(section, "summary", "", "monday-players-heading");
  append(heading, "h3", "Players to Watch");
  append(heading, "span", `${players.length} players`, "status");
  append(heading, "span", "", "exposure-chevron");
  const host = append(section, "div", "", "monday-exposure-list");
  const period = getStagingReportingPeriod();
  const generation = practiceSnapshotGeneration;
  const account = accountVersion;
  const week = currentNFLWeek;
  let snapshot = null;
  let pprUnavailable = false;
  function paint() {
    const expanded = new Set([...open, ...[...host.querySelectorAll("details[open]")].map(d => d.dataset.id)]);
    if (host.hasChildNodes()) {
      expanded.clear();
      host.querySelectorAll("details[open]").forEach(d => expanded.add(d.dataset.id));
    }
    const focusedId = host.contains(document.activeElement) ? document.activeElement.closest("details")?.dataset.id : null;
    host.innerHTML = E.render(players, {leagueIcon:leagueTypeIconHtml,order,prefix:"monday-player",open:expanded,showBench:false,pprUnavailable,stale:matchups.filter(m=>m.stale).map(m=>String(m.leagueId)),
      designation:p=>E.designationText(playerInfo(p.id).injury),
      practice:p=>snapshot && globalThis.NFLStagingPracticeAdapter.buildStagingPracticeCard({player_id:p.id,name:p.name,team:p.team},snapshot,period,new Date())
    }).body;
    if (focusedId) [...host.querySelectorAll("details")].find(d=>d.dataset.id===focusedId)?.querySelector("summary")?.focus({preventScroll:true});
  }
  const active = () => host.isConnected && account === accountVersion && week === currentNFLWeek && generation === practiceSnapshotGeneration;
  paint();
  if (focused === "heading") heading.focus({preventScroll:true});
  else if (focused) [...host.querySelectorAll("details")].find(d=>d.dataset.id===focused)?.querySelector("summary")?.focus({preventScroll:true});
  getWeeklyPpr(week).then(data => {
    if (!active()) return;
    players.forEach(p => { p.ppr = extractWeeklyPpr(data,p.id); });
    paint();
  }).catch(() => { if (active()) { pprUnavailable = true; paint(); } });
  if (NFL_STAGING_PREVIEW && period) getStagingPracticeSnapshot().then(data => {
    if (!active() || !stagingSnapshotMatchesCurrentPeriod(data)) return;
    snapshot = data;
    paint();
  }).catch(() => {});
}

function estimatedRemainingPoints({
  projectedTotal,
  actualPoints,
  gameState
}) {
  if (gameState === "Final") {
    return 0;
  }

  if (
    !Number.isFinite(projectedTotal) ||
    projectedTotal < 0
  ) {
    return null;
  }

  if (gameState === "Scheduled") {
    return projectedTotal;
  }

  if (gameState === "Live") {
    if (
      !Number.isFinite(actualPoints) ||
      actualPoints < 0
    ) {
      return null;
    }

    return Math.max(
      0,
      projectedTotal - actualPoints
    );
  }

  return null;
}


function renderMondayMiraclesMatchups(matchups, unavailable = []) {
  const list = $("mondayMiraclesMatchups");
  const longList = $("mondayMiraclesLongShotsList");
  const longSummary = $("mondayMiraclesLongShotsSummary");
  const V = globalThis.MondayMatchupView;
  const E = globalThis.NFL_PlayerExposure;
  if (!list || !longList || !longSummary || !V || !E) return;
  const state = mondayWatchState();
  const models = (matchups || []).map(m=>V.evaluate(m,projectedPoints));
  const result = V.watchlist(models,state.entries,{unavailable});
  saveMondayWatch({...state,entries:result.entries});

  const score = v=>V.number(v)===null?"—":V.number(v).toFixed(2);
  const tone = v=>v===null?"":v>0?"mnm-ahead":v<0?"mnm-behind":"";
  const set = (el,value)=>{const text=String(value??"");if(el.textContent!==text)el.textContent=text;};
  function kickoffText(p) {
    if (!Number.isFinite(p.kickoff)) return "Kickoff unavailable";
    return new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",hour:"numeric",minute:"2-digit"}).format(new Date(p.kickoff))+" CT";
  }
  function gameTitle(p) {
    if (!p.opponent || p.home == null) return p.team || "NFL game";
    return p.home ? `${p.opponent} @ ${p.team}` : `${p.team} @ ${p.opponent}`;
  }
  function gameStatus(p) {
    if(p.gameState==="Scheduled") return kickoffText(p);
    if(p.gameState==="Final") return "Final";
    if(p.gameState!=="Live") return "Game state unavailable";
    const progress=p.progress||{};
    const quarter=String(progress.quarter||"");
    if(["HALF","HALFTIME"].includes(quarter.toUpperCase())) return "Halftime";
    const q=quarter|| (Number.isInteger(progress.quarter_number)?`Q${progress.quarter_number}`:"");
    return [q||"Live",progress.time_remaining||"Clock unavailable"].join(" · ");
  }
  function rankText(rank,size){
    if(!Number.isInteger(rank)||rank<1) return "Standing unavailable";
    const last=rank%100, suffix=last>=11&&last<=13?"th":({1:"st",2:"nd",3:"rd"}[rank%10]||"th");
    return `${rank}${suffix} place${Number.isInteger(size)?` of ${size}`:""}`;
  }
  function tonight(el,part){
    set(el,`Tonight: ${V.signed(part.value)}${part.partial&&part.value!==null?" · Partial":part.partial?"":""}`);
  }
  function cardFor(parent,id){
    let card=[...parent.querySelectorAll(":scope > .monday-matchup-card")].find(c=>c.dataset.matchupKey===id);
    if(card) return card;
    card=append(parent,"article","","monday-matchup-card mnm-card");card.dataset.matchupKey=id;
    const heading=append(card,"header","","mnm-card-header");
    const titles=append(heading,"div","","mnm-card-titles");
    append(titles,"div","MONDAY NIGHT MIRACLES","mnm-brand");
    append(titles,"h4","","mnm-league-name");
    append(titles,"div","Best ball · best lineup so far","mnm-best-ball").hidden=true;
    const refresh=append(heading,"button","","mnm-logo-refresh");refresh.type="button";refresh.disabled=mondayMiraclesLoading||Boolean($("refreshMondayMiracles")?.disabled);refresh.title="Refresh Scores";refresh.setAttribute("aria-label","Refresh Scores");refresh.addEventListener("click",refreshMondayMiraclesManually);
    const logo=append(refresh,"img","","mnm-logo");logo.src="scc-mnm-logo.webp";logo.alt="";logo.width=32;logo.height=32;
    const teams=append(card,"div","","mnm-teams");
    function team(side){
      const el=append(teams,"div","",`mnm-team mnm-team-${side}`);
      append(el,"div","","mnm-team-name");append(el,"div","","mnm-record");
      append(el,"div","","mnm-total");append(el,"div","","mnm-tonight");
    }
    team("mine");append(teams,"div","","mnm-games");team("opponent");
    const margin=append(card,"div","","mnm-margin");
    append(margin,"div","","mnm-margin-number");
    const bar=append(margin,"div","","mnm-bar");bar.setAttribute("aria-hidden","true");append(bar,"div","","mnm-bar-fill");append(bar,"span","","mnm-zero");
    append(margin,"div","","mnm-margin-label");
    const starters=append(card,"div","","mnm-starters");
    for(const [side,label] of [["mine","MY STARTERS"],["opponent","OPPONENT STARTERS"]]){
      const col=append(starters,"div","",`mnm-starters-${side}`);append(col,"div",label,"mnm-starter-label");append(col,"div","","mnm-starter-list");
    }
    const challenge=append(card,"div","","mnm-challenge");
    append(challenge,"div","TONIGHT'S CHALLENGE","mnm-challenge-label");
    append(challenge,"div","","mnm-challenge-text");append(challenge,"div","","mnm-projection");append(challenge,"div","","mnm-lifecycle");
    const details=append(card,"details","","mnm-card-details");append(details,"summary","League-specific scoring details");append(details,"div","","mnm-detail-content");
    const lineup=append(card,"details","","mnm-card-details mnm-full-lineup");append(lineup,"summary","Full Lineups");append(lineup,"div","","mnm-lineup-content");
    append(card,"footer","Sleeper Command Center","mnm-footer");
    return card;
  }
  // Always rebuilt: comparing text alone would keep the old type icon and add another.
  function leagueHeading(el,name,leagueId){
    el.textContent=shortLeagueName(name||"Unknown league");el.title=name||"";prependLeagueTypeIcon(el,leagueId);
  }
  // Best ball: what a Monday player must beat to count, or what they add.
  function bestBallNote(p){
    if(p.out)return [`${playerInfo(p.id).injury} · not playing`,false];
    const bar=V.number(p.bar);
    if(bar===null)return ["Lineup data unavailable",false];
    if(p.gameState==="Scheduled")return [bar>0?`Counts above ${bar.toFixed(2)}`:"Every point counts",false];
    if(V.number(p.points)===null)return ["Score unavailable",false];
    if(p.adds>0)return [`Counts · adds ${p.adds.toFixed(2)}`,true];
    return [p.gameState==="Final"?"Did not count":`${(bar-p.points).toFixed(2)} short of counting`,false];
  }
  function paint(card,m,section,leagueId){
    const q=sel=>card.querySelector(sel);
    if(!m){card.hidden=false;card.classList.add("mnm-stale");leagueHeading(q(".mnm-league-name"),leagueData.find(x=>String(x.league?.league_id)===leagueId)?.league?.name,leagueId);set(q(".mnm-challenge-text"),"This matchup didn't load. Use Refresh Scores to try again.");set(q(".mnm-lifecycle"),"Data unavailable");for(const selector of [".mnm-teams",".mnm-margin",".mnm-starters",".mnm-card-details",".mnm-full-lineup",".mnm-projection",".mnm-best-ball"])q(selector).hidden=true;return;}
    for(const selector of [".mnm-teams",".mnm-margin",".mnm-starters",".mnm-card-details",".mnm-full-lineup"])q(selector).hidden=false;
    card.hidden=false;card.classList.toggle("mnm-stale",Boolean(m.stale));card.classList.toggle("mnm-decided",m.final||m.status.startsWith("Likely"));
    leagueHeading(q(".mnm-league-name"),m.leagueName,m.leagueId);
    q(".mnm-best-ball").hidden=!m.bestBall;
    for(const [side,label] of [["mine",m.bestBall?"MY PLAYERS":"MY STARTERS"],["opponent",m.bestBall?"OPPONENT PLAYERS":"OPPONENT STARTERS"]])set(q(`.mnm-starters-${side} .mnm-starter-label`),label);
    for(const [side,name,record,rank,points,part] of [["mine",m.myTeamName,m.myRecord,m.myRank,m.myPoints,m.myTonight],["opponent",m.opponentTeamName,m.opponentRecord,m.opponentRank,m.opponentPoints,m.opponentTonight]]){
      const team=q(`.mnm-team-${side}`);set(team.querySelector(".mnm-team-name"),name||"Unknown team");
      const recordEl=team.querySelector(".mnm-record");set(recordEl,`${record||"—"} · ${rankText(rank,m.leagueSize)}`);
      recordEl.className=`mnm-record ${portfolioRankColor(rank)}`;
      set(team.querySelector(".mnm-total"),score(points));const tonightEl=team.querySelector(".mnm-tonight");tonightEl.hidden=m.pregame;tonight(tonightEl,part);
    }
    const games=q(".mnm-games");games.replaceChildren();
    const all=[...m.myMonday,...m.opponentMonday];const unique=new Map();
    for(const p of all){const id=p.gameId??`${gameTitle(p)}:${p.kickoff}`;if(!unique.has(id))unique.set(id,p);}
    for(const p of unique.values()){const game=append(games,"div","","mnm-game");append(game,"div",gameTitle(p));append(game,"div",gameStatus(p));}
    if(!unique.size)append(games,"div","NFL game unavailable");
    const margin=q(".mnm-margin-number");set(margin,V.signed(m.margin));margin.className=`mnm-margin-number ${tone(m.margin)}`;
    const fill=q(".mnm-bar-fill");fill.className=`mnm-bar-fill ${tone(m.margin)}`;fill.style.width=`${m.bar}%`;fill.style.left=`${m.margin<0?50-m.bar:50}%`;
    set(q(".mnm-margin-label"),m.margin===null?"Current margin unavailable":m.margin===0?"Currently tied":`Current ${m.margin>0?"lead":"deficit"} · ${Math.abs(m.margin).toFixed(2)} points`);
    for(const [side,players] of [["mine",m.myMonday],["opponent",m.opponentMonday]]){
      const col=q(`.mnm-starters-${side} .mnm-starter-list`);col.replaceChildren();
      if(!players.length)append(col,"div","None","mnm-player-name");
      for(const p of players){const row=append(col,"div","","mnm-player-name");append(row,"span",p.name);const badge=append(row,"span");badge.innerHTML=E.positionBadge(p.position);if(!m.pregame&&!p.out)append(row,"span",score(p.points),"mnm-player-score");
        if(m.bestBall){const [note,counts]=bestBallNote(p);append(col,"div",note,`mnm-player-note${counts?" mnm-player-counts":""}`);}}
    }
    set(q(".mnm-challenge-text"),m.challenge);
    const projected=q(".mnm-projection");projected.hidden=!m.pregame;
    set(projected,m.projectedMargin===null?"Projected final margin unavailable":`Projected final margin: ${V.signed(m.projectedMargin)} · PPR estimate`);projected.className=`mnm-projection ${tone(m.projectedMargin)}`;
    set(q(".mnm-lifecycle"),`${m.stale?"Stale · ":""}${section==="long"&&m.status==="Upcoming"?"Long Shot · Upcoming":m.status}`);
    const detail=q(".mnm-detail-content");detail.replaceChildren();
    for(const [label,players] of [[m.bestBall?"My players":"My starters",m.myMonday],[m.bestBall?"Opponent players":"Opponent starters",m.opponentMonday]]){
      append(detail,"div",label,"mnm-detail-label");
      if(!players.length)append(detail,"div","None");
      for(const p of players){const line=append(detail,"div","","mnm-detail-line");append(line,"span",`${p.name} · ${gameTitle(p)} · ${gameStatus(p)}`);append(line,"strong",score(p.points));}
    }
    append(detail,"div","Sleeper league-specific points. Unknown values are not zero.","mnm-footer");
    const lineup=q(".mnm-lineup-content");lineup.replaceChildren();
    const labels=append(lineup,"div","","mnm-lineup-labels");
    append(labels,"span",m.bestBall?"MY BEST LINEUP":"MY STARTERS");append(labels,"span",m.bestBall?"OPPONENT BEST LINEUP":"OPPONENT STARTERS");
    function lineupName(row, player) {
      const el=append(row,"span","","mnm-lineup-name");
      const name=player.name;
      append(el,"span",name,"mnm-lineup-full-name");
      const parts=name.split(/\s+/);
      const short=parts.length>1 && !/^(Empty slot|Player )/.test(name)?`${parts[0][0]}. ${parts.slice(1).join(" ")}`:name;
      append(el,"span",short,"mnm-lineup-short-name");el.title=name;
    }
    for(const r of m.fullLineup||[]){
      const row=append(lineup,"div","","mnm-lineup-row");
      lineupName(row,r.mine);append(row,"strong",score(r.mine.points));
      const slot=append(row,"span","","mnm-lineup-slot");slot.innerHTML=E.positionBadge(r.slot);
      append(row,"strong",score(r.opponent.points));lineupName(row,r.opponent);
    }
    if(!m.fullLineup?.length)append(lineup,"div","Starting lineups unavailable.","mnm-footer");
    const totals=append(lineup,"div","","mnm-lineup-labels mnm-lineup-totals");
    append(totals,"strong",score(m.myPoints));append(totals,"span","TOTAL");append(totals,"strong",score(m.opponentPoints));
    append(lineup,"div",m.bestBall?"Best lineup from points scored so far. Changes as Monday players pass someone.":"Actual league points · — unavailable","mnm-footer");
  }
  let heading=list.querySelector(":scope > h3");if(!heading)heading=append(list,"h3","Matchups to Watch");
  const expected=new Set(result.cards.map(e=>e.id));
  for(const host of [list,longList])for(const el of host.querySelectorAll(":scope > .monday-matchup-card"))if(!expected.has(el.dataset.matchupKey))el.remove();
  const counts={watch:0,long:0};
  // A league that returns (filter turned back on) goes back to its tracked place;
  // cards already in order are never moved, so focus and open details survive.
  const lastCard=new Map();
  function place(host,card){
    const cards=[...host.querySelectorAll(":scope > .monday-matchup-card")];
    const last=lastCard.get(host);const slot=last?cards.indexOf(last)+1:0;
    if(cards[slot]!==card)cards[slot].before(card);
    lastCard.set(host,card);
  }
  for(const {section,model,id,leagueId} of result.cards){const host=section==="watch"?list:longList;const card=cardFor(host,id);place(host,card);paint(card,model,section,leagueId);counts[section]++;}
  set(heading,`Matchups to Watch · ${counts.watch}`);
  let empty=list.querySelector(":scope > .mnm-empty");if(!empty)empty=append(list,"div","","status mnm-empty");empty.hidden=counts.watch>0;
  set(empty,counts.long?"Other qualifying matchups are under Long Shots.":"No qualifying Monday matchups identified.");
  set(longSummary,`${counts.long} long shots`);
  const longSection=$("mondayMiraclesLongShots");if(longSection)longSection.hidden=!counts.long;
}

async function refreshMondayMiraclesManually() {
  if (!syncMondayMiraclesAvailability()) return;

  const button = $("refreshMondayMiracles");

  if (mondayMiraclesLoading || button?.disabled) return;
  document.querySelectorAll(".mnm-logo-refresh").forEach(el=>{el.disabled=true;});

  if (button) {
    button.disabled = true;
    button.textContent = "Refreshing...";
  }

  try {
    weeklyPprCache.delete(`${SEASON}:${currentNFLWeek}`);
    await loadMondayNightMiracles(true);
  } finally {
    if (button) {
      button.textContent = "Refresh Scores";
      renderMondayNightMiracles();
    }
  }
}

function renderMondayNightMiracles() {
  if (!syncMondayMiraclesAvailability()) return;

  const summary = $("mondayMiraclesSectionSummary");
  const status = $("mondayMiraclesStatus");

  if (!summary || !status) return;
  status.hidden = false;

  const module = globalThis.MondayNightMiracles;

  if (
    typeof module?.buildMatchup !== "function" ||
    typeof module?.playersToWatch !== "function"
  ) {
    summary.textContent =
      "Monday Night Miracles unavailable.";

    status.textContent =
      "Monday Night Miracles module not loaded.";

    return;
  }

  if (!loadedUsername) {
    summary.textContent =
      "Load leagues to check Monday matchups.";

    status.textContent =
      "Load your Sleeper leagues to continue.";

    return;
  }

  if (
    hasVerifiedNFLSchedule(
      currentNFLWeek,
      currentSchedule
    ) &&
    !hasMondayNFLGames(currentSchedule)
  ) {
    summary.textContent =
      "No Monday NFL games this week.";

    status.textContent =
      "Monday Night Miracles has no games to analyze this week.";

    $("mondayMiraclesPlayers")?.replaceChildren();
    $("mondayMiraclesNeedle")?.replaceChildren();
    $("mondayMiraclesMatchups")?.replaceChildren();
    $("mondayMiraclesLongShotsList")?.replaceChildren();

    return;
  }

  const eligible = leagueData.filter(item =>
    !item.failed &&
    item.league &&
    item.myRoster &&
    !module.isChopped(item.league) &&
    lineupOpen(item) &&
    playoffFilterIncludes(item)
  );
  // PLAYOFF.1: matchups load for every league; the playoff filter applies
  // at render time so changing a box never needs a new Monday request.
  const visibleMondayMatchups = mondayMiraclesData.filter(m =>
    playoffFilterIncludesLeagueId(m.leagueId)
  );

  
const loaded = mondayMiraclesLoadedWeek === currentNFLWeek &&
    mondayMiraclesLoadedAccount === loadedUsername;
  const ready = mondayScheduleReady();
  const button = $("refreshMondayMiracles");
  if (button) button.disabled = mondayMiraclesLoading || !ready;
  document.querySelectorAll(".mnm-logo-refresh").forEach(el=>{el.disabled=mondayMiraclesLoading||!ready;});
  summary.textContent = mondayMiraclesLoading ? "Loading Monday matchups..." : loaded
    ? `${visibleMondayMatchups.length} Monday matchups · ${eligible.length} eligible leagues${mondayMiraclesPartial?" · Partial":""}`
    : `${eligible.length} eligible leagues · Monday matchup analysis pending`;
  status.textContent = mondayMiraclesLoading ? "Checking Monday-night starters and opponents..."
    : mondayMiraclesError || (!ready ? "Waiting for current NFL schedule and player data."
      : loaded ? "" : !eligible.length ? "No eligible leagues available for Monday analysis." : "Monday matchup analysis pending.");
  status.hidden = !status.textContent;
  if (loaded && mondayMiraclesLoading) return;
  if (loaded && mondayMiraclesError && !mondayMiraclesPartial) return;

    // Clear previous Players to Watch results
  
  // Keep keyed matchup cards mounted across successful refreshes.

  if (
    mondayMiraclesLoadedWeek === currentNFLWeek &&
    mondayMiraclesLoadedAccount === loadedUsername
  ) {
    renderMondayMiraclesPlayers(
      visibleMondayMatchups
    );

    renderMondayMiraclesMatchups(
      visibleMondayMatchups,
      [...mondayMiraclesUnavailable].filter(playoffFilterIncludesLeagueId)
    );
  } else {
    $("mondayMiraclesPlayers")?.replaceChildren();
    $("mondayMiraclesMatchups")?.replaceChildren();
    $("mondayMiraclesLongShotsList")?.replaceChildren();
  }
}


function validateAutoSubRosterCapacity(item) {
  const roster = item?.myRoster;
  const league = item?.league;
  const settings = league?.settings;

  function validLimit(value) {
    return (
      value != null &&
      value !== "" &&
      Number.isInteger(Number(value)) &&
      Number(value) >= 0
    );
  }

  if (
    !Array.isArray(roster?.players) ||
    !Array.isArray(league?.roster_positions) ||
    !league.roster_positions.length ||
    !validLimit(settings?.reserve_slots) ||
    !validLimit(settings?.taxi_slots)
  ) {
    return {
      verified: false,
      eligible: false,
      reason: "Roster capacity unverified."
    };
  }

  const players = new Set(
    roster.players.map(String)
  );

  const reserve = new Set(
    (roster.reserve || []).map(String)
  );

  const taxi = new Set(
    (roster.taxi || []).map(String)
  );

  // Reject inconsistent roster membership data.
  if (
    [...reserve].some(id =>
      !players.has(id) || taxi.has(id)
    ) ||
    [...taxi].some(id => !players.has(id))
  ) {
    return {
      verified: false,
      eligible: false,
      reason: "Roster membership unverified."
    };
  }

  const regularPlayers = [...players].filter(
    id => !reserve.has(id) && !taxi.has(id)
  ).length;

  const regularLimit =
    league.roster_positions.length;

  const reserveLimit =
    Number(settings.reserve_slots);

  const taxiLimit =
    Number(settings.taxi_slots);

  const issues = [];

  if (regularPlayers > regularLimit) {
    issues.push("Regular roster over limit");
  }

  if (reserve.size > reserveLimit) {
    issues.push("IR over limit");
  }

  if (taxi.size > taxiLimit) {
    issues.push("Taxi squad over limit");
  }

  return {
    verified: true,
    eligible: issues.length === 0,
    reason: issues.join(" · "),
    regularPlayers,
    regularLimit,
    reservePlayers: reserve.size,
    reserveLimit,
    taxiPlayers: taxi.size,
    taxiLimit
  };
}



function formatAutoSubTime(value) {
  if (value == null || value === "") return "—";

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "—";
  }

  return date.toLocaleString("en-US", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true
  });
}

function autoSubGameDetails(playerId) {
  const player = playerInfo(playerId);

  const game = currentSchedule.get(
    player?.team
  );

  if (!game?.date) {
    return "Game unavailable";
  }

  const opponent = game.opponent
    ? `${game.home === true
        ? "vs"
        : game.home === false
        ? "@"
        : ""} ${game.opponent}`.trim()
    : "Opponent TBD";

  return `${opponent} · ` +
    formatAutoSubTime(game.date);
}

function autoSubRuleSummary(settings) {
  const max = settings?.max_subs;
  const timeRule =
    settings?.sub_start_time_eligibility;
  const activeRule =
    settings?.sub_lock_if_starter_active;

  const count = Number(max);

  const limit =
    max != null &&
    max !== "" &&
    Number.isInteger(count) &&
    count > 0
      ? `${count} Auto-Sub${count === 1 ? "" : "s"}`
      : "Limit unverified";

  const timing =
    timeRule === 0 || timeRule === "0"
      ? "Earlier subs allowed"
      : timeRule === 1 || timeRule === "1"
      ? "No earlier subs"
      : "Timing rule unverified";

  const active =
    activeRule === 0 || activeRule === "0"
      ? "Unused sub can unlock"
      : activeRule === 1 || activeRule === "1"
      ? "Unused sub stays locked"
      : "Sub lock rule unknown";

  return `${limit} · ${timing} · ${active}`;
}




function renderAutoSubs() {
  const list = $("autoSubsList");
  const status = $("autoSubsStatus");
  const summary = $("autoSubsSectionSummary");

  if (!list || !status || !summary) return;

  list.replaceChildren();

  const detector = globalThis.NFLAutoSubs;
  const rosterModule =
    globalThis.NFLAutoSubRecommendations;
  const scheduleModule =
    globalThis.NFLAutoSubSchedule;
  const optimizer =
    globalThis.NFLAutoSubOptimizer;

  const lineupOptimizer =
    globalThis.NFLAutoSubLineupOptimizer;

  if (
    typeof detector?.detectAutoSubLeagues !== "function"
  ) {
    status.textContent =
      "Auto-Sub detection module unavailable.";
    summary.textContent =
      "Auto-Sub information unavailable.";
    return;
  }

  const items = selectedLeagues().filter(
    item => !item.failed && lineupOpen(item)
  );

  const detected =
    detector.detectAutoSubLeagues(items);

  const enabled = detected.leagues.filter(
    league => league.enabled && league.verified
  );

  summary.textContent =
    `${enabled.length} enabled leagues · ` +
    `${detected.totalAllowedPairs} maximum pairings`;

  if (!enabled.length) {
    status.textContent =
      "No Auto-Sub-enabled leagues in selected leagues.";
    return;
  }

  
  const modulesReady =
    typeof rosterModule?.getRosterCandidates ===
      "function" &&
    typeof rosterModule?.eligibleForSlot ===
      "function" &&
    typeof scheduleModule?.evaluatePlayerPair ===
      "function" &&
    typeof optimizer?.optimizePairings ===
      "function" &&
    typeof lineupOptimizer?.generateCombinedLineups ===
      "function" &&
    typeof lineupOptimizer?.selectBestLineup ===
      "function";

  const period =
    typeof currentNFLReportingPeriod !== "undefined"
      ? currentNFLReportingPeriod
      : null;

  const periodMatches =
    period &&
    Number(period.week) === Number(currentNFLWeek) &&
    Number(period.season) === Number(SEASON) &&
    String(period.season_type).toLowerCase() ===
      "regular";

  
  // Validate schedule coverage, including verified bye teams.
  const scheduleCoverageReady =
    hasVerifiedNFLSchedule(currentNFLWeek,currentSchedule);

  const dataReady =
    modulesReady &&
    currentDataReady &&
    periodMatches &&
    scheduleCoverageReady &&
    currentProjections instanceof Map &&
    currentProjections.size > 0;


  
  
  status.textContent = dataReady
    ? "All times local. Generic PPR projections. Existing assignments unverified. Confirm in Sleeper."
    : "Recommendations unavailable until current NFL data is verified.";



  for (const league of enabled) {
    const row = append(
      list, "div", "", "auto-sub-league"
    );

    
    const leagueItem = items.find(entry =>
      String(entry.league?.league_id) ===
      String(league.leagueId)
    );

    const leagueHeader = append(
      row, "div", "", "auto-sub-league-header"
    );

    prependLeagueTypeIcon(append(
      leagueHeader, "strong",
      league.leagueName
    ), league.leagueId);

    if (leagueItem?.myRoster) {
      const ranks = leagueRanks(leagueItem);

      const standing = append(
        leagueHeader, "div", "",
        "auto-sub-league-standing"
      );

      append(
        standing, "span",
        ranks.record || "—",
        "status"
      );

      append(
        standing, "span",
        ordinal(ranks.standing),
        `auto-sub-league-place ${portfolioRankColor(ranks.standing)}`
      );
    }

    append(
      row, "div",
      autoSubRuleSummary(
        leagueItem?.league?.settings
      ),
      "status auto-sub-league-rules"
    );


    if (!dataReady) {
      append(
        row, "div",
        "Current-week recommendation data unavailable.",
        "status"
      );
      continue;
    }

    const item = items.find(entry =>
      String(entry.league?.league_id) ===
        league.leagueId
    );

    if (!item?.myRoster) {
      append(
        row, "div",
        "Your roster is unavailable.",
        "status"
      );
      continue;
    }

    const capacity =
      validateAutoSubRosterCapacity(item);

    if (!capacity.verified || !capacity.eligible) {
      append(
        row, "div",
        capacity.verified
          ? `${capacity.reason}. Resolve in Sleeper before assigning Auto-Subs.`
          : "Roster capacity unverified. Check roster in Sleeper.",
        "status"
      );

      continue;
    }


    try {
      const roster =
        rosterModule.getRosterCandidates(
          item.myRoster,
          item.league.roster_positions,
          playerInfo
        );

      if (!roster) {
        append(
          row, "div",
          "Unable to evaluate roster eligibility.",
          "status"
        );
        continue;
      }

      
      
      // Use one consistent evaluation time for all
      // original and alternative lineup calculations.
      const now = Date.now();

      function isEligible(player, slot) {
        return rosterModule.eligibleForSlot(
          player?.eligible?.length
            ? player.eligible
            : player?.position,
          slot
        );
      }

      // Only move players whose games have not started.
      // Missing or uncertain schedule data blocks movement.
      function canMove(starter) {
        const game = currentSchedule.get(
          starter.player?.team
        );

        if (!game?.date) return false;

        const kickoff = Date.parse(game.date);

        return (
          String(game.state).trim().toLowerCase() ===
            "scheduled" &&
          Number.isFinite(kickoff) &&
          kickoff > now
        );
      }

      function evaluateLineup(
        lineup,
        minProjection = 2
      ) {
        const pairings = optimizer.optimizePairings({
          starters: lineup,
          bench: roster.bench,
          maxSubs: league.maxSubs,
          minProjection,

          getKickoff: player =>
            currentSchedule.get(player?.team)?.date
            ?? null,

          getProjection: id =>
            currentProjections.get(String(id)),

          isEligible: (starter, sub) =>
            isEligible(sub.player, starter.slot),

          evaluateTiming: (starter, sub) =>
            scheduleModule.evaluatePlayerPair({
              starter: starter.player,
              substitute: sub.player,
              schedule: currentSchedule,
              settings: item.league.settings,
              now
            })
        });

        return {
          lineup,
          pairings,
          score: pairings.reduce(
            (sum, p) => sum + p.score, 0
          ),
          projectedPPR: pairings.reduce(
            (sum, p) => sum + p.projectedPPR, 0
          )
        };
      }

      // Preserve the original unfiltered comparison
      // so lineup improvements are not overstated.
      const originalBaseline =
        evaluateLineup(roster.starters, 0);

      // Only meaningful substitutes are displayed.
      const original =
        evaluateLineup(roster.starters, 2);

      const candidates =
        lineupOptimizer.generateCombinedLineups({
          starters: roster.starters,
          isEligible,
          canMove,
          maxSwaps: 3
        });

      const alternatives = candidates.map(candidate => ({
        ...candidate,
        ...evaluateLineup(candidate.lineup, 2)
      }));

      const selection =
        lineupOptimizer.selectBestLineup({
          original: originalBaseline,
          alternatives,
          minPPRGain: 2,
          minPriorityGain: 0.10
        });

      const chosen = selection?.lineupChanged
        ? selection
        : {
            ...original,
            moves: [],
            lineupChanged: false,
            pprGain: 0,
            scoreGain: 0
          };

      const pairings = chosen.pairings;


      
      // Track successfully evaluated leagues
      // for actionable recommendation sorting.
      row.dataset.recommendationCount =
        String(pairings.length);

      if (!pairings.length) {
        append(
          row, "div",
          "No eligible upcoming pairings identified.",
          "status"
        );
        continue;
      }

       
      // Show lineup adjustments before the recommended
      // Auto-Sub assignments.
      if (chosen.lineupChanged) {
        const adjustment = append(
          row, "div", "",
          "auto-sub-lineup-adjustment"
        );

        append(
          adjustment, "strong",
          "Lineup adjustment"
        );

        for (const move of chosen.moves) {
          append(
            adjustment, "div",
            `${move.playerName}: ` +
            `${move.fromSlot} → ${move.toSlot}`,
            "auto-sub-lineup-move"
          );
        }

        append(
          adjustment, "div",
          `+${chosen.pprGain.toFixed(2)} ` +
          "potential replacement PPR",
          "auto-sub-lineup-gain"
        );

        
        const moveDeadlines = chosen.moves.map(move => {
          const player = roster.starters[
            move.fromIndex
          ]?.player;

          return Date.parse(
            currentSchedule.get(player?.team)?.date
          );
        });

        const deadline = Math.min(
          ...moveDeadlines,
          ...pairings.map(p => p.deadline)
        );

        if (Number.isFinite(deadline)) {
          
          append(
            adjustment, "div",
            "Complete moves & assignments before: " +
            formatAutoSubTime(deadline),
            "status auto-sub-deadline"
          );

        }
      }



      for (const pairing of pairings) {
        const detail = append(
          row, "div", "", "auto-sub-suggestion"
        );

        
        const starterLine = append(
          detail, "div", "",
          "auto-sub-player-line"
        );

        const injuryLabel =
          pairing.starterStatus === "doubtful"
            ? "D" : "Q";

        append(
          starterLine, "span",
          `${pairing.starterName} · ${injuryLabel}`,
          "auto-sub-starter-name"
        );

        append(
          starterLine, "span",
          autoSubGameDetails(pairing.starterId),
          "status auto-sub-game-details"
        );

        const substituteLine = append(
          detail, "div", "",
          "auto-sub-player-line"
        );

        append(
          substituteLine, "span",
          `→ ${pairing.substituteName}`,
          "auto-sub-substitute-name"
        );

        append(
          substituteLine, "span",
          autoSubGameDetails(pairing.substituteId),
          "status auto-sub-game-details"
        );

        append(
          substituteLine, "strong",
          pairing.projectedPPR.toFixed(2),
          "auto-sub-player-projection"
        );

        if (pairing.directBackup) {
          append(
            detail, "div",
            "Potential direct backup",
            "status auto-sub-backup-note"
          );
        }

      

        
        append(
          detail, "div",
          `Deadline: ${formatAutoSubTime(pairing.deadline)}`,
          "status auto-sub-deadline"
        );


       
      }
    } catch (error) {
      console.warn(
        "Auto-Sub recommendation failed:",
        league.leagueName,
        error
      );

      
      append(
        row, "div",
        "Recommendations unavailable for this league.",
        "status"
      );
    }
  }

  // Prioritize actionable leagues without hiding
  // leagues that have no recommendations.
  const leagueRows = [...list.children].filter(
    row => row.classList.contains("auto-sub-league")
  );

  function leaguePriority(row) {
    const count = row.dataset.recommendationCount;

    if (count === undefined) return 1;

    return Number(count) > 0 ? 0 : 2;
  }

  leagueRows.sort((a, b) =>
    leaguePriority(a) - leaguePriority(b)
  );

  for (const row of leagueRows) {
    list.appendChild(row);
  }

  if (dataReady) {
    const recommendationCount = leagueRows.reduce(
      (sum, row) =>
        sum + Number(
          row.dataset.recommendationCount || 0
        ),
      0
    );

    const actionableLeagues = leagueRows.filter(
      row => Number(
        row.dataset.recommendationCount || 0
      ) > 0
    ).length;

    summary.textContent =
      `${recommendationCount} recommendations · ` +
      `${actionableLeagues} of ${enabled.length} ` +
      "enabled leagues";
  }
}



// ----------------------------------
// PLAYER EXPOSURE
// ----------------------------------

function exposureData(items,mode=rosterMode) {
  const exposure = new Map();

  const totals = {
    spots:0,starting:0,bench:0,
    ir:0,taxi:0,included:0,missing:0
  };

  for (const item of items) {
    if (!item.myRoster) {
      totals.missing++;
      continue;
    }

    const leagueId = String(item.league.league_id);
    const teamRecord = leagueRecord(item);
    const priority = leaguePriorityData(item);
    const match = weeklyMatchup(leagueId);

    if (
      mode === "weekly" &&
      (
        scoreWeek !== Number($("gameWeek").value) ||
        !match
      )
    ) {
      totals.missing++;
      continue;
    }

    const roster = item.myRoster;

    const players = mode === "weekly"
      ? (match.players || []).map(String)
      : (roster.players || []).map(String);

    const starters = new Set(
      (
        mode === "weekly"
          ? match.starters
          : roster.starters || []
      ).map(String)
    );

    const ir = new Set(
      (roster.reserve || []).map(String)
    );

    const taxi = new Set(
      (roster.taxi || []).map(String)
    );

    totals.included++;

    for (const id of new Set(players)) {
      if (!id || id === "0") continue;

      const status = starters.has(id)
        ? "Starting"
        : mode === "weekly"
        ? "Not Starting"
        : ir.has(id)
        ? "IR"
        : taxi.has(id)
        ? "Taxi"
        : "Bench";

      if (!exposure.has(id)) {
        exposure.set(id,{
          ...playerInfo(id),
          owned:0,starting:0,bench:0,
          reserve:0,taxi:0,leagues:[]
        });
      }

      const p = exposure.get(id);
      p.owned++;

      if (status === "Starting") {
        p.starting++;
        totals.starting++;
      } else if (status === "IR") {
        p.reserve++;
        totals.ir++;
      } else if (status === "Taxi") {
        p.taxi++;
        totals.taxi++;
      } else {
        p.bench++;
        totals.bench++;
      }

      totals.spots++;

      p.leagues.push({
        id:leagueId,
        name:item.league.name || "Unnamed league",
        status,
        teamRecord,
        ...priority
      });
    }
  }

  
// Rostership, position, position rank
const positionOrder = {
  QB: 0,
  RB: 1,
  WR: 2,
  TE: 3,
  K: 4,
  DEF: 5,
  DST: 5
};

const sortedPlayers = [...exposure.values()].sort(
  (a, b) => {
    // 1. Rostership: highest first
    if (a.owned !== b.owned) {
      return b.owned - a.owned;
    }

    // 2. Position: QB, RB, WR, TE, etc.
    const aPosition = String(a.position).toUpperCase();
    const bPosition = String(b.position).toUpperCase();

    const aOrder = positionOrder[aPosition] ?? 99;
    const bOrder = positionOrder[bPosition] ?? 99;

    if (aOrder !== bOrder) {
      return aOrder - bOrder;
    }

    // 3. Season-to-date PPR position rank
    const aRank = seasonPprRanks.get(a.id)?.value;
    const bRank = seasonPprRanks.get(b.id)?.value;

    const aValue = Number.isFinite(aRank)
      ? aRank
      : Infinity;

    const bValue = Number.isFinite(bRank)
      ? bRank
      : Infinity;

    if (aValue !== bValue) {
      return aValue - bValue;
    }

    // 4. Alphabetical tiebreaker
    return a.name.localeCompare(b.name);
  }
);

return {
  totals,
  players: sortedPlayers
};

}

// ----------------------------------
// CURRENT-WEEK LINEUP ALERTS
// ----------------------------------

function collectLineupAlerts(items) {
  const groups = {
    high:new Map(),
    questionable:new Map(),
    locked:new Map(),
    unverified:new Map()
  };

  if (!playerDatabase) return groups;

  for (const item of items) {
    if (
      !item.myRoster ||
      isEliminatedChoppedRoster(item) ||
      (
        Array.isArray(item.myRoster.players) &&
        item.myRoster.players.length === 0
      )
    ) continue;

    const leagueId = String(item.league.league_id);
    const leagueName =
      item.league.name || "Unnamed league";
    const leagueMetadata = {
      id:leagueId,
      name:leagueName,
      teamRecord:globalThis.NFL_PlayerExposure.teamRecord(
        item.league,item.myRoster,item.rosters
      ),
      isChopped:leagueType(item.league) === "Chopped",
      ...leaguePriorityData(item)
    };

    const starters = new Set(
      (item.myRoster.starters || [])
        .map(String)
        .filter(id => id && id !== "0")
    );

    for (const id of starters) {
      const info = playerInfo(id);
      if (!leagueFilter.kickers && info.position === "K") continue;
      const zeroProjection =
        hasZeroProjectionConcern(id) &&
        !isBestBall(item.league) &&
        !isEliminatedChoppedRoster(item);

      const priority = zeroProjection
        ? "questionable"
        : playerAlertPriority(id);

      if (priority === "none") continue;

      const state = confirmedTeamlessPlayer(id) ? "no_game" : currentDataReady
        ? currentTiming(id)
        : "unknown";

      const category =
        state === "locked" ? "locked" :
        state === "unknown" ? "unverified" :
        priority === "high" ? "high" :
        "questionable";

      const map = groups[category];

      if (!map.has(id)) {
        map.set(id,{
          ...info,
          priority,
          reasons:zeroProjection
            ? ["ZERO PROJECTION"]
            : playerReasons(id),
          leagues:[],
          gameTime:["bye","no_game"].includes(state)
            ? "No game this week"
            : currentDataReady
              ? shortTime(info.team,currentSchedule)
              : "Schedule unavailable"
        });
      }

      map.get(id).leagues.push(leagueMetadata);
    }
  }

  return groups;
}



/* NFL practice snapshot — independent of league loading. */

const PRACTICE_SNAPSHOT_TTL = 5 * 60 * 1000;

let practiceTeamRegistryPromise = null;

function getPracticeTeamRegistry() {
  if (!practiceTeamRegistryPromise) {
    practiceTeamRegistryPromise = getData(
      "./nfl_team_sources.json"
    ).then(data => {
      if (
        data?.schema_version !== 1 ||
        !data.teams ||
        typeof data.teams !== "object" ||
        Array.isArray(data.teams)
      ) {
        throw new Error(
          "Invalid NFL team source registry"
        );
      }

      return data;
    }).catch(error => {
      practiceTeamRegistryPromise = null;

      console.warn(
        "Practice source registry unavailable:",
        error.message
      );

      return null;
    });
  }

  return practiceTeamRegistryPromise;
}

let practiceSnapshotPromise = null;
let practiceSnapshotLoadedAt = null;
let practiceLastGoodSnapshot = null;
let practiceSnapshotRefreshError = null;

// Development-only staging snapshot.
let stagingPracticeSnapshotPromise = null;
let stagingPracticeSnapshotLoadedAt = null;
let stagingPracticeLastGoodSnapshot = null;
let stagingPracticeRefreshError = null;
let practiceSnapshotGeneration = 0;

function invalidatePracticeSnapshotCaches() {
  ++practiceSnapshotGeneration;

  practiceSnapshotPromise = null;
  practiceSnapshotLoadedAt = null;
  practiceLastGoodSnapshot = null;
  practiceSnapshotRefreshError = null;

  stagingPracticeSnapshotPromise = null;
  stagingPracticeSnapshotLoadedAt = null;
  stagingPracticeLastGoodSnapshot = null;
  stagingPracticeRefreshError = null;

  practiceRefreshLastAttempt = null;
  practiceRefreshSignature = null;
}
function stagingSnapshotMatchesCurrentPeriod(data) {
  const period = getStagingReportingPeriod();

  return Boolean(
    data &&
    period &&
    data.season === period.season &&
    data.week === period.week &&
    data.season_type === period.season_type
  );
}

function getStagingPracticeSnapshot() {
  if (!NFL_STAGING_PREVIEW) {
    return Promise.reject(
      new Error("Staging preview is disabled")
    );
  }

  if (
    stagingPracticeSnapshotLoadedAt !== null &&
    Date.now() - stagingPracticeSnapshotLoadedAt >= PRACTICE_SNAPSHOT_TTL
  ) {
    stagingPracticeSnapshotPromise = null;
    stagingPracticeSnapshotLoadedAt = null;
  }

  if (!stagingPracticeSnapshotPromise) {
    const generation = practiceSnapshotGeneration;

    stagingPracticeSnapshotPromise = fetch(
      "./nfl_injuries_staging.json",
      { cache: "no-store" }
    ).then(async response => {
      if (!response.ok) {
        throw new Error(
          `Staging snapshot HTTP ${response.status}`
        );
      }

      const data = await response.json();

      const validator =
        globalThis.NFLStagingSnapshotValidation;

      if (
        typeof validator?.validateStagingSnapshot
          !== "function"
      ) {
        throw new Error(
          "NFL staging snapshot validator unavailable"
        );
      }

      const validation =
        validator.validateStagingSnapshot(data);

      if (!validation.valid) {
        console.warn(
          "NFL staging snapshot validation failed:",
          validation.errors
        );

        throw new Error(
          "Invalid NFL staging snapshot"
        );
      }

      if (generation !== practiceSnapshotGeneration) {
        throw new Error(
          "Staging snapshot request superseded"
        );
      }

      const previous =
        stagingSnapshotMatchesCurrentPeriod(
          stagingPracticeLastGoodSnapshot
        )
          ? stagingPracticeLastGoodSnapshot
          : null;

      if (previous) {
        if (!stagingSnapshotMatchesCurrentPeriod(data)) {
          throw new Error(
            "Staging snapshot reporting period mismatch"
          );
        }

        if (
          Date.parse(data.generated_at) <
          Date.parse(previous.generated_at)
        ) {
          throw new Error(
            "Older staging snapshot rejected"
          );
        }
      }

      if (stagingSnapshotMatchesCurrentPeriod(data)) {
        stagingPracticeLastGoodSnapshot = data;
      }

      stagingPracticeRefreshError = null;
      stagingPracticeSnapshotLoadedAt = Date.now();

      return data;

    }).catch(error => {
      if (generation !== practiceSnapshotGeneration) {
        throw error;
      }

      stagingPracticeRefreshError = error.message;

      if (
        stagingSnapshotMatchesCurrentPeriod(
          stagingPracticeLastGoodSnapshot
        )
      ) {
        console.warn(
          "Staging refresh failed. Current-period snapshot retained:",
          error.message
        );

        stagingPracticeSnapshotLoadedAt = Date.now();

        return stagingPracticeLastGoodSnapshot;
      }

      stagingPracticeSnapshotPromise = null;
      stagingPracticeSnapshotLoadedAt = null;

      throw error;
    });
  }

  return stagingPracticeSnapshotPromise;
}

function getStagingReportingPeriod() {
  const period = currentNFLReportingPeriod;

  if (!period) return null;

  const seasonType = ({
    regular: "REG",
    reg: "REG",
    preseason: "PRE",
    pre: "PRE",
    postseason: "POST",
    post: "POST"
  })[
    String(period.season_type)
      .trim()
      .toLowerCase()
  ];

  const season = Number(period.season);
  const week = Number(period.week);

  if (
    !seasonType ||
    !Number.isInteger(season) ||
    season < 2000 ||
    !Number.isInteger(week) ||
    week < 1
  ) {
    return null;
  }

  return {
    season,
    week,
    season_type: seasonType
  };
}
function isValidPracticeSnapshot(data) {
  return Boolean(
    data &&
    Number.isInteger(data.season) &&
    Number.isInteger(data.week) &&
    data.week >= 1 &&
    ["REG", "PRE", "POST"].includes(
      data.season_type
    ) &&
    typeof data.generated_at === "string" &&
    Number.isFinite(
      Date.parse(data.generated_at)
    ) &&
    Array.isArray(data.teams) &&
    data.coverage &&
    typeof data.coverage === "object" &&
    !Array.isArray(data.coverage) &&
    data.teams.every(team =>
      team &&
      typeof team.team === "string" &&
      Array.isArray(team.players) &&
      team.players.every(player =>
        player &&
        typeof player.player === "string" &&
        player.practice &&
        typeof player.practice === "object" &&
        !Array.isArray(player.practice)
      )
    )
  );
}

function practiceSnapshotMatchesCurrentPeriod(data) {
  const period = getStagingReportingPeriod();

  return Boolean(
    isValidPracticeSnapshot(data) &&
    period &&
    data.season === period.season &&
    data.week === period.week &&
    data.season_type === period.season_type
  );
}
function getPracticeSnapshot() {
  if (
    practiceSnapshotLoadedAt !== null &&
    Date.now() - practiceSnapshotLoadedAt >= PRACTICE_SNAPSHOT_TTL
  ) {
    practiceSnapshotPromise = null;
    practiceSnapshotLoadedAt = null;
  }

  if (!practiceSnapshotPromise) {
    const generation = practiceSnapshotGeneration;

    practiceSnapshotPromise = fetch(
      "./nfl_injuries_combined.json",
      { cache: "no-store" }
    ).then(async response => {
      if (!response.ok) {
        throw new Error(
          `Injury JSON HTTP ${response.status}`
        );
      }

      const data = await response.json();

      if (!isValidPracticeSnapshot(data)) {
        throw new Error("Invalid injury JSON");
      }

      if (generation !== practiceSnapshotGeneration) {
        throw new Error(
          "Practice snapshot request superseded"
        );
      }

      const previous =
        practiceSnapshotMatchesCurrentPeriod(
          practiceLastGoodSnapshot
        )
          ? practiceLastGoodSnapshot
          : null;

      if (previous) {
        if (!practiceSnapshotMatchesCurrentPeriod(data)) {
          throw new Error(
            "Practice snapshot reporting period mismatch"
          );
        }

        if (
          Date.parse(data.generated_at) <
          Date.parse(previous.generated_at)
        ) {
          throw new Error(
            "Older practice snapshot rejected"
          );
        }
      }

      if (practiceSnapshotMatchesCurrentPeriod(data)) {
        practiceLastGoodSnapshot = data;
      }

      practiceSnapshotRefreshError = null;
      practiceSnapshotLoadedAt = Date.now();

      return data;

    }).catch(error => {
      if (generation !== practiceSnapshotGeneration) {
        throw error;
      }

      practiceSnapshotRefreshError = error.message;

      if (
        practiceSnapshotMatchesCurrentPeriod(
          practiceLastGoodSnapshot
        )
      ) {
        console.warn(
          "Practice refresh failed. Current-period snapshot retained:",
          error.message
        );

        practiceSnapshotLoadedAt = Date.now();

        return practiceLastGoodSnapshot;
      }

      practiceSnapshotPromise = null;
      practiceSnapshotLoadedAt = null;

      throw error;
    });
  }

  return practiceSnapshotPromise;
}
/* =========================================
   Practice Participation Card — Preview
   ========================================= */

const PRACTICE_CARD_PREVIEW = true;

// Dynamic injury reporting — public beta and local development.
const NFL_INJURY_BETA_ENABLED = true;

const NFL_LOCAL_DEVELOPMENT =
  ["localhost", "127.0.0.1", "[::1]"].includes(
    window.location.hostname
  );

const NFL_INJURY_PREVIEW_REQUESTED =
  new URLSearchParams(
    window.location.search
  ).get("injuryPreview") === "1";

const NFL_STAGING_PREVIEW =
  NFL_LOCAL_DEVELOPMENT
    ? NFL_INJURY_PREVIEW_REQUESTED
    : NFL_INJURY_BETA_ENABLED;

$("leagueAlertDisclosure").textContent = NFL_STAGING_PREVIEW
  ? "Official practice reports · Beta — automated verification is incomplete. See Report details in By Player."
  : "Practice reports are informational. See Report details in By Player for source evidence.";

function renderPracticeIdentityAssociations(container, result) {
  const associations = result?.identity_associations || [];
  if (!associations.length) return;
  const section = document.createElement("div");
  section.className = "practice-report-detail";
  const add = (tag, text) => {
    const element = document.createElement(tag);
    element.textContent = text;
    section.appendChild(element);
  };
  add("strong", "Player name association");
  for (const item of associations) {
    add("p", `${item.practice_date}: NFL report: ${item.report_name}; Sleeper: ${item.sleeper_name}.`);
    add("p", item.method === "LAST_NAME"
      ? "Assumed same player: unique last name, team and position match."
      : "Assumed same player: unique spelling, team and position match.");
    if (Number.isFinite(item.name_similarity)) {
      add("p", `Name similarity: ${(item.name_similarity * 100).toFixed(1)}%.`);
    }
    add("p", `Team: ${item.team}; position: ${item.position}.`);
    add("p", `Game designation at collection: NFL ${item.report_game_status || "Unavailable"}; Sleeper ${item.sleeper_injury_status || "Unavailable"}. Comparison: ${item.designation_comparison || "UNAVAILABLE"}.`);
  }
  add("p", "This is an assumed identity association, not verification of the practice report.");
  container.appendChild(section);
}

function renderPracticeRefreshStatus(
  warningElement,
  reportMetadata,
  data,
  staging
) {
  const error = staging
    ? stagingPracticeRefreshError
    : practiceSnapshotRefreshError;

  const currentPeriod = staging
    ? stagingSnapshotMatchesCurrentPeriod(data)
    : practiceSnapshotMatchesCurrentPeriod(data);

  const retained = Boolean(error && currentPeriod);

  warningElement.hidden = !retained;

  warningElement.textContent = retained
    ? "Refresh unavailable · Previous snapshot retained"
    : "";

  if (retained) {
    append(
      reportMetadata, "strong",
      "Refresh information"
    );

    append(
      reportMetadata, "p",
      "The latest retrieval attempt failed. " +
      "Previously collected current-period data " +
      "has been retained. Command Center will " +
      "automatically retry."
    );

    append(
      reportMetadata, "p",
      `Refresh detail: ${error}`
    );
  }
}
function renderPracticeReportSources(
  container,
  sourceReport
) {
  container.replaceChildren();

  append(
    container, "strong",
    "Practice report sources"
  );

  if (!sourceReport?.publishers?.length) {
    append(
      container, "p",
      "Source details are unavailable for these reports.",
      "practice-source-description"
    );

    return;
  }

  const agreementDays = sourceReport.days.filter(
    day => day.agreement === "AGREEMENT"
  );

  const conflictDays = sourceReport.days.filter(
    day => day.agreement === "CONFLICT"
  );

  const estimateDays = sourceReport.days.filter(
    day => day.estimate_differs && day.agreement !== "CONFLICT"
  );

  const singlePublisherDays = sourceReport.days.filter(
    day => day.agreement === "SINGLE_PUBLISHER"
  );

  const sources = sourceReport.publishers.flatMap(
    publisher => publisher.sources
  );

  const captures = sources.flatMap(
    source => source.captures
  );

  const contextConflict = captures.some(
    capture =>
      capture.period_assessment?.status === "CONFLICT" ||
      capture.period_conflicts?.length
  );

  const reliability = append(
    container, "div", "",
    "practice-source-description"
  );

  append(
    reliability, "strong",
    "Report reliability"
  );

  append(
    reliability, "div",
    `${sourceReport.source_count} report ` +
      `${sourceReport.source_count === 1 ? "source" : "sources"} ` +
      `from ${sourceReport.publisher_count} official NFL ` +
      `${sourceReport.publisher_count === 1 ? "team" : "teams"}.`
  );

  if (conflictDays.length) {
    append(
      reliability, "div",
      `Conflicting participation evidence on ` +
        `${conflictDays.length} reported ` +
        `${conflictDays.length === 1 ? "day" : "days"}.`,
      "red"
    );
  }

  if (agreementDays.length) {
    append(
      reliability, "div",
      `✓ Multiple publishing teams agree on ` +
        `${agreementDays.length} of ` +
        `${sourceReport.days.length} reported practice days.`,
      conflictDays.length || contextConflict
        ? "status"
        : "green"
    );
  }

  if (estimateDays.length) {
    append(
      reliability, "div",
      `Some reports call the participation an estimate on ` +
        `${estimateDays.length} reported ` +
        `${estimateDays.length === 1 ? "day" : "days"}. ` +
        `All give the same status.`,
      "status"
    );
  }

  if (singlePublisherDays.length) {
    append(
      reliability, "div",
      `Single-team evidence on ` +
        `${singlePublisherDays.length} reported ` +
        `${singlePublisherDays.length === 1 ? "day" : "days"}.`,
      "status"
    );
  }

  if (contextConflict) {
    append(
      reliability, "div",
      "Conflicting reporting-period evidence requires review.",
      "red"
    );
  }

  const assessments = captures
    .map(capture => capture.period_assessment)
    .filter(Boolean);

  const confirmedGates = [
    ["REPORTING_WEEK", "Reporting week"],
    ["MATCHUP", "Scheduled matchup"],
    ["SEASON_CONTEXT", "NFL season"]
  ].filter(([gate]) =>
    assessments.length > 0 &&
    assessments.length === captures.length &&
    sources.every(source =>
      source.captures.length > 0 &&
      source.observations.every(
        observation => observation.source_capture_id
      )
    ) &&
    assessments.every(assessment =>
      assessment.confirmed?.some(
        finding => finding.gate === gate
      )
    )
  );

  if (confirmedGates.length && !contextConflict) {
    append(
      reliability, "div",
      "✓ " + confirmedGates.map(
        ([, label]) => label
      ).join(" · ") + " identified.",
      "green"
    );
  }

  append(
    reliability, "div",
    "Full verification remains pending. Practice reports are informational only.",
    "status"
  );

  const sourceTypes = {
    WEEKLY_REPORT: "Official weekly injury report",
    GENERAL_REPORT: "Official team injury report",
    TEAM_ARTICLE: "Official team article"
  };

  const participationLabels = {
    DNP: "DNP",
    LP: "Limited",
    FP: "Full"
  };

  function formatTimestamp(value) {
    if (
      typeof value !== "string" ||
      !Number.isFinite(Date.parse(value))
    ) {
      return null;
    }

    return new Date(value).toLocaleString(
      "en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short"
      }
    );
  }

  function formatPracticeDate(value) {
    const date = new Date(
      `${value}T12:00:00Z`
    );

    return Number.isFinite(date.getTime())
      ? date.toLocaleDateString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          timeZone: "UTC"
        })
      : value;
  }

  for (const publisher of sourceReport.publishers) {
    const row = append(
      container, "div", "",
      "practice-source-publisher"
    );

    if (
      NFL_TEAMS.has(publisher.team) &&
      publisher.logo_url ===
        "https://sleepercdn.com/images/team_logos/nfl/" +
        publisher.team.toLowerCase() + ".png"
    ) {
      const logo = append(
        row, "img", "",
        "practice-source-logo"
      );

      logo.alt = "";
      logo.loading = "lazy";
      logo.decoding = "async";
      logo.src = publisher.logo_url;

      logo.addEventListener(
        "error",
        () => logo.remove(),
        { once: true }
      );
    }

    const content = append(
      row, "div", "",
      "practice-source-content"
    );

    append(
      content, "div",
      publisher.name,
      "practice-source-name"
    );

    for (const source of publisher.sources) {
      const section = append(
        content, "div", "",
        "practice-source-description"
      );

      section.style.marginBottom = "6px";

      const latestCapture = [...source.captures].sort(
        (a, b) =>
          (Date.parse(b.captured_at || "") || 0) -
          (Date.parse(a.captured_at || "") || 0)
      )[0];

      const sourceTitle =
        source.type === "TEAM_ARTICLE" &&
        latestCapture?.headline
          ? latestCapture.headline
          : sourceTypes[source.type] ||
            "Official team report";

      try {
        const url = new URL(source.url);

        if (
          url.protocol === "https:" &&
          !url.username &&
          !url.password &&
          !url.port
        ) {
          const link = append(
            section, "a",
            sourceTitle + " ↗",
            "practice-source-link"
          );

          link.href = url.href;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.style.overflowWrap = "anywhere";
        }
      } catch {
        append(section, "div", sourceTitle);
      }

      const publication = formatTimestamp(
        latestCapture?.published_at
      );

      if (publication) {
        append(
          section, "div",
          `Published: ${publication}`
        );
      }

      const evidence = append(
        section, "details", "",
        "practice-source-evidence"
      );

      append(
        evidence, "summary",
        "Source evidence"
      );

      const observations = new Set();

      for (const observation of source.observations) {
        const label =
          participationLabels[observation.status];

        if (!label) continue;

        observations.add(
          `${formatPracticeDate(observation.practice_date)}: ` +
          label +
          (observation.estimated
            ? " (estimated)"
            : "")
        );
      }

      if (observations.size) {
        append(
          evidence, "div",
          [...observations].join(" · ")
        );
      }

      const captures = [...source.captures].sort(
        (a, b) =>
          (Date.parse(b.captured_at || "") || 0) -
          (Date.parse(a.captured_at || "") || 0)
      );

      for (const capture of captures) {
        const captureRow = append(
          evidence, "div", "",
          "practice-source-description"
        );

        if (capture.headline) {
          append(
            captureRow, "strong",
            capture.headline
          );
        }

        const published = formatTimestamp(
          capture.published_at
        );

        const retrieved = formatTimestamp(
          capture.captured_at
        );

        if (published) {
          append(
            captureRow, "div",
            `Published: ${published}`
          );
        }

        if (retrieved) {
          append(
            captureRow, "div",
            `Retrieved: ${retrieved}`
          );
        }

        const assessment =
          capture.period_assessment;

        const hasConflict = Boolean(
          assessment?.status === "CONFLICT" ||
          capture.period_conflicts?.length
        );

        if (hasConflict) {
          append(
            captureRow, "div",
            "Conflicting reporting context",
            "red"
          );

          for (const finding of
            assessment?.conflicts || []
          ) {
            append(
              captureRow, "div",
              finding.message,
              "red"
            );
          }

        } else if (assessment) {
          append(
            captureRow, "div",
            assessment.summary,
            assessment.status === "CONFIRMED"
              ? "green"
              : "status"
          );

          for (const finding of
            assessment.confirmed || []
          ) {
            if (![
              "REPORTING_WEEK",
              "MATCHUP",
              "SEASON_CONTEXT"
            ].includes(finding.gate)) {
              continue;
            }

            append(
              captureRow, "div",
              `✓ ${finding.message}`,
              "green"
            );
          }

          for (const finding of
            assessment.review || []
          ) {
            append(
              captureRow, "div",
              finding.message,
              "yellow"
            );
          }

          if (assessment.missing?.length) {
            append(
              captureRow, "div",
              "Additional confirmation needed: " +
                assessment.missing.map(
                  finding =>
                    finding.label.toLowerCase()
                ).join(", ") + "."
            );
          }

        } else {
          append(
            captureRow, "div",
            "Reporting-period assessment unavailable."
          );
        }
      }

      if (!captures.length) {
        append(
          evidence, "div",
          "Original capture details unavailable."
        );
      }
    }
  }

  append(
    container, "p",
    "Source links open the original website. " +
      "Its current content may differ from the " +
      "previously collected report.",
    "practice-source-description"
  );
}

function practiceTrendSymbol(trend) {
  const symbols = {UP:"↗",DOWN:"↘",STABLE:"—",MIXED:"⇄",UNCERTAIN:"ⓘ"};
  return trend?.icon === "check-circle" ? "✓" : (symbols[trend?.direction] || "ⓘ");
}

function setAlertInjuryDescription(element, description, compact) {
  const normalized = String(description ?? "").trim();
  const missing = !normalized || /^(?:unknown|unspecified|not specified|injury not reported|n\/a|none|-|—)$/i.test(normalized);
  element.textContent = missing ? (compact ? "—" : (description || "Not specified")) : description;
  element.title = missing ? "Injury description not reported" : "";
}

function appendAlertTrendHeading(host, label, symbol, color) {
  const heading = append(host, "div", "", "practice-trend-heading");
  heading.title = label;
  heading.style.color = color;
  const glyph = append(heading, "span", symbol, "compact-trend-symbol");
  glyph.setAttribute("aria-hidden", "true");
  append(heading, "span", label, "compact-trend-label");
  return heading;
}

function renderPracticeCard(container, player, leagues, compact = false, shortQuestionable = false) {
  const card = append(
    container, "article", "", "practice-card"
  );

  card.dataset.playerId = String(player.id);
  if (compact) card.classList.add("league-alert-practice");

  practiceCardContext.set(card, {
    ...player,
    leagues: [...leagues]
  });

  const notice = append(
    card, "div",
    "LOADING OFFICIAL PRACTICE SNAPSHOT",
    "practice-sample-label"
  );

  const header = append(
    card, "div", "", "practice-header"
  );

  const left = append(header, "div");

  const identity = append(left, "div", "", "practice-player-name");
  appendAlertIdentity(identity, player, true);

  const matchup = append(left, "div", "", "practice-player-meta practice-matchup");
  const gameText = alertGameText(player);
  const separator = gameText.indexOf(" · ");
  if (separator >= 0 && /^(vs\.|@) /.test(gameText)) {
    append(matchup, "strong", gameText.slice(0, separator), "practice-opponent");
    append(matchup, "span", " · ");
    append(matchup, "span", gameText.slice(separator + 3), "practice-kickoff");
  } else {
    append(matchup, "span", gameText, "practice-kickoff");
  }
  const right = append(header, "div");

  // Preserve the existing Sleeper alert designation.
  appendAlertTags(right, player, shortQuestionable);

  const injuryElement = append(right, "div", "", "practice-injury");
  const setInjuryDescription = description => setAlertInjuryDescription(injuryElement, description, compact);
  setInjuryDescription(player.injury);

  const daysContainer = append(
    card, "div", "", "practice-days"
  );

  const statusStyles = {
    DNP: ["practice-dnp", "DNP"],
    LP: ["practice-lp", "Limited"],
    FP: ["practice-fp", "Full"],
    UNK: ["practice-unknown", "Unknown"],
    NR: ["practice-unknown", "Not Available"],
    PENDING: ["practice-unknown", "Pending"]
  };

  function setPracticeDayValue(value, label) {
    const short = {"Awaiting Report":"Wait", "Upcoming":"Soon", "Not Available":"N/A", "Unknown":"?", "Pending":"Wait", "Unverified":"?", "Conflict":"!", "Outdated":"Old", "Stale":"Old"};
    value.textContent = compact ? (short[label] || label) : label;
    if (compact) { value.title = label; value.setAttribute("aria-label", label); }
  }

  const dayElements = [];

  for (const day of ["Wed", "Thu", "Fri"]) {
    const tile = append(
      daysContainer, "div", "",
      "practice-day practice-unknown"
    );

    append(
      tile, "span", day,
      "practice-day-label"
    );

    const value = append(
      tile, "strong", "Not Available",
      "practice-day-value"
    );

    if (compact) setPracticeDayValue(value, "Not Available");
    const estimated = append(
      tile, "small", "", ""
    );

    dayElements.push({
      tile, value, estimated
    });
  }

  const trendElement = append(
    card, "div",
    "Practice participation unavailable",
    "practice-trend"
  );

  trendElement.style.color = "var(--theme-ink-a0a7b5, #a0a7b5)";

  // Local-only, opt-in supplemental intelligence preview; never alters official reports.
  if (!compact && window.PlayerIntelligencePreview) {
    window.PlayerIntelligencePreview.mount(card, String(player.id),
      getStagingReportingPeriod());
  }

  const reportDetails = document.createElement("details");
  reportDetails.className = "practice-source-details";

  append(
    reportDetails, "summary",
    "Report details"
  );

  const explanationElement = append(
    reportDetails, "p",
    "Checking the official injury snapshot.",
    "practice-explanation"
  );

  const reportMetadata = append(
    reportDetails, "div", "",
    "practice-report-metadata"
  );

  append(
    card, "hr", "", "practice-divider"
  );

  const leagueHeading = append(
    card, "div", "", "practice-league-heading"
  );

  leagueHeading.style.display = "flex";
  leagueHeading.style.justifyContent = "space-between";
  leagueHeading.style.gap = "8px";
  leagueHeading.style.marginBottom = "6px";

  append(
    leagueHeading, "span",
    "Affected leagues",
    "status"
  );

  const placeHeading = append(
    leagueHeading, "span",
    "Place*",
    "status"
  );

  placeHeading.title =
    "Estimated standing based on record and points scored.";

  const list = append(
    card, "div", "", "alert-league-list"
  );

  for (const league of leagues) {
    const line = append(
      list, "div", "", "alert-league-item"
    );

    line.style.display = "flex";
    line.style.alignItems = "center";
    line.style.gap = "8px";

    append(
      line, "span", "•",
      "alert-league-bullet"
    );

    const leagueNameElement = append(
      line, "span", league.name,
      "practice-league-name"
    );

    appendAlertRecord(leagueNameElement, league);
    leagueNameElement.style.flex = "1";
    leagueNameElement.style.minWidth = "0";
    leagueNameElement.style.overflowWrap = "anywhere";

    const place = append(
      line, "span",
      league.isChopped ? "🪓" : ordinal(league.place),
      `practice-league-place ${league.isChopped ? "practice-league-chopped" : portfolioRankColor(league.place)}`
    );

    place.style.flexShrink = "0";
    place.style.marginLeft = "auto";
    place.style.textAlign = "right";
    place.style.fontWeight = "700";

    if (league.isChopped) {
      place.title = "Chopped league — place is not applicable.";
      place.setAttribute("role", "img");
      place.setAttribute("aria-label", "Chopped league; place not applicable");
    } else {
      place.title = league.place == null
        ? "League standing unavailable."
        : "Estimated league standing.";
    }
  }

  append(
    card, "hr", "", "practice-divider"
  );

  const footer = append(
    card, "div",
    "Practice report unavailable",
    "practice-footer"
  );

  const refreshWarning = append(
    card, "div", "",
    "practice-refresh-warning status yellow"
  );

  refreshWarning.hidden = true;
  refreshWarning.setAttribute("role", "status");


  card.appendChild(reportDetails);
  if (compact) {
    const middle = append(header, "div", "", "league-alert-middle");
    left.classList.add("league-alert-identity");
    right.classList.add("league-alert-injury-status");
    header.insertBefore(matchup, right);
    header.insertBefore(middle, right);
    middle.append(daysContainer, trendElement);
    right.prepend(injuryElement);

  } else {
    // UI-REDESIGN.1: By Player card. Compact header with small practice
    // boxes; leagues and the full practice report open underneath.
    restructureAlertPracticeCard(container, {
      card, player, leagues, identity, matchup, injuryElement, notice,
      daysContainer, trendElement, footer, refreshWarning, reportDetails
    });
  }

  append(
    reportDetails, "strong",
    "Data sources"
  );

  append(
    reportDetails, "p",
    "Sleeper — current injury designation and starting lineups."
  );


  append(
    reportDetails, "p",
    "Sleeper — NFL matchup and kickoff information."
  );

  append(
    reportDetails, "p",
    NFL_STAGING_PREVIEW
      ? "NFL practice reports — reporting calendar and collected practice observations. Beta information has not completed automated verification."
      : "NFL injury snapshot — practice participation information, subject to reporting-period validation."
  );

  const practiceHelp = append(
    reportDetails, "a",
    "Understanding practice reports",
    "practice-source-link"
  );

  practiceHelp.href = "./help/lineups.html#alerts";
  practiceHelp.target = "_blank";
  practiceHelp.dataset.helpGuide = "true";
  practiceHelp.rel = "noopener noreferrer";

  append(
    reportDetails, "p",
    "*Place is estimated from record and points scored."
  );
   
  // Development-only dynamic practice preview.
  if (NFL_STAGING_PREVIEW) {
      notice.textContent =
        NFL_LOCAL_DEVELOPMENT
          ? "STAGING · OFFICIAL PRACTICE REPORTS (BETA)"
          : "OFFICIAL PRACTICE REPORTS · BETA";

    setInjuryDescription("Checking injury details...");
    daysContainer.replaceChildren();

    trendElement.textContent =
      "Checking staging practice reports...";

    explanationElement.textContent =
      "Loading the dynamic reporting calendar.";

    footer.textContent =
      "Loading staging snapshot";

    getStagingPracticeSnapshot().then(data => {
      if (!card.isConnected) return;

      const adapter =
        globalThis.NFLStagingPracticeAdapter;

      if (
        typeof adapter?.buildStagingPracticeCard
          !== "function"
      ) {
        throw new Error(
          "Dynamic practice adapter unavailable"
        );
      }

      const period = getStagingReportingPeriod();

      const result =
        adapter.buildStagingPracticeCard(
          {
            player_id: player.id,
            name: player.name,
            team: normalizeTeam(player.team)
          },
          data,
          period,
          new Date()
        );

      if (!result) {
        notice.textContent =
          "STAGING REPORT PERIOD UNVERIFIED";
        setInjuryDescription("Current injury details unavailable");

        trendElement.textContent =
          "Current practice data unavailable";

        explanationElement.textContent =
          "The staging snapshot could not be " +
          "matched to the current NFL reporting period.";

        footer.textContent =
          `Staging: ${data.season} Week ${data.week}`;

        return;
      }

      notice.textContent =
        NFL_LOCAL_DEVELOPMENT
          ? "STAGING · OFFICIAL PRACTICE REPORTS (BETA)"
          : "OFFICIAL PRACTICE REPORTS · BETA";

      if (
        result.injury &&
        result.injury_status === "UNVERIFIED"
      ) {
        setInjuryDescription(result.injury);

        injuryElement.title = "Collected beta evidence; automated verification incomplete.";
      } else {
        setInjuryDescription(result.injury_status === "CONFLICT"
          ? "Injury details conflict" : "Injury not reported");
      }

      const stagingStyles = {
        UPCOMING: "practice-upcoming",
        AWAITING: "practice-awaiting",
        CONFLICT: "practice-conflict",
        UNVERIFIED: "practice-unknown",
        NR: "practice-unknown"
      };

      daysContainer.replaceChildren();

      for (const day of result.days) {
        const candidate =
          day.status === "UNVERIFIED" &&
          ["DNP", "LP", "FP"].includes(
            day.candidate_status
          )
            ? day.candidate_status
            : null;

        const style = candidate
          ? statusStyles[candidate][0]
          : stagingStyles[day.status] ||
            "practice-unknown";

        const tile = append(
          daysContainer,
          "div",
          "",
          `practice-day ${style}`
        );

        const date = new Date(
          `${day.date}T12:00:00Z`
        );

        const validDate =
          Number.isFinite(date.getTime());

        const weekdayLabel = validDate
          ? date.toLocaleDateString("en-US", {
              weekday: "short",
              timeZone: "UTC"
            })
          : day.day || "";

        const dateLabel = validDate
          ? date.toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              timeZone: "UTC"
            })
          : day.date || "Date unavailable";

        append(
          tile,
          "span",
          (compact ? [weekdayLabel] : [weekdayLabel, dateLabel])
            .filter(Boolean)
            .join(" · "),
          "practice-day-label"
        );

        const dayValue = append(
          tile,
          "strong",
          candidate
            ? (compact ? candidate : statusStyles[candidate][1])
            : day.label,
          "practice-day-value"
        );

        if (compact) setPracticeDayValue(dayValue, dayValue.textContent);

        if (day.estimated === true && candidate) {
          append(
            tile,
            "small",
            "Estimated"
          );
        }

        if (candidate) {
          tile.title = "Collected beta evidence; automated verification incomplete.";
        }

        if (
          day.preservation_status === "RETAINED" &&
          candidate
        ) {
          append(
            tile,
            "small",
            "Previously collected",
            "practice-day-verification"
          );
        }
      }

      if (!result.days.length) {
        append(
          daysContainer,
          "div",
          result.calendar_status === "BYE"
            ? "Bye Week"
            : "Reporting calendar unavailable",
          "status"
        );
      }

      const participationTrend =
        result.participation_trend;

      const trendColors = {
        "positive-strong": "var(--theme-ink-a3d36c, #a3d36c)",
        positive: "var(--theme-ink-80b86c, #80b86c)",
        neutral: "var(--theme-ink-a0a7b5, #a0a7b5)",
        caution: "var(--theme-ink-f0c568, #f0c568)",
        negative: "var(--theme-ink-f17e88, #f17e88)"
      };

      trendElement.replaceChildren();
      trendElement.style.color = "";

      function renderParticipationTrend(trend) {
        trendElement.replaceChildren();

        if (trend?.informational_only === true) {
          const color = trendColors[trend.tone] || trendColors.neutral;
          if (compact) {
            appendAlertTrendHeading(trendElement, trend.label, practiceTrendSymbol(trend), color);
          } else {
            const heading = append(trendElement, "div", `${practiceTrendSymbol(trend)} ${trend.label}`, "practice-trend-heading");
            heading.title = trend.label;
            heading.style.color = color;
          }

          append(
            trendElement,
            "div",
            trend.summary,
            "practice-trend-summary"
          );
        }

        append(
          trendElement,
          "div",
          result.report_summary ||
            result.trend ||
            "Practice reporting information unavailable",
          "practice-trend-note"
        );
      }

      function renderUncertainParticipation(summary) {
        renderParticipationTrend({
          direction: "UNCERTAIN",
          label: "Trend uncertain",
          tone: "neutral",
          summary,
          informational_only: true
        });
      }

      function renderUnavailableSourceTrend() {
        if (participationTrend?.direction === "UNCERTAIN") {
          renderParticipationTrend(participationTrend);
        } else {
          renderUncertainParticipation(
            "Source evidence is unavailable for a reliable comparison."
          );
        }
      }

      if (
        participationTrend?.informational_only === true &&
        participationTrend.direction !== "UNCERTAIN"
      ) {
        renderParticipationTrend({
          direction: "UNCERTAIN",
          label: "Checking practice reports",
          tone: "neutral",
          summary: "Checking available source evidence.",
          informational_only: true
        });
      } else {
        renderParticipationTrend(participationTrend);
      }

      explanationElement.textContent =
        "Practice dates follow this player's game " +
        "schedule. Collected participation is " +
        "unverified and is not used for lineup decisions.";

      reportMetadata.replaceChildren();
      renderPracticeIdentityAssociations(reportMetadata, result);

      const reportingEvidence = append(
        reportMetadata, "details", "",
        "practice-reporting-evidence"
      );

      append(
        reportingEvidence, "summary",
        "Detailed reporting information"
      );

      for (const day of result.days) {
        const reportRow = append(
          reportingEvidence, "div", "",
          "practice-report-detail"
        );

        append(
          reportRow, "strong",
          `${day.date} · ${day.candidate_label || day.label}`
        );

        if (day.status === "UNVERIFIED") {
          append(
            reportRow, "div",
            "Participation: Unverified"
          );
        }

        const deadline = Date.parse(
          day.expected_by || ""
        );

        if (Number.isFinite(deadline)) {
          append(
            reportRow, "div",
            "Expected by: " +
              new Date(deadline).toLocaleString(
                "en-US", {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                  timeZoneName: "short"
                }
              )
          );
        }

        const verificationMessages = {
          VERIFIED_PERIOD:
            "Reporting period confirmed.",
          PERIOD_REVIEW_REQUIRED:
            "Some reporting details need further confirmation.",
          REJECTED_PERIOD:
            "Source reporting context does not match."
        };

        const verificationMessage =
          verificationMessages[day.verification_status];

        if (verificationMessage) {
          append(
            reportRow, "div",
            verificationMessage,
            day.verification_status === "REJECTED_PERIOD"
              ? "red"
              : day.verification_status === "PERIOD_REVIEW_REQUIRED"
                ? "yellow"
                : "status"
          );
        }

        if (day.preservation_status === "RETAINED") {
          append(
            reportRow, "div",
            "Previously collected observation retained."
          );
        }

        if (day.estimated === true) {
          append(
            reportRow, "div",
            day.estimate_differs
              ? "Some reports call this an estimate. All give the same status."
              : "Participation was reported as estimated."
          );
        }
      }

      const sourceContainer = append(
        reportMetadata, "div", "",
        "practice-report-sources"
      );

      append(
        sourceContainer, "p",
        "Loading practice report sources...",
        "status"
      );

      const sourceGeneration =
        practiceSnapshotGeneration;

      getPracticeTeamRegistry().then(registry => {
        if (
          !card.isConnected ||
          sourceGeneration !==
            practiceSnapshotGeneration ||
          !stagingSnapshotMatchesCurrentPeriod(data)
        ) {
          return;
        }

        if (
          !registry ||
          !data.team_calendars ||
          typeof adapter.buildPracticeReportSources
            !== "function"
        ) {
          renderPracticeReportSources(
            sourceContainer, null
          );

          renderUnavailableSourceTrend();

          return;
        }

        const expectedDates = new Set(
          result.days.map(day => day.date)
        );

        const playerEvents = data.events.filter(
          event =>
            event.team === normalizeTeam(player.team) &&
            String(event.sleeper_id) ===
              String(player.id) &&
            event.identity_status === "MATCHED" &&
            event.production_eligible === false &&
            event.game_id != null &&
            result.game_id != null &&
            String(event.game_id) ===
              String(result.game_id) &&
            event.calendar_status === "EXPECTED_DATE" &&
            expectedDates.has(event.practice_date)
        );

        const sourceReport =
          adapter.buildPracticeReportSources(
            playerEvents,
            period,
            registry,
            data.source_metadata || [],
            data.team_calendars
          );

        renderPracticeReportSources(
          sourceContainer,
          sourceReport
        );

        const sourceConflict =
          sourceReport.publishers.some(
            publisher => publisher.sources.some(
              source => source.captures.some(
                capture =>
                  capture.period_assessment?.status ===
                    "CONFLICT" ||
                  capture.period_conflicts?.length
              )
            )
          );

        const participationConflict =
          sourceReport.days.some(
            day => day.agreement === "CONFLICT"
          );

        if (sourceConflict || participationConflict) {
          renderUncertainParticipation(
            "Conflicting source evidence prevents " +
              "a reliable participation trend."
          );

        } else {
          if (sourceReport.source_count > 0) {
            renderParticipationTrend(participationTrend);
          } else {
            renderUnavailableSourceTrend();
          }

        }

      }).catch(error => {
        if (
          !card.isConnected ||
          sourceGeneration !==
            practiceSnapshotGeneration
        ) {
          return;
        }

        console.warn(
          "Practice report source details unavailable:",
          error.message
        );

        renderPracticeReportSources(
          sourceContainer, null
        );

        renderUnavailableSourceTrend();
      });

      if (result.additional_candidates?.length) {
        append(
          reportMetadata, "p",
          "Additional unverified reporting dates: " +
            result.additional_candidates.join(", ")
        );
      }
       
      const generated = new Date(
        data.generated_at
      );

      footer.textContent =
        `Week ${data.week} · Snapshot: ` +
        generated.toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit"
        });

      footer.title =
        `NFL ${data.season} Week ${data.week} · ` +
        generated.toLocaleString();

      renderPracticeRefreshStatus(
        refreshWarning,
        reportMetadata,
        data,
        true
      );

    }).catch(error => {
      if (!card.isConnected) return;

      console.warn(
        "Staging practice preview unavailable:",
        error
      );

      daysContainer.replaceChildren();

      notice.textContent =
        NFL_LOCAL_DEVELOPMENT
          ? "STAGING PRACTICE DATA UNAVAILABLE"
          : "BETA PRACTICE DATA UNAVAILABLE";

      setInjuryDescription("Current injury details unavailable");
      trendElement.textContent =
        "Practice participation unavailable";

      explanationElement.textContent =
        NFL_LOCAL_DEVELOPMENT
          ? "Check that nfl_injuries_staging.json " +
            "is in the local application folder."
          : "Practice reports are temporarily unavailable. " +
            "Check back after the next report update.";

      footer.textContent =
        NFL_LOCAL_DEVELOPMENT
          ? error.message
          : "Practice report snapshot unavailable";
    });

    return;
  }

  // Update only this card when snapshot data arrives.
  // Never interrupt the dashboard loading process.
  getPracticeSnapshot().then(data => {
    if (
      !globalThis.NFLPracticeAdapter ||
      !globalThis.NFLInjuryMatching
    ) {
      throw new Error(
        "NFL injury modules are unavailable"
      );
    }

    const result =
      NFLPracticeAdapter.buildPracticeCard({
        name: player.name,
        team: player.team,
        position: player.position
      }, data);

    if (!result) {
      notice.textContent =
        "NO MATCHED OFFICIAL INJURY RECORD";

      explanationElement.textContent =
        "No unambiguous player match was found " +
        "in this injury snapshot.";

      footer.textContent =
        `${data.season} Week ${data.week} · ` +
        "Historical snapshot · No player match";

      return;
    }

    // Reject practice data from a different NFL
    // reporting period before updating the card.
    if (!globalThis.NFLReportPeriod) {
      throw new Error(
        "NFL reporting period module unavailable"
      );
    }

    const periodCheck =
      NFLReportPeriod.checkReportPeriod(
        data,
        currentNFLReportingPeriod
      );

    if (!periodCheck.allowed) {
      const outdated =
        periodCheck.reason === "OUTDATED";

      const label = outdated
        ? "Outdated"
        : "Unverified";

      notice.textContent = outdated
        ? "OUTDATED NFL PRACTICE REPORT"
        : "PRACTICE REPORT PERIOD UNVERIFIED";

      // Keep Sleeper's existing game designation.
      // Do not display an old injury description.
      setInjuryDescription("Current injury details unavailable");

      for (const elements of dayElements) {
        elements.tile.className =
          "practice-day practice-unknown";

        setPracticeDayValue(elements.value, label);
        elements.estimated.textContent = "";
        elements.estimated.style.display = "none";
      }

      trendElement.textContent =
        "Current practice participation unavailable";

      trendElement.style.color = "var(--theme-ink-a0a7b5, #a0a7b5)";

      const expected = periodCheck.expected;

      explanationElement.textContent = outdated
        ? "This injury report belongs to a different " +
          "NFL reporting period. Historical practice " +
          "statuses are hidden."
        : "The current NFL reporting period could " +
          "not be verified. Practice statuses are hidden.";

      footer.textContent =
        `Report: ${data.season} Week ${data.week} · ` +
        (expected
          ? `Current: ${expected.season} Week ${expected.week}`
          : "Current period unavailable") +
        " · Not current practice data";

      return;
    }

    notice.textContent =
      "OFFICIAL NFL PRACTICE DATA · SNAPSHOT";

    setInjuryDescription(result.injury);

    result.days.forEach((day, index) => {
      const elements = dayElements[index];
      if (!elements) return;

      const [style, label] =
        statusStyles[day.status] ||
        statusStyles.UNK;

      elements.tile.className =
        `practice-day ${style}`;

      setPracticeDayValue(elements.value, compact && ["FP","LP","DNP"].includes(day.status) ? day.status : label);

      elements.estimated.textContent =
        day.estimated ? "Estimated" : "";

      elements.estimated.style.display =
        day.estimated ? "block" : "none";
    });

    trendElement.replaceChildren();

    const trendColors = {
      improving: "var(--theme-ink-7fc9a4, #7fc9a4)",
      declining: "var(--theme-ink-f08087, #f08087)",
      steady: "var(--theme-ink-a0a7b5, #a0a7b5)",
      neutral: "var(--theme-ink-a0a7b5, #a0a7b5)"
    };

    const trendColor = trendColors[result.trendType] || "var(--theme-ink-a0a7b5, #a0a7b5)";
    trendElement.style.color = trendColor;
    if (compact) {
      const symbols = {improving:"↗", declining:"↘", steady:"—", neutral:"ⓘ"};
      appendAlertTrendHeading(trendElement, result.trend, symbols[result.trendType] || "ⓘ", trendColor);
    } else {
      trendElement.textContent = result.trend;
    }

    explanationElement.textContent =
      result.explanation;

    const freshness =
      typeof result.freshness === "string"
        ? result.freshness
        : result.freshness?.status || "UNVERIFIED";

    const generated = new Date(
      data.generated_at
    );

    footer.textContent =
      `${result.season} Week ${result.week} · ` +
      `Snapshot: ${generated.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit"
      })} · ` +
      `Freshness: ${freshness} · ` +
      "Historical snapshot — not live";

    footer.title =
      `NFL ${data.season} Week ${data.week} · ` +
      generated.toLocaleString();

    renderPracticeRefreshStatus(
      refreshWarning,
      reportMetadata,
      data,
      false
    );

  }).catch(error => {
    console.warn(
      "Practice card data unavailable:",
      error
    );

    notice.textContent =
      "PRACTICE DATA UNAVAILABLE";

    explanationElement.textContent =
      "The injury snapshot could not be loaded.";

    footer.textContent =
      "Official injury data unavailable";
  });
}

const practiceCardContext = new WeakMap();

let practiceRefreshInProgress = false;
let practiceRefreshLastAttempt = null;
let practiceRefreshSignature = null;
function buildPracticeRefreshSignature(
  data,
  period,
  players,
  now = new Date()
) {
  const adapter =
    globalThis.NFLStagingPracticeAdapter;

  const reportingStates =
    NFL_STAGING_PREVIEW &&
    typeof adapter?.buildStagingPracticeCard ===
      "function"
      ? players.map(player => ({
          id: String(player.id),
          report: adapter.buildStagingPracticeCard(
            {
              player_id: player.id,
              name: player.name,
              team: normalizeTeam(player.team)
            },
            data,
            period,
            now
          )
        }))
      : null;

  return JSON.stringify({
    period,
    data,
    players,
    reportingStates,
    refreshError: NFL_STAGING_PREVIEW
      ? stagingPracticeRefreshError
      : practiceSnapshotRefreshError
  });
}
async function refreshPracticeReports() {
  const container = $("questionableList");

  if (
    document.hidden ||
    !loadedUsername ||
    !currentDataReady ||
    !$("loadButton") ||
    $("loadButton").disabled ||
    !(lineupAlertView === "league" ? document.querySelector(".league-alert-practice") : container?.querySelector(".practice-card")) ||
    practiceRefreshInProgress
  ) {
    return false;
  }

  const now = Date.now();

  if (
    practiceRefreshLastAttempt !== null &&
    now - practiceRefreshLastAttempt <
      PRACTICE_SNAPSHOT_TTL
  ) {
    return false;
  }

  const period = getStagingReportingPeriod();

  if (!period) return false;

  practiceRefreshInProgress = true;
  practiceRefreshLastAttempt = now;

  const account = accountVersion;
  const current = currentVersion;

  try {
    const data = NFL_STAGING_PREVIEW
      ? await getStagingPracticeSnapshot()
      : await getPracticeSnapshot();

    if (
      account !== accountVersion ||
      current !== currentVersion ||
      document.hidden ||
      !currentDataReady
    ) {
      return false;
    }

    if (
      !$("loadButton") ||
      $("loadButton").disabled
    ) {
      return false;
    }

    const groups = collectLineupAlerts(
      selectedLeagues().filter(lineupOpen)
    );

    const players = [
      ...groups.questionable.values()
    ].sort((a,b) =>
      b.leagues.length-a.leagues.length ||
      a.name.localeCompare(b.name)
    );

    const signaturePlayers = lineupAlertView === "league" ? [...groups.high.values(), ...players, ...groups.locked.values(), ...groups.unverified.values()] : players;
    if (!signaturePlayers.length) return false;

    const signature = buildPracticeRefreshSignature(
      data,
      period,
      signaturePlayers,
      new Date()
    );

    if (signature === practiceRefreshSignature) {
      return false;
    }

    renderAlertRows(container, players);
    if (lineupAlertView === "league") {
      for (const [host, rows] of alertViewRows) if (host !== container) renderAlertRows(host, rows);
    }

    if (NFL_STAGING_PREVIEW) {
      const indicators = [
        ...document.querySelectorAll(
          "#suggestionsList .suggestion-practice-indicators, #thursdaySuggestionsList .suggestion-practice-indicators, #fridaySuggestionsList .suggestion-practice-indicators, #saturdaySuggestionsList .suggestion-practice-indicators"
        )
      ];

      for (const indicator of indicators) {
        const parent = indicator.parentElement;
        const playerId = indicator.dataset.playerId;

        if (!parent || !playerId) continue;

        indicator.remove();

        renderSuggestionPracticeIndicators(
          parent,
          playerId
        );
      }
    }

    practiceRefreshSignature = signature;

    return true;
  } catch (error) {
    console.warn(
      "Automatic practice report refresh failed:",
      error.message
    );

    return false;

  } finally {
    practiceRefreshInProgress = false;
  }
}

// ----------------------------------
// LINEUP ALERT CARDS (UI-REDESIGN.1)
// ----------------------------------

// Cards stay open across re-renders, keyed by list and player or league.
const expandedAlertCards = new Set();

const ALERT_TAG_SHORT = {
  QUESTIONABLE:"Q",
  OUT:"O",
  DOUBTFUL:"D",
  IR:"IR",
  "BYE WEEK":"BYE",
  "EMPTY SLOT":"EMPTY",
  "ZERO PROJECTION":"0 PTS"
};

function alertTone(container) {
  if (container?.id === "highPriorityList") return "red";
  if (container?.id === "questionableList") return "orange";
  return "neutral";
}

function appendAlertCardTags(host, player) {
  const tags = append(host,"span","","tags alert-card-tags");
  for (const reason of player.reasons || []) {
    const tag = append(
      tags,"span",ALERT_TAG_SHORT[reason] || reason,
      `tag alert-tag-short ${["QUESTIONABLE","ZERO PROJECTION"].includes(reason) ? "orange" : "red"}`
    );
    const label = reason.charAt(0) + reason.slice(1).toLowerCase();
    tag.title = label;
    tag.setAttribute("role","img");
    tag.setAttribute("aria-label",label);
  }
  return tags;
}

// Header with a chevron button, main column and right-hand column; the
// body opens below. A click anywhere on the header also toggles it.
function alertCardShell(container, card, key, label) {
  card.replaceChildren();
  card.classList.add("alert-card",`alert-tone-${alertTone(container)}`);
  const storeKey = `${container?.id || "alerts"}:${key}`;
  const header = append(card,"div","","alert-card-header");
  const toggle = append(header,"button","","alert-card-toggle");
  toggle.type = "button";
  append(toggle,"span","›","alert-card-chevron").setAttribute("aria-hidden","true");
  const main = append(header,"div","","alert-card-main");
  const side = append(header,"div","","alert-card-side");
  const body = append(card,"div","","alert-card-body");
  const setOpen = open => {
    body.hidden = !open;
    card.classList.toggle("is-open",open);
    toggle.setAttribute("aria-expanded",String(open));
    toggle.setAttribute("aria-label",`${open ? "Hide" : "Show"} details for ${label}`);
    if (open) expandedAlertCards.add(storeKey); else expandedAlertCards.delete(storeKey);
  };
  setOpen(expandedAlertCards.has(storeKey));
  toggle.addEventListener("click",event => {
    event.stopPropagation();
    setOpen(body.hidden);
  });
  header.addEventListener("click",event => {
    if (event.target.closest("a,button,summary,input,select")) return;
    setOpen(body.hidden);
  });
  return {card, header, toggle, main, side, body, setOpen};
}

function alertLeagueItem(league) {
  return leagueData.find(x => String(x.league?.league_id) === String(league.id));
}

function alertLeagueMeta(host, league) {
  const meta = append(host,"span","","alert-league-meta");
  if (league.teamRecord?.record) {
    append(meta,"span",league.teamRecord.record,`inline-league-record ${portfolioRankColor(league.teamRecord.rank)}`);
    append(meta,"span"," · ","alert-league-separator");
  }
  const place = append(
    meta,"span",
    league.isChopped ? "🪓" : league.place == null ? "—" : ordinal(league.place),
    `practice-league-place ${league.isChopped ? "practice-league-chopped" : portfolioRankColor(league.place)}`
  );
  if (league.isChopped) {
    place.title = "Chopped league — place is not applicable.";
    place.setAttribute("role","img");
    place.setAttribute("aria-label","Chopped league; place not applicable");
  } else {
    place.title = league.place == null ? "League standing unavailable." : "Estimated league standing.";
  }
  return meta;
}

function appendAlertCardLeagues(host, leagues) {
  const list = append(host,"div","","alert-league-list alert-card-leagues");
  for (const league of leagues) {
    const line = append(list,"div","","alert-league-item");
    const icon = leagueTypeIcon(league.id);
    if (icon) line.append(icon);
    const textWrap = append(line,"span","","alert-league-text");
    appendLeagueNameLabel(textWrap,league.name,"span","practice-league-name");
    alertLeagueMeta(textWrap,league);
    const item = alertLeagueItem(league);
    const badge = item ? playoffInlineBadge(item) : null;
    if (badge) line.append(badge);
  }
  return list;
}

// Small Wed/Thu/Fri boxes mirrored from the full practice days, so the
// header and the report never disagree.
const MINI_PRACTICE_CODES = {
  "practice-dnp":"DNP",
  "practice-lp":"LP",
  "practice-fp":"FP",
  "practice-upcoming":"—",
  "practice-awaiting":"…",
  "practice-conflict":"!"
};

function syncAlertMiniDays(mini, daysContainer) {
  mini.replaceChildren();
  const tiles = [...daysContainer.querySelectorAll(".practice-day")];
  mini.hidden = !tiles.length;
  for (const tile of tiles) {
    const style = [...tile.classList].find(name => name.startsWith("practice-") && name !== "practice-day") || "practice-unknown";
    const weekday = (tile.querySelector(".practice-day-label")?.textContent || "").split(" · ")[0].trim();
    const value = (tile.querySelector(".practice-day-value")?.textContent || "").trim();
    const day = append(mini,"span","",`alert-mini-day ${style}`);
    append(day,"span",weekday.charAt(0),"alert-mini-day-label").setAttribute("aria-hidden","true");
    append(day,"b",MINI_PRACTICE_CODES[style] || "?","alert-mini-day-value").setAttribute("aria-hidden","true");
    day.setAttribute("role","img");
    day.setAttribute("aria-label",`${weekday || "Practice"}: ${value || "Unknown"}`);
    day.title = `${weekday}: ${value || "Unknown"}`;
  }
}

function restructureAlertPracticeCard(container, parts) {
  const {card, player, leagues} = parts;
  const extras = [...card.querySelectorAll(":scope > .intel-preview")];
  const shell = alertCardShell(container, card, String(player.id || player.name), player.name);
  shell.main.append(parts.identity, parts.matchup);
  const line = append(shell.main,"div","","alert-card-injury");
  appendAlertCardTags(line, player);
  line.append(parts.injuryElement);
  append(shell.side,"span",plural(leagues.length,"league"),"alert-card-count");
  const mini = append(shell.side,"div","","alert-mini-days");
  const sync = () => syncAlertMiniDays(mini, parts.daysContainer);
  new MutationObserver(sync).observe(parts.daysContainer,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["class"]});
  sync();
  appendAlertCardLeagues(shell.body, leagues);
  const report = append(shell.body,"div","","alert-card-report");
  report.append(parts.notice, parts.daysContainer, parts.trendElement, ...extras, parts.footer, parts.refreshWarning, parts.reportDetails);
}

// Players without a practice card: bye, empty slot, zero projection, locked.
function renderAlertSimpleCard(container, player, leagues) {
  const card = append(container,"article","","alert-item");
  const shell = alertCardShell(container, card, String(player.id || player.name), player.name);
  const identity = append(shell.main,"div","","practice-player-name");
  appendAlertIdentity(identity, player, true);
  append(
    shell.main,"div",
    player.reasons.includes("EMPTY SLOT") ? `Unfilled starting position · ${player.gameTime}` : alertGameText(player),
    "practice-player-meta practice-matchup"
  );
  const line = append(shell.main,"div","","alert-card-injury");
  appendAlertCardTags(line, player);
  const injury = String(player.injury || "").trim();
  if (injury && !/^(—|-|none|healthy)$/i.test(injury)) append(line,"span",injury,"practice-injury");
  append(shell.side,"span",plural(leagues.length,"league"),"alert-card-count");
  appendAlertCardLeagues(shell.body, leagues);
  return card;
}

// Shared renderer for red, orange, and locked alerts.
// Each player lists every affected starting league.
let lineupAlertView = "player";
const alertViewRows = new Map();
function appendAlertRecord(host, league) {
  if (league.teamRecord) append(host,"span",` (${league.teamRecord.record})`,
    `inline-league-record ${portfolioRankColor(league.teamRecord.rank)}`);
}
function sortAlertLeagues(leagues) {
  return [...leagues].sort(
    globalThis.NFL_PlayerExposure.compareLeaguePriority
  );
}
function groupAlertsByLeague(players) {
  const groups = new Map();
  for (const player of players) for (const league of player.leagues) {
    if (!groups.has(league.id)) groups.set(league.id,{...league,players:[]});
    groups.get(league.id).players.push(player);
  }
  return sortAlertLeagues([...groups.values()]);
}
function appendAlertIdentity(host, player, logo = false) {
  const pos = String(player.position || "").toUpperCase();
  if (pos && pos !== "—") append(host,"span",pos,`exposure-position pos-${pos.toLowerCase()}`);
  append(host,"span",player.name,"alert-player-name");
  if (logo) appendTeamLogo(host, player.team);
}
// Inline transparent team logo, with the team code when it fails.
function appendTeamLogo(host, rawTeam) {
  const team = normalizeTeam(rawTeam);
  if (NFL_TEAMS.has(team)) {
    const img = append(host,"img","","alert-team-logo");
    img.alt = team;
    img.loading = "lazy";
    img.decoding = "async";
    img.addEventListener("error", () => {
      const fallback = document.createElement("span");
      fallback.className = "alert-team-fallback";
      fallback.textContent = team;
      img.replaceWith(fallback);
    }, {once:true});
    img.src = `https://sleepercdn.com/images/team_logos/nfl/${team.toLowerCase()}.png`;
  } else if (team) append(host,"span",team,"alert-team-fallback");
}
function appendAlertTags(host, player, shortQuestionable = false) {
  const tags = append(host,"div","","tags");
  for (const reason of player.reasons) {
    const shortened = shortQuestionable && reason === "QUESTIONABLE";
    const tag = append(tags,"span",shortened ? "Q" : reason,`tag ${["QUESTIONABLE","ZERO PROJECTION"].includes(reason) ? "orange" : "red"}`);
    if (shortened) { tag.title = "Questionable"; tag.setAttribute("role", "img"); tag.setAttribute("aria-label", "Questionable"); }
  }
}
function alertGameText(player) {
  if (player.reasons.includes("BYE WEEK")) return "No game this week";
  if (!currentDataReady || player.reasons.includes("EMPTY SLOT")) return player.gameTime || "Game details unavailable";
  const game = scheduleInfo(player.team,currentSchedule);
  if (game.opponent && typeof game.home === "boolean") return `${game.home ? "vs." : "@"} ${game.opponent} · ${shortTime(player.team,currentSchedule)}`;
  return player.gameTime || "Game details unavailable";
}
function renderLeagueAlertRows(container, players) {
  container.replaceChildren();
  if (!players.length) { append(container,"p","No matching alerts.","status"); return; }
  for (const league of groupAlertsByLeague(players)) {
    // UI-REDESIGN.1: league card with glyph, record and place, playoff badge
    // and a player count; the affected players open underneath.
    const card = append(container,"article","","league-alert-card");
    const shell = alertCardShell(container, card, `league:${league.id}`, league.name);
    const title = append(shell.main,"div","","league-alert-title");
    const icon = leagueTypeIcon(league.id);
    if (icon) title.append(icon);
    appendLeagueNameLabel(title,league.name,"strong","league-alert-name");
    alertLeagueMeta(shell.main, league);
    const item = alertLeagueItem(league);
    const badge = item ? playoffInlineBadge(item) : null;
    if (badge) shell.side.append(badge);
    append(shell.side,"span",plural(league.players.length,"player"),"alert-card-count");

    for (const player of league.players) {
      if (player.id && !player.reasons.includes("BYE WEEK") && player.reasons.some(reason=>["QUESTIONABLE","OUT","IR","DOUBTFUL"].includes(reason))) {
        renderPracticeCard(shell.body,player,[league],true,container.id === "questionableList");
      } else {
        const row = append(shell.body,"div","","league-alert-simple row between");
        const identity = append(row,"div");
        appendAlertIdentity(append(identity,"div","","league-alert-simple-name"),player,true);
        append(identity,"div",alertGameText(player),"status league-alert-game");
        appendAlertTags(row,player,container.id === "questionableList");
      }
    }
  }
}
for (const button of document.querySelectorAll("[data-alert-view]")) {
  button.addEventListener("click",()=>{
    lineupAlertView = button.dataset.alertView;
    for (const option of document.querySelectorAll("[data-alert-view]")) option.setAttribute("aria-pressed",String(option === button));
    for (const [container,players] of alertViewRows) renderAlertRows(container,players);
  });
}
function renderAlertRows(container,players) {
  alertViewRows.set(container,players);
  if (lineupAlertView === "league") { renderLeagueAlertRows(container,players); return; }

  const expandedPracticeDetails = new Set(
    [...container.querySelectorAll(
      ".practice-card[data-player-id]"
    )]
      .filter(card =>
        card.querySelector(
          ".practice-source-details[open]"
        )
      )
      .map(card => card.dataset.playerId)
  );

  container.replaceChildren();

  if (!players.length) {
    append(
      container,"p",
      "No matching alerts.","status"
    );
    return;
  }

  for (const p of players) {
    const leagues = sortAlertLeagues(p.leagues);

    // Practice cards for injury designations; simple cards for the rest.
    if (
      PRACTICE_CARD_PREVIEW &&
      p.id &&
      ["highPriorityList", "questionableList"].includes(container.id) &&
      !p.reasons.includes("ZERO PROJECTION") &&
      !p.reasons.includes("BYE WEEK") &&
      p.reasons.some(reason => ["QUESTIONABLE","OUT","IR","DOUBTFUL"].includes(reason))
    ) {
      renderPracticeCard(container, p, leagues);

      const practiceCard = container.lastElementChild;

      const details = practiceCard?.querySelector(
        ".practice-source-details"
      );

      if (
        details &&
        expandedPracticeDetails.has(String(p.id))
      ) {
        details.open = true;
      }

      continue;
    }

    renderAlertSimpleCard(container, p, leagues);
  }
}

// ----------------------------------
// LINEUP SUGGESTION CARDS
// ----------------------------------

function renderSuggestionPracticeIndicators(
  container,
  playerId,
  injuryElement = null
) {
  if (!NFL_STAGING_PREVIEW || !playerId) {
    return;
  }

  const player = playerInfo(playerId);

  const indicators = append(
    container,
    "div",
    "",
    "suggestion-practice-indicators"
  );

  indicators.dataset.playerId = String(playerId);

  const daysContainer = append(
    indicators,
    "div",
    "",
    "suggestion-practice-days"
  );

  const notice = append(
    indicators,
    "small",
    "Unverified · Beta",
    "suggestion-practice-notice"
  );

  function renderUnknown(message) {
    daysContainer.replaceChildren();

    for (let index = 0; index < 3; index++) {
      const tile = append(
        daysContainer,
        "div",
        "",
        "suggestion-practice-day"
      );

      append(
        tile,
        "span",
        "—",
        "suggestion-practice-label"
      );

      append(
        tile,
        "strong",
        "?",
        "suggestion-practice-value practice-unknown"
      );

      tile.title = message;
    }

    notice.textContent = "Practice data unavailable";
  }

  renderUnknown("Loading practice reports");

  notice.textContent = "Loading practice reports...";

  getStagingPracticeSnapshot().then(data => {
    if (!indicators.isConnected) return;

    const adapter =
      globalThis.NFLStagingPracticeAdapter;

    if (
      typeof adapter?.buildStagingPracticeCard
        !== "function"
    ) {
      throw new Error(
        "Dynamic practice adapter unavailable"
      );
    }

    const result =
      adapter.buildStagingPracticeCard(
        {
          player_id: player.id,
          name: player.name,
          team: normalizeTeam(player.team)
        },
        data,
        getStagingReportingPeriod(),
        new Date()
      );

    if (injuryElement) {
      injuryElement.textContent =
        result?.injury &&
        result.injury_status === "UNVERIFIED"
          ? result.injury
          : result?.injury_status === "CONFLICT"
            ? "Injury details conflict"
            : "Injury not reported";
    }

    if (!result?.days?.length) {
      renderUnknown(
        "Current reporting calendar unavailable"
      );
      return;
    }
    daysContainer.replaceChildren();

    const participationStyles = {
      DNP: "practice-dnp",
      LP: "practice-lp",
      FP: "practice-fp"
    };

    for (const day of result.days) {
      const candidate =
        day.status === "UNVERIFIED" &&
        ["DNP", "LP", "FP"].includes(
          day.candidate_status
        )
          ? day.candidate_status
          : null;

      const upcoming =
        day.status === "UPCOMING";

      const value = candidate
        ? candidate
        : upcoming
          ? "—"
          : "?";

      const style = candidate
        ? participationStyles[candidate]
        : upcoming
          ? "practice-upcoming"
          : "practice-unknown";

      const date = new Date(
        `${day.date}T12:00:00Z`
      );

      const weekday =
        Number.isFinite(date.getTime())
          ? date.toLocaleDateString("en-US", {
              weekday: "short",
              timeZone: "UTC"
            })
          : day.day || "—";

      const tile = append(
        daysContainer,
        "div",
        "",
        "suggestion-practice-day"
      );

      append(
        tile,
        "span",
        weekday,
        "suggestion-practice-label"
      );

      append(
        tile,
        "strong",
        value,
        `suggestion-practice-value ${style}`
      );

      if (candidate && day.estimated === true) {
        append(
          tile,
          "small",
          "Est.",
          "suggestion-practice-estimated"
        );
      }

      const description = [
        weekday,
        day.date,
        candidate
          ? day.candidate_label || candidate
          : day.label || "Unknown",
        candidate ? "Unverified beta data" : "",
        day.estimated === true ? "Estimated" : "",
        day.preservation_status === "RETAINED"
          ? "Previously collected"
          : ""
      ].filter(Boolean).join(" · ");

      tile.title = description;
      tile.setAttribute("aria-label", description);
    }

    notice.textContent = stagingPracticeRefreshError
      ? "Unverified · Refresh unavailable"
      : "Unverified · Beta";

    indicators.title =
      `Week ${data.week} · Snapshot: ` +
      new Date(data.generated_at).toLocaleString();

  }).catch(error => {
    if (!indicators.isConnected) return;

    renderUnknown(
      "Practice report snapshot unavailable"
    );

    console.warn(
      "Suggestion practice indicators unavailable:",
      error
    );
  });
}
function buildSuggestionCategorySummary(suggestions,type) {
  const matching = suggestions.filter(
    suggestion => suggestion.type === type
  );

  if (!matching.length) return "";

  function abbreviatedName(id) {
    const player = playerDatabase?.[String(id)] || {};

    return player.last_name ||
      playerInfo(id).name;
  }

  function playerLabel(id) {
    const info = playerInfo(id);

    return `${info.position} – ${abbreviatedName(id)}`;
  }

  function uniqueLabels(labels) {
    return [...new Set(labels)].join(", ");
  }

  if (type === "availability") {
    return uniqueLabels(
      matching.map(suggestion => {
        if (
          suggestion.reason === "EMPTY SLOT REPLACEMENT" ||
          suggestion.reason === "UNRESOLVED EMPTY SLOT"
        ) {
          return `${displayPosition(suggestion.lineupSlot)} – Empty slot`;
        }

        const id =
          suggestion.affectedPlayerId ||
          suggestion.outgoingPlayerId;

        if (!id) return "";

        const reasons =
          suggestion.reason === "BYE REPLACEMENT"
            ? ["BYE"]
            : (suggestion.availabilityReasons || [])
                .map(reason =>
                  reason === "BYE WEEK" ? "BYE" : reason
                );

        const reasonText = reasons.length
          ? ` (${reasons.join(" + ")})`
          : "";

        return playerLabel(id) + reasonText;
      }).filter(Boolean)
    );
  }

  if (type === "questionable") {
    return uniqueLabels(
      matching.map(suggestion => {
        const id =
          suggestion.affectedPlayerId ||
          suggestion.practicePlayerId;

        if (!id) return "";

        if (
          suggestion.reason === "ZERO PROJECTION REPLACEMENT" ||
          suggestion.reason === "ZERO PROJECTION REVIEW"
        ) {
          return `${playerLabel(id)} (${suggestion.unprojectedStarter ? "no projection" : "0.0 league points"})`;
        }

        return playerLabel(id) + " (Q)";
      }).filter(Boolean)
    );
  }

  if (type === "flex") {
    // Earlier players on a pre-Sunday deadline slate, labeled by day.
    const deadlineGroups = deadlineSlateKeys().map(key => {
      const players = matching.filter(
        suggestion =>
          suggestion.earlierPlayerId &&
          kickoffWeekday(suggestion.earlierKickoff) === deadlineSlate(key).weekday
      );
      return players.length
        ? deadlineSlate(key).weekday.toUpperCase() + " – " + uniqueLabels(
            players.map(
              suggestion =>
                abbreviatedName(suggestion.earlierPlayerId)
            )
          )
        : "";
    }).filter(Boolean);

    return deadlineGroups.join(" · ");
  }

  if (type === "points") {
    const gains = matching.map(
      suggestion => suggestion.projectedGain
    );

    if (!gains.every(
      gain => Number.isFinite(gain)
    )) return "";

    const total = gains.reduce(
      (sum,gain) => sum + gain,0
    );

    const estimated = matching.some(suggestion =>
      suggestion.outgoingEstimated || suggestion.incomingEstimated
    );

    return total > 0
      ? `+${formatPoints(total)} projected league points` +
        (estimated ? " (est.)" : "")
      : "";
  }

  return "";
}

// Leagues whose bench injury report the user opened. Closed otherwise, so lineup
// changes scan quickly; an open one stays open when the cards refresh.
const openBenchReports = new Set();

function renderBenchInjuryMonitoring(
  container,
  item,
  suggestions
) {
  const leagueId = String(item.league?.league_id);
  const section = append(
    container,"details","","suggestion-bench-section"
  );
  section.open = openBenchReports.has(leagueId);
  section.addEventListener("toggle",() => {
    if (section.open) openBenchReports.add(leagueId);
    else openBenchReports.delete(leagueId);
  });

  const toggle = append(section,"summary","");
  append(
    toggle,"strong",
    "Bench — Injury Report",
    "suggestion-bench-heading"
  );
  const playerCount = append(toggle,"span","","suggestion-bench-count");
  append(toggle,"span","","exposure-chevron").setAttribute("aria-hidden","true");

  const content = append(
    section,"div","","suggestion-bench-content"
  );

  function render(snapshot) {
    if (!section.isConnected) return;

    content.replaceChildren();

    const players = buildBenchInjuryMonitoring(
      item,suggestions,snapshot
    );
    playerCount.textContent = players.length
      ? `${players.length} ${players.length === 1 ? "player" : "players"}`
      : "";

    if (!players.length) {
      const currentSnapshot = Boolean(
        snapshot &&
        stagingSnapshotMatchesCurrentPeriod(snapshot)
      );

      append(
        content,"div",
        currentSnapshot
          ? "No bench injury entries identified in available data. Report coverage may be incomplete."
          : "Practice report monitoring unavailable.",
        "suggestion-note"
      );

      return;
    }

    function benchSeverity(player) {
      const designation = String(
        player.designation || ""
      ).toUpperCase();

      if (["IR","INJURED RESERVE","OUT","O"].includes(designation)) {
        return 0;
      }

      if (["DOUBTFUL","D"].includes(designation)) {
        return 1;
      }

      if (["QUESTIONABLE","Q"].includes(designation)) {
        return 2;
      }

      return 3;
    }

    function benchKickoff(player) {
      if (!player.kickoff) return Infinity;

      const time =
        new Date(player.kickoff).getTime();

      return Number.isFinite(time)
        ? time
        : Infinity;
    }

    const sortedPlayers = [...players].sort((a,b) => {
      const severityDifference =
        benchSeverity(a) - benchSeverity(b);

      if (severityDifference !== 0) {
        return severityDifference;
      }

      const aTime = benchKickoff(a);
      const bTime = benchKickoff(b);

      if (aTime !== bTime) {
        return aTime - bTime;
      }

      return a.name.localeCompare(b.name);
    });

    for (const player of sortedPlayers) {
      const row = append(
        content,"div","","suggestion"
      );

      const head = append(
        row,"div","","suggestion-head"
      );

      const identity = append(
        head,"div","","suggestion-bench-player"
      );

      append(
        identity,"div",
        player.name,
        "suggestion-name"
      );

      append(
        identity,"div",
        `${player.position} · ${player.team}`,
        "suggestion-meta"
      );

      const injury = append(
        identity,"div",
        player.injuryStatus === "CONFLICT"
          ? "Injury details conflict"
          : player.injuryStatus === "UNVERIFIED" &&
              player.injury
            ? player.injury
            : "Injury not reported",
        "suggestion-injury-description"
      );

      const badges = append(
        head,"div","",
        "tags suggestion-practice-tags"
      );

      append(
        badges,"span","BENCH","tag blue"
      );

      if (player.designation) {
        const designation =
          player.designation.toUpperCase();

        const color = [
          "OUT","IR","DOUBTFUL"
        ].includes(designation)
          ? "red"
          : "orange";

        append(
          badges,"span",
          designation,
          `tag ${color}`
        );
      }

      append(
        identity,"div",
        shortTime(player.team,currentSchedule),
        "suggestion-note"
      );

      if (
        NFL_STAGING_PREVIEW &&
        snapshot &&
        stagingSnapshotMatchesCurrentPeriod(snapshot)
      ) {
        renderSuggestionPracticeIndicators(
          badges,
          player.playerId,
          injury
        );
      } else {
        append(
          badges,"small",
          "Practice data unavailable",
          "suggestion-practice-notice"
        );
      }
    }

    append(
      content,"div",
      "Informational only · Not included in suggestion counts.",
      "suggestion-note"
    );
  }

  append(
    content,"div",
    "Checking bench injury reports...",
    "suggestion-note"
  );

  if (NFL_STAGING_PREVIEW) {
    getStagingPracticeSnapshot()
      .then(snapshot => {
        render(
          stagingSnapshotMatchesCurrentPeriod(snapshot)
            ? snapshot
            : null
        );
      })
      .catch(() => render(null));
  } else {
    Promise.resolve().then(() => render(null));
  }
}

function sortLineupSuggestionsForDisplay(suggestions) {
  const priorities = {
    availability:0,
    points:1,
    flex:2,
    questionable:3
  };

  function kickoffTime(value) {
    if (!value) return Infinity;

    const time = new Date(value).getTime();

    return Number.isFinite(time)
      ? time
      : Infinity;
  }

  function availabilitySeverity(suggestion) {
    if (
      [
        "BYE REPLACEMENT",
        "EMPTY SLOT REPLACEMENT",
        "UNRESOLVED EMPTY SLOT"
      ].includes(suggestion.reason)
    ) return 0;

    const reasons = (
      suggestion.availabilityReasons || []
    ).map(reason =>
      String(reason).toUpperCase()
    );

    if (reasons.some(reason =>
      ["BYE","BYE WEEK","NO NFL TEAM","IR","OUT"].includes(reason)
    )) return 0;

    if (reasons.includes("DOUBTFUL")) {
      return 1;
    }

    return 2;
  }

  function compare(a,b) {
    const categoryDifference =
      (priorities[a.type] ?? 99) -
      (priorities[b.type] ?? 99);

    if (categoryDifference !== 0) {
      return categoryDifference;
    }

    if (a.type === "availability") {
      const severityDifference =
        availabilitySeverity(a) -
        availabilitySeverity(b);

      if (severityDifference !== 0) {
        return severityDifference;
      }
    }

    if (a.type === "points") {
      const gainDifference =
        (b.projectedGain ?? 0) -
        (a.projectedGain ?? 0);

      if (gainDifference !== 0) return gainDifference;

      // Equal gains: the move whose earlier game locks first goes first.
      const aLock = Math.min(
        kickoffTime(a.outgoingKickoff),
        kickoffTime(a.incomingKickoff)
      );
      const bLock = Math.min(
        kickoffTime(b.outgoingKickoff),
        kickoffTime(b.incomingKickoff)
      );

      return aLock === bLock
        ? 0
        : aLock - bLock;
    }

    const aKickoff = kickoffTime(
      a.type === "flex"
        ? a.earlierKickoff
        : a.kickoff
    );

    const bKickoff = kickoffTime(
      b.type === "flex"
        ? b.earlierKickoff
        : b.kickoff
    );

    return aKickoff === bKickoff
      ? 0
      : aKickoff - bKickoff;
  }

  // Suggestions that must be done in sequence (a required replacement, the
  // FLEX swap that depends on it, and any upgrade that waits for the swap)
  // keep their engine order as one unit. Every unit, including a single
  // suggestion, sorts by its highest-priority member. The sort is stable.
  const units = [];
  const chains = new Map();

  for (const suggestion of suggestions) {
    const key = suggestion.chainKey;

    if (!key) {
      units.push([suggestion]);
      continue;
    }

    if (!chains.has(key)) {
      const unit = [];
      chains.set(key,unit);
      units.push(unit);
    }

    chains.get(key).push(suggestion);
  }

  return units
    .map(unit => ({
      unit,
      lead:unit.reduce((best,suggestion) =>
        compare(suggestion,best) < 0 ? suggestion : best
      )
    }))
    .sort((a,b) => compare(a.lead,b.lead))
    .flatMap(entry => entry.unit);
}

// unprojected collects the names of the players behind a missing projection.
function getLineupSuggestionCoverage(item, unprojected = new Set()) {
  const issues = new Set();

  if (
    !currentDataReady ||
    !playerDatabase ||
    !hasVerifiedNFLSchedule(
      currentNFLWeek,currentSchedule
    )
  ) {
    issues.add("Current NFL data unavailable");
    return [...issues];
  }

  const roster = item.myRoster;

  if (
    !Array.isArray(roster?.players) ||
    !Array.isArray(roster?.starters) ||
    !Array.isArray(item.league.roster_positions)
  ) {
    issues.add("Roster data incomplete");
    return [...issues];
  }

  const slots = reviewedSlots(item);

  const expectedSlots =
    item.league.roster_positions.filter(
      position => !["BN","IR","TAXI"].includes(
        String(position).toUpperCase()
      )
    ).length;

  if (
    !expectedSlots ||
    lineupSlots(item).length !== expectedSlots ||
    slots.some(slot => !slot.id || slot.id === "0")
  ) {
    issues.add("Starting lineup incomplete");
  }

  const starters = new Set(
    roster.starters.map(String)
  );

  const reserve = new Set(
    (roster.reserve || []).map(String)
  );

  const taxi = new Set(
    (roster.taxi || []).map(String)
  );

  const bench = roster.players.map(String).filter(
    id =>
      id &&
      id !== "0" &&
      !starters.has(id) &&
      !reserve.has(id) &&
      !taxi.has(id)
  );

  for (const slot of slots) {
    if (!slot.id || slot.id === "0") continue;

    if (!playerDatabase[slot.id]) {
      issues.add("Starter information unavailable");
      continue;
    }

    const state = currentTiming(slot.id);

    if (state === "unknown" && !confirmedTeamlessPlayer(slot.id)) {
      issues.add("Starter kickoff unverified");
    }

    if (
      state === "upcoming" &&
      !Number.isFinite(projectedPoints(slot.id,item))
    ) {
      issues.add("League-scored starter projections incomplete");
      unprojected.add(playerInfo(slot.id).name);
    }
  }

  for (const id of bench) {
    if (!playerDatabase[id]) {
      issues.add("Bench player information unavailable");
      continue;
    }

    if (confirmedTeamlessPlayer(id) || playerAlertPriority(id) === "high") {
      continue;
    }

    const eligibleSlots = slots.filter(
      slot =>
        eligibleFor(id,slot.slot) &&
        currentTiming(slot.id) !== "locked"
    );

    if (!eligibleSlots.length) continue;

    const state = currentTiming(id);

    if (state === "unknown") {
      issues.add("Bench kickoff unverified");
    }

    if (
      state === "upcoming" &&
      !Number.isFinite(projectedPoints(id,item)) &&
      !notProjectedToPlay(id)
    ) {
      issues.add("League-scored replacement projections incomplete");
      unprojected.add(playerInfo(id).name);
    }
  }

  return [...issues];
}

function getCriticalLineupCoverageIssues(issues) {
  const optionalBenchIssues = new Set([
    "Bench player information unavailable",
    "Bench kickoff unverified",
    "League-scored replacement projections incomplete",
    "League-scored starter projections incomplete"
  ]);

  return issues.filter(
    issue => !optionalBenchIssues.has(issue)
  );
}

// Bipartite augmenting paths retain every previously matched earlier player
// while finding a maximum-cardinality compatible set. Pre-Sunday deadline
// (Thursday, Friday or Saturday) candidates are matched first; later candidates
// cannot evict them from the result.
function selectFlexSwaps(candidates) {
  const byFlex = new Map();
  for (const candidate of candidates) {
    const key = candidate.flex.index;
    if (!byFlex.has(key)) byFlex.set(key, []);
    byFlex.get(key).push(candidate);
  }
  const compareId = (a,b) => String(a).localeCompare(String(b));
  const groups = [...byFlex.values()];
  // A fixed slot whose own change can wait is not pulled into an early deadline
  // when another one fits.
  const pending = candidate => candidate.prerequisites?.length ? 1 : 0;
  for (const group of groups) group.sort((a,b) =>
    pending(a)-pending(b) || b.difference-a.difference || compareId(a.fixed.id,b.fixed.id));
  groups.sort((a,b) => Number(Boolean(b[0].deadline))-Number(Boolean(a[0].deadline)) ||
    a[0].flexTime-b[0].flexTime || compareId(a[0].flex.id,b[0].flex.id));
  const matched = new Map();
  function assign(group, seen) {
    for (const candidate of group) {
      const key = candidate.fixed.index;
      if (seen.has(key)) continue;
      seen.add(key);
      const previous = matched.get(key);
      if (!previous || assign(byFlex.get(previous.flex.index),seen)) {
        matched.set(key,candidate);
        return true;
      }
    }
    return false;
  }
  for (const group of groups) assign(group,new Set());
  const selected = new Set(matched.values());
  return groups.flatMap(group => group.filter(candidate => selected.has(candidate)));
}

function flexKickoffDifferenceEligible(difference) {
  return Number.isFinite(difference) && difference > 60 * 60 * 1000;
}

// A loaded player record explicitly reporting no team is not a schedule failure.
// Missing records or unrecognized nonblank team codes remain unverified.
function confirmedTeamlessPlayer(id) {
  const raw = playerDatabase?.[String(id)];
  return Boolean(raw && Object.prototype.hasOwnProperty.call(raw,"team") &&
    (raw.team === null || (typeof raw.team === "string" && !raw.team.trim())));
}

// NO-PROJECTION.1: Sleeper lists him this week without a single projected stat (only his
// draft position, adp_…), as it does for backups who are not expected to play. Nothing is
// missing then. Without his row, with any stat, with no projected teammate, or when he is
// first on the depth chart, it stays a gap. He still has no projection: unknown, never 0.
let projectedTeams = {source:null,teams:new Set()};
function notProjectedToPlay(id) {
  const stats = currentProjectionStats.get(String(id)), info = playerInfo(id);
  if (!stats || currentProjections.has(String(id)) || !Object.keys(stats).every(key => key.startsWith("adp_")) || info.depthChartOrder === 1) return false;
  if (projectedTeams.source !== currentProjections) projectedTeams = {source:currentProjections,
    teams:new Set([...currentProjections].filter(([,points]) => points > 0).map(([player]) => playerInfo(player).team))};
  return NFL_TEAMS.has(info.team) && projectedTeams.teams.has(info.team);
}

// The lines under a league: who has no projection, instead of that some are missing.
function coverageLines(issues, names = []) {
  const unscored = issue => /^League-scored (starter|replacement) projections incomplete$/.test(issue);
  if (!names.length || !issues.some(unscored)) return issues;
  return [...issues.filter(issue => !unscored(issue)),`No projection for ${names.join(", ")}`];
}

// Shared action eligibility; unresolved candidates may still be diagnosed, never ranked.
function isVerifiedLineupReplacement(id) {
  return Boolean(playerDatabase?.[String(id)]) && !confirmedTeamlessPlayer(id) &&
    NFL_TEAMS.has(playerInfo(id).team) && playerAlertPriority(id) !== "high" &&
    currentTiming(id) === "upcoming";
}

// Pre-Sunday lineup deadlines. Thursday night, Friday (such as Christmas or
// Black Friday) and late-season Saturday games share one review pipeline; game
// weekdays use Eastern time. Only the next day still to play shows (owner request);
// see activeDeadlineSlate().
function deadlineSlate(key) {
  return {
    thursday:{key:"thursday",label:"Thursday",weekday:"Thu"},
    friday:{key:"friday",label:"Friday",weekday:"Fri"},
    saturday:{key:"saturday",label:"Saturday",weekday:"Sat"}
  }[key];
}

// In kickoff order: the first match is the earliest deadline.
function deadlineSlateKeys() {
  return ["thursday","friday","saturday"];
}

// KICKOFF-SPEED.1: formatting a date is slow, and one load asks for the same few
// kickoffs many thousands of times. Only the wording of one exact moment is kept,
// never whether a game has started. A moved kickoff is a new moment, and so is a
// device that changes time zone, so neither can reuse an old answer.
const kickoffTexts = new Map();
function kickoffText(style, date, locale, options) {
  const key = `${style}|${date.getTime()}|${date.getTimezoneOffset()}`;
  let text = kickoffTexts.get(key);
  if (text === undefined) {
    text = new Intl.DateTimeFormat(locale,options).format(date);
    kickoffTexts.set(key,text);
  }
  return text;
}

function kickoffWeekday(date) {
  if (!date || !Number.isFinite(Date.parse(date))) return null;
  return kickoffText("eastern-weekday",new Date(date),"en-US",{
    weekday:"short", timeZone:"America/New_York"
  });
}

function slateGame(key, game) {
  return kickoffWeekday(game?.date) === deadlineSlate(key).weekday;
}

function thursdayGame(game) {
  return slateGame("thursday",game);
}

function fridayGame(game) {
  return slateGame("friday",game);
}

function saturdayGame(game) {
  return slateGame("saturday",game);
}

// The deadline slate a game belongs to, or null for Sunday/Monday/other games.
function deadlineGameSlate(game) {
  return deadlineSlateKeys().find(key => slateGame(key,game)) || null;
}

// Coverage for one deadline, independent of weekly league warnings.
function getThursdayCoverage(item, suggestions, verified, upcoming, allSuggestions = suggestions) {
  return getSlateCoverage("thursday",item,suggestions,verified,upcoming,allSuggestions);
}

function getFridayCoverage(item, suggestions, verified, upcoming, allSuggestions = suggestions) {
  return getSlateCoverage("friday",item,suggestions,verified,upcoming,allSuggestions);
}

function getSaturdayCoverage(item, suggestions, verified, upcoming, allSuggestions = suggestions) {
  return getSlateCoverage("saturday",item,suggestions,verified,upcoming,allSuggestions);
}

function getSlateCoverage(key, item, suggestions, verified, upcoming, allSuggestions = suggestions) {
  const label = deadlineSlate(key).label;
  const critical = new Set(), limited = new Set(), unprojected = new Set(), details = [];
  const report = (level, reason, player, slot, relevance) => {
    if (level === "critical") critical.add(reason);
    if (level === "limited") limited.add(reason);
    if ((level === "critical" || level === "limited") && reason.endsWith("projections incomplete")) unprojected.add(player.name);
    details.push({level,reason,playerId:player?.id ?? null,player:player?.name ?? null,
      team:player?.team ?? null,position:player?.position ?? null,slot,
      projection:player?.projection ?? null,kickoff:player?.kickoff ?? null,
      timing:player?.timing ?? null, noGame:player?.noGame ?? null, relevance});
  };
  const finish = () => {
    if (new URLSearchParams(globalThis.location?.search || "").get(`${key}Diagnostics`) === "1") {
      const record = {leagueId:item.league.league_id,league:item.league.name,
        week:currentNFLWeek,critical:[...critical],limited:[...limited],details,
        suggestions:suggestions.map(s => ({type:s.type, incoming:s.incomingPlayerId,
          outgoing:s.outgoingPlayerId, earlier:s.earlierPlayerId,later:s.laterPlayerId,
          deadlineReview:s.deadlineReviewPlayerId, prerequisite:!!s[`${key}Prerequisite`]}))};
      (globalThis[`${key}CoverageDiagnostics`] ??= new Map()).set(String(record.leagueId),record);
      console.debug(`${label} coverage`, record);
    }
    return {critical:[...critical],limited:[...limited],unprojected:[...unprojected]};
  };
  if (!verified) { report("critical","Current NFL data unavailable",null,null,"Schedule not verified"); return finish(); }
  if (!upcoming) return finish();
  const roster = item.myRoster;
  if (!Array.isArray(roster?.players) || !Array.isArray(roster?.starters) ||
      !Array.isArray(item.league.roster_positions)) {
    report("critical","Roster data incomplete",null,null,`Cannot establish ${label} eligibility`); return finish();
  }
  const describe = id => {
    const known = !!playerDatabase[id];
    const info = playerInfo(id);
    const game = scheduleInfo(info.team,currentSchedule);
    const timing = known ? currentTiming(id) : "unknown";
    return {...info,id,known,timing,noGame:known && (confirmedTeamlessPlayer(id) || timing === "bye" || timing === "no_game"),kickoff:game.date,projection:known ? projectedPoints(id,item) : null,
      onSlate:slateGame(key,game) && (timing === "upcoming" ||
        (timing === "unknown" && Date.parse(game.date) > Date.now())),high:known && playerAlertPriority(id) === "high"};
  };
  const slots = reviewedSlots(item).map(slot => ({...slot,player:slot.id && slot.id !== "0" ? describe(slot.id) : null}));
  const expected = item.league.roster_positions.filter(p => !["BN","IR","TAXI"].includes(String(p).toUpperCase())).length;
  if (!expected || lineupSlots(item).length !== expected) report("critical","Starting lineup incomplete",null,null,"Starting slots missing");
  const excluded = new Set([...roster.starters,...(roster.reserve || []),...(roster.taxi || [])].map(String));
  const bench = [...new Set(roster.players.map(String))].filter(id => id && id !== "0" && !excluded.has(id)).map(describe);
  const open = slots.filter(s => s.player?.timing !== "locked");
  const eligible = (p,s) => !p.known || !p.eligible?.length || eligibleFor(p.id,s.slot);
  const playable = p => !p.noGame && !p.high && p.timing !== "locked";
  for (const p of bench.filter(p => p.noGame)) report("ignored","No scheduled game",p,"BN","Unavailable bench player");
  const verifiedCandidate = p => isVerifiedLineupReplacement(p.id);
  const needsReplacement = s => !s.player || s.player.noGame || s.player.high || s.player.projection === 0;
  const replacementCovered = s => allSuggestions.some(x => x.incomingPlayerId && x.lineupSlotIndex === s.index);
  const assigned = new Set(allSuggestions.map(x => x.incomingPlayerId).filter(Boolean).map(String));
  const availableReplacement = (b,s) => verifiedCandidate(b) && !assigned.has(String(b.id)) && eligible(b,s) &&
    (!s.player || s.player.high || s.player.noGame ||
      (s.player.projection === 0 && Number.isFinite(b.projection) && b.projection >= MIN_GAIN));
  const possibleSlateBench = bench.filter(p => playable(p) && p.onSlate);
  for (const slot of open) {
    const p = slot.player;
    const incoming = possibleSlateBench.some(b => eligible(b,slot));
    if (!p) {
      if (incoming && !replacementCovered(slot) && !bench.some(b => availableReplacement(b,slot)) &&
          possibleSlateBench.some(b => eligible(b,slot) && (!Number.isFinite(b.projection) || b.timing === "unknown"))) report("critical",`Empty ${label}-eligible starting slot`,null,slot.slot,`Potential ${label} replacement data unavailable`);
      else if (!incoming && !replacementCovered(slot)) report("ignored","Starting slot empty",null,slot.slot,`No known ${label} candidate`);
      continue;
    }
    const swap = open.some(other => other !== slot && other.player?.onSlate &&
      flexibleSlot(other.slot) && !flexibleSlot(slot.slot) && eligible(other.player,slot) && eligible(p,other));
    const relevant = p.onSlate || incoming || swap;
    if (p.noGame) { report("evaluated","No scheduled game",p,slot.slot,"Starter availability alert"); continue; }
    if (!p.known || p.timing === "unknown") report(relevant ? "critical" : "limited",
      !p.known ? "Starter information unavailable" : "Starter kickoff unverified",p,slot.slot,
      relevant ? `${label} starter, replacement or FLEX dependency` : `${label} involvement unknown`);
    if (p.timing === "upcoming" && !p.high && !Number.isFinite(p.projection)) report(
      p.onSlate || incoming ? "limited" : "ignored","League-scored starter projections incomplete",p,slot.slot,
      p.onSlate || incoming ? `${label} points comparison unavailable; availability and kickoff checks remain active` : "Unrelated points comparison");
  }
  for (const p of bench.filter(playable)) {
    const targets = open.filter(s => eligible(p,s));
    if (!targets.length) { report("ignored","No eligible unlocked starting slot",p,"BN",`No ${label} starting opportunity`); continue; }
    const replacesSlate = targets.some(s => s.player?.onSlate);
    const relevant = p.onSlate || replacesSlate;
    if (Number.isFinite(p.projection) && p.timing === "upcoming") report("evaluated","Projection and kickoff available",p,"BN",relevant ? `${label} comparison possible` : "Unrelated later-game comparison");
    if (!p.known || p.timing === "unknown") report(relevant ? "critical" : "limited",
      !p.known ? "Bench player information unavailable" : "Bench kickoff unverified",p,"BN",
      relevant ? `Potential ${label} replacement` : `${label} involvement unknown`);
    if (p.timing === "upcoming" && !Number.isFinite(p.projection)) {
      const blocked = targets.some(s => (p.onSlate || s.player?.onSlate) && needsReplacement(s) &&
        !replacementCovered(s) && !bench.some(b => availableReplacement(b,s)));
      // Needed in the lineup, he is still named.
      if (!blocked && notProjectedToPlay(p.id)) report("ignored","Not projected to play",p,"BN","Listed without projected stats");
      else report(relevant ? (blocked ? "critical" : "limited") : "ignored",
        "League-scored replacement projections incomplete",p,"BN",relevant ? (blocked ? "Necessary replacement cannot be verified" : "Optional points comparison incomplete") : "Unrelated later-game comparison");
    }
  }
  return finish();
}

function isThursdaySuggestion(suggestion) {
  return isSlateSuggestion("thursday",suggestion);
}

function isFridaySuggestion(suggestion) {
  return isSlateSuggestion("friday",suggestion);
}

function isSaturdaySuggestion(suggestion) {
  return isSlateSuggestion("saturday",suggestion);
}

// A suggestion belongs to a deadline view when it is a recorded prerequisite
// of that deadline's FLEX swap or any involved player has a verified upcoming
// kickoff on that slate's Eastern-time weekday.
function isSlateSuggestion(key, suggestion) {
  if (!hasVerifiedNFLSchedule(currentNFLWeek,currentSchedule)) return false;
  if (suggestion[`${key}Prerequisite`]) return true;
  const weekday = deadlineSlate(key).weekday;
  const ids = [suggestion.incomingPlayerId, suggestion.outgoingPlayerId, ...(suggestion.moves || []).map(move => move.id),
    suggestion.affectedPlayerId, suggestion.practicePlayerId,
    suggestion.earlierPlayerId, suggestion.laterPlayerId, suggestion.deadlineReviewPlayerId];
  return ids.some(id => {
    if (!id || !playerDatabase?.[id] || currentTiming(id) !== "upcoming") return false;
    return kickoffWeekday(scheduleInfo(playerInfo(id).team,currentSchedule).date) === weekday;
  });
}

// Suggestions with nobody playing on this slate or an earlier one.
function deferredSuggestionCount(key, suggestions) {
  const keys = deadlineSlateKeys();
  const until = keys.slice(0,keys.indexOf(key)+1);
  return suggestions.filter(suggestion =>
    !until.some(slate => isSlateSuggestion(slate,suggestion))).length;
}

function isDeadlineSuggestion(suggestion) {
  return deadlineSlateKeys().some(key => isSlateSuggestion(key,suggestion));
}

// The earliest deadline slate a suggestion belongs to, or null.
function suggestionDeadlineSlate(suggestion) {
  return deadlineSlateKeys().find(key => isSlateSuggestion(key,suggestion)) || null;
}

function renderSuggestions(items) {
  for (const key of deadlineSlateKeys()) globalThis[`${key}CoverageDiagnostics`]?.clear();
  const ready = currentDataReady && Boolean(playerDatabase);
  $("suggestionStatus").hidden = ready;
  if (!ready) {
    $("suggestionsList").replaceChildren();
    if ($("suggestionsLegend")) $("suggestionsLegend").hidden = true;
    text("suggestionStatus", currentDataError || "Waiting for player and week data.");
    text("suggestionsSectionSummary", "Current-week suggestions unavailable");
    renderSectionSuggestionDots("suggestionsSectionDots");
    for (const key of deadlineSlateKeys()) {
      const slate = deadlineSlate(key);
      const section = $(`${key}SuggestionsSection`);
      $(`${key}SuggestionsList`).replaceChildren();
      section.hidden = !deadlineSectionVisible(key);
      section.classList.remove(`${key}-action-needed`, `${key}-review-clear`);
      text(`${key}SuggestionsSectionSummary`, `${slate.label} lineup review incomplete`);
      renderSectionSuggestionDots(`${key}SuggestionsSectionDots`);
      renderDeadlineCountdown(key, !section.hidden);
    }
    return;
  }
  const cards = [];

  for (const item of items) {
    const hasExplicitEmptyStarter =
      Array.isArray(item.myRoster?.starters) &&
      item.myRoster.starters.some(
        id => id === "0" || id === 0
      );
    const hasEmptyRoster =
      Array.isArray(item.myRoster?.players) &&
      item.myRoster.players.length === 0;

    if (
      isBestBall(item.league) ||
      isEliminatedChoppedRoster(item) ||
      (hasEmptyRoster && !hasExplicitEmptyStarter)
    ) continue;

    const suggestions = buildSuggestions(item), unprojected = new Set();

    cards.push({
      item,
      suggestions,
      closeCalls:buildCloseCalls(item,suggestions),
      coverageIssues:getLineupSuggestionCoverage(item,unprojected),
      unprojected:[...unprojected]
    });
  }

  renderSuggestionCards(cards, false);
  for (const key of deadlineSlateKeys()) renderDeadlineSection(key, cards);
}

// Games scheduled on a deadline slate (verified or not) in the loaded week.
function slateScheduledGames(key) {
  return [...(currentSchedule?.values?.() || [])].filter(game => slateGame(key,game));
}

// A slate game whose players can still be changed.
function slateGameUpcoming(game, now = new Date()) {
  return !["Live","Final"].includes(game.state) && Date.parse(game.date) > now.getTime();
}

// ONE-DAY.1 (owner request): one day's suggestions at a time, Tuesday through
// Saturday local time. The earliest day with a game still to kick off is the
// active one, so the next day appears only once every earlier game has locked,
// and a day without games is skipped. With no game on any of these days,
// Thursday stays through Thursday to say so (or that the schedule is missing).
function activeDeadlineSlate(now = new Date()) {
  const day = now.getDay();
  if (day < 2) return null;
  const next = deadlineSlateKeys().find(key =>
    slateScheduledGames(key).some(game => slateGameUpcoming(game,now)));
  if (next) return next;
  const anyGames = deadlineSlateKeys().some(key => slateScheduledGames(key).length);
  return !anyGames && day <= 4 ? "thursday" : null;
}

// Every game underway: the read-only copy stays on Live until local midnight.
function slateLockedToday(key, now = new Date()) {
  const games = slateScheduledGames(key);
  if (!games.length || games.some(game => slateGameUpcoming(game,now))) return false;
  const last = Math.max(...games.map(game => Date.parse(game.date)));
  return new Date(last).toDateString() === now.toDateString();
}

function deadlineSectionVisible(key, now = new Date()) {
  return !lineupsResting && (activeDeadlineSlate(now) === key || slateLockedToday(key,now));
}

// One deadline view (Thursday Night, Friday or Saturday) filtering the weekly cards.
function renderDeadlineSection(key, cards) {
  const label = deadlineSlate(key).label;
  const inWindow = deadlineSectionVisible(key);
  const verified = hasVerifiedNFLSchedule(currentNFLWeek,currentSchedule);
  const games = verified ? slateScheduledGames(key) : [];
  const upcoming = games.some(game => slateGameUpcoming(game));
  const evaluated = inWindow ? cards.map(card => {
    const suggestions = card.suggestions.filter(s => isSlateSuggestion(key,s));
    const coverage = getSlateCoverage(key,card.item,suggestions,verified,upcoming,card.suggestions);
    return {...card,suggestions,deferredCount:deferredSuggestionCount(key,card.suggestions),coverageIssues:[...coverage.critical,...coverage.limited],unprojected:coverage.unprojected,
      deadlineCritical:coverage.critical,deadlineLimited:coverage.limited};
  }) : [];
  const focusedCards = evaluated.filter(card => card.suggestions.length || card.deadlineCritical.length);
  const count = focusedCards.reduce((sum,card) => sum+card.suggestions.length,0);
  const leagueCount = focusedCards.filter(card => card.suggestions.length).length;
  const incomplete = !verified || evaluated.some(card => card.deadlineCritical.length);
  const limited = evaluated.some(card => card.deadlineLimited.length);
  const section = $(`${key}SuggestionsSection`);
  section.hidden = !inWindow;
  section.classList.toggle(`${key}-action-needed`, inWindow && count > 0);
  section.classList.remove(`${key}-review-clear`);
  renderSuggestionCards(focusedCards, key);
  if (inWindow) {
    const clear = `No ${label} lineup changes needed`;
    const summary = count ? `Week ${currentNFLWeek} · ${leagueCount} ${leagueCount === 1 ? "league" : "leagues"} · ${count} ${count === 1 ? "suggestion" : "suggestions"}` +
      (incomplete ? " · Review incomplete" : limited ? " · Limited data for some players" : "") :
      incomplete ? `${label} lineup review incomplete` :
      !cards.length ? "No eligible leagues" : !games.length ? `No ${label} games this week` :
      !upcoming ? `${label} games underway or completed` :
      limited ? `No ${label} changes identified · Limited data for some players` : clear;
    text(`${key}SuggestionsSectionSummary`, summary);
    section.classList.toggle(`${key}-review-clear`, summary === clear);
  }
  // UX.1: before the last kickoff the section keeps a copy of what it shows;
  // once every game on the slate is underway it is locked (read-only, moved
  // to the Live tab by nav.js) and shows that copy.
  const locked = inWindow && verified && games.length > 0 && !upcoming;
  if (inWindow && verified && upcoming) saveSlateSnapshot(key, count, leagueCount);
  renderLockedSlate(key, locked);
  renderDeadlineCountdown(key, inWindow);
}

const SLATE_SNAPSHOT_PREFIX = "scc_slate_snapshot_v1:";

function slateSnapshotKey(key) {
  const account = commissionerAccountId ?? loadedUsername;
  return account ? `${SLATE_SNAPSHOT_PREFIX}${account}:${SEASON}:${currentNFLWeek}:${key}` : null;
}

function saveSlateSnapshot(key, count, leagueCount) {
  const storageKey = slateSnapshotKey(key);
  const list = $(`${key}SuggestionsList`);
  if (!storageKey || !list) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      v:1, count, leagueCount, savedAt:new Date().toISOString(), html:list.innerHTML
    }));
  } catch (_) { /* Storage full or blocked: the locked view says so. */ }
}

function savedSlateSnapshot(key) {
  const storageKey = slateSnapshotKey(key);
  if (!storageKey) return null;
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    return data && data.v === 1 && typeof data.html === "string" ? data : null;
  } catch (_) {
    return null;
  }
}

function renderLockedSlate(key, locked) {
  const section = $(`${key}SuggestionsSection`);
  const list = $(`${key}SuggestionsList`);
  if (!section || !list) return;
  section.classList.toggle("slate-locked", locked);
  list.classList.toggle("slate-locked-list", locked);
  if (!locked) {
    section.removeAttribute("data-slate-locked");
    return;
  }
  section.setAttribute("data-slate-locked", "");
  section.classList.remove(`${key}-action-needed`);
  const label = deadlineSlate(key).label;
  const snapshot = savedSlateSnapshot(key);
  if (snapshot) {
    // Our own markup from before kickoff (same page, same device); scripts
    // never run from innerHTML and the controls are inert while locked.
    list.innerHTML = snapshot.html;
    for (const control of list.querySelectorAll("button, a, input, select")) {
      control.setAttribute("tabindex","-1");
      control.setAttribute("aria-disabled","true");
    }
  } else {
    list.replaceChildren();
  }
  const when = snapshot?.savedAt
    ? new Intl.DateTimeFormat(undefined,{weekday:"short",hour:"numeric",minute:"2-digit"}).format(new Date(snapshot.savedAt))
    : "";
  const note = document.createElement("p");
  note.className = "slate-locked-note";
  note.textContent = !snapshot
    ? `Locked. No ${label} suggestions were saved on this device before kickoff.`
    : snapshot.count
      ? `Locked. What was suggested before kickoff (as of ${when}). Lineups can no longer change.`
      : `Locked. No ${label} changes were suggested before kickoff.`;
  list.prepend(note);
  const count = snapshot?.count || 0;
  text(`${key}SuggestionsSectionSummary`,
    `Locked · all ${label} games underway` +
      (count ? ` · ${count} ${count === 1 ? "suggestion" : "suggestions"}` : ""));
}

// Collapsed-header kickoff line with a live countdown to the next game on
// the slate that has not started. Friday and Saturday show it (owner request).
function deadlineCountdownParts(key, now = Date.now()) {
  const kickoffs = slateScheduledGames(key)
    .map(game => Date.parse(game.date)).filter(Number.isFinite).sort((a,b) => a-b);
  if (!kickoffs.length) return null;
  const next = kickoffs.find(time => time > now);
  if (!Number.isFinite(next)) return {started:true};
  const remaining = Math.max(0, Math.floor((next-now)/1000));
  const days = Math.floor(remaining/86400);
  const hours = Math.floor(remaining%86400/3600);
  const minutes = Math.floor(remaining%3600/60);
  const seconds = remaining%60;
  const pad = n => String(n).padStart(2,"0");
  const time = new Intl.DateTimeFormat(undefined,{weekday:"short",hour:"numeric",minute:"2-digit"}).format(new Date(next));
  return {
    started:false,
    first:next === kickoffs[0],
    kickoff:time,
    // Seconds tick only within the final day, keeping one phone-width line.
    countdown:days ? `${days}d ${hours}h ${pad(minutes)}m` :
      (hours ? `${hours}h ` : "") + `${pad(minutes)}m ${pad(seconds)}s`
  };
}

let deadlineCountdownTimer = null;
function renderDeadlineCountdown(key, visible) {
  const host = $(`${key}SuggestionsSectionCountdown`);
  if (!host) return;
  const parts = visible ? deadlineCountdownParts(key) : null;
  host.hidden = !parts || parts.started;
  if (host.hidden) {
    host.replaceChildren();
    host.removeAttribute("aria-label");
  } else {
    host.replaceChildren();
    append(host,"span",`${parts.first ? "First game" : "Next game"} ${parts.kickoff} · `,"deadline-countdown-label");
    append(host,"span",`starts in ${parts.countdown}`,"deadline-countdown-timer");
    host.setAttribute("aria-label",`${parts.first ? "First" : "Next"} ${deadlineSlate(key).label} game ${parts.kickoff}`);
  }
  const anyVisible = deadlineSlateKeys().some(k => $(`${k}SuggestionsSectionCountdown`)?.hidden === false);
  if (anyVisible && !deadlineCountdownTimer) {
    deadlineCountdownTimer = setInterval(() => {
      for (const k of deadlineSlateKeys()) {
        const node = $(`${k}SuggestionsSectionCountdown`);
        if (node && !node.hidden) renderDeadlineCountdown(k, true);
      }
    }, 1000);
  } else if (!anyVisible && deadlineCountdownTimer) {
    clearInterval(deadlineCountdownTimer);
    deadlineCountdownTimer = null;
  }
}

// focusKey names a deadline view ("thursday", "friday" or "saturday"); false renders
// the weekly Lineup Suggestions view.
function renderSuggestionCards(cards, focusKey) {
  const focus = focusKey ? deadlineSlate(focusKey) : null;
  const container = $(focus ? `${focus.key}SuggestionsList` : "suggestionsList");
  const expanded = new Set(
    [...container.querySelectorAll(
      ".league-card[open]"
    )].map(card => card.dataset.leagueId)
  );

  const expandedGroups = new Set(
    [...container.querySelectorAll(
      ".suggestion-league-group[open]"
    )].map(group => group.dataset.group)
  );

  container.replaceChildren();

  
// League cards use the same competitive priority as alerts and
// Player Exposure: active Chopped first, then place, then win percentage.
// Suggestion counts determine the order within each league, not which
// league is considered most competitive.
const sortedCards = sortSuggestionCardsByLeaguePriority(cards);
cards.splice(0,cards.length,...sortedCards);
  const total = cards.reduce(
    (sum,c) => sum+c.suggestions.length,0
  );

  renderSectionSuggestionDots(
    focus ? `${focus.key}SuggestionsSectionDots` : "suggestionsSectionDots",
    cards.flatMap(card => card.suggestions)
  );

  text(focus ? `${focus.key}SuggestionsSectionSummary` : "suggestionsSectionSummary",
    `Week ${currentNFLWeek} · ` +
      `${cards.length} leagues · ` +
      `${total} suggestions`
  );

  const leaguesWithSuggestions = cards.filter(
    card => card.suggestions.length > 0
  ).length;

  // POLISH.1: one dot legend at the top replaces the per-league label.
  if (!focus && $("suggestionsLegend")) $("suggestionsLegend").hidden = total === 0;

  if (!focus) text("suggestionStatus",
    `${cards.length} eligible leagues · ` +
      `${leaguesWithSuggestions} with suggestions · ` +
      `${total} total suggestions. ` +
      (leagueFilter.kickers ? "Best Ball excluded." : "Best Ball and kickers excluded.")
  );

  if (!cards.length) {
    if (focus) return;
    append(
      container,"p",
      "No eligible lineup suggestions found.",
      "status"
    );
    return;
  }

  const actionableCards = cards.filter(
    entry => entry.suggestions.length > 0
  );

  const clearCards = cards.filter(
    entry =>
      !entry.suggestions.length &&
      !(focus && entry.deadlineCritical.length) &&
      !getCriticalLineupCoverageIssues(
        entry.coverageIssues
      ).length
  );

  const incompleteCards = cards.filter(
    entry =>
      !entry.suggestions.length &&
      (focus ? entry.deadlineCritical.length : getCriticalLineupCoverageIssues(
        entry.coverageIssues
      ).length) > 0
  );

  function createLeagueGroup(
    entries,key,title,description,color
  ) {
    if (!entries.length) return null;

    const group = append(
      container,"details","",
      "suggestion-league-group"
    );

    group.dataset.group = key;
    group.open = expandedGroups.has(key);

    const summary = append(
      group,"summary","",
      "suggestion-group-summary"
    );

    const identity = append(
      summary,"div","","suggestion-group-identity"
    );

    append(
      identity,"strong",title,color
    );

    append(
      identity,"div",
      `${entries.length} ` +
        `${entries.length === 1 ? "league" : "leagues"}` +
        ` · ${description}`,
      "suggestion-meta"
    );

    append(
      summary,"span","","suggestion-group-chevron"
    ).setAttribute("aria-hidden","true");

    return append(
      group,"div","","suggestion-group-content"
    );
  }

  const actionableContainer = append(
    container,"div","","suggestion-group-content"
  );

  const clearContainer = createLeagueGroup(
    clearCards,
    "clear",
    "No Lineup Changes Needed",
    focus ? "Expand to review leagues" : "Expand to review close calls and bench injuries",
    "green"
  );

  const incompleteContainer = createLeagueGroup(
    incompleteCards,
    "incomplete",
    "Incomplete Lineup Data",
    "Recommendations cannot be fully evaluated",
    "yellow"
  );

  for (const {
    item,suggestions,closeCalls,coverageIssues,unprojected,deadlineCritical,deferredCount
  } of [
    ...actionableCards,
    ...clearCards,
    ...incompleteCards
  ]) {
    const ranks = leagueRanks(item);
    const dynasty =
      leagueType(item.league) === "Dynasty";

    const counts = {
      availability:suggestions.filter(
        s => s.type === "availability"
      ).length,
      questionable:suggestions.filter(
        s => s.type === "questionable"
      ).length,
      flex:suggestions.filter(
        s => s.type === "flex"
      ).length,
      points:suggestions.filter(
        s => s.type === "points"
      ).length
    };
    const smallGains = suggestions.filter(isSmallGain).length;

    const card = document.createElement("details");
    card.className = "league-card";
    card.dataset.leagueId =
      String(item.league.league_id);

    card.open = expanded.has(card.dataset.leagueId);

    const header = document.createElement("summary");

    const heading = append(
      header,"div","","league-heading"
    );

    const left = append(heading,"div","");

    const leagueTitle = append(left,"div","","league-title");
    appendLeagueNameLabel(leagueTitle,item.league.name,"span","league-name-text");
    prependLeagueTypeIcon(leagueTitle,item.league);
    const teamRecord = globalThis.NFL_PlayerExposure.teamRecord(item.league,item.myRoster,item.rosters);
    if (teamRecord) append(leagueTitle,"span",` (${teamRecord.record})`,
      `inline-league-record ${portfolioRankColor(teamRecord.rank)}`);
    const playoffTag = playoffInlineBadge(item);
    // With suggestions, the playoff badge takes the "Suggestions" label's
    // place under the count; otherwise it follows the league name.
    if (playoffTag && !suggestions.length) leagueTitle.append(playoffTag);

    left.classList.add("league-compact-identity");

    const compactSummary = append(
      left,"div","","league-compact-summary"
    );

    const criticalCoverageIssues = focus ? deadlineCritical :
      getCriticalLineupCoverageIssues(coverageIssues);

    const limitedCoverage =
      coverageIssues.length > 0 &&
      criticalCoverageIssues.length === 0;

    // POLISH.1: Lineup Suggestions explains the dots once in its legend, so
    // a league with suggestions shows only its dots; Thursday / Saturday keep
    // the label.
    if (!suggestions.length || focus) append(
      compactSummary,"span",
      suggestions.length
        ? "Starting lineup recommendations"
        : criticalCoverageIssues.length
          ? coverageLines(criticalCoverageIssues,unprojected).join(" · ")
          : limitedCoverage
            ? "No changes identified"
            : "No lineup changes needed",
      suggestions.length
        ? ""
        : criticalCoverageIssues.length
          ? "yellow"
          : "green"
    );

    if (!suggestions.length && limitedCoverage) {
      append(
        left,"div",
        "Limited projection data coverage",
        "suggestion-meta"
      );
    }

    const compactDots = append(
      compactSummary,"span","",
      "league-compact-dots"
    );

    compactDots.setAttribute(
      "aria-hidden","true"
    );

    compactSummary.setAttribute(
      "aria-label",
      suggestions.length
        ? `${counts.availability} alerts, ` +
          `${counts.questionable} review concerns, ` +
          `${counts.flex} flex, ` +
          `${counts.points} points suggestions${smallGainNote(smallGains)}`
        : criticalCoverageIssues.length
          ? coverageLines(criticalCoverageIssues,unprojected).join(". ")
          : limitedCoverage
            ? "No changes identified. Limited projection data coverage."
            : "No lineup changes needed"
    );

    for (const [,count,color,type] of lineupSuggestionSummaryRows(counts)) {
      for (const dotColor of suggestionDotColors(count,color,type,smallGains)) {
        append(
          compactDots,"span","",
          `league-action-dot ${dotColor}`
        );
      }
    }

    const right = append(
      heading,"div","","suggestion-count"
    );

    if (suggestions.length) {
      const count = append(right,"strong",suggestions.length);
      if (playoffTag) {
        count.setAttribute("aria-label",`${suggestions.length} suggestions`);
        playoffTag.classList.add("playoff-inline-count");
        right.append(playoffTag);
      } else {
        append(right,"small","Suggestions");
      }

    } else if (criticalCoverageIssues.length) {
      const indicator = append(
        right,"strong","⚠","yellow"
      );

      indicator.setAttribute(
        "aria-hidden","true"
      );

      append(right,"small","Incomplete","yellow");

    } else {
      const indicator = append(
        right,"strong","✓","green"
      );

      indicator.setAttribute(
        "aria-hidden","true"
      );

      append(
        right,"small",
        limitedCoverage ? "Reviewed" : "Ready",
        "green"
      );
    }

    const standing = append(
      left,"div","","league-standing"
    );

    append(
      standing,"strong",ranks.record,
      "league-record"
    );

    append(
      standing,"strong",
      `${ordinal(ranks.standing)} place*`,
      rankColor(ranks.standing)
    );

    const summary = append(
      header,"div","","league-action-summary"
    );

    for (const [label,value,color,type] of
      lineupSuggestionSummaryRows(counts)
    ) {
      const row = append(
        summary,"div","",
        `league-action-row ${value ? color : "league-action-zero"}`
      );

      row.dataset.suggestionType = type;

      append(
        row,"span",label,"league-action-label"
      );

      append(
        row,"strong",value,"league-action-count"
      );

      const dots = append(
        row,"span","","league-action-dots"
      );

      dots.setAttribute("aria-hidden","true");

      for (const dotColor of
        suggestionDotColors(value,color,type,smallGains).slice(0,5)
      ) {
        append(
          dots,"span","",
          `league-action-dot ${dotColor}`
        );
      }

      append(
        row,"span",
        buildSuggestionCategorySummary(
          suggestions,type
        ),
        "league-action-description"
      );
    }

    const footer = append(
      header,"div","","league-action-footer"
    );

    const chevron = append(
      footer,"span","","league-action-chevron"
    );

    chevron.setAttribute("aria-hidden","true");

    card.appendChild(header);

    const body = append(
      card,"div","","suggestion-body"
    );

    for (const suggestion of
      sortLineupSuggestionsForDisplay(suggestions)
    ) {
      const row = append(
        body,"div","","suggestion"
      );

      const prerequisite = deadlineSlateKeys().some(key => suggestion[`${key}Prerequisite`]);
      if (prerequisite || suggestion.deadlineDependent || suggestion.afterDeadlineFlex) {
        const deadlineLabel = deadlineSlate(suggestion.flexDeadline || "thursday").label;
        append(row,"div",prerequisite ? `Before the ${deadlineLabel} FLEX swap` :
          suggestion.deadlineDependent ? "After the required replacement(s) above" :
          `After the ${deadlineLabel} FLEX swap (may wait until later kickoff)`,"suggestion-note");
      }
      const head = append(
        row,"div","","suggestion-head"
      );

      const identity = suggestion.type === "questionable"
        ? append(
            head,"div","","suggestion-player-identity"
          )
        : head;

      append(
        identity,"span",
        suggestion.title,
        "suggestion-name"
      );

      const badge =
        suggestion.reason === "ZERO PROJECTION REPLACEMENT"
          ? ["REVIEW SWAP","orange"]
          : suggestion.reason === "ZERO PROJECTION REVIEW"
            ? ["ZERO PROJECTION","orange"]
            : (
                suggestion.reason === "BYE REPLACEMENT" ||
                suggestion.reason === "AVAILABILITY REPLACEMENT" ||
                suggestion.reason === "EMPTY SLOT REPLACEMENT"
              )
              ? ["REPLACE","red"]
              : suggestion.unresolved
                ? ["REVIEW OPTIONS","red"]
                : ({
                    availability:["ALERT","red"],
                    questionable:["QUESTIONABLE","orange"],
                    flex:["FLEX","purple"],
                    points:isSmallGain(suggestion)
                      ? ["SMALL GAIN","small-gain"]
                      : ["POINTS","green"]
                  })[suggestion.type];

      const badges = append(
        head,"div","","tags"
      );

      append(
        badges,"span",badge[0],
        `tag ${badge[1]}`
      );

      if (suggestion.questionableIds?.length) {
        append(
          badges,"span","Q","tag orange"
        );
      }

      if (suggestion.moves) {
        // A starter moves over (usually from FLEX) and a bench player takes his
        // place. Two steps use the two-column pattern of a FLEX swap.
        append(row,"div",suggestion.detail,"suggestion-meta");

        const lineupSteps = [
          ...suggestion.moves.map(move => ({
            id:move.id,from:displayPosition(move.from),to:displayPosition(move.to)
          })),
          {id:suggestion.incomingPlayerId,from:"BENCH",to:displayPosition(suggestion.entrySlot)}
        ];
        const pair = lineupSteps.length === 2;
        const steps = append(row,"div","",pair ? "suggestion-swap" : "suggestion-steps");
        steps.setAttribute("role","group");
        steps.setAttribute("aria-label",lineupSteps.map((step,index) =>
          `Step ${index+1}: ${step.from === "BENCH" ? "start" : "move"} ${playerInfo(step.id).name} ` +
            (step.from === "BENCH" ? `at ${step.to}.` : `from ${step.from} to ${step.to}.`)
        ).join(" "));

        lineupSteps.forEach((step,index) => {
          const player = playerInfo(step.id);
          const column = append(steps,"div","","suggestion-swap-player");
          append(column,"small",`${index+1}. ${step.from} → ${step.to}`,"suggestion-swap-slots");
          append(column,"strong",player.name);
          append(
            column,"div",
            `${player.position} · ${player.team} · ${shortTime(player.team,currentSchedule)}`,
            "suggestion-meta"
          );
        });

        if (pair) append(steps,"span","→","suggestion-swap-icon").setAttribute("aria-hidden","true");
        append(row,"div",suggestion.meta,"suggestion-note");

      } else if (
        suggestion.reason === "ZERO PROJECTION REPLACEMENT" ||
        suggestion.reason === "ZERO PROJECTION REVIEW"
      ) {
        append(
          row,"div",
          suggestion.detail,
          "suggestion-meta"
        );

        append(
          row,"div",
          suggestion.meta,
          "suggestion-note"
        );

      } else if (suggestion.type === "questionable") {
        const player = playerInfo(
          suggestion.practicePlayerId
        );

        append(
          identity,"div",
          `${player.position} · ${player.team} · ` +
            displayPosition(suggestion.lineupSlot),
          "suggestion-meta"
        );

        // NAV.1A: the questionable starter's own league projection, so an
        // alternative's points have something to compare with.
        const starterPoints = projectedPoints(suggestion.practicePlayerId,item);
        const projection = append(
          identity,"div",
          Number.isFinite(starterPoints)
            ? `Projected ${formatPoints(starterPoints)} pts${estimateTag(suggestion.practicePlayerId,item)}`
            : "No projection",
          "suggestion-starter-projection"
        );
        projection.dataset.points = Number.isFinite(starterPoints) ? String(starterPoints) : "";

        const injuryElement = append(
          identity,"div",
          "Injury not reported",
          "suggestion-injury-description"
        );

        if (
          NFL_STAGING_PREVIEW &&
          suggestion.practicePlayerId
        ) {
          badges.classList.add(
            "suggestion-practice-tags"
          );

          renderSuggestionPracticeIndicators(
            badges,
            suggestion.practicePlayerId,
            injuryElement
          );
        }

        appendSuggestionNote(identity,suggestion,row);
      } else if (
        suggestion.type === "flex" &&
        suggestion.earlierPlayerId &&
        suggestion.laterPlayerId
      ) {
        const moves = [
          {
            id:suggestion.earlierPlayerId,
            from:suggestion.earlierFromSlot,
            to:suggestion.earlierToSlot
          },
          {
            id:suggestion.laterPlayerId,
            from:suggestion.laterFromSlot,
            to:suggestion.laterToSlot
          }
        ];

        // One swap: both players appear side by side with a swap icon
        // between them, using the same two-column pattern as Points.
        const swap = append(
          row,"div","","suggestion-swap"
        );

        swap.setAttribute("role","group");
        swap.setAttribute(
          "aria-label",
          `Swap ${playerInfo(moves[0].id).name} and ` +
            playerInfo(moves[1].id).name
        );

        for (const move of moves) {
          const player = playerInfo(move.id);

          const column = append(
            swap,"div","","suggestion-swap-player"
          );

          append(
            column,"small",
            `${displayPosition(move.from)} → ` +
              displayPosition(move.to),
            "suggestion-swap-slots"
          );

          append(
            column,"strong",player.name
          );

          append(
            column,"div",
            `${player.position} · ${player.team} · ` +
              shortTime(player.team,currentSchedule),
            "suggestion-meta"
          );
        }

        const swapIcon = append(
          swap,"span","⇄","suggestion-swap-icon"
        );

        swapIcon.setAttribute("aria-hidden","true");

        append(
          row,"div",
          "Both players stay in your lineup and trade slots. " +
            "Preserves lineup flexibility for later games.",
          "suggestion-note"
        );

      } else if (
        suggestion.type === "points" &&
        suggestion.outgoingPlayerId &&
        suggestion.incomingPlayerId
      ) {
        const comparison = append(
          row,"div","","suggestion-points-comparison"
        );

        for (const entry of [
          {
            label:"BENCH",
            color:"red",
            id:suggestion.outgoingPlayerId,
            projection:suggestion.outgoingProjection,
            estimated:Boolean(suggestion.outgoingEstimated)
          },
          {
            label:"START",
            color:"green",
            id:suggestion.incomingPlayerId,
            projection:suggestion.incomingProjection,
            estimated:Boolean(suggestion.incomingEstimated)
          }
        ]) {
          const player = playerInfo(entry.id);

          const column = append(
            comparison,"div","",
            "suggestion-points-player"
          );

          append(
            column,"small",entry.label,
            entry.color
          );

          append(
            column,"strong",player.name
          );

          append(
            column,"div",
            `${player.position} · ${player.team}`,
            "suggestion-meta"
          );

          append(
            column,"div",
            `${formatPoints(entry.projection)} league points` +
              (entry.estimated ? " (est.)" : ""),
            "suggestion-note"
          );
        }

        append(
          row,"div",
          `+${formatPoints(suggestion.projectedGain)} ` +
            "projected league points" +
            (suggestion.outgoingEstimated || suggestion.incomingEstimated
              ? " (est.)" : ""),
          `suggestion-projected-gain ${isSmallGain(suggestion) ? "small-gain" : "green"}`
        );

      } else {
        append(
          row,"div",
          suggestion.detail,
          "suggestion-meta"
        );

        appendSuggestionNote(row,suggestion);
      }

      if (
        suggestion.type !== "questionable" &&
        suggestion.questionableNames?.length
      ) {
        append(
          row,"div",
          `Questionable: ` +
            suggestion.questionableNames.join(", ") +
            " — monitor availability before kickoff.",
          "suggestion-note orange"
        );
      }
    }

    if (!focus && closeCalls.length) {
      const section = append(body,"section","","close-calls");
      drawWhenOpen(card,() => appendCloseCalls(section,closeCalls,item));
    }

    if (!focus) renderBenchInjuryMonitoring(
      body,item,suggestions
    );

    if (focus && suggestions.length && deferredCount) append(
      body,"p",
      `${deferredCount} other ${deferredCount === 1 ? "suggestion" : "suggestions"} in this league can wait until after ${focus.label}.`,
      "suggestion-note suggestion-deferred"
    );

    append(
      body,"p",
      "*Place is estimated. Confirm lineup changes in Sleeper.",
      "status"
    );


card.addEventListener("toggle", () => {
  if (card.open) {
    trackEvent("open_league_card");
  }
});

    if (coverageIssues.length) {
      const warning = append(
        body,"div","","suggestion-coverage-warning"
      );

      append(
        warning,"strong",
        criticalCoverageIssues.length
          ? "Lineup data incomplete"
          : focus ? `Limited ${focus.label} data coverage` : "Limited projection data coverage",
        criticalCoverageIssues.length
          ? "yellow"
          : "muted"
      );

      if (limitedCoverage) {
        append(
          warning,"div",
          "Some potential roster improvements could not be evaluated.",
          "suggestion-note"
        );
      }
      for (const issue of coverageLines(coverageIssues,unprojected)) {
        append(
          warning,"div",issue,
          "suggestion-note"
        );
      }
    }

    const destination = suggestions.length
      ? actionableContainer
      : criticalCoverageIssues.length
        ? incompleteContainer
        : clearContainer;

    destination.appendChild(card);
  }

  if (clearContainer && clearCards.length > 1) {
    const generation = practiceSnapshotGeneration;
    const period = JSON.stringify(getStagingReportingPeriod());

    function sortClearLeagues(snapshot) {
      if (
        !clearContainer.isConnected ||
        generation !== practiceSnapshotGeneration ||
        period !== JSON.stringify(getStagingReportingPeriod())
      ) return;

      const currentSnapshot =
        stagingSnapshotMatchesCurrentPeriod(snapshot)
          ? snapshot : null;

      const nodes = new Map(
        [...clearContainer.children].map(card =>
          [card.dataset.leagueId,card]
        )
      );

      const ranked = clearCards.map((entry,index) => ({
        id:String(entry.item.league.league_id),
        count:buildBenchInjuryMonitoring(
          entry.item,entry.suggestions,currentSnapshot
        ).length,
        index
      })).sort((a,b) => b.count-a.count || a.index-b.index);

      for (const entry of ranked) {
        const card = nodes.get(entry.id);
        if (card) clearContainer.appendChild(card);
      }
    }

    sortClearLeagues(null);

    if (NFL_STAGING_PREVIEW) {
      getStagingPracticeSnapshot()
        .then(sortClearLeagues)
        .catch(() => {});
    }
  }
}

// ----------------------------------
// PLAYER EXPOSURE DISPLAY
// ----------------------------------

const exposureHeadshotCache = new Map();

function removeExposureHeadshotBackground(pixels, width, height) {
  const count = width * height;
  const corners = [0, width - 1, (height - 1) * width, count - 1];
  const rgb = i => [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]];
  const distance = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  const samples = corners.map(rgb);
  const background = samples.find(a => Math.min(...a) >= 160 &&
    Math.max(...a) - Math.min(...a) <= 18 &&
    samples.filter(b => distance(a, b) <= 18).length >= 2);
  if (!background) return false;

  const visited = new Uint8Array(count);
  const queue = new Int32Array(count);
  let head = 0, tail = 0;
  function visit(i) {
    if (visited[i]) return;
    visited[i] = 1;
    if (distance(rgb(i), background) <= 28) queue[tail++] = i;
  }
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  while (head < tail) {
    const i = queue[head++];
    if (i % width > 0) visit(i - 1);
    if (i % width < width - 1) visit(i + 1);
    if (i >= width) visit(i - width);
    if (i < count - width) visit(i + width);
  }
  if (tail < count * 0.05 || tail > count * 0.85) return false;
  for (let j = 0; j < tail; j++) pixels[queue[j] * 4 + 3] = 0;
  return true;
}

function getExposureHeadshot(url) {
  if (exposureHeadshotCache.has(url)) return exposureHeadshotCache.get(url);
  const task = (async () => {
    try {
      const source = new Image();
      source.crossOrigin = "anonymous";
      source.src = url;
      await source.decode();
      const scale = Math.min(1, 350 / Math.max(source.naturalWidth, source.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      if (!removeExposureHeadshotBackground(data.data, canvas.width, canvas.height)) return url;
      ctx.putImageData(data, 0, 0);
      return canvas.toDataURL("image/png");
    } catch {
      return url;
    }
  })();
  exposureHeadshotCache.set(url, task);
  if (exposureHeadshotCache.size > 64) {
    exposureHeadshotCache.delete(exposureHeadshotCache.keys().next().value);
  }
  return task;
}

function renderExposureProfile(host, player) {
  if (host.querySelector(".exposure-profile")) return;
  const raw = playerDatabase?.[String(player.id)] || {};
  const profile = document.createElement("section");
  profile.className = "exposure-profile";
  host.prepend(profile);

  const team = normalizeTeam(player.team);
  if (NFL_TEAMS.has(team)) {
    const logo = append(profile, "img", "", "exposure-profile-logo");
    logo.alt = "";
    logo.decoding = "async";
    logo.addEventListener("error", () => logo.remove(), { once: true });
    logo.src = `https://sleepercdn.com/images/team_logos/nfl/${team.toLowerCase()}.png`;
  }

  const number = String(raw.number ?? "").trim();
  if (/^\d{1,2}$/.test(number)) {
    const jersey = append(profile, "span", number, "exposure-profile-number");
    jersey.setAttribute("aria-label", `Jersey number ${number}`);
  }

  const portrait = append(profile, "div", "", "exposure-profile-portrait");
  if (/^\d+$/.test(String(player.id)) &&
      !/^(DEF|DST)$/i.test(String(player.position))) {
    const image = append(portrait, "img", "", "exposure-profile-photo");
    image.alt = "";
    image.addEventListener("error", () => image.remove(), { once: true });
    const url = `https://sleepercdn.com/content/nfl/players/${encodeURIComponent(String(player.id))}.jpg`;
    getExposureHeadshot(url).then(src => {
      if (image.isConnected) image.src = src;
    });
  }

  const identity = append(profile, "div", "", "exposure-profile-identity");
  append(identity, "strong", player.name);
  append(identity, "span", `${player.position} · ${NFL_TEAMS.has(team) ? team : "Free agent"}`);
}
function renderExposurePractice(host, player) {
  host.querySelector(".exposure-practice")?.remove();
  if (!NFL_STAGING_PREVIEW) return;

  const hasDesignation = Boolean(player.injury &&
    !/^(?:—|-|none|unknown|unavailable|healthy)$/i.test(String(player.injury).trim()));
  const section = document.createElement("section");
  section.hidden = !hasDesignation;
  section.className = "exposure-practice";
  host.append(section);
  append(section, "strong", "Practice reports · Current NFL week");
  const body = append(section, "div", "Loading practice reports...", "status");
  const generation = practiceSnapshotGeneration;
  const period = getStagingReportingPeriod();
  const active = () => section.isConnected &&
    generation === practiceSnapshotGeneration;

  getStagingPracticeSnapshot().then(async data => {
    if (!active()) return;
    if (!stagingSnapshotMatchesCurrentPeriod(data)) {
      if (!hasDesignation) section.remove();
      else body.textContent = "Current practice reports unavailable.";
      return;
    }
    const adapter = globalThis.NFLStagingPracticeAdapter;
    const result = adapter.buildStagingPracticeCard({
      player_id: player.id, name: player.name,
      team: normalizeTeam(player.team)
    }, data, period, new Date());
    const hasEvidence = result?.injury_status === "CONFLICT" ||
      Boolean(result?.injury) || result?.days?.some(day =>
        day.status === "CONFLICT" || Boolean(day.candidate_status));
    if (!hasDesignation && !hasEvidence) {
      section.remove();
      return;
    }
    section.hidden = false;
    body.replaceChildren();
    if (!result?.days?.length) {
      body.textContent = result?.calendar_status === "BYE"
        ? "Bye week — no practice report expected."
        : "Practice reporting calendar unavailable.";
      return;
    }
    append(body, "div", result.injury_status === "CONFLICT"
      ? "Injury details conflict"
      : result.injury_status === "UNVERIFIED" && result.injury
        ? result.injury : "Injury not reported");
    if (hasDesignation) append(body, "div", `Sleeper designation: ${player.injury}`);
    if (!hasEvidence) {
      append(body, "div", "Current practice reports unavailable.");
      return;
    }
    const days = append(body, "div", "", "exposure-practice-days");
    for (const day of result.days) {
      const candidate = day.status === "UNVERIFIED" &&
        ["DNP", "LP", "FP"].includes(day.candidate_status)
        ? day.candidate_status : null;
      const tile = append(days, "div", "", "suggestion-practice-day");
      const date = new Date(day.date + "T12:00:00Z");
      append(tile, "span", date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }), "suggestion-practice-label");
      append(tile, "small", date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }));
      append(tile, "strong", candidate || (day.status === "UPCOMING" ? "—" : "?"),
        `suggestion-practice-value practice-${candidate ? candidate.toLowerCase() : day.status === "UPCOMING" ? "upcoming" : "unknown"}`);
      if (!candidate) append(tile, "small", day.status === "AWAITING" ? "No report" : day.label || "Unknown");
      if (day.estimated === true) append(tile, "small", "Estimated");
      if (day.preservation_status === "RETAINED") append(tile, "small", "Previously collected");
    }
    append(body, "small", stagingPracticeRefreshError
      ? "Unverified · Refresh unavailable" : "Unverified · Beta");
    const details = append(body, "details", "", "practice-source-details");
    append(details, "summary", "Report and player association details");
    renderPracticeIdentityAssociations(details, result);
    if (result.reported_names?.some(name => name !== player.name)) {
      append(details, "p", `Sleeper: ${player.name}; NFL reports: ${result.reported_names.join(" / ")}. Reports associated by the same matched player ID and team; practice evidence remains unverified.`);
    }
    const sources = append(details, "div", "Loading sources...");
    const registry = await getPracticeTeamRegistry();
    if (!active() || !stagingSnapshotMatchesCurrentPeriod(data)) return;
    const dates = new Set(result.days.map(day => day.date));
    const events = data.events.filter(event =>
      event.team === normalizeTeam(player.team) &&
      String(event.sleeper_id) === String(player.id) &&
      event.identity_status === "MATCHED" && event.production_eligible === false &&
      event.game_id != null && result.game_id != null &&
      String(event.game_id) === String(result.game_id) &&
      event.calendar_status === "EXPECTED_DATE" && dates.has(event.practice_date));
    renderPracticeReportSources(sources, registry ? adapter.buildPracticeReportSources(
      events, period, registry, data.source_metadata || [], data.team_calendars
    ) : null);
  }).catch(error => {
    if (active()) {
      if (section.hidden) section.remove();
      else body.textContent = "Practice report details unavailable.";
    }
    console.warn("Player Exposure practice reports unavailable:", error);
  });
}

// ----------------------------------
// PLAYERS TAB (PLAYERS.1)
// ----------------------------------

// One list with four views: Shares (was Player Exposure), Season (was Player
// Performance), Market (was Player Market Values) and Week. One search, one
// position row, one player card. Choices are saved per browser; the search,
// the open card and the "only show" chips other than Trades open are not.
// Shares, league rows and Other managers follow the global Filters; market
// values and who is listed under Everyone do not.
const PLAYERS_KEY = "scc_players_v1";
const MARKET_VIEW_KEY = "scc_market_view_v1";
const MARKET_PERIOD_KEY = "scc_market_period_v1";
// v2: two-way players and fullbacks are in the saved seasons.
const RANKINGS_SEASON_PREFIX = "scc_rankings_season_v2:";
const RANKINGS_PAST_SEASONS = [1,2,3].map(back => Number(SEASON) - back);
const PLAYERS_PAGE = 50;
const MARKET_TRADES_SHOWN = 5;
const MARKET_TRADES_STEP = 50;

const CLOSED_PLAYER = {open:null,allManagers:false,showTrades:false,trades:MARKET_TRADES_SHOWN};
const playersState = {...CLOSED_PLAYER,shown:PLAYERS_PAGE,query:"",only:{}};
let playersPrefs = globalThis.SCCPlayersList?.preferences(savedPlayersPrefs());
let playersPainted = null, playersCardKey = null;
// Players with a current lineup alert, set by renderDashboard().
let playersAlerted = new Set();
// season -> {status:"loading" | "ready" | "failed", rows:{id:[rank, ppg]}}
const rankingsSeasons = new Map();
// Where players were drafted before this season. status: "" | "loading" | "ready" | "failed"
const rankingsDraft = {status:"",rows:{}};
// league id -> {status, users:Map user id -> display name}
let rankingsUsers = new Map();
// status: "" | "loading" | "ready" | "failed"
const marketFiles = {values:{status:"",data:null},trades:{status:"",data:null},
  picks:{status:"",data:null},history:{status:"",data:null},older:{status:"",data:null}};
// Full-PPR numbers for the selected week: projections and, once the week is
// over, points for players I do not have. {week, status, projected, actual}
let playersWeek = {week:null,status:"",projected:null,actual:null};

function savedPlayersPrefs() {
  try { return JSON.parse(localStorage.getItem(PLAYERS_KEY)); } catch (_) { return null; }
}

function savedChoice(key, valid, fallback) {
  try {
    const value = localStorage.getItem(key);
    return valid(value) ? value : fallback;
  } catch (_) {
    return fallback;
  }
}

function saveChoice(key, value) {
  try { localStorage.setItem(key,value); } catch (_) { /* private mode */ }
}

function setPlayersPrefs(changes) {
  playersPrefs = globalThis.SCCPlayersList.preferences({...playersPrefs,...changes});
  saveChoice(PLAYERS_KEY,JSON.stringify(playersPrefs));
}

function resetPlayers() {
  Object.assign(playersState,CLOSED_PLAYER,{shown:PLAYERS_PAGE,query:"",only:{}});
  if ($("playerSearch")) $("playerSearch").value = "";
  rankingsUsers = new Map();
  playersAlerted = new Set();
  playersPainted = null;
  globalThis.resetTradeView?.();
  globalThis.resetTradeSuggestions?.();
  globalThis.resetTradeTargets?.();
  globalThis.resetBestDeals?.();
  globalThis.resetTitleProfile?.();
  globalThis.resetTradeRecord?.();
  $("playersList")?.replaceChildren();
  text("playersStatus","");
  text("exposureSectionSummary","Load leagues to see your players.");
}

// Nothing is requested until the Players tab is on screen.
function playersTabActive() {
  return document.body.dataset.activeTab === "players";
}

// Finished seasons do not change, so the few numbers used are kept in the browser.
async function loadRankingsSeason(season) {
  const current = rankingsSeasons.get(season);
  if (current && current.status !== "failed") return;
  const module = globalThis.SCCPlayerRankings;
  const key = RANKINGS_SEASON_PREFIX + season;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (module.validSeason(saved)) {
      rankingsSeasons.set(season,{status:"ready",rows:saved});
      return;
    }
  } catch (_) { /* load it again */ }
  rankingsSeasons.set(season,{status:"loading",rows:{}});
  try {
    const data = await getData(`${API}/stats/nfl/regular/${season}`);
    const rows = module.compactSeason(data,id => module.listPosition(playerDatabase?.[id]),
      id => String(playerDatabase?.[id]?.position || "").toUpperCase());
    if (!module.validSeason(rows)) throw new Error("No position ranks");
    rankingsSeasons.set(season,{status:"ready",rows});
    saveChoice(key,JSON.stringify(rows));
  } catch (error) {
    rankingsSeasons.set(season,{status:"failed",rows:{}});
    console.warn(`Position ranks for ${season} unavailable:`,error);
  }
}

function loadRankingsHistory() {
  if (!playerDatabase) return;
  const needed = RANKINGS_PAST_SEASONS.filter(season => !rankingsSeasons.has(season));
  if (!needed.length) return;
  void Promise.all(needed.map(loadRankingsSeason)).then(renderPlayers);
}

// Sleeper's season projections carry the average draft position.
function loadRankingsDraft() {
  if (!playerDatabase || rankingsDraft.status) return;
  rankingsDraft.status = "loading";
  void loadSeasonProjections(SEASON).then(data => {
    const module = globalThis.SCCPlayerRankings;
    Object.assign(rankingsDraft,{status:"ready",rows:module.draftRanks(data,id => module.listPosition(playerDatabase?.[id]))});
  }).catch(error => {
    rankingsDraft.status = "failed";
    console.warn("Draft positions unavailable:",error);
  }).then(renderPlayers);
}

// His rank before the season and the places gained since. Null hides the column.
function rankingsDrafted(id, rank) {
  const {status,rows} = rankingsDraft;
  if (status !== "ready") return {label:status === "failed" ? "?" : "…",note:"draft position unavailable"};
  if (!Object.keys(rows).length) return null;
  const drafted = rows[id];
  return drafted ? {label:String(drafted),rank:drafted,moved:rank == null ? null : drafted - rank} : {label:"–",note:"not drafted"};
}

// Usernames of the other managers, one request per league, on first need.
function loadRankingsUsers(leagueIds) {
  const cache = rankingsUsers;
  const needed = leagueIds.filter(id => !cache.has(id));
  if (!needed.length) return;
  void Promise.all(needed.map(async id => {
    cache.set(id,{status:"loading",users:new Map()});
    try {
      const users = await getData(`${API}/league/${encodeURIComponent(id)}/users`);
      if (!Array.isArray(users)) throw new Error("Invalid league users");
      cache.set(id,{status:"ready",users:new Map(users.map(user =>
        [String(user?.user_id),String(user?.display_name || user?.username || "")]))});
    } catch (error) {
      cache.set(id,{status:"failed",users:new Map()});
      console.warn("League managers unavailable:",error);
    }
  })).then(() => { if (cache === rankingsUsers) renderPlayers(); });
}

function loadMarketFile(name, file, valid, read = getData) {
  const entry = marketFiles[name];
  if (entry.status === "ready") return Promise.resolve();
  if (entry.status === "loading") return entry.promise;
  entry.status = "loading";
  entry.promise = (async () => {
    try {
      const data = await read(file);
      if (!valid(data)) throw new Error("Invalid market file");
      Object.assign(entry,{status:"ready",data});
    } catch (error) {
      entry.status = "failed";
      console.warn(`${file} unavailable:`,error);
    }
    renderPlayers();
  })();
  return entry.promise;
}

// The market period chosen on the Players tab, as rows by asset id.
let lastMarket = null;
function currentMarket() {
  const module = globalThis.SCCMarketValues, file = marketFiles.values;
  if (file.status !== "ready") return null;
  const period = module.pickPeriod(file.data,
    Number(savedChoice(MARKET_PERIOD_KEY,module.isPeriod,module.DEFAULT_PERIOD)));
  // SPEED.1: the same until the file or the period changes.
  if (lastMarket?.data === file.data && lastMarket.market.period === period) return lastMarket.market;
  const rows = module.periodRows(file.data,period);
  lastMarket = {data:file.data,market:{period,rows,byId:new Map(rows.map(row => [row.id,row]))}};
  return lastMarket.market;
}

// Player id -> full-PPR points, from one week of Sleeper stats.
function pprByPlayer(data) {
  const rows = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data
    : Object.entries(data || {}).map(([id,row]) => ({...row,player_id:id}));
  return new Map(rows.filter(row => row?.player_id != null)
    .map(row => [String(row.player_id),extractWeeklyPpr([row],row.player_id)]).filter(([,points]) => points !== null));
}

// Points and projections of the selected week, both full PPR. `again` reads the
// points once more, for games still being played; the old ones stay until then.
function loadPlayersWeek(week, again = false) {
  if (!Number.isInteger(week) || (playersWeek.week === week && !again)) return;
  const old = playersWeek.week === week ? playersWeek : null;
  if (again) weeklyPprCache.delete(`${SEASON}:${week}`);
  const entry = playersWeek = {week,status:"loading",projected:old?.projected || null,actual:old?.actual || null};
  // A future week has no points yet.
  const actual = currentNFLWeek == null || week <= currentNFLWeek ? getWeeklyPpr(week).then(data => { entry.actual = pprByPlayer(data); }) : null;
  const projected = getFuturePpr(week).then(points => { entry.projected = points; });
  void Promise.allSettled([actual,projected]).then(results => {
    const failed = results.filter(result => result.status === "rejected");
    entry.status = failed.length ? "failed" : "ready";
    for (const result of failed) console.warn(`Week ${week} player points unavailable:`,result.reason);
    if (entry === playersWeek) renderPlayers();
  });
}

// The selected week for one player: his game, and his points or projection. Full
// PPR for everyone, so players compare; the card lists each league's own score.
function playerWeek(row) {
  const game = gameInfo(row.team);
  const bye = selectedSchedule.byeTeams?.includes(normalizeTeam(row.team)) === true;
  const kickoff = Date.parse(game.date || "");
  const started = ["Live","Final"].includes(game.state) || (Number.isFinite(kickoff) && Date.now() >= kickoff);
  const result = {
    game:bye ? "Bye" : game.opponent ? `${game.home ? "vs" : "@"} ${game.opponent}` : row.team ? "–" : "No team",
    when:bye || !game.opponent ? "" : started ? game.state === "Scheduled" ? "Started" : game.state
      : Number.isFinite(kickoff) ? new Intl.DateTimeFormat(undefined,{weekday:"short",hour:"numeric",minute:"2-digit"}).format(kickoff) : "",
    points:null,projected:false,expected:null
  };
  if (bye || playersWeek.week !== Number($("gameWeek").value)) return result;
  const expected = playersWeek.projected?.get(row.id) ?? null;
  if (game.opponent && !started) return Object.assign(result,{points:expected,projected:expected !== null});
  return Object.assign(result,{points:playersWeek.actual?.get(row.id) ?? null,expected});
}

function rankingsManagerName(manager) {
  const entry = rankingsUsers.get(manager.leagueId);
  if (!manager.ownerId) return "No manager";
  if (!entry || entry.status === "loading") return "Loading…";
  return entry.users.get(manager.ownerId) || "Username unavailable";
}

function rankingsPast(season, id) {
  const entry = rankingsSeasons.get(season);
  if (!entry || entry.status === "loading") return {label:"…",rank:null,note:"Loading"};
  if (entry.status === "failed") return {label:"?",rank:null,note:"Unavailable"};
  const row = entry.rows[id];
  return row ? {label:String(row[0]),rank:row[0],ppg:row[1]} : {label:"–",rank:null,note:"No games"};
}

// Swap arrows = trades still open, lock = deadline passed or trades off.
// An unknown deadline shows nothing.
function appendTradeIndicator(host, trade) {
  if (trade?.state !== "open" && trade?.state !== "closed") return;
  const icon = append(host,"span","",`trade-indicator trade-${trade.state}`);
  icon.setAttribute("role","img");
  icon.setAttribute("aria-label",trade.label);
  icon.title = trade.label;
}

// What a team plays for this week: the playoff filter tile it would be under
// (championship, bye, placement, consolation, eliminated). Chopped leagues have
// no bracket: a team is alive for the title until it is eliminated. "" before
// the playoffs, or when the bracket is unknown.
const teamStakeCache = new WeakMap();
function teamStake(item, roster) {
  const module = globalThis.SCCPlayoffStatus;
  if (!module || !item || !roster) return "";
  const played = seasonItem(item);
  if (!played) return "";
  if (played !== item) return teamStake(played,played.rosters.find(other => String(other.roster_id) === String(roster.roster_id)));
  if (leagueType(item.league) === "Chopped") {
    if (item.league.status !== "in_season") return "";
    if (Number(roster.settings?.eliminated) > 0) return "eliminated";
    return roster.players?.length ? "championship" : "";
  }
  const keyOf = result => {
    const game = gameKey(result), key = module.filterKey(result);
    if (game) return game;
    return module.TILE_LABELS[key] ? key : "";
  };
  if (roster === item.myRoster) return keyOf(playoffStatus(item));
  const winners = item.playoff?.resolvedWinners || item.playoff?.winners;
  const cached = teamStakeCache.get(roster);
  if (cached && cached.week === currentNFLWeek && cached.winners === winners) return cached.key;
  const key = keyOf(module.classify({
    league:item.league,
    rosters:item.rosters,
    myRoster:roster,
    winners,
    losers:item.playoff?.losers,
    bracketError:!item.playoff || item.playoff.error,
    week:currentNFLWeek
  }));
  teamStakeCache.set(roster,{week:currentNFLWeek,winners,key});
  return key;
}

function appendStake(host, key) {
  if (key) host.insertAdjacentHTML("beforeend",globalThis.NFL_PlayerExposure.stakeGlyph(key));
}

// One team on the right of an Other managers row: playoff glyph and record.
function appendRankingsTeam(host, team, who) {
  const line = append(host,"span","",`rankings-team${who ? " rankings-team-mine" : ""}`);
  if (!team.record && !team.stake) return;
  if (who) append(line,"span",who,"rankings-team-who");
  appendStake(line,team.stake);
  if (team.record) append(line,"span",team.record,`rankings-manager-record ${portfolioRankColor(team.rank)}`);
}

function appendRowLogo(host, team) {
  const logo = append(host,"span","","rankings-logo");
  if (!NFL_TEAMS.has(team)) {
    logo.textContent = "FA";
    return;
  }
  const image = append(logo,"img");
  image.alt = "";
  image.decoding = "async";
  image.loading = "lazy";
  image.addEventListener("error",() => { logo.textContent = team; },{once:true});
  image.src = `https://sleepercdn.com/images/team_logos/nfl/${team.toLowerCase()}.png`;
}

function playerInjuryTag(injury) {
  if (!injury || /^(?:—|-|none|unknown|unavailable|healthy|active)$/i.test(injury)) return "";
  return {questionable:"Q",doubtful:"D",out:"Out"}[String(injury).toLowerCase()] || String(injury);
}

// First name, age and injury over the last name, which wraps rather than being cut.
// Whole years in every list; the card's age line has the decimal.
function wholeAge(age) {
  const years = age == null || age === "" ? NaN : Math.floor(Number(age));
  return Number.isFinite(years) ? String(years) : "";
}

function appendPlayerName(host, row, note = "") {
  const name = append(host,"span","","rankings-name");
  const first = append(name,"span",row.first || "","rankings-first");
  if (wholeAge(row.age)) {
    if (first.textContent) first.append(" · ");
    append(first,"span",wholeAge(row.age),`player-age ${globalThis.SCCPlayerRankings.ageColor(row.position,row.age)}`.trim());
  }
  if (row.tag) {
    if (first.textContent) first.append(" · ");
    append(first,"b",row.tag,injuryClass(row.injury));
  }
  const last = append(name,"span","","players-last");
  append(last,"span",row.last,`rankings-last ${globalThis.SCCPlayersList.nameSize(row.last)}`.trim());
  if (note) append(last,"span",note,"players-mine");
  return last;
}

function marketDay(seconds) {
  return new Date(seconds * 1000).toLocaleDateString("en-US",{month:"short",day:"numeric"});
}

function appendMarketBusy(host) {
  const icon = append(host,"span","","market-busy");
  icon.setAttribute("aria-hidden","true");
  icon.title = "Trading is picking up";
}

function marketTrendLabel(row) {
  return row.move ? `${row.move > 0 ? "▲" : "▼"} ${Math.abs(row.move)}` : "";
}

// WAIVER-LEVEL.1: every market value on screen is in points above waiver level.
function marketPoints(value) {
  return globalThis.SCCMarketValues.above(value,globalThis.SCCMarketValues.waiverLevel(marketFiles.values.data));
}

function marketPointsText(points) {
  return points > 0 ? points.toLocaleString("en-US") : "Waiver level";
}

function marketRangeText(low, high) {
  const number = value => value.toLocaleString("en-US");
  return !high ? "Waiver level" : low ? `${number(low)}–${number(high)}` : `Up to ${number(high)}`;
}

function plainShares(count) {
  return `${count} ${count === 1 ? "share" : "shares"}`;
}

// Opens or closes a row's card and keeps the tapped row where it was, also
// when a card above it closes.
function bindPlayerRow(button, id) {
  button.type = "button";
  button.dataset.playerId = id;
  button.dataset.focus = `player-${id}`;
  button.setAttribute("aria-expanded",String(playersState.open === id));
  button.addEventListener("click",() => {
    const opening = playersState.open !== id;
    Object.assign(playersState,CLOSED_PLAYER,{open:opening ? id : null});
    if (opening) {
      trackEvent(playersPrefs.view === "market" ? "open_market_card" : "open_player_card");
      if (playersPrefs.view !== "market") trackChartView(id);
    }
    const before = button.getBoundingClientRect().top;
    renderPlayers();
    const after = $("playersList").querySelector(`[data-focus="${CSS.escape(`player-${id}`)}"]`);
    const panel = after?.closest(".tab-panel");
    if (panel) panel.scrollTop += after.getBoundingClientRect().top - before;
    after?.focus({preventScroll:true});
  });
}

// The numbers a row shows in the Shares, Season and Week views:
// [text, class name, column heading].
function playerCells(row, view, weekly) {
  if (view === "season") {
    return [
      [row.ppg == null ? "–" : row.ppg.toFixed(1),"players-ppg","PPG"],
      ...(row.drafted ? [[row.drafted.rank == null ? row.drafted.label : `${row.position}${row.drafted.rank}`,"players-adp","ADP",
        movedText(row.drafted.moved),movedClass(row.drafted.moved),row.drafted.rank == null ? "" : `exposure-position pos-${row.position.toLowerCase()}`]] : []),
      // Narrow phones have no room for the oldest season; the card shows it.
      ...row.past.map(([season,value],i) => [value.label,
        `rankings-past rankings-tier-${globalThis.SCCPlayerRankings.tier(value.rank)}${row.drafted && i === row.past.length - 1 ? " players-oldest" : ""}`,`’${String(season).slice(-2)}`]),
      [String(row.owned),`players-wide${row.owned ? "" : " players-zero"}`,"Shares"]
    ];
  }
  const {game,when,points,projected,expected} = row.week;
  if (view === "week") {
    return [
      [row.owned ? `${row.starting}/${row.owned}` : "–",`players-starts${row.starting ? "" : " players-zero"}`,"Starts"],
      [game,"players-game","Game",when],
      [points == null ? "–" : points.toFixed(1),`players-points${projected ? " players-projected" : ""}`,"Pts",projected ? "proj" : points != null && expected != null ? `proj ${expected.toFixed(1)}` : ""]
    ];
  }
  const wide = value => [String(value),`players-wide${value ? "" : " players-zero"}`];
  return [
    [...wide(row.starting),"Start"],[...wide(row.bench),weekly ? "Not start" : "Bench"],
    ...(weekly ? [] : [[...wide(row.reserve),"IR"],[...wide(row.taxi),"Taxi"]]),
    [game,"players-wide players-game","Game",when],
    [points == null ? "–" : points.toFixed(1),`players-wide players-points${projected ? " players-projected" : ""}`,"Pts",projected ? "proj" : ""],
    [String(row.owned),`players-count${row.owned ? "" : " players-zero"}`,"Shares",row.share]
  ];
}

const movedText = moved => moved == null ? "" : moved ? `${moved > 0 ? "▲" : "▼"}${Math.abs(moved)}` : "=";
const movedClass = moved => moved ? moved > 0 ? "market-up" : "market-down" : "";

function draftedWords(position, {rank,moved,note}) {
  if (rank == null) return note;
  const change = moved == null ? "" : moved ? `, ${moved > 0 ? "up" : "down"} ${Math.abs(moved)} since` : ", the same now";
  return `drafted as ${position}${rank}${change}`;
}

// tile: the classes that put the value on a small colored tile.
function appendCell(host, [value,className,,note,noteClass = "",tile = ""]) {
  const cell = append(host,"span",tile ? "" : value,`players-cell ${className}`);
  if (tile) append(cell,"span",value,tile);
  if (note) append(cell,"small",note,noteClass);
}

function renderPlayerRow(host, row, view, weekly) {
  const button = append(host,"button","","players-row");
  bindPlayerRow(button,row.id);
  const rank = row.rank == null ? "–" : String(row.rank);
  button.setAttribute("aria-label",[
    row.name,row.team || "free agent",row.rank == null ? `${row.position}, no ${SEASON} rank` : `${row.position}${rank} in ${SEASON}`,
    row.tag ? String(row.injury) : "",
    ...(view === "season" ? [row.ppg == null ? "" : `${row.ppg.toFixed(1)} points per game`,
      row.drafted ? draftedWords(row.position,row.drafted) : "",
      ...row.past.map(([season,value]) => `${season}: ${value.rank == null ? value.note : row.position + value.rank}`)] : []),
    ...(view === "week" ? [`${row.week.game} ${row.week.when}`.trim(),
      row.week.points == null ? "no points yet" : `${row.week.points.toFixed(1)} points${row.week.projected ? " projected" : row.week.expected == null ? "" : `, ${row.week.expected.toFixed(1)} projected`}`] : []),
    plainShares(row.owned),
    ...(row.owned ? [["starting",row.starting],[weekly ? "not starting" : "bench",row.bench],["IR",row.reserve],["taxi",row.taxi]]
      .filter(([,count]) => count).map(([label,count]) => `${count} ${label}`) : [])
  ].filter(Boolean).join(", "));
  append(button,"span",row.rank == null ? `${row.position} –` : `${row.position}${rank}`,
    `exposure-position rankings-rank pos-${row.position.toLowerCase()}`);
  appendRowLogo(button,row.team);
  // Age says nothing about one week.
  appendPlayerName(button,view === "week" ? {...row,age:null} : row,view === "season" && row.owned ? `×${row.owned}` : "");
  if (view === "shares") {
    const bar = append(button,"span","","players-bar");
    bar.style.setProperty("--shares",String(row.owned));
    for (const [kind,count] of globalThis.SCCPlayersList.shareParts(row)) {
      append(bar,"span","",`players-bar-${kind}`).style.flexGrow = String(count);
    }
  }
  for (const cell of playerCells(row,view,weekly)) appendCell(button,cell);
}

// byTrades: the Volume view shows trades, not value, on the right.
function renderMarketRow(host, row, byTrades, bars) {
  const module = globalThis.SCCMarketValues, pick = row.position === "PICK";
  const button = append(host,"button","",`market-row${row.slot === undefined ? "" : " market-row-slot"}`);
  bindPlayerRow(button,row.id);
  button.setAttribute("aria-label",[
    row.name,pick ? "draft pick" : `${row.position}${row.positionRank}`,pick ? "" : row.team || "free agent",
    row.points ? `value ${row.points}` : "waiver level",row.move ? `${row.move > 0 ? "up" : "down"} ${Math.abs(row.move)} points` : "",
    row.slot === undefined ? `${row.trades} trades` : globalThis.pickSharesLabel(row.shares),row.busy ? "trading is picking up" : "",row.owned ? plainShares(row.owned) : ""
  ].filter(Boolean).join(", "));
  append(button,"span",pick ? "Pick" : `${row.position}${row.positionRank}`,
    `exposure-position rankings-rank pos-${pick ? "k" : row.position.toLowerCase()}`);
  if (pick) append(button,"span","","rankings-logo");
  else appendRowLogo(button,row.team);
  const last = appendPlayerName(button,{...module.splitName(row.name),position:row.position,age:row.age,tag:row.tag,injury:row.injury},row.owned ? `×${row.owned}` : "");
  if (row.busy) appendMarketBusy(last);
  if (byTrades) {
    append(button,"span",row.busy ? row.volume < 10 ? `${row.volume}x` : "10x+" : "","market-trend market-busy-text");
    append(button,"span",row.trades.toLocaleString("en-US"),"market-value");
  } else if (row.slot !== undefined) {
    // The bars and their legend belong to the Picks button.
    if (bars) globalThis.appendPickBar(button,row.shares);
    else append(button,"span");
    append(button,"span",marketPointsText(row.points),`market-value${row.points ? "" : " market-waiver"}`);
  } else {
    append(button,"span",marketTrendLabel(row),`market-trend ${row.move > 0 ? "market-up" : "market-down"}`);
    append(button,"span",`${marketPointsText(row.points)}${row.trades < module.FEW_TRADES ? "*" : ""}`,`market-value${row.points ? "" : " market-waiver"}`);
  }
}

function renderMarketTier(host, color, title, note, rows, {board = false,byTrades = false,bars = false,appendCard}) {
  const tier = append(host,"section","","market-tier");
  tier.style.setProperty("--tier",color);
  const head = append(tier,"h3","","market-tier-head");
  append(head,"span",title);
  append(head,"span",note);
  const columns = board ? append(tier,"div","","market-columns") : null;
  const hosts = new Map(board ? globalThis.SCCMarketValues.POSITIONS.map(position => [position,append(columns,"div")]) : []);
  for (const row of rows) {
    renderMarketRow(hosts.get(row.position) || tier,row,byTrades,bars);
    if (!board && row.id === playersState.open) appendCard(tier);
  }
  // The board's card spans the tier, under its five columns.
  if (board && rows.some(row => row.id === playersState.open)) appendCard(tier);
}

function renderMarketList(list, rows, {view,position,appendCard}) {
  const module = globalThis.SCCMarketValues, shared = {appendCard,bars:position === "PICK"};
  if (view === "trending") {
    const {up,down} = module.movers(rows);
    if (up.length) renderMarketTier(list,"#5dd6a0","Moving up","recent weeks vs. the weeks before",up,shared);
    if (down.length) renderMarketTier(list,"#f08080","Moving down","recent weeks vs. the weeks before",down,shared);
    return;
  }
  if (view === "volume") {
    const {rising,most} = module.byVolume(rows,position);
    if (rising.length) renderMarketTier(list,"#9b91f6","Trading picking up","Trades",rising,{...shared,byTrades:true});
    if (most.length) renderMarketTier(list,"#79b7dc",rising.length ? "Most traded, others" : "Most traded","Trades",most,{...shared,byTrades:true});
    return;
  }
  const board = view === "board";
  const host = board ? append(append(list,"div","","market-scroll"),"div","","market-board") : list;
  if (board) {
    const head = append(host,"div","","market-columns market-columns-head");
    for (const label of ["QB","RB","WR","TE","Picks"]) append(head,"span",label);
  }
  for (const {tier,rows:group} of module.groupByTier(rows)) {
    const high = group[0].points, low = group[group.length - 1].points;
    renderMarketTier(host,module.tierColor(tier),`Tier ${tier}`,
      high === low ? marketPointsText(high) : `${marketPointsText(high)} to ${marketPointsText(low).toLowerCase()}`,
      group,{...shared,board});
  }
}

// ---- The player card: the same one in every view ----

function appendCardBoxes(host, boxes) {
  const grid = append(host,"div","","rankings-years");
  for (const [label,value,note,className = "",boxClass = ""] of boxes) {
    const box = append(grid,"div","",`rankings-year ${boxClass}`.trim());
    append(box,"span",label);
    append(box,"strong",value,className);
    append(box,"span",note);
  }
  return grid;
}

function appendCardHeading(host, title, note = "") {
  const heading = append(host,"div","","rankings-managers-heading");
  append(heading,"strong",title);
  const right = append(heading,"span",note);
  return right;
}

// What the symbols mean, and the notes the card itself has no room for.
function appendSymbolKey(card, market) {
  const {STAKES,stakeGlyph} = globalThis.NFL_PlayerExposure;
  const key = append(card,"details","","players-key");
  append(key,"summary","What the symbols and numbers mean");
  const body = append(key,"div","","rankings-trade-legend");
  for (const [state,label] of [["open","Trades open"],["closed","Trades closed"]]) {
    const entry = append(body,"span");
    append(entry,"span","",`trade-indicator trade-${state}`).setAttribute("aria-hidden","true");
    entry.append(label);
  }
  for (const stake of Object.keys(STAKES)) {
    const entry = append(body,"span");
    entry.innerHTML = stakeGlyph(stake,false);
    entry.append(STAKES[stake][0]);
  }
  if (market?.trendDays) {
    append(key,"p",(market.trendDays === 14 ? "Trend: last 2 weeks against the 4 weeks before." : "Trend: last 4 weeks against the 4 before; too few trades for 2 weeks.") +
      (market.change && !market.move ? " Gray: could be chance." : ""),"market-trend-note");
  }
  append(key,"p","Dynasty leagues: what the team wants, as in Trade Suggestions, and the rank of its players at his position among the league's teams, 1st is best.");
  append(key,"p","Value: points above waiver level, from the 4 weeks of trades before each day. The line is softened and joined over weeks with too few trades; tap a week for its own value.");
  append(key,"p","Points: full PPR. Dashed bars are projections; those and a game still being played are not in the average.");
}

function appendCardSeasons(card, row) {
  const tier = globalThis.SCCPlayerRankings.tier, grid = append(card,"div","","rankings-years");
  for (const [season,value] of [[SEASON,{label:"–",rank:row.rank,ppg:row.ppg,note:"No games"}],...row.past]) {
    const box = append(grid,"div","","rankings-year"), ranked = value.rank != null;
    append(box,"strong",ranked ? `${row.position}${value.rank}` : value.label,`rankings-tier-${tier(value.rank)}`);
    append(box,"span",`${season}: ${!ranked ? value.note : value.ppg == null ? "PPG –" : value.ppg.toFixed(1)}`);
  }
}

// The market part of a pick's card.
function appendCardMarket(card, row, market, {period,byId,priced}) {
  const section = append(card,"section","","players-block players-market");
  const pick = market?.position === "PICK";
  appendCardHeading(section,"Market price",period ? `Trades from the last ${period.days / 7} weeks` : "");
  if (!market) {
    const status = marketFiles.values.status;
    if (status === "ready") globalThis.appendValueChart(section,row,null);
    append(section,"p",status === "ready" ? "Traded too rarely for a value." : status === "failed" ? "Market values did not load." : "Loading market values…","rankings-none");
    if (status === "failed") appendPlayersButton(section,"Try again","market-retry",() => { marketFiles.values.status = ""; });
    return;
  }
  // Always the change; gray when it could be chance.
  const {change,changePercent:percent,rankChange} = market, moved = !change ? "" : !market.move ? "market-unclear" : change > 0 ? "market-up" : "market-down";
  const trend = change === null ? ["–","Too few trades"] : !change ? ["Steady","No change"]
    : [`${change > 0 ? "▲" : "▼"} ${Math.abs(change)}`,percent === null ? "points" : `${change > 0 ? "Up" : "Down"} ${Math.abs(percent)}%`];
  const boxes = appendCardBoxes(section,[
    ["Overall",String(market.overall),`Tier ${market.tier}`],
    ["Value",marketPointsText(market.points),pick ? "Pick" : `${market.position}${market.positionRank}`],
    [market.traded ? "In trades" : "Likely range",marketRangeText(market.lowPoints,market.highPoints),`${market.trades} trades`,"market-range"],
    ["Trend",trend[0],trend[1],moved]
  ]);
  if (rankChange) {
    const places = append(boxes.children[1],"span",`${rankChange > 0 ? "+" : "−"}${Math.abs(rankChange)}`,`market-places ${moved}`);
    places.setAttribute("role","img");
    places.setAttribute("aria-label",`${rankChange > 0 ? "up" : "down"} ${Math.abs(rankChange)} ${Math.abs(rankChange) === 1 ? "place" : "places"} at his position`);
  }
  if (market.trendDays) {
    append(section,"p",(market.trendDays === 14 ? "Trend: last 2 weeks against the 4 weeks before." : "Trend: last 4 weeks against the 4 before; too few trades for 2 weeks.") +
      (moved === "market-unclear" ? " Gray: could be chance." : ""),"market-count market-trend-note");
  }

  if (market.traded) {
    const [season,round] = market.id.split(" R");
    append(section,"p",`Valued as an average ${Number(season) - 1} ${ordinal(Number(round))}, because nobody knows yet if it will be early or late. ` +
      `In trades it goes for ${marketPointsText(market.tradedPoints).toLowerCase()}. The range, trend and chart are from trades.`,"market-count");
  }
  appendMarketCount(section,market,period);

  globalThis.appendValueChart(section,market,priced);
  appendMarketTrades(section,market,{period,byId});
}

// How much he is traded, in a sentence. All trading slows after deadlines, so the overall change is shown with it.
function appendMarketCount(host, market, period) {
  const number = value => value.toLocaleString("en-US"), weeks = period.days / 7;
  const count = append(host,"p","","market-count");
  if (market.busy) appendMarketBusy(count);
  const overall = period.previousCount ? Math.round((period.tradeCount / period.previousCount - 1) * 100) : null;
  count.append(`${market.busy ? "Trading is picking up: " : ""}${number(market.trades)} trades in the last ${weeks} weeks` +
    (market.before === null ? "." : `, ${number(market.before)} in the ${weeks} weeks before.`) +
    (overall === null || Math.abs(overall) < 5 ? "" : ` All trading was ${overall > 0 ? "up" : "down"} ${Math.abs(overall)}%.`));
}

// The trades on a player's card: one button until it is tapped. They are a separate, larger file.
function appendCardTrades(host, market, {period,byId}) {
  const open = playersState.showTrades;
  if (open) {
    appendMarketTrades(host,market,{period,byId});
    appendMarketCount(host.querySelector(".market-trades"),market,period);
  }
  const button = appendPlayersButton(host,open ? "Hide recent trades" : `Show ${market.trades} recent ${market.trades === 1 ? "trade" : "trades"}`,"trades-toggle",() => {
    Object.assign(playersState,{showTrades:!open,trades:MARKET_TRADES_SHOWN});
  });
  button.classList.add("card-trades-toggle");
  button.setAttribute("aria-expanded",String(open));
}

function appendMarketTrades(host, market, {period,byId}) {
  const module = globalThis.SCCMarketValues, number = value => value.toLocaleString("en-US");
  const recent = append(host,"div","","market-trades");
  append(recent,"h4","Recent trades");
  const file = marketFiles.trades;
  if (file.status !== "ready") {
    if (!file.status) void loadMarketFile("trades","./player_market_trades.json",module.validTrades);
    append(recent,"p",file.status === "failed" ? "The trades did not load." : "Loading trades…","rankings-none");
    if (file.status === "failed") appendPlayersButton(recent,"Try again","trades",() => { file.status = ""; });
    return;
  }
  const trades = module.tradesFor(file.data,market.id,byId,marketFiles.values.data.generatedAt - period.days * 86400);
  for (const trade of trades.slice(0,playersState.trades)) {
    const line = append(recent,"div","","market-trade");
    append(line,"time",marketDay(trade.time)).dateTime = new Date(trade.time * 1000).toISOString();
    for (const side of [trade.mine,trade.other]) {
      const list = append(line,"div");
      for (const asset of side.assets) {
        const item = append(list,"div","",`market-asset${asset.id === market.id ? " market-asset-this" : ""}`);
        append(item,"span",asset.name);
        append(item,"span",asset.value === null ? "–" : marketPointsText(asset.value),asset.value === 0 ? "market-waiver" : "");
      }
      const total = append(list,"div","","market-asset market-total");
      append(total,"span","Total");
      append(total,"span",`${number(side.total)}${side.partial ? "+" : ""}`);
    }
  }
  const left = trades.length - playersState.trades;
  if (left > 0) {
    appendPlayersButton(recent,`Show ${Math.min(left,MARKET_TRADES_STEP)} more of ${trades.length}`,"trades",() => {
      playersState.trades += MARKET_TRADES_STEP;
    });
  }
}

// TRADE.1: start a trade from the player being looked at.
function appendCardTrade(card, row, label = "Add to trade:") {
  const box = append(card,"div","","players-add-trade");
  if (label) append(box,"span",label);
  for (const [side,label] of [[0,"You send"],[1,"You get"]]) {
    const button = append(box,"button",label);
    button.type = "button";
    button.dataset.focus = `add-trade-${side}`;
    button.addEventListener("click",() => globalThis.addToTrade?.(String(row.id),side));
  }
}

// A pick has its own card; a player's is a trading card (player_card_view.js).
function buildPlayerCard(row, market, context) {
  const pick = row.position === "PICK";
  const card = document.createElement("section");
  card.className = `player-card rankings-card position-${pick ? "k" : row.position.toLowerCase()}`;
  card.id = "playerCard";
  card.setAttribute("aria-label",`${row.name} ${market?.slot !== undefined ? "pick history" : pick ? "market value" : "player card"}`);
  if (market?.slot !== undefined) {
    globalThis.appendPickHistory(card,market,context.priced);
    if (market.parent) {
      append(card,"p",`Until the draft order is set, a ${row.name.split(" ")[1]} trades as a ${market.parent.name}.`,"pick-parent");
      appendCardMarket(card,market.parent,market.parent,context);
      appendCardTrade(card,market.parent,`Add a ${market.parent.name} to trade:`);
    }
    return card;
  }
  if (pick) {
    appendCardMarket(card,row,market,context);
    appendCardTrade(card,row);
    return card;
  }
  globalThis.buildTradingCard(card,row,market,context);
  return card;
}

function appendPlayersButton(host, label, focus, change) {
  const button = append(host,"button",label,"rankings-more");
  button.type = "button";
  button.dataset.focus = focus;
  button.addEventListener("click",() => { change(); renderPlayers(); });
  return button;
}

// ---- The list ----

function pressed(selector, attribute, value) {
  for (const button of document.querySelectorAll(selector)) {
    button.setAttribute("aria-pressed",String(button.dataset[attribute] === String(value)));
  }
}

function paintPlayersControls({view,position,marketView,period,week,weekly}) {
  const module = globalThis.SCCPlayersList;
  pressed("[data-players-view]","playersView",view);
  pressed("[data-players-position]","playersPosition",position);
  pressed("[data-players-scope]","playersScope",playersPrefs.scope[view]);
  pressed("[data-market-view]","marketView",marketView);
  text("playersWeekButton",week ? `Week ${week}` : "Week");
  for (const group of document.querySelectorAll("[data-players-sorts]")) {
    group.hidden = group.dataset.playersSorts !== view;
    pressed(`[data-players-sorts="${group.dataset.playersSorts}"] [data-players-sort]`,"playersSort",playersPrefs.sort[group.dataset.playersSorts]);
  }
  $("playersSortHeading").hidden = view === "market";
  $("marketViews").hidden = view !== "market";
  for (const button of document.querySelectorAll("[data-players-only]")) {
    const key = button.dataset.playersOnly;
    button.setAttribute("aria-pressed",String(key === "trades" ? playersPrefs.trades : playersState.only[key] === true));
  }
  const data = marketFiles.values.data;
  const days = period?.days ?? Number(savedChoice(MARKET_PERIOD_KEY,globalThis.SCCMarketValues.isPeriod,globalThis.SCCMarketValues.DEFAULT_PERIOD));
  for (const button of document.querySelectorAll("[data-market-period]")) {
    const value = Number(button.dataset.marketPeriod);
    button.setAttribute("aria-pressed",String(value === days));
    button.disabled = Boolean(data) && !data.periods.some(item => item.days === value);
  }
  const filters = Object.values(playersState.only).filter(Boolean).length + Number(playersPrefs.trades);
  $("playersOptionsCount").hidden = !filters;
  text("playersOptionsCount",String(filters));
  $("playersOptions").setAttribute("aria-label",`Sort and filter${filters ? `, ${filters} ${filters === 1 ? "filter" : "filters"} on` : ""}`);
  text("playersSortLabel",view === "market" ? "Trades: " : "Sort: ");
  text("playersSortValue",view === "market" ? `${days / 7} weeks`
    : module.SORTS[view].find(([id]) => id === playersPrefs.sort[view])[1]);
  $("playersLegend").hidden = view !== "shares";
  $("playersLegend").classList.toggle("players-legend-weekly",weekly);
  text("playersBenchLabel",weekly ? "Not starting" : "Bench");
}

function renderPlayers() {
  const module = globalThis.SCCPlayersList, rankings = globalThis.SCCPlayerRankings, markets = globalThis.SCCMarketValues;
  const list = $("playersList");
  if (!module || !rankings || !markets || !list) return;
  const {view,position,trades:tradesOnly} = playersPrefs;
  const query = playersState.query, active = playersTabActive(), weekly = rosterMode === "weekly";
  // His card was closed: the next time it opens, he celebrates again.
  if (playersState.open !== "11560") globalThis.SCCIceman?.leaveCard();
  const week = Number($("gameWeek").value) || currentNFLWeek || null;
  const marketView = savedChoice(MARKET_VIEW_KEY,markets.isView,"everyone");

  // TRADE.1: Trade replaces the search, filters and list with its own screen.
  const trading = view === "trade";
  $("exposureSection").classList.toggle("is-trade",trading);
  $("tradeView").hidden = !trading;
  if (trading) {
    pressed("[data-players-view]","playersView",view);
    text("playersWeekButton",week ? `Week ${week}` : "Week");
    // The list is redrawn from scratch on the way back.
    playersPainted = null;
    list.replaceChildren();
    globalThis.renderTradeView?.();
    return;
  }

  // Requests, only for what is on screen.
  const opened = playersState.open !== null;
  if (active) {
    if (playerDatabase && (view === "season" || opened)) loadRankingsHistory();
    if (view === "season") loadRankingsDraft();
    if (view === "week" || opened) loadPlayersWeek(week);
    if ((view === "market" || opened || query) && !marketFiles.values.status) {
      void loadMarketFile("values","./player_market_values.json",markets.validValues);
    }
    if ((view === "market" || opened || query) && !marketFiles.picks.status) globalThis.loadPickHistory();
  }

  const values = marketFiles.values, picks = marketFiles.picks;
  // The market list waits for the past drafts, so generic picks do not turn into slots on screen.
  const period = values.status === "ready" && (view !== "market" || ["ready","failed"].includes(picks.status)) ? markets.pickPeriod(values.data,
    Number(savedChoice(MARKET_PERIOD_KEY,markets.isPeriod,markets.DEFAULT_PERIOD))) : null;
  paintPlayersControls({view,position,marketView,period,week,weekly});

  const items = loadedUsername ? selectedLeagues().filter(item => item.myRoster && (weekly || !rosterExpired(item)) &&
    (!tradesOnly || leagueTrading(item.league).state === "open")) : [];
  const owned = exposureData(items).players;
  const listed = playerDatabase && loadedUsername ? rankings.listPlayers({
    ranks:seasonPprRanks,
    // Every loaded league, not only the filtered ones: Filters never change who is listed.
    rosteredIds:new Set(leagueData.flatMap(item => (item.rosters || []).flatMap(roster => (roster?.players || []).map(String)))),
    info:id => playerDatabase[id]
      ? {...playerInfo(id),position:rankings.listPosition(playerDatabase[id]),first:playerDatabase[id].first_name,last:playerDatabase[id].last_name}
      : null
  }) : [];
  const assets = period ? markets.periodRows(values.data,period) : [];
  // Tiers and Board list the next draft by slot. Trending and Volume are about
  // real trades, which name picks only as early, mid or late.
  const priced = period && picks.status === "ready" ? globalThis.pickMarket(assets,period) : null;
  const bySlot = priced && (view !== "market" || ["everyone","board"].includes(marketView)) ? priced.rows : assets;
  const byAsset = new Map([...assets,...bySlot].map(row => [row.id,row]));
  const all = module.joinPlayers(listed,owned).map(row => ({
    ...row,
    ppg:seasonPprRanks.get(row.id)?.ppg ?? null,
    alert:playersAlerted.has(row.id),
    tag:playerInjuryTag(row.injury),
    hurt:injuryPriority(row.injury) !== "none",
    rookie:playerDatabase?.[row.id]?.years_exp === 0 || byAsset.get(row.id)?.rookie === true
  }));
  const byId = new Map(all.map(row => [row.id,row]));
  const mineCount = all.filter(row => row.owned).length;
  // The player with the most shares has the full share bar. Search, position and
  // the other filters do not change the scale, so a bar keeps its length.
  list.style.setProperty("--most-shares",String(Math.max(1,...all.map(row => row.owned))));
  if (loadedUsername) {
    text("exposureSectionSummary",
      `${mineCount} ${mineCount === 1 ? "player" : "players"} · ${items.length} ${items.length === 1 ? "league" : "leagues"}` +
        (tradesOnly ? " open to trade" : ""));
  }

  const everyone = module.everyone({...playersPrefs,query});
  const options = {query,only:playersState.only,mine:!everyone || Boolean(playersState.only.starters)};
  const found = module.matching(all,options);
  const full = row => ({
    ...row,week:playerWeek(row),share:row.owned ? `${module.percent(row.owned,items.length)}%` : "",
    past:RANKINGS_PAST_SEASONS.map(season => [season,rankingsPast(season,row.id)]),
    drafted:view === "season" ? rankingsDrafted(row.id,row.rank) : null
  });

  let rows = [], total = 0, elsewhere = 0, marketRows = [];
  if (view === "market") {
    const narrowed = !everyone || Object.values(playersState.only).some(Boolean);
    const allowed = new Set(module.matching(all,{...options,query:""}).map(row => row.id));
    const pool = bySlot.filter(row => position === "PICK" || !narrowed || allowed.has(row.id))
      .map(row => {
        const player = byId.get(row.id);
        return {...row,owned:player?.owned || 0,tag:player?.tag || "",injury:player?.injury || ""};
      });
    marketRows = markets.select(pool,{position,view:marketView,query});
    elsewhere = markets.select(pool,{view:marketView,query}).length;
    total = marketRows.length;
  } else {
    const matched = found.filter(row => position === "All" || row.position === position);
    const points = new Map(view === "week" ? matched.map(row => [row.id,playerWeek(row).points]) : []);
    const sorted = module.sortRows(matched,playersPrefs.sort[view],{points:row => points.get(row.id)});
    const openIndex = sorted.findIndex(row => row.id === playersState.open);
    rows = sorted.slice(0,Math.max(playersState.shown,openIndex + 1)).map(full);
    total = sorted.length;
    elsewhere = found.length;
  }
  // Someone the search finds only in the market: a pick, or a player nobody ranks.
  const inMarket = view !== "market" && query && !total && !elsewhere
    ? markets.select(bySlot,{query}).length : 0;

  const failed = [...(rankingsDraft.status === "failed" ? [`the ${SEASON} drafts`] : []),
    ...RANKINGS_PAST_SEASONS.filter(season => rankingsSeasons.get(season)?.status === "failed")];
  const seasonProblem = view === "season" && failed.length > 0;
  const marketProblem = view === "market" && values.status === "failed";
  const ranksMissing = seasonRanksStatus.startsWith("PPR ranks unavailable");
  const who = position === "All" ? "player" : position === "PICK" ? "pick" : position;
  let status = "";
  if (view === "market" && !period) {
    status = marketProblem ? "Market values did not load." : "Loading market values…";
  } else if (view !== "market" && !loadedUsername) {
    status = "Load your leagues to see your players.";
  } else if (view !== "market" && !playerDatabase) {
    status = "Player directory unavailable.";
  } else if (!total) {
    status = !loadedUsername && !everyone ? "Load your leagues to see your players."
      : query ? `No ${who} matches “${query}”.`
      : view === "market" && marketView === "trending" ? "No clear movers right now."
      : !everyone && !items.length && selectedLeagues().some(rosterExpired)
        ? `These leagues are finished for ${SEASON}. Your players are back once a league is renewed and drafted.`
      : tradesOnly && !items.length ? "None of the leagues shown can still trade."
      : "No player matches these choices.";
  } else if (view === "market" && markets.isStale(values.data,Date.now())) {
    status = `These values are from ${marketDay(values.data.generatedAt)}; the nightly update has not run since.`;
  } else if (ranksMissing && view === "season") {
    status = `${SEASON} position ranks are unavailable right now.`;
  } else if (seasonRanksStatus === "Loading" && view === "season") {
    status = `Loading ${SEASON} position ranks…`;
  } else if (seasonProblem) {
    status = `Ranks for ${failed.join(", ")} did not load (shown as ?).`;
  }
  const noun = position === "PICK" ? "picks" : view === "market" && position === "All" && everyone ? "players and picks" : "players";
  const countText = !total ? "" : [
    `${total.toLocaleString("en-US")} ${total === 1 ? noun.replace(/s$/,"") : noun}`,
    query && playersPrefs.scope[view] === "mine" ? "searching everyone" : "",
    weekly && view !== "market" ? `rosters from week ${week}` : "",
    view === "market" ? `updated ${marketDay(values.data.generatedAt)}` : ""
  ].filter(Boolean).join(" · ");

  // The open card is rebuilt only when something in it changed, so its chart
  // and its scroll position survive score refreshes and the rest of the list.
  const openRow = view === "market" && playersState.open !== null && !marketRows.some(row => row.id === playersState.open) ? null
    : byId.get(playersState.open) || byAsset.get(playersState.open);
  let card = null, cardKey = null, cardRow = null;
  if (openRow) {
    const asset = byAsset.get(openRow.id) || null;
    // A pick, or a traded player nobody ranks: known only to the market.
    const row = full(openRow.leagues ? openRow
      : {...module.joinPlayers([{...openRow,...markets.splitName(openRow.name)}],[])[0],rank:null,ppg:null});
    cardRow = row;
    const context = {items,week,view,period,byId:byAsset,priced,
      ...rankings.otherManagers(items,row.id,leagueRecord,leagueWeek,teamStake)};
    cardKey = JSON.stringify([
      row,asset,view,week,context.managers,context.freeAgent,items.length,period?.days,
      playersState.allManagers,playersState.showTrades,playersState.trades,
      values.status,marketFiles.trades.status,picks.status,marketFiles.history.status,weeklyPprGeneration,practiceSnapshotGeneration,lastCompletedNFLWeek(),currentNFLWeek,
      row.leagues.map(league => scoreForPlayer(league.id,row.id)),
      items.filter(item => row.leagues.some(league => league.id === String(item.league.league_id)))
        .map(item => [teamStake(item,item.myRoster),leagueTrading(item.league).state]),
      [...rankingsUsers].map(([id,entry]) => [id,entry.status]),savedChoice(TRADE_GOALS_KEY,Boolean,"")
    ]);
    card = () => kept && playersCardKey === cardKey ? kept : buildPlayerCard(row,asset,context);
    if (active && row.position !== "PICK") {
      loadRankingsUsers(context.managers.filter(manager => manager.ownerId).map(manager => manager.leagueId));
    }
  }

  // Scores and refreshes repaint the dashboard often; repaint the list only
  // when something it shows changed.
  const painted = JSON.stringify([view,marketView,position,weekly,status,countText,total,elsewhere,inMarket,playersState,picks.status,rows,marketRows,cardKey]);
  if (painted === playersPainted) return;
  playersPainted = painted;

  const focus = list.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  text("playersStatus",status);
  text("playersCount",countText);
  $("playersRetry").hidden = !(seasonProblem || marketProblem);
  const kept = $("playerCard");
  const appendCard = host => {
    const built = card();
    playersCardKey = cardKey;
    host.append(built);
    if (built === kept || cardRow.position === "PICK") return;
    renderExposurePractice(built,cardRow);
    const practice = built.querySelector(".exposure-practice");
    if (practice) built.querySelector(".price-points").before(practice);
  };
  list.replaceChildren();

  if (view === "market" && period && position === "PICK") globalThis.appendPickFlows(list,priced);
  if (view === "market" && total) {
    renderMarketList(list,marketRows,{view:marketView,position,appendCard});
    append(list,"p",
      `Dynasty, superflex, tight end premium. ${period.tradeCount.toLocaleString("en-US")} trades from the last ${period.days / 7} weeks, ` +
      `found in ${values.data.leagueCount.toLocaleString("en-US")} Sleeper leagues. ${markets.waiverLevel(values.data) ? "Values are points above waiver level, about what a good free agent is worth, raised a little more the higher they go. The two sides of a trade simply add up. " : ""}` +
      `${bySlot !== assets && marketRows.some(row => row.slot !== undefined) ? "Picks 1.01 to 4.12 show the price if a pick lands on that slot. " : ""}* = fewer than ${markets.FEW_TRADES} trades. ×2 = your shares.`,"market-about");
  } else if (rows.length) {
    const head = append(list,"div","",`players-head players-head-${view}`);
    head.setAttribute("aria-hidden","true");
    append(head,"span",SEASON,"players-head-rank");
    append(head,"span","Player","players-head-name");
    for (const [,className,label] of playerCells(rows[0],view,weekly)) {
      append(head,"span",label,`players-cell ${className.replace(/rankings-tier-\S+|players-zero|players-projected/g,"")}`);
    }
    for (const row of rows) {
      renderPlayerRow(list,row,view,weekly);
      if (row.id === playersState.open) appendCard(list);
    }
    if (total > rows.length) {
      appendPlayersButton(list,`Show ${Math.min(PLAYERS_PAGE,total - rows.length)} more of ${total}`,"more",() => {
        playersState.shown = rows.length + PLAYERS_PAGE;
      });
    }
    if (rows[0].drafted) {
      append(list,"p",`ADP = ’${String(SEASON).slice(-2)} preseason: his rank at his position in redraft drafts before Week 1. The arrow shows how many places he is above or below it now. ` +
        "Full PPR; quarterbacks from superflex drafts. – = not drafted in most leagues.","market-about");
    }
  }
  if (!total && elsewhere) {
    // The search only misses because of the position button.
    appendPlayersButton(list,`Show ${elsewhere} ${elsewhere === 1 ? "match" : "matches"} in all positions`,"",() => setPlayersPrefs({position:"All"}));
  } else if (inMarket) {
    appendPlayersButton(list,`Show ${inMarket} ${inMarket === 1 ? "match" : "matches"} in Market`,"",() => {
      setPlayersPrefs({view:"market",position:"All"});
      saveChoice(MARKET_VIEW_KEY,"everyone");
    });
  }
  if (focus) list.querySelector(`[data-focus="${CSS.escape(focus)}"]`)?.focus({preventScroll:true});
}

// ----------------------------------
// DASHBOARD RENDER
// ----------------------------------

function renderDashboard() {
  
  renderNFLWeekSelection();
  renderSeasonNotes();

  globalThis.SCCGameDay?.sync();

   if (!loadedUsername) return;

  // The NFL week can arrive or roll over after the leagues loaded.
  void resolvePlayoffBrackets().then(changed => { if (changed) renderDashboard(); });

  const items = selectedLeagues();
  const {totals,players} = exposureData(items);

  const currentExposure = rosterMode === "current" && !items.some(rosterExpired)
    ? {players}
    : exposureData(items.filter(item => !rosterExpired(item)),"current");

  updateLeagueFilterCounts(items.length);
  updatePlayoffFilterCounts();
  renderPlayoffStandings();

  text("leagueCount",items.length);

  text(
    "uniqueCount",
    currentExposure.players.length
  );

  renderPortfolioStandings(items);
  globalThis.renderCommissioner?.();

  text("emptyLeagueStatus",
    `${leagueData.filter(x => x.empty).length} empty leagues. ` +
      `${totals.missing} selected rosters unavailable.`
  );
  renderEmptyLeagueList();

  const lineupItems = items.filter(lineupOpen);
  const groups = collectLineupAlerts(lineupItems);

  const sort = (a,b) =>
    b.leagues.length-a.leagues.length ||
    a.name.localeCompare(b.name);

  const emptySlotAlerts = lineupItems.flatMap(item =>
    getEmptyStartingSlots(item).map(slot => ({
      name:`Empty ${displayPosition(slot.slot)} slot`,
      reasons:["EMPTY SLOT"],
      gameTime:"Review eligible roster options",
      leagues:[{
        id:String(item.league.league_id),
        name:item.league.name || "Unnamed league",
        teamRecord:globalThis.NFL_PlayerExposure.teamRecord(item.league,item.myRoster,item.rosters),
        ...leaguePriorityData(item)
      }]
    }))
  );

  const high =
    [...groups.high.values()].sort(sort);

  const questionable =
    [...groups.questionable.values()].sort(sort);

  const locked =
    [...groups.locked.values()].sort(sort);

  const unverified =
    [...groups.unverified.values()].sort(sort);

  const count = list =>
    list.reduce(
      (sum,p) => sum+p.leagues.length,0
    );

  const ready =
    !!playerDatabase && currentDataReady;

  text(
    "highPriorityCount",
    ready
      ? count(high) + emptySlotAlerts.length
      : "—"
  );

  text(
    "highPriorityPlayers",
    ready ? high.length : "—"
  );

  text(
    "questionableCount",
    ready ? count(questionable) : "—"
  );

  text(
    "questionablePlayers",
    ready ? questionable.length : "—"
  );

  for (const [id,value] of [["highPrioritySummary",count(high) + emptySlotAlerts.length],["questionableSummary",count(questionable)]]) {
    $(id)?.classList.toggle("alert-summary-zero",ready && value === 0);
  }
  text("highPriorityLeagues", ready ? groupAlertsByLeague([...emptySlotAlerts,...high]).length : "—");
  text("questionableLeagues", ready ? groupAlertsByLeague(questionable).length : "—");

  renderAlertRows(
    $("highPriorityList"),
    [...emptySlotAlerts,...high]
  );

  // New: render the orange Questionable details
  // using the same structure as high-priority alerts.
  renderAlertRows(
    $("questionableList"),questionable
  );

  renderAlertRows(
    $("lockedList"),locked
  );

  renderAlertRows(
    $("unverifiedList"),unverified
  );

  text(
    "lockedSummary",
    `Locked / Completed — ${count(locked)} lineups`
  );

  text(
    "unverifiedSummary",
    `Unverified — ${count(unverified)} lineups`
  );

  text(
    "alertStatus",
    currentDataReady
      ? `Week ${currentNFLWeek} · Current starting lineups. ` +
        "Unverified bye schedules are not treated as confirmed."
      : "Current-week alert classification is unavailable."
  );

  renderSuggestions(lineupItems);
  renderMondayNightMiracles();
// Update Auto-Subs section
  renderAutoSubs();

  playersAlerted = new Set([
    ...groups.high.keys(),
    ...groups.questionable.keys(),
    ...groups.locked.keys(),
    ...groups.unverified.keys()
  ]);
  renderPlayers();

// Load Monday matchups separately from dashboard rendering.
void loadMondayNightMiracles();
}


// ----------------------------------
// EVENT LISTENERS
// ----------------------------------

for (let week=1;week<=18;week++) {
  const option = document.createElement("option");

  option.value = String(week);
  option.textContent = `Week ${week}`;

  $("gameWeek").appendChild(option);
}


$("gameWeek").selectedIndex = -1;


$("loadButton").addEventListener(
  "click",loadLeagues
);

function setRosterMode(mode) {
  rosterMode = mode;
  const current = mode === "current";

  $("modeCurrent").classList.toggle(
    "active",current
  );

  $("modeWeekly").classList.toggle(
    "active",!current
  );

  $("modeCurrent").setAttribute(
    "aria-pressed",String(current)
  );

  $("modeWeekly").setAttribute(
    "aria-pressed",String(!current)
  );

  renderDashboard();
}

$("modeCurrent").addEventListener(
  "click",
  () => setRosterMode("current")
);

$("modeWeekly").addEventListener(
  "click",
  () => setRosterMode("weekly")
);


$("gameWeek").addEventListener("change",() => {
  manualWeekSelection = true;

  weeklyData = new Map();

  scoreWeek = null;
  selectedSchedule = new Map();
  selectedScheduleWeek = null;

  if (loadedUsername) {
    refreshHistoricalData();
  } else {
    const version = ++historyVersion;
    loadSelectedSchedule(version);
  }

  renderDashboard();
});



$("returnToCurrentWeek")?.addEventListener(
  "click", async () => {
    const button = $("returnToCurrentWeek");

    if (button?.disabled) return;

    if (button) button.disabled = true;

    try {
      await refreshCurrentWeek();

      const resolvedWeek = resolveDefaultNFLWeek(
        currentNFLWeek,
        currentSchedule
      );

      if (resolvedWeek === null) return;

      manualWeekSelection = false;

      syncDefaultNFLWeek({
        allowBackward: true
      });

      if (!hasSelectedNFLWeek()) return;

      if (loadedUsername) {
        await refreshHistoricalData();
      } else {
        const version = ++historyVersion;
        await loadSelectedSchedule(version);
      }

    } finally {
      renderNFLWeekSelection();
    }
  }
);


$("refreshSchedule").addEventListener(
  "click", async () => {
    const previousWeek = $("gameWeek").value;

    await refreshCurrentWeek();

    if (!hasSelectedNFLWeek()) return;

    const nextWeek = $("gameWeek").value;

    if (
      loadedUsername &&
      (
        previousWeek !== nextWeek ||
        scoreWeek !== Number(nextWeek) ||
        $("refreshScores").disabled
      )
    ) {
      await refreshHistoricalData();
    } else {
      const version = ++historyVersion;
      await loadSelectedSchedule(version);
    }
  }
);



$("refreshScores").addEventListener("click", () => {
  if (loadedUsername) {
    const version = ++historyVersion;
    loadScores(version);
  }
});

// Monday Night Miracles - Availability controls

const mondaySection = $("mondayMiraclesSection");

mondaySection?.querySelector("summary")?.addEventListener(
  "click",
  event => {
    if (!syncMondayMiraclesAvailability()) {
      event.preventDefault();
    }
  }
);

mondaySection?.addEventListener(
  "toggle",
  () => {
    if (
      mondaySection.open &&
      !syncMondayMiraclesAvailability()
    ) {
      mondaySection.open = false;
    } else if (mondaySection.open) {
      void loadMondayNightMiracles();
    }
  }
);

let previousMondayAvailability =
  syncMondayMiraclesAvailability();

function checkMondayMiraclesAvailability() {
  const available = syncMondayMiraclesAvailability();

  if (available === previousMondayAvailability) {
    return;
  }

  previousMondayAvailability = available;

  if (!available) {
    ++mondayMiraclesRequest;
    mondayMiraclesLoading = false;
    mondayMiraclesData = [];
    mondayMiraclesUnavailable = new Set();
    mondayLatestSchedule = null;
    mondayMiraclesPartial = false;
    mondayMiraclesLoadedWeek = null;
    mondayMiraclesLoadedAccount = null;
    mondayMiraclesLastRefreshed = null;
    mondayMiraclesError = "";

    $("mondayMiraclesPlayers")?.replaceChildren();
    $("mondayMiraclesMatchups")?.replaceChildren();
    $("mondayMiraclesNeedle")?.replaceChildren();
    $("mondayMiraclesLongShotsList")?.replaceChildren();

    text(
      "mondayMiraclesLastRefreshed",
      "Not refreshed yet."
    );

    return;
  }

  renderMondayNightMiracles();
  void loadMondayNightMiracles();
}

setInterval(
  checkMondayMiraclesAvailability,
  60 * 1000
);

document.addEventListener(
  "visibilitychange",
  () => {
    if (!document.hidden) {
      checkMondayMiraclesAvailability();
    }
  }
);

// Monday Night Miracles - Manual refresh
$("refreshMondayMiracles")?.addEventListener(
  "click",
  refreshMondayMiraclesManually
);

initLeagueFilterTiles();

for (const input of document.querySelectorAll(
  "#excludeEmptyLeagues"
)) {
  input.addEventListener(
    "change",renderDashboard
  );
}

for (const tile of document.querySelectorAll(
  "#playoffFilters [data-status]"
)) {
  const status = tile.dataset.status;
  tile.setAttribute("aria-pressed",String(playoffFilter?.[status] !== false));
  tile.addEventListener("click", () => {
    if (!playoffFilter) return;
    playoffFilter = {...playoffFilter,[status]:playoffFilter[status] === false};
    savePlayoffFilter();
    renderDashboard();
  });
}

for (const tab of PLAYOFF_TABS) {
  $(`playoffTab_${tab}`)?.addEventListener("click",() => selectPlayoffTab(tab));
}
$("playoffTabs")?.addEventListener("keydown",event => {
  const step = {ArrowRight:1,ArrowLeft:-1}[event.key];
  const edge = {Home:0,End:PLAYOFF_TABS.length - 1}[event.key];
  if (step == null && edge == null) return;
  event.preventDefault();
  const index = PLAYOFF_TABS.indexOf(playoffHubTab);
  const next = edge ?? (index + step + PLAYOFF_TABS.length) % PLAYOFF_TABS.length;
  selectPlayoffTab(PLAYOFF_TABS[next],true);
});
$("playoffStandingsSection")?.addEventListener("toggle",maybeLoadPlayoffHub);
for (const id of ["refreshPlayoffPlayers","refreshPlayoffMatchups"]) {
  $(id)?.addEventListener("click",() => loadPlayoffHub(true));
}
renderPlayoffHub();

// PLAYERS.1 — Players tab controls
const PLAYERS_VIEW_EVENTS = {shares:"open_exposure",season:"open_player_rankings",market:"open_market_values",week:"open_player_week",trade:"open_trade_calculator"};
function changePlayers(change) {
  change();
  Object.assign(playersState,CLOSED_PLAYER,{shown:PLAYERS_PAGE});
  renderPlayers();
}
for (const button of document.querySelectorAll("[data-players-view]")) {
  button.addEventListener("click",() => {
    const view = button.dataset.playersView;
    if (view !== playersPrefs.view) trackEvent(PLAYERS_VIEW_EVENTS[view]);
    changePlayers(() => setPlayersPrefs({view}));
  });
}
for (const button of document.querySelectorAll("[data-players-position]")) {
  button.addEventListener("click",() => {
    const position = button.dataset.playersPosition;
    trackEvent("filter_players",{filter_type:"position",position,enabled:true});
    // Picks exist only in the market.
    changePlayers(() => setPlayersPrefs(position === "PICK" ? {position,view:"market"} : {position}));
  });
}
for (const button of document.querySelectorAll("[data-players-scope]")) {
  button.addEventListener("click",() => changePlayers(() =>
    setPlayersPrefs({scope:{...playersPrefs.scope,[playersPrefs.view]:button.dataset.playersScope}})));
}
for (const button of document.querySelectorAll("[data-players-sort]")) {
  button.addEventListener("click",() => changePlayers(() =>
    setPlayersPrefs({sort:{...playersPrefs.sort,[playersPrefs.view]:button.dataset.playersSort}})));
}
for (const button of document.querySelectorAll("[data-players-only]")) {
  button.addEventListener("click",() => {
    const key = button.dataset.playersOnly, enabled = button.getAttribute("aria-pressed") !== "true";
    trackEvent("filter_players",{filter_type:key,enabled});
    changePlayers(() => {
      if (key === "trades") setPlayersPrefs({trades:enabled});
      else playersState.only = {...playersState.only,[key]:enabled};
    });
  });
}
for (const button of document.querySelectorAll("[data-market-view]")) {
  button.addEventListener("click",() => changePlayers(() => saveChoice(MARKET_VIEW_KEY,button.dataset.marketView)));
}
for (const button of document.querySelectorAll("[data-market-period]")) {
  button.addEventListener("click",() => changePlayers(() => saveChoice(MARKET_PERIOD_KEY,button.dataset.marketPeriod)));
}
$("playerSearch")?.addEventListener("input",event =>
  changePlayers(() => { playersState.query = event.target.value.trim(); }));
$("clearPlayerSearch")?.addEventListener("click",() => {
  const search = $("playerSearch");
  search.value = "";
  search.dispatchEvent(new Event("input",{bubbles:true}));
  search.focus();
});
$("playersRetry")?.addEventListener("click",() => {
  if (playersPrefs.view === "market") marketFiles.values.status = "";
  for (const [season,entry] of rankingsSeasons) if (entry.status === "failed") rankingsSeasons.delete(season);
  if (rankingsDraft.status === "failed") rankingsDraft.status = "";
  renderPlayers();
});
for (const id of ["playersOptions","playersSortButton"]) {
  $(id)?.addEventListener("click",() => $("playersSheet").showModal());
}
$("playersSheet")?.addEventListener("click",event => {
  // The dialog itself is only hit outside its card.
  if (event.target === $("playersSheet") || event.target.closest("[data-players-done]")) $("playersSheet").close();
});
// nav.js announces the tab on screen: its files load on the first visit.
document.addEventListener("scc:tab",event => {
  if (event.detail !== "players") return;
  trackEvent(PLAYERS_VIEW_EVENTS[playersPrefs.view]);
  renderPlayers();
});
renderPlayers();

// =========================================
// Dashboard Section Tracking
// =========================================

const trackedSections = {
  portfolioSection: "open_portfolio",
  suggestionsSection: "open_suggestions"
};

for (const [id, eventName] of Object.entries(
  trackedSections
)) {
  const section = document.getElementById(id);

  if (!section) continue;

  section.addEventListener("toggle", () => {
    // Only track opening, not closing
    if (section.open) {
      trackEvent(eventName);
    }
  });
}


restoreUsername();

async function initializeNFLWeek() {
  await refreshCurrentWeek();

  if (!hasSelectedNFLWeek()) return;

  if (loadedUsername) {
    await refreshHistoricalData();
  } else {
    const version = ++historyVersion;
    await loadSelectedSchedule(version);
  }
}

initializeNFLWeek();

// ----------------------------------
// AUTOMATIC NFL WEEK ROLLOVER MONITOR
// ----------------------------------


const NFL_WEEK_CHECK_INTERVAL = 5 * 60 * 1000;
const NFL_WEEK_CHECK_COOLDOWN = 60 * 1000;

// SCHEDULE-RECOVERY.1: when the schedule or projections did not load, look again
// every 30 seconds for the first five minutes, then at the normal pace.
const CURRENT_DATA_RETRY_INTERVAL = 30 * 1000;
const CURRENT_DATA_QUICK_RETRIES = 10;

let nflWeekCheckInProgress = false;
let nflWeekLastCheckAt = null;
let currentDataRetries = 0;

// The error is set only once a load has finished without usable data.
function currentDataFailed() {
  return !currentDataReady && Boolean(currentDataError);
}




async function checkNFLWeekRollover({ skipCooldown = false } = {}) {
  const now = Date.now();

  if (
    document.hidden ||
    nflWeekCheckInProgress ||
    (
      !skipCooldown &&
      nflWeekLastCheckAt !== null &&
      now - nflWeekLastCheckAt <
        NFL_WEEK_CHECK_COOLDOWN
    )
  ) {
    return false;
  }

  nflWeekCheckInProgress = true;
  nflWeekLastCheckAt = now;


  const request = currentVersion;
  const history = historyVersion;

  try {
    const clock = globalThis.SCCSeasonClock.read(await loadNFLState());

    if (!clock) return false;

    // Another season: refreshCurrentWeek starts again with it.
    if (String(clock.season) !== SEASON) {
      await refreshCurrentWeek();
      return false;
    }

    const week = clock.week;
    const schedule = await fetchSchedule(week);

    if (
      request !== currentVersion ||
      history !== historyVersion ||
      document.hidden
    ) {
      return false;
    }

    const resolvedWeek = resolveDefaultNFLWeek(
      week,
      schedule
    );

    const previousWeek = Number(
      $("gameWeek").value
    );

    const reportingChanged =
      week !== currentNFLWeek || clock.phase !== seasonClock?.phase;

    const selectionChanged =
      !manualWeekSelection &&
      resolvedWeek !== null &&
      (
        !hasSelectedNFLWeek() ||
        resolvedWeek > previousWeek
      );

    const needsCurrentData =
      !currentDataReady;

    if (
      !reportingChanged &&
      !selectionChanged &&
      !needsCurrentData
    ) {
      return false;
    }

    await refreshCurrentWeek();

    // Manual selection protects historical data,
    // not current-week intelligence.
    if (
      manualWeekSelection ||
      history !== historyVersion ||
      !hasSelectedNFLWeek()
    ) {
      return false;
    }

    const nextWeek = Number(
      $("gameWeek").value
    );

    if (nextWeek === previousWeek) {
      // The week's own schedule usually failed together with the current one.
      if (needsCurrentData && currentDataReady && selectedScheduleWeek === null) {
        await loadSelectedSchedule(historyVersion);
      }
      return false;
    }

    if (loadedUsername) {
      await refreshHistoricalData();
    } else {
      const version = ++historyVersion;
      await loadSelectedSchedule(version);
    }

    return true;

  } catch (error) {
    console.warn(
      "NFL week rollover check:",
      error.message
    );

    return false;

  } finally {
    nflWeekCheckInProgress = false;
  }
}


async function checkNFLWeekAndPracticeReports() {
  void refreshPlayerStatus();
  await checkNFLWeekRollover();
  await refreshPracticeReports();
}

setInterval(
  checkNFLWeekAndPracticeReports,
  NFL_WEEK_CHECK_INTERVAL
);

async function retryCurrentData() {
  if (currentDataReady) currentDataRetries = 0;
  if (!currentDataFailed() || document.hidden || nflWeekCheckInProgress ||
      currentDataRetries >= CURRENT_DATA_QUICK_RETRIES) return;
  currentDataRetries++;
  await checkNFLWeekRollover({ skipCooldown:true });
}

setInterval(retryCurrentData, CURRENT_DATA_RETRY_INTERVAL);

document.addEventListener(
  "visibilitychange",
  () => {
    if (!document.hidden) {
      void checkNFLWeekAndPracticeReports();
    }
  }
);


// Refresh the focused views at local-day boundaries and as deadline games lock.
function deadlineWindowSignature() {
  return deadlineSlateKeys().map(key => `${key}:${deadlineSectionVisible(key)}`).join("|");
}
function refreshThursdaySuggestionWindow() {
  if (!loadedUsername) return;
  const windowSignature = deadlineWindowSignature();
  const inWindow = windowSignature.includes(":true");
  const kickoffSignature = [...currentSchedule.values()].map(game =>
    `${game.date}:${Date.now() >= Date.parse(game.date)}`
  ).join("|");
  if (windowSignature !== lastThursdayWindow || (inWindow && kickoffSignature !== lastThursdayKickoffs)) {
    renderSuggestions(selectedLeagues().filter(lineupOpen));
  }
  lastThursdayKickoffs = kickoffSignature;
  lastThursdayWindow = windowSignature;
}
let lastThursdayWindow = deadlineWindowSignature();
let lastThursdayKickoffs = "";
setInterval(refreshThursdaySuggestionWindow, 60 * 1000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refreshThursdaySuggestionWindow();
});
