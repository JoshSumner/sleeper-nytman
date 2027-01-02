"use strict";

// Retakes every picture in the help guides (help/images/) from the running app.
//
//   python3 -m http.server 8000        (in another terminal)
//   node capture_help_images.js <sleeper username> [names of pictures]
//
// Usernames and team names are replaced by made-up ones before the page sees
// them. League and player names are real. A picture whose section is empty today
// (no Saturday games, no alerts) is skipped and the old one stays: name it after
// the username on a day that has it.

const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("@playwright/test");

const [username, ...only] = process.argv.slice(2);
const site = process.env.HELP_SITE || "http://localhost:8000/";
const folder = path.join(__dirname, "help", "images");
const PEOPLE = ["Alex", "Sam", "Jordan", "Casey", "Riley", "Morgan", "Taylor", "Jamie", "Drew", "Quinn", "Avery", "Reese"];

const people = new Map();
function hideNames(value) {
  if (Array.isArray(value)) return value.map(hideNames);
  if (!value || typeof value !== "object") return value;
  const copy = Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, hideNames(entry)]));
  if (copy.user_id && ("display_name" in copy || "username" in copy)) {
    if (!people.has(copy.user_id)) people.set(copy.user_id, people.size);
    const n = people.get(copy.user_id), name = `${PEOPLE[n % PEOPLE.length]}${n < PEOPLE.length ? "" : Math.floor(n / PEOPLE.length) + 1}`;
    Object.assign(copy, { display_name: name, username: name.toLowerCase(), avatar: null, metadata: {} });
  }
  return copy;
}

// A closed league with two kinds of suggestion says more than one with a single dot.
async function card(page, section) {
  const cards = page.locator(`#${section} details.league-card`), mixed = cards.filter({ has: page.locator(".league-action-dot.green") }).filter({ has: page.locator(".league-action-dot.orange, .league-action-dot.purple") });
  return (await mixed.count() ? mixed : cards).first();
}
const tab = (page, name) => page.locator(`#tabbtn-${name}`).click();
async function open(page, section) {
  const box = page.locator(`#${section}`);
  await box.evaluate(el => { const desk = el.parentElement.closest("details"); if (desk) desk.open = true; });
  if (!await box.isVisible()) return false;
  if (!await box.evaluate(el => el.open)) await box.locator("summary").first().click();
  return true;
}
const ready = async (target, timeout = 30000) => { await target.waitFor({ timeout }); await target.page().waitForTimeout(700); return target; };
const unfold = async button => { await ready(button); if (await button.getAttribute("aria-expanded") !== "true") await button.click(); };
const view = async (page, name) => { await tab(page, "players"); await page.locator(`[data-players-view=${name}]`).click(); };
async function openTeam(page) {
  await tab(page, "teams");
  await open(page, "portfolioSection");
  await unfold(page.locator("button.portfolio-standing-toggle:has(.league-type-dynasty)").first());
}
async function openChopped(page, part) {
  await tab(page, "teams");
  await open(page, "choppedSection");
  const league = page.locator("#choppedBody [data-chopped-league]").first();
  await unfold(league.locator(".suggest-toggle"));
  await ready(league.locator(".chopped-parts"));
  await league.locator(".chopped-parts button", { hasText: part }).click();
  await ready(league.locator(".chopped-bids, .chopped-chart").first());
  return league;
}
// A leaguemate with a trade of one player for another that changes depth, without a remark below it.
async function simpleTrade(page) {
  const toggles = page.locator("#tradeSuggestionsBody .suggest-toggle");
  await ready(toggles.first());
  for (let i = 0; i < await toggles.count(); i += 1) {
    await unfold(toggles.nth(i));
    await page.waitForTimeout(1500);
    const found = await page.evaluate(() => [...document.querySelectorAll("#tradeSuggestionsBody .partner-list > li")].findIndex(row => {
      const idea = row.querySelector(".partner-idea"), pieces = [...idea?.querySelectorAll(".partner-piece") || []];
      return pieces.length === 2 && !/\d{4}/.test(pieces.map(piece => piece.textContent).join()) && /→/.test(idea.querySelector(".trade-depth")?.textContent)
        && idea.querySelectorAll("p").length === 5 && !idea.querySelector(".partner-hurt");
    }));
    if (found >= 0) return page.locator("#tradeSuggestionsBody .partner-list > li").nth(found);
  }
  return false;
}
// A trade of several players that got better, with a top 3 finish. The first reading of all leagues takes minutes.
async function openRecordTrade(page) {
  await tab(page, "teams");
  await open(page, "tradeRecordSection");
  await page.waitForFunction(() => recordState.status === "ready", null, { timeout: 300000 });
  const found = page.locator("#tradeRecordBody [data-trade]").filter({ has: page.locator(".record-names b") }).filter({ has: page.locator(".record-head > .is-up") })
    .filter({ has: page.locator(".record-names strong", { hasText: "," }) }), more = page.locator('[data-focus="record-more"]');
  while (!await found.count() && await more.count()) await more.click();
  return found.first();
}
// A suggestion with this tag, inside an opened league card.
async function suggestion(page, section, tag) {
  if (!await open(page, section)) return null;
  for (const league of await page.locator(`#${section} details.league-card`).all()) {
    const found = league.locator(".suggestion").filter({ has: page.locator(".tag", { hasText: new RegExp(`^${tag}$`, "i") }) }).first();
    if (!await found.count()) continue;
    if (!await league.evaluate(el => el.open)) await league.locator("summary").first().click();
    return found;
  }
  return null;
}

// name -> what to photograph; null when there is nothing to show today.
const PICTURES = {
  "alerts-count": async page => { await tab(page, "lineups"); return page.locator("#lineupAlertsSection > summary"); },
  "alerts-player": async page => { await tab(page, "lineups"); await open(page, "lineupAlertsSection"); return page.locator("#highPriorityList > *, #questionableList > *").first(); },
  "suggestions-league": async page => { await tab(page, "lineups"); return await open(page, "suggestionsSection") && card(page, "suggestionsSection"); },
  "suggestions-colors": async page => { await tab(page, "lineups"); return await open(page, "suggestionsSection") && page.locator("#suggestionsSection").getByText("Starting lineup suggestions", { exact: true }).first().locator("xpath=.."); },
  "suggestions-move": async page => { await tab(page, "lineups"); return suggestion(page, "suggestionsSection", "points"); },
  "day-header": async page => { await tab(page, "lineups"); return page.locator("#thursdaySuggestionsSection, #fridaySuggestionsSection, #saturdaySuggestionsSection").filter({ visible: true }).first().locator("summary").first(); },
  "day-flex": async page => { await tab(page, "lineups"); return await suggestion(page, "saturdaySuggestionsSection", "flex") || await suggestion(page, "fridaySuggestionsSection", "flex") || suggestion(page, "thursdaySuggestionsSection", "flex"); },
  "autosubs-card": async page => { await tab(page, "lineups"); return await open(page, "autoSubsSection") && page.locator("#autoSubsSection .auto-sub-suggestion").first(); },
  "gameday-days": async page => { await tab(page, "live"); await open(page, "gamedaySection"); return page.locator("#gamedayStrip"); },
  "gameday-game": async page => { await tab(page, "live"); await open(page, "gamedaySection"); return page.locator("#gamedaySection .gameday-game summary").first(); },
  "playoffs-team": async page => { await tab(page, "live"); await open(page, "playoffStandingsSection"); return page.locator("#playoffStandingsList .playoff-row").first(); },
  "miracles-card": async page => { await tab(page, "live"); return await open(page, "mondayMiraclesSection") && page.locator("#mondayMiraclesSection .monday-matchup-card").first(); },
  "trades-league": async page => { await tab(page, "teams"); await open(page, "tradeSuggestionsSection"); return ready(page.locator("#tradeSuggestionsBody .suggest-toggle").first()); },
  "trades-idea": async page => { await tab(page, "teams"); await open(page, "tradeSuggestionsSection"); return simpleTrade(page); },
  "calculator-verdict": async page => { await tab(page, "teams"); await open(page, "tradeSuggestionsSection"); await unfold(page.locator("#tradeSuggestionsBody .suggest-toggle").first()); await page.getByRole("button", { name: "Open in calculator" }).first().click(); return ready(page.locator("#tradeView .trade-box").filter({ has: page.locator(".trade-gauge") })); },
  "calculator-answer": async page => {
    const answer = page.locator("#tradeView .trade-answer"), leagues = page.locator("#tradeSuggestionsBody .suggest-toggle");
    // An idea of Trade Suggestions without its last piece makes an offer that is too low.
    for (let i = 0; i < 12; i++) {
      await tab(page, "teams"); await open(page, "tradeSuggestionsSection");
      if (i >= await leagues.count()) break;
      await unfold(leagues.nth(i));
      const ideas = leagues.nth(i).locator("xpath=ancestor::*[@data-suggest-league]").locator(".partner-idea").filter({ has: page.locator(".partner-pieces:nth-child(2) .partner-piece:nth-of-type(2)") });
      if (!await ideas.first().waitFor({ timeout: 6000 }).then(() => true, () => false)) continue;
      await ideas.first().getByRole("button", { name: "Open in calculator" }).click();
      await page.locator("#tradeView .trade-verdict").waitFor();
      await page.locator("#tradeView .trade-side").nth(1).locator(".trade-remove").last().click();
      await answer.locator("h3").waitFor();
      if (await answer.locator(".answer-counters li").count() > 1) break;
    }
    return answer;
  },
  "calculator-season": async page => {
    const box = page.locator("#tradeView .trade-season"), leagues = page.locator("#tradeSuggestionsBody .suggest-toggle");
    // A trade that changes something: the first idea of each league in turn.
    for (let i = 0; i < 12; i++) {
      await tab(page, "teams"); await open(page, "tradeSuggestionsSection");
      if (i >= await leagues.count()) break;
      await unfold(leagues.nth(i));
      const idea = leagues.nth(i).locator("xpath=ancestor::*[@data-suggest-league]").getByRole("button", { name: "Open in calculator" }).first();
      if (!await idea.waitFor({ timeout: 6000 }).then(() => true, () => false)) continue;
      await idea.click();
      if (!await box.evaluate(one => one.open)) await box.locator("summary").click();
      await box.locator("table").waitFor({ timeout: 20000 });
      if (await box.locator(".trade-up").count()) break;
    }
    return box;
  },
  "sell-player": async page => { await tab(page, "teams"); await open(page, "sellNowSection"); return ready(page.locator("#sellNowBody .suggest-toggle").first()); },
  "buy-player": async page => { await tab(page, "teams"); await open(page, "buyNowSection"); return ready(page.locator("#buyNowBody .suggest-toggle").first()); },
  // Only while leagues can trade and somebody is on injured reserve.
  "injury-player": async page => { await tab(page, "teams"); await open(page, "buyNowSection"); return ready(page.locator('#buyNowBody [data-target^="hurt:"] .suggest-toggle').first()); },
  "record-trade": async page => (await openRecordTrade(page)).locator(".record-head"),
  "record-flow": async page => { await openRecordTrade(page); return page.locator("#tradeRecordBody .record-flow"); },
  "record-grade": async page => { const id = await (await openRecordTrade(page)).getAttribute("data-trade"), trade = page.locator(`[data-trade="${id}"]`); await unfold(trade.locator(".record-head")); return trade.locator(".record-column").first(); },
  "record-seasons": async page => { await openRecordTrade(page); await page.locator("[data-focus=record-view-seasons]").click(); return page.locator("#tradeRecordBody .record-card").first(); },
  "record-works": async page => { await openRecordTrade(page); await page.locator("[data-focus=record-view-works]").click(); return page.locator("#tradeRecordBody .record-card").first(); },
  "teams-dots": async page => { await tab(page, "teams"); await ready(page.locator("#portfolioHealthTrack")); return page.locator("#portfolioSection > summary"); },
  "teams-row": async page => { await tab(page, "teams"); await open(page, "portfolioSection"); await ready(page.locator(".outlook-row-score .outlook-row-number").first()); return page.locator("button.portfolio-standing-toggle:has(.league-type-dynasty)").first(); },
  "outlook-positions": async page => { await openTeam(page); return ready(page.locator("#portfolioStandings .outlook-positions").first()); },
  "outlook-head": async page => { await openTeam(page); return ready(page.locator("#portfolioStandings .outlook-head").first()); },
  // While a league is on, or with HELP_SITE="http://localhost:8000/?season=chopped&week=3".
  "chopped-week": async page => { await tab(page, "teams"); await open(page, "choppedSection"); const row = page.locator("#choppedBody .suggest-toggle:has(.chopped-phase)"); return ready(row.first()); },
  "chopped-bid": async page => { const league = await openChopped(page, "Bids"); return league.locator(".chopped-bids > li:has(details)").first(); },
  "chopped-season": async page => { const league = await openChopped(page, "Season"); return league.locator(".chopped-chart"); },
  "trophy-year": async page => { await tab(page, "teams"); await open(page, "portfolioTrophyCase"); return ready(page.locator("#portfolioTrophyBody summary, #portfolioTrophyBody button").first(), 60000); },
  "picks-slot": async page => { await tab(page, "teams"); await open(page, "portfolioAllPicks"); const slots = page.locator("#portfolioAllPicksBody summary, #portfolioAllPicksBody button"); await ready(slots.first()); return slots.nth(1); },
  "players-views": async page => { await tab(page, "players"); return page.locator(".players-views"); },
  "players-season": async page => { await view(page, "season"); return ready(page.locator("#playersList .players-row").nth(1)); },
  "players-market": async page => { await view(page, "market"); return ready(page.locator("#playersList .market-row").nth(1)); },
  "week-data": async page => { await tab(page, "today"); await open(page, "weeklyFantasyDataSection"); return page.locator("#weeklyFantasyDataSection .weekly-data-group").first().locator(".field"); },
  // Last: the sheet covers the page.
  "filters-pill": async page => { await tab(page, "teams"); return page.locator("#filterPill"); },
  "filters-types": async page => { await page.locator("#filterPill").click(); return page.locator("#leagueTypeFilters"); },
  "filters-playoffs": async page => { if (!await page.locator("#filterSheet").isVisible()) await page.locator("#filterPill").click(); return page.locator("#playoffFilters"); }
};

async function main() {
  if (!username) throw new Error("Usage: node capture_help_images.js <sleeper username> [picture]");
  fs.mkdirSync(folder, { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 3000 }, deviceScaleFactor: 2, colorScheme: "dark", reducedMotion: "reduce" });
    await page.addInitScript(() => localStorage.setItem("scc.theme", "dark"));
    await page.route(/googletagmanager|google-analytics/, route => route.abort());
    await page.route(/api\.sleeper\.(app|com)/, async route => {
      try {
        const response = await route.fetch();
        if (/\/players\/nfl|\/stats\/|\/projections\//.test(route.request().url())) return await route.fulfill({ response });
        return await route.fulfill({ response, json: hideNames(await response.json()) });
      } catch { return route.abort().catch(() => {}); }
    });
    await page.goto(site);
    await page.locator("#sleeperUsername").fill(username);
    await page.locator("#loadButton").click();
    await page.waitForFunction(() => /^Loaded \d+ of/.test(document.querySelector("#status").textContent) && !document.querySelector("#loadButton").disabled, null, { timeout: 60000 });
    await page.waitForTimeout(2500);
    // Room around a suggestion, which has none of its own inside its card.
    await page.addStyleTag({ content: ".suggestion{padding:14px 16px!important}.partner-list>li{padding:14px 16px!important;border:0!important}#gamedayStrip,#playoffTabs,.players-views,.outlook-positions,.outlook-head,.portfolio-standing-toggle,#leagueTypeFilters,#playoffFilters,.playoff-row,.weekly-data-group .field,.record-body .record-column,.record-flow,.chopped-bids>li,.chopped-chart,#portfolioTrophyBody summary,#portfolioTrophyBody button,#portfolioAllPicksBody summary,#portfolioAllPicksBody button{padding:12px!important}.playoff-row,.portfolio-standing-toggle,.chopped-bids>li{border:0!important}" });
    for (const [name, find] of Object.entries(PICTURES)) {
      if (only.length && !only.includes(name)) continue;
      const target = await find(page).catch(() => null);
      if (!target || !await target.count() || !await target.isVisible()) { console.log(`skipped  ${name}: nothing to show today`); continue; }
      await page.waitForTimeout(300);
      const save = found => found.screenshot({ path: path.join(folder, `${name}.png`), timeout: 8000 });
      // A section may redraw during the first try.
      const saved = await save(target).catch(async () => save(await find(page))).then(() => true, () => false);
      console.log(saved ? `saved    ${name}` : `failed   ${name}: kept moving, try again`);
      if (!saved) process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
