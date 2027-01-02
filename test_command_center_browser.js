"use strict";

const { test, expect } = require("@playwright/test");

const base = "http://localhost:8000";

test("production package includes Monday Night Miracles help", () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const { preparePages } = require("./prepare_command_center_pages.js");
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "cc-pages-"));
  try {
    const destination = path.join(temporary, "site");
    const files = preparePages(__dirname, destination);
    expect(files).toContain("help/monday-night-miracles.html");
    // NAV.1 tab shell assets.
    expect(files).toEqual(expect.arrayContaining(["nav.css","nav.js","account.css","account.js","help/navigation.html","help_cards.js","help/index.html","help/lineups.html","help/games.html","help/trades.html","help/trade-record.html","help/teams.html","help/players.html","help/leagues.html","help/guide.css","help/guide.js","help/images/suggestions-move.png"]));
    // UX.1 assets.
    expect(files).toEqual(expect.arrayContaining(["ux_improvements.css","players_icon.js"]));
    // POLISH.1 assets.
    expect(files).toEqual(expect.arrayContaining(["ui_polish.css","exposure_sort.js"]));
    // RANKINGS.1 assets.
    expect(files).toEqual(expect.arrayContaining(["player_rankings.css","player_rankings.js"]));
    // PLAYERS.1 assets.
    expect(files).toEqual(expect.arrayContaining(["players_list.css","players_list.js"]));
    // CACHE.1: the same page, but for the marks of its files (test_saved_files.js).
    expect(fs.readFileSync(path.join(destination, "help/monday-night-miracles.html"), "utf8").replace(/\?v=[0-9a-f]{10}"/g, '"'))
      .toBe(fs.readFileSync(path.join(__dirname, "help/monday-night-miracles.html"), "utf8"));
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});

for (const width of [390, 1440]) {
  test(`expanded player card renders at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const snapshot = stagingSnapshot();
    snapshot.events.push({ ...snapshot.events[0], player: "Example Player Jr." });
    const diagnostics = await prepare(page, {
      exposureFixtures: true,
      players: { "123": { ...player, number: 18 } },
      getStagingSnapshot: () => snapshot,
      sleeperRoute: path => path.startsWith("/v1/stats/nfl/regular/") ? { "123": { pos_rank_ppr: 12, gp: 10, pts_ppr: 100 } } : undefined
    });
    await loadRecommendationDashboard(page);
    await page.locator("#tabbtn-players").click();
    const toggle = page.locator('.players-row[data-player-id="123"]');
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    const host = page.locator("#playerCard");
    await expect(host.locator(".exposure-profile")).toBeVisible();
    await expect(host.locator(".exposure-profile-number")).toHaveText("18");
    await expect(host.locator(".exposure-profile-logo")).toBeVisible();
    const photo = host.locator(".exposure-profile-photo");
    await expect(photo).toHaveAttribute("src", /^data:image\/png/);
    await expect.poll(() => photo.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    const alpha = await photo.evaluate(img => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return [ctx.getImageData(0, 0, 1, 1).data[3], ctx.getImageData(20, 20, 1, 1).data[3]];
    });
    expect(alpha).toEqual([0, 255]);
    const practice = host.locator(".exposure-practice");
    await expect(practice).toContainText("Ankle");
    await expect(practice.locator(".suggestion-practice-value").first()).toHaveText("LP");
    await practice.locator("summary").first().click();
    await expect(practice).toContainText("Example Player Jr.");
    const chart = host.locator(".price-points-svg"), bars = chart.locator(".points-bar");
    await expect(chart).toBeVisible();
    await expect(chart.locator(".points-bar:not(.points-projected) > title")).toHaveText([
      "Week 1: 10.0 PPR (actual)", "Week 2: 0.0 PPR (actual)", "Week 3: -2.0 PPR (actual)"
    ]);
    // Each game stands on a box with his finish; a projection has none.
    await expect(chart.locator(".week-box")).toHaveCount(3);
    await expect(chart.locator(".points-bar.points-projected.week-kind-0")).toHaveCount(0);
    await expect(chart.locator(".points-bar.points-projected > title").first()).toContainText("PPR (projected)");
    await expect(bars).toHaveCount(8);
    await expect(chart.locator(".points-value")).toHaveCount(8);
    // Without a season average from Sleeper, the chart works one out from the games.
    await expect(host.locator(".card-hero-points")).toHaveText("Season–No games");
    await expect(chart.locator(".points-average-name")).toHaveText("average 2.7");
    await toggle.click();
    await expect(host).toBeHidden();
    await toggle.click();
    await expect(host.locator(".exposure-profile")).toHaveCount(1);
    await expect(host.locator(".price-points")).toHaveCount(1);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("healthy player card omits empty practice section", async ({ page }) => {
  const snapshot = stagingSnapshot();
  snapshot.events = [];
  const diagnostics = await prepare(page, {
    exposureFixtures: true,
    players: { "123": { ...player, injury_status: null } },
    getStagingSnapshot: () => snapshot
  });
  await loadRecommendationDashboard(page);
  await page.evaluate(async () => {
    await getStagingPracticeSnapshot();
    const host = document.createElement("div");
    host.id = "healthy-exposure-test";
    document.body.appendChild(host);
    renderExposurePractice(host, { id: "123", name: "Example Player", team: "PHI", injury: "—" });
  });
  await expect(page.locator("#healthy-exposure-test .exposure-practice")).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

const fixedDate = "2026-12-03T15:00:00Z";

const player = {
  player_id: "123",
  full_name: "Example Player",
  position: "WR",
  team: "PHI",
  injury_status: "Questionable",
  fantasy_positions: ["WR"]
};

const league = {
  league_id: "100",
  name: "Browser Test League",
  roster_positions: ["WR", "BN"],
  scoring_settings: {
    pass_yd: 0.04, pass_td: 4, pass_int: -2,
    rec: 1, rec_yd: 0.1, rec_td: 6,
    rush_yd: 0.1, rush_td: 6, fum_lost: -2
  },
  settings: {
    type: 0,
    best_ball: 0,
    max_subs: 0,
    reserve_slots: 0,
    taxi_slots: 0
  }
};

const roster = {
  roster_id: 1,
  owner_id: "200",
  players: ["123"],
  starters: ["123"],
  reserve: [],
  taxi: [],
  settings: {
    wins: 8,
    losses: 4,
    ties: 0,
    fpts: 1200,
    ppts: 1400
  }
};

const { NFL_TEAMS } = require("./nfl_sleeper_schedule_validation.js");

function seasonSchedule(gameDateOverrides = {}) {
  const games = [];
  const byes = {
    5: NFL_TEAMS.filter(team => !["BAL","IND","LV","NYJ","DAL","ARI"].includes(team)).slice(0, 12),
    13: ["BAL","IND","LV","NYJ"],
    14: ["DAL","ARI"]
  };
  byes[6] = NFL_TEAMS.filter(team => ![...byes[5],...byes[13],...byes[14]].includes(team));
  for (let week = 1; week <= 18; week++) {
    const teams = NFL_TEAMS.filter(team => !(byes[week] || []).includes(team));
    const opponent = week === 14 ? "NYG" : "DAL";
    if (teams.includes("PHI") && teams.includes(opponent)) {
      teams.splice(teams.indexOf("PHI"),1);
      teams.splice(teams.indexOf(opponent),1);
      teams.unshift("PHI",opponent);
    }
    const date = new Date(Date.UTC(2026,8,13+(week-1)*7)).toISOString().slice(0,10);
    for (let i = 0; i < teams.length; i += 2) {
      const gameId = `2026-${week}-${i}`;

      games.push({
        game_id:gameId,
        week,
        home:teams[i],
        away:teams[i+1],
        date:gameDateOverrides[gameId] || date,
        status:"pre_game"
      });
    }
  }
  return games;
}

function weeklySchedule(week,gameDateOverrides = {}) {
  return seasonSchedule(gameDateOverrides).filter(game => game.week === week).map(game => {
    const kickoff = `${game.date}T18:00:00Z`;
    return {
      game_id:game.game_id,provider_id:`provider-${game.game_id}`,
      season:"2026",week,season_type:"regular",sport:"nfl",
      date:game.date,status:"pre_game",start_time:Date.parse(kickoff),
      metadata:{game_key:game.game_id,season:2026,week,season_type:1,
        home_team:game.home,away_team:game.away,day:game.date,date_time:kickoff,
        status:"scheduled",canceled:false,has_started:false,is_in_progress:false,is_over:false}
    };
  });
}

function stagingSnapshot(week = 13) {
  return {
    season: 2026,
    week,
    season_type: "REG",
    generated_at: fixedDate,
    staging_only: true,
    production_verified: 0,
    teams_without_games: [],
    team_calendars: {
      PHI: {
        game_id: "300",
        calendar_status: "EXPECTED",
        reports: [
          "2026-12-02",
          "2026-12-03",
          "2026-12-04"
        ].map(date => ({
          date,
          practice_report_expected: true,
          expected_by: date + "T21:00:00Z"
        }))
      }
    },
    events: [{
      player: "Example Player",
      sleeper_id: "123",
      team: "PHI",
      game_id: "300",
      identity_status: "MATCHED",
      production_eligible: false,
      calendar_status: "EXPECTED_DATE",
      practice_date: "2026-12-02",
      preservation_status: "REFRESHED",
      status: "LP",
      observations: [{
        season: 2026,
        week,
        season_type: "REG",
        team: "PHI",
        game_id: "300",
        practice_date: "2026-12-02",
        injury: "Ankle",
        estimated: false
      }]
    }]
  };
}

// On a second visit the remembered account loads by itself.
async function signIn(page) {
  if (!await page.locator("#accountForm").isVisible()) return;
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
}

async function prepare(page, options = {}) {
  const errors = [];
  const warnings = [];
  const unexpectedRequests = [];

  page.on("pageerror", error => {
    errors.push(error.message);
  });

  page.on("console", message => {
    if (message.type() === "warning") {
      warnings.push(message.text());
    }
  });

  if (options.simulatedClock) {
    await page.clock.install({
      time: new Date(fixedDate)
    });
  } else {
    await page.clock.setFixedTime(
      new Date(fixedDate)
    );
  }

  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;

    const json = data => route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "Access-Control-Allow-Origin": "*"
      },
      body: JSON.stringify(data)
    });

    // The Timberwolves card has its own suite (test_nba_wolves_next_game.js).
    // Here its daily snapshot is empty, so results do not depend on the date.
    if (path.endsWith("/wolves_next_game.json")) {
      return json({ schemaVersion: 2, generatedAt: null, games: [] });
    }
    if (options.icemanLogoFailure && url.hostname === "sleepercdn.com" && path === "/images/team_logos/nfl/chi.png") {
      return route.fulfill({ status: 404, body: "Logo unavailable" });
    }
    if (options.alertLogoFailure && url.hostname === "sleepercdn.com" && path === "/images/team_logos/nfl/phi.png") {
      return route.fulfill({status:404, body:"Logo unavailable"});
    }
    // UX.1: the Players tab picture loads the chosen player's headshot.
    if (url.hostname === "sleepercdn.com" && (options.exposureFixtures || options.icemanAccount || path.startsWith("/images/team_logos/nfl/") || path.startsWith("/content/nfl/players/"))) {
      return route.fulfill({
        status: 200,
        contentType: "image/png",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAACgAAAAoCAIAAAADnC86AAAATElEQVR4nGN8+PAhw0AApgGxddTiUYtHLR4WFrPgl7aNbibb6MNLa/HIjrygHrV41OJRi0ctHrV41OJRi0ctHrV41OJRi0ctHkIWAwC1zAX1SE9D9wAAAABJRU5ErkJggg==", "base64")
      });
    }

    if (url.hostname === "www.googletagmanager.com") {
      return route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: ""
      });
    }

    if (url.hostname === "api.sleeper.app" && typeof options.sleeperRoute === "function") {
      const routed = options.sleeperRoute(path);
      if (routed === "FAIL") {
        return route.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "Unavailable" });
      }
      if (routed !== undefined) return json(routed);
    }

    if (url.hostname === "api.sleeper.app") {
      if (path === "/v1/state/nfl") {
        return json({
          season: "2026",
          week:
            typeof options.getNFLWeek === "function"
              ? options.getNFLWeek()
              : 13,
          season_type: "regular"
        });
      }

      if (options.griddyAccount && /^\/v1\/user\/(nytman|weezul93|codeinedreamer|wheresbaldo69|skol33)$/i.test(path)) {
        return json(options.icemanLookupFailure ? null : { user_id: "200", username: path.split('/').pop() });
      }
      if (options.icemanAccount && path.toLowerCase() === "/v1/user/formrfrogtownr") {
        return json(options.icemanLookupFailure ? null : { user_id: "200", username: "formrfrogtownr" });
      }
      if (path === "/v1/user/browser-test") {
        return json({ user_id: "200" });
      }

      // GameDay looks up an opponent's username by owner ID.
      const owner = options.leagueUsers?.find(u => path === `/v1/user/${u.user_id}`);
      if (owner) return json({ user_id: owner.user_id, username: owner.display_name });

      if (path === "/v1/user/200/leagues/nfl/2026") {
        return json([options.league || league]);
      }

      // Nothing renewed yet, as Sleeper answers it.
      if (path === "/v1/user/200/leagues/nfl/2027") return json([]);

      // CHOPPED.1 asks for the leagues of past years on Teams.
      if (path === "/v1/user/200/leagues/nfl/2025") return json([]);

      if (path === "/v1/league/100/rosters") {
        if (options.icemanRosterFailure) return route.fulfill({ status: 503, body: "Unavailable" });
        return json(options.rosters || [options.roster || roster]);
      }

      if (path === "/v1/players/nfl") {
        return json(
          options.players || { "123": player }
        );
      }

      if (
        /^\/v1\/league\/100\/matchups\/(12|13|14)$/
          .test(path)
      ) {
        if (options.matchupRows) return json(options.matchupRows);
        return json([{
          roster_id: 1,
          matchup_id: 1,
          players: ["123"],
          starters: ["123"],
          players_points: { "123": 0 },
          points: 0
        }]);
      }

      const bracketMatch = path.match(/^\/v1\/league\/([^/]+)\/(winners|losers)_bracket$/);
      if (bracketMatch) {
        const failure = options.bracketFailure?.[bracketMatch[2]];
        if (failure) return route.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "Bracket unavailable" });
        return json(options.brackets?.[bracketMatch[2]] ?? null);
      }

      if (path === "/v1/league/100/users") {
        options.onLeagueUsersRequest?.();
        if (options.commissionerFailure) return route.fulfill({status:503, body:"Users unavailable"});
        return json(options.leagueUsers || []);
      }
    }

    if (url.hostname === "api.sleeper.com") {
      const history = path.match(/^\/(stats|projections)\/nfl\/player\/([^/]+)$/);
      if (history) {
        const answer = options.playerGames?.(history[1], history[2], url.searchParams.get("season")) ?? {};
        return answer === "fail" ? route.fulfill({ status: 503, body: "" }) : json(answer);
      }
      if (path.startsWith("/projections/nfl/")) {
        const requestedWeek = Number(
          path.split("/").pop()
        );

        const projections =
          options.projections || { "123":15 };

        return json(
          Object.entries(projections).map(
            ([id,points]) => {
              const projectedPlayer = options.players?.[id] || (id === "123" ? player : null);
              const position = String(projectedPlayer?.position || "WR").toUpperCase();
              const stats = {
                pts_ppr:points,
                pass_yd:0, pass_td:0, pass_int:0, pass_2pt:0, pass_int_td:0,
                rec:0, rec_yd:0, rec_td:0, rec_fd:0, rec_2pt:0,
                rush_yd:0, rush_td:0, rush_fd:0, rush_2pt:0, fum_lost:0
              };
              if (position === "QB") stats.pass_yd = points / 0.04;
              else if (position === "RB") stats.rush_yd = points / 0.1;
              else stats.rec = points;
              // Optional explicit projected stat line, to mirror real Sleeper
              // projections that omit rushing, first downs or incompletions.
              if (options.projectionStats?.[id]) {
                return {
                  player_id:id,
                  season:"2026",
                  week:requestedWeek,
                  category:"proj",
                  stats:{ pts_ppr:points, ...options.projectionStats[id] }
                };
              }
              return {
                player_id:id,
                season:"2026",
                week:requestedWeek,
                category:"proj",
                stats
              };
            }
          )
        );
      }

      if (path.startsWith("/stats/nfl/")) {
        if (options.seasonStats && path === "/stats/nfl/2026") {
          return json(options.seasonStats);
        }
        if (options.weekStats) {
          const rows = options.weekStats(Number(path.split("/").pop()));
          return rows ? json(rows) : route.fulfill({ status: 500, body: "" });
        }
        if (options.exposureFixtures) {
          const week = Number(path.split("/").pop());
          const points = { 1: 10, 2: 0, 3: -2 }[week];
          if (points !== undefined) {
            return json([{ player_id: "123", stats: { pts_ppr: points } }]);
          }
        }
        return json([]);
       }
    }

    if (url.hostname === "api.sleeper.app") {
      if (path === "/schedule/nfl/regular/2026") {
        return json(
          seasonSchedule(options.gameDateOverrides)
        );
      }

      if (path.startsWith("/scores/nfl/regular/2026/")) {
        const week = Number(path.split("/").pop());

        return json(
          typeof options.getWeeklySchedule === "function"
            ? options.getWeeklySchedule(week)
            : weeklySchedule(
                week,options.gameDateOverrides
              )
        );
      }
    }

    if (
      url.hostname === "localhost" ||
      url.hostname === "command-center.test"
    ) {
      if (path === "/nfl_injuries_staging.json") {
        const failure =
          typeof options.getStagingFailure === "function"
            ? options.getStagingFailure()
            : null;

        if (failure === "HTTP_503") {
          return route.fulfill({
            status: 503,
            contentType: "text/plain",
            body: "Service temporarily unavailable"
          });
        }

        if (failure === "MALFORMED_JSON") {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: '{"invalid":'
          });
        }

        if (options.missingSnapshot) {
          return route.fulfill({
            status: 404,
            body: "Snapshot unavailable"
          });
        }

        const snapshot =
          typeof options.getStagingSnapshot === "function"
            ? options.getStagingSnapshot()
            : stagingSnapshot(
                options.snapshotWeek ?? 13
              );

        if (
          typeof options.beforeStagingResponse ===
            "function"
        ) {
          await options.beforeStagingResponse(
            snapshot
          );
        }

        return json(snapshot);
      }

      if (path === "/nfl_injuries_combined.json") {
        const failure =
          typeof options.getProductionFailure === "function"
            ? options.getProductionFailure()
            : null;

        if (failure === "HTTP_503") {
          return route.fulfill({
            status: 503,
            contentType: "text/plain",
            body: "Service temporarily unavailable"
          });
        }

        if (failure === "MALFORMED_JSON") {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: '{"invalid":'
          });
        }

        return json(
          typeof options.getProductionSnapshot === "function"
            ? options.getProductionSnapshot()
            : {
                season: 2026,
                week: 13,
                season_type: "REG",
                generated_at: fixedDate,
                coverage: { total_players: 0 },
                teams: []
              }
        );
      }

      if (path === "/favicon.ico") {
        return route.fulfill({ status: 204 });
      }

      if (url.hostname === "command-center.test") {
        const response = await route.fetch({
          url: base + path + url.search
        });

        return route.fulfill({ response });
      }

      return route.continue();
    }

    unexpectedRequests.push(url.href);

    return route.abort();
  });

  return { errors, warnings, unexpectedRequests };
}
// Teams with the Trade Desk open: its tools are listed, none is open yet.
async function openTradeDesk(page) {
  await page.locator("#tabbtn-teams").click();
  await page.locator("#tradeDeskSection > summary").click();
}

// Beta Features open. The section is there only for the usernames that test them.
async function openBetaTools(page) {
  await page.locator("#tabbtn-teams").click();
  await expect(page.locator("#tradeDeskSection")).toBeVisible();
  const section = page.locator("#betaSection");
  if (await section.isVisible()) await section.locator("> summary").click();
}

async function loadRecommendationDashboard(page, week = 13) {
  await page.goto(base + "/?injuryPreview=1");

  await expect(
    page.locator("#currentWeekStatus")
  ).toContainText(`Current NFL week: ${week}`);

  await signIn(page);

  await expect(
    page.locator("#status")
  ).toContainText("Loaded 1 of 1 leagues");

  await expect(
    page.locator("#loadButton")
  ).toBeEnabled();
}

test("current-week league projections survive Sleeper account reset", async ({ page }) => {
  const diagnostics = await prepare(page, { projections: { "123": 15 } });
  await loadRecommendationDashboard(page);

  const before = await page.evaluate(() => {
    const item = selectedLeagues()[0];
    return {
      ready: currentDataReady,
      count: currentProjectionStats.size,
      score: projectedPoints("123", item)
    };
  });

  expect(before.ready).toBe(true);
  expect(before.count).toBeGreaterThan(0);
  expect(before.score).toBe(15);

  const after = await page.evaluate(() => {
    const item = selectedLeagues()[0];
    resetDashboard();
    return {
      ready: currentDataReady,
      count: currentProjectionStats.size,
      score: projectedPoints("123", item)
    };
  });

  expect(after.ready).toBe(true);
  expect(after.count).toBe(before.count);
  expect(after.score).toBe(before.score);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("Chopped practice league shows an axe instead of a place", async ({ page }) => {
  const diagnostics = await prepare(page, {
    league: {
      ...league,
      name: "Browser Guillotine League",
      settings: { ...league.settings, type: 3 }
    }
  });
  await loadRecommendationDashboard(page);
  await openLineupAlerts(page);
  const card = page.locator("#questionableList .practice-card").first();
  await expect(card.locator(".practice-league-place")).toHaveText("🪓");
  await expect(card.locator(".practice-league-place")).toHaveAttribute("aria-label", "Chopped league; place not applicable");
  await expect(card.locator(".alert-league-list")).not.toContainText(/\b\d+(st|nd|rd|th)\b/);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

// NAV.1: the Filters panel lives in a sheet opened from the header pill.
async function openFilterSheet(page) {
  if (await page.locator("#filterSheet").isHidden()) await page.locator("#filterPill").click();
  await expect(page.locator("#filterSheet")).toBeVisible();
}
async function closeFilterSheet(page) {
  if (await page.locator("#filterSheet").isVisible()) await page.locator("#filterSheetDone").click();
  await expect(page.locator("#filterSheet")).toBeHidden();
}

// UI-REDESIGN.1 filter tiles and Best Ball switch.
async function setLeagueTile(page, group, on) {
  const tile = page.locator(`#leagueTypeFilters [data-league-type="${group}"]`);
  await openFilterSheet(page);
  if ((await tile.getAttribute("aria-pressed")) !== String(on)) await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed",String(on));
  await closeFilterSheet(page);
}
async function setBestBall(page, on) {
  const toggle = page.locator("#bestBallToggle");
  await openFilterSheet(page);
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked",String(on));
  await expect(toggle).toHaveText(on ? "ON" : "OFF");
  await closeFilterSheet(page);
}

// UI-REDESIGN.1: Lineup Alerts is one collapsible section and each player or
// league card opens on demand. Tests open the section and every card.
async function expandAlertCards(page) {
  await page.evaluate(() => {
    for (const button of document.querySelectorAll('#lineupAlertsSection .alert-card-toggle[aria-expanded="false"]')) button.click();
  });
}
async function openLineupAlerts(page) {
  const section = page.locator("#lineupAlertsSection");
  if (!(await section.evaluate(el => el.open))) await section.locator(":scope > summary").click();
  await expandAlertCards(page);
}
async function switchAlertView(page, view) {
  const section = page.locator("#lineupAlertsSection");
  if (!(await section.evaluate(el => el.open))) await section.locator(":scope > summary").click();
  await page.locator(`[data-alert-view="${view}"]`).click();
  await expandAlertCards(page);
}

async function loadDashboard(page, url) {
  await page.goto(url);

  await expect(
    page.locator("#currentWeekStatus")
  ).toContainText("Current NFL week: 13");

  await signIn(page);

  await expect(
    page.locator("#status")
  ).toContainText("Loaded 1 of 1 leagues");

  await expect(
    page.locator("#loadButton")
  ).toBeEnabled();

  await expect(
    page.locator("#questionableCount")
  ).toHaveText("1");

  await openLineupAlerts(page);

  const card = page.locator(
    "#questionableList .practice-card"
  );

  await expect(card).toHaveCount(1);
  await expect(card).toBeVisible();

  await expect(
    card.locator(".practice-player-name .alert-player-name")
  ).toHaveText("Example Player");

  await expect(
    card.locator(".alert-league-list")
  ).toContainText("Browser Test League");

  await expect(
    card.locator(".practice-league-place")
  ).toHaveText("1st");

  await expect(
    card.locator(".practice-league-place")
  ).toHaveClass(/portfolio-rank-elite/);

  await expect(card.locator(".practice-lineup-count")).toHaveCount(0);

  await expect(
    card.locator(".practice-opponent")
  ).toHaveText("vs. DAL");

  await expect(
    card.locator(".practice-kickoff")
  ).toHaveText("Sun 12:00 PM");

  return card;
}

test("portfolio health follows existing league filters", async ({ page }) => {
  const diagnostics = await prepare(page);

  await page.goto(base);

  const indicator = page.locator(
    "#portfolioHealthIndicator"
  );

  const dots = indicator.locator(
    ".portfolio-health-dot"
  );

  await expect(indicator).toBeHidden();

  await loadDashboard(page, base);

  await expect(indicator).toBeVisible();
  await expect(dots).toHaveCount(1);

  await expect(dots.first())
    .toHaveClass(/portfolio-rank-elite/);

  await expect(
    indicator.locator(".portfolio-health-rank")
  ).toHaveCount(12);

  await expect(
    indicator.locator(".portfolio-health-rank")
      .first()
      .locator(".portfolio-health-dot")
  ).toHaveCount(1);

  await setLeagueTile(page,"redraft",false);

  await expect(indicator).toBeHidden();
  await expect(dots).toHaveCount(0);

  await setLeagueTile(page,"redraft",true);

  await expect(indicator).toBeVisible();
  await expect(dots).toHaveCount(1);

  await page.locator(
    "#portfolioSection > summary"
  ).click();

  await expect(
    page.locator("#portfolioSection")
  ).toHaveAttribute("open", "");

  await expect(indicator).toBeVisible();

  await page.locator(
    "#portfolioSection > summary"
  ).click();

  await expect(indicator).toBeVisible();

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("portfolio health groups valid ranks and clears stale dots", async ({ page }) => {
  await prepare(page);
  await page.goto(base);

  const indicator = page.locator(
    "#portfolioHealthIndicator"
  );

  const groups = indicator.locator(
    ".portfolio-health-rank"
  );

  const dots = indicator.locator(
    ".portfolio-health-dot"
  );

  await page.evaluate(() => {
    renderPortfolioHealth([
      {place:1},
      {place:6},
      {place:6},
      {place:6},
      {place:12},
      {place:14},
      {place:null},
      {place:undefined},
      {place:0},
      {place:-1},
      {place:2.5}
    ]);
  });

  await expect(indicator).toBeVisible();
  await expect(groups).toHaveCount(12);
  await expect(dots).toHaveCount(6);

  await expect(
    groups.nth(0).locator(".portfolio-health-dot")
  ).toHaveCount(1);

  await expect(
    groups.nth(5).locator(".portfolio-health-dot")
  ).toHaveCount(3);

  await expect(
    groups.nth(11).locator(".portfolio-health-dot")
  ).toHaveCount(2);

  await expect(
    groups.nth(5).locator(".portfolio-health-dot")
      .first()
  ).toHaveClass(/portfolio-rank-good/);

  await expect(
    groups.nth(11).locator(".portfolio-health-dot")
      .first()
  ).toHaveClass(/portfolio-rank-bottom/);

  await expect(indicator).toHaveAttribute(
    "aria-label",
    /6 ranked teams/
  );

  await page.evaluate(() => {
    renderPortfolioHealth([]);
  });

  await expect(indicator).toBeHidden();
  await expect(dots).toHaveCount(0);
});

for (const width of [320,390,430,1440]) {
  test(`portfolio health fits ${width}px with up to 100 leagues`, async ({ page }) => {
    await page.setViewportSize({
      width,
      height:900
    });

    await prepare(page);
    await page.goto(base);

    const indicator = page.locator(
      "#portfolioHealthIndicator"
    );

    const dots = indicator.locator(
      ".portfolio-health-dot"
    );

    for (const count of [1,10,40,100]) {
      await page.evaluate(count => {
        renderPortfolioHealth(
          Array.from(
            {length:count},
            (_,index) => ({
              place:(index % 12)+1
            })
          )
        );
      },count);

      await expect(indicator).toBeVisible();
      await expect(dots).toHaveCount(count);
      await expect(indicator.locator(".portfolio-health-label")).toHaveText(["1","2","3","4","5","6","7","8","9","10","11","12+"]);

      const layout = await indicator.evaluate(element => {
        const bounds = element.getBoundingClientRect();

        const rectangles = Array.from(
          element.querySelectorAll(".portfolio-health-dot"),
          dot => dot.getBoundingClientRect()
        );

        const contained = rectangles.every(rect =>
          rect.width > 0 &&
          rect.height > 0 &&
          rect.left >= bounds.left - 1 &&
          rect.right <= bounds.right + 1 &&
          rect.top >= bounds.top - 1 &&
          rect.bottom <= bounds.bottom + 1
        );

        const overlaps = rectangles.some((a,index) =>
          rectangles.slice(index+1).some(b =>
            a.left < b.right &&
            a.right > b.left &&
            a.top < b.bottom &&
            a.bottom > b.top
          )
        );

        return {contained,overlaps};
      });

      expect(layout.contained).toBe(true);
      expect(layout.overlaps).toBe(false);
    }
  });
}

test("portfolio health respects league exclusions and restores filtered ranks", async ({ page }) => {
  await prepare(page);
  await page.goto(base);

  await page.evaluate(() => {
    const makeLeague = (id,type,bestBall,empty) => {
      const myRoster = {
        roster_id:1,
        owner_id:"200",
        players:empty ? [] : ["123"],
        starters:empty ? [] : ["123"],
        settings:{
          wins:8,
          losses:4,
          ties:0,
          fpts:1200,
          ppts:1400
        }
      };

      return {
        league:{
          league_id:id,
          name:`Portfolio Test ${id}`,
          settings:{
            type,
            best_ball:bestBall
          }
        },
        myRoster,
        rosters:[myRoster],
        empty,
        failed:false
      };
    };

    leagueData = [
      makeLeague("101",0,0,false),
      makeLeague("102",2,1,false),
      makeLeague("103",1,0,true),
      makeLeague("104",3,0,false),
      makeLeague("105",2,0,false)
    ];
    // The Chopped section shows nothing before somebody signed in.
    loadedUsername = "browser-test";
  });

  const indicator = page.locator(
    "#portfolioHealthIndicator"
  );

  const dots = indicator.locator(
    ".portfolio-health-dot"
  );

  const render = async () => {
    await page.evaluate(() => {
      renderPortfolioStandings(selectedLeagues());
    });
  };

  // CHOPPED.1: the Chopped league (104) is in its own section, never here.
  const expectCount = async (count, choppedRows = 1) => {
    await expect(dots).toHaveCount(count);

    if (count === 0) {
      await expect(indicator).toBeHidden();
    } else {
      await expect(indicator).toBeVisible();
    }

    await expect(
      page.locator(
        "#portfolioStandings .portfolio-standing-name"
      )
    ).toHaveCount(count);
    expect(await page.evaluate(() => choppedRows().rows.length)).toBe(choppedRows);
  };

  const chopped = page.locator(
    '#leagueTypeFilters [data-league-type="chopped"]'
  );

  const empty = page.locator(
    "#excludeEmptyLeagues"
  );

  await render();
  await expectCount(3);

  await setLeagueTile(page,"chopped",false);
  await render();
  await expectCount(3,0);

  await setLeagueTile(page,"chopped",true);
  await render();
  await expectCount(3);

  // Best Ball OFF hides Best Ball leagues of any type.
  await setBestBall(page,false);
  await render();
  await expectCount(2);

  await setBestBall(page,true);
  await render();
  await expectCount(3);

  await openFilterSheet(page);
  await empty.uncheck();
  await closeFilterSheet(page);
  await render();
  await expectCount(4);

  await openFilterSheet(page);
  await empty.check();
  await closeFilterSheet(page);
  await render();
  await expectCount(3);

  await setLeagueTile(page,"dynasty",false);
  await render();
  await expectCount(1);

  await setLeagueTile(page,"dynasty",true);
  await render();
  await expectCount(3);

  // One Redraft / Keeper tile covers both types.
  for (const group of ["dynasty","redraft","other"]) {
    await setLeagueTile(page,group,false);
  }

  await expect(chopped).toHaveAttribute("aria-pressed","true");

  await render();
  await expectCount(0);

  for (const group of ["dynasty","redraft","other"]) {
    await setLeagueTile(page,group,true);
  }

  await render();
  await expectCount(3);
});

test("portfolio health clears when dashboard resets", async ({ page }) => {
  await prepare(page);
  await loadDashboard(page, base);

  const indicator = page.locator(
    "#portfolioHealthIndicator"
  );

  const dots = indicator.locator(
    ".portfolio-health-dot"
  );

  await expect(indicator).toBeVisible();
  await expect(dots).toHaveCount(1);

  await page.evaluate(() => {
    resetDashboard();
  });

  await expect(indicator).toBeHidden();
  await expect(dots).toHaveCount(0);

  await expect(
    page.locator("#portfolioRefreshTime")
  ).toHaveText("Not loaded yet");

  await expect(
    page.locator(
      "#portfolioStandings .portfolio-standing-name"
    )
  ).toHaveCount(0);
});

for (const width of [320,390,430,1440]) {
  test(`portfolio health handles 100 identical ranks at ${width}px`, async ({ page }) => {
    await page.setViewportSize({
      width,
      height:900
    });

    await prepare(page);
    await page.goto(base);

    const indicator = page.locator(
      "#portfolioHealthIndicator"
    );

    const groups = indicator.locator(
      ".portfolio-health-rank"
    );

    const dots = indicator.locator(
      ".portfolio-health-dot"
    );

    for (const place of [1,6,12,16]) {
      await page.evaluate(place => {
        renderPortfolioHealth(
          Array.from(
            {length:100},
            () => ({place})
          )
        );
      },place);

      await expect(indicator).toBeVisible();
      await expect(dots).toHaveCount(100);
      await expect(groups).toHaveCount(12);

      await expect(
        groups.nth(Math.min(place,12)-1)
          .locator(".portfolio-health-dot")
      ).toHaveCount(100);

      const layout = await indicator.evaluate(element => {
        const bounds = element.getBoundingClientRect();

        const rectangles = Array.from(
          element.querySelectorAll(".portfolio-health-dot"),
          dot => dot.getBoundingClientRect()
        );

        const contained = rectangles.every(rect =>
          rect.width > 0 &&
          rect.height > 0 &&
          rect.left >= bounds.left - 1 &&
          rect.right <= bounds.right + 1 &&
          rect.top >= bounds.top - 1 &&
          rect.bottom <= bounds.bottom + 1
        );

        const overlaps = rectangles.some((a,index) =>
          rectangles.slice(index+1).some(b =>
            a.left < b.right &&
            a.right > b.left &&
            a.top < b.bottom &&
            a.bottom > b.top
          )
        );

        const horizontalOverflow =
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth + 1;

        return {
          contained,
          overlaps,
          horizontalOverflow
        };
      });

      expect(layout.contained).toBe(true);
      expect(layout.overlaps).toBe(false);
      expect(layout.horizontalOverflow).toBe(false);
    }
  });
}

test("Monday Miracles does not request matchups outside Monday", async ({ page }) => {
  const diagnostics = await prepare(page);

  await loadRecommendationDashboard(page);

  const result = await page.evaluate(async () => {
    const before = mondayMiraclesRequest;

    await loadMondayNightMiracles(true);
    await refreshMondayMiraclesManually();

    return {
      available:isMondayMiraclesAvailable(),
      before,
      after:mondayMiraclesRequest,
      loading:mondayMiraclesLoading
    };
  });

  expect(result.available).toBe(false);
  expect(result.after).toBe(result.before);
  expect(result.loading).toBe(false);

  await expect(
    page.locator("#mondayMiraclesSection")
  ).toHaveClass(/monday-unavailable/);

  await expect(
    page.locator("#mondayMiraclesSectionSummary")
  ).toHaveText(
    "Not available until Monday morning"
  );

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("Monday Miracles distinguishes weeks without Monday NFL games", async ({ page }) => {
  const diagnostics = await prepare(page);

  await loadRecommendationDashboard(page);

  await page.clock.setFixedTime(
    new Date("2026-12-07T18:00:00Z")
  );

  const result = await page.evaluate(async () => {
    const before = mondayMiraclesRequest;

    renderMondayNightMiracles();

    await loadMondayNightMiracles(true);

    return {
      available:isMondayMiraclesAvailable(),
      scheduleVerified:hasVerifiedNFLSchedule(
        currentNFLWeek,currentSchedule
      ),
      hasMondayGames:hasMondayNFLGames(
        currentSchedule
      ),
      before,
      after:mondayMiraclesRequest
    };
  });

  expect(result.available).toBe(true);
  expect(result.scheduleVerified).toBe(true);
  expect(result.hasMondayGames).toBe(false);
  expect(result.after).toBe(result.before);

  const section = page.locator(
    "#mondayMiraclesSection"
  );

  await expect(section).not.toHaveClass(
    /monday-unavailable/
  );

  await expect(
    page.locator("#mondayMiraclesSectionSummary")
  ).toHaveText(
    "No Monday NFL games this week."
  );

  await section.locator(":scope > summary").click();

  await expect(
    page.locator("#mondayMiraclesStatus")
  ).toHaveText(
    "Monday Night Miracles has no games to analyze this week."
  );

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

// Monday Night Miracles availability regression tests

for (const scenario of [
  {
    label:"Sunday night before midnight Central",
    date:"2026-12-07T05:59:00Z",
    available:false
  },
  {
    label:"Monday midnight Central",
    date:"2026-12-07T06:00:00Z",
    available:true
  },
  {
    label:"Monday afternoon Central",
    date:"2026-12-07T20:00:00Z",
    available:true
  },
  {
    label:"Monday night before midnight Central",
    date:"2026-12-08T05:59:00Z",
    available:true
  },
  {
    label:"Tuesday midnight Central",
    date:"2026-12-08T06:00:00Z",
    available:true
  },
  {
    label:"Tuesday 6 AM Central",
    date:"2026-12-08T12:00:00Z",
    available:false
  },
  {
    label:"Monday midnight during daylight saving time",
    date:"2026-09-07T05:00:00Z",
    available:true
  },
  {
    label:"Sunday night during daylight saving time",
    date:"2026-09-07T04:59:00Z",
    available:false
  }
]) {
  test(
    `Monday Miracles availability: ${scenario.label}`,
    async ({ page }) => {
      await prepare(page);

      await page.clock.setFixedTime(
        new Date(scenario.date)
      );

      await page.goto(base);

      const section = page.locator(
        "#mondayMiraclesSection"
      );

      const summary = section.locator(
        ":scope > summary"
      );

      const description = page.locator(
        "#mondayMiraclesSectionSummary"
      );

      await expect(summary).toHaveAttribute(
        "aria-disabled",
        String(!scenario.available)
      );

      if (scenario.available) {
        await expect(section).not.toHaveClass(
          /monday-unavailable/
        );

        await expect(description).toHaveText(
          "Load leagues to check Monday matchups."
        );

        await summary.click();

        await expect(section).toHaveAttribute(
          "open",""
        );

      } else {
        await expect(section).toHaveClass(
          /monday-unavailable/
        );

        await expect(description).toHaveText(
          "Not available until Monday morning"
        );

        await summary.click();

        await expect(section).not.toHaveAttribute(
          "open",""
        );

        await summary.focus();
        await page.keyboard.press("Enter");

        await expect(section).not.toHaveAttribute(
          "open",""
        );
      }
    }
  );
}

test(
  "Monday Miracles follows overnight availability transitions",
  async ({ page }) => {
    await prepare(page,{
      simulatedClock:true
    });

    await page.clock.setFixedTime(
      new Date("2026-12-07T05:59:00Z")
    );

    await page.goto(base);

    const section = page.locator(
      "#mondayMiraclesSection"
    );

    const summary = section.locator(
      ":scope > summary"
    );

    const description = page.locator(
      "#mondayMiraclesSectionSummary"
    );

    await expect(section).toHaveClass(
      /monday-unavailable/
    );

    await page.clock.setFixedTime(
      new Date("2026-12-07T06:00:00Z")
    );

    await page.evaluate(() => {
      document.dispatchEvent(
        new Event("visibilitychange")
      );
    });

    await expect(section).not.toHaveClass(
      /monday-unavailable/
    );

    await expect(description).toHaveText(
      "Load leagues to check Monday matchups."
    );

    await summary.click();

    await expect(section).toHaveAttribute(
      "open",""
    );

    await page.clock.setFixedTime(
      new Date("2026-12-08T12:00:00Z")
    );

    await page.evaluate(() => {
      document.dispatchEvent(
        new Event("visibilitychange")
      );
    });

    await expect(section).toHaveClass(
      /monday-unavailable/
    );

    await expect(section).not.toHaveAttribute(
      "open",""
    );

    await expect(description).toHaveText(
      "Not available until Monday morning"
    );
  }
);

test("normal mode loads leagues and renders alerts", async ({ page }) => {
  const diagnostics = await prepare(page);
  const card = await loadDashboard(page, base);

  await expect(
    card.locator(".practice-sample-label")
  ).toHaveText("NO MATCHED OFFICIAL INJURY RECORD");

  expect(await page.evaluate(
    () => NFL_STAGING_PREVIEW
  )).toBe(false);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("staging mode renders injury and practice details", async ({ page }) => {
  const diagnostics = await prepare(page);

  const card = await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  await expect(
    card.locator(".practice-injury")
  ).toContainText("Ankle");

  await expect(
    card.locator(".practice-injury")
  ).not.toContainText("Unverified");
  await expect(card.locator(".practice-injury")).toHaveAttribute("title", /verification incomplete/);

  await expect(
    card.locator(".practice-day")
  ).toHaveCount(3);

  await expect(
    card.locator(".practice-day-label")
  ).toHaveText([
    "Wed · Dec 2",
    "Thu · Dec 3",
    "Fri · Dec 4"
  ]);

  await expect(
    card.locator(".practice-day").first()
  ).toContainText("Limited");

  await expect(
    card.locator(".practice-day").first()
  ).not.toContainText("Unverified");
  await expect(card.locator(".practice-day").first()).toHaveAttribute("title", /verification incomplete/);

  await expect(
    card.locator(".practice-footer")
  ).toContainText("Week 13");

  await expect(
    card.locator(".practice-trend-note")
  ).toHaveText("Next expected report: Thursday");

  const reportDetails = card.locator(
    ".practice-source-details"
  );

  const reportToggle = reportDetails.locator(
    ":scope > summary"
  );

  await expect(reportToggle)
    .toHaveText("Report details");

  await expect(reportDetails)
    .not.toHaveAttribute("open", "");

  await expect(
    reportDetails.locator(".practice-explanation")
  ).not.toBeVisible();

  await reportToggle.click();

  await expect(reportDetails)
    .toHaveAttribute("open", "");

  await expect(
    reportDetails.locator(".practice-explanation")
  ).toBeVisible();

  await expect(reportDetails)
    .toContainText("Sleeper");

  await expect(reportDetails)
    .toContainText("Sleeper — NFL matchup and kickoff information.");

  await expect(reportDetails)
    .toContainText("NFL practice reports");
  await expect(reportDetails)
    .toContainText("Beta information has not completed automated verification.");

  const reportingEvidence = reportDetails.locator(
    ".practice-reporting-evidence"
  );
  await expect(reportingEvidence).not.toHaveAttribute("open", "");
  await expect(reportingEvidence.locator(".practice-report-detail").first()).not.toBeVisible();
  await reportingEvidence.locator(":scope > summary").click();
  await expect(reportingEvidence.locator(".practice-report-detail").first()).toBeVisible();

  await expect(
    reportDetails.locator(".practice-report-detail")
  ).toHaveCount(3);

  await expect(
    reportDetails.locator(".practice-report-detail").first()
  ).toContainText("Participation: Unverified");

  await expect(reportDetails)
    .toContainText("Expected by:");

  await reportToggle.click();

  await expect(
    reportDetails.locator(".practice-explanation")
  ).not.toBeVisible();
  
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);

  expect(diagnostics.warnings.filter(
    message => message.includes(
      "Staging practice preview unavailable"
    )
  )).toEqual([]);
});

test("missing staging snapshot does not block leagues", async ({ page }) => {
  const diagnostics = await prepare(page, {
    missingSnapshot: true
  });

  const card = await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  await expect(
    card.locator(".practice-sample-label")
  ).toHaveText("STAGING PRACTICE DATA UNAVAILABLE");

  await expect(
    card.locator(".practice-footer")
  ).toContainText("HTTP 404");

  await expect(
    page.locator("#status")
  ).toContainText("Loaded 1 of 1 leagues");

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("outdated staging snapshot is withheld", async ({ page }) => {
  const diagnostics = await prepare(page, {
    snapshotWeek: 12
  });

  const card = await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  await expect(
    card.locator(".practice-sample-label")
  ).toHaveText("STAGING REPORT PERIOD UNVERIFIED");

  await expect(
    card.locator(".practice-injury")
  ).not.toContainText("Ankle");

  await expect(
    card.locator(".practice-day")
  ).toHaveCount(0);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("published hostname displays injury reporting beta", async ({ page }) => {
  const diagnostics = await prepare(page);
  let stagingRequests = 0;

  page.on("request", request => {
    if (request.url().includes(
      "nfl_injuries_staging.json"
    )) {
      stagingRequests++;
    }
  });

  const card = await loadDashboard(
    page,
    "http://command-center.test:8000/"
  );

  await expect(
    card.locator(".practice-sample-label")
  ).toHaveText("OFFICIAL PRACTICE REPORTS · BETA");

  await expect(
    card.locator(".practice-day").first()
  ).not.toContainText("Unverified");
  await expect(card.locator(".practice-day").first()).toHaveAttribute("title", /verification incomplete/);

  await expect(
    card.locator(".practice-footer")
  ).toContainText("Snapshot:");

  expect(await page.evaluate(
    () => NFL_STAGING_PREVIEW
  )).toBe(true);

  await expect(
    card.locator(".practice-report-sources")
  ).toContainText("Practice report sources");

  await expect(
    card.locator(".practice-report-sources")
  ).not.toContainText("Loading practice report sources...");

  expect(stagingRequests).toBeGreaterThan(0);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});
test("staging snapshot cache expires after five minutes", async ({ page }) => {
  const diagnostics = await prepare(page);

  let stagingRequests = 0;

  page.on("request", request => {
    if (new URL(request.url()).pathname ===
        "/nfl_injuries_staging.json") {
      stagingRequests++;
    }
  });

  const card = await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  await expect(
    card.locator(".practice-injury")
  ).toContainText("Ankle");

  expect(stagingRequests).toBe(1);

  await page.clock.setFixedTime(
    new Date(Date.parse(fixedDate) + 299999)
  );

  await page.evaluate(
    () => getStagingPracticeSnapshot()
  );

  expect(stagingRequests).toBe(1);

  await page.clock.setFixedTime(
    new Date(Date.parse(fixedDate) + 300000)
  );

  await page.evaluate(
    () => getStagingPracticeSnapshot()
  );

  expect(stagingRequests).toBe(2);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("simultaneous staging snapshot requests share one retrieval", async ({ page }) => {
  const diagnostics = await prepare(page);

  let stagingRequests = 0;

  page.on("request", request => {
    if (new URL(request.url()).pathname ===
        "/nfl_injuries_staging.json") {
      stagingRequests++;
    }
  });

  const card = await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  await expect(
    card.locator(".practice-injury")
  ).toContainText("Ankle");

  const initialRequests = stagingRequests;

  const result = await page.evaluate(async () => {
    invalidatePracticeSnapshotCaches();

    const first = getStagingPracticeSnapshot();
    const second = getStagingPracticeSnapshot();
    const third = getStagingPracticeSnapshot();

    const snapshots = await Promise.all([
      first, second, third
    ]);

    return {
      sharedPromise:
        first === second && second === third,
      sharedData:
        snapshots[0] === snapshots[1] &&
        snapshots[1] === snapshots[2]
    };
  });

  expect(result.sharedPromise).toBe(true);
  expect(result.sharedData).toBe(true);

  expect(stagingRequests)
    .toBe(initialRequests + 1);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("compact lineup cards display ordered recommendation dots", async ({ page }) => {
  const diagnostics = await prepare(page);

  await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  const section = page.locator(
    "#suggestionsSection"
  );

  if (!(await section.getAttribute("open") !== null)) {
    await section.locator(":scope > summary").click();
  }

  const card = page.locator(
    "#suggestionsList .league-card"
  ).filter({
    hasText:"Browser Test League"
  }).first();

  await expect(card).toBeVisible();

  if (await card.getAttribute("open") !== null) {
    await card.locator(":scope > summary").click();
  }

  const dots = card.locator(
    ".league-compact-dots .league-action-dot"
  );

  const total = Number(
    await card.locator(
      ".suggestion-count strong"
    ).textContent()
  );

  expect(total).toBeGreaterThan(0);

  await expect(dots).toHaveCount(total);

  await expect(
    card.locator(".league-compact-summary")
  ).toBeVisible();

  await expect(
    card.locator(".league-action-summary")
  ).toBeHidden();

  const colors = await dots.evaluateAll(elements =>
    elements.map(element =>
      element.classList.contains("red") ? 0 :
      element.classList.contains("green") ? 1 :
      element.classList.contains("purple") ? 2 :
      element.classList.contains("orange") ? 3 : 99
    )
  );

  expect(colors).not.toContain(99);

  expect(colors).toEqual(
    [...colors].sort((a,b) => a-b)
  );

  expect(diagnostics.errors).toEqual([]);
});

test("expanded lineup cards retain all four recommendation categories", async ({ page }) => {
  const diagnostics = await prepare(page);

  await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  const section = page.locator(
    "#suggestionsSection"
  );

  if (await section.getAttribute("open") === null) {
    await section.locator(":scope > summary").click();
  }

  const card = page.locator(
    "#suggestionsList .league-card"
  ).filter({
    hasText:"Browser Test League"
  }).first();

  if (await card.getAttribute("open") === null) {
    await card.locator(":scope > summary").click();
  }

  const rows = card.locator(
    ".league-action-row"
  );

  await expect(rows).toHaveCount(4);

  await expect(
    rows.locator(".league-action-label")
  ).toHaveText([
    "Alert",
    "Points",
    "Flex",
    "Review"
  ]);

  await expect(
    card.locator(".league-action-summary")
  ).toBeVisible();

  await expect(
    card.locator(".league-compact-summary")
  ).toBeHidden();

  const categoryData = await rows.evaluateAll(
    elements => elements.map(element => ({
      count:Number(
        element.querySelector(
          ".league-action-count"
        ).textContent
      ),
      muted:element.classList.contains(
        "league-action-zero"
      ),
      dots:element.querySelectorAll(
        ".league-action-dot"
      ).length,
      description:element.querySelector(
        ".league-action-description"
      ).textContent.trim()
    }))
  );

  expect(
    categoryData.some(category => category.count === 0)
  ).toBe(true);

  // Alert red, Points green, Flex purple, Review orange; zero rows are muted.
  const expectedColors = ["red","green","purple","orange"];
  const rowColors = await rows.evaluateAll(
    (elements,colors) => elements.map(element =>
      colors.find(color => element.classList.contains(color)) || null
    ),
    expectedColors
  );

  rowColors.forEach((color,index) => {
    expect(color).toBe(
      categoryData[index].count > 0
        ? expectedColors[index]
        : null
    );
  });

  for (const category of categoryData) {
    expect(category.dots).toBe(
      Math.min(category.count,5)
    );

    expect(category.muted).toBe(
      category.count === 0
    );

    if (category.count === 0) {
      expect(category.description).toBe("");
    }
  }

  expect(diagnostics.errors).toEqual([]);
});

for (const width of [1440,390,320]) {
  test(`redesigned lineup cards fit ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({
      width,
      height:900
    });

    const diagnostics = await prepare(page);

    await loadDashboard(
      page, base + "/?injuryPreview=1"
    );

    const section = page.locator(
      "#suggestionsSection"
    );

    if (await section.getAttribute("open") === null) {
      await section.locator(":scope > summary").click();
    }

    const card = page.locator(
      "#suggestionsList .league-card"
    ).filter({
      hasText:"Browser Test League"
    }).first();

    await expect(card).toBeVisible();

    for (const expanded of [false,true]) {
      const currentlyOpen =
        await card.getAttribute("open") !== null;

      if (currentlyOpen !== expanded) {
        await card.locator(":scope > summary").click();
      }

      const dimensions = await card.evaluate(
        element => ({
          width:element.clientWidth,
          contentWidth:element.scrollWidth,
          left:element.getBoundingClientRect().left,
          right:element.getBoundingClientRect().right,
          viewport:window.innerWidth
        })
      );

      expect(dimensions.contentWidth)
        .toBeLessThanOrEqual(dimensions.width + 1);

      expect(dimensions.left)
        .toBeGreaterThanOrEqual(0);

      expect(dimensions.right)
        .toBeLessThanOrEqual(dimensions.viewport + 1);
    }

    expect(diagnostics.errors).toEqual([]);
  });
}
test("questionable player details align beneath the player name", async ({ page }) => {
  const diagnostics = await prepare(page);

  await page.setViewportSize({
    width:390,
    height:900
  });

  await loadDashboard(
    page,base + "/?injuryPreview=1"
  );

  const section = page.locator(
    "#suggestionsSection"
  );

  if (await section.getAttribute("open") === null) {
    await section.locator(":scope > summary").click();
  }

  const card = page.locator(
    "#suggestionsList .league-card"
  ).filter({
    hasText:"Browser Test League"
  }).first();

  if (await card.getAttribute("open") === null) {
    await card.locator(":scope > summary").click();
  }

  const identity = card.locator(
    ".suggestion-player-identity"
  ).first();

  await expect(identity).toBeVisible();

  await expect(
    identity.locator(".suggestion-name")
  ).toContainText("Example Player");

  await expect(
    identity.locator(".suggestion-injury-description")
  ).toHaveText("Ankle");

  await expect(
    identity.locator(".suggestion-note")
  ).toBeVisible();

  const spacing = await identity.evaluate(element => {
    const name = element.querySelector(
      ".suggestion-name"
    ).getBoundingClientRect();

    const meta = element.querySelector(
      ".suggestion-meta"
    ).getBoundingClientRect();

    return meta.top - name.bottom;
  });

  expect(spacing).toBeGreaterThanOrEqual(0);
  expect(spacing).toBeLessThanOrEqual(8);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("data controls appear on Today and the account status stays synchronized", async ({ page }) => {
  const diagnostics = await prepare(page);

  await loadDashboard(
    page,base + "/?injuryPreview=1"
  );

  // NAV.1: Data Controls moved from the end of the page to the Today tab,
  await expect(page.locator("#tab-today #weeklyFantasyDataSection")).toHaveCount(1);

  await expect(
    page.locator("#weeklyFantasyDataSection")
  ).toHaveCount(1);

  const account = page.locator(
    "#accountWeeklyFantasyDataSummary"
  );

  const controls = page.locator(
    "#weeklyFantasyDataSummary"
  );

  await page.locator("#accountChip").click();
  await expect(account).toBeVisible();
  await page.keyboard.press("Escape");

  await expect(account).toHaveText(
    "Week 13 · Current Rosters Loaded"
  );

  await expect(account).toHaveClass(
    /weekly-data-summary-ready/
  );

  await expect(account).toHaveText(
    await controls.textContent()
  );

  const dataSection = page.locator(
    "#weeklyFantasyDataSection"
  );

  if (await dataSection.getAttribute("open") === null) {
    await dataSection.locator(
      ":scope > summary"
    ).click();
  }

  await page.locator("#gameWeek").selectOption("12");
  await page.locator("#modeWeekly").click();

  await expect(account).toHaveText(
    "Week 12 · Weekly Rosters Loaded"
  );

  await expect(account).toHaveClass(
    /weekly-data-summary-attention/
  );

  await expect(account).toHaveText(
    await controls.textContent()
  );

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("expanded questionable suggestions display full names and actual injuries", async ({ page }) => {
  const diagnostics = await prepare(page);

  await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  const section = page.locator(
    "#suggestionsSection"
  );

  if (await section.getAttribute("open") === null) {
    await section.locator(":scope > summary").click();
  }

  const card = page.locator(
    "#suggestionsList .league-card"
  ).filter({
    hasText:"Browser Test League"
  }).first();

  await expect(card).toBeVisible();

  if (await card.getAttribute("open") === null) {
    await card.locator(":scope > summary").click();
  }

  const recommendation = card.locator(
    ".suggestion-body > .suggestion"
  ).filter({
    has:page.locator(".tag").getByText(
      "QUESTIONABLE",
      {exact:true}
    )
  });

  await expect(recommendation).toHaveCount(1);

  await expect(
    recommendation.locator(".suggestion-name")
  ).toContainText("Example Player");

  await expect(
    recommendation.locator(
      ".suggestion-injury-description"
    )
  ).toHaveText("Ankle");

  await expect(
    recommendation.locator(
      ".suggestion-practice-value.practice-lp"
    )
  ).toHaveText("LP");

  await expect(
    recommendation.getByText(
      "QUESTIONABLE",
      {exact:true}
    )
  ).toHaveCount(1);

  await expect(
    recommendation.locator(".suggestion-meta")
  ).not.toContainText(/questionable/i);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("Points suggestions use half-PPR scoring from the individual league", async ({ page }) => {
  const diagnostics = await prepare(page, {
    league: {
      ...league,
      scoring_settings: { ...league.scoring_settings, rec: 0.5 }
    },
    roster: {
      ...roster,
      players: ["123", "124"],
      starters: ["123"]
    },
    players: {
      "123": { ...player, full_name: "Starting Receiver", injury_status: null },
      "124": { ...player, player_id: "124", full_name: "Bench Receiver", injury_status: null }
    },
    projections: { "123": 10, "124": 10.9 }
  });
  await loadRecommendationDashboard(page);
  const result = await page.evaluate(() => {
    const item = selectedLeagues()[0];
    return {
      starter:projectedPoints("123",item),
      bench:projectedPoints("124",item),
      recommendations:buildSuggestions(item).filter(suggestion => suggestion.type === "points")
        .map(suggestion => suggestion.projectedGain)
    };
  });
  // The headline PPR gap is 0.9, but the half-PPR league-scored gap is 0.45,
  // below the 0.5 league-point minimum.
  expect(result.starter).toBe(5);
  expect(result.bench).toBe(5.45);
  expect(result.recommendations).toEqual([]);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

// Real Sleeper projections often omit rushing for receivers, first downs and
// incompletions, and leagues commonly configure long-touchdown bonuses. These
// must still produce league-scored (baseline) Points suggestions.
function receiverRoster(extra = {}) {
  return {
    roster:{ ...roster, players:["123","124"], starters:["123"] },
    players:{
      "123":{ ...player, full_name:"Starting Receiver", injury_status:null },
      "124":{ ...player, player_id:"124", full_name:"Bench Receiver", injury_status:null }
    },
    projections:{ "123":10, "124":20 },
    ...extra
  };
}

test("Points suggestions survive long-touchdown bonus scoring as labeled estimates", async ({ page }) => {
  const diagnostics = await prepare(page, receiverRoster({
    league:{ ...league, scoring_settings:{ ...league.scoring_settings, rec_td_40p:2 } },
    projectionStats:{
      "123":{ rec:5, rec_yd:50, rec_td:0.3, fum_lost:0 },
      "124":{ rec:9, rec_yd:100, rec_td:0.5, fum_lost:0 }
    }
  }));
  await loadRecommendationDashboard(page);
  const result = await page.evaluate(() => {
    const item = selectedLeagues()[0];
    return {
      starter:projectedPoints("123",item),
      bench:projectedPoints("124",item),
      estimated:projectionIsEstimate("124",item),
      recommendations:buildSuggestions(item).filter(suggestion => suggestion.type === "points")
        .map(suggestion => ({ gain:suggestion.projectedGain, meta:suggestion.meta }))
    };
  });
  expect(result.starter).toBeCloseTo(11.8, 4);
  expect(result.bench).toBeCloseTo(22, 4);
  expect(result.estimated).toBe(true);
  expect(result.recommendations).toHaveLength(1);
  expect(result.recommendations[0].gain).toBeCloseTo(10.2, 4);
  expect(result.recommendations[0].meta).toContain("(est.)");
  await expect(page.locator("#suggestionsList")).toContainText("(est.)");
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("first-down leagues score one point per reception and ignore first downs", async ({ page }) => {
  const diagnostics = await prepare(page, receiverRoster({
    league:{
      ...league,
      scoring_settings:{ ...league.scoring_settings, rec:0.5, rec_fd:0.5, rush_fd:0.5 }
    },
    projectionStats:{
      "123":{ rec:4, rec_yd:40, rec_td:0.5, rec_fd:3, rush_yd:0, rush_td:0, rush_fd:0, fum_lost:0 },
      "124":{ rec:8, rec_yd:90, rec_td:0.5, rec_fd:6, rush_yd:0, rush_td:0, rush_fd:0, fum_lost:0 }
    }
  }));
  await loadRecommendationDashboard(page);
  const result = await page.evaluate(() => {
    const item = selectedLeagues()[0];
    return {
      starter:projectedPoints("123",item),
      bench:projectedPoints("124",item),
      recommendations:buildSuggestions(item).filter(suggestion => suggestion.type === "points")
        .map(suggestion => suggestion.projectedGain)
    };
  });
  expect(result.starter).toBeCloseTo(11, 4);
  expect(result.bench).toBeCloseTo(20, 4);
  expect(result.recommendations).toHaveLength(1);
  expect(result.recommendations[0]).toBeCloseTo(9, 4);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("quarterback incompletions are derived from projected attempts and completions", async ({ page }) => {
  const quarterback = { ...player, position:"QB", fantasy_positions:["QB"], injury_status:null };
  const diagnostics = await prepare(page, {
    league:{
      ...league,
      roster_positions:["QB","BN"],
      scoring_settings:{ ...league.scoring_settings, pass_cmp:0.25, pass_inc:-0.25 }
    },
    roster:{ ...roster, players:["123","124"], starters:["123"] },
    players:{
      "123":{ ...quarterback, full_name:"Starting Quarterback" },
      "124":{ ...quarterback, player_id:"124", full_name:"Bench Quarterback" }
    },
    projections:{ "123":13, "124":28 },
    projectionStats:{
      "123":{ pass_att:30, pass_cmp:18, pass_yd:200, pass_td:1, pass_int:1, rush_yd:10, rush_td:0.1, fum_lost:0.1 },
      "124":{ pass_att:36, pass_cmp:26, pass_yd:300, pass_td:2.5, pass_int:0.5, rush_yd:20, rush_td:0.2, fum_lost:0.1 }
    }
  });
  await loadRecommendationDashboard(page);
  const result = await page.evaluate(() => {
    const item = selectedLeagues()[0];
    return {
      starter:projectedPoints("123",item),
      bench:projectedPoints("124",item),
      estimated:projectionIsEstimate("124",item),
      recommendations:buildSuggestions(item).filter(suggestion => suggestion.type === "points").length
    };
  });
  expect(result.starter).toBeCloseTo(12.9, 4);
  expect(result.bench).toBeCloseTo(28, 4);
  expect(result.estimated).toBe(false);
  expect(result.recommendations).toBe(1);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

// HOTFIX.3: an uncommon league rule is scored when Sleeper projects it and
// otherwise left out; it no longer withholds every projection in the league.
test("an uncommon scoring rule no longer withholds Points suggestions", async ({ page }) => {
  const diagnostics = await prepare(page, receiverRoster({
    league:{ ...league, scoring_settings:{ ...league.scoring_settings, rec_40p:2, kr_yd:0.025 } },
    projectionStats:{
      "123":{ rec:5, rec_yd:50, rec_td:0.3, fum_lost:0 },
      "124":{ rec:9, rec_yd:100, rec_td:0.5, fum_lost:0, rec_40p:0.5 }
    }
  }));
  await loadRecommendationDashboard(page);
  const result = await page.evaluate(() => {
    const item = selectedLeagues()[0];
    return {
      starter:projectedPoints("123",item),
      bench:projectedPoints("124",item),
      estimated:projectionIsEstimate("124",item),
      recommendations:buildSuggestions(item).filter(suggestion => suggestion.type === "points").length
    };
  });
  expect(result.starter).toBeCloseTo(11.8, 4);
  expect(result.bench).toBeCloseTo(23, 4);
  expect(result.estimated).toBe(false);
  expect(result.recommendations).toBe(1);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("a missing core projected stat still withholds Points suggestions rather than using PPR", async ({ page }) => {
  const diagnostics = await prepare(page, receiverRoster({
    projectionStats:{
      "123":{ rec:5, rec_td:0.3, fum_lost:0 },
      "124":{ rec:9, rec_td:0.5, fum_lost:0 }
    }
  }));
  await loadRecommendationDashboard(page);
  const result = await page.evaluate(() => {
    const item = selectedLeagues()[0];
    return {
      starter:projectedPoints("123",item),
      bench:projectedPoints("124",item),
      recommendations:buildSuggestions(item).filter(suggestion => suggestion.type === "points").length
    };
  });
  // The generic headlines (10 vs 20) would otherwise recommend a swap.
  expect(result.starter).toBeNull();
  expect(result.bench).toBeNull();
  expect(result.recommendations).toBe(0);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

// Regression for the owner's "Fantasy addicts" league (Week 14). The league
// scores kicker, defense, special-teams, total-fumble and TE-premium rules. The
// projected stat lines and scoring settings below are copied from the owner's
// diagnostic output. Before the fix every player's league score was withheld,
// so a bench tight end projected 11.03 never replaced a flex starter at 3.72.
test("Fantasy addicts: bench TE Chig Okonkwo is suggested over flex starter Brian Thomas Jr.", async ({ page }) => {
  const fantasyAddictsScoring = {
    sack:1, fgm_40_49:4, bonus_rec_te:0.5, pass_int:-1, pts_allow_0:10, pass_2pt:2, st_td:6,
    rec_td:6, fgm_30_39:3, xpmiss:-1, rush_td:6, rec_2pt:2, st_fum_rec:1, fgmiss:-1, ff:1,
    rec:1, pts_allow_14_20:1, fgm_0_19:3, int:2, def_st_fum_rec:1, fum_lost:-2, pts_allow_1_6:7,
    fgm_20_29:3, xpm:1, rush_2pt:2, fum_rec:2, def_st_td:6, fgm_50p:5, def_td:6, safe:2,
    pass_yd:0.04, blk_kick:2, pass_td:6, rush_yd:0.1, fum:-1, pts_allow_28_34:-1, pts_allow_35p:-4,
    fum_rec_td:6, rec_yd:0.1, def_st_ff:1, pts_allow_7_13:4, st_ff:1
  };
  const diagnostics = await prepare(page, {
    league:{ ...league, roster_positions:["FLEX","BN"], scoring_settings:fantasyAddictsScoring },
    roster:{ ...roster, players:["123","124"], starters:["123"] },
    players:{
      "123":{ ...player, full_name:"Brian Thomas Jr.", injury_status:null },
      "124":{ ...player, player_id:"124", full_name:"Chig Okonkwo", position:"TE", fantasy_positions:["TE"], injury_status:null }
    },
    projections:{ "123":3.77, "124":9.18 },
    projectionStats:{
      "123":{ rec:1.2, rec_2pt:0.01, rec_td:0.13, rec_yd:17.31, fum:0.01, fum_lost:0.01, rush_2pt:0, rush_td:0, rush_yd:0.15, rec_fd:1.73 },
      "124":{ rec:3.76, rec_2pt:0.02, rec_td:0.23, rec_yd:40.21, fum:0.03, fum_lost:0.01, rec_fd:4.02, bonus_rec_te:3.76 }
    }
  });
  await loadRecommendationDashboard(page);
  const result = await page.evaluate(() => {
    const item = selectedLeagues()[0];
    return {
      starter:projectedPoints("123",item),
      bench:projectedPoints("124",item),
      estimated:projectionIsEstimate("124",item),
      coverage:getLineupSuggestionCoverage(item),
      recommendations:buildSuggestions(item).filter(suggestion => suggestion.type === "points")
        .map(suggestion => ({
          incoming:suggestion.incomingPlayerId,
          outgoing:suggestion.outgoingPlayerId,
          gain:suggestion.projectedGain
        }))
    };
  });
  expect(result.starter).toBeCloseTo(3.716, 3);
  expect(result.bench).toBeCloseTo(11.031, 3);
  expect(result.estimated).toBe(false);
  expect(result.coverage).toEqual([]);
  expect(result.recommendations).toHaveLength(1);
  expect(result.recommendations[0].incoming).toBe("124");
  expect(result.recommendations[0].outgoing).toBe("123");
  expect(result.recommendations[0].gain).toBeCloseTo(7.315, 3);
  await expect(page.locator("#suggestionsList")).toContainText("Chig Okonkwo");
  await expect(page.locator("#suggestionsList")).not.toContainText("Limited projection data coverage");
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

for (const scenario of [
  {
    label:"below minimum",
    projection:10.4,
    expected:0
  },
  {
    label:"at minimum",
    projection:10.5,
    expected:1
  }
]) {
  test(`points threshold ${scenario.label}`, async ({ page }) => {
    const diagnostics = await prepare(page,{
      roster:{
        ...roster,
        players:["123","124"],
        starters:["123"]
      },
      players:{
        "123":{
          ...player,
          full_name:"Starting Receiver",
          injury_status:null
        },
        "124":{
          ...player,
          player_id:"124",
          full_name:"Replacement Receiver",
          injury_status:null
        }
      },
      projections:{
        "123":10,
        "124":scenario.projection
      }
    });

    await loadRecommendationDashboard(page);

    const result = await page.evaluate(() => {
      const item = selectedLeagues()[0];
      return {
        starter:projectedPoints("123",item),
        bench:projectedPoints("124",item),
        scoringReady:typeof globalThis.NFLLeagueProjections?.scoreLeagueProjection === "function",
        recommendations:buildSuggestions(item).filter(
          suggestion => suggestion.type === "points"
        )
      };
    });
    const recommendations = result.recommendations;

    expect(result.scoringReady).toBe(true);
    expect(result.starter).toBe(10);
    expect(result.bench).toBe(scenario.projection);
    expect(recommendations).toHaveLength(
      scenario.expected
    );

    if (scenario.expected === 1) {
      expect(
        recommendations[0].projectedGain
      ).toBeCloseTo(0.5,5);

      expect(
        recommendations[0].outgoingPlayerId
      ).toBe("123");

      expect(
        recommendations[0].incomingPlayerId
      ).toBe("124");
    }

    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

for (const scenario of [
  {
    label:"Thursday",
    date:"2026-12-03",
    description:"THU – Higgins"
  },
  {
    label:"Saturday",
    date:"2026-12-05",
    description:"SAT – Higgins"
  }
]) {
  test(`flex recommendations preserve lineup flexibility for ${scenario.label} starters`, async ({ page }) => {
    const laterGame = seasonSchedule().find(
      game =>
        game.week === 13 &&
        game.home !== "PHI" &&
        game.away !== "PHI" &&
        game.home !== "DAL" &&
        game.away !== "DAL"
    );

    expect(laterGame).toBeDefined();

    const diagnostics = await prepare(page,{
      league:{
        ...league,
        roster_positions:["WR","FLEX","BN"]
      },
      roster:{
        ...roster,
        players:["123","124"],
        starters:["124","123"]
      },
      players:{
        "123":{
          ...player,
          full_name:"Tee Higgins",
          first_name:"Tee",
          last_name:"Higgins",
          injury_status:null
        },
        "124":{
          ...player,
          player_id:"124",
          full_name:"Chris Godwin",
          first_name:"Chris",
          last_name:"Godwin",
          team:laterGame.home,
          injury_status:null
        }
      },
      projections:{
        "123":15,
        "124":15
      },
      gameDateOverrides:{
        "2026-13-0":scenario.date
      }
    });

    await loadRecommendationDashboard(page);

    const section = page.locator(
      "#suggestionsSection"
    );

    if (await section.getAttribute("open") === null) {
      await section.locator(":scope > summary").click();
    }

    const card = page.locator(
      "#suggestionsList .league-card"
    ).filter({
      hasText:"Browser Test League"
    }).first();

    await expect(card).toBeVisible();

    const thursday = page.locator("#thursdaySuggestionsSection");
    if (scenario.label === "Thursday") {
      await expect(thursday).toBeVisible();
      await expect(thursday).toHaveClass(/thursday-action-needed/);
      await expect(page.locator("#thursdaySuggestionsSectionSummary")).toHaveText("Week 13 · 1 league · 1 suggestion");
      await expect(thursday.locator('[data-group="incomplete"]')).toHaveCount(0);
      await expect(thursday.locator(".suggestion-name")).toHaveCount(1);
      await expect(thursday.locator(".suggestion-name")).toHaveText(await card.locator(".suggestion-name").textContent());
    } else {
      // ONE-DAY.1: without a Thursday game the next day to play is Saturday.
      await expect(thursday).toBeHidden();
      // SATURDAY.1: the Saturday section mirrors Thursday for a Saturday starter.
      const saturday = page.locator("#saturdaySuggestionsSection");
      await expect(saturday).toBeVisible();
      await expect(saturday).toHaveClass(/saturday-action-needed/);
      await expect(page.locator("#saturdaySuggestionsSectionSummary")).toHaveText("Week 13 · 1 league · 1 suggestion");
      await expect(page.locator("#saturdaySuggestionsSectionCountdown")).toBeVisible();
      await expect(page.locator("#saturdaySuggestionsSectionCountdown")).toContainText(/^First game Sat .+ · starts in /);
      // The countdown uses the theme's purple token (owner request).
      const purple = await page.evaluate(() => {
        const probe = document.createElement("span");
        probe.className = "purple";
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      });
      await expect(page.locator("#saturdaySuggestionsSectionCountdown .deadline-countdown-timer")).toHaveCSS("color",purple);
      await expect(saturday.locator(":scope > summary .section-title")).toHaveCSS("color",purple);
      await expect(page.locator("#saturdaySuggestionsSectionDots")).toBeVisible();
      await saturday.locator(":scope > summary").click();
      await expect(saturday.locator(".suggestion-name")).toHaveText("Swap Higgins ⇄ Godwin");
      await saturday.locator(":scope > summary").click();
      // NAV.1: opening Saturday closed Lineup Suggestions (one open section per tab).
      await expect(section).not.toHaveAttribute("open", "");
      await section.locator(":scope > summary").click();
    }

    if (await card.getAttribute("open") === null) {
      await card.locator(":scope > summary").click();
    }

    const flex = card.locator(
      '.league-action-row[data-suggestion-type="flex"]'
    );

    await expect(
      flex.locator(".league-action-count")
    ).toHaveText("1");

    await expect(
      flex.locator(".league-action-description")
    ).toHaveText(scenario.description);

    // One swap: a single title, two side-by-side players and a swap icon.
    await expect(
      card.locator(".suggestion-name").first()
    ).toHaveText("Swap Higgins ⇄ Godwin");

    const swap = card.locator(".suggestion-swap");

    await expect(swap).toHaveCount(1);
    await expect(swap).toHaveAttribute("role","group");

    const players = swap.locator(".suggestion-swap-player");

    await expect(players).toHaveCount(2);

    await expect(players.nth(0))
      .toContainText("Tee Higgins");

    await expect(
      players.nth(0).locator(".suggestion-swap-slots")
    ).toHaveText("FLEX → WR");

    await expect(players.nth(1))
      .toContainText("Chris Godwin");

    await expect(
      players.nth(1).locator(".suggestion-swap-slots")
    ).toHaveText("WR → FLEX");

    await expect(
      swap.locator(".suggestion-swap-icon")
    ).toHaveAttribute("aria-hidden","true");

    await expect(
      card.locator(".suggestion-swap + .suggestion-note")
    ).toHaveText(
      "Both players stay in your lineup and trade slots. " +
      "Preserves lineup flexibility for later games."
    );

    await expect(card).not.toContainText(/one swap/i);

    // The swap icon must never overlap a player's text or overflow the card,
    // including on very narrow phones.
    for (const width of [320,390,1280]) {
      await page.setViewportSize({width,height:900});

      const geometry = await swap.evaluate(element => {
        const intersects = (a,b) =>
          a.left < b.right && b.left < a.right &&
          a.top < b.bottom && b.top < a.bottom;
        const icon = element.querySelector(
          ".suggestion-swap-icon"
        ).getBoundingClientRect();
        const content = [...element.querySelectorAll(
          ".suggestion-swap-player > *"
        )].map(node => node.getBoundingClientRect());
        const box = element.getBoundingClientRect();

        return {
          iconOverlapsText:content.some(rect => intersects(icon,rect)),
          contentOutside:content.some(rect =>
            rect.left < box.left - 1 || rect.right > box.right + 1),
          horizontalOverflow:element.scrollWidth > element.clientWidth + 1
        };
      });

      expect(geometry,`width ${width}`).toEqual({
        iconOverlapsText:false,
        contentOutside:false,
        horizontalOverflow:false
      });
    }

    await expect(
      card.locator(".suggestion-points-comparison")
    ).toHaveCount(0);

    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}
// OUTFLEX.1: an OUT RB is covered by a FLEX RB, and a bench WR takes the FLEX.
test("an OUT starter shows one two-step replacement card in Lineup and Thursday Suggestions", async ({ page }) => {
  const games = seasonSchedule().filter(game =>
    game.week === 13 && ![game.home,game.away].some(team => ["PHI","DAL"].includes(team)));
  const person = (id,first,last,position,team,injury_status = null) => ({
    ...player, player_id:id, full_name:`${first} ${last}`, first_name:first, last_name:last,
    position, fantasy_positions:[position], team, injury_status
  });
  const diagnostics = await prepare(page,{
    league:{ ...league, roster_positions:["RB","FLEX","BN","BN"] },
    roster:{ ...roster, players:["123","124","125","126"], starters:["123","124"] },
    players:{
      "123":person("123","Saquon","Barkley","RB","PHI","Out"),
      "124":person("124","Jonathan","Taylor","RB",games[0].home),
      "125":person("125","Kaytron","Allen","RB",games[1].home),
      "126":person("126","Tre","Tucker","WR",games[1].away)
    },
    projections:{ "123":8, "124":16, "125":4, "126":10 },
    gameDateOverrides:{ "2026-13-0":"2026-12-03" }
  });
  await loadRecommendationDashboard(page);

  for (const key of ["thursdaySuggestions","suggestions"]) {
    const section = page.locator(`#${key}Section`);
    if (await section.getAttribute("open") === null) await section.locator(":scope > summary").click();
    const card = page.locator(`#${key}List .league-card`).first();
    if (await card.getAttribute("open") === null) await card.locator(":scope > summary").click();

    await expect(card.locator(".suggestion-name")).toHaveText(["Replace Barkley in 2 steps"]);
    await expect(card.locator(".suggestion .tag").first()).toHaveText("REPLACE");
    await expect(card.locator('.league-action-row[data-suggestion-type="availability"] .league-action-description'))
      .toHaveText("RB – Barkley (OUT)");
    await expect(card.locator(".suggestion-swap-slots")).toHaveText(["1. FLEX → RB","2. BENCH → FLEX"]);
    await expect(card.locator(".suggestion-swap-player strong")).toHaveText(["Jonathan Taylor","Tre Tucker"]);
    await expect(card.locator(".suggestion-swap")).toHaveAttribute("aria-label",
      "Step 1: move Jonathan Taylor from FLEX to RB. Step 2: start Tre Tucker at FLEX.");
    await expect(card.locator(".suggestion-swap + .suggestion-note"))
      .toContainText("Tre Tucker: Projected 10.0 league points");

    for (const width of [320,390,1280]) {
      await page.setViewportSize({width,height:900});
      const geometry = await card.locator(".suggestion-swap").evaluate(element => {
        const icon = element.querySelector(".suggestion-swap-icon").getBoundingClientRect();
        return {
          iconOverlapsText:[...element.querySelectorAll(".suggestion-swap-player > *")].some(node => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return [...range.getClientRects()].some(rect => icon.left < rect.right && rect.left < icon.right &&
              icon.top < rect.bottom && rect.top < icon.bottom);
          }),
          overflow:document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
        };
      });
      expect(geometry,`${key} width ${width}`).toEqual({iconOverlapsText:false,overflow:false});
    }
  }
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

// BEST-LINEUP.1: three linked moves stack, and later upgrades stay out of Thursday.
test("a three-step replacement is readable on a phone and Thursday says what can wait", async ({ page }) => {
  const games = seasonSchedule().filter(game =>
    game.week === 13 && ![game.home,game.away].some(team => ["PHI","DAL"].includes(team)));
  const person = (id,first,last,position,team,injury_status = null) => ({
    ...player, player_id:id, full_name:`${first} ${last}`, first_name:first, last_name:last,
    position, fantasy_positions:[position], team, injury_status
  });
  const people = [
    person("1","Dallas","Goedert","TE","PHI","Out"),
    person("2","Trey","McBride","TE",games[0].home),
    person("3","Drake","London","WR",games[1].home),
    person("4","Baker","Mayfield","QB",games[2].home),
    person("5","Bijan","Robinson","RB",games[2].away),
    person("6","Bo","Nix","QB",games[1].away)
  ];
  const diagnostics = await prepare(page,{
    league:{ ...league, roster_positions:["TE","REC_FLEX","FLEX","QB","BN","BN"] },
    roster:{ ...roster, players:people.map(entry => entry.player_id), starters:["1","2","3","4"] },
    players:Object.fromEntries(people.map(entry => [entry.player_id,entry])),
    projections:{ "1":9, "2":12, "3":15, "4":14, "5":11, "6":18 },
    gameDateOverrides:{ "2026-13-0":"2026-12-03" }
  });
  await loadRecommendationDashboard(page);
  const section = page.locator("#thursdaySuggestionsSection");
  if (await section.getAttribute("open") === null) await section.locator(":scope > summary").click();
  const card = section.locator(".league-card").first();
  if (await card.getAttribute("open") === null) await card.locator(":scope > summary").click();
  await expect(card.locator(".suggestion-name")).toHaveText(["Replace Goedert in 3 steps"]);
  await expect(card.locator(".suggestion-steps strong")).toHaveText(["Trey McBride","Drake London","Bijan Robinson"]);
  await expect(card.locator(".suggestion-swap-icon")).toHaveCount(0);
  await expect(card.locator(".suggestion-deferred"))
    .toHaveText("1 other suggestion in this league can wait until after Thursday.");
  for (const width of [320,390,1280]) {
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(() =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);
  }
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

function benchMonitoringFixture() {
  const players = {
    "123":{
      ...player
    },
    "124":{
      ...player,
      player_id:"124",
      full_name:"Questionable Receiver",
      injury_status:"Questionable"
    },
    "125":{
      ...player,
      player_id:"125",
      full_name:"Unavailable Receiver",
      injury_status:"Out"
    },
    "126":{
      ...player,
      player_id:"126",
      full_name:"Full Practice Receiver",
      injury_status:null
    },
    "127":{
      ...player,
      player_id:"127",
      full_name:"Healthy Receiver",
      injury_status:null
    },
    "128":{
      ...player,
      player_id:"128",
      full_name:"Reserve Receiver",
      injury_status:"Out"
    },
    "129":{
      ...player,
      player_id:"129",
      full_name:"Taxi Receiver",
      injury_status:"Questionable"
    }
  };

  const snapshot = stagingSnapshot();

  for (const entry of [
    {
      id:"124",
      status:"DNP",
      injury:"Hamstring"
    },
    {
      id:"126",
      status:"FP",
      injury:"Knee"
    }
  ]) {
    const event = JSON.parse(
      JSON.stringify(snapshot.events[0])
    );

    event.player = players[entry.id].full_name;
    event.sleeper_id = entry.id;
    event.status = entry.status;
    event.observations[0].injury = entry.injury;

    snapshot.events.push(event);
  }

  return {
    roster:{
      ...roster,
      players:Object.keys(players),
      starters:["123"],
      reserve:["128"],
      taxi:["129"]
    },
    players,
    projections:{
      "123":20,
      "124":5,
      "125":5,
      "126":5,
      "127":5,
      "128":5,
      "129":5
    },
    getStagingSnapshot:() => snapshot
  };
}

test("bench injury monitoring includes reported players and excludes unrelated roster assignments", async ({ page }) => {
  const diagnostics = await prepare(
    page,benchMonitoringFixture()
  );

  await loadRecommendationDashboard(page);

  const section = page.locator(
    "#suggestionsSection"
  );

  if (await section.getAttribute("open") === null) {
    await section.locator(":scope > summary").click();
  }

  const card = page.locator(
    "#suggestionsList .league-card"
  ).filter({
    hasText:"Browser Test League"
  }).first();

  await expect(card).toBeVisible();

  if (await card.getAttribute("open") === null) {
    await card.locator(":scope > summary").click();
  }

  const bench = card.locator(
    ".suggestion-bench-section"
  );

  await expect(bench).toBeVisible();

  // Closed until the user opens it, by pointer or keyboard, and kept open on refresh.
  await expect(bench).not.toHaveAttribute("open");
  await expect(bench.locator(".suggestion-name").first()).toBeHidden();
  await expect(bench.locator(".suggestion-bench-count")).toHaveText("3 players");
  await bench.locator(":scope > summary").press("Enter");
  await expect(bench.locator(".suggestion-name").first()).toBeVisible();
  // The browser reports the opening a moment later; repaint only once the app has noted it.
  await expect.poll(() => page.evaluate(() => openBenchReports.size)).toBe(1);
  await page.evaluate(() => renderSuggestions(selectedLeagues()));
  await expect(bench).toHaveAttribute("open","");

  await expect(
    bench.locator(".suggestion-name")
  ).toHaveText([
    "Unavailable Receiver",
    "Questionable Receiver",
    "Full Practice Receiver"
  ]);

  const questionable = bench.locator(
    ".suggestion"
  ).filter({
    hasText:"Questionable Receiver"
  });

  await expect(
    questionable.locator(
      ".suggestion-injury-description"
    )
  ).toHaveText("Hamstring");

  await expect(
    questionable.locator(".practice-dnp")
  ).toHaveText("DNP");

  const fullPractice = bench.locator(
    ".suggestion"
  ).filter({
    hasText:"Full Practice Receiver"
  });

  await expect(
    fullPractice.locator(
      ".suggestion-injury-description"
    )
  ).toHaveText("Knee");

  await expect(
    fullPractice.locator(".practice-fp")
  ).toHaveText("FP");

  await expect(
    bench.getByText("BENCH",{exact:true})
  ).toHaveCount(3);

  await expect(bench).not.toContainText(
    "Healthy Receiver"
  );

  await expect(bench).not.toContainText(
    "Reserve Receiver"
  );

  await expect(bench).not.toContainText(
    "Taxi Receiver"
  );

  await expect(
    card.locator(".suggestion-count strong")
  ).toHaveText("1");

  await expect(
    card.locator(
      ".league-compact-dots .league-action-dot"
    )
  ).toHaveCount(1);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("bench monitoring retains known designations when practice data is unavailable", async ({ page }) => {
  const diagnostics = await prepare(page,{
    ...benchMonitoringFixture(),
    missingSnapshot:true
  });

  await loadRecommendationDashboard(page);

  const section = page.locator(
    "#suggestionsSection"
  );

  if (await section.getAttribute("open") === null) {
    await section.locator(":scope > summary").click();
  }

  const card = page.locator(
    "#suggestionsList .league-card"
  ).filter({
    hasText:"Browser Test League"
  }).first();

  await expect(card).toBeVisible();

  if (await card.getAttribute("open") === null) {
    await card.locator(":scope > summary").click();
  }

  const bench = card.locator(
    ".suggestion-bench-section"
  );

  await expect(
    bench.locator(".suggestion-name")
  ).toHaveText([
    "Unavailable Receiver",
    "Questionable Receiver"
  ]);

  await expect(
    bench.getByText(
      "Practice data unavailable",
      {exact:true}
    )
  ).toHaveCount(2);

  await expect(bench).not.toContainText(
    "Full Practice Receiver"
  );

  await expect(
    card.locator(".suggestion-count strong")
  ).toHaveText("1");

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("bench monitoring excludes players already recommended as replacements", async ({ page }) => {
  const diagnostics = await prepare(
    page,benchMonitoringFixture()
  );

  await loadRecommendationDashboard(page);

  const monitoredIds = await page.evaluate(() => {
    const item = selectedLeagues()[0];

    return buildBenchInjuryMonitoring(
      item,
      [{
        type:"points",
        incomingPlayerId:"124"
      }],
      null
    ).map(entry => entry.playerId);
  });

  expect(monitoredIds).toEqual(["125"]);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});
test("unavailable selected roster displays incomplete lineup data", async ({ page }) => {
  const diagnostics = await prepare(page);

  await loadRecommendationDashboard(page);

  const result = await page.evaluate(() => {
    const original = selectedLeagues()[0];

    const item = {
      ...original,
      myRoster:null
    };

    const suggestions = buildSuggestions(item);
    const coverage = getLineupSuggestionCoverage(item);

    renderSuggestions([item]);

    return {
      suggestions,
      coverage,
      critical:getCriticalLineupCoverageIssues(coverage)
    };
  });

  expect(result.suggestions).toEqual([]);

  expect(result.coverage).toContain(
    "Roster data incomplete"
  );

  expect(result.critical).toContain(
    "Roster data incomplete"
  );

  const group = page.locator(
    '#suggestionsList .suggestion-league-group[data-group="incomplete"]'
  );

  const card = group.locator(".league-card");

  await expect(card).toHaveCount(1);

  await expect(
    card.locator(".suggestion-count strong")
  ).toHaveText("⚠");

  await expect(
    card.locator(".suggestion-count small")
  ).toHaveText("Incomplete");

  await expect(card).toContainText(
    "Roster data incomplete"
  );

  await expect(
    card.locator(".league-action-dot")
  ).toHaveCount(0);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("competing availability concerns do not reuse a bench replacement", async ({ page }) => {
  const diagnostics = await prepare(page,{
    league:{
      ...league,
      roster_positions:["WR","WR","BN"]
    },
    roster:{
      ...roster,
      players:["123","124","125"],
      starters:["123","124"]
    },
    players:{
      "123":{
        ...player,
        player_id:"123",
        full_name:"First Injured Receiver",
        injury_status:"Out"
      },
      "124":{
        ...player,
        player_id:"124",
        full_name:"Second Injured Receiver",
        injury_status:"Out"
      },
      "125":{
        ...player,
        player_id:"125",
        full_name:"Available Receiver",
        injury_status:null
      }
    },
    projections:{
      "123":10,
      "124":12,
      "125":0
    }
  });

  await loadRecommendationDashboard(page);

  const result = await page.evaluate(() => {
    const item = selectedLeagues()[0];

    const suggestions = buildSuggestions(item);

    renderSuggestions([item]);

    return suggestions;
  });

  expect(result).toHaveLength(2);

  const replacements = result.filter(
    suggestion =>
      suggestion.reason === "AVAILABILITY REPLACEMENT"
  );

  const unresolved = result.filter(
    suggestion =>
      suggestion.reason === "UNRESOLVED AVAILABILITY"
  );

  expect(replacements).toHaveLength(1);
  expect(unresolved).toHaveLength(1);

  expect(replacements[0].incomingPlayerId).toBe("125");

  expect(unresolved[0].replacementStatus).toBe(
    "committed"
  );

  expect(unresolved[0].replacementGuidance).toContain(
    "Review competing lineup needs"
  );

  const card = page.locator(
    "#suggestionsList .league-card"
  );

  await expect(card).toHaveCount(1);

  await expect(
    card.locator(".suggestion-count strong")
  ).toHaveText("2");

  await expect(
    card.locator(
      ".league-compact-dots .league-action-dot.red"
    )
  ).toHaveCount(2);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("availability replacements take priority over points improvements", async ({ page }) => {
  const diagnostics = await prepare(page,{
    league:{
      ...league,
      roster_positions:["WR","WR","BN"]
    },
    roster:{
      ...roster,
      players:["123","124","125"],
      starters:["123","124"]
    },
    players:{
      "123":{
        ...player,
        player_id:"123",
        full_name:"Healthy Receiver",
        injury_status:null
      },
      "124":{
        ...player,
        player_id:"124",
        full_name:"Injured Receiver",
        injury_status:"Out"
      },
      "125":{
        ...player,
        player_id:"125",
        full_name:"Available Receiver",
        injury_status:null
      }
    },
    projections:{
      "123":5,
      "124":10,
      "125":15
    }
  });

  await loadRecommendationDashboard(page);

  const result = await page.evaluate(() =>
    buildSuggestions(selectedLeagues()[0])
  );

  expect(result).toHaveLength(1);

  expect(result[0].type).toBe("availability");

  expect(result[0].reason).toBe(
    "AVAILABILITY REPLACEMENT"
  );

  expect(result[0].outgoingPlayerId).toBe("124");

  expect(result[0].incomingPlayerId).toBe("125");

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("empty starting slots increase affected slots but not unique players", async ({ page }) => {
  const diagnostics = await prepare(page,{
    league:{
      ...league,
      roster_positions:["WR","WR","BN"]
    },
    roster:{
      ...roster,
      players:["123","124"],
      starters:["123","0"]
    },
    players:{
      "123":{
        ...player,
        injury_status:"Out"
      },
      "124":{
        ...player,
        player_id:"124",
        full_name:"Available Receiver",
        injury_status:null
      }
    },
    projections:{
      "123":10,
      "124":8
    }
  });

  await loadRecommendationDashboard(page);

  await expect(
    page.locator("#highPriorityCount")
  ).toHaveText("2");

  await expect(
    page.locator("#highPriorityPlayers")
  ).toHaveText("1");

  const list = page.locator("#highPriorityList");

  // UI-REDESIGN.1: the injured starter is a practice card, the empty slot a simple card.
  await expect(
    list.locator(".alert-card")
  ).toHaveCount(2);

  const emptyAlert = list.locator(".alert-item").filter({
    hasText:"Empty WR slot"
  });

  await expect(emptyAlert).toHaveCount(1);

  await expect(
    emptyAlert.locator(".tag.red")
  ).toHaveText("EMPTY");

  await expect(emptyAlert).toContainText(
    "Unfilled starting position"
  );

  await expect(page.locator("#highPriorityLeagues")).toHaveText("1");
  await switchAlertView(page,"league");
  await expect(page.locator('[data-alert-view="league"]')).toHaveAttribute("aria-pressed","true");
  await expect(list.locator(".league-alert-card")).toHaveCount(1);
  await expect(list).toContainText("Empty WR slot");
  await expect(page.locator("#highPriorityCount")).toHaveText("2");
  await switchAlertView(page,"player");
  await expect(list.locator(".alert-card")).toHaveCount(2);

  const result = await page.evaluate(() => {
    const items = selectedLeagues();
    const groups = collectLineupAlerts(items);

    return {
      playerIds:[...groups.high.keys()],
      emptySlots:items.flatMap(
        item => getEmptyStartingSlots(item)
      ).length
    };
  });

  expect(result.playerIds).toEqual(["123"]);
  expect(result.emptySlots).toBe(1);

  const card = page.locator(
    "#suggestionsList .league-card"
  );

  await expect(card).toHaveCount(1);

  await expect(
    card.locator(".suggestion-count strong")
  ).toHaveText("2");

  await expect(
    card.locator(
      ".league-compact-dots .league-action-dot.red"
    )
  ).toHaveCount(2);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

// Lineup readiness and replacement regression tests

for (const scenario of [
  {
    label:"injured starter with replacement",
    injury:"Out",
    starterProjection:10,
    benchProjection:8,
    expectedReason:"AVAILABILITY REPLACEMENT",
    expectedType:"availability"
  },
  {
    label:"injured starter without replacement",
    injury:"Out",
    starterProjection:10,
    benchProjection:0,
    noBench:true,
    expectedReason:"UNRESOLVED AVAILABILITY",
    expectedType:"availability",
    expectedStatus:"unavailable"
  },
  {
    label:"injured starter with zero-point eligible replacement",
    injury:"Out",
    starterProjection:10,
    benchProjection:0,
    expectedReason:"AVAILABILITY REPLACEMENT",
    expectedType:"availability",
    expectedProjectionStatus:"complete",
    expectedIncomingProjection:0
  },
  {
    label:"injured starter with unscored eligible replacement",
    injury:"Out",
    starterProjection:10,
    benchProjection:null,
    expectedReason:"AVAILABILITY REPLACEMENT",
    expectedType:"availability",
    expectedProjectionStatus:"unavailable"
  },
  {
    label:"zero projection with qualifying replacement",
    injury:null,
    starterProjection:0,
    benchProjection:8,
    expectedReason:"ZERO PROJECTION REPLACEMENT",
    expectedType:"questionable"
  },
  {
    label:"zero projection below replacement threshold",
    injury:null,
    starterProjection:0,
    benchProjection:2,
    expectedReason:"ZERO PROJECTION REVIEW",
    expectedType:"questionable",
    expectedStatus:"unavailable"
  },
  {
    label:"zero projection with unverified replacement",
    injury:null,
    starterProjection:0,
    benchProjection:null,
    expectedReason:"ZERO PROJECTION REVIEW",
    expectedType:"questionable",
    expectedStatus:"unverified"
  },
  {
    label:"empty slot with positive replacement",
    empty:true,
    injury:null,
    starterProjection:10,
    benchProjection:1,
    expectedReason:"EMPTY SLOT REPLACEMENT",
    expectedType:"availability"
  },
  {
    label:"empty slot without qualifying replacement",
    empty:true,
    injury:null,
    starterProjection:10,
    benchProjection:0,
    noBench:true,
    expectedReason:"UNRESOLVED EMPTY SLOT",
    expectedType:"availability",
    expectedStatus:"unavailable"
  },
  {
    label:"empty slot with unscored eligible replacement",
    empty:true,
    injury:null,
    starterProjection:10,
    benchProjection:null,
    expectedReason:"EMPTY SLOT REPLACEMENT",
    expectedType:"availability",
    expectedProjectionStatus:"unavailable"
  },
  {
    label:"empty roster without explicit empty starter remains excluded",
    injury:null,
    starterProjection:10,
    benchProjection:8,
    emptyRosterWithoutStarter:true,
    expectedExcluded:true
  },
  {
    label:"missing starter projection is not zero",
    injury:null,
    starterProjection:null,
    benchProjection:8,
    expectedReason:"ZERO PROJECTION REPLACEMENT",
    expectedType:"questionable"
  },
  {
    label:"healthy starter with limited bench coverage",
    injury:null,
    starterProjection:15,
    benchProjection:null,
    expectedReason:null,
    expectedLimited:"League-scored replacement projections incomplete"
  },
  {
    label:"missing lineup record is not an empty slot",
    missing:true,
    injury:null,
    starterProjection:10,
    benchProjection:8,
    expectedReason:null,
    expectedCritical:"Starting lineup incomplete"
  }
]) {
  test(
    `Lineup readiness: ${scenario.label}`,
    async ({ page }) => {
      const projections = {};

      if (scenario.starterProjection !== null) {
        projections["123"] =
          scenario.starterProjection;
      }

      if (scenario.benchProjection !== null) {
        projections["124"] =
          scenario.benchProjection;
      }

      // Keep the projection dataset valid even when
      // the evaluated players have missing projections.
      projections["125"] = 10;

      const diagnostics = await prepare(page,{
        roster:{
          ...roster,
          players:["123","124"],
          starters:["123"]
        },
        players:{
          "123":{
            ...player,
            full_name:"Starting Receiver",
            injury_status:scenario.injury
          },
          "124":{
            ...player,
            player_id:"124",
            full_name:"Replacement Receiver",
            injury_status:null
          },
          "125":{
            ...player,
            player_id:"125",
            full_name:"Unrelated Receiver",
            injury_status:null
          }
        },
        projections
      });

      await loadRecommendationDashboard(page);

      const result = await page.evaluate(
        ({ empty,missing,noBench,emptyRosterWithoutStarter }) => {
          const original = selectedLeagues()[0];

          const myRoster = {
            ...original.myRoster,
            players:emptyRosterWithoutStarter
              ? []
              : noBench
                ? (empty || missing ? [] : ["123"])
                : empty || missing
                  ? ["124"]
                  : ["123","124"],
            starters:missing
              ? []
              : empty
                ? ["0"]
                : ["123"]
          };

          const item = {
            ...original,
            myRoster,
            rosters:[myRoster]
          };

          const suggestions = buildSuggestions(item);
          const coverage = getLineupSuggestionCoverage(item);
          const critical =
            getCriticalLineupCoverageIssues(coverage);

          renderSuggestions([item]);

          return {
            suggestions,
            coverage,
            critical,
            emptySlots:getEmptyStartingSlots(item).length,
            zeroConcern:hasZeroProjectionConcern("123")
          };
        },
        {
          empty:Boolean(scenario.empty),
          missing:Boolean(scenario.missing),
          noBench:Boolean(scenario.noBench),
          emptyRosterWithoutStarter:Boolean(scenario.emptyRosterWithoutStarter)
        }
      );

      const card = page.locator(
        "#suggestionsList .league-card"
      );

      if (scenario.expectedExcluded) {
        await expect(card).toHaveCount(0);
        expect(result.suggestions).toHaveLength(0);
        expect(result.emptySlots).toBe(0);
        return;
      }

      await expect(card).toHaveCount(1);

      if (scenario.expectedReason) {
        expect(result.suggestions).toHaveLength(1);

        const suggestion = result.suggestions[0];

        expect(suggestion.reason).toBe(
          scenario.expectedReason
        );

        if (scenario.label === "empty slot without qualifying replacement") {
          expect(result.emptySlots).toBe(1);
          expect(suggestion.unresolved).toBe(true);
          expect(suggestion.replacementStatus).toBe("unavailable");
          await expect(card).toContainText("Empty WR slot");
          await expect(card).toContainText("No qualifying bench replacement identified");
        }

        expect(suggestion.type).toBe(
          scenario.expectedType
        );

        if (scenario.expectedStatus) {
          expect(suggestion.unresolved).toBe(true);

          expect(suggestion.replacementStatus).toBe(
            scenario.expectedStatus
          );

          expect(suggestion.replacementGuidance)
            .toBeTruthy();
        } else {
          expect(suggestion.incomingPlayerId)
            .toBe("124");
        }
        if (scenario.expectedProjectionStatus) {
          expect(suggestion.projectionStatus).toBe(
            scenario.expectedProjectionStatus
          );
          expect(suggestion.incomingProjection).toBe(
            scenario.expectedIncomingProjection ?? null
          );
          if (scenario.expectedProjectionStatus === "unavailable") {
            expect(suggestion.meta).toContain("league projection unavailable");
          }
        }

        await expect(
          card.locator(".suggestion-count strong")
        ).toHaveText("1");

        await expect(
          card.locator(
            ".league-compact-dots .league-action-dot"
          )
        ).toHaveCount(1);

        const color =
          scenario.expectedType === "availability"
            ? "red"
            : "orange";

        await expect(
          card.locator(
            `.league-compact-dots .league-action-dot.${color}`
          )
        ).toHaveCount(1);

      } else {
        expect(result.suggestions).toHaveLength(0);

        await expect(
          card.locator(
            ".league-compact-dots .league-action-dot"
          )
        ).toHaveCount(0);
      }

      if (scenario.expectedCritical) {
        expect(result.critical).toContain(
          scenario.expectedCritical
        );

        await expect(
          card.locator(".suggestion-count strong")
        ).toHaveText("⚠");

        await expect(
          card.locator(".suggestion-count small")
        ).toHaveText("Incomplete");
      }

      if (scenario.expectedLimited) {
        expect(result.coverage).toContain(
          scenario.expectedLimited
        );

        expect(result.critical).toEqual([]);

        await expect(
          card.locator(".suggestion-count strong")
        ).toHaveText("✓");

        await expect(
          card.locator(".suggestion-count small")
        ).toHaveText("Reviewed");

        await expect(card).toContainText(
          "Limited projection data coverage"
        );
        await expect(card.locator(".suggestion-coverage-warning")).toContainText("No projection for Replacement Receiver");
        await expect(card).not.toContainText("League-scored");
      }

      expect(result.emptySlots).toBe(
        scenario.empty ? 1 : 0
      );

      if (scenario.starterProjection === null) {
        expect(result.zeroConcern).toBe(false);
      }

      expect(diagnostics.errors).toEqual([]);
      expect(diagnostics.unexpectedRequests).toEqual([]);
    }
  );
}

test("NO-PROJECTION.1 a bench player Sleeper lists without projected stats does not limit the review", async ({ page }) => {
  const one = (id, full_name, extra = {}) => ({ ...player, player_id:id, full_name, injury_status:null, ...extra });
  const diagnostics = await prepare(page,{
    roster:{ ...roster, players:["123","124"], starters:["123"] },
    players:{ "123":one("123","Starting Receiver"), "124":one("124","Backup Receiver",{ depth_chart_order:2 }) },
    projections:{ "123":15, "124":0 },
    projectionStats:{ "124":{ pts_ppr:undefined, adp_dd_ppr:1000 } }
  });
  await loadRecommendationDashboard(page);
  const look = await page.evaluate(() => {
    const item = selectedLeagues()[0];
    renderSuggestions([item]);
    return { coverage:getLineupSuggestionCoverage(item), points:projectedPoints("124",item), listed:currentProjectionStats.has("124") };
  });
  // Unknown, not 0.
  expect(look).toEqual({ coverage:[], points:null, listed:true });
  const card = page.locator("#suggestionsList .league-card");
  await expect(card.locator(".suggestion-count small")).toHaveText("Ready");
  await expect(card).not.toContainText("Limited");
  await expect(card).not.toContainText("No projection for");
  // The same player first on the depth chart: a gap, with his name.
  await page.evaluate(() => { playerDatabase["124"].depth_chart_order = 1; renderSuggestions([selectedLeagues()[0]]); });
  await expect(card.locator(".suggestion-count small")).toHaveText("Reviewed");
  await expect(card).toContainText("No projection for Backup Receiver");
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("lineup suggestions separate actionable clear and incomplete leagues", async ({ page }) => {
  const diagnostics = await prepare(page,{
    players:{
      "123":{
        ...player
      },
      "124":{
        ...player,
        player_id:"124",
        full_name:"Healthy Starter",
        injury_status:null
      },
      // Missing identity metadata is a genuinely critical roster issue;
      // missing league-scored points alone is only limited coverage.
    },
    projections:{
      "123":15,
      "124":15
    }
  });

  await loadRecommendationDashboard(page);

  await page.evaluate(() => {
    const original = selectedLeagues()[0];

    function makeLeague(id,name,starter) {
      const myRoster = {
        ...original.myRoster,
        players:[starter],
        starters:[starter],
        reserve:[],
        taxi:[]
      };

      return {
        ...original,
        league:{
          ...original.league,
          league_id:id,
          name
        },
        myRoster,
        rosters:[myRoster]
      };
    }

    renderSuggestions([
      makeLeague("101","Clear League","124"),
      makeLeague("102","Incomplete League","125"),
      makeLeague("103","Actionable League","123")
    ]);
  });

  const section = page.locator(
    "#suggestionsSection"
  );

  if (await section.getAttribute("open") === null) {
    await section.locator(":scope > summary").click();
  }

  const list = page.locator("#suggestionsList");

  const actionable = list.locator(
    ":scope > .suggestion-group-content"
  );

  const clear = list.locator(
    '.suggestion-league-group[data-group="clear"]'
  );

  const incomplete = list.locator(
    '.suggestion-league-group[data-group="incomplete"]'
  );

  await expect(
    actionable.locator(".league-title .league-name-text")
  ).toHaveText("Actionable League");

  await expect(
    clear.locator(".league-title .league-name-text")
  ).toHaveText("Clear League");

  await expect(
    incomplete.locator(".league-title .league-name-text")
  ).toHaveText("Incomplete League");

  await expect(clear.locator(":scope > summary"))
    .toContainText("No Lineup Changes Needed");

  await expect(incomplete.locator(":scope > summary"))
    .toContainText("Incomplete Lineup Data");

  expect(await clear.getAttribute("open")).toBeNull();
  expect(await incomplete.getAttribute("open")).toBeNull();

  await expect(
    actionable.locator(".suggestion-count strong")
  ).toHaveText("1");

  await expect(
    clear.locator(".suggestion-count strong")
  ).toHaveText("✓");

  await expect(
    clear.locator(".suggestion-count strong")
  ).toHaveClass("green");

  await expect(
    incomplete.locator(".suggestion-count strong")
  ).toHaveText("⚠");

  await expect(
    incomplete.locator(".suggestion-count strong")
  ).toHaveClass("yellow");

  await expect(
    incomplete.locator(".suggestion-count small")
  ).toHaveText("Incomplete");

  await expect(
    incomplete.locator(".suggestion-coverage-warning")
  ).toContainText("Starter information unavailable");

  await expect(
    page.locator("#suggestionsSectionSummary")
  ).toContainText("3 leagues");

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("zero-suggestion leagues sort by bench injury count and preserve expanded state", async ({ page }) => {
  const diagnostics = await prepare(page,{
    players:{
      "123":{
        ...player,
        injury_status:null
      },
      "124":{
        ...player,
        player_id:"124",
        full_name:"Questionable Bench Player",
        injury_status:"Questionable"
      },
      "125":{
        ...player,
        player_id:"125",
        full_name:"Unavailable Bench Player",
        injury_status:"Out"
      }
    },
    projections:{
      "123":20,
      "124":5,
      "125":5
    }
  });

  await loadRecommendationDashboard(page);

  await page.evaluate(() => {
    const original = selectedLeagues()[0];

    function makeLeague(id,name,bench) {
      const myRoster = {
        ...original.myRoster,
        players:["123",...bench],
        starters:["123"],
        reserve:[],
        taxi:[]
      };

      return {
        ...original,
        league:{
          ...original.league,
          league_id:id,
          name
        },
        myRoster,
        rosters:[myRoster]
      };
    }

    leagueData = [
      makeLeague("101","Alpha League",[]),
      makeLeague("102","Beta League",["124"]),
      makeLeague("103","Gamma League",["124","125"])
    ];

    renderSuggestions(selectedLeagues());
  });

  const section = page.locator(
    "#suggestionsSection"
  );

  if (await section.getAttribute("open") === null) {
    await section.locator(":scope > summary").click();
  }

  const clear = page.locator(
    '.suggestion-league-group[data-group="clear"]'
  );

  await expect(clear).toBeVisible();

  await expect(
    clear.locator(".league-title .league-name-text")
  ).toHaveText([
    "Gamma League",
    "Beta League",
    "Alpha League"
  ]);

  await expect(
    clear.locator(".suggestion-count strong")
  ).toHaveText(["✓","✓","✓"]);

  await expect(
    page.locator("#suggestionsSectionSummary")
  ).toContainText("0 suggestions");

  await clear.locator(":scope > summary").click();

  const gamma = clear.locator(
    '.league-card[data-league-id="103"]'
  );

  await gamma.locator(":scope > summary").click();

  await expect(
    gamma.locator(".suggestion-bench-section .suggestion-name")
  ).toHaveText([
    "Unavailable Bench Player",
    "Questionable Bench Player"
  ]);

  await page.evaluate(() => {
    renderSuggestions(selectedLeagues());
  });

  await expect(clear).toHaveAttribute("open","");

  await expect(gamma).toHaveAttribute("open","");

  await expect(
    clear.locator(".league-title .league-name-text")
  ).toHaveText([
    "Gamma League",
    "Beta League",
    "Alpha League"
  ]);

  await expect(
    gamma.locator(".suggestion-bench-section .suggestion-name")
  ).toHaveCount(2);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("expanded recommendation sorting preserves urgency and original calculation order", async ({ page }) => {
  const diagnostics = await prepare(page);

  await loadRecommendationDashboard(page);

  const result = await page.evaluate(() => {
    const suggestions = [
      {
        id:"points-small",
        type:"points",
        projectedGain:2.5
      },
      {
        id:"questionable-late",
        type:"questionable",
        kickoff:"2026-12-06T21:00:00Z"
      },
      {
        id:"flex",
        type:"flex",
        earlierKickoff:"2026-12-03T18:00:00Z"
      },
      {
        id:"doubtful",
        type:"availability",
        availabilityReasons:["DOUBTFUL"]
      },
      {
        id:"points-large",
        type:"points",
        projectedGain:7
      },
      {
        id:"out",
        type:"availability",
        availabilityReasons:["OUT"]
      },
      {
        id:"questionable-early",
        type:"questionable",
        kickoff:"2026-12-06T18:00:00Z"
      }
    ];

    const before = suggestions.map(
      suggestion => suggestion.id
    );

    const sorted = sortLineupSuggestionsForDisplay(
      suggestions
    ).map(suggestion => suggestion.id);

    return {
      before,
      sorted,
      after:suggestions.map(
        suggestion => suggestion.id
      )
    };
  });

  expect(result.sorted).toEqual([
    "out",
    "doubtful",
    "points-large",
    "points-small",
    "flex",
    "questionable-early",
    "questionable-late"
  ]);

  expect(result.after).toEqual(result.before);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("points recommendations display full player names and projected gains", async ({ page }) => {
  const diagnostics = await prepare(page,{
    roster:{
      ...roster,
      players:["123","124"],
      starters:["123"]
    },
    players:{
      "123":{
        ...player,
        full_name:"Starting Receiver",
        injury_status:null
      },
      "124":{
        ...player,
        player_id:"124",
        full_name:"Replacement Receiver",
        injury_status:null
      }
    },
    projections:{
      "123":10,
      "124":15
    }
  });

  await loadRecommendationDashboard(page);
  
  const section = page.locator(
    "#suggestionsSection"
  );

  if (await section.getAttribute("open") === null) {
    await section.locator(":scope > summary").click();
  }

  const card = page.locator(
    "#suggestionsList .league-card"
  ).filter({
    hasText:"Browser Test League"
  }).first();

  await expect(card).toBeVisible();

  if (await card.getAttribute("open") === null) {
    await card.locator(":scope > summary").click();
  }

  const comparison = card.locator(
    ".suggestion-points-comparison"
  );

  await expect(comparison).toHaveCount(1);

  const outgoing = comparison.locator(
    ".suggestion-points-player"
  ).nth(0);

  const incoming = comparison.locator(
    ".suggestion-points-player"
  ).nth(1);

  await expect(outgoing).toContainText("BENCH");
  await expect(outgoing).toContainText(
    "Starting Receiver"
  );
  await expect(outgoing).toContainText(/10(?:\.0)? league points/);

  await expect(incoming).toContainText("START");
  await expect(incoming).toContainText(
    "Replacement Receiver"
  );
  await expect(incoming).toContainText(/15(?:\.0)? league points/);

  await expect(
    card.locator(".suggestion-projected-gain")
  ).toHaveText(/\+5(?:\.0)? projected league points/);

  const points = card.locator(
    '.league-action-row[data-suggestion-type="points"]'
  );

  await expect(
    points.locator(".league-action-count")
  ).toHaveText("1");

  await expect(
    points.locator(".league-action-description")
  ).toHaveText(/\+5(?:\.0)? projected league points/);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("questionable lineup suggestions display schedule-aware practice indicators", async ({ page }) => {
  const diagnostics = await prepare(page);

  await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  const indicators = page.locator(
    "#suggestionsList .suggestion-practice-indicators"
  );

  await expect(indicators).toHaveCount(1);

  await expect(indicators).toHaveAttribute(
    "data-player-id", "123"
  );

  await expect(
    indicators.locator(".suggestion-practice-label")
  ).toHaveText(["Wed", "Thu", "Fri"]);

  await expect(
    indicators.locator(".suggestion-practice-value")
  ).toHaveText(["LP", "—", "—"]);

  await expect(
    indicators.locator(".practice-lp")
  ).toHaveCount(1);

  await expect(
    indicators.locator(".practice-upcoming")
  ).toHaveCount(2);

  await expect(
    indicators.locator(".suggestion-practice-notice")
  ).toHaveText("Unverified · Beta");

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("lineup practice indicators display all participation styles", async ({ page }) => {
  const snapshot = stagingSnapshot();

  snapshot.events[0].status = "DNP";

  const thursday = JSON.parse(
    JSON.stringify(snapshot.events[0])
  );

  thursday.practice_date = "2026-12-03";
  thursday.observations[0].practice_date =
    "2026-12-03";
  thursday.status = "FP";

  snapshot.events.push(thursday);

  const diagnostics = await prepare(page, {
    getStagingSnapshot: () => snapshot
  });

  await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  const indicators = page.locator(
    "#suggestionsList .suggestion-practice-indicators"
  );

  await expect(
    indicators.locator(".suggestion-practice-value")
  ).toHaveText(["DNP", "FP", "—"]);

  await expect(
    indicators.locator(".practice-dnp")
  ).toHaveCount(1);

  await expect(
    indicators.locator(".practice-fp")
  ).toHaveCount(1);

  await expect(
    indicators.locator(".practice-upcoming")
  ).toHaveCount(1);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

// PRACTICE-REPORTS.2: as in the reports file, one report calls Wednesday's practice an estimate.
function estimateSnapshot(second = {}) {
  const snapshot = stagingSnapshot(), [event] = snapshot.events, source_url = "https://www.philadelphiaeagles.com/team/injury-report/week/REG-13";
  event.observations[0] = { ...event.observations[0], status: "LP", source_url };
  event.observations.push({ ...event.observations[0], estimated: true, ...second });
  Object.assign(event, { status: null, verification_status: "CONFLICT", preservation_status: "CONFLICT", participation_agrees: false, position_family_compatible: true, diagnostic_class: "PARTICIPATION_CONFLICT" });
  return snapshot;
}
// Thursday has an actual status, so it has no small word below it.
function withThursday(snapshot) {
  const thursday = structuredClone(stagingSnapshot().events[0]);
  thursday.practice_date = thursday.observations[0].practice_date = "2026-12-03";
  thursday.status = thursday.observations[0].status = "DNP";
  snapshot.events.push(thursday);
  return snapshot;
}
const pillTops = days => days.evaluateAll(list => list.map(day => Math.round(day.querySelector("strong").getBoundingClientRect().top)));
for (const width of [320, 390]) {
  test(`PRACTICE-REPORTS.2 the same status, estimated in one report, shows as estimated at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const diagnostics = await prepare(page, { getStagingSnapshot: () => withThursday(estimateSnapshot()), sleeperRoute: path => path.startsWith("/v1/stats/nfl/regular/") ? {} : undefined });
    await loadDashboard(page, base + "/?injuryPreview=1");
    const indicators = page.locator("#suggestionsList .suggestion-practice-indicators"), days = indicators.locator(".suggestion-practice-day");
    await expect(indicators.locator(".suggestion-practice-value")).toHaveText(["LP", "DNP", "—"]);
    await expect(indicators.locator(".suggestion-practice-estimated")).toHaveText(["Est."]);
    await expect(days.first()).toHaveAttribute("aria-label", /Limited · Unverified beta data · Estimated$/);
    // The days stay in one line, with the small word below the first one.
    expect(new Set(await pillTops(days)).size).toBe(1);
    expect(await noSideways(page)).toBe(true);

    await page.locator("#tabbtn-players").click();
    await page.locator('.players-row[data-player-id="123"]').click();
    const practice = page.locator("#playerCard .exposure-practice");
    await expect(practice.locator(".suggestion-practice-value").first()).toHaveText("LP");
    await expect(practice.locator(".suggestion-practice-day").first()).toContainText("Estimated");
    await expect(practice.locator(".suggestion-practice-day").nth(1)).not.toContainText("Estimated");
    expect(new Set(await pillTops(practice.locator(".suggestion-practice-day"))).size).toBe(1);
    await expect(practice).toContainText("Ankle");
    await expect(practice).not.toContainText(/conflict/i);
    await practice.locator("summary").first().click();
    await expect(practice).toContainText("Some reports call the participation an estimate on 1 reported day. All give the same status.");
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("PRACTICE-REPORTS.2 reports with two statuses stay a conflict, also when one is an estimate", async ({ page }) => {
  const diagnostics = await prepare(page, { getStagingSnapshot: () => estimateSnapshot({ status: "DNP" }) });
  await loadDashboard(page, base + "/?injuryPreview=1");
  const indicators = page.locator("#suggestionsList .suggestion-practice-indicators");
  await expect(indicators.locator(".suggestion-practice-value")).toHaveText(["?", "—", "—"]);
  await expect(indicators.locator(".suggestion-practice-estimated")).toHaveCount(0);
  await expect(indicators.locator(".suggestion-practice-day").first()).toHaveAttribute("aria-label", /Conflict/);
  expect(diagnostics.errors).toEqual([]);
});

test("missing practice observations display unknown lineup indicators", async ({ page }) => {
  const snapshot = stagingSnapshot();

  snapshot.events = [];

  const diagnostics = await prepare(page, {
    getStagingSnapshot: () => snapshot
  });

  await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  const indicators = page.locator(
    "#suggestionsList .suggestion-practice-indicators"
  );

  await expect(
    indicators.locator(".suggestion-practice-value")
  ).toHaveText(["?", "—", "—"]);

  await expect(
    indicators.locator(".practice-unknown")
  ).toHaveCount(1);

  await expect(
    indicators.locator(".practice-upcoming")
  ).toHaveCount(2);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("unavailable practice snapshot does not disable lineup suggestions", async ({ page }) => {
  const diagnostics = await prepare(page, {
    missingSnapshot: true
  });

  await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  const indicators = page.locator(
    "#suggestionsList .suggestion-practice-indicators"
  );

  await expect(
    page.locator("#suggestionsList .suggestion-name")
  ).toContainText("Example Player");

  await expect(
    indicators.locator(".suggestion-practice-value")
  ).toHaveText(["?", "?", "?"]);

  await expect(
    indicators.locator(".suggestion-practice-notice")
  ).toHaveText("Practice data unavailable");

  await expect(
    page.locator("#suggestionsList .tag.orange")
  ).toContainText("QUESTIONABLE");

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("normal localhost mode does not display lineup practice indicators", async ({ page }) => {
  const diagnostics = await prepare(page);

  await loadDashboard(page, base + "/");

  await expect(
    page.locator("#suggestionsList .suggestion-name")
  ).toContainText("Example Player");

  await expect(
    page.locator(
      "#suggestionsList .suggestion-practice-indicators"
    )
  ).toHaveCount(0);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("lineup practice indicators refresh without changing recommendations", async ({ page }) => {
  let snapshot = stagingSnapshot();

  const diagnostics = await prepare(page, {
    simulatedClock: true,
    getStagingSnapshot: () => snapshot
  });

  await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  const indicators = page.locator(
    "#suggestionsList .suggestion-practice-indicators"
  );

  await expect(
    indicators.locator(".suggestion-practice-value").first()
  ).toHaveText("LP");

  const suggestionNames = await page.locator(
    "#suggestionsList .suggestion-name"
  ).allTextContents();

  const suggestionCounts = await page.locator(
    "#suggestionsList .suggestion-count"
  ).allTextContents();

  snapshot = stagingSnapshot();

  snapshot.generated_at = new Date(
    Date.parse(fixedDate) + 120000
  ).toISOString();

  snapshot.events[0].status = "FP";

  await page.clock.fastForward(600000);

  await expect(
    indicators.locator(".suggestion-practice-value").first()
  ).toHaveText("FP");

  await expect(
    indicators.locator(".practice-fp")
  ).toHaveCount(1);

  expect(await page.locator(
    "#suggestionsList .suggestion-name"
  ).allTextContents()).toEqual(suggestionNames);

  expect(await page.locator(
    "#suggestionsList .suggestion-count"
  ).allTextContents()).toEqual(suggestionCounts);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});
test("automatic refresh retrieves and displays a newer staging snapshot", async ({ page }) => {
  let snapshot = stagingSnapshot();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });

  const diagnostics = await prepare(page, {
    simulatedClock: true,
    getStagingSnapshot: () => snapshot
  });

  let stagingRequests = 0;
  let rosterRequests = 0;

  page.on("request", request => {
    const path = new URL(request.url()).pathname;

    if (path === "/nfl_injuries_staging.json") {
      stagingRequests++;
    }

    if (path === "/v1/league/100/rosters") {
      rosterRequests++;
    }
  });

  const card = await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  await expect(
    card.locator(".practice-day-value").first()
  ).toHaveText("Limited");

  const initialRequests = stagingRequests;
  const initialRosterRequests = rosterRequests;

  snapshot = stagingSnapshot();

  snapshot.generated_at = new Date(
    Date.parse(fixedDate) + 120000
  ).toISOString();

  snapshot.events[0].status = "FP";

  await page.clock.fastForward(120000);

  await expect(
    card.locator(".practice-day-value").first()
  ).toHaveText("Limited");

  expect(stagingRequests).toBe(initialRequests);

  await page.clock.fastForward(480000);

  await expect(
    card.locator(".practice-day-value").first()
  ).toHaveText("Full");

  await expect(
    card.locator(".practice-day").first()
  ).not.toContainText("Unverified");
  await expect(card.locator(".practice-day").first()).toHaveAttribute("title", /verification incomplete/);

  expect(stagingRequests)
    .toBeGreaterThan(initialRequests);

  expect(rosterRequests)
    .toBe(initialRosterRequests);

  await expect(
    page.locator("#questionableCount")
  ).toHaveText("1");

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("unchanged staging snapshots avoid repeated card rebuilding", async ({ page }) => {
  const diagnostics = await prepare(page);

  const card = await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  await expect(
    card.locator(".practice-injury")
  ).toContainText("Ankle");

  const firstRefresh = await page.evaluate(
    () => refreshPracticeReports()
  );

  expect(firstRefresh).toBe(true);

  await expect(
    card.locator(".practice-injury")
  ).toContainText("Ankle");

  await card.evaluate(element => {
    element.dataset.refreshTestMarker = "preserve";
  });

  await page.clock.setFixedTime(
    new Date(Date.parse(fixedDate) + 300001)
  );

  const secondRefresh = await page.evaluate(
    () => refreshPracticeReports()
  );

  expect(secondRefresh).toBe(false);

  await expect(card).toHaveAttribute(
    "data-refresh-test-marker",
    "preserve"
  );

  await expect(
    card.locator(".practice-day-value").first()
  ).toHaveText("Limited");

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

async function prepareStagingRecoveryTest(page) {
  let snapshot = stagingSnapshot();
  let failure = null;
  let stagingRequests = 0;

  const diagnostics = await prepare(page, {
    getStagingSnapshot: () => snapshot,
    getStagingFailure: () => failure
  });

  page.on("request", request => {
    if (new URL(request.url()).pathname ===
        "/nfl_injuries_staging.json") {
      stagingRequests++;
    }
  });

  const card = await loadDashboard(
    page, base + "/?injuryPreview=1"
  );

  await expect(
    card.locator(".practice-day-value").first()
  ).toHaveText("Limited");

  await expect(
    card.locator(".practice-injury")
  ).toContainText("Ankle");

  await expect(
    card.locator(".practice-refresh-warning")
  ).toBeHidden();

  return {
    card,
    diagnostics,

    setSnapshot(value) {
      snapshot = value;
    },

    setFailure(value) {
      failure = value;
    },

    getRequestCount() {
      return stagingRequests;
    }
  };
}

async function refreshStagingAt(page, timestamp) {
  await page.clock.setFixedTime(
    new Date(timestamp)
  );

  return page.evaluate(
    () => refreshPracticeReports()
  );
}

async function expectRetainedStagingData(
  card,
  originalFooter
) {
  await expect(
    card.locator(".practice-day-value").first()
  ).toHaveText("Limited");

  await expect(
    card.locator(".practice-day").first()
  ).not.toContainText("Unverified");
  await expect(card.locator(".practice-day").first()).toHaveAttribute("title", /verification incomplete/);

  await expect(
    card.locator(".practice-injury")
  ).toContainText("Ankle");

  await expect(
    card.locator(".practice-footer")
  ).toHaveText(originalFooter);

  await expect(
    card.locator(".practice-refresh-warning")
  ).toBeVisible();

  await expect(
    card.locator(".practice-refresh-warning")
  ).toHaveText(
    "Refresh unavailable · Previous snapshot retained"
  );

  await expect(
    card.locator(".practice-sample-label")
  ).toHaveText("STAGING · OFFICIAL PRACTICE REPORTS (BETA)");
}
test("reporting deadline transitions without a new staging snapshot", async ({ page }) => {
  const context = await prepareStagingRecoveryTest(page);
  const { card, diagnostics } = context;

  const originalFooter = await card.locator(
    ".practice-footer"
  ).textContent();

  const thursday = card.locator(
    ".practice-day"
  ).nth(1);

  await expect(
    thursday.locator(".practice-day-value")
  ).toHaveText("Upcoming");

  await expect(
    card.locator(".practice-trend-note")
  ).toHaveText("Next expected report: Thursday");

  await refreshStagingAt(
    page,
    "2026-12-03T20:55:00Z"
  );

  await expect(
    thursday.locator(".practice-day-value")
  ).toHaveText("Upcoming");

  const refreshed = await refreshStagingAt(
    page,
    "2026-12-03T21:05:00Z"
  );

  expect(refreshed).toBe(true);

  await expect(
    thursday.locator(".practice-day-value")
  ).toHaveText("Awaiting Report");

  await expect(
    card.locator(".practice-trend-note")
  ).toContainText("Awaiting");

  await expect(
    card.locator(".practice-footer")
  ).toHaveText(originalFooter);

  await expect(
    card.locator(".practice-refresh-warning")
  ).toBeHidden();

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("temporary staging HTTP failure preserves current-period data", async ({ page }) => {
  const context = await prepareStagingRecoveryTest(page);
  const { card, diagnostics } = context;

  const originalFooter = await card.locator(
    ".practice-footer"
  ).textContent();

  const initialRequests = context.getRequestCount();

  context.setFailure("HTTP_503");

  await refreshStagingAt(
    page,
    Date.parse(fixedDate) + 300001
  );

  await expectRetainedStagingData(
    card,
    originalFooter
  );

  expect(context.getRequestCount())
    .toBe(initialRequests + 1);

  await card.locator(
    ".practice-source-details > summary"
  ).click();

  await expect(
    card.locator(".practice-report-metadata")
  ).toContainText("HTTP 503");

  await expect(
    page.locator("#status")
  ).toContainText("Loaded 1 of 1 leagues");

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("malformed staging JSON preserves the last valid snapshot", async ({ page }) => {
  const context = await prepareStagingRecoveryTest(page);
  const { card, diagnostics } = context;

  const originalFooter = await card.locator(
    ".practice-footer"
  ).textContent();

  const initialRequests = context.getRequestCount();

  context.setFailure("MALFORMED_JSON");

  await refreshStagingAt(
    page,
    Date.parse(fixedDate) + 300001
  );

  await expectRetainedStagingData(
    card,
    originalFooter
  );

  expect(context.getRequestCount())
    .toBe(initialRequests + 1);

  const retainedTimestamp = await page.evaluate(
    () => stagingPracticeLastGoodSnapshot?.generated_at
  );

  expect(retainedTimestamp).toBe(fixedDate);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("older staging snapshot cannot overwrite newer practice data", async ({ page }) => {
  const context = await prepareStagingRecoveryTest(page);
  const { card, diagnostics } = context;

  const originalFooter = await card.locator(
    ".practice-footer"
  ).textContent();

  const initialRequests = context.getRequestCount();

  const older = stagingSnapshot();

  older.generated_at = new Date(
    Date.parse(fixedDate) - 60000
  ).toISOString();

  older.events[0].status = "DNP";

  context.setSnapshot(older);

  await refreshStagingAt(
    page,
    Date.parse(fixedDate) + 300001
  );

  await expectRetainedStagingData(
    card,
    originalFooter
  );

  expect(context.getRequestCount())
    .toBe(initialRequests + 1);

  await card.locator(
    ".practice-source-details > summary"
  ).click();

  await expect(
    card.locator(".practice-report-metadata")
  ).toContainText("Older staging snapshot rejected");

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("staging refresh recovers after a temporary retrieval failure", async ({ page }) => {
  const context = await prepareStagingRecoveryTest(page);
  const { card, diagnostics } = context;

  const originalFooter = await card.locator(
    ".practice-footer"
  ).textContent();

  const initialRequests = context.getRequestCount();

  context.setFailure("HTTP_503");

  await refreshStagingAt(
    page,
    Date.parse(fixedDate) + 300001
  );

  await expectRetainedStagingData(
    card,
    originalFooter
  );

  const newer = stagingSnapshot();

  newer.generated_at = new Date(
    Date.parse(fixedDate) + 540000
  ).toISOString();

  newer.events[0].status = "FP";

  context.setSnapshot(newer);
  context.setFailure(null);

  const recovered = await refreshStagingAt(
    page,
    Date.parse(fixedDate) + 600002
  );

  expect(recovered).toBe(true);

  await expect(
    card.locator(".practice-day-value").first()
  ).toHaveText("Full");

  await expect(
    card.locator(".practice-day").first()
  ).not.toContainText("Unverified");
  await expect(card.locator(".practice-day").first()).toHaveAttribute("title", /verification incomplete/);

  await expect(
    card.locator(".practice-refresh-warning")
  ).toBeHidden();

  await expect(
    card.locator(".practice-footer")
  ).not.toHaveText(originalFooter);

  await expect(
    card.locator(".practice-sample-label")
  ).toHaveText("STAGING · OFFICIAL PRACTICE REPORTS (BETA)");

  expect(context.getRequestCount())
    .toBe(initialRequests + 2);

  const recoveryState = await page.evaluate(() => ({
    error: stagingPracticeRefreshError,
    timestamp:
      stagingPracticeLastGoodSnapshot?.generated_at
  }));

  expect(recoveryState.error).toBeNull();

  expect(recoveryState.timestamp)
    .toBe(newer.generated_at);

  await expect(
    page.locator("#questionableCount")
  ).toHaveText("1");

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

function nextWeekStagingSnapshot() {
  const snapshot = stagingSnapshot(14);

  snapshot.generated_at =
    "2026-12-10T15:00:00Z";

  snapshot.team_calendars.PHI.game_id =
    "301";

  snapshot.team_calendars.PHI.reports = [
    "2026-12-09",
    "2026-12-10",
    "2026-12-11"
  ].map(date => ({
    date,
    practice_report_expected: true,
    expected_by: date + "T21:00:00Z"
  }));

  const event = snapshot.events[0];

  event.game_id = "301";
  event.practice_date = "2026-12-09";
  event.status = "FP";

  event.observations[0].game_id = "301";

  event.observations[0].practice_date =
    "2026-12-09";

  event.observations[0].injury = "Knee";

  return snapshot;
}

function deferredResponse() {
  let resolve;

  const promise = new Promise(done => {
    resolve = done;
  });

  return {
    promise,
    resolve
  };
}
test("NFL week rollover invalidates previous-week injury snapshots", async ({ page }) => {
  let week = 13;
  let snapshot = stagingSnapshot();
  const diagnostics = await prepare(page, {
    getNFLWeek: () => week,
    getStagingSnapshot: () => snapshot
  });
  const card = await loadDashboard(
    page, base + "/?injuryPreview=1"
  );
  await expect(card.locator(".practice-injury")).toContainText("Ankle");
  const generation = await page.evaluate(() => practiceSnapshotGeneration);

  week = 14;
  await page.clock.setFixedTime(new Date("2026-12-10T15:00:00Z"));
  await page.evaluate(() => checkNFLWeekRollover());
  await expect(page.locator("#currentWeekStatus")).toContainText("Current NFL week: 14");
  await expect(page.locator("#gameWeek")).toHaveValue("14");
  await expect(card.locator(".practice-sample-label")).toHaveText("STAGING REPORT PERIOD UNVERIFIED");
  await expect(card.locator(".practice-day")).toHaveCount(0);
  await expect(card.locator(".practice-injury")).not.toContainText("Ankle");
  const state = await page.evaluate(() => ({
    generation: practiceSnapshotGeneration,
    retained: stagingPracticeLastGoodSnapshot
  }));
  expect(state.generation).toBeGreaterThan(generation);
  expect(state.retained).toBeNull();

  snapshot = nextWeekStagingSnapshot();
  await refreshStagingAt(page, "2026-12-10T15:05:01Z");
  await expect(card.locator(".practice-injury")).toContainText("Knee");
  await expect(card.locator(".practice-day-value").first()).toHaveText("Full");
  await expect(card.locator(".practice-footer")).toContainText("Week 14");
  await expect(card.locator(".practice-opponent")).toHaveText("vs. NYG");
  await expect(card.locator(".practice-sample-label")).toHaveText("STAGING · OFFICIAL PRACTICE REPORTS (BETA)");
  expect(await page.evaluate(() => stagingPracticeLastGoodSnapshot?.week)).toBe(14);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("superseded staging response cannot overwrite the current reporting period", async ({ page }) => {
  let week = 13;
  let snapshot = stagingSnapshot();
  let holdResponse = false;
  const started = deferredResponse();
  const release = deferredResponse();
  const diagnostics = await prepare(page, {
    getNFLWeek: () => week,
    getStagingSnapshot: () => snapshot,
    beforeStagingResponse: async data => {
      if (holdResponse && data.week === 13) {
        started.resolve();
        await release.promise;
      }
    }
  });
  const card = await loadDashboard(
    page, base + "/?injuryPreview=1"
  );
  await expect(card.locator(".practice-injury")).toContainText("Ankle");
  holdResponse = true;
  await page.clock.setFixedTime(new Date(Date.parse(fixedDate) + 300001));
  try {
    await page.evaluate(() => {
      window.pendingSnapshotTest = getStagingPracticeSnapshot().then(
        data => ({ accepted: true, week: data.week }),
        error => ({ accepted: false, message: error.message })
      );
    });
    await started.promise;
    week = 14;
    snapshot = nextWeekStagingSnapshot();
    await page.clock.setFixedTime(new Date("2026-12-10T15:00:00Z"));
    await page.evaluate(() => checkNFLWeekRollover());
    await expect(card.locator(".practice-injury")).toContainText("Knee");
    await expect(card.locator(".practice-footer")).toContainText("Week 14");
  } finally {
    release.resolve();
  }
  const oldResponse = await page.evaluate(() => window.pendingSnapshotTest);
  expect(oldResponse.accepted).toBe(false);
  expect(oldResponse.message).toContain("superseded");
  const cacheState = await page.evaluate(async () => ({
    cachedWeek: (await getStagingPracticeSnapshot()).week,
    retainedWeek: stagingPracticeLastGoodSnapshot?.week,
    error: stagingPracticeRefreshError
  }));
  expect(cacheState.cachedWeek).toBe(14);
  expect(cacheState.retainedWeek).toBe(14);
  expect(cacheState.error).toBeNull();
  await expect(card.locator(".practice-injury")).toContainText("Knee");
  await expect(card.locator(".practice-injury")).not.toContainText("Ankle");
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});
test("automatic practice refresh preserves zero-projection alerts", async ({ page }) => {
  let snapshot = stagingSnapshot();

  const diagnostics = await prepare(page,{
    league:{
      ...league,
      roster_positions:["WR","WR","BN"]
    },
    roster:{
      ...roster,
      players:["123","124"],
      starters:["123","124"]
    },
    players:{
      "123":{
        ...player,
        injury_status:"Questionable"
      },
      "124":{
        ...player,
        player_id:"124",
        full_name:"Zero Projection Receiver",
        injury_status:null
      }
    },
    projections:{
      "123":15,
      "124":0
    },
    getStagingSnapshot:() => snapshot
  });

  await loadRecommendationDashboard(page);

  await openLineupAlerts(page);

  const list = page.locator("#questionableList");
  const card = list.locator(".practice-card");
  const zeroAlert = list.locator(".alert-item").filter({
    hasText:"Zero Projection Receiver"
  });

  await expect(card).toHaveCount(1);

  await expect(
    card.locator(".practice-day-value").first()
  ).toHaveText("Limited");

  await switchAlertView(page,"league");
  const compact = list.locator(".league-alert-practice");
  await expect(compact.locator(".practice-day-value").first()).toHaveText("LP");
  await expect(compact.locator(".practice-source-details")).toBeHidden();
  await expect(compact.locator(".practice-day-value").first()).toHaveCSS("height", "24px");
  await expect(compact.locator(".practice-header")).toHaveCSS("display", "grid");
  await switchAlertView(page,"player");
  await expect(card.locator(".practice-day-value").first()).toHaveText("Limited");

  await expect(zeroAlert).toBeVisible();

  await expect(
    zeroAlert.locator(".tag.orange")
  ).toHaveText("0 PTS");

  await expect(
    page.locator("#questionableCount")
  ).toHaveText("2");

  await expect(
    page.locator("#questionablePlayers")
  ).toHaveText("2");

  const newer = stagingSnapshot();

  newer.generated_at = new Date(
    Date.parse(fixedDate) + 120000
  ).toISOString();

  newer.events[0].status = "FP";

  snapshot = newer;

  const refreshed = await refreshStagingAt(
    page,
    Date.parse(fixedDate) + 300001
  );

  expect(refreshed).toBe(true);

  await expect(
    card.locator(".practice-day-value").first()
  ).toHaveText("Full");

  await expect(card).toHaveCount(1);
  await expect(zeroAlert).toHaveCount(1);
  await expect(zeroAlert).toBeVisible();

  await expect(
    zeroAlert.locator(".tag.orange")
  ).toHaveText("0 PTS");

  await expect(
    page.locator("#questionableCount")
  ).toHaveText("2");

  await expect(
    page.locator("#questionablePlayers")
  ).toHaveText("2");

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("expanded report details remain open during automatic practice refresh", async ({ page }) => {
  const context = await prepareStagingRecoveryTest(page);
  const { card, diagnostics } = context;
  const details = card.locator(".practice-source-details");

  await details.locator(":scope > summary").click();
  await expect(details).toHaveAttribute("open", "");
  await card.evaluate(element => {
    element.dataset.refreshTestMarker = "original";
  });

  const newer = stagingSnapshot();
  newer.generated_at = new Date(Date.parse(fixedDate) + 120000).toISOString();
  newer.events[0].status = "FP";
  context.setSnapshot(newer);

  const refreshed = await refreshStagingAt(page, Date.parse(fixedDate) + 300001);
  expect(refreshed).toBe(true);
  await expect(card.locator(".practice-day-value").first()).toHaveText("Full");
  await expect(card).not.toHaveAttribute("data-refresh-test-marker", "original");
  await expect(details).toHaveAttribute("open", "");
  await expect(details.locator(".practice-explanation")).toBeVisible();
  await expect(details.locator(".practice-report-detail").first()).toContainText("Full");
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("historical roster selection survives practice refresh and NFL week rollover", async ({ page }) => {
  let week = 13;
  let snapshot = stagingSnapshot();
  const diagnostics = await prepare(page, {
    getNFLWeek: () => week,
    getStagingSnapshot: () => snapshot
  });
  const card = await loadDashboard(page, base + "/?injuryPreview=1");
  await expect(card.locator(".practice-injury")).toContainText("Ankle");

  await page.locator("#weeklyFantasyDataSection > summary").click();
  await expect(page.locator("#gameWeek")).toBeVisible();
  await page.locator("#gameWeek").selectOption("12");
  await page.locator("#modeWeekly").click();
  await expect(page.locator("#weeklyFantasyDataSummary")).toContainText("Week 12 · Weekly Rosters Loaded");
  await expect(page.locator("#modeWeekly")).toHaveAttribute("aria-pressed", "true");

  snapshot = stagingSnapshot();
  snapshot.generated_at = new Date(Date.parse(fixedDate) + 120000).toISOString();
  snapshot.events[0].status = "FP";
  await refreshStagingAt(page, Date.parse(fixedDate) + 300001);
  await expect(card.locator(".practice-day-value").first()).toHaveText("Full");
  await expect(page.locator("#gameWeek")).toHaveValue("12");

  week = 14;
  snapshot = nextWeekStagingSnapshot();
  await page.clock.setFixedTime(new Date("2026-12-10T15:00:00Z"));
  await page.evaluate(() => checkNFLWeekRollover());
  await expect(page.locator("#currentWeekStatus")).toContainText("Current NFL week: 14");
  await expect(card.locator(".practice-footer")).toContainText("Week 14");
  await expect(card.locator(".practice-injury")).toContainText("Knee");
  await expect(page.locator("#gameWeek")).toHaveValue("12");
  await expect(page.locator("#modeWeekly")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#weeklyFantasyDataSummary")).toContainText("Week 12 · Weekly Rosters Loaded");
  const selectionState = await page.evaluate(() => ({
    manual: manualWeekSelection,
    mode: rosterMode,
    scores: scoreWeek,
    schedule: selectedScheduleWeek
  }));
  expect(selectionState).toEqual({
    manual: true,
    mode: "weekly",
    scores: 12,
    schedule: 12
  });
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});
test("pending practice refresh cannot repopulate a cleared account", async ({ page }) => {
  let holdResponse = false;
  let snapshot = stagingSnapshot();
  const started = deferredResponse();
  const release = deferredResponse();
  const diagnostics = await prepare(page, {
    getStagingSnapshot: () => snapshot,
    beforeStagingResponse: async () => {
      if (holdResponse) {
        started.resolve();
        await release.promise;
      }
    }
  });
  const card = await loadDashboard(page, base + "/?injuryPreview=1");
  await expect(card.locator(".practice-injury")).toContainText("Ankle");

  snapshot = stagingSnapshot();
  snapshot.generated_at = new Date(Date.parse(fixedDate) + 120000).toISOString();
  snapshot.events[0].status = "FP";
  holdResponse = true;
  await page.clock.setFixedTime(new Date(Date.parse(fixedDate) + 300001));

  try {
    await page.evaluate(() => {
      window.pendingRefreshTest = refreshPracticeReports();
    });
    await started.promise;
    expect(await page.evaluate(() => practiceRefreshInProgress)).toBe(true);
    await page.locator("#accountChip").click();
    await page.locator("#accountSwitch").click();
    await page.route("**/v1/user/another-account", route => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "null" }));
    await page.locator("#sleeperUsername").fill("another-account");
    await page.locator("#loadButton").click();
    await expect(card).toHaveCount(0);
  } finally {
    release.resolve();
  }

  const refreshed = await page.evaluate(() => window.pendingRefreshTest);
  expect(refreshed).toBe(false);
  await expect(card).toHaveCount(0);
  await expect(page.locator("#questionableCount")).toHaveText("--");
  const accountState = await page.evaluate(() => ({
    username: loadedUsername,
    refreshInProgress: practiceRefreshInProgress,
    leagueCount: leagueData.length
  }));
  expect(accountState).toEqual({
    username: "",
    refreshInProgress: false,
    leagueCount: 0
  });
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

function productionSnapshot(
  status = "LP",
  generatedAt = fixedDate
) {
  return {
    season: 2026,
    week: 13,
    season_type: "REG",
    generated_at: generatedAt,
    coverage: { total_players: 1 },
    teams: [{
      team: "PHI",
      freshness: { status: "CURRENT" },
      players: [{
        player: "Example Player",
        position: "WR",
        injury: "Ankle",
        game_status: "Questionable",
        practice: {
          wednesday: {
            status,
            estimated: true
          }
        }
      }]
    }]
  };
}

async function prepareProductionRecoveryTest(page) {
  let snapshot = productionSnapshot();
  let failure = null;
  let productionRequests = 0;
  let stagingRequests = 0;

  const diagnostics = await prepare(page, {
    getProductionSnapshot: () => snapshot,
    getProductionFailure: () => failure
  });

  page.on("request", request => {
    const path = new URL(request.url()).pathname;

    if (path === "/nfl_injuries_combined.json") {
      productionRequests++;
    }

    if (path === "/nfl_injuries_staging.json") {
      stagingRequests++;
    }
  });

  const card = await loadDashboard(page, base);

  await expect(
    card.locator(".practice-sample-label")
  ).toHaveText("OFFICIAL NFL PRACTICE DATA · SNAPSHOT");

  await expect(
    card.locator(".practice-day-value").first()
  ).toHaveText("Limited");

  await expect(
    card.locator(".practice-day").first()
  ).toContainText("Estimated");

  await expect(
    card.locator(".practice-injury")
  ).toHaveText("Ankle");

  await expect(
    card.locator(".practice-footer")
  ).toContainText("Historical snapshot — not live");

  await expect(
    card.locator(".practice-refresh-warning")
  ).toBeHidden();

  expect(await page.evaluate(
    () => NFL_STAGING_PREVIEW
  )).toBe(false);

  return {
    card,
    diagnostics,

    setSnapshot(value) {
      snapshot = value;
    },

    setFailure(value) {
      failure = value;
    },

    getProductionRequests() {
      return productionRequests;
    },

    getStagingRequests() {
      return stagingRequests;
    }
  };
}

async function expectRetainedProductionData(
  card,
  originalFooter
) {
  await expect(
    card.locator(".practice-day-value").first()
  ).toHaveText("Limited");

  await expect(
    card.locator(".practice-day").first()
  ).toContainText("Estimated");

  await expect(
    card.locator(".practice-injury")
  ).toHaveText("Ankle");

  await expect(
    card.locator(".practice-footer")
  ).toHaveText(originalFooter);

  await expect(
    card.locator(".practice-sample-label")
  ).toHaveText("OFFICIAL NFL PRACTICE DATA · SNAPSHOT");

  await expect(
    card.locator(".practice-refresh-warning")
  ).toBeVisible();

  await expect(
    card.locator(".practice-refresh-warning")
  ).toHaveText(
    "Refresh unavailable · Previous snapshot retained"
  );
}

test("production refresh preserves valid data during retrieval failures and older snapshots", async ({ page }) => {
  const context = await prepareProductionRecoveryTest(page);
  const { card, diagnostics } = context;

  const originalFooter = await card.locator(
    ".practice-footer"
  ).textContent();

  const initialRequests = context.getProductionRequests();

  await card.locator(
    ".practice-source-details summary"
  ).click();

  context.setFailure("HTTP_503");

  await refreshStagingAt(
    page,
    Date.parse(fixedDate) + 300001
  );

  await expectRetainedProductionData(card, originalFooter);

  await expect(
    card.locator(".practice-report-metadata")
  ).toContainText("Injury JSON HTTP 503");

  expect(context.getProductionRequests())
    .toBe(initialRequests + 1);

  context.setFailure("MALFORMED_JSON");

  await refreshStagingAt(
    page,
    Date.parse(fixedDate) + 600002
  );

  await expectRetainedProductionData(card, originalFooter);

  const malformedError = await page.evaluate(
    () => practiceSnapshotRefreshError
  );

  expect(typeof malformedError).toBe("string");
  expect(malformedError.length).toBeGreaterThan(0);
  expect(malformedError).not.toContain("HTTP 503");

  await expect(
    card.locator(".practice-report-metadata")
  ).toContainText(malformedError);

  expect(context.getProductionRequests())
    .toBe(initialRequests + 2);

  context.setFailure(null);

  context.setSnapshot(
    productionSnapshot(
      "DNP",
      new Date(Date.parse(fixedDate) - 60000).toISOString()
    )
  );

  await refreshStagingAt(
    page,
    Date.parse(fixedDate) + 900003
  );

  await expectRetainedProductionData(card, originalFooter);

  await expect(
    card.locator(".practice-report-metadata")
  ).toContainText("Older practice snapshot rejected");

  expect(context.getProductionRequests())
    .toBe(initialRequests + 3);

  const retained = await page.evaluate(() => ({
    timestamp: practiceLastGoodSnapshot?.generated_at,
    status: practiceLastGoodSnapshot?.teams[0]
      .players[0].practice.wednesday.status
  }));

  expect(retained).toEqual({
    timestamp: fixedDate,
    status: "LP"
  });

  await expect(
    card.locator(".practice-source-details")
  ).toHaveAttribute("open", "");

  await expect(
    page.locator("#status")
  ).toContainText("Loaded 1 of 1 leagues");

  await expect(
    page.locator("#questionableCount")
  ).toHaveText("1");

  expect(context.getStagingRequests()).toBe(0);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("production refresh recovers and preserves snapshot transparency", async ({ page }) => {
  const context = await prepareProductionRecoveryTest(page);
  const { card, diagnostics } = context;

  const originalFooter = await card.locator(
    ".practice-footer"
  ).textContent();

  const initialRequests = context.getProductionRequests();

  await card.locator(
    ".practice-source-details summary"
  ).click();

  context.setFailure("HTTP_503");

  await refreshStagingAt(
    page,
    Date.parse(fixedDate) + 300001
  );

  await expectRetainedProductionData(card, originalFooter);

  const newer = productionSnapshot(
    "FP",
    new Date(Date.parse(fixedDate) + 540000).toISOString()
  );

  context.setSnapshot(newer);
  context.setFailure(null);

  const recovered = await refreshStagingAt(
    page,
    Date.parse(fixedDate) + 600002
  );

  expect(recovered).toBe(true);

  await expect(
    card.locator(".practice-day-value").first()
  ).toHaveText("Full");

  await expect(
    card.locator(".practice-day").first()
  ).toContainText("Estimated");

  await expect(
    card.locator(".practice-injury")
  ).toHaveText("Ankle");

  await expect(
    card.locator(".practice-refresh-warning")
  ).toBeHidden();

  await expect(
    card.locator(".practice-footer")
  ).not.toHaveText(originalFooter);

  await expect(
    card.locator(".practice-footer")
  ).toContainText("Historical snapshot — not live");

  await expect(
    card.locator(".practice-sample-label")
  ).toHaveText("OFFICIAL NFL PRACTICE DATA · SNAPSHOT");

  await expect(
    card.locator(".practice-source-details")
  ).toHaveAttribute("open", "");

  await expect(
    card.locator(".practice-report-metadata")
  ).not.toContainText("Refresh detail:");

  const recoveryState = await page.evaluate(() => ({
    error: practiceSnapshotRefreshError,
    timestamp: practiceLastGoodSnapshot?.generated_at,
    status: practiceLastGoodSnapshot?.teams[0]
      .players[0].practice.wednesday.status,
    staging: NFL_STAGING_PREVIEW
  }));

  expect(recoveryState).toEqual({
    error: null,
    timestamp: newer.generated_at,
    status: "FP",
    staging: false
  });

  await expect(
    page.locator("#questionableCount")
  ).toHaveText("1");

  expect(context.getProductionRequests())
    .toBe(initialRequests + 2);

  expect(context.getStagingRequests()).toBe(0);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 320, height: 700 }
]) {
  test(`practice card fits ${viewport.width}px viewport`, async ({ page }) => {
    await page.setViewportSize(viewport);

    const diagnostics = await prepare(page);

    const card = await loadDashboard(
      page, base + "/?injuryPreview=1"
    );

    await expect(
      card.locator(".practice-injury")
    ).toContainText("Ankle");

    const dimensions = await card.evaluate(element => ({
      width: element.clientWidth,
      contentWidth: element.scrollWidth,
      left: element.getBoundingClientRect().left,
      right: element.getBoundingClientRect().right,
      viewport: window.innerWidth
    }));

    expect(dimensions.contentWidth)
      .toBeLessThanOrEqual(dimensions.width + 1);

    expect(dimensions.left)
      .toBeGreaterThanOrEqual(0);

    expect(dimensions.right)
      .toBeLessThanOrEqual(dimensions.viewport + 1);

    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

for (const width of [320, 1440]) {
  test(`MNM.1 shared exposure cards at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await prepare(page,{exposureFixtures:true});
    await page.goto(base);
    await page.evaluate(() => {
      playerDatabase = {'123':{full_name:'Example Player',position:'WR',team:'PHI',injury_status:'Questionable'}};
      const host = document.getElementById('mondayMiraclesPlayers');
      // Isolate the component from the Monday-only feature gate.
      document.body.append(host);
      renderMondayMiraclesPlayers([{leagueId:'1',leagueName:'Example League',myMonday:[{id:'123',name:'Example Player',position:'WR',team:'PHI',points:0}],opponentMonday:[]}]);
    });
    const card=page.locator('#mondayMiraclesPlayers .exposure-player');
    await expect(card.locator('.pos-wr')).toHaveText('WR');
    await expect(card.locator('.status-q').first()).toHaveText('Q');
    await card.locator('summary').click();
    await expect(card).toHaveAttribute('open','');
    await expect(card.locator('.exposure-league')).toContainText('Example League');
    await expect(card.locator('.exposure-league .exposure-score')).toHaveText('0.00');
    expect(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  });
}

test('MNM.1A waits for player directory and loads on expansion without duplicate requests', async ({page}) => {
  await prepare(page);
  await loadRecommendationDashboard(page);
  await page.clock.setFixedTime(new Date('2026-12-07T18:00:00Z'));
  await page.route('**/v1/league/100/matchups/13', route => route.fulfill({json:[
    {roster_id:1,matchup_id:1,starters:['123'],players_points:{'123':0},points:10},
    {roster_id:2,matchup_id:1,starters:[],points:5}
  ],headers:{'Access-Control-Allow-Origin':'*'}}));
  const before=await page.evaluate(async()=>{
    const saved=playerDatabase;
    playerDatabase=null;
    for(const game of currentSchedule.values()) game.date='2026-12-08T01:15:00Z';
    const before=mondayMiraclesRequest;
    await loadMondayNightMiracles();
    if(mondayMiraclesRequest!==before) throw new Error('Requested before player directory ready');
    playerDatabase=saved;
    renderMondayNightMiracles();
    return before;
  });
  await page.locator('#mondayMiraclesSection > summary').click();
  await expect(page.locator('#mondayMiraclesSectionSummary')).toContainText('1 Monday matchups');
  await expect(page.locator('#mondayMiraclesStatus')).toBeHidden();
  await page.locator('.monday-players-heading').click();
  await expect(page.locator('.monday-players-section')).not.toHaveAttribute('open','');
  await page.locator('#mondayMiraclesSection > summary').click();
  await page.locator('#mondayMiraclesSection > summary').click();
  expect(await page.evaluate(()=>mondayMiraclesRequest)).toBe(before+1);
  await page.route('**/v1/league/100/matchups/13', route => route.fulfill({status:503,headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.locator('#mondayMiraclesMatchups .mnm-logo-refresh').first().click();
  await expect(page.locator('#mondayMiraclesStatus')).toContainText('Previous results preserved');
  await expect(page.locator('#mondayMiraclesSectionSummary')).toContainText('1 Monday matchups');
  await expect(page.locator('.monday-players-section')).not.toHaveAttribute('open','');
});

for (const width of [320, 390, 1440]) {
  test(`MNM.2–3 branded matchup card and live refresh at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await prepare(page);
    await page.goto(base);
    await page.waitForFunction(()=>currentDataReady);
    const make = async () => page.evaluate(() => {
      loadedUsername = 'mnm-card-fixture';
      currentNFLWeek = 13;
      currentDataReady = true;
      currentProjections = new Map([['barner',10],['lamb',19.37]]);
      const section = $('mondayMiraclesSection'); section.open = true;
      const makePlayer=(id,name,position,team,opponent,home)=>({id,name,position,team,opponent,home,gameState:'Scheduled',kickoff:Date.parse('2026-12-08T01:15:00Z'),gameId:'game-1',points:0});
      window.mnmCardFixture={leagueId:'mnm-league',leagueName:'Royal Rumble',myRosterId:1,opponentRosterId:2,matchupId:3,myTeamName:'Skol33',opponentTeamName:'A long opponent team name that wraps on narrow screens',myRecord:'8-4',opponentRecord:'6-6',myRank:3,opponentRank:7,leagueSize:12,myPoints:121.88,opponentPoints:113.6,myMonday:[makePlayer('barner','AJ Barner','TE','SEA','DAL',true)],opponentMonday:[makePlayer('lamb','CeeDee Lamb','WR','DAL','SEA',false)]};
      window.mnmCardFixture.fullLineup=[{slot:"SUPER_FLEX",mine:{name:"Matthew Stafford",points:0},opponent:{name:"Kirk Cousins",points:null}}];
      renderMondayMiraclesMatchups([window.mnmCardFixture]);
    });
    // Set the date after the ordinary fixture startup has settled.
    await page.clock.setFixedTime(new Date('2026-12-07T23:00:00Z'));
    await make();
    const card=page.locator('#mondayMiraclesMatchups .mnm-card');
    await expect(card.locator('.mnm-league-name')).toHaveText('Royal Rumble');
    await expect(card.locator('.mnm-margin-number')).toHaveText('+8.28');
    await expect(card.locator('.mnm-projection')).toContainText('-1.09');
    await expect(card.locator('.mnm-challenge-text')).toContainText('8.27');
    await expect(card.getByRole('button',{name:'Refresh Scores'})).toHaveCount(1);
    await expect(card.locator('.mnm-logo')).toHaveAttribute('src','scc-mnm-logo.webp');
    await expect.poll(()=>card.locator('.mnm-logo').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
    await card.locator('.mnm-card-details:not(.mnm-full-lineup) > summary').click();
    await expect(card.locator('.mnm-full-lineup')).not.toHaveAttribute('open','');
    await card.locator('.mnm-full-lineup > summary').click();
    await expect(card.locator('.mnm-lineup-row strong')).toHaveText(['0.00','—']);
    await page.evaluate(()=>{
      const m=window.mnmCardFixture;m.myPoints=131.68;m.opponentPoints=126;
      for(const [p,points] of [[m.myMonday[0],9.8],[m.opponentMonday[0],12.4]]){p.gameState='Live';p.points=points;p.progress={quarter:'Q2',time_remaining:'05:21'};}
      renderMondayMiraclesMatchups([m]);
    });
    await expect(card.locator('.mnm-margin-number')).toHaveText('+5.68');
    await expect(card.locator('.mnm-games')).toContainText('05:21');
    await expect(card.locator('.mnm-team-mine .mnm-tonight')).toHaveText('Tonight: +9.80');
    await expect(card.locator('.mnm-projection')).toBeHidden();
    await expect(card.locator('.mnm-card-details:not(.mnm-full-lineup)')).toHaveAttribute('open','');
    await expect(card.locator('.mnm-full-lineup')).toHaveAttribute('open','');
    expect(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  });
}

for (const width of [320, 390]) {
  test(`MNM hotfix: filtered leagues leave no empty cards, one type icon, no overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await prepare(page);
    await page.goto(base);
    await page.waitForFunction(() => currentDataReady);
    await page.clock.setFixedTime(new Date('2026-12-07T23:00:00Z'));
    await page.evaluate(() => {
      loadedUsername = 'mnm-filter-fixture';
      currentNFLWeek = 13;
      document.querySelector('[data-tab="live"]')?.click();
      $('mondayMiraclesSection').open = true;
      const starter = (id, team, opponent, home) => ({ id, name: id, position: 'WR', team, opponent, home, gameState: 'Scheduled', kickoff: Date.parse('2026-12-08T01:15:00Z'), gameId: 'g', points: 0 });
      const league = (leagueId, leagueName) => ({ leagueId, leagueName, myRosterId: 1, opponentRosterId: 2, matchupId: 3, myTeamName: 'Mine', opponentTeamName: 'Theirs', myRecord: '8-4', opponentRecord: '6-6', myRank: 3, opponentRank: 7, leagueSize: 12, myPoints: 101, opponentPoints: 100, myMonday: [starter('a', 'SEA', 'DAL', true)], opponentMonday: [starter('b', 'DAL', 'SEA', false)], fullLineup: [] });
      leagueData = ['a', 'b', 'c'].map(id => ({ league: { league_id: id, name: `League ${id}`, settings: { type: 2 } } }));
      window.mnmLeagues = [league('a', 'A very long league name that can never fit on one phone line'), league('b', 'League b')];
      renderMondayMiraclesMatchups(window.mnmLeagues);
      renderMondayMiraclesMatchups(window.mnmLeagues);
    });
    const cards = page.locator('#mondayMiraclesMatchups .mnm-card');
    const heading = page.locator('#mondayMiraclesMatchups > h3');
    await expect(cards).toHaveCount(2);
    for (const card of await cards.all()) {
      await expect(card.locator('.mnm-league-name .league-type-icon')).toHaveCount(1);
      expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      const [box, logo] = await Promise.all([card.boundingBox(), card.locator('.mnm-logo-refresh').boundingBox()]);
      expect(logo.x + logo.width).toBeLessThanOrEqual(box.x + box.width);
    }
    // League a hidden by a filter: no placeholder, and its place returns with it.
    await page.evaluate(() => renderMondayMiraclesMatchups([window.mnmLeagues[1]]));
    await expect(cards).toHaveCount(1);
    await expect(heading).toHaveText('Matchups to Watch · 1');
    await page.evaluate(() => renderMondayMiraclesMatchups(window.mnmLeagues));
    await expect(cards.first().locator('.mnm-league-name')).toHaveAttribute('title', /^A very long/);
    // League b's request failed: its card says which league is missing.
    await page.evaluate(() => renderMondayMiraclesMatchups([window.mnmLeagues[0]], ['b']));
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(1).locator('.mnm-league-name')).toHaveText('League b');
    await expect(cards.nth(1).locator('.mnm-lifecycle')).toHaveText('Data unavailable');
    await expect(cards.nth(1).locator('.mnm-teams')).toBeHidden();
    expect(await cards.nth(1).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });
}

for (const width of [320, 390]) {
  test(`BESTBALL.1 Monday card shows what each player must beat at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await prepare(page);
    await page.goto(base);
    await page.waitForFunction(() => currentDataReady);
    await page.clock.setFixedTime(new Date('2026-12-07T23:00:00Z'));
    const draw = (state, points) => page.evaluate(([state, points]) => {
      loadedUsername = 'best-ball-fixture';
      currentNFLWeek = 13;
      currentProjections = new Map([['late', 9], ['foe', 4]]);
      document.querySelector('[data-tab="live"]')?.click();
      $('mondayMiraclesSection').open = true;
      const league = { league_id: 'bb', name: 'Best Ball Fixture', roster_positions: ['WR', 'FLEX', 'BN'], settings: { type: 2, best_ball: 1 } };
      const info = { done1: 'WR', done2: 'RB', late: 'WR', hurt: 'WR', foe1: 'WR', foe2: 'RB', foe: 'RB' };
      const records = [
        { roster_id: 1, matchup_id: 1, points: 0, starters: ['late', 'hurt'], players: ['done1', 'done2', 'late', 'hurt'], players_points: { done1: 20, done2: 10, late: points, hurt: 0 } },
        { roster_id: 2, matchup_id: 1, points: 0, starters: ['foe', '0'], players: ['foe1', 'foe2', 'foe'], players_points: { foe1: 22, foe2: 12, foe: 0 } }];
      const m = MondayNightMiracles.buildMatchup({ league, mine: records[0], records, myRoster: null,
        getPlayer: id => ({ id, name: `Player ${id}`, position: info[id], eligible: [info[id]], team: ['late', 'hurt', 'foe'].includes(id) ? 'SEA' : 'SF', injury: id === 'hurt' ? 'IR' : '—' }),
        getGame: team => team === 'SEA' ? { id: 'g', state, date: '2026-12-08T01:15:00Z', opponent: 'DAL', home: true } : { id: 's', state: 'Final', date: '2026-12-06T18:00:00Z' } });
      renderMondayMiraclesMatchups([{ ...m, myTeamName: 'Mine', opponentTeamName: 'Theirs', leagueSize: 12 }]);
    }, [state, points]);
    await draw('Scheduled', 0);
    const card = page.locator('#mondayMiraclesMatchups .mnm-card');
    await expect(card.locator('.mnm-best-ball')).toBeVisible();
    await expect(card.locator('.mnm-total')).toHaveText(['30.00', '34.00']);
    await expect(card.locator('.mnm-starters-mine .mnm-player-note').first()).toHaveText('Counts above 10.00');
    await expect(card.locator('.mnm-starters-mine .mnm-player-note').last()).toContainText('not playing');
    await expect(card.locator('.mnm-challenge-text')).toHaveText('You trail by 4.00. Player late alone needs 14.01 to take the lead if their score holds.');
    await draw('Live', 7.5);
    await expect(card.locator('.mnm-starters-mine .mnm-player-note').first()).toHaveText('2.50 short of counting');
    await draw('Live', 16);
    await expect(card.locator('.mnm-starters-mine .mnm-player-note').first()).toHaveText('Counts · adds 6.00');
    await expect(card.locator('.mnm-total').first()).toHaveText('36.00');
    await expect(card.locator('.mnm-team-mine .mnm-tonight')).toHaveText('Tonight: +6.00');
    expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.setViewportSize({ width, height: 1000 });
  });
}

// Reproduce a season feed stuck at pre_game while weekly scores have moved live.
function liveLagWeekly(week) {
  const rows = weeklySchedule(week);
  if (week === 13) {
    const game = rows[0];
    game.status = 'in_progress';
    Object.assign(game.metadata,{status:'inprogress',has_started:true,is_in_progress:true,is_over:false,quarter:'Q1',time_remaining:'09:30'});
  }
  return rows;
}

test('dashboard reconciles persistent live status lag and keeps kickoff locked', async ({page}) => {
  const diagnostics = await prepare(page,{getWeeklySchedule:liveLagWeekly});
  await page.clock.setFixedTime(new Date('2026-12-07T23:00:00Z'));
  await page.goto(base);
  await expect(page.locator('#currentWeekStatus')).toContainText('Weekly scores used for delayed season game status');
  const state = await page.evaluate(() => {
    const live = [...currentSchedule.entries()].find(([,g])=>g.state==='Live');
    return {verified:hasVerifiedNFLSchedule(13,currentSchedule),lag:currentSchedule.statusLagCount,locked:live?timing(live[0],currentSchedule):null};
  });
  expect(state).toEqual({verified:true,lag:1,locked:'locked'});
  expect(diagnostics.errors).toEqual([]);
});

for (const width of [320, 1280]) {
  test(`an unclear live game hides the schedule, says so and recovers by itself at ${width}px`, async ({page}) => {
    let wording = 'mystery', requests = 0;
    const diagnostics = await prepare(page,{getWeeklySchedule:week => {
      requests++;
      const rows = liveLagWeekly(week);
      if (week === 13) Object.assign(rows[0].metadata,{status:wording});
      return rows;
    }});
    await page.setViewportSize({width,height:844});
    await page.clock.setFixedTime(new Date('2026-12-07T23:00:00Z'));
    await page.goto(base);
    await page.locator('#sleeperUsername').fill('browser-test');
    await page.locator('#loadButton').click();
    const summary = page.locator('#weeklyFantasyDataSummary');
    await expect(summary).toHaveText(/NFL schedule unverified · trying again$/,{timeout:20000});
    expect(await page.evaluate(() => [currentDataReady,currentSchedule.size])).toEqual([false,0]);
    await expect.poll(() => page.evaluate(() => $('scheduleStatus').textContent),{timeout:20000}).toContain('Schedule unavailable');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // The wording Sleeper really sent, with every other sign saying live.
    wording = 'in_game';
    await page.evaluate(() => retryCurrentData());
    await expect(summary).not.toContainText('unverified');
    expect(await page.evaluate(() => [currentDataReady,hasVerifiedNFLSchedule(13,currentSchedule),selectedScheduleWeek])).toEqual([true,true,13]);
    // Nothing left to retry.
    const before = requests;
    await page.evaluate(() => retryCurrentData());
    expect(requests).toBe(before);
    expect(diagnostics.errors).toEqual([]);
  });
}

test('quick schedule retries stop after five minutes', async ({page}) => {
  await prepare(page);
  await page.goto(base);
  await expect(page.locator('#currentWeekStatus')).toContainText('Current NFL week: 13');
  const tries = await page.evaluate(async () => {
    let count = 0;
    const original = getData;
    getData = async url => { if (url.endsWith('/state/nfl')) { count++; throw new Error('offline'); } return original(url); };
    currentDataReady = false;
    currentDataError = 'Current schedule or projections unavailable.';
    for (let i = 0; i < 14; i++) await retryCurrentData();
    return count;
  });
  expect(tries).toBe(10);
});

test('GameDay loads live game after persistent season status lag',async ({page})=>{
  const diagnostics = await prepare(page,{getWeeklySchedule:liveLagWeekly,exposureFixtures:true});
  await page.clock.setFixedTime(new Date('2026-12-07T23:00:00Z'));
  await page.goto(base);
  await page.locator('#tabbtn-live').click();
  await expect(page.locator('#gamedaySectionSummary')).toContainText('Week 13');
  await expect(page.locator('#gamedayStatus')).toContainText('Weekly scores used for delayed season game status');
  await expect(page.locator('#gamedayPanel .game-state.live').filter({hasText:'Q1'})).toHaveText('Q1 · 09:30');
  await expect(page.locator('.gameday-day.is-live')).toHaveAttribute('aria-pressed','true');
  expect(diagnostics.errors).toEqual([]);
});

for (const width of [320, 390, 1440]) {
  test(`theme selector persists and fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await prepare(page);
    await page.goto(base);
    const light = page.getByRole('button', { name: 'Light mode', exact: true });
    const dark = page.getByRole('button', { name: 'Dark mode', exact: true });
    await expect(dark).toHaveAttribute('aria-pressed', 'true');
    await expect(dark.locator('img')).toHaveJSProperty('complete', true);
    expect(await dark.locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await light.click();
    await expect(light).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(245, 244, 249)');
    const bounds = await page.locator('.theme-selector').boundingBox();
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await page.reload();
    await expect(light).toHaveAttribute('aria-pressed', 'true');
    await dark.focus();
    await page.keyboard.press('Enter');
    await expect(dark).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(16, 19, 25)');
  });
}

test('theme follows system until explicit selection', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await prepare(page);
  await page.goto(base);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Light mode', exact: true }).click();
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

// ICEMAN.1 — account-gated, presentation-only variant.
async function loadIcemanAccount(page, username = 'formrfrogtownr') {
  if (await page.locator('#accountChip').isVisible()) {
    await page.locator('#accountChip').click();
    await page.locator('#accountSwitch').click();
  }
  await page.locator('#sleeperUsername').fill(username);
  await page.locator('#loadButton').click();
  await expect(page.locator('#loadButton')).toBeEnabled();
}

for (const width of [320, 390, 1440]) {
  test(`Iceman account, celebration and cleanup at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
    const diagnostics = await prepare(page, { icemanAccount: true });
    await page.goto(base);
    await page.getByRole('button', { name: 'Light mode', exact: true }).click();
    await page.locator('#sleeperUsername').fill('formrfrogtownr');
    await expect(page.getByRole('button', { name: 'Light mode', exact: true })).toBeVisible();
    await loadIcemanAccount(page, 'FormrFrogtownr');
    const root = page.locator('html');
    const bears = page.getByRole('button', { name: 'Chicago Bears mode' });
    const dark = page.getByRole('button', { name: 'Dark mode', exact: true });
    await expect(root).toHaveAttribute('data-theme', 'dark');
    await expect(dark).toHaveAttribute('aria-pressed', 'true');
    // NAV.1A: Caleb Williams on the Players tab for the Bears account.
    await expect(page.locator('#playersTabIcon')).toHaveAttribute('data-player','Caleb Williams');
    await expect(page.locator('#playersTabIcon')).toHaveClass(/has-player-head/);
    await expect(bears.locator('img')).toHaveAttribute('src', 'https://sleepercdn.com/images/team_logos/nfl/chi.png');
    await expect(bears.locator('img')).toBeVisible();
    const bounds = await page.locator('.theme-selector').boundingBox();
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await expect(page.locator('#scc-iceman')).toHaveCount(0);
    await bears.click();
    await expect(root).toHaveAttribute('data-theme', 'bears');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(11, 22, 42)');
    const overlay = page.getByRole('dialog', { name: 'Iceman celebration' });
    await expect(overlay).toBeVisible();
    await expect(overlay.locator('img')).toHaveAttribute('src', 'iceman-player.webp');
    await expect.poll(() => overlay.locator('img').evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(overlay.locator('canvas')).toHaveCount(2);
    await expect(page.locator('#appHeader')).toHaveJSProperty('inert', true);
    await page.evaluate(() => window.SCCIceman.play(document.querySelector('[data-theme-choice="light"]')));
    await expect(overlay).toHaveCount(1);
    if (width === 1440) {
      await expect(overlay).toHaveCount(0, { timeout: 12000 });
    } else {
      await page.keyboard.press('Escape');
      await expect(overlay).toHaveCount(0);
    }
    await expect(bears).toBeFocused();
    await expect(bears).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#appHeader')).toHaveJSProperty('inert', false);
    // NAV.1: the page itself never scrolls (each tab does), so check that the
    // celebration put back the body's own overflow style.
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
    await expect(page.locator('#tab-today')).toHaveCSS('overflow-y', 'auto');
    await bears.click();
    await expect(overlay).toHaveCount(0);
    await dark.click();
    await expect(root).toHaveAttribute('data-theme', 'dark');
    await bears.click();
    await overlay.getByRole('button', { name: /Skip celebration/ }).click();
    await expect(overlay).toHaveCount(0);
    await loadIcemanAccount(page, 'browser-test');
    await expect(page.getByRole('button', { name: 'Light mode', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(overlay).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('scc.theme'))).toBe('light');
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test('Iceman reduced motion and missing logo fallback', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await prepare(page, { icemanAccount: true, icemanLogoFailure: true });
  await page.goto(base);
  await loadIcemanAccount(page);
  const bears = page.getByRole('button', { name: 'Chicago Bears mode' });
  await expect(bears.getByText('CHI', { exact: true })).toBeVisible();
  await bears.click();
  const overlay = page.getByRole('dialog', { name: 'Iceman celebration' });
  await expect(overlay).toHaveClass('reduced');
  await expect(overlay.locator('img')).toHaveAttribute('src', 'iceman-player-still.png');
  await expect(overlay.locator('canvas').first()).toBeHidden();
  await expect(overlay).toHaveCount(0, { timeout: 5000 });
  await expect(bears).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Light mode', exact: true })).toBeVisible();
  await expect(page.locator('#scc-iceman')).toHaveCount(0);
});

for (const failure of ['icemanLookupFailure', 'icemanRosterFailure']) {
  test(`Iceman stays locked on ${failure}`, async ({ page }) => {
    await prepare(page, { icemanAccount: true, [failure]: true });
    await page.goto(base);
    await loadIcemanAccount(page);
    await expect(page.getByRole('button', { name: 'Light mode', exact: true })).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-iceman-account', '');
    await expect(page.locator('#scc-iceman')).toHaveCount(0);
  });
}

test('Iceman deployment includes exact public assets', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { preparePages } = require('./prepare_command_center_pages.js');
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-iceman-'));
  try {
    const destination = path.join(temporary, 'site');
    const files = preparePages(__dirname, destination);
    for (const name of ['iceman.js', 'iceman.css', 'iceman-player.webp', 'iceman-player-still.png']) {
      expect(files).toContain(name);
      expect(fs.readFileSync(path.join(destination, name)).equals(fs.readFileSync(path.join(__dirname, name)))).toBe(true);
    }
  } finally { fs.rmSync(temporary, { recursive: true, force: true }); }
});

// UI-IMPROVE.1: compact alerts, progressive disclosure and commissioner roles.
for (const width of [320,390,1440]) {
  test(`UI-IMPROVE.2 alert styling at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    const diagnostics = await prepare(page,{alertLogoFailure:width === 320});
    const card = await loadDashboard(page, base + "/?injuryPreview=1");
    await expect(card.locator(".exposure-position")).toHaveText("WR");
    await expect(card.locator(".tag.orange")).toHaveText("Q");
    await expect(card.locator(".tag.orange")).toHaveAttribute("aria-label","Questionable");
    await expect(card.locator(".practice-injury")).toHaveText("Ankle");
    await expect(card.locator(".practice-day-value").first()).toHaveText("Limited");
    await expect(card.locator(".practice-player-name + .practice-player-meta")).toContainText("vs. DAL");
    // UI-REDESIGN.1 header: name line, game line, then Q in front of the injury.
    expect(await card.locator(".alert-card-main").evaluate(el => {
      const box = selector => el.querySelector(selector).getBoundingClientRect();
      const identity = box('.practice-player-name'), game = box('.practice-matchup');
      const tags = box('.tags'), injury = box('.practice-injury');
      return game.top >= identity.bottom - 1 &&
        tags.top >= game.bottom - 1 && injury.left >= tags.right - 1 &&
        Math.abs((tags.top + tags.bottom) / 2 - (injury.top + injury.bottom) / 2) <= 2;
    })).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 320) await expect(card.locator(".alert-player-name + .alert-team-fallback")).toHaveText("PHI");
    else await expect(card.locator(".alert-player-name + .alert-team-logo")).toHaveAttribute("src", /\/phi\.png$/);
    await switchAlertView(page,"league");
    const compact = page.locator("#questionableList .league-alert-practice");
    await expect(compact.locator(".exposure-position")).toHaveText("WR");
    await expect(compact.locator(".tag.orange")).toHaveText("Q");
    await expect(compact.locator(".tag.orange")).toHaveAttribute("aria-label", "Questionable");
    await expect(compact.locator(".practice-player-meta")).toContainText("vs. DAL");
    await expect(compact.locator(".practice-day-value").first()).toHaveText("LP");
    await expect(compact.locator(".compact-trend-label")).toHaveText("Trend uncertain");
    await expect(compact.locator(".compact-trend-symbol")).toHaveText("ⓘ");
    await expect(compact.locator(".compact-trend-symbol")).toHaveAttribute("aria-hidden", "true");
    expect(await compact.locator(".league-alert-middle").evaluate(el => el.firstElementChild.classList.contains("practice-days"))).toBe(true);
    await expect(compact.locator(".practice-matchup")).toContainText("vs. DAL");
    expect(await compact.locator(".practice-header").evaluate(el => {
      const box = selector => el.querySelector(selector).getBoundingClientRect();
      const name = box('.league-alert-identity'), game = box('.practice-matchup');
      const days = box('.practice-days'), injury = box('.league-alert-injury-status');
      return game.left >= name.right - 1 && days.top >= name.bottom - 1 && injury.left >= days.right - 1;
    })).toBe(true);
    await expect(page.locator("#questionableList .league-alert-count")).toHaveCount(0);
    if (width === 320) await expect(compact.locator(".alert-team-fallback")).toHaveText("PHI");
    else await expect(compact.locator(".alert-team-logo")).toHaveAttribute("src", /\/phi\.png$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

for (const scenario of ["commissioner","member","unavailable"]) {
  test(`UI-IMPROVE.1 portfolio commissioner ${scenario}`, async ({page}) => {
    let requests = 0;
    const diagnostics = await prepare(page,{
      onLeagueUsersRequest:()=>requests++,
      commissionerFailure:scenario === "unavailable",
      leagueUsers:[{user_id:"200",is_owner:scenario === "commissioner"},{user_id:"201",is_owner:true}]
    });
    await loadDashboard(page,base);
    const initialRequests = requests;
    await page.locator("#portfolioSection > summary").click();
    await expect.poll(()=>requests).toBe(initialRequests+1);
    await expect.poll(()=>page.evaluate(()=>commissionerRunning)).toBe(false);
    // COMPACT-ROWS.1: no indicator on the collapsed row; the tag shows in the open panel.
    const row = page.locator('#portfolioStandings [data-portfolio-league="100"]');
    await expect(row.locator(".commissioner-dot, .commissioner-tag")).toHaveCount(0);
    const tags = page.locator("#portfolio-detail-100 .commissioner-tag");
    await row.click();
    await expect(tags).toHaveCount(scenario === "commissioner" ? 1 : 0);
    if (scenario === "commissioner") await expect(tags).toHaveText("Commissioner");
    else await expect(page.locator("#portfolio-detail-100 .portfolio-league-head")).toBeHidden();
    await page.locator("#portfolioSection > summary").click();
    await page.locator("#portfolioSection > summary").click();
    await expect.poll(()=>page.evaluate(()=>commissionerRunning)).toBe(false);
    expect(requests).toBe(initialRequests+1);
    await setLeagueTile(page,"redraft",false);
    await expect(tags).toHaveCount(0);
    await setLeagueTile(page,"redraft",true);
    await expect(tags).toHaveCount(scenario === "commissioner" ? 1 : 0);
    expect(requests).toBe(initialRequests+1);
    expect(diagnostics.errors).toEqual([]);
  });
}

test("UI-IMPROVE.1 Auto-Sub labels preserve raw setting semantics",async ({page})=>{
  await prepare(page);
  await page.goto(base);
  const labels = await page.evaluate(()=>[0,"0",1,"1",null,undefined,2].map(value=>autoSubRuleSummary({max_subs:2,sub_start_time_eligibility:1,sub_lock_if_starter_active:value})).map(value=>value.split(" · ").at(-1)));
  expect(labels).toEqual(["Unused sub can unlock","Unused sub can unlock","Unused sub stays locked","Unused sub stays locked","Sub lock rule unknown","Sub lock rule unknown","Sub lock rule unknown"]);
});

test("UI-IMPROVE.1 dashboard mobile top spacing",async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await prepare(page);
  await page.goto(base);
  // NAV.1: the app header carries the top spacing.
  expect(await page.locator("#appHeader").evaluate(el=>parseFloat(getComputedStyle(el).paddingTop))).toBeGreaterThanOrEqual(23);
});

// A confirmed bye with a secondary injury status uses the same badges in both views.
test("UI-IMPROVE.1 potential action rows retain bye and secondary status",async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({colorScheme:"dark"});
  await prepare(page,{
    league:{...league,roster_positions:["WR","QB","BN"]},
    roster:{...roster,players:["123","124"],starters:["123","124"]},
    players:{"123":player,"124":{...player,player_id:"124",full_name:"Bye Quarterback",position:"QB",team:"BAL",fantasy_positions:["QB"]}},
    projections:{"123":15,"124":12}
  });
  await loadDashboard(page,base+"/?injuryPreview=1");
  await openLineupAlerts(page);
  const list=page.locator("#highPriorityList");
  const row=list.locator(".alert-item").filter({hasText:"Bye Quarterback"});
  await expect(row.locator(".exposure-position")).toHaveText("QB");
  await expect(row.locator(".tag.red")).toHaveText("BYE");
  await expect(row.locator(".tag.red")).toHaveAttribute("aria-label","Bye week");
  await expect(row.locator(".tag.orange")).toHaveText("Q");
  await expect(row).toContainText("No game this week");
  await switchAlertView(page,"league");
  const group=list.locator(".league-alert-card");
  await expect(group.locator(".exposure-position")).toHaveText("QB");
  await expect(group.locator(".tag.red")).toHaveText("BYE WEEK");
  await expect(group.locator(".tag.orange")).toHaveText("QUESTIONABLE");
  await expect(group).toContainText("No game this week");
  await expect(group.locator(".league-alert-count")).toHaveCount(0);
});

// UI-IMPROVE.2: high-priority rows use the same compact identity, game and trend treatment.
test("UI-IMPROVE.2 high-priority missing injury and compact trend", async ({page}) => {
  await page.setViewportSize({width:390,height:900});
  await page.emulateMedia({colorScheme:"dark"});
  const diagnostics = await prepare(page, {
    league:{...league,roster_positions:["WR","WR","BN"]},
    roster:{...roster,players:["123","124"],starters:["123","124"]},
    players:{"123":player,"124":{...player,player_id:"124",full_name:"Long Example Injured Receiver Jr.",injury_status:"IR"}},
    projections:{"123":15,"124":5}
  });
  await loadDashboard(page,base+"/?injuryPreview=1");
  await openLineupAlerts(page);
  const list=page.locator("#highPriorityList");
  // UI-REDESIGN.1: an IR starter now gets a practice card like Questionable ones.
  const row=list.locator(".alert-card");
  await expect(row.locator(".alert-player-name + .alert-team-logo")).toHaveAttribute("src", /\/phi\.png$/);
  await expect(row.locator(".alert-card-header")).not.toContainText("starting lineup");
  await expect(row).toContainText("vs. DAL");
  await switchAlertView(page,"league");
  const compact=list.locator(".league-alert-practice");
  await expect(compact.locator(".practice-injury")).toHaveText("—");
  await expect(compact.locator(".practice-injury")).toHaveAttribute("title","Injury description not reported");
  await expect(compact.locator(".tag.red")).toHaveText("IR");
  await expect(compact.locator(".practice-matchup")).toContainText("vs. DAL");
    expect(await compact.locator(".practice-header").evaluate(el => {
      const box = selector => el.querySelector(selector).getBoundingClientRect();
      const name = box('.league-alert-identity'), game = box('.practice-matchup');
      const days = box('.practice-days'), injury = box('.league-alert-injury-status');
      return game.left >= name.right - 1 && days.top >= name.bottom - 1 && injury.left >= days.right - 1;
    })).toBe(true);
  await expect(compact.locator(".compact-trend-label")).toHaveText("Trend uncertain");
  expect(await compact.locator(".league-alert-middle").evaluate(el => el.firstElementChild.classList.contains("practice-days"))).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});


// GRIDDY.1 — same successful account gate, independent celebration.
for (const username of ['nytman','weezul93','codeinedreamer','wheresbaldo69','skol33']) {
  test(`Vikings mode for ${username}`, async ({page}) => {
    await page.setViewportSize({width:390,height:844});
    await page.emulateMedia({colorScheme:'light',reducedMotion:'no-preference'});
    await prepare(page,{griddyAccount:true,icemanAccount:true});
    await page.goto(base);
    await page.getByRole('button',{name:'Light mode',exact:true}).click();
    await page.locator('#sleeperUsername').fill(username);
    await expect(page.getByRole('button',{name:'Light mode',exact:true})).toBeVisible();
    await loadIcemanAccount(page,username);
    const root=page.locator('html'), vikings=page.getByRole('button',{name:'Minnesota Vikings mode'});
    await expect(root).toHaveAttribute('data-theme','dark');
    await expect(vikings.locator('img')).toHaveAttribute('src','https://sleepercdn.com/images/team_logos/nfl/min.png');
    // NAV.1A: the Players tab shows Justin Jefferson's head for these accounts; one chose Bijan Robinson.
    const own=username==='codeinedreamer';
    await expect(page.locator('#playersTabIcon')).toHaveAttribute('data-player',own?'Bijan Robinson':'Justin Jefferson');
    await expect(page.locator('#playersTabIcon')).toHaveClass(/has-player-head/);
    await expect(page.locator('#playersTabIcon .tab-helmet')).toBeHidden();
    await vikings.click();
    await expect(root).toHaveAttribute('data-theme','vikings');
    const overlay=page.getByRole('dialog',{name:'Griddy celebration'});
    await expect(overlay).toBeVisible();
    await expect(page.locator('#scc-iceman')).toHaveCount(0);
    await overlay.getByRole('button',{name:'Mute',exact:true}).click();
    await expect(overlay.getByRole('button',{name:'Unmute'})).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);
    await expect(vikings).toBeFocused();
    await page.getByRole('button',{name:'Dark mode',exact:true}).click();
    await vikings.click();
    await overlay.getByRole('button',{name:'Skip celebration'}).click();
    // The picture follows the account, also to another one with the same team.
    await loadIcemanAccount(page,own?'nytman':'codeinedreamer');
    await expect(page.locator('#playersTabIcon')).toHaveAttribute('data-player',own?'Justin Jefferson':'Bijan Robinson');
    await expect(vikings).toBeVisible();
    await loadIcemanAccount(page,'formrfrogtownr');
    await expect(page.getByRole('button',{name:'Chicago Bears mode'})).toBeVisible();
    await expect(page.locator('#playersTabIcon')).toHaveAttribute('data-player','Caleb Williams');
    await loadIcemanAccount(page,'browser-test');
    await expect(root).not.toHaveAttribute('data-bijan-account');
    await expect(root).toHaveAttribute('data-theme','light');
    expect(await page.evaluate(()=>localStorage.getItem('scc.theme'))).toBe('light');
  });
}

// HOTFIX.3: a teamless starter is actionable; a teamless bench player is not.
test('Thursday replacement of teamless starter ignores teamless bench coverage', async ({page}) => {
  const diagnostics = await prepare(page,{
    roster:{...roster,players:['123','124','125'],starters:['123']},
    players:{
      '123':{...player,full_name:'Teamless Starter',team:null,injury_status:null},
      '124':{...player,player_id:'124',full_name:'Thursday Replacement',injury_status:null},
      '125':{...player,player_id:'125',full_name:'Teamless Bench',team:null,injury_status:null}
    },
    projections:{'124':12},
    gameDateOverrides:{'2026-13-0':'2026-12-03'}
  });
  await loadRecommendationDashboard(page);
  await expect(page.locator('#highPriorityList')).toContainText('Teamless Starter');
  await expect(page.locator('#highPriorityList')).toContainText('NO NFL TEAM');
  await expect(page.locator('#highPriorityList')).not.toContainText('Teamless Bench');
  const focused=page.locator('#thursdaySuggestionsSection');
  await expect(focused).toHaveClass(/thursday-action-needed/);
  await expect(page.locator('#thursdaySuggestionsSectionSummary')).toHaveText('Week 13 · 1 league · 1 suggestion');
  await expect(focused.locator('.suggestion-name')).toHaveText('Thursday Replacement → WR');
  await expect(focused.locator('[data-group="incomplete"]')).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test('Thursday deadline review includes a healthy Thursday alternative to a later questionable starter', async ({page}) => {
  const later=seasonSchedule().find(game=>game.week===13 && game.game_id!=='2026-13-0');
  const diagnostics=await prepare(page,{
    roster:{...roster,players:['123','124'],starters:['123']},
    players:{
      '123':{...player,full_name:'Later Questionable',team:later.home,injury_status:'Questionable'},
      '124':{...player,player_id:'124',full_name:'Thursday Alternative',injury_status:null}
    },
    projections:{'123':20,'124':10},
    gameDateOverrides:{'2026-13-0':'2026-12-03'}
  });
  await loadRecommendationDashboard(page);
  const focused=page.locator('#thursdaySuggestionsSection');
  await expect(focused).toHaveClass(/thursday-action-needed/);
  await expect(page.locator('#thursdaySuggestionsSectionSummary')).toHaveText('Week 13 · 1 league · 1 suggestion');
  await expect(focused.locator('.suggestion-name')).toHaveText('Later Questionable');
  await expect(focused).toContainText('Thursday Alternative');
  await expect(focused).toContainText('Not an assigned replacement');
  // NAV.1: the alternative's name sits in its own highlighted box.
  await focused.locator(':scope > summary').click();
  const leagueCard=focused.locator('.league-card').first();
  if (await leagueCard.getAttribute('open')===null) await leagueCard.locator(':scope > summary').click();
  const option=focused.locator('.review-option');
  await expect(option).toBeVisible();
  await expect(option.locator('.review-option-name')).toHaveText('Thursday Alternative');
  await expect(option.locator('.review-option-label')).toContainText(/^Thursday option · review before /);
  await expect(option.locator('.review-option-points')).toHaveText(/^\d+\.\d pts/);
  await expect(option.locator('.review-option-note')).toHaveText('Not an assigned replacement.');
  // NAV.1A: the questionable starter's own projection sits beside it.
  await expect(focused.locator('.suggestion-starter-projection')).toHaveText(/^Projected \d+\.\d pts/);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});


test('minimal Thursday alternative does not create an optional deadline review', async ({page}) => {
  const later=seasonSchedule().find(game=>game.week===13 && game.game_id!=='2026-13-0');
  const diagnostics=await prepare(page,{
    roster:{...roster,players:['123','124'],starters:['123']},
    players:{
      '123':{...player,full_name:'Later Questionable',team:later.home,injury_status:'Questionable'},
      '124':{...player,player_id:'124',full_name:'Minimal Thursday Alternative',injury_status:null}
    },
    projections:{'123':20,'124':0.37},
    gameDateOverrides:{'2026-13-0':'2026-12-03'}
  });
  await loadRecommendationDashboard(page);
  const focused=page.locator('#thursdaySuggestionsSection');
  await expect(focused).toBeVisible();
  await expect(focused).not.toHaveClass(/thursday-action-needed/);
  await expect(focused.locator('.suggestion-name')).toHaveCount(0);
  await expect(focused.locator('.section-help-link')).toHaveAttribute('href','help/lineups.html#game-days');
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});


// PLAYOFF.1 — playoff status filter and Playoff Standings
const playoffLeague = {
  ...league,
  settings: { ...league.settings, playoff_week_start: 13, playoff_round_type: 0, playoff_teams: 6, playoff_type: 1 }
};
// Real 6-team Sleeper slot layout; roster 1 holds the 6th-seed slot.
const playoffBrackets = {
  winners: [
    { m: 1, r: 1, t1: 12, t2: 11, w: null, l: null },
    { m: 2, r: 1, t1: 1, t2: 8, w: null, l: null },
    { m: 3, r: 2, t1: 5, t2: null, t2_from: { w: 1 }, w: null, l: null },
    { m: 4, r: 2, t1: 9, t2: null, t2_from: { w: 2 }, w: null, l: null },
    { m: 5, p: 5, r: 2, t1: null, t2: null, t1_from: { l: 1 }, t2_from: { l: 2 }, w: null, l: null },
    { m: 6, p: 1, r: 3, t1: null, t2: null, t1_from: { w: 3 }, t2_from: { w: 4 }, w: null, l: null },
    { m: 7, p: 3, r: 3, t1: null, t2: null, t1_from: { l: 3 }, t2_from: { l: 4 }, w: null, l: null }
  ],
  losers: []
};

test("production package includes Playoff Status help and styles", () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const { preparePages } = require("./prepare_command_center_pages.js");
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "cc-pages-"));
  try {
    const files = preparePages(__dirname, path.join(temporary, "site"));
    expect(files).toContain("help/playoffs.html");
    expect(files).toContain("playoffs.css");
    expect(files).toContain("playoff_status.js");
    expect(files).toContain("playoff_hub.js");
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});

test("regular-season leagues keep Playoff Standings hidden and filters inert", async ({ page }) => {
  const diagnostics = await prepare(page);
  await loadDashboard(page, base);
  await expect(page.locator("#playoffStandingsSection")).toBeHidden();
  await expect(page.locator("#leagueCount")).toHaveText("1");
  // The playoff tiles appear only once playoffs begin.
  await expect(page.locator("#playoffFilterBar")).toBeHidden();
  await expect(page.locator("#playoffFilterGroup")).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

for (const width of [320, 1440]) {
  test(`playoff status filters leagues and Playoff Standings at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const diagnostics = await prepare(page, { league: playoffLeague, brackets: playoffBrackets });
    await loadDashboard(page, base);

    const section = page.locator("#playoffStandingsSection");
    await expect(section).toBeVisible();
    await expect(section).not.toHaveAttribute("open", "");
    await expect(section.locator(".section-title")).toContainText("🏆 Playoffs? Playoffs!!!");
    // UI-REDESIGN.1: the tiles sit in the Filters panel, under League type;
    // the panel note says filters apply everywhere. NAV.1: the panel opens as
    // a sheet from the header pill and the section lives in the Live tab.
    const bar = page.locator("#playoffFilterBar");
    await expect(page.locator("#tab-live #playoffStandingsSection")).toHaveCount(1);
    await openFilterSheet(page);
    await expect(bar).toBeVisible();
    await expect(page.locator("#filtersPanel #playoffFilterBar")).toHaveCount(1);
    await expect(page.locator("#filtersPanel .filter-note")).toContainText("apply across Command Center");
    const typeBox = await page.locator("#leagueTypeFilters").boundingBox();
    expect(typeBox.y + typeBox.height).toBeLessThanOrEqual((await bar.boundingBox()).y);
    // PLAYOFF-FILTER.1: round one shows Bye; the 5th-place box is not there yet.
    await expect(bar.locator("button.playoff-tile:visible")).toHaveCount(4);
    await expect(bar.locator('[data-status="placement"]')).toBeHidden();
    const tileTops = await bar.locator("button.playoff-tile:visible").evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tileTops).size).toBe(1);
    await closeFilterSheet(page);
    await section.locator(":scope > summary").click();
    await expect(page.locator("#playoffOtherLeagues")).toBeHidden();
    const row = page.locator("#playoffStandingsList .playoff-row");
    await expect(row).toHaveCount(1);
    await expect(row).toHaveClass(/playoff-championship/);
    await expect(row.locator(".playoff-pill")).toHaveText("Championship");
    await expect(row.locator(".playoff-league-detail")).toHaveText("First round vs #3 seed");
    await expect(row.locator(".playoff-seed")).toHaveText("#6");
    await expect(page.locator("#countPlayoff_championship")).toHaveText("1");
    await expect(page.locator("#playoffTab_standings")).toHaveText("My Teams");

    const box = page.locator('#playoffFilters [data-status="championship"]');
    await expect(box).toHaveAttribute("aria-pressed", "true");
    await expect(box).toHaveAttribute("aria-label", "Championship bracket, 1 league");
    await openFilterSheet(page);
    await box.click();
    await expect(box).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#filterPill")).toHaveClass(/filter-pill-narrowed/);
    await closeFilterSheet(page);
    await expect(page.locator("#leagueCount")).toHaveText("0");
    await expect(row).toHaveClass(/playoff-row-filtered/);
    await expect(page.locator("#playoffFilterStatus")).toContainText("1 league hidden");

    // Reload: the saved tile state survives (the league is still filtered out).
    await page.goto(base);
    await expect(page.locator("#currentWeekStatus")).toContainText("Current NFL week: 13");
    await signIn(page);
    await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
    await expect(page.locator("#leagueCount")).toHaveText("0");
    await expect(page.locator('#playoffFilters [data-status="championship"]')).toHaveAttribute("aria-pressed", "false");
    await openFilterSheet(page);
    await page.locator('#playoffFilters [data-status="championship"]').click();
    await closeFilterSheet(page);
    await expect(page.locator("#leagueCount")).toHaveText("1");

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("failed bracket request keeps the league visible as unknown", async ({ page }) => {
  const diagnostics = await prepare(page, { league: playoffLeague, bracketFailure: { winners: true } });
  await page.addInitScript(() => localStorage.setItem("scc_playoff_filter_v1", JSON.stringify({ championship: false, bye: false, consolation: false, eliminated: false, regular: false })));
  await loadDashboard(page, base);
  await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
  await expect(page.locator("#leagueCount")).toHaveText("1");
  await expect(page.locator("#playoffFilterStatus")).toContainText("1 league with unknown playoff status always show");
  expect(diagnostics.errors).toEqual([]);
});

// GAMEDAY-LIVE.1: GameDay follows the Filters sheet like every other section.
async function openGameDay(page) {
  await page.locator("#tabbtn-live").click();
  await expect(page.locator("#gamedayPanel .gameday-window .gameday-starters")).toBeVisible();
}

test("GAMEDAY-LIVE.1 GameDay follows the playoff boxes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const diagnostics = await prepare(page, { league: playoffLeague, brackets: playoffBrackets, exposureFixtures: true });
  await loadDashboard(page, base);
  await openGameDay(page);
  await expect(page.locator(".gameday-day")).not.toHaveCount(0);
  const total = async () => {
    let n = 0;
    for (const button of await page.locator(".gameday-day").all()) {
      await button.click();
      n += Number((await page.locator(".gameday-window .gameday-starters").textContent()).match(/\d+/)[0]);
    }
    return n;
  };
  expect(await total()).toBe(1);
  await openFilterSheet(page);
  await page.locator('#playoffFilters [data-status="championship"]').click();
  await closeFilterSheet(page);
  expect(await total()).toBe(0);
  expect(diagnostics.errors).toEqual([]);
});


// PLAYOFF-FILTER.1: round one (week 12) is over, but Sleeper has not posted
// winners. Final scores say roster 1 lost, so it plays for 5th in week 13.
const lostRoundOne = {
  league: { ...playoffLeague, settings: { ...playoffLeague.settings, playoff_week_start: 12, last_scored_leg: 12 } },
  brackets: playoffBrackets,
  sleeperRoute: path => path === "/v1/league/100/matchups/12"
    ? [[1, 80], [8, 120], [12, 101], [11, 99]].map(([roster_id, points]) =>
        ({ roster_id, points, matchup_id: 1, players: ["123"], starters: ["123"], players_points: { "123": points } }))
    : undefined
};

for (const width of [320, 390, 1440]) {
  test(`PLAYOFF-FILTER.1 5th place box replaces Bye and hides those leagues at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const diagnostics = await prepare(page, lostRoundOne);
    await loadDashboard(page, base);
    await expect(page.locator("#leagueCount")).toHaveText("1");
    await expect(page.locator("#playoffStandingsSummary")).toHaveText("Week 13 · 0 title races · 1 for 5th place · 0 consolation");
    await openFilterSheet(page);
    const tiles = page.locator("#playoffFilters button.playoff-tile:visible");
    await expect(tiles).toHaveCount(4);
    expect(await tiles.evaluateAll(els => els.map(e => e.dataset.status))).toEqual(["championship", "placement", "consolation", "eliminated"]);
    const boxes = await tiles.evaluateAll(els => els.map(e => ({ top: Math.round(e.getBoundingClientRect().top), fits: e.scrollWidth <= e.clientWidth })));
    expect(new Set(boxes.map(b => b.top)).size).toBe(1);
    expect(boxes.every(b => b.fits)).toBe(true);
    await expect(page.locator("#countPlayoff_championship")).toHaveText("0");
    await expect(page.locator("#countPlayoff_placement")).toHaveText("1");
    const box = page.locator('#playoffFilters [data-status="placement"]');
    await expect(box).toHaveAttribute("aria-label", "Playing for 5th place or lower, 1 league");
    // Title does not touch the league; the 5th place box does.
    await page.locator('#playoffFilters [data-status="championship"]').click();
    await expect(page.locator("#leagueCount")).toHaveText("1");
    await page.locator('#playoffFilters [data-status="championship"]').click();
    await expect(page.locator("#filterPill")).not.toHaveClass(/filter-pill-narrowed/);
    await box.click();
    await expect(box).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#leagueCount")).toHaveText("0");
    await expect(page.locator("#filterPill")).toHaveClass(/filter-pill-narrowed/);
    await expect(page.locator("#playoffFilterStatus")).toContainText("1 league hidden");
    await closeFilterSheet(page);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("scc_playoff_filter_v1")).placement)).toBe(false);
    // My Teams still lists it, dimmed, with its game.
    await page.locator("#playoffStandingsSection > summary").click();
    const row = page.locator("#playoffStandingsList .playoff-row");
    await expect(row).toHaveClass(/playoff-placement/);
    await expect(row).toHaveClass(/playoff-row-filtered/);
    await expect(row.locator(".playoff-pill")).toHaveText("5th place");
    await expect(row.locator(".playoff-league-detail")).toContainText("5th-place game vs #5 seed");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}


test("Playoffs? Playoffs!!! keeps consolation and eliminated leagues behind a second disclosure", async ({ page }) => {
  const diagnostics = await prepare(page, {
    league: playoffLeague,
    brackets: {
      winners: playoffBrackets.winners.map(m => m.m === 2 ? { ...m, t1: 7 } : m),
      losers: [{ m: 1, r: 1, t1: 1, t2: 4, w: null, l: null }]
    }
  });
  await loadDashboard(page, base);
  const section = page.locator("#playoffStandingsSection");
  await section.locator(":scope > summary").click();
  await expect(page.locator("#playoffStandingsList")).toContainText("No leagues in a championship bracket this week.");
  const more = page.locator("#playoffOtherLeagues");
  await expect(more).toBeVisible();
  await expect(more).not.toHaveAttribute("open", "");
  await expect(more.locator("summary")).toContainText("1 consolation / toilet bowl");
  await more.locator("summary").click();
  await expect(more.locator(".playoff-pill")).toHaveText("Consolation");
  await setLeagueTile(page,"redraft",false);
  await expect(more).toHaveAttribute("open", "");
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

// LABELS.1: league badges use the word and colors of the filter tile the
// league is counted under, in Lineup Suggestions and the deadline sections.
const outOfTitleBracket = playoffBrackets.winners.map(m => m.m === 2 ? { ...m, t1: 7 } : m);
const losersGame = [{ m: 1, r: 1, t1: 1, t2: 4, w: null, l: null }];
const badgeCases = [
  { status: "championship", text: "🏆Title", seed: "#6", setup: { league: playoffLeague, brackets: playoffBrackets } },
  { status: "bye", text: "Bye", seed: "#1", setup: { league: playoffLeague, brackets: { winners: playoffBrackets.winners.map(m =>
    m.m === 2 ? { ...m, t1: 5 } : m.m === 3 ? { ...m, t1: 1 } : m), losers: [] } } },
  { status: "placement", text: "5th place", seed: "#6", setup: lostRoundOne },
  { status: "consolation", text: "Consol.", detail: "Consolation", setup: { league: playoffLeague, brackets: { winners: outOfTitleBracket, losers: losersGame } } },
  { status: "consolation", text: "Consol.", detail: "Toilet bowl", setup: {
    league: { ...playoffLeague, settings: { ...playoffLeague.settings, playoff_type: 0 } },
    brackets: { winners: outOfTitleBracket, losers: losersGame } } },
  { status: "eliminated", text: "Out", setup: { league: playoffLeague, brackets: { winners: outOfTitleBracket, losers: [] } } }
];

async function expectBadgeMatchesTile(page, badge, { status, text, seed, detail }) {
  await expect(badge).toBeVisible();
  await expect(badge.locator(".playoff-pill")).toHaveText(text);
  await expect(badge.locator(".playoff-inline-trophy")).toHaveCount(status === "championship" ? 1 : 0);
  if (seed) await expect(badge.locator(".playoff-inline-seed")).toHaveText(seed);
  else await expect(badge.locator(".playoff-inline-seed")).toHaveCount(0);
  if (detail) await expect(badge).toHaveAttribute("title", new RegExp(`^${detail}`));
  const colors = locator => locator.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.color, style.borderTopColor, style.backgroundColor];
  });
  const tile = page.locator(`#playoffFilters [data-status="${status}"]`);
  await expect(tile.locator(".playoff-tile-label")).toContainText(text.replace("🏆", ""));
  // Buttons ease their colors in, so poll until the tile settles.
  const pillColors = await colors(badge.locator(".playoff-pill"));
  await expect.poll(() => colors(tile)).toEqual(pillColors);
}

for (const badgeCase of badgeCases) {
  test(`LABELS.1 Lineup Suggestions badge matches the ${badgeCase.status} filter tile${badgeCase.detail ? ` (${badgeCase.detail})` : ""}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    const diagnostics = await prepare(page, badgeCase.setup);
    await loadDashboard(page, base);
    const section = page.locator("#suggestionsSection");
    if (await section.getAttribute("open") === null) await section.locator(":scope > summary").click();
    await expectBadgeMatchesTile(page, page.locator("#suggestionsList .league-card .playoff-inline").first(), badgeCase);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

for (const [day, date] of [["thursday", "2026-12-03"], ["friday", "2026-12-04"], ["saturday", "2026-12-05"]]) {
  test(`LABELS.1 ${day} suggestions use the filter tile badges`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const laterGame = seasonSchedule().find(game => game.week === 13 &&
      !["PHI","DAL"].includes(game.home) && !["PHI","DAL"].includes(game.away));
    const healthy = (id, first, last, team) => ({ ...player, player_id:id, full_name:`${first} ${last}`,
      first_name:first, last_name:last, team, injury_status:null });
    const toilet = badgeCases.find(entry => entry.detail === "Toilet bowl");
    await prepare(page, {
      league:{ ...toilet.setup.league, roster_positions:["WR","FLEX","BN"] },
      brackets:toilet.setup.brackets,
      roster:{ ...roster, players:["123","124"], starters:["124","123"] },
      players:{ "123":healthy("123","Tee","Higgins",player.team), "124":healthy("124","Chris","Godwin",laterGame.home) },
      projections:{ "123":15, "124":15 },
      gameDateOverrides:{ "2026-13-0":date }
    });
    await page.clock.setFixedTime(new Date(`${date}T14:00:00Z`));
    await loadRecommendationDashboard(page);
    await page.locator("#tabbtn-lineups").click();
    const section = page.locator(`#${day}SuggestionsSection`);
    await expect(section).toBeVisible();
    if (await section.getAttribute("open") === null) await section.locator(":scope > summary").click();
    await expectBadgeMatchesTile(page, section.locator(".playoff-inline-count"), toilet);
  });
}

test("regular-season Lineup Suggestions show no playoff badge", async ({ page }) => {
  await prepare(page);
  await loadDashboard(page, base);
  const section = page.locator("#suggestionsSection");
  if (await section.getAttribute("open") === null) await section.locator(":scope > summary").click();
  await expect(page.locator("#suggestionsList .league-card").first()).toBeVisible();
  await expect(page.locator("#suggestionsList .playoff-inline")).toHaveCount(0);
});


// PLAYOFF.2 — Players and Matchups tabs
const playoffHubOptions = {
  league: playoffLeague,
  brackets: playoffBrackets,
  players: {
    "123": player,
    "456": { ...player, player_id: "456", full_name: "Bracket Runner", position: "RB", team: "DAL", injury_status: null, fantasy_positions: ["RB"] }
  },
  rosters: [
    roster,
    { ...roster, roster_id: 8, owner_id: "208", players: ["456"], starters: ["456"] }
  ],
  leagueUsers: [
    { user_id: "200", display_name: "browser-test", metadata: { team_name: "My Playoff Team" } },
    { user_id: "208", display_name: "Bracket Foe" }
  ],
  // Sleeper's matchup_id pairs roster 1 with roster 2; the bracket says roster 8.
  matchupRows: [
    { roster_id: 1, matchup_id: 1, players: ["123"], starters: ["123"], players_points: { "123": 12.3 }, points: 12.3 },
    { roster_id: 2, matchup_id: 1, players: ["999"], starters: ["999"], players_points: { "999": 50 }, points: 50 },
    { roster_id: 8, matchup_id: 4, players: ["456"], starters: ["456"], players_points: { "456": 9.5 }, points: 9.5 }
  ]
};

// GAMEDAY-LIVE.1A: opponent starts come from the bracket.
test("GAMEDAY-LIVE.1A GameDay shows the bracket opponent's starters", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const diagnostics = await prepare(page, { ...playoffHubOptions, exposureFixtures: true });
  await loadDashboard(page, base);
  await openGameDay(page);
  const foe = page.locator("#gamedayPanel details.exposure-player").filter({ hasText: "Bracket Runner" });
  for (const button of await page.locator(".gameday-day").all()) {
    await button.click();
    if (await foe.count()) break;
  }
  await foe.evaluate(el => { for (let d = el; d; d = d.parentElement?.closest("details")) d.open = true; });
  // GAMEDAY-LIVE.2: a red dot on the closed row, the game's glyph on the opened row.
  await expect(foe.locator("summary .exposure-dot.against")).toHaveCount(1);
  await expect(foe.locator("summary .stake-glyph")).toHaveCount(0);
  await expect(foe.locator(".exposure-league .stake-glyph")).toHaveAttribute("aria-label", "Title");
  await expect(foe).toContainText("OPPONENT STARTING LINEUPS");
  expect(diagnostics.errors).toEqual([]);
});

for (const width of [320, 1440]) {
  test(`Playoffs? Playoffs!!! My Teams, Players and Matchups use the bracket opponent at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const diagnostics = await prepare(page, playoffHubOptions);
    await loadDashboard(page, base);
    const section = page.locator("#playoffStandingsSection");
    await section.locator(":scope > summary").click();
    await expect(page.locator("#playoffTab_standings")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#playoffPanel_players")).toBeHidden();

    // My Teams shows the bracket opponent's username once matchups load.
    await expect(page.locator("#playoffStandingsList .playoff-opponent-user")).toHaveText(" @Bracket Foe");
    const selectedShadow = await page.locator("#playoffTab_standings").evaluate(e => getComputedStyle(e).boxShadow);
    expect(selectedShadow).toContain("inset");

    await page.locator("#playoffTab_players").click();
    await expect(page.locator("#playoffTab_players")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#playoffPanel_standings")).toBeHidden();
    const players = page.locator("#playoffPlayersList .playoff-player");
    await expect(players).toHaveCount(2);
    await expect(page.locator("#playoffPlayersList .playoff-stakes")).toHaveCount(0);
    await expect(players.nth(0)).toContainText("Bracket Runner");
    await expect(players.nth(1)).toContainText("Example Player");
    await players.nth(0).locator("summary").click();
    const detail = players.nth(0).locator(".exposure-detail");
    await expect(detail).toContainText("OPPONENT STARTING LINEUPS");
    await expect(detail.locator(".playoff-mini-pill")).toHaveText("CHAMP");
    await expect(detail.locator(".opponent-user")).toHaveText("@Bracket Foe");
    await expect(detail.locator(".exposure-score")).toHaveText("9.50");
    await expect(page.locator("#playoffPlayersStatus")).toContainText("1 playoff game shown");

    await page.locator("#playoffTab_matchups").click();
    const game = page.locator("#playoffMatchupsList .playoff-game");
    await expect(game).toHaveCount(1);
    await expect(game).not.toHaveAttribute("open", "");
    // POLISH.1: the separator and name are flex items (no space in the text).
    await expect(game.locator(".playoff-game-name")).toHaveText(/^#6 v #3 ·\s*Browser Test League$/);
    await expect(game.locator(".playoff-game-margin")).toHaveText(/^[+−]\d+\.\d\d$/);
    await expect(game.locator(".playoff-game-round")).toContainText("First round");
    await expect(game.locator(".playoff-dots-mine .playoff-dot")).toHaveCount(1);
    await expect(game.locator(".playoff-dots-opponent .playoff-dot")).toHaveCount(1);
    const summaryHeight = await game.locator("summary").evaluate(e => e.getBoundingClientRect().height);
    expect(summaryHeight).toBeLessThanOrEqual(110);
    await game.locator("summary").click();
    await expect(game.locator(".mnm-team-mine .mnm-team-name")).toHaveText("#6 My Playoff Team");
    await expect(game.locator(".mnm-team-opponent .mnm-team-name")).toHaveText("#3 Bracket Foe");
    await expect(game.locator(".mnm-team-opponent .mnm-record")).toContainText("@Bracket Foe");
    await expect(game.locator(".mnm-team-mine .mnm-total")).toHaveText("12.30");
    await expect(game.locator(".mnm-team-opponent .mnm-total")).toHaveText("9.50");
    await expect(game.locator(".mnm-lineup-row")).toHaveCount(1);
    await expect(game.locator(".mnm-lineup-row .playoff-dot")).toHaveCount(2);
    // Ahead/behind sits centered above the bar's zero line, colored by margin.
    const headline = game.locator(".playoff-margin-headline");
    await expect(headline).toHaveText(/^[+−]?\d+\.\d\d$/);
    await expect(headline).toHaveAttribute("aria-label", /^(Projected (ahead|behind|tied)|Won|Lost|Tied) /);
    await expect(headline).toHaveClass(/mnm-(ahead|behind)/);
    const [headBox, zeroBox] = await Promise.all([headline.boundingBox(), game.locator(".mnm-zero").boundingBox()]);
    expect(headBox.y + headBox.height).toBeLessThanOrEqual(zeroBox.y + 2);
    expect(Math.abs((headBox.x + headBox.width / 2) - (zeroBox.x + zeroBox.width / 2))).toBeLessThan(4);
    // Opponent names hug the right edge.
    const [oppName, rowBox] = await Promise.all([game.locator(".mnm-lineup-row .mnm-lineup-name").last().boundingBox(), game.locator(".mnm-lineup-row").first().boundingBox()]);
    expect(rowBox.x + rowBox.width - (oppName.x + oppName.width)).toBeLessThan(2);
    await expect(page.locator("#playoffMatchupsOverview")).toContainText("title-bracket games ahead");

    // Playoff tiles filter the tabs without refetching; open rows stay open.
    await openFilterSheet(page);
    await page.locator('#playoffFilters [data-status="championship"]').click();
    await expect(page.locator("#playoffMatchupsList")).toContainText("No playoff games match your filters.");
    await page.locator('#playoffFilters [data-status="championship"]').click();
    await closeFilterSheet(page);
    await expect(game).toHaveCount(1);
    await expect(game).toHaveAttribute("open", "");

    // Arrow keys move between tabs.
    await page.locator("#playoffTab_matchups").press("ArrowLeft");
    await expect(page.locator("#playoffTab_players")).toBeFocused();
    await expect(page.locator("#playoffTab_players")).toHaveAttribute("aria-selected", "true");

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("Playoffs tab choice persists and a bye league has no playoff game", async ({ page }) => {
  const diagnostics = await prepare(page, {
    ...playoffHubOptions,
    // Roster 1 in a seed-1 bye slot.
    brackets: { winners: playoffBrackets.winners.map(m => m.m === 2 ? { ...m, t1: 7 } : m.m === 3 ? { ...m, t1: 1 } : m), losers: [] }
  });
  await page.addInitScript(() => localStorage.setItem("scc_playoff_tab_v1", "matchups"));
  await loadDashboard(page, base);
  const section = page.locator("#playoffStandingsSection");
  await section.locator(":scope > summary").click();
  await expect(page.locator("#playoffTab_matchups")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#playoffMatchupsStatus")).toContainText("No playoff games this week");
  await expect(page.locator("#refreshPlayoffMatchups")).toBeHidden();
  await expect(page.locator("#playoffMatchupsList .playoff-game")).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

for (const width of [320, 390, 1440]) {
  test(`GAMEDAY-LIVE.1 one tile per day, next in purple, details on tap at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const diagnostics = await prepare(page, { gameDateOverrides: { "2026-13-2": "2026-12-05" }, exposureFixtures: true });
    await loadDashboard(page, base);
    // Nothing is requested for GameDay until the Live tab is opened.
    await expect(page.locator(".gameday-day")).toHaveCount(0);
    await openGameDay(page);
    await expect(page.locator('.gameday-day[data-window="Other"]')).toHaveCount(0);
    await expect(page.locator(".gameday-day.is-next")).toHaveCount(1);
    const tiles = page.locator(".gameday-day");
    const boxes = await tiles.evaluateAll(els => els.map(e => ({ top: Math.round(e.getBoundingClientRect().top), fits: e.scrollWidth <= e.clientWidth })));
    expect(new Set(boxes.map(b => b.top)).size).toBe(1);
    expect(boxes.every(b => b.fits)).toBe(true);
    // Look ahead to Saturday without leaving the page.
    const saturday = page.locator('.gameday-day[data-window="Saturday"]');
    await expect(saturday).toContainText("5");
    await saturday.focus();
    await page.keyboard.press("Enter");
    await expect(saturday).toHaveAttribute("aria-pressed", "true");
    await expect(saturday).toBeFocused();
    await expect(page.locator(".gameday-window h3")).toContainText("Saturday Dec 5");
    const game = page.locator(".gameday-game").first();
    await game.locator(":scope > summary").click();
    await expect(game.locator(".gameday-weather")).toBeVisible();
    await page.locator("#gamedayRefresh").click();
    // Refresh keeps the day, the open game and the section.
    await expect(page.locator("#gamedayRefresh")).toBeEnabled();
    await expect(page.locator("#gamedaySection")).toHaveAttribute("open", "");
    await expect(saturday).toHaveAttribute("aria-pressed", "true");
    await expect(game).toHaveAttribute("open", "");
    // Still signed in: the leagues never left the page.
    await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
    expect(await page.locator("#tab-live").evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    expect(diagnostics.errors).toEqual([]);
  });
}

test("GAMEDAY-LIVE.1 old GameDay links open the Live tab with the saved account", async ({ page }) => {
  const diagnostics = await prepare(page, { exposureFixtures: true });
  await page.addInitScript(() => localStorage.setItem("sleeper_command_center_username", "browser-test"));
  await page.goto(base + "/gameday.html");
  await expect(page.locator("body")).toHaveAttribute("data-active-tab", "live");
  await expect(page.locator("#gamedayPanel .gameday-window .gameday-starters")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  expect(diagnostics.errors).toEqual([]);
});

test("GAMEDAY-LIVE.1 shows games without an account and asks for leagues", async ({ page }) => {
  const diagnostics = await prepare(page, { exposureFixtures: true });
  await page.goto(base);
  await page.locator("#tabbtn-live").click();
  await expect(page.locator(".gameday-game").first()).toBeVisible();
  await expect(page.locator("#gamedayPanel .gameday-starters")).toHaveCount(0);
  await page.locator(".gameday-game > summary").first().click();
  await expect(page.locator(".gameday-game").first()).toContainText("Load your leagues to see your starters");
  expect(diagnostics.errors).toEqual([]);
});


// PORTFOLIO.1 — expandable Portfolio Summary leagues.
function portfolioFixture() {
  const players = {
    "123": player,
    "q1": { player_id: "q1", full_name: "Starter Quarterback", position: "QB", team: "DAL", age: 31 },
    "q2": { player_id: "q2", full_name: "Rookie Quarterback", position: "QB", team: "DET", age: 22 },
    "r1": { player_id: "r1", full_name: "Lead Running Back", position: "RB", team: "ATL", age: 24 },
    "r2": { player_id: "r2", full_name: "Injured Running Back With A Very Long Name", position: "RB", team: "XYZ", age: 27 },
    "t1": { player_id: "t1", full_name: "Tight End One", position: "TE", team: "KC", age: 29 }
  };
  const seasonStats = [
    { player_id: "q1", stats: { pos_rank_ppr: 7, pts_ppr: 260, gp: 13 } },
    { player_id: "q2", stats: { pos_rank_ppr: 14, pts_ppr: 190, gp: 10 } },
    { player_id: "r1", stats: { pos_rank_ppr: 3, pts_ppr: 250, gp: 13 } },
    { player_id: "123", stats: { pos_rank_ppr: 20, pts_ppr: 150, gp: 12 } },
    { player_id: "t1", stats: { pos_rank_ppr: 8, pts_ppr: 120, gp: 0 } }
  ];
  const me = { ...roster, players: ["123", "q2", "q1", "r1", "r2", "t1"], reserve: ["r2"], taxi: ["q2"] };
  const others = Array.from({ length: 11 }, (_, i) => ({
    roster_id: i + 2, owner_id: `o${i + 2}`, players: [], starters: [],
    settings: { wins: 6, losses: 6, ties: 0, fpts: 1000, ppts: 1300 + i }
  }));
  const pastRosters = (mine, ppts = {}) => [
    { roster_id: 1, owner_id: "200", settings: { wins: mine.wins, losses: mine.losses, ties: 0, ppts: ppts[1] ?? 1500 } },
    ...Array.from({ length: 11 }, (_, i) => ({
      roster_id: i + 2, owner_id: `o${i + 2}`,
      settings: { wins: 7, losses: 7, ties: 0, ppts: ppts[i + 2] ?? 1400 + i * 10 }
    }))
  ];
  // 6-team bracket: 1 beats 2 in the final, 3rd and 5th-place games.
  const bracket = [
    { r: 1, m: 1, t1: 4, t2: 5, w: 4, l: 5 },
    { r: 1, m: 2, t1: 6, t2: 3, w: 3, l: 6 },
    { r: 2, m: 3, t1: 1, t2: 4, w: 1, l: 4 },
    { r: 2, m: 4, t1: 2, t2: 3, w: 2, l: 3 },
    { r: 2, m: 5, t1: 5, t2: 6, w: 5, l: 6, p: 5 },
    { r: 3, m: 6, t1: 1, t2: 2, w: 1, l: 2, p: 1 },
    { r: 3, m: 7, t1: 4, t2: 3, w: 3, l: 4, p: 3 }
  ];
  const requests = [];
  const sleeperRoute = path => {
    const match = path.match(/^\/v1\/league\/(90|80|70)(\/rosters|\/winners_bracket)?$/);
    if (!match) return undefined;
    requests.push(path);
    const [, id, part] = match;
    if (id === "90") {
      if (!part) return { league_id: "90", season: "2025", status: "complete", previous_league_id: "80" };
      if (part === "/rosters") return pastRosters({ wins: 10, losses: 4 });
      return bracket;
    }
    if (id === "80") {
      // Owner missed the bracket; 9th = third-highest Max PF of the six outside.
      if (!part) return { league_id: "80", season: "2024", status: "complete", previous_league_id: "70" };
      if (part === "/rosters") {
        return pastRosters({ wins: 5, losses: 9 }, { 1: 1450, 7: 1600, 8: 1500, 9: 1300, 10: 1200, 11: 1100, 12: 1000 })
          .map(r => ({ ...r, roster_id: r.roster_id === 1 ? 9 : r.roster_id === 9 ? 1 : r.roster_id }));
      }
      return bracket;
    }
    return "FAIL";
  };
  return {
    players, seasonStats, sleeperRoute, requests,
    league: { ...league, season: "2026", status: "in_season", previous_league_id: "90" },
    rosters: [me, ...others]
  };
}

for (const width of [390, 1440]) {
  test(`portfolio league opens to roster and franchise history at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const fixture = portfolioFixture();
    const diagnostics = await prepare(page, fixture);
    await loadRecommendationDashboard(page);
    await page.locator("#portfolioSection > summary").click();

    const row = page.locator('#portfolioStandings [data-portfolio-league="100"]');
    await expect(row).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#portfolio-detail-100")).toHaveCount(0);
    expect(fixture.requests).toEqual([]);

    await row.click();
    await expect(row).toHaveAttribute("aria-expanded", "true");
    const detail = page.locator("#portfolio-detail-100");
    await expect(detail).toBeVisible();

    // Roster grouped by position in order, sorted by rank, unranked last.
    await expect(detail.locator(".portfolio-position-heading .exposure-position"))
      .toHaveText(["Quarterbacks", "Running Backs", "Wide Receivers", "Tight Ends"]);
    await expect(detail.locator(".portfolio-detail-meta").first()).toHaveText("6 players");
    const qbs = detail.locator('ul[aria-label="Quarterbacks"] > li');
    await expect(qbs.locator(".portfolio-player-text")).toHaveText(["Starter Quarterback", "Rookie Quarterback"]);
    await expect(qbs.first().locator(".portfolio-player-stat")).toHaveText(["31", "20.0"]);
    await expect(qbs.first().locator(".portfolio-player-rank")).toHaveText("QB7");
    await expect(qbs.first().locator(".portfolio-player-rank")).toHaveClass(/pos-ink-qb/);
    await expect(qbs.first().locator("img.alert-team-logo")).toHaveAttribute("alt", "DAL");
    await expect(qbs.nth(1).locator(".portfolio-player-tag")).toHaveText("Taxi");
    const rbs = detail.locator('ul[aria-label="Running Backs"] > li');
    await expect(rbs.nth(1).locator(".portfolio-player-tag")).toHaveText("IR");
    await expect(rbs.nth(1).locator(".portfolio-player-rank")).toHaveText("—");
    await expect(rbs.nth(1).locator(".alert-team-fallback")).toHaveText("XYZ");
    // No birth date or age is unknown, not zero.
    await expect(detail.locator('ul[aria-label="Wide Receivers"] > li .portfolio-player-stat').first()).toHaveText("—");
    // Zero games played is unknown PPG, not zero.
    await expect(detail.locator('ul[aria-label="Tight Ends"] > li .portfolio-player-stat').nth(1)).toHaveText("—");

    // History: live season, then 2025 champion, 2024 9th, then the failure note.
    const history = detail.locator(".portfolio-history-row");
    await expect(history).toHaveCount(3);
    await expect(history.locator(".portfolio-history-season")).toHaveText(["2026", "2025", "2024"]);
    await expect(history.locator(".portfolio-history-place")).toHaveText(["Live", "1st", "9th"]);
    await expect(history.locator(".portfolio-history-record")).toHaveText(["8-4", "10-4", "5-9"]);
    await expect(history.nth(0)).toHaveClass(/tier-live/);
    await expect(history.nth(1)).toHaveClass(/tier-gold/);
    await expect(history.nth(1).locator(".portfolio-history-trophy")).toHaveCount(1);
    await expect(history.nth(2)).toHaveClass(/tier-missed/);
    await expect(history.nth(2).locator(".portfolio-history-trophy")).toHaveCount(0);
    await expect(history.nth(1)).toHaveAttribute("aria-label", "2025: 1st of 12, record 10-4, champion");
    await expect(detail.locator(".portfolio-history .portfolio-detail-meta")).toHaveText("1 title · 1 playoff trip");
    await expect(detail.locator(".portfolio-history-status")).toHaveText("Some past seasons could not be loaded.");
    const widths = await history.locator(".portfolio-history-fill").evaluateAll(els =>
      els.map(el => Math.round(el.getBoundingClientRect().width / el.parentElement.getBoundingClientRect().width * 100)));
    expect(widths[1]).toBe(100);
    expect(widths[2]).toBe(33);

    // Fits the screen.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBe(false);
    const clipped = await detail.locator(".portfolio-player-row, .portfolio-history-row").evaluateAll(rows =>
      rows.some(row => [...row.children].some(child => child.getBoundingClientRect().right > row.getBoundingClientRect().right + 1)));
    expect(clipped).toBe(false);

    // Stays open across a re-render without refetching history.
    const before = fixture.requests.length;
    await page.evaluate(() => renderPortfolioStandings(selectedLeagues()));
    await expect(page.locator("#portfolio-detail-100 .portfolio-history-row")).toHaveCount(3);
    expect(fixture.requests.length).toBe(before);

    // Keyboard closes it.
    await row.focus();
    await page.keyboard.press("Enter");
    await expect(row).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#portfolio-detail-100")).toHaveCount(0);

    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("portfolio history leaves an unfinished bracket unplaced and resets on account reset", async ({ page }) => {
  const fixture = portfolioFixture();
  const route = fixture.sleeperRoute;
  fixture.sleeperRoute = path => {
    if (path === "/v1/league/90/winners_bracket") return "FAIL";
    if (path === "/v1/league/90") return { league_id: "90", season: "2025", status: "complete", previous_league_id: null };
    return route(path);
  };
  const diagnostics = await prepare(page, fixture);
  await loadRecommendationDashboard(page);
  await page.locator("#portfolioSection > summary").click();
  await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
  const history = page.locator("#portfolio-detail-100 .portfolio-history-row");
  await expect(history.locator(".portfolio-history-place")).toHaveText(["Live", "—"]);
  await expect(history.nth(1)).toHaveClass(/tier-unknown/);
  await expect(page.locator("#portfolio-detail-100 .portfolio-history-status")).toHaveCount(0);
  await page.evaluate(() => resetDashboard());
  expect(await page.evaluate(() => [portfolioExpanded.size, portfolioHistoryCache.size])).toEqual([0, 0]);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("production package includes the Portfolio Summary guide and styles", () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const { preparePages } = require("./prepare_command_center_pages.js");
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "cc-pages-"));
  try {
    const files = preparePages(__dirname, path.join(temporary, "site"));
    for (const name of ["help/portfolio-summary.html", "portfolio.css", "portfolio_history.js", "team_outlook.js", "team_outlook_view.js", "team_outlook.css"]) {
      expect(files).toContain(name);
    }
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});

// PORTFOLIO.2 — Trophy case.
function trophyFixture({ failBracket = false } = {}) {
  const base = portfolioFixture();
  const rosters12 = (myId, extra = {}) => Array.from({ length: 12 }, (_, i) => ({
    roster_id: i + 1,
    owner_id: i + 1 === myId ? "200" : `o${i + 1}`,
    settings: { wins: 7, losses: 7, ties: 0, ppts: 1400 + i * 10, ...(extra[i + 1] || {}) }
  }));
  const bracket = [
    { r: 1, m: 1, t1: 4, t2: 5, w: 4, l: 5 },
    { r: 1, m: 2, t1: 6, t2: 3, w: 3, l: 6 },
    { r: 2, m: 3, t1: 1, t2: 4, w: 1, l: 4 },
    { r: 2, m: 4, t1: 2, t2: 3, w: 2, l: 3 },
    { r: 2, m: 5, t1: 5, t2: 6, w: 5, l: 6, p: 5 },
    { r: 3, m: 6, t1: 1, t2: 2, w: 1, l: 2, p: 1 },
    { r: 3, m: 7, t1: 4, t2: 3, w: 3, l: 4, p: 3 }
  ];
  const leagues = {
    "2025": [
      { league_id: "T1", season: "2025", status: "complete", name: "Title League", settings: { type: 2 } },
      { league_id: "T2", season: "2025", status: "complete", name: "Runner League", settings: { type: 2 } },
      { league_id: "T3", season: "2025", status: "complete", name: "Axe League", settings: { type: 3 } },
      { league_id: "T4", season: "2025", status: "complete", name: "Missed League", settings: { type: 0 } }
    ],
    "2024": [
      { league_id: "T5", season: "2024", status: "complete", name: "Bronze League With A Very Long Name For Narrow Screens", settings: { type: 2 } },
      { league_id: "T6", season: "2024", status: "complete", name: "Broken Bracket League", settings: { type: 2 } }
    ]
  };
  const data = {
    T1: { rosters: rosters12(1), bracket },
    T2: { rosters: rosters12(2), bracket },
    T3: { rosters: Array.from({ length: 6 }, (_, i) => ({ roster_id: i + 1, owner_id: i === 0 ? "200" : `o${i + 1}`, settings: { eliminated: i === 0 ? null : i + 10 } })) },
    T4: { rosters: rosters12(9), bracket },
    T5: { rosters: rosters12(3), bracket },
    T6: { rosters: rosters12(8), bracket: failBracket ? "FAIL" : bracket }
  };
  const requests = [];
  const sleeperRoute = path => {
    const list = path.match(/^\/v1\/user\/200\/leagues\/nfl\/(\d{4})$/);
    if (list) {
      if (list[1] === "2026") return undefined;
      requests.push(path);
      return leagues[list[1]] || [];
    }
    const league = path.match(/^\/v1\/league\/(T\d)\/(rosters|winners_bracket)$/);
    if (league) {
      requests.push(path);
      return league[2] === "rosters" ? data[league[1]].rosters : data[league[1]].bracket;
    }
    return base.sleeperRoute(path);
  };
  return { ...base, sleeperRoute, requests };
}

test("trophy case loads on open, lists years newest first and is saved", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const fixture = trophyFixture();
  const diagnostics = await prepare(page, fixture);
  await loadRecommendationDashboard(page);
  await page.locator("#portfolioSection > summary").click();

  const trophyCase = page.locator("#portfolioTrophyCase");
  await expect(trophyCase).toBeVisible();
  await expect(page.locator("#portfolioTrophyTotals .portfolio-trophy-total")).toHaveCount(0);
  // Only what the Chopped section asks for.
  await expect.poll(() => fixture.requests).toEqual(["/v1/user/200/leagues/nfl/2025"]);
  // UX.1: its own Teams section, right after Portfolio Summary and Chopped.
  const order = await page.evaluate(() => {
    const box = document.querySelector("#portfolioTrophyCase");
    return [box.classList.contains("dashboard-section"), box.previousElementSibling?.id, !!box.closest("#portfolioSection"), box.closest(".tab-panel")?.id];
  });
  expect(order).toEqual([true, "choppedSection", false, "tab-teams"]);

  await trophyCase.locator("summary").click();
  const years = trophyCase.locator(".portfolio-trophy-year-toggle");
  await expect(years).toHaveCount(2);
  await expect(years.locator(".portfolio-trophy-season")).toHaveText(["2025", "2024"]);
  await expect(years.nth(0).locator(".trophy-icon")).toHaveCount(3);
  expect(await years.nth(0).locator(".trophy-icon").evaluateAll(icons => icons.map(i => i.getAttribute("class"))))
    .toEqual(["trophy-icon trophy-gold", "trophy-icon trophy-gold", "trophy-icon trophy-silver"]);
  await expect(years.nth(0)).toHaveAttribute("aria-label", "2025: 2 titles, 1 second");
  await expect(years.nth(1)).toHaveAttribute("aria-label", "2024: 1 third");
  await expect(page.locator("#portfolioTrophyTotals")).toHaveAttribute("aria-label", "2 titles, 1 second, 1 third");
  await expect(page.locator("#portfolioTrophyTotals .portfolio-trophy-total")).toHaveText(["2", "1", "1"]);

  await years.nth(0).click();
  await expect(years.nth(0)).toHaveAttribute("aria-expanded", "true");
  const leagues = trophyCase.locator(".portfolio-trophy-league");
  await expect(leagues.locator(".portfolio-trophy-name")).toHaveText(["Axe League", "Title League", "Runner League"]);
  await expect(leagues.locator(".portfolio-trophy-place")).toHaveText(["1st", "1st", "2nd"]);
  // UX.1: the league type glyph replaces the Chopped tag.
  await expect(leagues.locator(".portfolio-player-tag")).toHaveCount(0);
  await expect(leagues.nth(0).locator(".league-type-icon.league-type-chopped")).toHaveCount(1);
  await expect(leagues.nth(1).locator(".league-type-icon")).toHaveCount(1);
  await expect(leagues.nth(1).locator(".league-type-chopped")).toHaveCount(0);
  await expect(leagues.nth(1).locator(".league-name-clip")).toHaveAttribute("title", "Title League");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
  // 10 yearly league lists (2017-2025 here, 2026 from the normal route) + 11 league requests, and 2025 once more for Chopped.
  expect(fixture.requests.filter(p => /leagues\/nfl/.test(p))).toHaveLength(10);
  expect(fixture.requests.filter(p => /\/league\/T/.test(p))).toHaveLength(11);

  // A fresh visit: totals show closed, and opening only rechecks the yearly lists.
  const saved = await page.evaluate(() => localStorage.getItem("scc_league_seasons_v1:200"));
  expect(JSON.parse(saved).updatedAt).toBeTruthy();
  fixture.requests.length = 0;
  await loadRecommendationDashboard(page);
  await page.locator("#portfolioSection > summary").click().catch(() => {});
  if (!(await page.locator("#portfolioSection").evaluate(el => el.open))) await page.locator("#portfolioSection > summary").click();
  await expect(page.locator("#portfolioTrophyTotals .portfolio-trophy-total")).toHaveText(["2", "1", "1"]);
  await page.locator("#portfolioTrophyCase summary").click();
  await expect(page.locator("#portfolioTrophyCase .portfolio-trophy-year-toggle")).toHaveCount(2);
  await expect(page.locator("#portfolioTrophyCase .portfolio-history-legend")).toContainText("Saved on this device");
  expect(fixture.requests.filter(p => /\/league\/T/.test(p))).toEqual([]);

  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("trophy case reports a failed league and retries it on the next open", async ({ page }) => {
  const fixture = trophyFixture({ failBracket: true });
  const diagnostics = await prepare(page, fixture);
  await loadRecommendationDashboard(page);
  await page.locator("#portfolioSection > summary").click();
  const trophyCase = page.locator("#portfolioTrophyCase");
  await trophyCase.locator("summary").click();
  await expect(trophyCase).toContainText("Some leagues could not be checked.");
  await expect(trophyCase.locator(".portfolio-trophy-year-toggle")).toHaveCount(2);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("scc_league_seasons_v1:200")));
  expect(saved.updatedAt).toBeNull();
  expect(Object.keys(saved.leagues).sort()).toEqual(["T1", "T2", "T3", "T4", "T5"]);
  fixture.requests.length = 0;
  await trophyCase.locator("summary").click();
  await trophyCase.locator("summary").click();
  await expect.poll(() => fixture.requests.filter(p => /\/league\/T6/.test(p)).length).toBe(2);
  await expect(trophyCase).toContainText("Some leagues could not be checked.");
  expect(fixture.requests.filter(p => /\/league\/T[1-5]/.test(p))).toEqual([]);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("league history reuses saved seasons without refetching", async ({ page }) => {
  const fixture = portfolioFixture();
  const diagnostics = await prepare(page, fixture);
  await page.goto(base);
  await page.evaluate(() => localStorage.setItem("scc_league_seasons_v1:200", JSON.stringify({
    v: 1, updatedAt: null,
    leagues: { "90": { previous: null, row: { leagueId: "90", season: "2025", name: "Browser Test League", teams: 12,
      place: 2, inBracket: true, live: false, record: "11-3", tier: "silver", pct: 92, chopped: false } } }
  })));
  await loadRecommendationDashboard(page);
  await page.locator("#portfolioSection > summary").click();
  await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
  const history = page.locator("#portfolio-detail-100 .portfolio-history-row");
  await expect(history.locator(".portfolio-history-place")).toHaveText(["Live", "2nd"]);
  await expect(page.locator("#portfolio-detail-100 .portfolio-history-status")).toHaveCount(0);
  expect(fixture.requests).toEqual([]);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

// PORTFOLIO.3 — Draft Picks group.
test("draft picks follow Tight Ends with traded-in owners and estimates", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const fixture = portfolioFixture();
  fixture.league = { ...fixture.league, settings: { ...fixture.league.settings, type: 2, draft_rounds: 2, playoff_teams: 6 } };
  // Owner (roster 1, 8-4) is 1st; roster 12 has the lowest Max PF of the rest.
  fixture.rosters = fixture.rosters.map(r => r.roster_id === 12 ? { ...r, settings: { ...r.settings, ppts: 900 } } : r);
  const route = fixture.sleeperRoute;
  let pickRequests = 0;
  fixture.sleeperRoute = path => {
    if (path === "/v1/league/100/traded_picks") {
      pickRequests++;
      return [
        { season: "2027", round: 1, roster_id: 12, owner_id: 1, previous_owner_id: 12 },
        { season: "2027", round: 2, roster_id: 1, owner_id: 5, previous_owner_id: 1 }
      ];
    }
    if (path === "/v1/league/100/drafts") return [{ season: "2026", status: "complete", type: "linear" }];
    if (path === "/v1/league/100/users") return [{ user_id: "o12", display_name: "LastPlace" }, { user_id: "200", display_name: "browser-test" }];
    return route(path);
  };
  const diagnostics = await prepare(page, fixture);
  await loadRecommendationDashboard(page);
  await page.locator("#portfolioSection > summary").click();
  await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
  const detail = page.locator("#portfolio-detail-100");
  await expect(detail.locator(".portfolio-position-heading .exposure-position"))
    .toHaveText(["Quarterbacks", "Running Backs", "Wide Receivers", "Tight Ends", "Draft Picks"]);
  await expect(detail.locator(".pos-picks")).toHaveCount(1);
  const picks = detail.locator('ul[aria-label="Draft Picks"] > li');
  await expect(picks.locator(".portfolio-player-text")).toHaveText(["2027 1st", "2027 1st", "2028 1st", "2028 2nd"]);
  await expect(picks.nth(0).locator(".portfolio-pick-from")).toHaveText("(LastPlace)");
  await expect(picks.nth(0).locator(".portfolio-pick-value")).toHaveText("1.01");
  await expect(picks.nth(1).locator(".portfolio-pick-from")).toHaveCount(0);
  await expect(picks.nth(1).locator(".portfolio-pick-value")).toHaveText("1.12");
  await expect(picks.nth(1).locator(".portfolio-pick-est")).toHaveText("est.");
  await expect(picks.nth(2).locator(".portfolio-pick-none")).toHaveText("—");
  await expect(picks.nth(0)).toHaveAttribute("aria-label", "2027 1st pick, from LastPlace, estimated pick 1.01");
  await expect(detail.locator(".portfolio-picks .portfolio-detail-meta")).toHaveText("4");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
  await page.evaluate(() => renderPortfolioStandings(selectedLeagues()));
  await expect(page.locator('#portfolio-detail-100 ul[aria-label="Draft Picks"] > li')).toHaveCount(4);
  expect(pickRequests).toBe(1);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("draft picks are not shown for non-dynasty leagues and report a failure", async ({ page }) => {
  const fixture = portfolioFixture();
  const diagnostics = await prepare(page, fixture);
  await loadRecommendationDashboard(page);
  await page.locator("#portfolioSection > summary").click();
  await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
  await expect(page.locator("#portfolio-detail-100 .portfolio-history-row").first()).toBeVisible();
  await expect(page.locator("#portfolio-detail-100 .portfolio-picks")).toHaveCount(0);
  await page.evaluate(() => {
    leagueData[0].league.settings.type = 2;
    leagueData[0].league.settings.draft_rounds = 4;
    portfolioExpanded.clear();
    renderPortfolioStandings(selectedLeagues());
  });
  await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
  await expect(page.locator("#portfolio-detail-100 .portfolio-picks")).toContainText("Draft picks could not be loaded.");
  expect(diagnostics.errors).toEqual([]);
});

// PORTFOLIO.4 — All Dynasty Picks.
test("all dynasty picks loads on open with a dot per pick and slot details", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const fixture = portfolioFixture();
  fixture.league = { ...fixture.league, settings: { ...fixture.league.settings, type: 2, draft_rounds: 2, playoff_teams: 6 } };
  fixture.rosters = fixture.rosters.map(r => r.roster_id === 12 ? { ...r, settings: { ...r.settings, ppts: 900 } } : r);
  const route = fixture.sleeperRoute;
  let pickRequests = 0;
  fixture.sleeperRoute = path => {
    if (path === "/v1/league/100/traded_picks") {
      pickRequests++;
      return [{ season: "2027", round: 1, roster_id: 12, owner_id: 1 }, { season: "2027", round: 2, roster_id: 1, owner_id: 5 }];
    }
    if (path === "/v1/league/100/drafts") return [];
    if (path === "/v1/league/100/users") return [{ user_id: "o12", display_name: "LastPlace" }];
    return route(path);
  };
  const diagnostics = await prepare(page, fixture);
  await loadRecommendationDashboard(page);
  await page.locator("#portfolioSection > summary").click();
  const box = page.locator("#portfolioAllPicks");
  // UX.1: its own Teams section, right after the Trophy Case.
  expect(await page.evaluate(() => [document.querySelector("#portfolioAllPicks").previousElementSibling?.id,
    !!document.querySelector("#portfolioAllPicks").closest("#portfolioSection")])).toEqual(["portfolioTrophyCase", false]);
  // TEAM-OUTLOOK.1: the open list already asked for the picks, for its scores.
  await expect.poll(() => pickRequests).toBe(1);
  // UX.1: tap the header's left edge (its centre is the "?" guide link).
  await box.locator("summary").click({ position: { x: 12, y: 18 } });
  await expect(page.locator("#portfolioAllPicksMeta")).toHaveText("2027 · 2 picks");
  const rounds = box.locator(".portfolio-allpicks-round");
  await expect(rounds).toHaveCount(1);
  const slots = rounds.first().locator(".portfolio-allpicks-toggle");
  await expect(slots).toHaveCount(12);
  await expect(slots.nth(0)).toHaveAttribute("aria-label", "1.01: 1 pick");
  await expect(slots.nth(1)).toBeDisabled();
  await expect(slots.nth(1).locator(".portfolio-allpicks-none")).toHaveText("—");
  await expect(slots.nth(11).locator(".portfolio-allpicks-dot")).toHaveCount(1);
  await slots.nth(0).click();
  const leagues = box.locator(".portfolio-allpicks-league");
  await expect(leagues).toHaveCount(1);
  await expect(leagues.first()).toContainText("Browser Test League (LastPlace)");
  await expect(leagues.first().locator(".portfolio-allpicks-est")).toHaveText("est. 1.01");
  await expect(box).toContainText("2028: 1 1st, 1 2nd.");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
  // The league panel reuses the same data.
  // UX.1: All Dynasty Picks is its own section, so Portfolio Summary closed.
  if (!(await page.locator("#portfolioSection").evaluate(el => el.open))) await page.locator("#portfolioSection > summary").click({ position: { x: 12, y: 18 } });
  await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
  await expect(page.locator('#portfolio-detail-100 ul[aria-label="Draft Picks"] > li')).toHaveCount(4);
  expect(pickRequests).toBe(1);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test('collapsed suggestion headers show one small colored dot per suggestion, hidden when open', async ({page}) => {
  const diagnostics = await prepare(page,{
    roster:{...roster,players:['123','124','125'],starters:['123']},
    players:{
      '123':{...player,full_name:'Teamless Starter',team:null,injury_status:null},
      '124':{...player,player_id:'124',full_name:'Thursday Replacement',injury_status:null},
      '125':{...player,player_id:'125',full_name:'Teamless Bench',team:null,injury_status:null}
    },
    projections:{'124':12},
    gameDateOverrides:{'2026-13-0':'2026-12-03'}
  });
  await loadRecommendationDashboard(page);
  for (const [sectionId,dotsId,summaryId] of [
    ['thursdaySuggestionsSection','thursdaySuggestionsSectionDots','thursdaySuggestionsSectionSummary'],
    ['suggestionsSection','suggestionsSectionDots','suggestionsSectionSummary']
  ]) {
    const section = page.locator('#'+sectionId);
    if (await section.getAttribute('open') !== null) await section.locator(':scope > summary').click();
    const dots = page.locator('#'+dotsId+' .section-suggestion-dot');
    const summary = await page.locator('#'+summaryId).textContent();
    const total = Number(/(\d+) suggestions?/.exec(summary)[1]);
    expect(total).toBeGreaterThan(0);
    await expect(dots).toHaveCount(total);
    await expect(page.locator('#'+dotsId)).toBeVisible();
    await expect(page.locator('#'+dotsId)).toHaveAttribute('aria-label',new RegExp('^'+total+' suggestions?: '));
    const size = await dots.first().evaluate(el => {
      const box = el.getBoundingClientRect();
      return {w:box.width,h:box.height,radius:getComputedStyle(el).borderRadius};
    });
    expect(size.w).toBe(5);
    expect(size.h).toBe(5);
    // The teamless starter's replacement is an Alert, so every dot here is red.
    await expect(page.locator('#'+dotsId+' .section-suggestion-dot.red')).toHaveCount(total);
    await section.locator(':scope > summary').click();
    await expect(page.locator('#'+dotsId)).toBeHidden();
    await section.locator(':scope > summary').click();
    await expect(page.locator('#'+dotsId)).toBeVisible();
  }
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

for (const width of [1440,390,320]) {
  test(`large suggestion dot rows wrap without overflow at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    const diagnostics = await prepare(page);
    await loadDashboard(page, base + '/?injuryPreview=1');
    const section = page.locator('#suggestionsSection');
    if (await section.getAttribute('open') !== null) await section.locator(':scope > summary').click();
    await page.evaluate(() => {
      const types = ['availability','points','flex','questionable'];
      renderSectionSuggestionDots('suggestionsSectionDots',
        Array.from({length:70},(_,index) => ({type:types[index % 4]})));
    });
    const dots = page.locator('#suggestionsSectionDots .section-suggestion-dot');
    await expect(dots).toHaveCount(70);
    const layout = await page.evaluate(() => {
      const host = document.getElementById('suggestionsSectionDots');
      const card = host.closest('summary').getBoundingClientRect();
      const box = host.getBoundingClientRect();
      const tops = new Set([...host.children].map(dot => Math.round(dot.getBoundingClientRect().top)));
      return {
        pageOverflow:document.documentElement.scrollWidth > window.innerWidth,
        insideCard:box.left >= card.left && box.right <= card.right,
        rows:tops.size
      };
    });
    expect(layout.pageOverflow).toBe(false);
    expect(layout.insideCard).toBe(true);
    expect(layout.rows).toBeGreaterThan(width === 1440 ? 0 : 1);
    expect(diagnostics.errors).toEqual([]);
  });
}

// ----------------------------------
// UI-REDESIGN.1: Filters panel, league type icons, compact Lineup Alerts
// ----------------------------------

test("UI-REDESIGN.1 filters panel: type tiles, combined Redraft / Keeper, saved Best Ball switch", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const diagnostics = await prepare(page);
  await loadDashboard(page, base);
  const panel = page.locator("#filtersPanel");
  // NAV.1: the panel lives in the filter sheet, opened from the header pill.
  await expect(page.locator("#filterSheet #filtersPanel")).toHaveCount(1);
  await expect(page.locator("#filterPillText")).toHaveText("1 of 1 leagues");
  await openFilterSheet(page);
  const tiles = panel.locator("#leagueTypeFilters button.type-tile");
  await expect(tiles).toHaveCount(4);
  await expect(tiles.locator(".type-tile-label")).toHaveText(["Dynasty","Redraft / Keeper","Chopped","Other"]);
  await expect(page.locator("#countType_redraft")).toHaveText("1");
  await expect(page.locator('#leagueTypeFilters [data-league-type="redraft"]')).toHaveAttribute("aria-label","Redraft / Keeper, 1 league");
  await expect(tiles.first().locator(".league-type-icon")).toHaveAttribute("aria-hidden","true");
  const tileTops = await tiles.evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tileTops).size).toBe(1);
  await expect(page.locator("#filterShowingStatus")).toHaveText("Showing 1 of 1 league");
  await expect(page.locator("#bestBallSummary")).toHaveText("0 leagues · applies to every league type");
  await expect(page.locator("#bestBallToggle")).toHaveText("ON");

  await setLeagueTile(page,"redraft",false);
  await expect(page.locator("#filterShowingStatus")).toHaveText("Showing 0 of 1 league");
  await expect(page.locator("#leagueCount")).toHaveText("0");
  await setBestBall(page,false);
  // Choices survive a reload.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("scc_league_filter_v1")))).toEqual({
    types:{dynasty:true,redraft:false,chopped:true,other:true},bestBall:false,kickers:false
  });
  await page.reload();
  await expect(page.locator('#leagueTypeFilters [data-league-type="redraft"]')).toHaveAttribute("aria-pressed","false");
  await expect(page.locator("#bestBallToggle")).toHaveAttribute("aria-checked","false");
  await expect(page.locator("#bestBallToggle")).toHaveText("OFF");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(diagnostics.errors).toEqual([]);
});

test("UI-REDESIGN.1 keeper leagues count under Redraft / Keeper and show their own icon label", async ({ page }) => {
  const diagnostics = await prepare(page, { league: { ...league, settings: { ...league.settings, type: 1 } } });
  await loadDashboard(page, base);
  await expect(page.locator("#countType_redraft")).toHaveText("1");
  await expect(page.locator("#countType_dynasty")).toHaveText("0");
  const icon = page.locator("#portfolioStandings .portfolio-standing-name .league-type-icon");
  await expect(icon).toHaveAttribute("aria-label","Keeper league");
  await expect(icon).toHaveClass(/league-type-redraft/);
  await expect(page.locator("#questionableList .alert-league-item .league-type-icon")).toHaveAttribute("aria-label","Keeper league");
  expect(diagnostics.errors).toEqual([]);
});

for (const width of [320, 390]) {
  test(`UI-REDESIGN.1 Lineup Alerts summary boxes and player cards at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const diagnostics = await prepare(page, {
      league: { ...league, settings: { ...league.settings, type: 2 } },
      getStagingSnapshot: () => stagingSnapshot()
    });
    await page.goto(base + "/?injuryPreview=1");
    await page.locator("#sleeperUsername").fill("browser-test");
    await page.locator("#loadButton").click();
    await expect(page.locator("#questionableCount")).toHaveText("1");
    const section = page.locator("#lineupAlertsSection");
    await expect(section).not.toHaveAttribute("open","");
    await expect(page.locator("#highPrioritySummary")).toHaveClass(/alert-summary-zero/);
    await expect(page.locator("#questionableSummary")).not.toHaveClass(/alert-summary-zero/);
    await expect(page.locator("#questionableSummary")).toContainText("To review");
    await section.locator(":scope > summary").click();

    const card = page.locator("#questionableList .practice-card.alert-card");
    await expect(card).toHaveClass(/alert-tone-orange/);
    const toggle = card.locator(".alert-card-toggle");
    await expect(toggle).toHaveAttribute("aria-expanded","false");
    await expect(card.locator(".alert-card-body")).toBeHidden();
    // Header: name then team logo; Q in front of the injury; league count; small practice boxes.
    const nameLine = card.locator(".alert-card-main .practice-player-name");
    expect(await nameLine.evaluate(el => [...el.children].map(c => c.className.split(" ")[0]))).toEqual(["exposure-position","alert-player-name","alert-team-logo"]);
    const injuryLine = card.locator(".alert-card-injury");
    await expect(injuryLine.locator(".alert-tag-short")).toHaveText("Q");
    expect(await injuryLine.evaluate(el => el.firstElementChild.classList.contains("alert-card-tags") && el.lastElementChild.classList.contains("practice-injury"))).toBe(true);
    await expect(card.locator(".alert-card-count")).toHaveText("1 league");
    await expect(card.locator(".alert-mini-day")).toHaveCount(3);
    await expect(card.locator(".alert-mini-day-value").first()).toHaveText("LP");
    await expect(card.locator(".alert-mini-day").first()).toHaveAttribute("aria-label",/Limited/);

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded","true");
    const leagueRow = card.locator(".alert-league-item");
    await expect(leagueRow.locator(".league-type-icon")).toHaveAttribute("aria-label","Dynasty league");
    await expect(leagueRow.locator(".practice-league-name")).toHaveText("Browser Test League");
    await expect(leagueRow.locator(".inline-league-record")).toHaveText("8-4");
    await expect(leagueRow.locator(".practice-league-place")).toHaveText("1st");
    await expect(card.locator(".alert-card-report .practice-days")).toBeVisible();
    await expect(card.locator(".alert-card-report .practice-source-details")).toBeVisible();

    // Stays open across a dashboard render; the header itself also toggles.
    await page.evaluate(() => renderDashboard());
    await expect(page.locator("#questionableList .alert-card-toggle")).toHaveAttribute("aria-expanded","true");
    await page.locator("#questionableList .alert-card-header").click({ position: { x: 120, y: 10 } });
    await expect(page.locator("#questionableList .alert-card-toggle")).toHaveAttribute("aria-expanded","false");

    // By League: league card with icon, record and place, player count.
    await page.locator('[data-alert-view="league"]').click();
    const leagueCard = page.locator("#questionableList .league-alert-card.alert-card");
    await expect(leagueCard.locator(".league-alert-title .league-type-icon")).toHaveAttribute("aria-label","Dynasty league");
    await expect(leagueCard.locator(".alert-card-count")).toHaveText("1 player");
    await expect(leagueCard.locator(".alert-card-body")).toBeHidden();
    await leagueCard.locator(".alert-card-toggle").click();
    await expect(leagueCard.locator(".league-alert-practice")).toBeVisible();
    await expect(page.locator("#questionableCount")).toHaveText("1");

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("UI-REDESIGN.1 red Out starter gets a practice card and simple cards keep their tags", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const diagnostics = await prepare(page, {
    league: { ...league, roster_positions: ["WR","QB","BN"] },
    roster: { ...roster, players: ["123","124"], starters: ["123","124"] },
    players: {
      "123": { ...player, injury_status: "Out" },
      "124": { ...player, player_id: "124", full_name: "Bye Quarterback", position: "QB", team: "BAL", fantasy_positions: ["QB"], injury_status: null }
    },
    projections: { "123": 15, "124": 12 },
    getStagingSnapshot: () => stagingSnapshot()
  });
  await page.goto(base + "/?injuryPreview=1");
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
  await expect(page.locator("#highPriorityCount")).toHaveText("2");
  await openLineupAlerts(page);
  const list = page.locator("#highPriorityList");
  const out = list.locator(".practice-card.alert-card");
  await expect(out).toHaveCount(1);
  await expect(out).toHaveClass(/alert-tone-red/);
  await expect(out.locator(".alert-tag-short")).toHaveText("O");
  await expect(out.locator(".alert-tag-short")).toHaveAttribute("aria-label","Out");
  const bye = list.locator(".alert-item.alert-card").filter({ hasText: "Bye Quarterback" });
  await expect(bye.locator(".alert-tag-short")).toHaveText("BYE");
  await expect(bye).toContainText("No game this week");
  await expect(bye.locator(".alert-league-item .league-type-icon")).toHaveAttribute("aria-label","Redraft league");
  expect(diagnostics.errors).toEqual([]);
});

test("UI-REDESIGN.1 league type icons appear in portfolio, suggestions and the package", async ({ page }) => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const { preparePages } = require("./prepare_command_center_pages.js");
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "cc-pages-"));
  try {
    const files = preparePages(__dirname, path.join(temporary, "site"));
    for (const name of ["filters_alerts.css","league_type_icons.css","league_type_icons.js","help/filters.html"]) expect(files).toContain(name);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
  const diagnostics = await prepare(page, { league: { ...league, settings: { ...league.settings, type: 3 } } });
  await page.goto(base);
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
  await expect(page.locator("#questionableCount")).toHaveText("1");
  // CHOPPED.1: Chopped leagues are listed in their own section, with their cleaver glyph.
  await expect(page.locator("#portfolioStandings .league-type-icon")).toHaveCount(0);
  await expect(page.locator("#portfolioStandings")).toContainText("Your Chopped leagues have their own section below.");
  await page.evaluate(() => SCCNav.openSection("choppedSection"));
  await expect(page.locator("#choppedBody .league-type-icon")).toHaveCount(1);
  await expect(page.locator("#choppedBody .league-type-icon")).toHaveClass(/league-type-chopped/);
  await expect(page.locator("#countType_chopped")).toHaveText("1");
  const suggestionIcon = page.locator("#suggestionsList .league-title .league-type-icon").first();
  await expect(suggestionIcon).toHaveAttribute("aria-label","Chopped league");
  await expect(suggestionIcon.locator("svg path")).toHaveCount(1);
  expect(diagnostics.errors).toEqual([]);
});

// UI-REDESIGN.1 — GameDay loads the shared glyph styles, so league icons stay 16px.
test("UI-REDESIGN.1 GameDay league type icons are small glyphs", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const diagnostics = await prepare(page, { league: playoffLeague, brackets: playoffBrackets, exposureFixtures: true });
  await loadDashboard(page, base);
  await openGameDay(page);
  const player = page.locator("#gamedayPanel details.exposure-player").first();
  for (const button of await page.locator(".gameday-day").all()) {
    await button.click();
    if (await player.count()) break;
  }
  await player.evaluate(el => { for (let d = el; d; d = d.parentElement?.closest("details")) d.open = true; });
  // GAMEDAY-LIVE.2: a title league shows a green dot on the closed row and its glyph in the league row.
  await expect(player.locator("summary .stake-glyph.playoff-championship")).toHaveCount(0);
  await expect(player.locator(".exposure-league .stake-glyph")).toHaveAttribute("aria-label", "Title");
  await expect(player.locator("summary .exposure-dot.own")).toHaveCount(1);
  // GAMEDAY-LIVE.2A: my leagues sit in their own highlighted box.
  await expect(player.locator(".exposure-mine .exposure-mine-heading")).toContainText("My leagues");
  await expect(player.locator(".exposure-mine .exposure-league")).toHaveCount(1);
  const icon = player.locator(".exposure-league .league-type-icon").first();
  await expect(icon).toBeVisible();
  const box = await icon.boundingBox();
  expect(box.width).toBeLessThanOrEqual(17);
  expect(box.height).toBeLessThanOrEqual(17);
  await expect(icon).toHaveAttribute("aria-label", /league$/);
  await expect(player.locator(".exposure-league .league").first()).toContainText(/\S/);
  expect(diagnostics.errors).toEqual([]);
});

// COMPACT-ROWS.1: one-line Portfolio Summary rows (approved option C).
for (const width of [320, 390, 1440]) {
  test(`COMPACT-ROWS.1 portfolio league rows stay on one line at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const fullName = "Bucky Brawl: Thanos Edition 2.0 With A Long Name Dynasty League";
    const shortName = "Bucky Brawl: Thanos Edition 2.0 With A Long Name";
    const diagnostics = await prepare(page, {
      league: { ...league, name: fullName, settings: { ...league.settings, type: 2 } }
    });
    await loadRecommendationDashboard(page);
    await page.locator("#portfolioSection > summary").click();

    await expect(page.locator("#portfolioStandings .portfolio-standing-header"))
      .toHaveText(["League", "Place*", "PF", "Max", "Score"]);
    const row = page.locator('#portfolioStandings [data-portfolio-league="100"]');
    const name = row.locator(".portfolio-standing-name");
    await expect(name).toHaveText(shortName);
    await expect(name).toHaveAttribute("title", fullName);
    await expect(row).toHaveAttribute("aria-label", new RegExp(`^${fullName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\. Place `));
    // Plain numbers (no ordinal suffix) in chips, or a dash when unknown.
    const cells = row.locator(".portfolio-standing-place");
    await expect(cells).toHaveCount(4);
    // Nobody to compare with here, so there is no Team Outlook score.
    await expect(cells.last()).toHaveText("—");
    for (const text of await cells.allTextContents()) expect(text).toMatch(/^(\d+|—)$/);
    await expect(row.locator(".portfolio-rank-chip").first()).toBeVisible();
    // One line: the name never wraps; a long name is cut off with an ellipsis.
    const metrics = await name.evaluate(el => ({
      height: el.getBoundingClientRect().height,
      lineHeight: parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.4,
      whiteSpace: getComputedStyle(el).whiteSpace,
      overflow: getComputedStyle(el).textOverflow
    }));
    expect(metrics.whiteSpace).toBe("nowrap");
    expect(metrics.overflow).toBe("ellipsis");
    expect(metrics.height).toBeLessThan(metrics.lineHeight * 1.5);
    // The chevron (4px left of the name, as approved) stays inside the card.
    const chevronLeft = await name.evaluate(el => el.getBoundingClientRect().left - 3);
    const cardLeft = await page.locator("#portfolioSection").evaluate(el => el.getBoundingClientRect().left + 4);
    expect(chevronLeft).toBeGreaterThanOrEqual(cardLeft - 1);
    // No commissioner indicator on the row; the full name shows once open.
    await expect(row.locator(".commissioner-dot, .commissioner-tag")).toHaveCount(0);
    await row.click();
    await expect(page.locator("#portfolio-detail-100 .portfolio-league-fullname")).toHaveText(fullName);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
  });
}

// A Chopped league of 6 teams; rosters 2 and 3 were chopped in weeks 1 and 2.
function choppedRosters(myEliminated) {
  const others = Array.from({ length: 5 }, (_, i) => ({
    roster_id: i + 2, owner_id: `o${i + 2}`, players: [], starters: [],
    settings: { wins: 0, losses: 0, ties: 0, fpts: 900, ppts: 1000, eliminated: i < 2 ? i + 1 : null }
  }));
  const mine = { ...roster, players: myEliminated ? [] : roster.players, starters: myEliminated ? [] : roster.starters,
    settings: { ...roster.settings, eliminated: myEliminated ?? null } };
  return [mine, ...others];
}

// ---- CHOPPED.1: the Chopped section on Teams ----------------------------------------------------

// Week 13 of 2026. League 100 has 18 teams: team t was chopped in week 19 - t, so 1 to 6 are alive.
// out: I was chopped in week 9, together with team 10. League 90 of 2025, where I was the last one.
function choppedFixture({ week: rich = false, points = {}, out = false, fail = () => false, past = true, offers = false, name = "Sleeper Vikings Chaos Chopped League" } = {}) {
  const asked = [], day = 86400000, start = Date.parse("2026-09-09T12:00:00Z"), LOST = "This player was claimed by another owner.", FULL = "Unfortunately, your roster will have too many players after this transaction.";
  const wednesday = week => start + (week - 1) * 7 * day, used = { 1: 360, 2: 300, 3: 900, 4: 100 };
  const teams = (mine, weekOf) => Array.from({ length: 18 }, (_, i) => i + 1).map(id => ({ roster_id: id, owner_id: id === 1 ? "200" : `o${id}`, players: id === 1 && mine ? ["123"] : [], starters: id === 1 && mine ? ["123"] : [],
    settings: { wins: 0, losses: 0, ties: 0, fpts: 900, ppts: 1000, waiver_budget_used: used[id] || 0, eliminated: weekOf(id) } }));
  const gone = id => id === 1 ? out ? 9 : null : id > 6 ? 19 - id : null;
  const bid = (week, team, player, amount, note) => ({ type: "waiver", status: note ? "failed" : "complete", leg: week, status_updated: wednesday(week), created: wednesday(week), settings: { waiver_bid: amount }, adds: { [player]: team }, metadata: { notes: note || "ok" } });
  const chop = (week, team) => ({ type: "chopped", status: "complete", leg: week, status_updated: wednesday(week) + 6 * day, roster_ids: [team], drops: offers && week === 12 ? { "3": team } : {} });
  const weeks = { 4: [bid(4, 1, "1", 60), bid(4, 5, "1", 50, LOST)], 9: [bid(9, 1, "2", 300), bid(9, 3, "2", 100, LOST), bid(9, 2, "3", 200), bid(9, 1, "3", 170, LOST), bid(9, 4, "3", 40, LOST), bid(9, 5, "3", 250, FULL), bid(9, 4, "4", 0), ...Array.from({ length: 9 }, (_, i) => bid(9, 3, `1${i}`, 20 - i))] };
  const choppedLeague = { ...league, name, total_rosters: 18, status: "in_season", season: "2026", settings: { ...league.settings, type: 3, waiver_budget: 1000, disable_trades: 1 } };
  const before = (league_id, type, title) => ({ ...choppedLeague, league_id, name: title, season: "2025", status: "complete", settings: { ...choppedLeague.settings, type } });
  const players = { "123": player, ...Object.fromEntries([["1", "Drake", "London", "WR"], ["2", "Brock", "Bowers", "TE"], ["3", "Breece", "Hall", "RB"], ["4", "Joe", "Flacco", "QB"], ...Array.from({ length: 9 }, (_, i) => [`1${i}`, "Depth", `Player${i}`, "WR"])]
    .map(([id, first_name, last_name, position]) => [id, { player_id: id, first_name, last_name, full_name: `${first_name} ${last_name}`, position, fantasy_positions: [position], team: "ATL", active: true }])) };
  const sleeperRoute = path => {
    const [, id, kind, number] = path.match(/^\/v1\/league\/(100|90)\/(transactions|users|rosters)(?:\/(\d+))?$/) || [], year = path.match(/^\/v1\/user\/200\/leagues\/nfl\/(2025)$/);
    if (year || kind === "transactions" || kind === "users" || id === "90") asked.push(path.replace("/v1/", ""));
    if ((year || id) && fail(path)) return "FAIL";
    if (year) return past ? [before("90", 3, "Old Guillotine"), before("91", 2, "Old Dynasty")] : [];
    if (kind === "users") return [{ user_id: "200", display_name: "browser-test", is_owner: id === "90" }, ...Array.from({ length: 16 }, (_, i) => ({ user_id: `o${i + 2}`, display_name: `Manager ${i + 2}` }))];
    if (kind === "rosters" && id === "90") return teams(true, team => team === 1 ? null : 19 - team);
    if (kind === "transactions") return id === "90" ? (number === "5" ? [bid(5, 1, "2", 360)] : []) : [...(weeks[number] || []), ...(number < 13 ? [chop(Number(number), 19 - number)] : [])];
  };
  const fixture = { league: choppedLeague, rosters: teams(!out, gone), players, sleeperRoute };
  // CHOPPED.2: every team still in has a quarterback and a fullback with projections.
  if (rich) {
    const line = { 1: 70, 2: 75, 3: 80, 4: 100, 5: 105, 6: 110, ...points };
    fixture.league = { ...choppedLeague, roster_positions: ["QB", "RB", "BN"], settings: { ...choppedLeague.settings, waiver_type: 2 } };
    fixture.projections = { "123": 15 };
    fixture.projectionStats = {};
    fixture.rosters = fixture.rosters.map(team => {
      const t = team.roster_id;
      if (team.settings.eliminated) return team;
      for (const [id, position] of [[`q${t}`, "QB"], [`f${t}`, "FB"]]) players[id] = { player_id: id, first_name: "Pat", last_name: `${position}${t}`, full_name: `Pat ${position}${t}`, position, fantasy_positions: [position === "FB" ? "RB" : position], team: "ATL", active: true };
      const core = { pass_yd: 0, pass_td: 0, pass_int: 0, rec: 0, rec_yd: 0, rec_td: 0, rush_yd: 0, rush_td: 0, fum_lost: 0 };
      fixture.projections[`q${t}`] = line[t] - 10;
      fixture.projectionStats[`q${t}`] = { ...core, pass_yd: (line[t] - 10) * 25 };
      fixture.projections[`f${t}`] = 10;
      fixture.projectionStats[`f${t}`] = { ...core, rush_yd: 100 };
      return { ...team, players: [...team.players, `q${t}`, `f${t}`], starters: [`q${t}`, `f${t}`] };
    });
  }
  // CHOPPED.3: a back of the team just chopped and a quarterback nobody needs.
  if (offers) for (const [id, points, stats] of [["3", 20, { rush_yd: 200 }], ["4", 12, { pass_yd: 300 }], ["1", 14, { rec_yd: 140 }]]) {
    fixture.projections[id] = points;
    fixture.projectionStats[id] = { pass_yd: 0, pass_td: 0, pass_int: 0, rec: 0, rec_yd: 0, rec_td: 0, rush_yd: 0, rush_td: 0, fum_lost: 0, ...stats };
  }
  return { asked, options: fixture };
}

async function openChopped(page, settings = {}) {
  const fixture = choppedFixture(settings), diagnostics = await prepare(page, fixture.options);
  await loadRecommendationDashboard(page);
  await page.locator("#tabbtn-teams").click();
  const section = page.locator("#choppedSection");
  return { ...fixture, diagnostics, section, row: id => section.locator(`[data-chopped-league="${id}"]`), head: id => section.locator(`[data-chopped-league="${id}"] > button`) };
}
const choppedRead = page => page.waitForFunction(() => [...choppedState.seasons.values()].every(entry => entry.status !== "loading") && [...choppedState.past.values()].flat().every(entry => entry.rosters));

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`CHOPPED.1 a league I am alive in: all bids by week, my money and my roster, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { asked, diagnostics, section, row, head } = await openChopped(page);
    // Right below Portfolio Summary, which has no Chopped league any more.
    expect(await section.evaluate(node => node.previousElementSibling.id)).toBe("portfolioSection");
    await expect(page.locator("#portfolioStandings [data-portfolio-league]")).toHaveCount(0);
    await expect(page.locator("#portfolioHealthIndicator")).toBeHidden();
    await expect(page.locator("#choppedSummary")).toHaveText("1 league alive");
    expect(asked).toEqual(["user/200/leagues/nfl/2025"]);
    await section.locator(":scope > summary").click();
    await expect(row("100").locator(".suggest-name")).toHaveText("Sleeper Vikings Chaos Chopped League");
    await expect(row("100").locator("small").first()).toHaveText("$640 left, 5th most");
    await expect(row("100").locator(".chopped-place")).toHaveText("6teams left");
    await expect(section.locator(".chopped-year > summary")).toHaveText("2025: 1 league, 1 won");
    // The bids are read when the league is opened, and only then.
    expect(asked.filter(path => path.includes("transactions"))).toEqual([]);
    await head("100").click();
    await expect(head("100")).toHaveAttribute("aria-expanded", "true");
    await choppedRead(page);
    expect(asked.filter(path => path.startsWith("league/100/transactions"))).toHaveLength(13);

    // CHOPPED.2: Week comes first. Without projections of every team it says so and shows no danger.
    const open = row("100").locator(".chopped-body"), all = open.locator(".chopped-parts button"), parts = open.locator('.chopped-parts button:not([data-focus$="-week"])'), cards = open.locator(".chopped-bids > li");
    await expect(all).toHaveText(["Week", "Bids", "Season", "Roster"]);
    await expect(all.first()).toHaveAttribute("aria-pressed", "true");
    await expect(open.locator(".status")).toHaveText("A team has no projected points this week, so the danger is unknown.");
    await parts.first().click();
    // The latest week with bids. The dearest first, mine always, the rest on request.
    await expect(open.locator("select")).toHaveValue("9");
    await expect(open.locator(".partner-note").first()).toHaveText("11 players for $644, $374 more than needed.");
    await expect(cards).toHaveCount(8);
    await expect(cards.nth(0)).toContainText("Brock Bowers$300You paid $200 more than needed.");
    await expect(cards.nth(1)).toContainText("Breece Hall$200Manager 2 paid $30 more than needed. Your $170 was 2nd of 3.");
    await expect(cards.nth(2)).toContainText("Manager 3 was the only one to bid.");
    await expect(cards.nth(2).locator("details")).toHaveCount(0);
    await expect(open.locator(".chopped-free")).toHaveText("For $0: J.\u00a0Flacco.");
    await cards.nth(1).locator("summary").click();
    await expect(cards.nth(1).locator(".chopped-list li")).toHaveText(["Manager 2$200", "You$170", "Manager 4$40"]);
    await expect(cards.nth(1).locator("details p")).toHaveText("Did not count: Manager 5 $250 (no free roster spot).");
    await open.getByRole("button", { name: "Show all 11" }).click();
    await expect(cards).toHaveCount(11);
    await expect(cards.nth(1).locator("details")).toHaveAttribute("open", "");

    // Week by week, with the focus where it was.
    const earlier = open.getByRole("button", { name: "Week before" }), later = open.getByRole("button", { name: "Week after" });
    await expect(later).toHaveAttribute("aria-disabled", "true");
    await later.focus();
    await page.keyboard.press("Enter");
    await expect(later).toBeFocused();
    await expect(open.locator("select")).toHaveValue("9");
    await earlier.click();
    await expect(earlier).toBeFocused();
    await expect(open).toContainText("No player was claimed for week 8.");
    await open.locator("select").selectOption("4");
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText("You paid $10 more than needed.");

    await parts.nth(1).click();
    await expect(parts.nth(1)).toBeFocused();
    await expect(open.locator(".chopped-numbers p")).toHaveText(["$360paid for 2 players", "$210more than needed", "$640left now"]);
    const chart = open.locator(".chopped-chart svg"), says = open.locator(".chopped-chart .value-read");
    await expect(says).toHaveText("Week 13: you had $640, a typical finalist $69");
    await expect(chart).toHaveAttribute("aria-label", /You: \$1,000 in week 1, \$640 in week 13\. A typical finalist: \$69 in week 13\./);
    await chart.focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowLeft");
    await expect(says).toHaveText("Week 8: you had $940, a typical finalist $400");
    for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowRight");
    await expect(says).toHaveText("Week 16: a typical finalist $9");
    await expect(open).toContainText("1 bid lost, 1 of them by less than a fifth of the price.");
    await open.locator("summary", { hasText: "Week by week" }).click();
    await expect(open.locator(".chopped-table tbody tr")).toHaveCount(13);
    await expect(open.locator(".chopped-table tbody tr").nth(8)).toHaveText("9$640B.\u00a0Bowers\u00a0$300");

    await parts.nth(2).click();
    await expect(open.locator(".portfolio-player-list li")).toHaveCount(1);
    await expect(open.locator(".commissioner-tag")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await open.evaluate(node => [...node.querySelectorAll("button, select")].every(button => button.getBoundingClientRect().height >= 43.5))).toBe(true);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`CHOPPED.2 in danger: what to do, all teams and their money, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { asked, diagnostics, section, row, head } = await openChopped(page, { week: true });
    await expect(page.locator("#choppedSummary")).toHaveText("1 league alive, 1 in danger");
    await section.locator(":scope > summary").click();
    await expect(head("100").locator("small").first()).toHaveText("6 teams left · $640, 5th most");
    await expect(head("100").locator(".chopped-phase")).toHaveText("In danger");
    await expect(row("100").locator(".chopped-place")).toHaveText(/^\d\d%danger$/);
    // Nothing more is asked for the danger.
    expect(asked).not.toContain("league/100/transactions/1");
    await head("100").focus();
    await page.keyboard.press("Enter");
    await choppedRead(page);
    const open = row("100").locator(".chopped-body");
    await expect(open.locator(".chopped-advice")).toHaveText(/^Spend now: you are the most likely to be chopped\. About \d+ more points would make you as safe as the average team\. Good players are cheap by now, so get the points you need\.$/);
    await expect(open.locator(".chopped-numbers p")).toHaveText([/^\d\d%danger to be chopped in week 13$/, "70your projected points", /^\d\dis average danger$/]);
    await expect(open.getByRole("img", { name: /^Projected points of all 6 teams, from 70 to 110\. You: 70\./ })).toBeVisible();
    await expect(open.locator(".chopped-strip i")).toHaveCount(7);
    // Most danger first; the fullback counts as a running back.
    const lines = open.locator(".chopped-teams tbody tr");
    await expect(lines.locator("th")).toHaveText(["You", "Manager 2", "Manager 3", "Manager 4", "Manager 5", "Manager 6"]);
    await expect(lines.locator("td:nth-child(2)")).toHaveText(["70", "75", "80", "100", "105", "110"]);
    await expect(lines.locator("td:nth-child(4)")).toHaveText(["$640", "$700", "$100", "$900", "$1,000", "$1,000"]);
    await expect(open.locator(".chopped-small")).toContainText("The most anyone can bid against you is $1,000.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await open.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("CHOPPED.2 a safe team builds, a hurt player counts as out, and an unknown projection is no zero", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { diagnostics, section, head, row } = await openChopped(page, { week: true, points: { 1: 120 } });
  await section.locator(":scope > summary").click();
  await expect(head("100").locator(".chopped-phase")).toHaveText("Build");
  await expect(page.locator("#choppedSummary")).toHaveText("1 league alive");
  await head("100").click();
  await expect(row("100").locator(".chopped-advice")).toContainText("Build your final lineup. Good players cost far less than in September. Buy starters who will still help at the end. You have spent 36%, a typical finalist 93% by now.");
  await page.evaluate(() => { playerDatabase.q1.injury_status = "IR"; choppedWeeks.delete(choppedRows().rows[0].rosters); drawChopped(); });
  await expect(head("100").locator(".chopped-phase")).toHaveText("In danger");
  await expect(row("100").locator(".chopped-numbers p").nth(1)).toHaveText("10your projected points");
  await page.evaluate(() => { playerDatabase.q1.injury_status = null; currentProjectionStats.set("q2", { pts_ppr: 20 }); choppedWeeks.delete(choppedRows().rows[0].rosters); drawChopped(); });
  await expect(row("100").locator(".chopped-body .status")).toHaveText("Some projections can't be scored with this league's rules.");
  await expect(row("100").locator(".chopped-place")).toHaveText("6teams left");
  expect(diagnostics.errors).toEqual([]);
});

// CHOPPED.3. Only the two Beta accounts see these parts; the test account becomes one of them.
const choppedForBeta = page => page.evaluate(() => { loadedUsername = "nytman"; drawChopped(); });

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`CHOPPED.3 players with a price and rivals with their bids, for Beta accounts only, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { asked, diagnostics, section, row, head } = await openChopped(page, { week: true, offers: true });
    await section.locator(":scope > summary").click();
    await head("100").click();
    await choppedRead(page);
    const open = row("100").locator(".chopped-body"), parts = open.locator(".chopped-parts button"), cards = open.locator(".chopped-bids > li");
    await expect(parts).toHaveText(["Week", "Bids", "Season", "Roster"]);
    await choppedForBeta(page);
    await expect(parts).toHaveText(["Week", "PlayersBeta", "RivalsBeta", "Bids", "Season", "Roster"]);
    asked.length = 0;
    await parts.nth(1).focus();
    await page.keyboard.press("Enter");
    await expect(parts.nth(1)).toBeFocused();
    await expect(parts.nth(1)).toHaveAttribute("aria-pressed", "true");
    // Joe Flacco would start for nobody, Drake London has no spot in this lineup.
    await expect(open.locator(".partner-note").first()).toHaveText("Players without a team who help your lineup, for the next waivers. You have $640.");
    await expect(cards).toHaveCount(1);
    await expect(cards.locator(".chopped-top")).toHaveText("RBBreece Hall+10.0 a week");
    await expect(cards.locator(".chopped-deal")).toHaveText(/^(Worth it: bid \$\d+\. Likely price \$\d+ to \$\d+, worth \$400 to you\.|Bid up to \$400, not more\. Likely price \$\d+ to \$\d+\.)$/);
    await expect(cards).toContainText("From the chopped team.");
    await expect(cards).toContainText("Helps 5 other teams too.");
    await expect(cards.locator(".is-mine")).toHaveText(/^Your danger this week: \d\d% → \d+%$/);

    await parts.nth(2).click();
    await expect(open.locator(".partner-note").first()).toHaveText("4 teams can outbid you. You have $640.");
    await expect(cards.locator(".chopped-top")).toHaveText(["Manager 5$1,000", "Manager 6$1,000", "Manager 4$900", "Manager 2$700", "Manager 3$100"]);
    await expect(cards.nth(4)).toContainText("Bids on a player in some weeks, highest $100.");
    await expect(cards.nth(1)).toContainText("No real bid yet.");
    // Nothing more is asked of Sleeper.
    expect(asked).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await open.evaluate(node => [...node.querySelectorAll(".chopped-parts button, .beta-tag")].every(item => item.scrollWidth <= item.clientWidth + 1))).toBe(true);
    // Somebody else on the same device is back at Week.
    await page.evaluate(() => { loadedUsername = "browser-test"; drawChopped(); });
    await expect(parts).toHaveText(["Week", "Bids", "Season", "Roster"]);
    await expect(parts.first()).toHaveAttribute("aria-pressed", "true");
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("CHOPPED.3 nobody to buy, a hurt player, and no parts without the projections or out of the league", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { diagnostics, section, row, head } = await openChopped(page, { week: true, offers: true });
  await section.locator(":scope > summary").click();
  await head("100").click();
  await choppedForBeta(page);
  const open = row("100").locator(".chopped-body"), redo = () => { choppedWeeks.delete(choppedRows().rows[0].rosters); drawChopped(); };
  await open.locator(".chopped-parts button", { hasText: "Players" }).click();
  await expect(open.locator(".chopped-bids > li")).toHaveCount(1);
  // On injured reserve he is no help any more.
  await page.evaluate(`playerDatabase["3"].injury_status = "IR"; (${redo})()`);
  await expect(open.locator(".status")).toHaveText("Nobody without a team would improve your lineup.");
  // A team without projections: the danger is unknown, and so is who helps whom.
  await page.evaluate(`currentProjectionStats.set("q2", { pts_ppr: 20 }); (${redo})()`);
  await expect(open.locator(".chopped-parts button")).toHaveText(["Week", "Bids", "Season", "Roster"]);
  expect(diagnostics.errors).toEqual([]);
});

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`CHOPPED.4 the locked part opens with the code only, for the owner only, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    // Made-up numbers and a made-up code; few rounds keep the test quick.
    const numbers = { version: 1, bid: [2, 0, 0, 0, 0, 2, 0, 0, 3, 0, 0, -3], high: { w: [.3, 0, 0, 0, 0, .3, 0, 0, .2, 0, 0, 0], cut: [.2, .3, .4, .5], half: [0, 0, 0, 0, 0], most: [.1, .1, .1, .1, .1] }, names: .35 };
    const sealed = JSON.stringify(await require("./chopped_lock.js").seal(numbers, "made up words here", 1000));
    let reads = 0;
    const { diagnostics, section, row, head } = await openChopped(page, { week: true, offers: true });
    await page.route("**/chopped_locked.json*", route => { reads++; return route.fulfill({ contentType: "application/json", body: sealed }); });
    await section.locator(":scope > summary").click();
    await head("100").click();
    await choppedRead(page);
    const open = row("100").locator(".chopped-body"), part = name => open.locator(".chopped-parts button", { hasText: name }), code = open.getByLabel("Locked. Code"), forecast = open.locator(".chopped-bids .is-mine", { hasText: /Real bid|No money/ });
    // The second Beta account: no box, and the file isn't even read.
    await page.evaluate(() => { SCCBestDeals.allowed = () => true; drawChopped(); });
    await part("Rivals").click();
    await expect(open.locator(".chopped-bids > li")).toHaveCount(5);
    await expect(code).toHaveCount(0);
    expect(reads).toBe(0);

    await choppedForBeta(page);
    await expect(code).toHaveAttribute("type", "password");
    await expect(forecast).toHaveCount(0);
    await code.fill("made up words there");
    await code.press("Enter");
    await expect(open.getByRole("status")).toHaveText("That is not the code.");
    await expect(forecast).toHaveCount(0);
    await code.fill("Made up  words here ");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await open.getByRole("button", { name: "Open", exact: true }).click();
    await expect(forecast).toHaveCount(5);
    await expect(forecast.first()).toHaveText(/^Real bid: \d+% likely\. Highest about \$\d+, usually under \$\d+\.$/);
    await expect(code).toHaveCount(0);
    // Team 3 has the least money and comes last.
    await expect(open.locator(".chopped-top").last()).toHaveText("Manager 3$100");
    // The key is kept, never the code.
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toMatch(/up\s+words/i);
    await part("Players").click();
    await expect(open.locator(".chopped-bids > li")).toContainText(/Most likely against you: Manager \d, Manager \d, Manager \d\./);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // Another username on this device sees nothing of it.
    await page.evaluate(() => { loadedUsername = "browser-test"; drawChopped(); });
    await expect(open).not.toContainText("Most likely against you");
    await choppedForBeta(page);
    // A later visit needs no code.
    await page.evaluate(() => { Object.assign(choppedLock, { file: undefined, numbers: null }); drawChopped(); });
    await part("Rivals").click();
    await expect(forecast).toHaveCount(5);
    await open.getByRole("button", { name: "Lock again" }).click();
    await expect(code).toHaveValue("");
    await expect(forecast).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("scc.choppedKey"))).toBe(null);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("CHOPPED.1 a league I am out of starts with its season, and hides behind the filter only", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { diagnostics, section, row, head } = await openChopped(page, { out: true });
  await expect(page.locator("#choppedSummary")).toHaveText("1 league in 2026, best finish 9th");
  await section.locator(":scope > summary").click();
  await expect(head("100")).toContainText("Chopped in week 9");
  await expect(row("100").locator(".chopped-place")).toHaveText("T9thof 18");
  await head("100").click();
  await choppedRead(page);
  const open = row("100").locator(".chopped-body");
  await expect(open.locator(".chopped-says")).toHaveText("You share 9th to 10th: 2 teams were chopped that week.");
  // No roster any more. My season ends in week 9, the typical one goes on.
  await expect(open.locator(".chopped-parts button")).toHaveText(["Bids", "Season"]);
  await expect(open.locator(".chopped-numbers p").nth(2)).toHaveText("$640left at the end");
  await expect(open.locator(".value-read")).toHaveText("Week 9: you had $640, a typical finalist $309");
  await expect(open.locator(".chopped-chart circle")).toHaveCount(1);
  // Listed although "Hide empty leagues" is on and no players are left.
  await expect(page.locator("#excludeEmptyLeagues")).toBeChecked();
  await setLeagueTile(page, "chopped", false);
  await expect(row("100")).toHaveCount(0);
  await expect(page.locator("#choppedSummary")).toHaveText("Hidden by your filter");
  await expect(section).toContainText("Your filter hides 1 Chopped league.");
  await expect(section.locator(".chopped-year")).toHaveCount(1);
  await setLeagueTile(page, "chopped", true);
  await expect(row("100")).toHaveCount(1);
  expect(diagnostics.errors).toEqual([]);
});

test("CHOPPED.1 a past season is read once per browser, a running one again after a while", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { asked, diagnostics, section, row, head } = await openChopped(page);
  await section.locator(":scope > summary").click();
  const year = section.locator(".chopped-year");
  await year.locator(":scope > summary").click();
  await expect(row("90").locator(".chopped-place")).toHaveText("1stof 18");
  await head("90").click();
  await choppedRead(page);
  // A league that is over starts with its season. I ran this one.
  await expect(row("90").locator(".chopped-numbers p").first()).toHaveText("$360paid for 1 player");
  await expect(row("90").locator(".value-read")).toHaveText("Week 17: you had $640");
  await expect(row("90").locator(".commissioner-tag")).toHaveText("Commissioner");
  // Only the Chopped league of that year.
  expect(asked.some(path => path.includes("league/91"))).toBe(false);
  expect(asked.filter(path => path.startsWith("league/90/"))).toHaveLength(19);
  await page.waitForTimeout(700);
  asked.length = 0;
  await page.reload();
  await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
  await page.locator("#tabbtn-teams").click();
  await section.locator(":scope > summary").click();
  await year.locator(":scope > summary").click();
  await head("90").click();
  await choppedRead(page);
  await expect(row("90").locator(".value-read")).toHaveText("Week 17: you had $640");
  expect(asked).toEqual([]);
  expect(diagnostics.errors).toEqual([]);
});

test("CHOPPED.1 says so when Sleeper does not answer, and tries again", async ({ page }) => {
  let down = true;
  const { diagnostics, section, row, head } = await openChopped(page, { fail: path => down && /transactions\/7|nfl\/2025/.test(path) });
  await section.locator(":scope > summary").click();
  await expect(section).toContainText("Your Chopped leagues of past seasons are unavailable right now.");
  await head("100").click();
  await row("100").locator(".chopped-parts button", { hasText: "Bids" }).click();
  await expect(row("100")).toContainText("The bids are unavailable right now.");
  // My roster needs no bids.
  await row("100").locator(".chopped-parts button", { hasText: "Roster" }).click();
  await expect(row("100").locator(".portfolio-player-list li")).toHaveCount(1);
  await row("100").locator(".chopped-parts button", { hasText: "Bids" }).click();
  down = false;
  await row("100").getByRole("button", { name: "Try again" }).click();
  await expect(row("100").locator(".chopped-bids > li").first()).toContainText("Brock Bowers");
  await section.getByRole("button", { name: "Try again" }).click();
  await expect(section.locator(".chopped-year > summary")).toHaveText("2025: 1 league, 1 won");
  expect(diagnostics.errors).toEqual([]);
});

test("CHOPPED.1 no section without a Chopped league, and only past ones are enough for it", async ({ page }) => {
  const diagnostics = await prepare(page, { sleeperRoute: path => path === "/v1/user/200/leagues/nfl/2025" ? [] : undefined });
  await loadDashboard(page, base);
  await page.locator("#tabbtn-teams").click();
  await page.waitForFunction(() => choppedState.past.size === 1);
  await expect(page.locator("#choppedSection")).toBeHidden();
  // The same account, had it played one last year.
  await page.evaluate(() => { choppedState.past.set(2025, [{ league: { league_id: "90", name: "Old", season: "2025", settings: { type: 3 } }, rosters: null }]); drawChopped(); });
  await expect(page.locator("#choppedSection")).toBeVisible();
  await expect(page.locator("#choppedSummary")).toHaveText("2025: 1 league");
  expect(diagnostics.errors).toEqual([]);
});

// ----------------------------------
// NAV.1: five swipeable tabs, filter sheet, open-section rules, Today
// ----------------------------------

for (const width of [390, 1440]) {
  test(`NAV.1 tabs hold the sections and follow taps, swipes and arrow keys at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(() => localStorage.setItem("scc_quick_start_opened_v1", "1"));
    const diagnostics = await prepare(page);
    await loadDashboard(page, base);
    // NAV.1A: other accounts get the helmet on the Players tab.
    await expect(page.locator("#playersTabIcon")).toHaveAttribute("data-player","helmet");
    await expect(page.locator("#playersTabIcon .tab-helmet")).toBeVisible();
    const tabs = page.locator('.tab-bar [role="tab"] .tab-label');
    await expect(tabs).toHaveText(["Today","Lineups","Live","Teams","Players"]);
    const home = { today:["weeklyFantasyDataSection"], lineups:["lineupAlertsSection","thursdaySuggestionsSection","fridaySuggestionsSection","saturdaySuggestionsSection","suggestionsSection","autoSubsSection"],
      live:["playoffStandingsSection","mondayMiraclesSection"], teams:["portfolioSection"], players:["exposureSection"] };
    for (const [tab, ids] of Object.entries(home)) {
      for (const id of ids) await expect(page.locator(`#tab-${tab} #${id}`)).toHaveCount(1);
    }
    // loadDashboard opened Lineup Alerts, so its tab came into view.
    await expect(page.locator("#tabbtn-lineups")).toHaveAttribute("aria-selected","true");
    await page.locator("#tabbtn-today").click();
    await expect(page.locator("#tabbtn-today")).toHaveAttribute("aria-selected","true");
    await expect(page.locator("#accountChip")).toBeInViewport();
    await page.locator("#tabbtn-teams").click();
    await expect(page.locator("#tabbtn-teams")).toHaveAttribute("aria-selected","true");
    await expect.poll(() => page.evaluate(() => {
      const c = document.getElementById("tabPanels"), p = document.getElementById("tab-teams");
      return Math.abs(c.scrollLeft - p.offsetLeft) < 2;
    })).toBe(true);
    await expect(page.locator("#portfolioSection > summary")).toBeInViewport();
    // A swipe is a horizontal scroll of the panels; the tab bar follows.
    await page.evaluate(() => {
      const c = document.getElementById("tabPanels");
      c.scrollTo({ left: c.clientWidth * 4, behavior: "auto" });
    });
    await expect(page.locator("#tabbtn-players")).toHaveAttribute("aria-selected","true");
    await page.locator("#tabbtn-players").press("ArrowLeft");
    await expect(page.locator("#tabbtn-teams")).toBeFocused();
    await expect(page.locator("#tabbtn-teams")).toHaveAttribute("aria-selected","true");
    // The open tab survives a reload.
    await page.reload();
    await expect(page.locator("#tabbtn-teams")).toHaveAttribute("aria-selected","true");
    await expect(page.locator("#portfolioSection > summary")).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
  });
}

test("NAV.1 filter pill opens the Filters sheet on any tab and closes with Escape", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await prepare(page);
  await loadDashboard(page, base);
  const pill = page.locator("#filterPill");
  await expect(pill).toHaveText("1 of 1 leagues");
  await expect(pill).toHaveAttribute("aria-expanded","false");
  await page.locator("#tabbtn-lineups").click();
  await pill.click();
  await expect(page.getByRole("dialog", { name: /Filters/ })).toBeVisible();
  await expect(pill).toHaveAttribute("aria-expanded","true");
  await expect(page.locator("#tabPanels")).toHaveJSProperty("inert", true);
  await page.locator('#leagueTypeFilters [data-league-type="redraft"]').click();
  await expect(page.locator("#filterShowingStatus")).toHaveText("Showing 0 of 1 league");
  await page.keyboard.press("Escape");
  await expect(page.locator("#filterSheet")).toBeHidden();
  await expect(pill).toBeFocused();
  await expect(pill).toHaveText("0 of 1 leagues");
  await expect(pill).toHaveClass(/filter-pill-narrowed/);
  await expect(page.locator("#tabPanels")).toHaveJSProperty("inert", false);
  // The tab stayed where it was.
  await expect(page.locator("#tabbtn-lineups")).toHaveAttribute("aria-selected","true");
  await pill.click();
  await page.locator(".filter-sheet-backdrop").click({ position: { x: 20, y: 20 } });
  await expect(page.locator("#filterSheet")).toBeHidden();
  expect(diagnostics.errors).toEqual([]);
});

test("NAV.1 one section open per tab, framed, with a sticky header and an end cap that closes it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await prepare(page);
  await loadDashboard(page, base);
  await expect(page.locator("#highPriorityCount")).toHaveText(/^\d+$/);
  await page.locator("#tabbtn-lineups").click();
  const alerts = page.locator("#lineupAlertsSection");
  const suggestions = page.locator("#suggestionsSection");
  // loadDashboard leaves Lineup Alerts open.
  await expect(alerts).toHaveAttribute("open","");
  await expect(alerts).toHaveCSS("border-top-width","2px");
  await expect(alerts.locator(":scope > summary")).toHaveCSS("position","sticky");
  await suggestions.locator(":scope > summary").click();
  await expect(suggestions).toHaveAttribute("open","");
  await expect(alerts).not.toHaveAttribute("open","");
  const cap = suggestions.locator(":scope > .section-endcap");
  await expect(cap).toHaveText("End of Lineup Suggestions · Close");
  await cap.click();
  await expect(suggestions).not.toHaveAttribute("open","");
  await expect(suggestions.locator(":scope > summary")).toBeFocused();
  await expect(cap).toBeHidden();
  // Sections in other tabs are independent.
  await alerts.locator(":scope > summary").click();
  await page.locator("#tabbtn-teams").click();
  await page.locator("#portfolioSection > summary").click();
  await expect(page.locator("#portfolioSection")).toHaveAttribute("open","");
  await expect(alerts).toHaveAttribute("open","");
  expect(diagnostics.errors).toEqual([]);
});

test("NAV.1 Today mirrors alert counts and jumps to the section", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const later = seasonSchedule().find(game => game.week === 13 && game.game_id !== "2026-13-0");
  const diagnostics = await prepare(page, {
    roster: { ...roster, players: ["123","124"], starters: ["123"] },
    players: {
      "123": { ...player, full_name: "Later Questionable", team: later.home, injury_status: "Questionable" },
      "124": { ...player, player_id: "124", full_name: "Thursday Alternative", injury_status: null }
    },
    projections: { "123": 20, "124": 10 },
    gameDateOverrides: { "2026-13-0": "2026-12-03" }
  });
  await loadRecommendationDashboard(page);
  const today = page.locator("#todaySummary");
  await expect(today).toBeVisible();
  await expect(today.locator(".today-stat-orange .today-stat-count")).toHaveText(await page.locator("#questionableCount").textContent());
  await expect(today.locator(".today-stat-red .today-stat-count")).toHaveText(await page.locator("#highPriorityCount").textContent());
  const thursdayRow = today.locator(".today-shortcut").filter({ hasText: "Thursday Night Suggestions" });
  await expect(thursdayRow).toContainText("1 suggestion");
  // NAV.1A: suggestion dots and the Portfolio rank dots are mirrored on Today.
  await expect(thursdayRow.locator(".today-shortcut-dots .section-suggestion-dot")).toHaveCount(1);
  const lineupRow = today.locator(".today-shortcut").filter({ hasText: "Lineup Suggestions" });
  await expect(lineupRow.locator(".today-shortcut-dots .section-suggestion-dot")).toHaveCount(
    await page.locator("#suggestionsSectionDots .section-suggestion-dot").count());
  await expect(today.locator(".today-shortcut").filter({ hasText: "Portfolio Summary" }).locator(".portfolio-health-dot")).toHaveCount(1);
  // 2026-12-03 is a Thursday: Monday Night Miracles stays off Today.
  await expect(today.locator(".today-shortcut").filter({ hasText: "Monday Night Miracles" })).toHaveCount(0);
  const badge = page.locator("#tabBadge_lineups");
  await expect(badge).toBeVisible();
  await today.locator(".today-stat-orange").click();
  await expect(page.locator("#tabbtn-lineups")).toHaveAttribute("aria-selected","true");
  await expect(page.locator("#lineupAlertsSection")).toHaveAttribute("open","");
  await expect(page.locator("#lineupAlertsSection > summary")).toBeInViewport();
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("NAV.1A Today shows Monday Night Miracles on Mondays", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await prepare(page);
  await page.clock.setFixedTime(new Date("2026-12-07T15:00:00Z"));
  await page.goto(base);
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
  await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
  await expect(page.locator("#todaySummary .today-shortcut").filter({ hasText: "Monday Night Miracles" })).toHaveCount(1);
  expect(diagnostics.errors).toEqual([]);
});

test("NAV.1A player card league names drop a trailing Dynasty League and keep the record", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await prepare(page, {
    league: { ...league, name: "Fight Milk 9 Dynasty League", settings: { ...league.settings, type: 2 } }
  });
  await page.goto(base);
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
  await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
  await page.locator("#tabbtn-players").click();
  await page.locator(".players-row").first().click();
  const row = page.locator("#playerCard .card-mine .card-league").first();
  const name = row.locator(".league-name-row");
  await expect(name).toHaveText("Fight Milk 9");
  await expect(name.locator(".league-name-clip")).toHaveAttribute("title", "Fight Milk 9 Dynasty League");
  await expect(name.locator(".league-type-icon")).toHaveCount(1);
  await expect(row.locator(".rankings-manager-record")).toHaveText("8-4");
  await expect(row.locator(".portfolio-rank-chip")).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
});

// ----------------------------------
// UX.1: placeholders, Trophy/Picks sections, sort, live colors, locked slates
// ----------------------------------

test("UX.1 a coming-soon placeholder sits at the bottom of Players, and none on Teams", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await prepare(page);
  await loadDashboard(page, base);
  const tail = tab => page.evaluate(name => [...document.querySelector(`#tab-${name} > .tab-panel-inner`).children]
    .slice(-3).map(el => el.id || el.querySelector(".placeholder-title")?.textContent.trim() || el.className), tab);
  expect(await tail("teams")).toEqual(["portfolioAllPicks", "commissionerSection", "betaSection"]);
  await expect(page.locator("#commissionerSection")).toBeHidden();
  await expect(page.locator("#betaSection")).toBeHidden();
  expect((await tail("players")).slice(-3)).toEqual(["exposureSection", "playersSheet", "Waiver Suggestions"]);
  // TOP-VALUES.1: Sleeper does not share trade offers, so the inbox is not promised anywhere.
  await expect(page.locator("body")).not.toContainText("Trades in your Inbox");
  await expect(page.locator("#bestDealsSection")).toBeHidden();
  await expect(page.locator("#titleProfileSection")).toBeHidden();
  // Teams order, and the tools inside the Trade Desk.
  expect(await page.evaluate(() => [...document.querySelectorAll("#tab-teams > .tab-panel-inner > details")].map(d => d.id)))
    .toEqual(["tradeDeskSection", "portfolioSection", "choppedSection", "portfolioTrophyCase", "portfolioAllPicks", "commissionerSection", "betaSection"]);
  expect(await page.evaluate(() => [...document.querySelectorAll("#tradeDeskSection > .trade-desk-tools > details")].map(d => d.id)))
    .toEqual(["tradeSuggestionsSection", "sellNowSection", "buyNowSection", "tradeRecordSection"]);
  expect(await page.evaluate(() => [...document.querySelectorAll("#betaSection > .trade-desk-tools > details")].map(d => d.id)))
    .toEqual(["bestDealsSection", "titleProfileSection"]);
  await expect(page.locator("#tab-teams .placeholder-section")).toHaveCount(0);
  await page.locator("#tabbtn-players").click();
  const box = page.locator("#tab-players .placeholder-section").first();
  expect(await box.evaluate(el => getComputedStyle(el).borderTopStyle)).toBe("dotted");
  await expect(box.locator(".placeholder-tag")).toHaveText("Coming soon");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(diagnostics.errors).toEqual([]);
});

test("UX.1 Playoffs Players sort buttons reorder and are remembered; live points are colored", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const diagnostics = await prepare(page, playoffHubOptions);
  await loadDashboard(page, base);
  await page.locator("#playoffStandingsSection > summary").click();
  await page.locator("#playoffTab_players").click();
  const players = page.locator("#playoffPlayersList .playoff-player strong");
  await expect(players).toHaveText(["Bracket Runner", "Example Player"]);
  const buttons = page.locator("#playoffPlayersSort .playoff-sort-button");
  await expect(buttons).toHaveText(["Impact", "First name", "Last name", "Points"]);
  await expect(buttons.nth(0)).toHaveAttribute("aria-pressed", "true");
  await buttons.nth(2).click();
  await expect(players).toHaveText(["Example Player", "Bracket Runner"]);
  await expect(buttons.nth(2)).toHaveAttribute("aria-pressed", "true");
  await expect(buttons.nth(0)).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => localStorage.getItem("scc_playoff_players_sort_v1"))).toBe("last");
  await buttons.nth(1).click();
  await expect(players).toHaveText(["Bracket Runner", "Example Player"]);
  // Remembered after a reload.
  await buttons.nth(2).click();
  await loadDashboard(page, base);
  if (!(await page.locator("#playoffStandingsSection").evaluate(el => el.open))) await page.locator("#playoffStandingsSection > summary").click();
  await page.locator("#playoffTab_players").click();
  await expect(page.locator("#playoffPlayersSort .playoff-sort-button").nth(2)).toHaveAttribute("aria-pressed", "true");
  await expect(players).toHaveText(["Example Player", "Bracket Runner"]);

  await page.locator("#playoffTab_matchups").click();
  const game = page.locator("#playoffMatchupsList .playoff-game");
  await game.locator("summary").click();
  const scores = await game.locator(".mnm-lineup-row strong").evaluateAll(nodes => nodes.map(n => ({
    cls: n.className, color: getComputedStyle(n).color })));
  for (const score of scores) {
    if (score.cls.includes("playoff-live-mine")) expect(score.color).toBe("rgb(88, 214, 173)");
    else if (score.cls.includes("playoff-live-opponent")) expect(score.color).toBe("rgb(255, 133, 133)");
  }
  expect(scores.some(s => /playoff-live-(mine|opponent)|playoff-projected/.test(s.cls))).toBe(true);
  expect(diagnostics.errors).toEqual([]);
});

// FRIDAY.1 / ONE-DAY.1: Friday opens when the last Thursday game locks, stays
// through the last Friday kickoff, then locks, moves to Live and Saturday opens.
for (const width of [320, 390]) {
  test(`ONE-DAY.1 suggestions show one day at a time, Thursday to Saturday, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const laterGame = seasonSchedule().find(game => game.week === 13 &&
      !["PHI","DAL"].includes(game.home) && !["PHI","DAL"].includes(game.away));
    // Two more games, without rostered players, on Thursday and Saturday.
    const free = seasonSchedule().filter(game => game.week === 13 && game !== laterGame && game.game_id !== laterGame.game_id &&
      game.game_id !== "2026-13-0");
    const otherDays = { [free[0].game_id]:"2026-12-03", [free[1].game_id]:"2026-12-05" };
    const healthy = (id, first, last, team) => ({ ...player, player_id:id, full_name:`${first} ${last}`,
      first_name:first, last_name:last, team, injury_status:null });
    const diagnostics = await prepare(page, {
      league:{ ...league, roster_positions:["WR","FLEX","BN"] },
      roster:{ ...roster, players:["123","124"], starters:["124","123"] },
      players:{ "123":healthy("123","Tee","Higgins",player.team), "124":healthy("124","Chris","Godwin",laterGame.home) },
      projections:{ "123":15, "124":15 },
      gameDateOverrides:{ "2026-13-0":"2026-12-04", ...otherDays }
    });
    const at = async time => {
      await page.clock.setFixedTime(new Date(time));
      await page.evaluate(() => refreshThursdaySuggestionWindow());
    };
    const thursday = page.locator("#thursdaySuggestionsSection");
    const saturday = page.locator("#saturdaySuggestionsSection");
    // Thursday 11:59 AM Central, a minute before kickoff: only Thursday.
    await page.clock.setFixedTime(new Date("2026-12-03T17:59:00Z"));
    await loadRecommendationDashboard(page);
    const friday = page.locator("#fridaySuggestionsSection");
    await page.locator("#tabbtn-lineups").click();
    await expect(thursday).toBeVisible();
    await expect(friday).toBeHidden();
    await expect(saturday).toBeHidden();
    // Thursday locks: Friday takes its place without a reload; Saturday still waits.
    await at("2026-12-03T18:00:00Z");
    await expect(page.locator("#tab-live #thursdaySuggestionsSection")).toHaveCount(1);
    await expect(friday).toBeVisible();
    await expect(saturday).toBeHidden();
    // Friday 12:00 AM Central: Thursday's locked copy is gone.
    await at("2026-12-04T06:00:00Z");
    await expect(friday).toBeVisible();
    await expect(friday).toHaveClass(/friday-action-needed/);
    await expect(thursday).toBeHidden();
    await expect(saturday).toBeHidden();
    await expect(page.locator("#fridaySuggestionsSectionSummary")).toHaveText("Week 13 · 1 league · 1 suggestion");
    await expect(page.locator("#fridaySuggestionsSectionCountdown")).toHaveText(/^First game Fri 12:00\sPM · starts in 12h 00m 00s$/);
    await expect(page.locator("#fridaySuggestionsSectionDots .section-suggestion-dot")).toHaveCount(1);
    await friday.locator(":scope > summary").click();
    await expect(friday.locator(".suggestion-name")).toHaveText("Swap Higgins ⇄ Godwin");
    await expect(friday.locator('.league-action-row[data-suggestion-type="flex"] .league-action-description')).toHaveText("FRI – Higgins");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // Today shows the same shortcut line.
    const row = page.locator("#todaySummary .today-shortcut", { hasText:"Friday Suggestions" });
    await page.locator("#tabbtn-today").click();
    await expect(row.locator(".today-shortcut-text")).toContainText("1 suggestion");
    // One minute before kickoff it is still active; at kickoff it locks and moves.
    await at("2026-12-04T17:59:00Z");
    await expect(page.locator("#tab-lineups #fridaySuggestionsSection")).toHaveCount(1);
    await at("2026-12-04T18:00:00Z");
    await expect(page.locator("#tab-live #fridaySuggestionsSection")).toHaveCount(1);
    await expect(page.locator("#fridaySuggestionsSectionSummary")).toHaveText("Locked · all Friday games underway · 1 suggestion");
    await expect(page.locator("#fridaySuggestionsSectionCountdown")).toBeHidden();
    await expect(page.locator("#todaySummary .today-shortcut", { hasText:"Saturday Suggestions" })).toHaveCount(1);
    await expect(page.locator("#todaySummary .today-shortcut", { hasText:"Thursday Night" })).toHaveCount(0);
    await expect(row.locator(".today-shortcut-text")).toHaveText("Locked · see them on Live");
    // Saturday 12:00 AM Central: Friday is gone, back in its place on Lineups.
    await at("2026-12-05T06:00:00Z");
    await expect(friday).toBeHidden();
    // nav.js moves it a frame after it unlocks, so wait for the move.
    await expect(page.locator("#tab-lineups #fridaySuggestionsSection")).toHaveCount(1);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("UX.1 a locked Saturday section moves to Live and Today points there", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await prepare(page);
  await loadDashboard(page, base);
  // nav.js placement only: app.js sets the flag once every slate game is underway.
  await page.evaluate(() => {
    const section = document.getElementById("saturdaySuggestionsSection");
    section.hidden = false;
    document.getElementById("saturdaySuggestionsSectionSummary").textContent = "Locked · all Saturday games underway · 2 suggestions";
    section.classList.add("slate-locked");
    section.setAttribute("data-slate-locked", "");
  });
  await expect(page.locator("#tab-live #saturdaySuggestionsSection")).toHaveCount(1);
  expect(await page.evaluate(() => document.getElementById("saturdaySuggestionsSection").nextElementSibling?.id)).toBe("mondayMiraclesSection");
  const row = page.locator("#todaySummary .today-shortcut", { hasText: "Saturday Suggestions" });
  await expect(row).toHaveClass(/today-shortcut-locked/);
  await expect(row.locator(".today-shortcut-text")).toHaveText("Locked · see them on Live");
  await expect(row.locator(".today-shortcut-tab")).toHaveText("Live");
  // It opens where it now sits, and Today's row takes you there.
  await row.click();
  await expect(page.locator("#tabbtn-live")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#saturdaySuggestionsSection")).toHaveAttribute("open", "");
  // Unlocked: back to Lineups, right after Friday.
  await page.evaluate(() => document.getElementById("saturdaySuggestionsSection").removeAttribute("data-slate-locked"));
  await expect(page.locator("#tab-lineups #saturdaySuggestionsSection")).toHaveCount(1);
  expect(await page.evaluate(() => document.getElementById("saturdaySuggestionsSection").previousElementSibling?.id)).toBe("fridaySuggestionsSection");
  expect(diagnostics.errors).toEqual([]);
});

test("UX.1 Players tab shows the head of the best, most-owned player", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = portfolioFixture();
  const diagnostics = await prepare(page, fixture);
  await loadRecommendationDashboard(page);
  const id = await page.evaluate(() => document.documentElement.getAttribute("data-players-icon-id"));
  expect(id).toBeTruthy();
  const name = await page.evaluate(() => document.documentElement.getAttribute("data-players-icon-name"));
  await expect(page.locator("#playersTabIcon")).toHaveAttribute("data-player", name);
  await expect(page.locator("#playersTabHead")).toHaveAttribute("src", new RegExp(`/players/${id}\\.jpg|^blob:|^data:`));
  expect(diagnostics.errors).toEqual([]);
});

test("UX.1 player card status sits beside the points and long league names stay on one line", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const longName = "Bucky Brawl: Thanos Edition 2.0 With A Very Long Name Dynasty Bestball";
  const diagnostics = await prepare(page, { league: { ...league, name: longName, settings: { ...league.settings, type: 2 } } });
  await page.goto(base);
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
  await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
  await page.locator("#tabbtn-players").click();
  await page.locator(".players-row").first().click();
  const row = page.locator("#playerCard .card-mine .card-league").first();
  const label = row.locator(".league-name-clip");
  await expect(label).toHaveText("Bucky Brawl: Thanos Edition 2.0 With A Very Long Name");
  await expect(label).toHaveAttribute("title", longName);
  const metrics = await row.evaluate(el => {
    const clip = el.querySelector(".league-name-clip"), record = el.querySelector(".rankings-team");
    return { oneLine: clip.getBoundingClientRect().height < 24, clipped: clip.scrollWidth > clip.clientWidth,
      clear: clip.getBoundingClientRect().right <= record.getBoundingClientRect().left, pointsAlign: getComputedStyle(el.querySelector(".card-league-points")).textAlign };
  });
  expect(metrics).toEqual({ oneLine: true, clipped: true, clear: true, pointsAlign: "right" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(diagnostics.errors).toEqual([]);
});

// ----------------------------------
// POLISH.1: header, Today label, signed-out start, empty leagues, Matchups
// rows, Lineup Suggestions legend, Dynasty Draft Picks, exposure sort
// ----------------------------------

test("POLISH.1 inner tabs show a small app name and no theme toggle; Today keeps both", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await prepare(page);
  await loadDashboard(page, base);
  await page.locator("#tabbtn-today").click();
  const header = page.locator("#appHeader");
  await expect(header.locator(".app-title")).toBeVisible();
  await expect(header.locator(".theme-selector")).toBeVisible();
  expect(await header.locator(".eyebrow").innerText()).toBe("FANTASY PORTFOLIO");
  const todayHeight = await header.evaluate(e => e.getBoundingClientRect().height);
  for (const tab of ["lineups", "live", "teams", "players"]) {
    await page.locator(`#tabbtn-${tab}`).click();
    await expect(header.locator(".app-title")).toBeHidden();
    await expect(header.locator(".theme-selector")).toBeHidden();
    await expect.poll(() => header.locator(".eyebrow").innerText()).toBe("SLEEPER COMMAND CENTER");
    expect(await header.locator(".eyebrow").evaluate(e => getComputedStyle(e).textTransform === "none" && getComputedStyle(e).fontSize)).toBe("11px");
  }
  const innerHeight = await header.evaluate(e => e.getBoundingClientRect().height);
  expect(todayHeight - innerHeight).toBeGreaterThan(30);
  await page.locator("#tabbtn-today").click();
  await expect(header.locator(".app-title")).toBeVisible();
  await expect(page.locator("#todaySummary .today-stat-orange .today-stat-label")).toHaveText("Review");
  await expect(page.locator("#portfolioAllPicks .section-title")).toContainText("Dynasty Draft Picks");
  expect(diagnostics.errors).toEqual([]);
});

test("POLISH.1 signed out always opens on Today; signed in returns to the last tab", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await prepare(page);
  await page.goto(base);
  await page.evaluate(() => {
    localStorage.removeItem("sleeper_command_center_username");
    localStorage.setItem("scc_active_tab_v1", "live");
  });
  await page.reload();
  await expect(page.locator("#tabbtn-today")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#sleeperUsername")).toBeInViewport();
  await page.evaluate(() => {
    localStorage.setItem("sleeper_command_center_username", "browser-test");
    localStorage.setItem("scc_active_tab_v1", "live");
  });
  await page.reload();
  await expect(page.locator("#tabbtn-live")).toHaveAttribute("aria-selected", "true");
  expect(diagnostics.errors).toEqual([]);
});

test("POLISH.1 Filters lists the empty leagues with glyphs, collapsed each time it opens", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const choppedLeague = { ...league, name: "Sleeper Vikings Chaos Chopped League", total_rosters: 6, settings: { ...league.settings, type: 3 } };
  const diagnostics = await prepare(page, { league: choppedLeague, rosters: choppedRosters(3) });
  await page.goto(base + "/?injuryPreview=1");
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
  await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
  await openFilterSheet(page);
  const list = page.locator("#emptyLeagueList");
  await expect(list).toBeVisible();
  await expect(list).not.toHaveAttribute("open", "");
  await expect(list.locator("summary")).toContainText("Show the empty league");
  await list.locator("summary").click();
  const item = list.locator(".filter-empty-item");
  await expect(item).toHaveCount(1);
  await expect(item.locator(".league-type-icon")).toHaveClass(/league-type-chopped/);
  await expect(item.locator(".league-name-clip")).toHaveText("Sleeper Vikings Chaos Chopped League");
  await expect(item.locator(".filter-empty-reason")).toHaveText("Chopped wk 3");
  await closeFilterSheet(page);
  await openFilterSheet(page);
  await expect(list).not.toHaveAttribute("open", "");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(diagnostics.errors).toEqual([]);
});

test("POLISH.1 no empty leagues means no list", async ({ page }) => {
  const diagnostics = await prepare(page);
  await loadDashboard(page, base);
  await openFilterSheet(page);
  await expect(page.locator("#emptyLeagueList")).toBeHidden();
  expect(diagnostics.errors).toEqual([]);
});

test("POLISH.1 Matchups rows keep as much of a long league name as fits, with bracket symbols and centered dots", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const longName = "SF Auction Draft Superflex Salary Cap Extravaganza";
  const diagnostics = await prepare(page, { ...playoffHubOptions, league: { ...playoffHubOptions.league, name: longName } });
  await page.goto(base);
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
  await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
  await page.locator("#tabbtn-live").click();
  await page.locator("#playoffStandingsSection > summary").click();
  await page.locator("#playoffTab_matchups").click();
  const game = page.locator("#playoffMatchupsList .playoff-game");
  await expect(game).toHaveCount(1);
  const label = game.locator(".playoff-game-name .league-name-clip");
  await expect(label).toHaveText(longName);
  // The name is cut, but most of the room is used (not a bare "…").
  const [labelBox, nameBox] = await Promise.all([label.boundingBox(), game.locator(".playoff-game-name").boundingBox()]);
  expect(labelBox.width).toBeGreaterThan(90);
  expect(labelBox.x + labelBox.width).toBeLessThanOrEqual(nameBox.x + nameBox.width + 1);
  expect(await label.evaluate(e => e.scrollWidth > e.clientWidth)).toBe(true);
  // Bracket symbol first; no round line in the row.
  await expect(game.locator(".playoff-game-name > :first-child")).toHaveClass(/playoff-bracket-championship/);
  await expect(game.locator("summary")).not.toContainText("First round");
  await expect(game.locator("summary")).not.toContainText("projected");
  await expect(game.locator("summary")).toHaveAttribute("aria-label", /^Title bracket: First round, #6 versus #3, /);
  await expect(page.locator("#playoffMatchupsOverview .playoff-bracket-key")).toHaveText(["Title bracket"]);
  // The "v" sits in the middle of the row.
  const [vsBox, subBox] = await Promise.all([game.locator(".playoff-dots-vs").boundingBox(), game.locator(".playoff-game-sub").boundingBox()]);
  expect(Math.abs((vsBox.x + vsBox.width / 2) - (subBox.x + subBox.width / 2))).toBeLessThan(3);
  // The round moved into the open card.
  await game.locator("summary").click();
  await expect(game.locator(".mnm-games .playoff-game-round")).toHaveText("First round");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(diagnostics.errors).toEqual([]);
});

test("SMALL-GAIN.1 a Points change under 2 is still listed, with its own dot and tag", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await prepare(page);
  await loadDashboard(page, base + "/?injuryPreview=1");
  await page.locator("#tabbtn-lineups").click();
  const section = page.locator("#suggestionsSection");
  if (await section.getAttribute("open") === null) await section.locator(":scope > summary").click();
  await page.evaluate(() => {
    const change = (title, projectedGain) => ({ type: "points", title, detail: title, meta: "", projectedGain, playerIds: [] });
    buildSuggestions = () => [change("Small", 0.8), change("Clear", 2)];
    renderSuggestions(selectedLeagues());
  });
  const card = page.locator("#suggestionsList .league-card").first();
  await expect(card.locator(".suggestion-count strong")).toHaveText("2");
  const dots = card.locator(".league-compact-dots .league-action-dot");
  await expect(dots).toHaveCount(2);
  await expect(dots.nth(0)).toHaveClass(/ green$/);
  await expect(dots.nth(1)).toHaveClass(/ small-gain$/);
  await expect(card.locator(".league-compact-summary")).toHaveAttribute("aria-label", /2 points suggestions \(1 small gain\)$/);
  if (await card.getAttribute("open") === null) await card.locator(":scope > summary").click();
  await expect(card.locator('[data-suggestion-type="points"] .league-action-dot.small-gain')).toHaveCount(1);
  await expect(card.locator(".suggestion-body > .suggestion .tags .tag")).toHaveText(["POINTS", "SMALL GAIN"]);
  const colors = await dots.evaluateAll(list => list.map(e => getComputedStyle(e).backgroundColor));
  expect(colors[0]).not.toBe(colors[1]);
  expect(diagnostics.errors).toEqual([]);
});

for (const width of [320, 390, 1280]) {
  test(`CLOSE-CALLS.2 close calls show each player's season, last games and opponent at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const person = (id, name, position, team, injury_status = null) => ({ ...player, player_id: id, full_name: name, first_name: name.split(" ")[0],
      last_name: name.split(" ")[1], position, fantasy_positions: [position], team, injury_status });
    const people = { "201": person("201", "Quarter One", "QB", "PHI"), "202": person("202", "Quarter Two", "QB", "PHI"), "203": person("203", "Runner One", "RB", "PHI"),
      "204": person("204", "Wide One", "WR", "PHI"), "205": person("205", "Wide Flex", "WR", "PHI"), "206": person("206", "Wide Better", "WR", "PHI"),
      "207": person("207", "Runner Bench", "RB", "PHI", "Questionable"), "208": person("208", "Wide Close", "WR", "PHI"), "209": person("209", "Wide Far", "WR", "PHI"),
      "210": person("210", "Wide Taxi", "WR", "PHI"), "211": person("211", "Wide Out", "WR", "PHI", "Out"), "212": person("212", "Wide Unknown", "WR", "PHI") };
    // Sleeper's answers per player: this season by week, two seasons back, and one that fails.
    const rival = "DAL", stat = (points, opponent, gp = 1) => ({ team: "PHI", opponent, stats: gp ? { gp, rec: points, pts_ppr: 99 } : {} });
    const plan = points => ({ stats: { pass_yd: points / .04, pass_td: 0, pass_int: 0, rush_yd: 0, rush_td: 0, fum_lost: 0 } });
    let fail = true;
    const games = (kind, id, season) => {
      if (id === "208" && fail) return "fail";
      if (id === "201" && season === "2026") return kind === "stats"
        ? { "1": stat(24, "DAL"), "2": stat(20, "NYG"), "3": stat(12, "WAS"), "4": stat(0, "SF", 0), "5": stat(7.9, "LAR"), "6": null, "13": stat(50, rival) }
        : { "2": plan(18), "3": plan(12.5), "5": plan(16), "13": plan(18) };
      if (id === "202") return season === "2025" ? (kind === "stats" ? { "3": stat(11, rival), "9": stat(13.4, rival) } : { "9": plan(15) }) : {};
      if (id === "205" && season === "2026" && kind === "stats") return { "7": stat(8, "DAL") };
      return {};
    };
    // Everybody in the last weeks: a quarterback a game against each of two teams.
    const weekStats = asked => [{ player_id: "201", team: "KC", opponent: rival, stats: { gp: 1, rec: asked } }, { player_id: "202", team: "KC", opponent: rival, stats: { gp: 1, rec: 1 } },
      ...[["204", 14], ["205", 3], ["206", 9]].map(([id, rec]) => ({ player_id: id, team: "KC", opponent: rival, stats: { gp: 1, rec } })),
      { player_id: "209", team: "SEA", opponent: "ARI", stats: { gp: 1, rec: 5 } }, { player_id: "203", team: "SEA", opponent: "ARI", stats: { rec: 90 } }];
    const diagnostics = await prepare(page, {
      players: people,
      league: { ...league, roster_positions: ["QB", "RB", "WR", "FLEX", "BN", "BN", "BN", "BN", "BN", "BN", "BN"] },
      roster: { ...roster, players: Object.keys(people), starters: ["201", "203", "204", "205"], taxi: ["210"] },
      projections: { "201": 18, "202": 17, "203": 16, "204": 14, "205": 9, "206": 10, "207": 8.6, "208": 8.1, "209": 8, "210": 9.5, "211": 9.5 },
      playerGames: games, weekStats
    });
    await loadRecommendationDashboard(page);
    await page.locator("#tabbtn-lineups").click();
    const section = page.locator("#suggestionsSection"), card = section.locator(".league-card"), block = card.locator(".close-calls");
    if (await section.getAttribute("open") === null) await section.locator(":scope > summary").click();
    // One suggestion as before. The closed card does not count close calls, because its dots
    // count suggestions, and nothing is drawn until the card opens.
    await expect(card.locator(":scope > summary")).not.toContainText("close call");
    await expect(card.locator(".suggestion-count strong")).toHaveText("1");
    await expect(block.locator(".close-call")).toHaveCount(0);
    await card.locator(":scope > summary").focus();
    await page.keyboard.press("Enter");
    await expect(card.locator(".suggestion-body > .suggestion .suggestion-name")).toHaveText(["Wide Better → FLEX"]);
    await expect(block.locator(".close-call-slot")).toHaveText(["QB", "FLEX"]);
    const [passers, flex] = [0, 1].map(i => block.locator(".close-call").nth(i));
    await expect(passers.locator(".start-chance-line small")).toHaveText(["START", "BENCH"]);
    const [first, second] = [0, 1].map(i => passers.locator(".start-chance").nth(i));
    // His games so far in the league's scoring; not this week's, and not one he missed.
    await expect(first.locator(".week-kinds-bar")).toHaveAttribute("aria-label", "Quarter One, 4 games this season: 20+ points 50%, 8–19 25%, Under 8 25%");
    await expect(first.locator(".close-call-none")).toHaveText("4 games, 16.0 points a game");
    await expect(first.locator(".close-call-games tr")).toHaveText([/^Last 4\s*W1\s*W2\s*W3\s*W5$/, /^Points\s*24\.0\s*20\.0\s*12\.0\s*7\.9$/, /^Projected\s*—\s*18\.0\s*12\.5\s*16\.0$/]);
    expect(await first.locator(".close-call-games tbody tr:first-child td").evaluateAll(cells => cells.map(cell => cell.className))).toEqual(["", "market-up", "market-down", "market-down"]);
    await expect(second.locator(".close-call-season")).toHaveText("No games this season.");
    await expect(second.locator(".week-kinds-bar")).toHaveCount(0);
    await expect(passers.locator(".week-kinds-key span")).toHaveText(["20+ points", "8–19", "Under 8"]);
    // The opponent: the average on the closed line, the games and the last meeting behind it.
    const against = first.locator(".close-call-opponent");
    await expect(against.locator("summary")).toHaveText("vs DAL top QB averages 10.5, most");
    await expect(against.locator("summary .matchup-great")).toHaveText("most");
    await expect(against.locator("table")).toHaveCount(0);
    await against.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(against.locator(".close-call-last")).toHaveText("Quarter One last faced DAL in Week 1: 24.0 points.");
    await expect(against.locator("caption")).toHaveText("Top QB against DAL, last 4 games");
    await expect(against.locator("tbody tr")).toHaveText([/^W12\s*Quarter One KC\s*12\.0$/, /^W11\s*Quarter One KC\s*11\.0$/, /^W10\s*Quarter One KC\s*10\.0$/, /^W9\s*Quarter One KC\s*9\.0$/]);
    await second.locator(".close-call-opponent summary").click();
    await expect(second.locator(".close-call-last")).toHaveText("Quarter Two last faced DAL in Week 9 of 2025: 13.4 points, projected 15.0.");
    // The suggested starter, then his options; not the taxi squad, a player who is out, one
    // without a projection, or one 2 points behind.
    await expect(flex.locator(".start-chance-line strong")).toHaveText(["Wide Better", "Wide Flex", "Runner Bench", "Wide Close"]);
    await expect(flex.locator(".start-chance-points")).toHaveText(["10.0", "9.0", "8.6", "8.1"]);
    await expect(flex.locator(".start-chance").nth(2).locator(".tag")).toHaveText("Q");
    await expect(flex.locator(".week-kinds-key span")).toHaveText(["20+ points", "8–19", "Under 8"]);
    await expect(flex.locator(".start-chance").nth(1).locator(".close-call-none")).toHaveText("1 game, 8.0 points a game");
    await expect(flex.locator(".start-chance").nth(1).locator("thead th").first()).toHaveText("Last game");
    // For receivers the best two of each game stand for the position.
    await expect(flex.locator(".close-call-opponent summary").first()).toHaveText("vs DAL top 2 WRs average 11.5, most");
    await flex.locator(".close-call-opponent summary").first().click();
    await expect(flex.locator(".close-call-against").first().locator("tr")).toHaveCount(8);
    await expect(flex.locator(".close-call-against").first().locator("tr").nth(1)).toHaveText(/^Wide Better KC\s*9\.0$/);
    await expect(flex.locator(".close-call-last").first()).toHaveText("Wide Better has not faced DAL in 2024, 2025 or 2026.");
    await expect(flex.locator(".start-chance").nth(3).locator(".close-call-season")).toHaveText("This season's games did not load.");
    // Every number fits in its part, in both themes.
    for (const theme of ["dark", "light"]) {
      expect(await page.evaluate(theme => {
        document.documentElement.dataset.theme = theme;
        const luminance = color => { const [r, g, b] = color.match(/[\d.]+/g).map(Number).map(v => { const c = v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
        // The four matchup colors on the card, and that no two are the same.
        const summary = document.querySelector(".close-call-opponent summary"), behind = luminance(getComputedStyle(document.documentElement).getPropertyValue("--panel").trim().replace(/^#(..)(..)(..)$/, (_, r, g, b) => [r, g, b].map(v => parseInt(v, 16)).join(",")));
        const inks = ["great", "good", "even", "bad"].map(name => { const word = Object.assign(document.createElement("span"), { className: `matchup-${name}` }); summary.append(word); const { color } = getComputedStyle(word); word.remove(); return color; });
        const plain = inks.filter(ink => { const [a, b] = [luminance(ink), behind].sort((x, y) => y - x); return (a + .05) / (b + .05) < 4.5; }).length + 4 - new Set(inks).size;
        return plain + [...document.querySelectorAll(".close-calls .week-kinds-bar span")].filter(part => {
          const {backgroundColor, color} = getComputedStyle(part), [a, b] = [luminance(backgroundColor), luminance(color)].sort((x, y) => y - x);
          return part.scrollWidth > part.clientWidth || (a + .05) / (b + .05) < 4.5;
        }).length;
      }, theme)).toBe(0);
    }
    expect(await page.evaluate(() => [document.documentElement.scrollWidth <= innerWidth,
      [...document.querySelectorAll(".close-calls .week-kinds-key")].every(key => key.lastChild.offsetTop === key.firstChild.offsetTop)])).toEqual([true, true]);
    // Drawing the list again keeps the card and the opponent open, and asks again for what failed.
    fail = false;
    await page.evaluate(() => renderSuggestions(selectedLeagues()));
    await expect(block.locator(".close-call")).toHaveCount(2);
    await expect(flex.locator(".start-chance").nth(3).locator(".close-call-season")).toHaveText("No games this season.");
    await expect(against.locator("tbody tr")).toHaveCount(4);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("POLISH.1 Lineup Suggestions shows one dot legend instead of a label on every league", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await prepare(page);
  await loadDashboard(page, base + "/?injuryPreview=1");
  await page.locator("#tabbtn-lineups").click();
  const section = page.locator("#suggestionsSection");
  if (await section.getAttribute("open") === null) await section.locator(":scope > summary").click();
  const legend = page.locator("#suggestionsLegend");
  await expect(legend).toBeVisible();
  await expect(legend.locator(".suggestions-legend-title")).toHaveText("Starting lineup suggestions");
  await expect(legend.locator(".suggestions-legend-items")).toHaveText(/Alert\s*Points\s*Small gain\s*Flex\s*Review/);
  await expect(legend.locator(".league-action-dot")).toHaveCount(5);
  const card = page.locator("#suggestionsList .league-card").first();
  await expect(card.locator(".league-compact-dots .league-action-dot").first()).toBeVisible();
  await expect(page.locator("#suggestionsList")).not.toContainText("Starting lineup recommendations");
  // The legend comes right after the sticky header and scrolls with the list.
  expect(await legend.evaluate(e => e.parentElement.firstElementChild === e && getComputedStyle(e).position)).toBe("static");
  expect(diagnostics.errors).toEqual([]);
});

test("PLAYERS.1 the Shares view sorts by shares, starts or last name and remembers it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await prepare(page, {
    exposureFixtures: true,
    roster: { ...roster, players: ["123", "456", "789"], starters: ["123"] },
    players: {
      "123": player,
      "456": { ...player, player_id: "456", full_name: "Aaron Zed", first_name: "Aaron", last_name: "Zed", position: "RB", fantasy_positions: ["RB"], injury_status: null },
      "789": { ...player, player_id: "789", full_name: "Mike Allen Jr.", first_name: "Mike", last_name: "Allen", position: "TE", fantasy_positions: ["TE"], injury_status: null }
    }
  });
  await loadRecommendationDashboard(page);
  await page.locator("#tabbtn-players").click();
  const names = page.locator("#playersList .rankings-last");
  // Equal shares: position order.
  await expect(names).toHaveText(["Zed", "Player", "Allen"]);
  await expect(page.locator("#playersSortValue")).toHaveText("Most shares");
  const sheet = page.getByRole("dialog", { name: "Sort and filter" });
  const sort = async mode => {
    await page.locator("#playersSortButton").click();
    await expect(sheet).toBeVisible();
    await sheet.locator(`[data-players-sort="${mode}"]:visible`).click();
    await sheet.getByRole("button", { name: "Done" }).click();
    await expect(sheet).toBeHidden();
  };
  await sort("starters");
  await expect(names.first()).toHaveText("Player");
  await sort("last");
  await expect(names).toHaveText(["Allen", "Player", "Zed"]);
  await page.reload();
  await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
  await expect(page.locator("#playersSortValue")).toHaveText("Last name");
  await expect(names).toHaveText(["Allen", "Player", "Zed"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(diagnostics.errors).toEqual([]);
});

test("POLISH.1 Players tab picture is bigger without moving the tab label", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await prepare(page);
  await loadDashboard(page, base);
  await page.evaluate(() => document.getElementById("playersTabIcon").classList.add("has-player-head"));
  const head = await page.locator("#playersTabIcon .tab-player-head").boundingBox();
  expect(head.width).toBeGreaterThanOrEqual(38);
  expect(head.height).toBeGreaterThanOrEqual(36);
  const [players, today] = await Promise.all([
    page.locator("#tabbtn-players .tab-label").boundingBox(),
    page.locator("#tabbtn-today .tab-label").boundingBox()
  ]);
  expect(Math.abs(players.y - today.y)).toBeLessThan(3);
  expect(diagnostics.errors).toEqual([]);
});

// ---- RANKINGS.1 / PERFORMANCE.1: the Season view (PLAYERS.1) -------------------------------------------

function rankingsFixture() {
  const make = (id, first, last, position, team) => ({
    player_id: id, first_name: first, last_name: last, full_name: `${first} ${last}`,
    position, team, fantasy_positions: [position], number: 7
  });
  const players = {
    "123": { ...player, first_name: "Example", last_name: "Player" },
    "9": make("9", "Bucky", "Irving", "RB", "TB"),
    "7": make("7", "C.J.", "Stroud", "QB", "HOU"),
    "8": make("8", "Aaron", "Zed", "RB", null),
    "5": make("5", "Kick", "Er", "K", "DAL")
  };
  const row = (id, rank, points, gp = 10) => ({ player_id: id, player: { position: players[id].position }, stats: { pos_rank_ppr: rank, pts_ppr: points, gp } });
  const team = (id, wins, ids) => ({ roster_id: id, owner_id: String(199 + id), players: ids, starters: ids.slice(0, 1), reserve: [], taxi: [], settings: { wins, losses: 12 - wins, ties: 0, fpts: 100 * wins } });
  const leagues = [
    { league_id: "100", name: "Open Dynasty", settings: { type: 2, trade_deadline: 99 } },
    { league_id: "300", name: "Closed Dynasty League", settings: { type: 2, trade_deadline: 11 } },
    { league_id: "400", name: "Redraft Friends", settings: { type: 0, trade_deadline: 13 } }
  ].map(item => ({ ...league, ...item, season: "2026", status: "in_season", settings: { ...league.settings, ...item.settings } }));
  const rosters = {
    "100": [team(1, 8, ["123"]), team(2, 3, ["9"])],
    "300": [team(1, 6, ["123"]), team(2, 7, ["9"])],
    "400": [team(1, 5, ["123", "9"]), team(2, 7, ["7"])]
  };
  const requests = [];
  const failing = new Set();
  // Average picks before the season. Nobody drafted "123".
  const drafts = { "9": { adp_ppr: 70 }, "8": { adp_ppr: 30 }, "7": { adp_ppr: 999, adp_2qb: 88 }, "123": { adp_ppr: 999 } };
  const sleeperRoute = path => {
    requests.push(path);
    if (path === "/v1/projections/nfl/regular/2026") return failing.has("drafts") ? "FAIL" : drafts;
    if (path === "/v1/user/200/leagues/nfl/2026") return leagues;
    let match = path.match(/^\/v1\/league\/(\d+)\/rosters$/);
    if (match) return rosters[match[1]];
    match = path.match(/^\/v1\/league\/(\d+)\/users$/);
    if (match) return [{ user_id: "200", display_name: "browser-test" }, { user_id: "201", display_name: `rival${match[1]}` }];
    if (/^\/v1\/league\/\d+\/matchups\/\d+$/.test(path)) return [{ roster_id: 1, matchup_id: 1, players: ["123"], starters: ["123"], players_points: { "123": 4 }, points: 4 }];
    if (/^\/v1\/league\/\d+\/(winners|losers)_bracket$/.test(path)) return [];
    match = path.match(/^\/v1\/stats\/nfl\/regular\/(\d+)$/);
    if (match) {
      if (failing.has(match[1])) return "FAIL";
      return match[1] === "2025" ? { "9": { pos_rank_ppr: 34, gp: 10, pts_ppr: 138.5 }, "7": { pos_rank_ppr: 21, gp: 14, pts_ppr: 216 } }
        : { "7": { pos_rank_ppr: 18, gp: 17, pts_ppr: 232 }, "9": { pos_rank_ppr: 999 } };
    }
  };
  return {
    requests, failing, drafts,
    options: {
      exposureFixtures: true, players, sleeperRoute,
      seasonStats: [row("9", 9, 183), row("7", 7, 190), row("123", 3, 200), row("5", 1, 120), row("8", 999, null, 0)]
    }
  };
}

async function openRankings(page, fixture) {
  const diagnostics = await prepare(page, fixture.options);
  await page.goto(base + "/?injuryPreview=1");
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
  await expect(page.locator("#status")).toContainText("Loaded 3 of 3 leagues");
  await expect(page.locator("#loadButton")).toBeEnabled();
  await page.locator("#tabbtn-players").click();
  await page.locator('[data-players-view="season"]').click();
  return diagnostics;
}

const seasonRow = (page, id) => page.locator(`.players-row[data-player-id="${id}"]`);
const setPlayersOption = async (page, selector) => {
  await page.locator("#playersOptions").click();
  await page.locator(`#playersSheet ${selector}:visible`).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#playersSheet")).toBeHidden();
};

for (const width of [320, 390, 1280]) {
  test(`PLAYERS.1 the Season view lists players with and without shares and opens the card at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const fixture = rankingsFixture();
    const diagnostics = await openRankings(page, fixture);
    // Kickers and players nobody has without a rank are left out.
    await expect(page.locator("#playersList .rankings-last")).toHaveText(["Player", "Stroud", "Irving"]);
    const irving = seasonRow(page, "9");
    await expect(irving.locator(".rankings-rank")).toHaveText("RB9");
    await expect(irving.locator(".players-ppg")).toHaveText("18.3");
    await expect(irving.locator(".rankings-past")).toHaveText(["34", "–", "–"]);
    await expect(irving.locator(".players-mine")).toHaveText("×1");
    await expect(seasonRow(page, "7").locator(".players-mine")).toHaveCount(0);

    await irving.click();
    const card = page.locator("#playerCard");
    await expect(irving).toHaveAttribute("aria-expanded", "true");
    await expect(irving).toBeFocused();
    await expect(card.locator(".exposure-profile-number")).toHaveText("7");
    await expect(card.locator(".card-hero-points")).toHaveText("Season18.3ppgRB9");
    await expect(card.locator(".rankings-years .rankings-year strong")).toHaveText(["RB9", "RB34", "–", "–"]);
    await expect(card.locator(".card-mine-head")).toHaveText("My leagues1 share · 33% of 3");
    const mine = card.locator(".card-mine .card-league"), others = card.locator(".card-leagues .card-league");
    await expect(mine).toHaveCount(1);
    await expect(mine.locator(".league-type-icon")).toHaveCount(1);
    await expect(mine.locator(".trade-indicator")).toHaveAttribute("aria-label", "Trades open through week 13");
    // A redraft league can trade, but the calculator is for dynasty leagues.
    await expect(mine.locator(".card-league-wants")).toHaveText("Redraft");
    await expect(mine.locator(".card-league-go")).toHaveCount(0);
    // Only leagues that can trade, until the closed ones are asked for.
    await expect(card.locator(".card-trade-head span")).toHaveText("2 leagues open");
    await expect(others.locator("> strong")).toHaveText(["rival100"]);
    await expect(others.locator(".card-league-go")).toHaveText("Trade");
    const more = card.locator(".card-more");
    await expect(more).toHaveText("Show 1 closed league");
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(more).toBeFocused();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expect(more).toHaveText("Show fewer leagues");
    await expect(others.locator(".league-type-icon")).toHaveCount(2);
    await expect(others.locator("> strong")).toHaveText(["rival100", "rival300"]);
    await expect(others.locator(".rankings-manager-record")).toHaveText(["3-9", "8-4", "7-5", "6-6"]);
    await expect(others.locator(".rankings-team-who")).toHaveText(["Me", "Me"]);
    await expect(others.locator(".card-league-go")).toHaveCount(1);
    // The regular season: no team has a playoff glyph yet.
    await expect(card.locator(".card-league .stake-glyph")).toHaveCount(0);
    await expect(others.locator(".trade-indicator").nth(0)).toHaveAttribute("aria-label", "Trades open, no deadline");
    await expect(others.locator(".trade-indicator").nth(1)).toHaveAttribute("aria-label", "Trade deadline passed (week 11)");
    await expect(card.locator(".price-points")).toHaveCount(1);
    expect(await page.evaluate(() => {
      const list = document.querySelector("#playersList");
      return [document.documentElement.scrollWidth <= innerWidth, list.scrollWidth <= list.clientWidth];
    })).toEqual([true, true]);
    await irving.click();
    await expect(card).toHaveCount(0);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("TWO-WAY.1 a DB who can play WR is found, ranked with the receivers and on my roster as one", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = rankingsFixture(), { players, seasonStats, sleeperRoute } = fixture.options;
  players["12530"] = { player_id: "12530", first_name: "Two", last_name: "Way", full_name: "Two Way", position: "DB", fantasy_positions: ["DB", "WR"], team: "JAX", age: 23 };
  players["31"] = { ...players["12530"], player_id: "31", last_name: "Corner", full_name: "Only Corner", fantasy_positions: ["DB"] };
  // 36th among defensive backs; one receiver has more points.
  seasonStats.push({ player_id: "12530", player: { position: "DB" }, stats: { pos_rank_ppr: 36, pts_ppr: 60, gp: 12 } });
  fixture.options.sleeperRoute = path => {
    const data = sleeperRoute(path);
    if (path === "/v1/league/100/rosters") return data.map(team => team.roster_id === 1 ? { ...team, players: ["123", "12530", "31"] } : team);
    return /stats\/nfl\/regular\/2025$/.test(path) ? { ...data, "12530": { pos_rank_ppr: 247, gp: 7, pts_ppr: 63.8 } } : data;
  };
  const diagnostics = await openRankings(page, fixture);
  await page.locator("#playerSearch").fill("two way");
  await expect(seasonRow(page, "12530").locator(".rankings-rank")).toHaveText("WR2");
  await seasonRow(page, "12530").click();
  await expect(page.locator("#playerCard")).toContainText("2026: 5.0");
  await expect(page.locator("#playerCard")).toContainText("WR1");
  await page.locator('[data-players-position="WR"]').click();
  await expect(seasonRow(page, "12530")).toHaveCount(1);
  // A corner who cannot be played at WR stays out.
  await page.locator('[data-players-position="All"]').click();
  await page.locator("#playerSearch").fill("corner");
  await expect(seasonRow(page, "31")).toHaveCount(0);

  await page.locator("#tabbtn-teams").click();
  await page.locator("#portfolioSection > summary").click();
  await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
  await expect(page.locator('#portfolio-detail-100 ul[aria-label="Wide Receivers"] .portfolio-player-text')).toContainText(["Two Way"]);
  expect(diagnostics.errors).toEqual([]);
});

test("PLAYERS.1 the Shares view shows where my shares are; My players and Everyone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRankings(page, rankingsFixture());
  await page.locator('[data-players-view="shares"]').click();
  const names = page.locator("#playersList .rankings-last");
  await expect(names).toHaveText(["Player", "Irving"]);
  await expect(page.locator("#exposureSectionSummary")).toHaveText("2 players · 3 leagues");
  const example = seasonRow(page, "123");
  await expect(example.locator(".players-count")).toHaveText("3100%");
  await expect(example.locator(".players-bar > span")).toHaveCount(1);
  await expect(example.locator(".players-bar-starting")).toHaveCount(1);
  await expect(seasonRow(page, "9").locator(".players-bar-bench")).toHaveCount(1);
  // SHARES.1: the bar's length follows the share count (3 shares and 1), from the same left edge.
  const barBoxes = async () => [await example.locator(".players-bar").boundingBox(), await seasonRow(page, "9").locator(".players-bar").boundingBox()];
  const [three, one] = await barBoxes();
  expect(three.width).toBeCloseTo(80, 0);
  expect(one.width).toBeCloseTo(80 / 3, 0);
  expect(one.x).toBeCloseTo(three.x, 0);
  // A position button does not change the scale.
  await page.locator('[data-players-position="RB"]').click();
  await expect(names).toHaveText(["Irving"]);
  expect((await seasonRow(page, "9").locator(".players-bar").boundingBox()).width).toBeCloseTo(80 / 3, 0);
  await page.locator('[data-players-position="All"]').click();
  await expect(example).toHaveAttribute("aria-label", /3 shares, 3 starting/);
  await expect(page.locator("#playersLegend")).toBeVisible();
  await page.locator('[data-players-scope="everyone"]').click();
  await expect(names).toHaveText(["Player", "Irving", "Stroud"]);
  expect((await seasonRow(page, "9").locator(".players-bar").boundingBox()).width).toBeCloseTo(80 / 3, 0);
  // My players is remembered per view: Season still lists everyone.
  await page.locator('[data-players-scope="mine"]').click();
  await page.locator('[data-players-view="season"]').click();
  await expect(page.locator('[data-players-scope="everyone"]')).toHaveAttribute("aria-pressed", "true");
  await expect(names).toHaveCount(3);
  // A search looks through everyone, whatever the choice.
  await page.locator('[data-players-view="shares"]').click();
  await page.locator("#playerSearch").fill("stroud");
  await expect(names).toHaveText(["Stroud"]);
  await expect(page.locator("#playersCount")).toHaveText("1 player · searching everyone");
});

test("PLAYERS.1 only-show filters narrow the list and are counted on the button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRankings(page, rankingsFixture());
  const names = page.locator("#playersList .rankings-last");
  await expect(names).toHaveCount(3);
  await setPlayersOption(page, '[data-players-only="starters"]');
  await expect(names).toHaveText(["Player"]);
  await expect(page.locator("#playersOptionsCount")).toHaveText("1");
  await expect(page.locator("#playersOptions")).toHaveAttribute("aria-label", "Sort and filter, 1 filter on");
  await setPlayersOption(page, '[data-players-only="starters"]');
  await setPlayersOption(page, '[data-players-only="injured"]');
  await expect(names).toHaveText(["Player"]);
  await setPlayersOption(page, '[data-players-only="rookies"]');
  await expect(names).toHaveCount(0);
  await expect(page.locator("#playersStatus")).toHaveText("No player matches these choices.");
  await expect(page.locator("#playersOptionsCount")).toHaveText("2");
});

test("PLAYERS.1 the Week view shows starts, the game and a projection before kickoff", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = rankingsFixture();
  fixture.options.projections = { "123": 14.2 };
  const diagnostics = await openRankings(page, fixture);
  await page.locator('[data-players-view="week"]').click();
  await expect(page.locator('[data-players-view="week"]')).toHaveText("Week 13");
  const example = seasonRow(page, "123");
  await expect(example.locator(".players-starts")).toHaveText("3/3");
  await expect(example.locator(".players-game")).toContainText(/^(vs|@) /);
  await expect(example.locator(".players-points")).toHaveText(/^\d+\.\dproj$/);
  await expect(page.locator("#playersSortValue")).toHaveText("Points");
  expect(diagnostics.errors).toEqual([]);
});

test("RANKINGS.1 league filters change shares and managers, never who is listed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRankings(page, rankingsFixture());
  const irving = seasonRow(page, "9"), managers = page.locator(".card-leagues .card-league");
  await irving.click();
  await page.locator(".card-more").click();
  await expect(managers).toHaveCount(2);
  const redraft = page.locator('[data-league-type="redraft"]');
  const dynasty = page.locator('[data-league-type="dynasty"]');
  // Dynasty only: the redraft share goes away.
  await redraft.evaluate(button => button.click());
  await expect(irving.locator(".players-mine")).toHaveCount(0);
  await expect(page.locator("#playerCard .card-trade > .rankings-none")).toHaveText("Not on any of your rosters in the 2 leagues shown.");
  await expect(managers).toHaveCount(2);
  await expect(page.locator(".players-row")).toHaveCount(3);
  // Redraft only: my share is back, no other managers.
  await redraft.evaluate(button => button.click());
  await dynasty.evaluate(button => button.click());
  await expect(irving.locator(".players-mine")).toHaveText("×1");
  await expect(managers).toHaveCount(0);
  await expect(page.locator(".players-row")).toHaveCount(3);
});

test("RANKINGS.1 position and sort are remembered; past seasons load once per browser", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = rankingsFixture();
  await prepare(page, fixture.options);
  await page.goto(base + "/?injuryPreview=1");
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
  await expect(page.locator("#loadButton")).toBeEnabled();
  const seasons = () => fixture.requests.filter(path => path.startsWith("/v1/stats/")).length;
  await page.locator("#tabbtn-players").click();
  await expect(page.locator(".players-row")).toHaveCount(2);
  // The Shares view does not need past seasons.
  expect(seasons()).toBe(0);
  await page.locator('[data-players-view="season"]').click();
  const names = page.locator("#playersList .rankings-first");
  await setPlayersOption(page, '[data-players-sort="first"]');
  await expect(names).toHaveText(["Bucky", "C.J.", "Example · Q"]);
  await setPlayersOption(page, '[data-players-sort="ppg"]');
  await expect(names).toHaveText(["Example · Q", "C.J.", "Bucky"]);
  await setPlayersOption(page, '[data-players-sort="last"]');
  await expect(names).toHaveText(["Bucky", "Example · Q", "C.J."]);
  await page.locator('[data-players-position="RB"]').click();
  await expect(names).toHaveText(["Bucky"]);
  await expect(page.locator(".players-row .rankings-past").first()).toHaveText("34");
  expect(seasons()).toBe(3);
  await page.reload();
  await expect(page.locator("#status")).toContainText("Loaded 3 of 3 leagues");
  await expect(page.locator("#loadButton")).toBeEnabled();
  await page.locator("#tabbtn-players").click();
  await expect(names).toHaveText(["Bucky"]);
  await expect(page.locator('[data-players-view="season"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#playersSortValue")).toHaveText("Last name");
  await expect(page.locator(".players-row .rankings-past").first()).toHaveText("34");
  expect(seasons()).toBe(3);
});

for (const width of [320, 390, 1280]) {
  test(`PRESEASON-RANK.1 the Season view shows where he was drafted and the places since at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const fixture = rankingsFixture();
    fixture.failing.add("drafts");
    const diagnostics = await openRankings(page, fixture);
    const drafted = id => seasonRow(page, id).locator(".players-adp");
    await expect(page.locator("#playersStatus")).toHaveText("Ranks for the 2026 drafts did not load (shown as ?).");
    await expect(drafted("9")).toHaveText("?");
    fixture.failing.clear();
    await page.locator("#playersRetry").click();
    // The second running back drafted is RB9 now; quarterbacks count superflex drafts.
    await expect(drafted("9")).toHaveText("RB2▼7");
    await expect(drafted("9").locator(".pos-rb")).toHaveText("RB2");
    await expect(drafted("7")).toHaveText("QB1▼6");
    await expect(drafted("123")).toHaveText("–");
    await expect(page.locator("#playersRetry")).toBeHidden();
    await expect(seasonRow(page, "9")).toHaveAttribute("aria-label", /18\.3 points per game, drafted as RB2, down 7 since, 2025: RB34/);
    await expect(seasonRow(page, "123")).toHaveAttribute("aria-label", /, not drafted, 2025/);
    await expect(page.locator("#playersList .market-about")).toContainText("ADP = ’26 preseason: his rank at his position in redraft drafts before Week 1.");
    // Better than drafted, and the same.
    await page.evaluate(() => { Object.assign(rankingsDraft.rows, { "9": 88, "7": 7 }); playersPainted = null; renderPlayers(); });
    await expect(drafted("9")).toHaveText("RB88▲79");
    await expect(drafted("7")).toHaveText("QB7=");
    await expect(seasonRow(page, "9")).toHaveAttribute("aria-label", /drafted as RB88, up 79 since/);
    await expect(seasonRow(page, "7")).toHaveAttribute("aria-label", /drafted as QB7, the same now/);
    await expect(drafted("9").locator("small")).toHaveClass("market-up");
    expect(await page.locator(".players-cell:visible").evaluateAll(cells => cells.filter(cell => cell.scrollWidth > cell.clientWidth).length)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // A narrow phone leaves the oldest season to the card.
    await expect(seasonRow(page, "9").locator(".rankings-past:visible")).toHaveCount(width < 431 ? 2 : 3);
    await expect(page.locator(".players-head .players-cell:visible")).toHaveText(["PPG", "ADP", "’25", "’24", ...(width < 431 ? [] : ["’23", "Shares"])]);
    await seasonRow(page, "9").click();
    await expect(page.locator("#playerCard .rankings-years .rankings-year")).toHaveCount(4);
    // Other views have no such column; one request serves them all.
    await page.locator('[data-players-view="shares"]').click();
    await expect(page.locator(".players-adp")).toHaveCount(0);
    expect(fixture.requests.filter(path => path.includes("/projections/"))).toHaveLength(2);
    // The one error is the answer that failed on purpose.
    expect(diagnostics.errors.filter(error => !/503/.test(String(error)))).toEqual([]);
  });
}

test("PRESEASON-RANK.1 without draft positions there is no column, and the last three seasons stay", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = rankingsFixture();
  for (const id of Object.keys(fixture.drafts)) delete fixture.drafts[id];
  const diagnostics = await openRankings(page, fixture);
  await expect(seasonRow(page, "9").locator(".rankings-past").first()).toHaveText("34");
  await expect(page.locator(".players-adp")).toHaveCount(0);
  await expect(seasonRow(page, "9").locator(".rankings-past:visible")).toHaveCount(3);
  await expect(page.locator("#playersStatus")).toHaveText("");
  expect(diagnostics.errors).toEqual([]);
});

test("RANKINGS.1 a season that fails shows ? and can be tried again; an unchanged repaint keeps the card", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = rankingsFixture();
  fixture.failing.add("2025");
  await openRankings(page, fixture);
  await expect(page.locator("#playersStatus")).toHaveText("Ranks for 2025 did not load (shown as ?).");
  const past = seasonRow(page, "9").locator(".rankings-past").first();
  await expect(past).toHaveText("?");
  fixture.failing.clear();
  await page.locator("#playersRetry").click();
  await expect(past).toHaveText("34");
  await expect(page.locator("#playersRetry")).toBeHidden();
  await seasonRow(page, "9").click();
  const card = page.locator("#playerCard");
  await expect(card.locator(".card-leagues .card-league > strong").first()).toHaveText("rival100");
  await expect(card.locator(".card-hero-value")).toHaveText("Market–Few trades");
  await expect(card.locator(".price-points-svg")).toHaveCount(1);
  await card.evaluate(element => { element.dataset.kept = "yes"; });
  await page.evaluate(() => renderDashboard());
  await expect(card).toHaveAttribute("data-kept", "yes");
  // The list around the card can change without rebuilding it.
  await page.evaluate(() => { playersPainted = null; renderPlayers(); });
  await expect(card).toHaveAttribute("data-kept", "yes");
});

test("PLAYERS.1 playoff glyphs show what both managers' teams play for", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = rankingsFixture();
  const route = fixture.options.sleeperRoute;
  fixture.options.sleeperRoute = path => {
    const value = route(path);
    if (path === "/v1/user/200/leagues/nfl/2026") {
      return value.map(item => ({ ...item, settings: { ...item.settings, playoff_week_start: 13, playoff_teams: 4 } }));
    }
    if (/^\/v1\/league\/\d+\/rosters$/.test(path)) {
      const rest = [3, 4].map(id => ({ ...value[0], roster_id: id, owner_id: String(300 + id), players: [], starters: [] }));
      return [...value, ...rest];
    }
    // 100: both alive. 300: round one is over, I lost and play for 5th. 400: the player's team is mine.
    if (path === "/v1/league/300/winners_bracket") return [
      { r: 1, m: 1, t1: 1, t2: 2, w: 2, l: 1 }, { r: 1, m: 2, t1: 3, t2: 4, w: 3, l: 4 },
      { r: 2, m: 3, t1: 2, t2: 3, t1_from: { w: 1 }, t2_from: { w: 2 }, p: 1 },
      { r: 2, m: 4, t1: 1, t2: 4, t1_from: { l: 1 }, t2_from: { l: 2 }, p: 5 }
    ];
    if (path.endsWith("/winners_bracket")) return [
      { r: 1, m: 1, t1: 1, t2: 3 }, { r: 1, m: 2, t1: 2, t2: 4 },
      { r: 2, m: 3, t1: null, t2: null, t1_from: { w: 1 }, t2_from: { w: 2 }, p: 1 }
    ];
    return value;
  };
  await openRankings(page, fixture);
  await seasonRow(page, "9").click();
  const card = page.locator("#playerCard");
  await card.locator(".card-more").click();
  const managers = card.locator(".card-leagues .card-league");
  const glyphs = row => row.locator(".stake-glyph").evaluateAll(list => list.map(item => item.getAttribute("aria-label")));
  await expect(managers.nth(1).locator(".stake-glyph")).toHaveCount(2);
  // The other manager first, then me.
  expect(await glyphs(managers.nth(0))).toEqual(["Title", "Title"]);
  expect(await glyphs(managers.nth(1))).toEqual(["Title", "5th place"]);
  await expect(card.locator(".card-mine .stake-glyph")).toHaveAttribute("aria-label", "Title");
  // The words are one tap away, for all five glyphs and both trade symbols.
  await card.locator(".players-key summary").click();
  await expect(card.locator(".players-key .rankings-trade-legend > span"))
    .toHaveText(["Trades open", "Trades closed", "Playing for 1st", "Playing for 3rd", "Title", "Bye", "5th place", "Consol.", "Out"]);
});

test("PERFORMANCE.1 Trades open drops closed leagues for both sides and is remembered", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRankings(page, rankingsFixture());
  const shares = seasonRow(page, "123").locator(".players-mine");
  await expect(shares).toHaveText("×3");
  await setPlayersOption(page, '[data-players-only="trades"]');
  await expect(shares).toHaveText("×2");
  await seasonRow(page, "9").click();
  await expect(page.locator(".card-leagues .card-league > strong")).toHaveText(["rival100"]);
  await expect(page.locator(".card-mine .card-league")).toHaveCount(1);
  await expect(page.locator(".players-row")).toHaveCount(3);
  await expect(page.locator("#exposureSectionSummary")).toHaveText("2 players · 2 leagues open to trade");
  await page.reload();
  await expect(page.locator("#status")).toContainText("Loaded 3 of 3 leagues");
  await expect(page.locator("#playersOptionsCount")).toHaveText("1");
  await expect(shares).toHaveText("×2");
  await setPlayersOption(page, '[data-players-only="trades"]');
  await expect(shares).toHaveText("×3");
});

test("PERFORMANCE.1 search finds players by name, position or team and keeps focus while typing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRankings(page, rankingsFixture());
  const search = page.locator("#playerSearch");
  const names = page.locator("#playersList .rankings-last");
  await search.pressSequentially("irv");
  await expect(search).toBeFocused();
  await expect(names).toHaveText(["Irving"]);
  await search.fill("HOU");
  await expect(names).toHaveText(["Stroud"]);
  // The position button can hide the match: say so and offer it.
  await page.locator('[data-players-position="RB"]').click();
  await expect(names).toHaveCount(0);
  await expect(page.locator("#playersStatus")).toHaveText("No RB matches “HOU”.");
  await page.getByRole("button", { name: "Show 1 match in all positions" }).click();
  await expect(names).toHaveText(["Stroud"]);
  await search.fill("nobody");
  await expect(page.locator("#playersStatus")).toHaveText("No player matches “nobody”.");
  await page.locator("#clearPlayerSearch").click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(names).toHaveCount(3);
});

// ----------------------------------
// KICKERS.1: kickers stay out of Lineup Alerts and suggestions until turned on
// ----------------------------------

for (const width of [320, 390]) {
  test(`KICKERS.1 kickers are off by default, can be turned on and are remembered at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const kicker = (id, name, team, injury = "") => ({
      player_id: id, full_name: name, position: "K", team, injury_status: injury, fantasy_positions: ["K"]
    });
    const diagnostics = await prepare(page, {
      league: { ...league, roster_positions: ["WR", "K", "BN"] },
      roster: { ...roster, players: ["123", "901", "902", "903"], starters: ["123", "901"] },
      players: {
        "123": { ...player, injury_status: "" },
        "901": kicker("901", "Starting Kicker", "PHI", "Out"),
        "902": kicker("902", "Bench Kicker", "DAL"),
        "903": kicker("903", "Hurt Kicker", "DAL", "Questionable")
      },
      projections: { "123": 15 }
    });
    await loadRecommendationDashboard(page);
    const state = () => page.evaluate(() => {
      const item = selectedLeagues()[0];
      const suggestions = buildSuggestions(item);
      return {
        titles: suggestions.map(s => s.title),
        coverage: getLineupSuggestionCoverage(item),
        monitored: buildBenchInjuryMonitoring(item, suggestions).map(p => p.playerId),
        dots: document.querySelectorAll("#suggestionsSectionDots > *").length
      };
    });
    const toggle = page.locator("#kickersToggle");

    // Off: nothing about kickers, and their missing projections are no data gap.
    expect(await state()).toEqual({ titles: [], coverage: [], monitored: [], dots: 0 });
    await expect(page.locator("#suggestionStatus")).toContainText("Best Ball and kickers excluded.");
    // KICKERS.1A: the unavailable starting kicker is not an alert either.
    await expect(page.locator("#highPriorityCount")).toHaveText("0");
    await expect(page.locator("#highPriorityList")).not.toContainText("Kicker");
    // The default does not mark the filter pill as narrowed.
    await expect(page.locator("#filterPill")).not.toHaveClass(/filter-pill-narrowed/);

    await openFilterSheet(page);
    await expect(toggle).toHaveText("OFF");
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
    await expect(toggle).toHaveText("ON");
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("#filterShowingStatus")).toHaveText("Showing 1 of 1 league");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await closeFilterSheet(page);
    const on = await state();
    expect(on.titles).toEqual(["Bench Kicker → K"]);
    expect(on.monitored).toEqual(["903"]);
    expect(on.dots).toBe(1);
    await expect(page.locator("#suggestionStatus")).toContainText("Best Ball excluded.");
    await expect(page.locator("#highPriorityCount")).toHaveText("1");
    await expect(page.locator("#highPriorityList")).toContainText("Kicker");

    // Remembered; turning it off removes them again.
    await loadRecommendationDashboard(page);
    expect((await state()).titles).toEqual(["Bench Kicker → K"]);
    await openFilterSheet(page);
    await toggle.click();
    await closeFilterSheet(page);
    expect((await state()).titles).toEqual([]);
    await expect(page.locator("#highPriorityCount")).toHaveText("0");

    // An empty kicker slot follows the switch; an empty receiver slot never does.
    const emptyAlerts = () => page.evaluate(() => {
      const item = selectedLeagues()[0];
      const empty = { ...item, myRoster: { ...item.myRoster, starters: ["0", "0"] } };
      return getEmptyStartingSlots(empty).map(slot => [slot.slot, slot.index]);
    });
    expect(await emptyAlerts()).toEqual([["WR", 0]]);
    await openFilterSheet(page);
    await toggle.click();
    await closeFilterSheet(page);
    expect(await emptyAlerts()).toEqual([["WR", 0], ["K", 1]]);
    expect(diagnostics.errors).toEqual([]);
  });
}

test("KICKERS.1 filters saved before this version keep kickers off and their other choices", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("scc_league_filter_v1", JSON.stringify({
    types: { dynasty: true, redraft: true, chopped: false, other: true }, bestBall: false
  })));
  await prepare(page);
  await loadDashboard(page, base);
  await expect(page.locator("#kickersToggle")).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("#bestBallToggle")).toHaveAttribute("aria-checked", "false");
  await expect(page.locator('#leagueTypeFilters [data-league-type="chopped"]')).toHaveAttribute("aria-pressed", "false");
});

// ---- MARKET.1: the Market view (PLAYERS.1) ------------------------------------------------------------

const marketAssets = [
  { id: "123", name: "Example Player", position: "WR", team: "PHI", age: 25, rookie: false },
  { id: "9", name: "Bucky Irving", position: "RB", team: "TB", age: 24, rookie: false },
  { id: "7", name: "C.J. Stroud", position: "QB", team: "HOU", age: 25, rookie: false },
  { id: "2027 R1 early", name: "2027 early 1st", position: "PICK", team: null, age: null, rookie: false },
  { id: "8", name: "Aaron Zed", position: "TE", team: null, age: 22, rookie: true }
];
const marketRow = (id, value, tier, more = {}) =>
  ({ id, value, low: value - 20, high: value + 20, tier, trend: 0, trades: 24, before: 24, volume: 1, busy: false, ...more });
const marketValues = {
  schemaVersion: 1, generatedAt: Date.parse(fixedDate) / 1000 - 3600, leagueCount: 1807, assets: marketAssets,
  periods: [
    { days: 28, tradeCount: 2712, previousCount: 3959, rows: [
      marketRow("123", 1200, 1, { trades: 8 }), marketRow("9", 700, 2, { trend: 31, trades: 58, before: 40, volume: 2.1, busy: true }),
      marketRow("7", 540, 3, { trend: -22 }), marketRow("2027 R1 early", 370, 4, { trades: 90, before: 2, volume: 47.1, busy: true }),
      marketRow("8", 300, 5, { trend: null, trades: 12, before: null })
    ] },
    { days: 56, tradeCount: 6671, previousCount: null, rows: [
      marketRow("9", 650, 1, { trades: 98, before: null, trend: null, volume: null }), marketRow("7", 600, 2, { before: null, trend: null, volume: null })
    ] }
  ]
};
const marketTrades = {
  schemaVersion: 1, generatedAt: marketValues.generatedAt, names: { "77": "Deep Bench" },
  trades: [...Array(7).keys(), 40].map(day => [Date.parse(fixedDate) / 1000 - 7200 - day * 86400, ["7", "77"], ["9"]])
};

async function openMarket(page, { values = marketValues, trades = marketTrades, routes = async () => {} } = {}) {
  const files = { values, trades }, requests = [];
  const diagnostics = await prepare(page, rankingsFixture().options);
  await page.route("**/player_market_*.json", route => {
    const name = route.request().url().includes("values") ? "values" : "trades";
    requests.push(name);
    return files[name] === "FAIL" ? route.fulfill({ status: 503, body: "" })
      : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(files[name]) });
  });
  await routes();
  await page.goto(base + "/?injuryPreview=1");
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
  await expect(page.locator("#status")).toContainText("Loaded 3 of 3 leagues");
  await expect(page.locator("#loadButton")).toBeEnabled();
  await page.locator("#tabbtn-players").click();
  expect(requests).toEqual([]);
  await page.locator('[data-players-view="market"]').click();
  return { diagnostics, files, requests };
}

for (const width of [320, 390, 1280]) {
  test(`MARKET.1 lists values by tier and opens a player's trades at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const { diagnostics, requests } = await openMarket(page);
    const rows = page.locator("#playersList .market-row");
    await expect(rows.locator(".rankings-last")).toHaveText(["Player", "Irving", "Stroud", "early 1st", "Zed"]);
    await expect(rows.locator(".rankings-rank")).toHaveText(["WR1", "RB1", "QB1", "Pick", "TE1"]);
    await expect(rows.locator(".market-value")).toHaveText(["1,200*", "700", "540", "370", "300"]);
    await expect(rows.locator(".market-trend")).toHaveText(["", "▲ 166", "▼ 152", "", ""]);
    // Age by position: WR 25, RB 24, QB 25 and TE 22. A pick has no age.
    const ages = rows.locator(".player-age");
    await expect(ages).toHaveText(["25", "24", "25", "22"]);
    expect(await ages.evaluateAll(list => list.map(item => item.classList[1]))).toEqual(
      ["portfolio-rank-elite", "portfolio-rank-strong", "portfolio-rank-elite", "portfolio-rank-strong"]);
    // My shares, on the two players I have.
    await expect(rows.locator(".players-mine")).toHaveText(["×3", "×1"]);
    await expect(page.locator(".market-tier-head").first()).toHaveText("Tier 11,200");
    await expect(page.locator("#playersCount")).toContainText("5 players and picks · updated ");
    await expect(page.locator(".market-about")).toContainText("2,712 trades from the last 4 weeks, found in 1,807 Sleeper leagues");
    // Each tier has its own color.
    const colors = await page.locator(".market-value").evaluateAll(list => list.map(item => getComputedStyle(item).color));
    expect(new Set(colors).size).toBe(5);
    expect(requests).toEqual(["values"]);
    // A four-digit value with an asterisk still fits its column.
    expect(await page.locator(".market-value").evaluateAll(list => list.every(item => item.scrollWidth <= item.clientWidth))).toBe(true);

    const irving = page.locator('.market-row[data-player-id="9"]');
    await irving.click();
    const card = page.locator("#playerCard"), stats = card.locator(".card-stat"), market = card.locator(".card-trades");
    await expect(irving).toHaveAttribute("aria-expanded", "true");
    await expect(irving).toBeFocused();
    // The same card as in the other views: value left of his photo, scoring right of it.
    await expect(card.locator(".card-hero-value")).toHaveText("MarketRB1#2 overall700Tier 2");
    await expect(card.locator(".card-hero-points")).toHaveText("Season18.3ppgRB9");
    await expect(card.locator(".card-mine .card-league")).toHaveCount(1);
    // His place among all players is next to the photo; the numbers start with his last games.
    await expect(card.locator(".card-stat-overall")).toHaveCount(0);
    await expect(stats.first()).toHaveClass(/card-stat-form/);
    await expect(stats.nth(1)).toContainText("680–72058 trades");
    await expect(stats.nth(2).locator("strong")).toHaveText("▲166");
    // The trades wait behind one button.
    const toggle = card.locator(".card-trades-toggle");
    await expect(toggle).toHaveText("Show 58 recent trades");
    // It stands out: a strong line in the accent color, and readable text.
    expect(await toggle.evaluate(el => {
      const style = getComputedStyle(el), probe = document.createElement("i");
      probe.style.color = "var(--accent)";
      el.parentElement.append(probe);
      const accent = getComputedStyle(probe).color;
      probe.remove();
      return [style.borderTopWidth, style.borderTopColor === accent, style.color === accent];
    })).toEqual(["2px", true, true]);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(requests).toEqual(["values"]);
    await toggle.click();
    await expect(toggle).toHaveText("Hide recent trades");
    await expect(toggle).toBeFocused();
    await expect(market.locator(".market-count")).toHaveText("Trading is picking up: 58 trades in the last 4 weeks, 40 in the 4 weeks before. All trading was down 31%.");
    await expect(irving.locator(".market-busy")).toHaveCount(1);
    await expect(market.locator(".market-trade")).toHaveCount(5);
    const first = market.locator(".market-trade").first();
    // His side first; a player below the list shows a dash and a "+" total.
    await expect(first.locator(".market-asset")).toHaveText(["Bucky Irving700", "Total700", "C.J. Stroud540", "Deep Bench–", "Total540+"]);
    // The player being looked at stands out in the accent color, not only in bold.
    expect(await first.locator(".market-asset").evaluateAll(list => list.map(item => getComputedStyle(item).color === getComputedStyle(list[2]).color)))
      .toEqual([false, true, true, true, true]);
    await market.locator(".market-trades .rankings-more").click();
    await expect(market.locator(".market-trade")).toHaveCount(7);
    expect(requests).toEqual(["values", "trades"]);
    expect(await page.evaluate(() => {
      const list = document.querySelector("#playersList");
      return [document.documentElement.scrollWidth <= innerWidth, list.scrollWidth <= list.clientWidth];
    })).toEqual([true, true]);
    await irving.click();
    await expect(card).toHaveCount(0);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("MARKET.1 position, view and search; the choice is remembered; the board has five columns", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { diagnostics } = await openMarket(page);
  const names = page.locator("#playersList .rankings-last");
  await page.locator('[data-market-view="rookies"]').click();
  await expect(names).toHaveText(["Zed"]);
  await page.locator('[data-market-view="trending"]').click();
  await expect(names).toHaveText(["Irving", "Stroud"]);
  await expect(page.locator(".market-tier-head span:first-child")).toHaveText(["Moving up", "Moving down"]);
  await page.locator('[data-players-position="TE"]').click();
  await expect(page.locator("#playersStatus")).toHaveText("No clear movers right now.");
  await page.locator('[data-players-position="All"]').click();
  await page.locator('[data-market-view="board"]').click();
  await expect(page.locator(".market-columns-head span")).toHaveText(["QB", "RB", "WR", "TE", "Picks"]);
  await expect(names).toHaveCount(5);
  // The board scrolls inside its own box, not the page.
  expect(await page.evaluate(() => {
    const box = document.querySelector(".market-scroll");
    return [document.documentElement.scrollWidth <= innerWidth, box.scrollWidth > box.clientWidth];
  })).toEqual([true, true]);
  await page.locator('.market-row[data-player-id="123"]').click();
  await page.locator(".card-trades-toggle").click();
  await expect(page.locator("#playerCard .market-trades h4")).toHaveText("Recent trades");
  await page.locator("#playerSearch").fill("hou");
  await expect(names).toHaveText(["Stroud"]);
  await page.locator("#clearPlayerSearch").click();
  await expect(names).toHaveCount(5);
  // My players narrows the board to my shares.
  await page.locator('[data-players-scope="mine"]').click();
  await expect(names).toHaveText(["Player", "Irving"]);
  await page.locator('[data-players-scope="everyone"]').click();
  await page.reload();
  await expect(page.locator("#loadButton")).toBeEnabled();
  await expect(page.locator('[data-players-view="market"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-market-view="board"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".market-columns-head")).toHaveCount(1);
  expect(diagnostics.errors).toEqual([]);
});

test("PLAYERS.1 Picks opens the Market view, and a search anywhere finds a pick", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { diagnostics } = await openMarket(page);
  const names = page.locator("#playersList .rankings-last");
  await page.locator('[data-players-view="shares"]').click();
  await page.locator('[data-players-position="PICK"]').click();
  await expect(page.locator('[data-players-view="market"]')).toHaveAttribute("aria-pressed", "true");
  await expect(names).toHaveText(["early 1st"]);
  await page.locator(".market-row").click();
  await expect(page.locator("#playerCard")).toHaveAttribute("aria-label", "2027 early 1st market value");
  await expect(page.locator("#playerCard .card-leagues")).toHaveCount(0);
  // Picks exist only in the market, so another view goes back to All.
  await page.locator('[data-players-view="shares"]').click();
  await expect(page.locator('[data-players-position="All"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator("#playerSearch").fill("2027");
  await page.getByRole("button", { name: "Show 1 match in Market" }).click();
  await expect(names).toHaveText(["early 1st"]);
  expect(diagnostics.errors).toEqual([]);
});

test("MARKET.1 the period changes values, order and trades; Volume shows who is traded most", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { diagnostics } = await openMarket(page);
  const names = page.locator("#playersList .rankings-last"), numbers = page.locator("#playersList .market-value");
  // This file has no two-week values.
  await expect(page.locator('[data-market-period="14"]')).toBeDisabled();
  await expect(page.locator('[data-market-period="28"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-market-view="volume"]').click();
  await expect(page.locator(".market-tier-head span:first-child")).toHaveText(["Trading picking up", "Most traded, others"]);
  await expect(names).toHaveText(["Irving", "Stroud", "Zed", "Player"]);
  await expect(numbers).toHaveText(["58", "24", "12", "8"]);
  await expect(page.locator(".market-busy-text")).toHaveText(["2.1x", "", "", ""]);
  await page.locator('[data-players-position="PICK"]').click();
  await expect(numbers).toHaveText(["90"]);
  await expect(page.locator(".market-busy-text")).toHaveText(["10x+"]);
  await page.locator('[data-players-position="All"]').click();
  await page.locator('[data-market-view="everyone"]').click();
  await setPlayersOption(page, '[data-market-period="56"]');
  await expect(page.locator("#playersSortValue")).toHaveText("8 weeks");
  await expect(names).toHaveText(["Irving", "Stroud"]);
  await expect(numbers).toHaveText(["650", "600"]);
  await expect(page.locator(".market-about")).toContainText("6,671 trades from the last 8 weeks");
  await page.locator('.market-row[data-player-id="9"]').click();
  await expect(page.locator(".card-stat-range")).toContainText("98 trades, 8 weeks");
  await page.locator(".card-trades-toggle").click();
  await expect(page.locator(".market-count")).toHaveText("98 trades in the last 8 weeks.");
  await page.locator("#playerCard .market-trades .rankings-more").click();
  // The oldest trade is outside four weeks, inside eight.
  await expect(page.locator("#playerCard .market-trade")).toHaveCount(8);
  expect(diagnostics.errors).toEqual([]);
});

test("MARKET.1 a file that fails can be tried again and an old one says so", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { diagnostics, files } = await openMarket(page, { values: "FAIL", trades: "FAIL" });
  await expect(page.locator("#playersStatus")).toHaveText("Market values did not load.");
  files.values = { ...marketValues, generatedAt: marketValues.generatedAt - 9 * 86400 };
  await page.locator("#playersRetry").click();
  await expect(page.locator("#playersRetry")).toBeHidden();
  await expect(page.locator("#playersStatus")).toContainText("the nightly update has not run since");
  await page.locator('.market-row[data-player-id="9"]').click();
  await page.locator(".card-trades-toggle").click();
  await expect(page.locator("#playerCard .market-trades .rankings-none")).toHaveText("The trades did not load.");
  files.trades = marketTrades;
  await page.locator("#playerCard .market-trades .rankings-more").click();
  await expect(page.locator("#playerCard .market-trade")).toHaveCount(5);
  expect(diagnostics.errors).toEqual([]);
});

// ---- PICK-SCREENS.1: picks by slot, what past picks turned into, and value over time ----------------

const pickAssets = [["2027 R1 early", "2027 early 1st", 440], ["2027 R1 mid", "2027 mid 1st", 425], ["2027 R1 late", "2027 late 1st", 410],
  ["2027 R2", "2027 2nd", 305], ["2027 R3", "2027 3rd", 185], ["2027 R4", "2027 4th", 65], ["2028 R1", "2028 1st", 280]];
const pickValues = {
  ...marketValues,
  assets: [...marketAssets.filter(asset => asset.position !== "PICK"),
    ...pickAssets.map(([id, name]) => ({ id, name, position: "PICK", team: null, age: null, rookie: false }))],
  periods: [{ ...marketValues.periods[0], rows: [
    ...marketValues.periods[0].rows.filter(row => !row.id.includes(" ")),
    ...pickAssets.map(([id, , value], i) => marketRow(id, value, 4 + i))].sort((a, b) => b.value - a.value)
    .map((row, i) => ({ ...row, tier: i + 1 })) }]
};
const pickSlots = first => Array.from({ length: 48 }, (_, i) => i === 0 ? first : i === 24 ? { "8": 60, gone: 40 } : {});
const pickHistory = {
  schemaVersion: 1, generatedAt: 1, teams: 12, curve: { seasons: [2025, 2026], trades: 1, values: Array.from({ length: 48 }, (_, i) => 480 - i * 10) },
  classes: [{ season: 2023, drafts: 100, slots: pickSlots({ "123": 60, "7": 40 }) }, { season: 2024, drafts: 200, slots: pickSlots({ gone: 200 }) }],
  players: { "123": ["Example Player", "WR"], "7": ["C.J. Stroud", "QB"], "8": ["Aaron Zed", "TE"], gone: ["Gone Early", "RB"] }
};
const valueHistory = [["2026-11-05", { "123": 900, "2027 R1 early": 400 }], ["2026-11-12", { "123": 1000 }], ["2026-11-19", { "2027 R1 early": 420 }],
  ["2026-11-26", { "123": 1200, "2027 R1 early": 440 }]].map(([date, values]) => JSON.stringify({ date, values })).join("\n") + "\n";

async function openPicks(page, { history = pickHistory, past = valueHistory } = {}) {
  const files = { history, past };
  const routes = async () => {
    await page.route("**/rookie_draft_history.json", route => files.history === "FAIL" ? route.fulfill({ status: 503, body: "" })
      : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(files.history) }));
    await page.route("**/player_value_history.jsonl", route => files.past === "FAIL" ? route.fulfill({ status: 503, body: "" })
      : route.fulfill({ status: 200, contentType: "application/octet-stream", body: files.past }));
  };
  return { ...await openMarket(page, { values: pickValues, routes }), pickFiles: files };
}

for (const width of [320, 390, 1280]) {
  test(`PICK-SCREENS.1 lists slots, opens a slot's history and draws the flows at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const { diagnostics } = await openPicks(page);
    const rows = page.locator("#playersList .market-row"), slots = page.locator(".market-row-slot");
    // 48 slots replace the six generic 2027 picks; 2028 stays; players keep their place.
    await expect(slots).toHaveCount(48);
    await expect(rows).toHaveCount(4 + 48 + 1);
    await expect(page.locator(".pick-bar, .pick-panel")).toHaveCount(0);
    await page.locator('[data-players-position="PICK"]').click();
    await expect(rows).toHaveCount(49);
    await expect(page.locator(".pick-bar")).toHaveCount(48);
    await expect(page.locator(".pick-legend")).toContainText("What each slot turned into, 2023–2024:");
    const first = page.locator('[data-player-id="slot 1.01"]');
    await expect(first.locator(".market-value")).toHaveText("480");
    await expect(first).toHaveAttribute("aria-label", "2027 1.01, draft pick, value 480, 30% worth more, 20% about the same, 0% worth less, 50% no value");

    await first.focus();
    await page.keyboard.press("Enter");
    const card = page.locator("#playerCard");
    await expect(first).toBeFocused();
    await expect(card).toHaveAttribute("aria-label", "2027 1.01 pick history");
    // Each draft year counts the same, although 2024 has twice the drafts.
    await expect(card.locator(".pick-stats strong")).toHaveText(["30%", "20%", "0%", "50%"]);
    await expect(card.locator(".pick-player")).toHaveText(["Example PlayerWR · 2023 · here in 60% of drafts1,200+720", "Gone EarlyRB · 2024 · here in 100% of drafts–No value"]);
    await expect(card.locator(".pick-parent")).toHaveText("Until the draft order is set, a 1.01 trades as a 2027 early 1st.");
    await expect(card.locator(".players-market .rankings-year strong").nth(1)).toHaveText("440");
    await expect(card.locator(".value-chart-head span")).toHaveText("▲ 40 points since Nov 5");
    await expect(card.locator(".players-add-trade > span")).toHaveText("Add a 2027 early 1st to trade:");
    await first.click();
    await expect(card).toHaveCount(0);

    // Two drafts out: an average 2027 1st (425), with its price in trades beside it.
    const future = page.locator('.market-row[data-player-id="2028 R1"]');
    await expect(future.locator(".market-value")).toHaveText("425");
    await future.click();
    await expect(card.locator(".players-market .rankings-year strong").nth(1)).toHaveText("425");
    await expect(card.locator(".market-range")).toHaveCount(1);
    await expect(card.locator(".market-count").first()).toHaveText("Valued as an average 2027 1st, because nobody knows yet if it will be early or late. In trades it goes for 280. The range, trend and chart are from trades.");
    await future.click();
    await expect(card).toHaveCount(0);

    const toggle = page.getByRole("button", { name: "What rookie picks turned into" });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toBeFocused();
    await expect(page.locator(".pick-node-name")).toHaveText(["1st", "2nd", "3rd", "4th", "More than 1.01", "A 1st", "A 2nd", "A 3rd", "A 4th", "Below a 4th"]);
    const firsts = page.getByRole("button", { name: "1sts" });
    await firsts.click();
    await expect(firsts).toHaveAttribute("aria-pressed", "true");
    await expect(firsts).toBeFocused();
    await expect(page.locator(".pick-node-share")).toHaveText(["50%", "0%", "0%", "0%", "0%", "50%"]);
    await expect(page.locator(".pick-panel .pick-stats strong")).toHaveText(["50%", "0%", "0%", "50%"]);
    expect(await page.evaluate(() => {
      const list = document.querySelector("#playersList");
      return [document.documentElement.scrollWidth <= innerWidth, list.scrollWidth <= list.clientWidth];
    })).toEqual([true, true]);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

for (const width of [320, 1280]) {
  test(`PICK-LINK.1 Dynasty Draft Picks opens the pick chart at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const { diagnostics } = await openPicks(page);
    // Whatever was left on Players does not hide the chart.
    await page.locator("#playerSearch").fill("nobody");
    await page.locator('[data-players-view="season"]').click();
    await page.locator("#tabbtn-teams").click();
    await page.locator("#portfolioAllPicks > summary").click({ position: { x: 12, y: 18 } });
    const link = page.locator("#pickFlowsLink");
    await expect(link).toHaveAccessibleName("What rookie picks turned into");
    await expect(link.locator("svg")).toHaveCount(1);
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#tabbtn-players")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('[data-players-position="PICK"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#playerSearch")).toHaveValue("");
    const toggle = page.locator("#playersList .pick-toggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toBeFocused();
    await expect(page.locator("svg.pick-flows")).toBeInViewport({ ratio: 0.9 });
    // Closing it again is not undone by a redraw.
    await toggle.click();
    await page.evaluate(() => { playersPainted = null; renderPlayers(); });
    await expect(page.locator("svg.pick-flows")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
  });
}

for (const width of [320, 1280]) {
  test(`VALUE-HISTORY.2 a pick's value chart has 3 months, 1 year and All at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    // Weekly from June 2025 to Nov 26, 2026; one odd week and one week without a value.
    const past = Array.from({ length: 78 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 10, 26) - (77 - i) * 7 * 86400000).toISOString().slice(0, 10);
      return JSON.stringify({ date, values: { ...(i === 30 ? {} : { "2027 R1 early": i === 20 ? 5000 : 700 + i }), ...(i > 70 ? { "9": 300 + i } : {}) } });
    }).join("\n");
    const { diagnostics } = await openPicks(page, { past });
    await page.locator('[data-player-id="slot 1.01"]').click();
    const chart = page.locator("#playerCard .value-chart"), svg = chart.locator("> svg"), buttons = chart.locator(".value-ranges button");
    await expect(buttons).toHaveText(["3 months", "1 year", "All"]);
    await expect(buttons.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect(svg.locator(".value-season")).toHaveCount(0);
    const recent = await svg.getAttribute("aria-label");
    await buttons.nth(2).focus();
    await page.keyboard.press("Enter");
    await expect(buttons.nth(2)).toBeFocused();
    await expect(buttons.nth(2)).toHaveAttribute("aria-pressed", "true");
    await expect(svg.locator(".value-season")).toHaveCount(2);
    await expect(svg).toContainText("2025 season");
    await expect(chart.locator(".value-chart-head span")).toContainText("since Jun 5, 2025");
    await expect(svg.locator(".value-line")).toHaveCount(2);
    await expect(svg.locator(".value-dot")).toHaveCount(2);
    // Season names stay clear of every other label.
    expect(await svg.locator("text").evaluateAll(nodes => {
      const boxes = nodes.map(node => node.getBoundingClientRect());
      return boxes.some((a, i) => boxes.slice(i + 1).some(b => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 3 && b.top < a.bottom - 3));
    })).toBe(false);
    // The odd week is not the high, but reading that week gives its own value.
    await expect(svg.locator(".value-label-high")).not.toContainText("5000");
    await svg.focus();
    const seen = [];
    for (let i = 0; i < 77; i++) { await page.keyboard.press("ArrowLeft"); seen.push(await chart.locator(".value-read").textContent()); }
    const values = seen.map(text => Number(text.match(/: (\d+)/)[1]));
    expect(Math.max(...values)).toBeGreaterThan(2 * [...values].sort((a, b) => b - a)[1]);
    // A redraw of the list keeps the view, and the first view is as it was.
    await page.evaluate(() => { playersPainted = null; renderPlayers(); });
    await expect(buttons.nth(2)).toHaveAttribute("aria-pressed", "true");
    await buttons.nth(0).click();
    await expect(svg).toHaveAttribute("aria-label", recent);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
  });
}

for (const width of [320, 390, 1280]) {
  test(`PLAYER-CARD.6 market and season beside a smaller photo, and his last games, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openPicks(page);
    // Each week has its own points, so the average shows which weeks it used.
    await page.route(/api\.sleeper\.com\/stats\/nfl\/2026\/\d+/, route => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify([{ player_id: "123", stats: { pts_ppr: 2 * Number(route.request().url().match(/2026\/(\d+)/)[1]) } }]) }));
    await page.locator('.market-row[data-player-id="123"]').click();
    const card = page.locator("#playerCard"), form = card.locator(".card-stat-form");
    await expect(card.locator(".points-bar").first()).toBeVisible();
    const games = (await card.locator(".points-bar title").allTextContents()).filter(text => text.includes("(actual)")).map(text => Number(text.match(/: ([\d.]+)/)[1]));
    expect(games.length).toBeGreaterThan(4);
    await expect(form).toHaveText(`${(games.slice(-4).reduce((sum, value) => sum + value, 0) / 4).toFixed(1)}ppg, last 4\u00a0games`);
    // The same order on both sides, position rank and points per game in one size, value smaller.
    await expect(card.locator(".card-hero-title")).toHaveText(["Market", "Season"]);
    const seen = await card.evaluate(host => {
      const size = selector => parseFloat(getComputedStyle(host.querySelector(selector)).fontSize), box = selector => host.querySelector(selector).getBoundingClientRect();
      return { rank: size(".card-hero-value strong"), points: size(".card-hero-points strong"), value: size(".card-hero-worth b"),
        apart: box(".card-hero-points").left - box(".card-hero-value").right, wide: document.documentElement.scrollWidth <= innerWidth };
    });
    expect(seen.rank).toBe(seen.points);
    expect(seen.value).toBeLessThan(seen.rank);
    expect(seen.apart).toBeGreaterThan(0);
    expect(seen.wide).toBe(true);
  });
}

test("PLAYER-CARD.6 no average of his last games while a week is missing", async ({ page }) => {
  await openPicks(page);
  await page.route(/api\.sleeper\.com\/stats\/nfl\/2026\/\d+/, route => /2026\/3\D/.test(route.request().url()) ? route.abort()
    : route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify([{ player_id: "123", stats: { pts_ppr: 12.3 } }]) }));
  await page.locator('.market-row[data-player-id="123"]').click();
  await expect(page.locator("#playerCard .points-bar").first()).toBeVisible();
  await expect(page.locator("#playerCard .card-stat-form")).toHaveText("?Points did not load");
  // Nor kinds of weeks: the bars keep their plain look.
  await expect(page.locator("#playerCard .week-box, #playerCard .week-kinds")).toHaveCount(0);
  await expect(page.locator("#playerCard .season-title")).toHaveText("2026 points by week");
});

for (const width of [320, 390, 1280]) {
  test(`WEEKLY-FINISHES.1 bars, finishes and kinds of weeks share their colors at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const { diagnostics } = await openPicks(page);
    // 40 receivers score 80, 78 ... 2; his finishes are 1st, missed, 14th, 26th, 41st, then 1st again.
    const mine = { 1: 90, 3: 54.5, 4: 30.5, 5: 1 };
    await page.route(/api\.sleeper\.com\/stats\/nfl\/2026\/\d+/, route => {
      const week = Number(route.request().url().match(/2026\/(\d+)/)[1]), own = week === 2 ? null : mine[week] ?? 90;
      const rows = Array.from({ length: 40 }, (_, i) => ({ player_id: `w${i}`, player: { position: "WR" }, stats: { gp: 1, pts_ppr: 80 - 2 * i } }));
      rows.push({ player_id: "123", stats: own === null ? { gms_active: 1 } : { gp: 1, pts_ppr: own } });
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(rows) });
    });
    await page.locator('.market-row[data-player-id="123"]').click();
    const section = page.locator("#playerCard .price-points"), svg = section.locator(".price-points-svg"), kinds = section.locator(".week-kinds");
    await expect(svg.locator(".season-title")).toHaveText("2026 points and finishes");
    const weeks = await page.evaluate(() => Math.min(17, lastCompletedNFLWeek())), games = weeks - 1, first = games - 3;
    await expect(svg.locator(".week-finish")).toHaveText(["1", "14", "26", "41", ...Array(first - 1).fill("1")]);
    await expect(kinds).toHaveCount(1);
    await expect(kinds.locator(".week-kinds-head")).toHaveText(`Kinds of weeks${games} games`);
    const percent = count => `${Math.round(100 * count / games)}%`;
    await expect(kinds.locator(".week-kinds-own span")).toHaveText([percent(first), percent(1), percent(1), percent(1)]);
    await expect(kinds.locator(".week-kinds-own")).toHaveAttribute("aria-label", `His games: WR1 week ${percent(first)}, WR2 week ${percent(1)}, WR3 week ${percent(1)}, Bench week ${percent(1)}`);
    await expect(kinds.locator(".week-kinds-key span")).toHaveText(["WR1", "WR2", "WR3", "Bench"]);
    await expect(kinds.locator(".week-kinds-typical")).toHaveText(/^A typical WR[123] \(WR \d+–\d+ by points per game\)$/);
    await expect(kinds.locator(".week-kinds-best")).toHaveText(/^His share of WR1 weeks ranks \d+(st|nd|rd|th) among WRs\.$/);
    for (const theme of ["dark", "light"]) {
      const seen = await page.evaluate(theme => {
        document.documentElement.dataset.theme = theme;
        const card = document.querySelector("#playerCard"), fill = (selector, name) => getComputedStyle(card.querySelector(selector))[name];
        const luminance = color => { const [r, g, b] = color.match(/[\d.]+/g).map(Number).map(v => { const c = v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
        return ["week-kind-0", "week-kind-1", "week-kind-2", "week-bench"].map(kind => {
          const part = `.week-kinds-own .${kind}`, back = luminance(fill(part, "backgroundColor")), ink = luminance(fill(part, "color"));
          return { same: fill(`.points-bar.${kind}`, "fill") === fill(part, "backgroundColor") && fill(`.week-box.${kind}`, "fill") === fill(part, "backgroundColor"),
            contrast: (Math.max(back, ink) + .05) / (Math.min(back, ink) + .05), color: fill(part, "backgroundColor") };
        });
      }, theme);
      expect(new Set(seen.map(item => item.color)).size).toBe(4);
      expect(seen.every(item => item.same)).toBe(true);
      // The finishes are small bold words on these colors.
      for (const item of seen) expect(item.contrast, `${theme} ${item.color}`).toBeGreaterThan(4.5);
    }
    expect(await page.evaluate(() => {
      const apart = (a, b) => { const [x, y] = [a, b].map(part => document.querySelector(`#playerCard ${part}`).getBoundingClientRect()); return x.right < y.left; };
      return [document.documentElement.scrollWidth <= innerWidth, apart(".season-title", ".points-average-name"),
        [...document.querySelectorAll("#playerCard .week-kinds-key span")].every((item, _, all) => item.offsetTop === all[0].offsetTop)];
    })).toEqual([true, true, true]);
    // Reading a week says his finish, and a missed game has none.
    await svg.focus();
    const read = [];
    for (let i = 0; i < 60 && !read.at(-1)?.startsWith("Week 3,"); i++) { await page.keyboard.press("ArrowRight"); read.push(await section.locator(".value-read").textContent()); }
    expect(read.slice(-3)).toEqual(["Week 1, 2026: 90.0 points, 1st among WRs", "Week 2, 2026: no points", "Week 3, 2026: 54.5 points, 14th among WRs"]);
    expect(diagnostics.errors).toEqual([]);
  });
}

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`PLAYER-CARD.7 all 17 weeks have their number, and his bye has a moon instead, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics } = await openPicks(page);
    // The Eagles are off in Week 6 of this schedule; he also missed Week 3.
    const bye = await page.evaluate(async () => (await loadSeasonByes()).get("PHI"));
    expect([5, 6]).toContain(bye);
    await page.route(/api\.sleeper\.com\/stats\/nfl\/2026\/\d+/, route => {
      const week = Number(route.request().url().match(/2026\/(\d+)/)[1]);
      const rows = [{ player_id: "w1", team: "DAL", player: { position: "WR" }, stats: { gp: 1, pts_ppr: 20 } }];
      if (week !== bye) rows.push({ player_id: "123", team: "PHI", stats: week === 3 ? { gms_active: 1 } : { gp: 1, pts_ppr: 12.3 } });
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(rows) });
    });
    await page.locator('.market-row[data-player-id="123"]').click();
    const section = page.locator("#playerCard .price-points"), svg = section.locator(".price-points-svg");
    await expect(svg.locator(".points-bye title")).toHaveText([`Week ${bye}: bye`]);
    await expect(svg.locator(".points-week")).toHaveText(Array.from({ length: 17 }, (_, i) => String(i + 1)).filter(week => week !== String(bye)));
    await expect(svg.getByText("Week", { exact: true })).toHaveCount(1);
    await expect(svg.locator(".points-bye-name")).toHaveText("Bye");
    // The numbers stand apart from each other, under their bars, and the moon in the gap.
    const seen = await svg.evaluate(node => {
      const box = item => item.getBoundingClientRect(), middle = item => (box(item).left + box(item).right) / 2, all = [...node.querySelectorAll(".points-week")].map(box);
      return { apart: Math.min(...all.slice(1).map((next, i) => next.left - all[i].right)), bar: Math.abs(middle(node.querySelector(".points-bar")) - middle(node.querySelector(".points-week"))),
        level: Math.abs((box(node.querySelector(".points-bye")).top + box(node.querySelector(".points-bye")).bottom) / 2 - (all[0].top + all[0].bottom) / 2), inside: all.at(-1).right <= box(node).right };
    });
    expect(seen.apart).toBeGreaterThan(1);
    expect(seen.bar).toBeLessThan(1);
    expect(seen.level).toBeLessThan(2.5);
    expect(seen.inside).toBe(true);
    // Read aloud, the bye is not a missed game.
    await svg.focus();
    const read = [];
    for (let i = 0; i < 100 && !read.at(-1)?.startsWith("Week 7,"); i++) { await page.keyboard.press("ArrowRight"); read.push(await section.locator(".value-read").textContent()); }
    expect(read.filter(text => text.endsWith("bye week"))).toEqual([`Week ${bye}, 2026: bye week`]);
    expect(read).toContain("Week 3, 2026: no points");
    expect(diagnostics.errors).toEqual([]);
  });
}

for (const width of [320, 390, 1280]) {
  test(`PLAYER-CARD.3 one line since April 2025 opens into this season's points at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    // Weekly from June 2025 to Nov 26, 2026; one odd week and one week without a value.
    const past = Array.from({ length: 78 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 10, 26) - (77 - i) * 7 * 86400000).toISOString().slice(0, 10);
      return JSON.stringify({ date, values: i === 30 ? {} : { "123": i === 20 ? 5000 : 700 + i } });
    }).join("\n");
    const { diagnostics } = await openPicks(page, { past });
    await page.route(/api\.sleeper\.com\/stats\/nfl\/2026\/\d+/, route => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify([{ player_id: "123", stats: { pts_ppr: 12.3 } }]) }));
    await page.locator('.market-row[data-player-id="123"]').click();
    const section = page.locator("#playerCard .price-points"), svg = section.locator(".price-points-svg"), read = section.locator(".value-read");
    await expect(section.locator(".price-points-head span")).toHaveText("▲ 77 since Jun 5, 2025");
    await expect(svg.locator(".points-bar").first()).toBeVisible();
    // Every game has 12.3 points here, but the average is Sleeper's own, as beside the photo.
    const ppg = await page.locator("#playerCard .card-hero-points strong").evaluate(node => node.firstChild.textContent);
    expect(ppg).toMatch(/^\d+\.\d$/);
    expect(ppg).not.toBe("12.3");
    await expect(svg.locator(".points-average-name")).toHaveText(`${width === 320 ? "avg" : "average"} ${ppg}`);
    // One unbroken line over the week without a value; the year in place of January.
    await expect(svg.locator(".value-line")).toHaveCount(1);
    expect((await svg.locator(".value-line").getAttribute("d")).match(/M/g)).toHaveLength(1);
    await expect(svg.locator(".value-year")).toHaveText(["’25", "’26"]);
    expect(await svg.locator(".value-month:not(.value-year)").allTextContents()).toEqual(expect.arrayContaining(["J", "A", "S", "O", "N"]));
    await expect(svg.locator(".season-name")).toHaveText("2026");
    const labels = await svg.locator(".value-label-point").allTextContents();
    expect(labels.length).toBeLessThanOrEqual(6);
    expect(labels).toEqual(expect.arrayContaining(["700", "777"]));
    expect(labels).not.toContain("5,000");
    // Drawn at its own size, so its smallest words are never shrunk.
    expect(await svg.evaluate(node => Math.abs(node.getBoundingClientRect().width / node.viewBox.baseVal.width - 1) < .02)).toBe(true);
    // The keys start at the last value and read each week, also the odd one and the empty one.
    await expect(read).toHaveText("Tap a week to read it.");
    await svg.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(read).toHaveText("Nov 26, 2026 (Wk 12): 777, up 1");
    const seen = [];
    for (let i = 0; i < 77; i++) { await page.keyboard.press("ArrowLeft"); seen.push(await read.textContent()); }
    expect(seen.filter(text => text.endsWith("too few trades for a value"))).toHaveLength(1);
    expect(seen.filter(text => text.includes(": 5,000, up "))).toHaveLength(1);
    expect(seen.at(-1)).toMatch(/^Jun 5, 2025: 700$/);
    // A tap reads the closest week, above in values and below in points.
    const frame = await svg.boundingBox(), scale = frame.width / await svg.evaluate(node => node.viewBox.baseVal.width);
    await svg.click({ position: { x: frame.width - 5, y: 80 * scale } });
    await expect(read).toHaveText("Nov 26, 2026 (Wk 12): 777, up 1");
    await svg.click({ position: { x: 10, y: 250 * scale } });
    await expect(read).toHaveText("Week 1, 2026: 12.3 points, 1st among WRs");
    await expect(page.locator("#tabbtn-players")).toHaveAttribute("aria-selected", "true");
    expect(await page.evaluate(() => {
      const card = document.querySelector(".trading-card-body").getBoundingClientRect();
      return [document.documentElement.scrollWidth <= innerWidth, [...document.querySelectorAll(".trading-card-body *")].every(item => item.getBoundingClientRect().right <= card.right + 1)];
    })).toEqual([true, true]);
    expect(diagnostics.errors).toEqual([]);
  });
}

test("PLAYER-CARD.3 missing history, few values, and a player without a value", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { diagnostics, pickFiles } = await openPicks(page, { past: "FAIL" });
  await page.locator('.market-row[data-player-id="123"]').click();
  const card = page.locator("#playerCard"), section = card.locator(".price-points"), svg = section.locator(".price-points-svg");
  await expect(section.locator(".rankings-none")).toHaveText("The value history did not load.");
  pickFiles.past = valueHistory;
  await section.getByRole("button", { name: "Try again" }).click();
  await expect(section.locator(".price-points-head span")).toHaveText("▲ 300 since Nov 5, 2026");
  await expect(svg).toHaveAttribute("aria-label", /^Value from 900 on Nov 5, 2026 to 1200 on Nov 26, 2026\. Drafted 1\.01: 480\. /);
  await expect(card.locator(".pick-origin")).toHaveText("Drafted 1.01 in 2023Worth over 1.01 today");
  await expect(svg.locator(".value-line")).toHaveCount(1);
  await svg.focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(section.locator(".value-read")).toHaveText("Nov 19, 2026 (Wk 11): too few trades for a value");
  // No saved values: the season's points stand alone.
  await page.locator('.market-row[data-player-id="9"]').click();
  await expect(card.locator(".card-hero-value")).toHaveText("MarketRB1#2 overall700Tier 2");
  await expect(svg.locator(".value-line")).toHaveCount(0);
  await expect(svg.locator(".season-title")).toHaveText("2026 points by week");
  await expect(card.locator(".pick-origin")).toHaveText("Worth over 1.01 today");
  // Taken in 40% of the drafts of his year: no usual spot, so no line for it.
  await page.locator('.market-row[data-player-id="7"]').click();
  await expect(card.locator(".pick-origin")).toHaveText("Rarely drafted in 2023Worth over 1.01 today");
  await expect(svg.locator(".value-mark-own")).toHaveCount(0);
  // The same card in the other views, and in the colors of his team.
  await page.locator('[data-players-view="shares"]').click();
  await page.locator('.players-row[data-player-id="123"]').click();
  await expect(svg.locator(".value-line")).toHaveCount(1);
  const [field, wanted] = await card.evaluate(element => [element.style.getPropertyValue("--team-field"), SCCPlayerCard.TEAM_COLORS[normalizeTeam(playerDatabase["123"].team)][0]]);
  expect(field).toBe(wanted);
  // Traded too rarely for a value: it says so, and offers no trades.
  await page.evaluate(() => {
    marketFiles.values.data = structuredClone(marketFiles.values.data);
    for (const period of marketFiles.values.data.periods) period.rows = period.rows.filter(row => row.id !== "123");
    playersPainted = null;
    renderPlayers();
  });
  await expect(card.locator(".card-hero-value")).toHaveText("Market–Few trades");
  await expect(card).toContainText("Traded too rarely for a value.");
  await expect(card.locator(".card-trades-toggle")).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
});

for (const outcome of ["arrive last", "fail"]) {
  test(`PLAYER-CARD.5 the card stays whole when the market values ${outcome}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let answer, failing = outcome === "fail";
    const held = new Promise(resolve => { answer = resolve; });
    const { diagnostics } = await openMarket(page, { routes: async () => {
      await page.route("**/player_value_history.jsonl", route => route.fulfill({ status: 200, contentType: "application/octet-stream", body: valueHistory }));
      await page.route("**/player_market_values.json", async route => {
        await held;
        return failing ? route.fulfill({ status: 503, body: "" })
          : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(marketValues) });
      });
    } });
    await page.locator('[data-players-view="shares"]').click();
    await page.locator('.players-row[data-player-id="123"]').click();
    const card = page.locator("#playerCard"), section = card.locator(".price-points");
    // The history is here and the values are not: the points and the leagues show, the line waits.
    await expect.poll(() => page.evaluate(() => marketFiles.history.status)).toBe("ready");
    expect(await page.evaluate(() => marketFiles.values.status)).toBe("loading");
    await expect(section.locator(".rankings-none")).toHaveText("Loading value history…");
    await expect(section.locator(".season-title")).toBeVisible();
    await expect(section.locator(".value-line")).toHaveCount(0);
    await expect(card.locator(".card-trade-head")).toBeVisible();
    answer();
    if (failing) {
      await expect(section.locator(".rankings-none")).toHaveText("The value line needs the market values.");
      await expect(card.locator(".card-trade-head")).toBeVisible();
      failing = false;
      await card.getByRole("button", { name: "Try again" }).click();
    }
    await expect(section.locator(".value-line")).toHaveCount(1);
    await expect(section.locator(".rankings-none")).toHaveCount(0);
    expect(diagnostics.errors).toEqual([]);
  });
}

const calebValues = team => ({
  ...marketValues, assets: [...marketValues.assets, { id: "11560", name: "Caleb Williams", position: "QB", team, age: 25, rookie: false }],
  periods: marketValues.periods.map(period => ({ ...period, rows: [...period.rows, marketRow("11560", 1100, 1)].sort((a, b) => b.value - a.value) }))
});

for (const width of [320, 390, 1280]) {
  test(`CALEB-CARD.1 he celebrates in his photo once per opening and stays as a still at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const { diagnostics } = await openMarket(page, { values: calebValues("CHI") });
    const row = page.locator('.market-row[data-player-id="11560"]'), photo = page.locator("#playerCard .exposure-profile"), box = photo.locator(".card-celebration");
    const other = page.locator('.market-row[data-player-id="123"]');
    await other.click();
    await expect(page.locator("#playerCard .card-hero-value")).toBeVisible();
    await expect(box).toHaveCount(0);
    await row.click();
    await expect(box.locator("canvas")).toHaveCount(2);
    await expect(box.locator("img").first()).toHaveAttribute("src", "iceman-player.webp");
    await expect(box).toHaveCSS("opacity", "1");
    await expect(box).toHaveAttribute("aria-hidden", "true");
    // No overlay: the page stays usable, and the numbers and name stay on top of him.
    await expect(page.locator("#scc-iceman")).toHaveCount(0);
    expect(await page.evaluate(() => {
      const box = document.querySelector(".card-celebration"), later = selector => Boolean(box.compareDocumentPosition(document.querySelector(`#playerCard ${selector}`)) & Node.DOCUMENT_POSITION_FOLLOWING);
      return [later(".card-hero-value"), later(".card-hero-points"), later(".exposure-profile-identity"), document.documentElement.scrollWidth <= innerWidth];
    })).toEqual([true, true, true, true]);
    // A card rebuilt halfway carries the same celebration on.
    expect(await page.evaluate(() => {
      const before = document.querySelector(".card-celebration"), card = document.querySelector("#playerCard");
      playersPainted = null; playersCardKey = null; renderPlayers();
      return [document.querySelector("#playerCard") !== card, document.querySelector(".card-celebration") === before, document.querySelectorAll(".card-celebration").length];
    })).toEqual([true, true, 1]);
    await expect(box.locator("canvas")).toHaveCount(0, { timeout: 12000 });
    await expect(box.locator("img")).toHaveCount(1);
    await expect(box.locator("img")).toHaveAttribute("src", "iceman-player-still.png");
    await expect(box).toHaveCSS("opacity", "1");
    // Rebuilt afterwards, he stays still; closed and opened again, he celebrates again.
    await page.evaluate(() => { playersPainted = null; playersCardKey = null; renderPlayers(); });
    await expect(box.locator("canvas")).toHaveCount(0);
    await expect(box).toHaveCSS("opacity", "1");
    await row.click();
    await expect(page.locator("#playerCard")).toHaveCount(0);
    await row.click();
    await expect(box.locator("canvas")).toHaveCount(2);
    expect(diagnostics.errors).toEqual([]);
  });
}

test("CALEB-CARD.1 reduced motion shows the still; a missing picture or another team keeps the usual photo", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const requested = [];
  page.on("request", request => { if (request.url().includes("iceman-player")) requested.push(new URL(request.url()).pathname); });
  const { diagnostics, files } = await openMarket(page, { values: calebValues("CHI") });
  const row = page.locator('.market-row[data-player-id="11560"]'), box = page.locator("#playerCard .card-celebration");
  await row.click();
  await expect(box.locator("img")).toHaveAttribute("src", "iceman-player-still.png");
  await expect(box.locator("canvas")).toHaveCount(0);
  expect(requested).toEqual(["/iceman-player-still.png"]);
  await row.click();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/iceman-player.webp", route => route.fulfill({ status: 404, body: "" }));
  const warned = page.waitForEvent("console", message => message.text().includes("Card celebration unavailable"));
  await row.click();
  await warned;
  await expect(box).toHaveCSS("opacity", "0");
  await expect(page.locator("#playerCard .exposure-profile-photo")).toHaveCSS("opacity", "1");
  await row.click();
  await page.evaluate(() => {
    marketFiles.values.data = structuredClone(marketFiles.values.data);
    marketFiles.values.data.assets.find(asset => asset.id === "11560").team = "DAL";
    playersPainted = null;
    renderPlayers();
  });
  await row.click();
  await expect(page.locator("#playerCard .exposure-profile")).toBeVisible();
  await expect(box).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
});

test("PLAYER-CARD.3 this week's game counts in the average only when it is over", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { diagnostics } = await openMarket(page);
  const play = state => page.evaluate(state => {
    window.gameInfo = () => ({ opponent: "DAL", home: true, state, date: "2026-09-01T00:00:00Z" });
    playersWeek = { week: Number(document.querySelector("#gameWeek").value), status: "ready", projected: new Map([["123", 20]]), actual: new Map([["123", 31.4]]) };
    playersPainted = null;
    renderPlayers();
    return [playersWeek.week, currentNFLWeek];
  }, state);
  const [week, current] = await play("Live");
  expect(week).toBe(current);
  await page.locator('.market-row[data-player-id="123"]').click();
  const bars = page.locator("#playerCard .points-bar");
  await expect(page.locator("#playerCard .points-live > title")).toHaveText(`Week ${week}: 31.4 PPR (so far)`);
  await play("Final");
  await expect(page.locator("#playerCard .points-live")).toHaveCount(0);
  await expect(bars.locator("title").filter({ hasText: `Week ${week}: ` })).toHaveText(`Week ${week}: 31.4 PPR (actual)`);
  expect(diagnostics.errors).toEqual([]);
});

test("TREND.2 the drafted and worth lines match the sentence; gray while a change could be chance", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { diagnostics } = await openPicks(page);
  await expect(page.locator('.market-row[data-player-id="123"]')).toHaveCount(1);
  // Two weeks, clear; four weeks, not clear.
  await page.evaluate(() => {
    const row = id => marketFiles.values.data.periods[0].rows.find(item => item.id === id);
    Object.assign(row("123"), { value: 400, trend: 60, clear: true, trendDays: 14 });
    Object.assign(row("7"), { trend: 12, clear: false, trendDays: 28 });
    marketFiles.values.data = structuredClone(marketFiles.values.data);
    playersPainted = null;
    renderPlayers();
  });
  await page.locator('.market-row[data-player-id="123"]').click();
  const card = page.locator("#playerCard"), chart = card.locator(".trading-card-body"), trend = card.locator(".card-stat-trend");
  const color = locator => locator.evaluate(item => getComputedStyle(item).color), stroke = locator => locator.evaluate(item => getComputedStyle(item).stroke);
  await expect(chart.locator(".pick-origin")).toHaveText(/^Drafted 1\.01 in 2023Worth \d\.\d\d today$/);
  await expect(chart.locator(".value-mark")).toHaveCount(2);
  expect(await stroke(chart.locator(".value-mark-own"))).toBe(await color(chart.locator("b.pick-drafted")));
  expect(await stroke(chart.locator(".value-mark-worth"))).toBe(await color(chart.locator("b.pick-worth")));
  expect(await color(chart.locator("b.pick-worth"))).not.toBe(await color(chart.locator("b.pick-drafted")));
  await expect(trend).toHaveText("▲1502 weeks, up 60%");
  await expect(card.locator(".market-trend-note")).toHaveText("Trend: last 2 weeks against the 4 weeks before.");
  await expect(trend.locator("strong")).toHaveClass("market-up");
  await page.locator('.market-row[data-player-id="7"]').click();
  await expect(trend.locator("strong")).toHaveClass("market-unclear");
  await expect(card.locator(".market-trend-note")).toHaveText("Trend: last 4 weeks against the 4 before; too few trades for 2 weeks. Gray: could be chance.");
  // The list and Trending only show clear moves.
  await expect(page.locator('.market-row[data-player-id="7"] .market-trend')).toHaveText("");
  await page.locator('[data-market-view="trending"]').click();
  await expect(page.locator('.market-row[data-player-id="7"]')).toHaveCount(0);
  await expect(page.locator('.market-row[data-player-id="123"]')).toHaveCount(1);
  expect(diagnostics.errors).toEqual([]);
});

for (const width of [320, 390]) {
  test(`PLAYER-CARD.2 age line, season averages, and projections beside points at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const { diagnostics } = await openMarket(page);
    await page.locator('[data-players-view="week"]').click();
    await expect(page.locator("#playersList .player-age")).toHaveCount(0);
    // A finished game: full-PPR points over the projection, whatever my leagues scored.
    await page.evaluate(() => {
      window.gameInfo = () => ({ opponent: "DAL", home: true, state: "Final", date: "2026-09-01T00:00:00Z" });
      window.scoreForPlayer = () => 55.7;
      window.projectedPoints = () => 48.2;
      playersWeek = { week: Number(document.querySelector("#gameWeek").value), status: "ready", projected: new Map([["123", 19.96]]), actual: pprByPlayer([{ player_id: "123", stats: { pts_ppr: 31.44 } }, { player_id: "9", stats: {} }]) };
      Object.assign(playerDatabase["123"], { age: 25 });
      RANKINGS_PAST_SEASONS.forEach((season, i) => rankingsSeasons.set(season, { status: "ready", rows: { "123": [12 + i, 15 - i * 4] } }));
      playersPainted = null;
      renderPlayers();
    });
    const row = page.locator('.players-row[data-player-id="123"]');
    await expect(row.locator(".players-points")).toHaveText("31.4proj 20.0");
    await expect(row).toHaveAttribute("aria-label", /31\.4 points, 20\.0 projected/);
    expect(await row.locator(".players-points").evaluate(cell => cell.scrollWidth <= cell.clientWidth)).toBe(true);
    // Reading the scores again reads the points again, and keeps the old ones until then.
    await page.route(/api\.sleeper\.com\/stats\/nfl\/2026\/\d+/, route => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify([{ player_id: "123", stats: { pts_ppr: 33 } }]) }));
    expect(await page.evaluate(() => { loadPlayersWeek(playersWeek.week, true); return playersWeek.actual.get("123"); })).toBe(31.44);
    await expect(row.locator(".players-points")).toContainText("33.0");
    await row.click();
    const card = page.locator("#playerCard");
    await expect(card.locator(".age-line")).toHaveAttribute("aria-label", /^Age \d+(\.\d)?\. Rated \d of 5 for a WR of his age\.$/);
    await expect(card.locator(".age-mark")).toHaveCount(1);
    await expect(card.locator(".age-name")).toHaveText("Age");
    // Its name never touches his number, whatever his age.
    expect(await page.evaluate(() => [20, 21.4, 22.6, 22.8, 25, 33, 39.9, 43].filter(age => {
      const host = document.querySelector("#playerCard").appendChild(document.createElement("div"));
      appendAgeLine(host, { age, position: "WR" });
      const [name, now] = [".age-name", ".age-now"].map(part => host.querySelector(part).getBoundingClientRect());
      host.remove();
      return !(name.width > 0 && now.width > 0) || (name.left < now.right + 2 && now.left < name.right + 2);
    }))).toEqual([]);
    // His number stands on the color of his part of the line, only brighter.
    const [tag, mark, band] = await card.evaluate(element => {
      const line = element.querySelector(".age-line"), name = line.querySelector(".age-tag").classList[1];
      return [line.querySelector(".age-tag"), line.querySelector(".age-mark"), line.querySelector(`.age-band.${name}`)].map(node => node && getComputedStyle(node).fill);
    });
    expect(tag).toBe(mark);
    expect(band).toBeTruthy();
    expect(band).not.toBe(tag);
    await expect(card.locator(".rankings-year span")).toHaveText([/^2026: /, "2025: 15.0", "2024: 11.0", "2023: 7.0"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
  });
}

test("PICK-SCREENS.1 Volume and the Board, and picks without slots when past drafts fail", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { diagnostics, pickFiles } = await openPicks(page, { history: "FAIL" });
  await page.locator('[data-players-position="PICK"]').click();
  const rows = page.locator("#playersList .market-row");
  await expect(rows).toHaveCount(7);
  await expect(page.locator(".pick-panel")).toContainText("Past rookie drafts did not load, so picks are shown without slots.");
  pickFiles.history = pickHistory;
  await page.locator(".pick-panel").getByRole("button", { name: "Try again" }).click();
  await expect(rows).toHaveCount(49);
  // Real trades name picks only as early, mid or late.
  await page.locator('[data-market-view="volume"]').click();
  await expect(rows).toHaveCount(7);
  await page.locator('[data-players-position="All"]').click();
  await page.locator('[data-market-view="board"]').click();
  await expect(page.locator(".market-row-slot")).toHaveCount(48);
  await page.locator("#playerSearch").fill("3.07");
  await expect(rows).toHaveCount(1);
  await rows.click();
  await expect(page.locator("#playerCard")).toHaveAttribute("aria-label", "2027 3.07 pick history");
  expect(diagnostics.errors).toEqual([]);
});

// ---- TRADE.1: the Trade view, and market ranks on Portfolio rosters -------------------------------

const tradeValues = {
  ...marketValues,
  periods: marketValues.periods.map(period => ({ ...period, spotCost: 100 }))
};

function tradeFixture() {
  const fixture = rankingsFixture();
  const inner = fixture.options.sleeperRoute;
  fixture.options.sleeperRoute = path => {
    if (/^\/v1\/league\/\d+\/(traded_picks|drafts)$/.test(path)) return [];
    const routed = inner(path);
    if (path === "/v1/user/200/leagues/nfl/2026") {
      return routed.map(item => ({ ...item, roster_positions: ["QB", "RB", "WR", "SUPER_FLEX", "BN"],
        scoring_settings: { ...item.scoring_settings, bonus_rec_te: .5 }, settings: { ...item.settings, draft_rounds: 2, playoff_teams: 2 } }));
    }
    // One rival also has a kicker, who has no market value.
    if (path === "/v1/league/100/rosters") {
      return routed.map(team => team.roster_id === 2 ? { ...team, players: ["9", "5"] } : team);
    }
    return routed;
  };
  return fixture;
}

async function openTrade(page, { values = tradeValues } = {}) {
  const fixture = tradeFixture();
  const diagnostics = await prepare(page, fixture.options);
  await page.route("**/player_market_values.json", route =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(values) }));
  await page.goto(base + "/?injuryPreview=1");
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
  await expect(page.locator("#status")).toContainText("Loaded 3 of 3 leagues");
  await expect(page.locator("#loadButton")).toBeEnabled();
  await page.locator("#tabbtn-players").click();
  return diagnostics;
}

const tradeSide = (page, side) => page.locator(`#tradeView [data-trade-side="${side}"]`);
async function addToSide(page, side, name) {
  await tradeSide(page, side).locator(".trade-add").click();
  await tradeSide(page, side).locator(".trade-option", { hasText: name }).first().click();
  await tradeSide(page, side).locator(".trade-add").click();
}
const noSideways = page => page.evaluate(() => {
  const view = document.querySelector("#tradeView");
  return document.documentElement.scrollWidth <= innerWidth && view.scrollWidth <= view.clientWidth;
});

test("WAIVER-LEVEL.1 a player at waiver level says so everywhere, and adds nothing to a trade", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const values = structuredClone(tradeValues);
  for (const period of values.periods) {
    period.spotCost = 310;
    for (const row of period.rows) if (row.id === "8") Object.assign(row, { trades: 6 });
  }
  const diagnostics = await openTrade(page, { values });
  await page.locator('[data-players-view="market"]').click();
  const rows = page.locator("#playersList .market-row");
  await expect(rows.locator(".market-value")).toHaveText(["1,116*", "433", "245", "61", "Waiver level*"]);
  await expect(page.locator(".market-tier-head").last()).toHaveText("Tier 5Waiver level");
  await expect(rows.last()).toHaveAttribute("aria-label", /waiver level/);
  await expect(page.locator(".market-about")).toContainText("Values are points above waiver level");
  await rows.last().click();
  await expect(page.locator("#playerCard .card-hero-value")).toHaveText(/^Market[A-Z]+\d+#\d+ overallWaiver level$/);
  await expect(page.locator("#playerCard .card-stat-range strong")).toHaveText("Up to 10");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.locator('[data-players-view="trade"]').click();
  await page.getByRole("button", { name: "Custom trade" }).click();
  await addToSide(page, 0, "Bucky Irving");
  await addToSide(page, 0, "Aaron Zed");
  await addToSide(page, 1, "C.J. Stroud");
  await expect(tradeSide(page, 0).locator(".trade-asset > strong")).toHaveText(["433", "Waiver level"]);
  await expect(tradeSide(page, 0).locator(".trade-total")).toHaveText("433");
  await expect(page.locator(".trade-verdict p")).toHaveText("The edge to Side 2 is 188 points.");
  expect(await noSideways(page)).toBe(true);
  expect(diagnostics.errors).toEqual([]);
});

for (const width of [320, 390, 1280]) {
  test(`TRADE.1 a custom trade: verdict, plain sums and a suggestion at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const diagnostics = await openTrade(page);
    await page.locator('[data-players-view="trade"]').click();
    // The list, search and filters of the other views are out of the way.
    await expect(page.locator(".players-search-row")).toBeHidden();
    await expect(page.locator("#playersList")).toBeHidden();
    await page.getByRole("button", { name: "Custom trade" }).click();
    const verdict = page.locator(".trade-verdict");
    await expect(verdict.locator("h3")).toHaveText("Add to both sides");

    await addToSide(page, 0, "Bucky Irving");
    await addToSide(page, 1, "C.J. Stroud");
    await expect(tradeSide(page, 0).locator(".trade-total")).toHaveText("703");
    await expect(verdict.locator("h3")).toHaveText("Lopsided toward Side 2");
    await expect(verdict.locator("p")).toHaveText("The edge to Side 2 is 208 points.");
    const fixes = page.locator(".trade-fixes");
    await expect(fixes.locator("h3")).toHaveText("Side 2 is 208 short. For example:");
    await fixes.getByRole("button", { name: "Apply: Add Aaron Zed (211)" }).click();
    await expect(verdict.locator("h3")).toHaveText("Fair trade");
    // 440 and 200 above a waiver level of 100, each raised a little.
    await expect(tradeSide(page, 1).locator(".trade-asset > strong")).toHaveText(["495", "211"]);
    await expect(tradeSide(page, 1).locator(".trade-total")).toHaveText("706");
    await expect(verdict.locator("p")).toHaveText("The sides are 3 points apart.");
    // TRADE-SUMS.1: both adjustments are shown, and each column adds up.
    const sums = verdict.locator(".trade-sums");
    await expect(sums.locator("thead th")).toHaveText(["Points", "Side 1", "Side 2"]);
    await expect(sums.locator("tbody tr")).toHaveText(["Value600740", "Extra roster spots−100", "Star boost+103+66", "Total703706"]);
    await expect(verdict.locator(".trade-sums-note")).toContainText("Side 2 sends 1 more piece, and each extra roster spot costs up to 100 points.");
    await expect(fixes).toHaveCount(0);
    await addToSide(page, 0, "2027 early 1st");
    await expect(tradeSide(page, 0).locator(".trade-total")).toHaveText("994");
    expect(await noSideways(page)).toBe(true);

    await page.getByRole("button", { name: "Clear trade" }).click();
    await addToSide(page, 0, "Example Player");
    await addToSide(page, 1, "Bucky Irving");
    await addToSide(page, 1, "C.J. Stroud");
    await expect(tradeSide(page, 0).locator(".trade-total")).toHaveText("1,446");
    await expect(tradeSide(page, 1).locator(".trade-total")).toHaveText("1,198");
    await expect(verdict.locator("p")).toHaveText("The edge to Side 2 is 248 points.");
    await expect(page.locator("#tradeAnnounce")).toContainText("Leans toward Side 2");
    await tradeSide(page, 1).getByRole("button", { name: "Remove C.J. Stroud" }).click();
    await expect(tradeSide(page, 1).locator(".trade-asset")).toHaveCount(1);

    // Keyboard: the picker opens, takes typing and keeps focus on a redraw.
    await tradeSide(page, 1).locator(".trade-add").focus();
    await page.keyboard.press("Enter");
    const search = tradeSide(page, 1).getByRole("searchbox");
    await search.focus();
    await search.pressSequentially("early");
    await expect(tradeSide(page, 1).locator(".trade-option")).toHaveCount(1);
    await expect(search).toBeFocused();
    expect(await noSideways(page)).toBe(true);
    // Every control is big enough to tap.
    const small = await page.locator("#tradeView button, #tradeView select, #tradeView input, #tradeView summary")
      .evaluateAll(list => list.filter(item => item.getBoundingClientRect().height < 44).map(item => item.className));
    expect(small).toEqual([]);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("TRADE.1 a league trade uses the two rosters and their picks, and unknown values stay unknown", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await openTrade(page);
  await page.locator('[data-players-view="trade"]').click();
  // Dynasty leagues only.
  await expect(page.getByLabel("League", { exact: true }).locator("option")).toHaveText(["Open Dynasty", "Closed Dynasty League"]);
  await expect(page.getByLabel("Team 2")).toHaveValue("2");
  await expect(page.getByLabel("Team 2").locator("option:checked")).toHaveText("rival100");

  await tradeSide(page, 0).locator(".trade-add").click();
  const mine = tradeSide(page, 0).locator(".trade-option .trade-name > span");
  await expect(mine.first()).toHaveText("Example Player");
  await expect(mine.filter({ hasText: "2027 1st" })).toHaveCount(1);
  await expect(mine.filter({ hasText: "Bucky Irving" })).toHaveCount(0);
  await tradeSide(page, 0).locator(".trade-option", { hasText: "Example Player" }).click();
  await addToSide(page, 1, "Bucky Irving");
  await expect(tradeSide(page, 0).locator("h3")).toHaveText("You send");
  await expect(tradeSide(page, 1).locator("h3")).toHaveText("You get (rival100 sends)");
  await expect(page.locator(".trade-verdict h3")).toHaveText("Lopsided toward rival100");
  await expect(page.locator(".trade-sums thead th")).toHaveText(["Points", "You", "rival100"]);

  await page.locator(".trade-impact summary").click();
  const impact = page.locator(".trade-impact-team").first();
  await expect(impact.locator("h4")).toHaveText("My team");
  await expect(impact).toContainText("Moves into the lineup: Bucky Irving");
  await expect(impact).toContainText("Leaves the lineup: Example Player");

  await addToSide(page, 1, "Kick Er");
  await expect(page.locator(".trade-verdict h3")).toHaveText("Verdict incomplete");
  await expect(page.locator(".trade-sums")).toHaveCount(0);
  await expect(page.locator(".trade-verdict p")).toContainText("Kick Er has no market value");
  await expect(tradeSide(page, 1).locator(".trade-asset", { hasText: "Kick Er" }).locator("strong")).toHaveText("–");
  await expect(page.locator(".trade-fixes")).toHaveCount(0);

  // Another league clears the trade; its deadline has passed.
  await page.getByLabel("League", { exact: true }).selectOption({ label: "Closed Dynasty League" });
  await expect(page.locator(".trade-asset")).toHaveCount(0);
  await expect(page.locator(".trade-setup .trade-warning")).toContainText("cannot trade right now");
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("TRADE.1 a player card starts a trade, and the other views come back unchanged", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await openTrade(page);
  await page.locator('[data-players-view="season"]').click();
  await seasonRow(page, "9").click();
  await page.locator("#playerCard").getByRole("button", { name: "You get" }).click();
  await expect(page.locator('[data-players-view="trade"]')).toHaveAttribute("aria-pressed", "true");
  await expect(tradeSide(page, 1).locator(".trade-asset")).toContainText("Bucky Irving");
  await expect(tradeSide(page, 1).locator("h3")).toHaveText("You get (rival100 sends)");
  // The choice of view is remembered.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("scc_players_v1")).view)).toBe("trade");
  await page.locator('[data-players-view="season"]').click();
  await expect(page.locator(".players-search-row")).toBeVisible();
  await expect(seasonRow(page, "9")).toBeVisible();
  expect(diagnostics.errors).toEqual([]);
});

test("TRADE.1 a values file from before the calculator says so", async ({ page }) => {
  await openTrade(page, { values: marketValues });
  await page.locator('[data-players-view="trade"]').click();
  await page.getByRole("button", { name: "Custom trade" }).click();
  await expect(page.locator("#tradeView .status")).toHaveText("The trade calculator needs the next nightly market update.");
});

for (const width of [320, 390]) {
  test(`dynasty portfolio roster rows show the season rank and the market rank at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const fixture = portfolioFixture();
    fixture.league = { ...fixture.league, settings: { ...fixture.league.settings, type: 2 } };
    const diagnostics = await prepare(page, fixture);
    await page.route("**/player_market_values.json", route =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(marketValues) }));
    await loadRecommendationDashboard(page);
    await page.locator("#portfolioSection > summary").click();
    await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
    const detail = page.locator("#portfolio-detail-100");
    const wr = detail.locator('ul[aria-label="Wide Receivers"] > li').first();
    await expect(wr.locator(".portfolio-player-market")).toHaveText("WR1");
    // Ages use the age-by-position colors.
    const wrongAges = await detail.locator("ul[aria-label] > li").evaluateAll(list => list.flatMap(row => {
      const age = row.querySelector('.portfolio-player-stat[aria-label^="Age"]');
      const position = { Quarterbacks: "QB", "Running Backs": "RB", "Wide Receivers": "WR", "Tight Ends": "TE" }[row.parentElement.getAttribute("aria-label")];
      if (!age || !position) return [];
      const color = globalThis.SCCPlayerRankings.ageColor(position, Number(age.textContent) || null);
      return age.className === `portfolio-player-stat ${color}`.trim() ? [] : [age.className];
    }));
    expect(wrongAges).toEqual([]);
    await expect(wr.locator(".portfolio-player-market")).toHaveAttribute("aria-label", "WR market rank 1");
    // Nobody traded him often enough: a dash, not a number.
    await expect(detail.locator('ul[aria-label="Quarterbacks"] > li .portfolio-player-market').first()).toHaveText("—");
    await expect(detail.locator(".portfolio-player-columns span")).toHaveText(["", "Age", "PPG", "2026", "Market"]);
    await expect(detail.locator(".portfolio-market-note")).toContainText("rank by trade value, last 4 weeks");
    expect(await detail.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
  });
}

// ROSTER-SORT.1: one choice for the rosters of all dynasty leagues.
for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`ROSTER-SORT.1 one tap sorts every dynasty roster by market or season at ${width}px`, async ({ page }) => {
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const options = renewalOptions({ next: () => [] }), diagnostics = await openRenewal(page, options, { width, leagues: 5 });
    await page.locator("#portfolioSection > summary").click();
    const open = id => page.locator(`#portfolioStandings [data-portfolio-league="${id}"]`).click(), detail = id => page.locator(`#portfolio-detail-${id}`);
    await open("100");
    // Every group is in the order of the chosen column, dashes last.
    const sorted = (id, cell) => detail(id).locator(".portfolio-roster").evaluate((roster, selector) => [...roster.querySelectorAll("ul.portfolio-player-list")].every(list => {
      const ranks = [...list.querySelectorAll(selector)].map(node => Number(node.textContent.replace(/\D/g, "")) || Infinity);
      return ranks.every((rank, i) => !i || ranks[i - 1] <= rank);
    }), cell);
    const names = id => detail(id).locator(".portfolio-player-text").allTextContents();
    const button = (id, by) => detail(id).locator(`[data-roster-sort="${by}"]`);
    await expect(detail("100").locator(".portfolio-player-market").filter({ hasText: /\d/ }).first()).toBeVisible();
    await expect(button("100", "rank")).toHaveAttribute("aria-pressed", "true");
    expect(await sorted("100", ".portfolio-player-rank")).toBe(true);
    const before = await names("100");
    await button("100", "market").focus();
    await page.keyboard.press("Enter");
    await expect(button("100", "market")).toHaveAttribute("aria-pressed", "true");
    await expect(button("100", "market")).toBeFocused();
    await expect(button("100", "rank")).toHaveAttribute("aria-pressed", "false");
    expect(await sorted("100", ".portfolio-player-market")).toBe(true);
    expect((await names("100")).sort()).toEqual([...before].sort());
    for (const by of ["rank", "market"]) expect(await button("100", by).evaluate(node => { const text = document.createRange(); text.selectNodeContents(node); return text.getBoundingClientRect().width <= node.getBoundingClientRect().width; })).toBe(true);
    // The other dynasty league has it too, also after the page is loaded again.
    await open("101");
    await expect(button("101", "market")).toHaveAttribute("aria-pressed", "true");
    expect(await sorted("101", ".portfolio-player-market")).toBe(true);
    expect(await noSideways(page)).toBe(true);
    expect(await page.evaluate(() => localStorage.getItem("scc_roster_sort_v1"))).toBe("market");
    await button("101", "rank").click();
    expect(await names("101")).toEqual(before);
    expect(diagnostics.errors).toEqual([]);
  });
}

for (const width of [320, 1440]) {
  test(`the portfolio league arrow is not cut off, closed or open, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const diagnostics = await prepare(page, portfolioFixture());
    await loadRecommendationDashboard(page);
    await page.locator("#portfolioSection > summary").click();
    const row = page.locator('#portfolioStandings [data-portfolio-league="100"]');
    // Space between the turned arrow's left tip and the edge where the name clips.
    const room = () => row.locator(".portfolio-standing-name").evaluate(node => {
      const arrow = getComputedStyle(node, "::before"), number = value => parseFloat(value) || 0;
      const size = number(arrow.width) + (arrow.boxSizing === "border-box" ? 0 : number(arrow.borderRightWidth));
      return number(arrow.left) + size / 2 - size * Math.SQRT1_2;
    });
    expect(await room()).toBeGreaterThanOrEqual(0);
    await row.click();
    await expect(row).toHaveAttribute("aria-expanded", "true");
    expect(await room()).toBeGreaterThanOrEqual(0);
    expect(diagnostics.errors).toEqual([]);
  });
}

for (const [name, type] of [["Redraft", 0], ["Keeper", 1], ["unknown type", undefined]]) {
  test(`${name} portfolio rosters have no market rank and do not load market values`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    const fixture = portfolioFixture();
    fixture.league = { ...fixture.league, settings: { ...fixture.league.settings, type } };
    const diagnostics = await prepare(page, fixture);
    let marketRequests = 0;
    await page.route("**/player_market_values.json", route => {
      marketRequests++;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(marketValues) });
    });
    await loadRecommendationDashboard(page);
    await page.locator("#portfolioSection > summary").click();
    await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
    const detail = page.locator("#portfolio-detail-100");
    const wr = detail.locator('ul[aria-label="Wide Receivers"] > li').first();
    await expect(wr.locator(".portfolio-player-rank")).toHaveText("WR20");
    await expect(detail.locator(".portfolio-player-columns span")).toHaveText(["", "Age", "PPG", "2026"]);
    await expect(detail.locator(".portfolio-player-market, .portfolio-market-note")).toHaveCount(0);
    // Values already loaded on the Players tab must not bring the ranks back.
    expect(marketRequests).toBe(0);
    await page.evaluate(async () => {
      await loadMarketFile("values", "./player_market_values.json", globalThis.SCCMarketValues.validValues);
      renderPortfolioStandings(selectedLeagues());
    });
    expect(marketRequests).toBe(1);
    await expect(detail.locator(".portfolio-player-rank").first()).toBeVisible();
    await expect(detail.locator(".portfolio-player-market, .portfolio-market-note")).toHaveCount(0);
    // The season rank takes the last column: no empty space is left beside it.
    expect(await wr.evaluate(node => Math.abs(node.getBoundingClientRect().right -
      node.querySelector(".portfolio-player-rank").getBoundingClientRect().right))).toBeLessThan(1);
    expect(await detail.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
  });
}

// TEAM-OUTLOOK.1 — one score for every team in a dynasty league.
// Four teams with one QB, RB, WR, TE and second QB each; team 1 is mine.
function outlookFixture({ slots = ["QB", "RB", "WR", "TE", "SUPER_FLEX", "BN"], type = 2 } = {}) {
  const fixture = portfolioFixture(), positions = ["QB", "RB", "WR", "TE", "QB"];
  const points = { 1: 12, 2: 18, 3: 9, 4: 6 }, values = { 1: 700, 2: 200, 3: 400, 4: 150 };
  const players = {}, seasonStats = [], assets = [], rows = [];
  const add = (id, name, position, ppg, value, extra = {}) => {
    players[id] = { player_id: id, full_name: name, position, fantasy_positions: [position], team: "DAL", age: 25, ...extra };
    if (ppg) seasonStats.push({ player_id: id, stats: { pos_rank_ppr: 5, pts_ppr: 1, gp: 10, rec: ppg * 10 } });
    if (value) { assets.push({ id, name, position, team: "DAL", age: 25, rookie: false }); rows.push(marketRow(id, value, 5)); }
  };
  const ids = {};
  for (const team of [1, 2, 3, 4]) ids[team] = positions.map((position, i) => {
    add(`${team}0${i}`, `Team${team} Player${i}`, position, points[team], values[team]);
    return `${team}0${i}`;
  });
  add("150", "Spare Quarterback", "QB", 11, 300); ids[1].push("150");
  add("151", "Hurt Runner", "RB", 50, 300, { injury_status: "IR" }); ids[1].push("151");
  add("152", "Valuable Rookie", "WR", 0, 500); ids[1].push("152");
  // Prices for all four rounds, so that next year's picks go by their slot.
  for (const [round, value] of [[1, 350], [2, 200], [3, 150], [4, 120]]) {
    assets.push({ id: `2027 R${round}`, name: `2027 round ${round}`, position: "PICK", team: null, age: null, rookie: false });
    rows.push(marketRow(`2027 R${round}`, value, 4));
  }
  rows.sort((a, b) => b.value - a.value);
  const inner = fixture.sleeperRoute;
  return {
    ...fixture, players, seasonStats,
    league: { ...fixture.league, roster_positions: slots, settings: { ...fixture.league.settings, type, draft_rounds: 1, playoff_teams: 2 } },
    rosters: [1, 2, 3, 4].map(id => ({ roster_id: id, owner_id: id === 1 ? "200" : `o${id}`, players: ids[id], starters: ids[id].slice(0, 5), reserve: [], taxi: [],
      settings: { wins: 8 - id, losses: 4 + id, ties: 0, fpts: 1200 - id, ppts: 1400 - id } })),
    sleeperRoute: path => /^\/v1\/league\/100\/(traded_picks|drafts)$/.test(path) ? []
      : path === "/v1/league/100/users" ? [{ user_id: "o2", display_name: "VeteranManagerWithALongName" }, { user_id: "o3", display_name: "Third" }]
      : inner(path),
    market: { schemaVersion: 1, generatedAt: Date.parse(fixedDate) / 1000 - 3600, leagueCount: 5, assets, periods: [{ days: 28, spotCost: 100, tradeCount: 900, previousCount: null, rows }] }
  };
}

async function openOutlook(page, fixture, serveValues) {
  const diagnostics = await prepare(page, fixture);
  await page.route("**/player_market_values.json", serveValues || (route =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture.market) })));
  await loadRecommendationDashboard(page, fixture.getNFLWeek?.());
  await page.locator("#portfolioSection > summary").click();
  await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
  return { diagnostics, outlook: page.locator("#portfolio-detail-100 .team-outlook") };
}

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TEAM-OUTLOOK.1 my score, positions, picks and the league table at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics, outlook } = await openOutlook(page, outlookFixture());
    // The best lineup and the most value; fewer points a game than the second team.
    await expect(outlook.locator(".outlook-head .outlook-label")).toHaveText("Contending");
    await expect(outlook.locator(".outlook-head .outlook-place")).toHaveText("1st of 4");
    await expect(outlook.locator(".outlook-head")).toHaveAttribute("aria-label", /^Score \d+ of 100, Contending, 1st of 4$/);
    const mine = outlook.locator(":scope > .outlook-parts > li");
    await expect(mine.locator(".outlook-part-name")).toHaveText(["Lineup", "Value", "Depth", "Prime*"]);
    await expect(mine.last()).toHaveAttribute("aria-label", /^Prime: \d(st|nd|rd|th) of 4, \d+ out of 100$/);
    await expect(outlook.locator(".outlook-footnote")).toHaveText(/^\* Prime: how much of the lineup is at a good age .* 50 is an average team in this league\. For a position, 100 is/);
    await expect(mine.locator(".outlook-part-rank").nth(0)).toHaveText("1st");
    await expect(mine.locator(".outlook-part-rank").nth(1)).toHaveText("1st");
    await expect(mine.first()).toHaveAttribute("aria-label", /^Lineup: 1st of 4, \d+ out of 100$/);
    // Every bar ends with its number.
    for (const value of await mine.locator(".outlook-part-score").allTextContents()) expect(value).toMatch(/^\d+$/);
    await expect(mine.locator(".outlook-part-score")).toHaveCount(4);
    await expect(outlook.locator(":scope > .outlook-positions > li")).toHaveText([/^QB\d+1st$/, /^RB\d+1st\d+ healthy$/, /^WR\d+1st$/, /^TE\d+1st$/, "Picks4th"]);
    const facts = outlook.locator(":scope > .outlook-facts");
    await expect(facts.locator("dt").first()).toHaveText("Injuries");
    await expect(facts.locator("dd").first()).toHaveText(/^Hurt Runner \(IR\) lowers RB from \d+ to \d+\.$/);
    await expect(facts).toContainText(/In prime\d of 5 now, \d in 2027, \d in 2028/);
    await expect(facts.locator("dd").last()).toHaveText("Under 3 games: Valuable Rookie");

    // A position opens every team at that position, by keyboard too.
    const panel = outlook.locator(":scope > .outlook-league-panel"), quarterbacks = outlook.locator(":scope > .outlook-positions button").first();
    await expect(panel).toBeEmpty();
    await quarterbacks.focus();
    await page.keyboard.press("Enter");
    await expect(quarterbacks).toHaveAttribute("aria-expanded", "true");
    await expect(quarterbacks).toBeFocused();
    await expect(panel.locator(".outlook-note")).toHaveText("Points per game at QB. The score counts the players in bold.");
    await expect(panel.locator(".outlook-team-name")).toHaveText([/^You · \d+$/, /^VeteranManagerWithALongName · \d+$/, /^Third · \d+$/, /^Team 4 · \d+$/]);
    // TEAM-OUTLOOK.3: this season's record and place for every team, in the Portfolio colors.
    await expect(panel.locator(".inline-league-record")).toHaveText(["7-5 · 1st", "6-6 · 2nd", "5-7 · 3rd", "4-8 · 4th"]);
    await expect(panel.locator(".inline-league-record").first()).toHaveClass(/portfolio-rank-elite/);
    await expect(panel.locator(".inline-league-record").last()).toHaveClass(/portfolio-rank-strong/);
    await expect(panel.locator(".outlook-mine-box")).toHaveCount(1);
    const mineRow = panel.locator("li.is-mine");
    await expect(mineRow.locator(".counts")).toHaveText(["Team1 Player0 12.0", "Team1 Player4 12.0"]);
    await expect(mineRow.locator("p")).toContainText("Spare Quarterback 11.0");
    await outlook.locator(":scope > .outlook-positions button").nth(1).click();
    await expect(panel.locator("li.is-mine p")).toContainText("Hurt Runner 50.0 out");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await outlook.locator(":scope > .outlook-positions button").last().click();
    await expect(panel.locator(".outlook-team-name").first()).toHaveText("Team 4");
    await expect(panel.locator(".outlook-note")).toContainText("Next year's slots are estimates.");
    await expect(panel.locator("li").first()).toContainText(/2027: 1\.01–1\.03 \d+ \+2 more$/);
    // The open list survives a refresh, and a second tap closes it.
    await page.evaluate(() => renderPortfolioStandings(selectedLeagues()));
    await expect(panel.locator("li")).toHaveCount(4);
    await outlook.locator(":scope > .outlook-positions button").last().click();
    await expect(panel).toBeEmpty();

    // The table is closed at first, and works by keyboard.
    const table = outlook.locator(".outlook-table"), rows = table.locator(".outlook-team");
    await expect(rows.first()).toBeHidden();
    await table.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(rows).toHaveCount(4);
    await expect(rows.first()).toContainText("You");
    await expect(rows.locator(".outlook-team-who")).toHaveText([/^You\(7-5\)$/, /\(6-6\)$|\(5-7\)$/, /\(\d-\d\)$/, /\(\d-\d\)$/]);
    expect(await rows.locator(".inline-league-record").evaluateAll(cells => cells.every(cell => cell.scrollWidth <= cell.clientWidth + 1 && cell.getBoundingClientRect().right <= cell.closest("button").getBoundingClientRect().right))).toBe(true);
    // My row stands out, and its columns stay in line with the others.
    const box = table.locator(".outlook-teams > .outlook-mine-box");
    await expect(box).toHaveCount(1);
    expect(await box.evaluate(el => getComputedStyle(el).borderTopStyle)).toBe("solid");
    const left = await rows.locator(".outlook-team-rank").evaluateAll(cells => cells.map(cell => Math.round(cell.getBoundingClientRect().left)));
    expect(new Set(left).size).toBe(1);
    const veteran = table.getByRole("button", { name: /VeteranManagerWithALongName, record 6-6, 2nd place, score \d+/ });
    await veteran.focus();
    await page.keyboard.press("Enter");
    await expect(veteran).toHaveAttribute("aria-expanded", "true");
    await expect(veteran).toBeFocused();
    await expect(table.locator(".outlook-team-detail")).toHaveCount(1);
    await expect(table.locator(".outlook-team-detail .outlook-part-rank").first()).toHaveText("2nd");
    // A manager without a known name is a team number. Last place has the best picks.
    const last = table.getByRole("button", { name: /: Team 4, record 4-8, 4th place, score/ });
    await last.click();
    await expect(table.locator(".outlook-team-detail .outlook-position").last()).toHaveText("Picks1st");
    await veteran.click();
    expect((await rows.first().boundingBox()).height).toBeGreaterThanOrEqual(44);

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await outlook.locator(".outlook-position").evaluateAll(cells => cells.every(cell => cell.scrollWidth <= cell.clientWidth))).toBe(true);

    // The open table and team survive a dashboard refresh.
    await page.evaluate(() => renderPortfolioStandings(selectedLeagues()));
    await expect(page.locator("#portfolio-detail-100 .outlook-team-detail")).toBeVisible();
    await page.locator("#portfolio-detail-100").getByRole("button", { name: /VeteranManagerWithALongName/ }).click();
    await expect(page.locator("#portfolio-detail-100 .outlook-team-detail")).toHaveCount(0);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("TEAM-OUTLOOK.1 closed league rows show the score, loaded only once the list is open", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const fixture = outlookFixture(), inner = fixture.sleeperRoute, asked = [];
  fixture.sleeperRoute = path => { if (/traded_picks$/.test(path)) asked.push(path); return inner(path); };
  let values = 0;
  const diagnostics = await prepare(page, fixture);
  await page.route("**/player_market_values.json", route => {
    values++;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture.market) });
  });
  await loadRecommendationDashboard(page);
  expect(asked).toEqual([]);
  await page.locator("#portfolioSection > summary").click();
  const row = page.locator('#portfolioStandings [data-portfolio-league="100"]'), score = row.locator(".outlook-row-score");
  await expect(page.locator("#portfolioStandings .portfolio-standing-header").last()).toHaveText("Score");
  await expect(score).toHaveText(/^\d+$/);
  await expect(row).toHaveAttribute("aria-label", /, Team Outlook score \d+, Contending$/);
  const shown = await score.textContent();
  // The same score as inside, from the same single request.
  await row.click();
  await expect(page.locator("#portfolio-detail-100 .outlook-score")).toHaveText(shown);
  await page.evaluate(() => renderPortfolioStandings(selectedLeagues()));
  await expect(score).toHaveText(shown);
  await expect(row).toHaveAttribute("aria-label", /^(?!.*score.*score).*Team Outlook score \d+, Contending$/);
  expect([asked.length, values]).toEqual([1, 1]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await row.evaluate(node => node.lastElementChild.getBoundingClientRect().right <= node.getBoundingClientRect().right + 1)).toBe(true);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("PORTFOLIO-SORT.1 lists title races, Dynasty by score, then finished leagues, and no Chopped ones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const diagnostics = await prepare(page);
  await loadDashboard(page, base);
  await page.locator("#tabbtn-teams").click();
  await page.locator("#portfolioSection > summary").click();
  const order = () => page.locator("#portfolioStandings [data-portfolio-league]").evaluateAll(rows => rows.map(row => row.dataset.portfolioLeague));
  await page.evaluate(() => {
    const roster = (id, wins, extra = {}) => ({ roster_id: id, owner_id: id === 1 ? "200" : `o${id}`, players: ["123"], starters: ["123"],
      settings: { wins, losses: 10 - wins, ties: 0, fpts: 1000 + wins, ppts: 1200, ...extra } });
    // Place 1, 2 or 3 of 3.
    const make = (id, type, place, status, score, mine = {}) => {
      const rosters = [roster(1, 5, mine), roster(2, place > 1 ? 9 : 1), roster(3, place > 2 ? 8 : 2)];
      return { league: { league_id: id, name: `League ${id}`, status: "in_season", settings: { type } }, rosters, myRoster: rosters[0], empty: false, failed: false, status, score };
    };
    const alive = { status: "championship", titleAlive: true };
    window.outlooksReady = false;
    playoffStatus = item => item.status;
    fillOutlookScores = async () => {};
    teamOutlook = item => !window.outlooksReady ? { status: "loading" }
      : { status: "ready", outlook: item.score == null ? null : { scored: true, teams: [{ rosterId: 1, score: item.score, rank: 2, label: "contending" }] } };
    leagueData = [
      make("201", 2, 1, { status: "eliminated", titleAlive: false }, 47),
      make("202", 2, 3, alive, 84),
      make("203", 2, 2, alive, null),
      make("204", 2, 2, alive, 9),
      make("301", 0, 1, { status: "championship", titleAlive: false, place: 3 }),
      make("302", 1, 3, { status: "bye", titleAlive: true }),
      make("303", 0, 2, alive),
      make("304", 0, 3, { status: "unknown", titleAlive: false }),
      make("305", 0, 2, { status: "consolation", titleAlive: false }),
      make("401", 3, 1, null, null, { eliminated: 4 }),
      make("402", 3, 1, null)
    ];
    renderPortfolioStandings(leagueData);
  });
  const top = ["303", "302", "304"], bottom = ["301", "305"];
  // By place while a score is missing.
  expect(await order()).toEqual([...top, "201", "203", "204", "202", ...bottom]);

  // Then once by score. The open, focused league keeps its panel, its focus and its spot.
  const row = page.locator('[data-portfolio-league="202"]');
  await row.click();
  await expect(page.locator("#portfolio-detail-202")).toBeVisible();
  const before = await row.evaluate(node => { node.scrollIntoView({ block: "center" }); return node.getBoundingClientRect().top; });
  await page.evaluate(() => { window.outlooksReady = true; reorderPortfolioDynasties(); });
  expect(await order()).toEqual([...top, "202", "201", "204", "203", ...bottom]);
  await expect(row).toBeFocused();
  expect(await row.evaluate(node => node.nextElementSibling.id)).toBe("portfolio-detail-202");
  expect(Math.abs(await row.evaluate(node => node.getBoundingClientRect().top) - before)).toBeLessThan(2);

  // A redraw keeps the order. The score is a bare number, the ranks stay chips.
  await row.click();
  await page.evaluate(() => renderPortfolioStandings(leagueData));
  expect(await order()).toEqual([...top, "202", "201", "204", "203", ...bottom]);
  const score = row.locator(".outlook-row-score");
  await expect(score.locator(".outlook-row-number")).toHaveText("84");
  await expect(score.locator(".portfolio-rank-chip")).toHaveCount(0);
  expect(await score.locator(".outlook-row-number").evaluate(node => getComputedStyle(node).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  await expect(row.locator(".portfolio-rank-chip")).toHaveCount(3);

  // During the season every Redraft and Keeper league is sorted by place.
  await page.evaluate(() => { for (const item of leagueData) item.status = { status: "regular", titleAlive: false }; renderPortfolioStandings(leagueData); });
  expect((await order()).slice(0, 5)).toEqual(["301", "303", "305", "302", "304"]);
  // CHOPPED.1: alive ones first, then the others by place.
  await page.evaluate(() => SCCNav.openSection("choppedSection"));
  expect(await page.locator("#choppedBody [data-chopped-league]").evaluateAll(rows => rows.map(row => row.dataset.choppedLeague))).toEqual(["402", "401"]);
  expect(diagnostics.errors).toEqual([]);
});

test("TEAM-OUTLOOK.1 waits for late market values and never shows a partial score", async ({ page }) => {
  const fixture = outlookFixture();
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const { diagnostics, outlook } = await openOutlook(page, fixture, async route => {
    await held;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture.market) });
  });
  await expect(outlook).toContainText("Loading Team Outlook…");
  await expect(outlook.locator(".outlook-part")).toHaveCount(0);
  release();
  await expect(outlook.locator(".outlook-score")).toBeVisible();
  expect(diagnostics.errors).toEqual([]);
});

// My first quarterback is out. Weeks he played: hurtFor finished weeks missed.
function hurtQuarterback(hurtFor) {
  const fixture = outlookFixture();
  fixture.players["100"].injury_status = "Out";
  fixture.getNFLWeek = () => 10;
  const asked = [];
  fixture.weekStats = week => {
    asked.push(week);
    if (hurtFor === null) return null;
    return Object.keys(fixture.players).filter(id => id !== "100" || 9 - week >= hurtFor)
      .map(id => ({ player_id: id, team: "DAL", stats: { gp: 1 } }));
  };
  return { fixture, asked };
}

test("TEAM-OUTLOOK.2 a quarterback counts for less the longer he is out, and unknown weeks count as one", async ({ browser }) => {
  const scores = {};
  await Promise.all([1, 5, null].map(async missed => {
    const context = await browser.newContext(), page = await context.newPage(), { fixture, asked } = hurtQuarterback(missed);
    const { diagnostics, outlook } = await openOutlook(page, fixture);
    const box = outlook.locator(":scope > .outlook-positions button").first();
    await expect(box).toHaveAttribute("aria-label", /^QB: \d+ out of 100, \d(st|nd|rd|th) of 4/);
    scores[missed] = await page.evaluate(() => {
      const team = teamOutlook(leagueData[0]).outlook.teams.find(row => row.rosterId === 1);
      return { score: team.groups.QB.score, healthy: team.groups.QB.healthy, share: team.players.find(player => player.id === "100").share };
    });
    // Five finished weeks, each asked for once, whatever is redrawn.
    await page.evaluate(() => renderPortfolioStandings(selectedLeagues()));
    if (missed !== null) expect([...asked].sort()).toEqual([5, 6, 7, 8, 9]);
    if (missed !== null) expect(diagnostics.errors).toEqual([]);
    await context.close();
  }));
  expect([scores[1].share, scores[5].share, scores.null.share]).toEqual([.4, .1, .4]);
  expect(scores[1].score).toBeGreaterThan(scores[5].score);
  expect(scores[1].healthy).toBeGreaterThan(scores[1].score);
  expect(scores.null).toEqual(scores[1]);
});

test("TEAM-OUTLOOK.2 age ratings move on a year at a time, also into next season's outlook", async ({ page }) => {
  const fixture = outlookFixture();
  fixture.players["102"].age = 28;
  fixture.players["101"].age = 25;
  fixture.players["103"].age = null;
  const { outlook } = await openOutlook(page, fixture);
  await expect(outlook.locator(".outlook-facts").first()).toContainText("In prime4 of 4 now, 2 in 2027, 2 in 2028");
  expect(await page.evaluate(() => {
    const ratings = (result, id) => result.outlook.teams.find(team => team.rosterId === 1).players.find(player => player.id === id).ratings;
    return [ratings(teamOutlook(leagueData[0]), "102"), ratings(nextTeamOutlook(leagueData[0]), "102"), ratings(teamOutlook(leagueData[0]), "101"), ratings(teamOutlook(leagueData[0]), "103"), ratings({ outlook: laterTeamOutlook(leagueData[0]) }, "102")];
  })).toEqual([[4, 3, 2, 2, 1], [3, 2, 2, 1], [4, 3, 2, 1, 1], null, [2, 2, 1]]);
});

for (const failing of ["values", "picks", "stats"]) {
  test(`TEAM-OUTLOOK.1 says it is unavailable when ${failing} cannot load`, async ({ page }) => {
    const fixture = outlookFixture(), inner = fixture.sleeperRoute;
    if (failing === "picks") fixture.sleeperRoute = path => path === "/v1/league/100/traded_picks" ? "FAIL" : inner(path);
    if (failing === "stats") fixture.seasonStats = [];
    const { outlook } = await openOutlook(page, fixture, failing === "values" ? route => route.fulfill({ status: 500, body: "" }) : undefined);
    await expect(outlook).toContainText("Team Outlook is unavailable right now.");
    await expect(outlook.locator(".outlook-score, .outlook-part, .outlook-table")).toHaveCount(0);
    // The roster below is not affected.
    await expect(page.locator("#portfolio-detail-100 .portfolio-player-list").first()).toBeVisible();
  });
}

test("TEAM-OUTLOOK.1 slot prices that cannot load leave picks at their round's price", async ({ page }) => {
  const fixture = outlookFixture();
  const diagnostics = await prepare(page, fixture);
  await page.route("**/rookie_draft_history.json", route => route.fulfill({ status: 503, body: "" }));
  await page.route("**/player_market_values.json", route =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture.market) }));
  await loadRecommendationDashboard(page);
  await page.locator("#portfolioSection > summary").click();
  await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
  const outlook = page.locator("#portfolio-detail-100 .team-outlook");
  await expect(outlook.locator(".outlook-score")).toBeVisible();
  // Every team has one 1st, all at the same price.
  await expect(outlook.locator(":scope > .outlook-positions > li").last()).toHaveText("Picks1st");
  expect(diagnostics.errors).toEqual([]);
});

test("TEAM-OUTLOOK.1 a league with one quarterback gets ranks but no score", async ({ page }) => {
  const { diagnostics, outlook } = await openOutlook(page, outlookFixture({ slots: ["QB", "RB", "WR", "TE", "BN"] }));
  await expect(outlook.locator(":scope > .outlook-parts .outlook-part-name")).toHaveText(["Lineup", "Depth"]);
  await expect(outlook).toContainText("No score here: market values come from superflex leagues");
  await expect(outlook.locator(".outlook-score, .outlook-team-score, .outlook-footnote")).toHaveCount(0);
  await outlook.locator(".outlook-table > summary").click();
  await expect(outlook.locator(".outlook-team")).toHaveCount(4);
  expect(diagnostics.errors).toEqual([]);
});

test("TEAM-OUTLOOK.1 redraft and Chopped leagues have no outlook", async ({ page }) => {
  const { diagnostics } = await openOutlook(page, outlookFixture({ type: 0 }));
  await expect(page.locator("#portfolio-detail-100 .portfolio-player-list").first()).toBeVisible();
  await expect(page.locator(".team-outlook, .outlook-row-score")).toHaveCount(0);
  await expect(page.locator("#portfolioStandings .portfolio-standing-header")).toHaveText(["League", "Place*", "PF", "Max"]);
  for (const type of [1, 3]) {
    expect(await page.evaluate(kind => {
      const host = document.createElement("div");
      appendTeamOutlook(host, { ...leagueData[0], league: { ...leagueData[0].league, settings: { type: kind } } });
      return host.childElementCount;
    }, type)).toBe(0);
  }
  expect(diagnostics.errors).toEqual([]);
});

// SEASON-FORECAST.1: a 4-team dynasty league with two playoff spots and a
// 6-week regular season. weeksDone of them are over; season 90 came before it.
function forecastFixture({ weeksDone = 3, posted = 6, type = 2, status = "in_season", projections = {}, pastRule = null, traded = [] } = {}) {
  const fixture = outlookFixture({ type }), teams = [1, 2, 3, 4], inner = fixture.sleeperRoute, asked = [];
  const file = count => Object.fromEntries([
    ...teams.flatMap(id => fixture.rosters[id - 1].players.map(player => [player, { gp: 17, rec: 17 * (18 - id * .4), pts_ppr: 200 }])),
    ...Array.from({ length: count }, (_, i) => [`x${i}`, { gp: 17, rec: 17, pts_ppr: 17 }])
  ]);
  const rows = (week, done) => week > posted && week > done ? [] : teams.map(id => {
    const list = fixture.rosters[id - 1].players, points = week <= done ? 104 - id * 2 + (id === 1 && week === 2 ? -60 : 0) : 0;
    return { roster_id: id, matchup_id: (week % 2 ? [1, 1, 2, 2] : [1, 2, 2, 1])[id - 1], players: list, starters: list.slice(0, 5), points,
      players_points: Object.fromEntries(list.map((player, i) => [player, i < 5 ? points / 5 : 0])) };
  });
  const settings = { ...fixture.league.settings, playoff_week_start: 7, start_week: 1, last_scored_leg: weeksDone };
  // Season 90: records 5, 4, 3, 0. With pastRule "points" team 4 got in by scoring.
  const ended = id => ({ roster_id: id, owner_id: id === 1 ? "200" : `o${id}`, players: fixture.rosters[id - 1].players,
    settings: { wins: [5, 4, 3, 0][id - 1], losses: [1, 2, 3, 6][id - 1], ties: 0, fpts: pastRule === "points" && id === 4 ? 900 : 800 - id * 50, ppts: 1000 - id } });
  const route = path => {
    if (/projections/.test(path)) return projections[path.split("/").pop()] ?? file(100);
    let match = path.match(/^\/v1\/league\/(100|90)\/matchups\/(\d+)$/);
    if (match) return rows(Number(match[2]), match[1] === "90" ? 6 : weeksDone);
    match = path.match(/^\/v1\/league\/90(\/\w+)?$/);
    if (match) return !match[1] ? { ...fixture.league, league_id: "90", season: "2025", status: "complete", previous_league_id: null, settings: { ...settings, last_scored_leg: 17 } }
      : match[1] === "/rosters" ? teams.map(ended) : [{ r: 1, m: 1, t1: 1, t2: pastRule === "points" ? 4 : 2, p: 1, w: 1, l: pastRule === "points" ? 4 : 2 }];
    if (path === "/v1/league/100/traded_picks") return traded;
    return inner(path);
  };
  return {
    ...fixture, asked, league: { ...fixture.league, status, settings },
    getNFLWeek: () => Math.max(1, weeksDone + 1),
    sleeperRoute: path => { if (/projections|matchups|league\/90/.test(path)) asked.push(path); return route(path); }
  };
}

async function openForecast(page, fixture) {
  const { diagnostics } = await openOutlook(page, fixture);
  return { diagnostics, forecast: page.locator("#portfolio-detail-100 .season-forecast") };
}

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`SEASON-FORECAST.1 chances, record, pick, chart and standings in season at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics, forecast } = await openForecast(page, forecastFixture({ traded: [{ season: "2027", round: 1, roster_id: 1, owner_id: 2 }, { season: "2027", round: 1, roster_id: 3, owner_id: 1 }] }));
    await expect(forecast.locator(".forecast-when")).toHaveText("after Week 3");
    await expect(forecast.locator(":scope > .outlook-head .forecast-main")).toHaveText(/^(over )?\d+%$/);
    await expect(forecast.locator(":scope > .outlook-head .outlook-place")).toHaveText(/^\d(st|nd|rd|th) of 4$/);
    await expect(forecast.locator(":scope > .forecast-fact")).toHaveText([/^Projected\d-\d, likely \d to \d wins$/, /^2027 1stabout 1\.0\d(, top 3: \d+%)?, traded to VeteranManagerWithALongName$/]);

    // The chart by keyboard and by tap; the standings follow the week.
    const chart = forecast.locator(":scope > .forecast-chart svg"), read = forecast.locator(":scope > .forecast-chart .value-read");
    const summary = forecast.locator(":scope > .outlook-table > summary"), rows = forecast.locator(".forecast-team");
    await expect(chart.locator("circle")).toHaveCount(4);
    await expect(forecast.locator(".forecast-swing")).toHaveText(/^[▲▼] Biggest swing: Week 2, (over )?\d+% to (under )?\d+%$/);
    await expect(summary).toHaveText("Projected standings");
    await expect(rows.first()).toBeHidden();
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(rows).toHaveCount(4);
    await expect(rows.first()).toHaveAttribute("aria-label", /^1st: .+, projected \d-\d, (over )?\d+% to make the playoffs$/);
    await chart.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(read).toHaveText(/^After Week 3: .+ to make the playoffs, projected \d-\d, \d(st|nd|rd|th)\.$/);
    await page.keyboard.press("ArrowLeft");
    await expect(summary).toHaveText("Week 2 projections");
    // A dashboard refresh keeps the week and the open table.
    await page.evaluate(() => renderPortfolioStandings(selectedLeagues()));
    await expect(read).toHaveText(/^After Week 2: /);
    await expect(rows.first()).toBeVisible();
    const box = await chart.boundingBox();
    await page.mouse.click(box.x + 36 / 328 * box.width, box.y + box.height / 2);
    await expect(read).toHaveText(/^Before Week 1: /);
    await expect(summary).toHaveText("Preseason projections");
    await expect(forecast.locator(".is-mine .outlook-team-name")).toHaveText("You");

    // A leaguemate has their own story, and my incoming pick says so.
    const third = forecast.getByRole("button", { name: /: Third, projected/ });
    await third.focus();
    await page.keyboard.press("Enter");
    await expect(third).toHaveAttribute("aria-expanded", "true");
    await expect(forecast.locator(".outlook-team-detail .forecast-fact").last()).toContainText("traded to you");
    await expect(forecast.locator(".outlook-team-detail svg")).toHaveAttribute("aria-label", /^Third: chance to make the playoffs/);
    expect((await third.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await rows.evaluateAll(list => list.every(row => row.lastElementChild.getBoundingClientRect().right <= row.getBoundingClientRect().right + 1))).toBe(true);
    await third.click();
    await expect(forecast.locator(".outlook-team-detail")).toHaveCount(0);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("SEASON-FORECAST.1 starts before Week 1, without posted opponents or a rookie draft", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const fixture = forecastFixture({ weeksDone: 0, posted: 0, status: "pre_draft" });
  // No points per game yet, so Team Outlook itself can't start.
  fixture.seasonStats = [{ player_id: "100", stats: { pos_rank_ppr: 5, pts_ppr: 1, gp: 1, rec: 1 } }];
  const { diagnostics, forecast } = await openForecast(page, fixture);
  await expect(page.locator("#portfolio-detail-100 .team-outlook").first()).toContainText("Team Outlook needs at least");
  await expect(forecast.locator(".forecast-when")).toHaveText("before Week 1");
  await expect(forecast.locator(".forecast-main")).toHaveText(/^\d+%$/);
  await expect(forecast.locator("svg")).toHaveCount(0);
  await expect(forecast.locator(":scope > .outlook-note")).toHaveText([/opponent yet, so the forecast draws them at random/, /rookie draft is not done/]);
  expect(diagnostics.errors).toEqual([]);
});

test("SEASON-FORECAST.1 a finished season tells its story, with the league's own last-spot rule", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const fixture = forecastFixture({ weeksDone: 6, status: "complete", pastRule: "points" });
  fixture.rosters.forEach((roster, i) => { roster.settings = { ...roster.settings, wins: [4, 5, 3, 0][i], losses: [2, 1, 3, 6][i] }; });
  fixture.brackets = { winners: [{ r: 1, m: 1, t1: 2, t2: 1, p: 1, w: null, l: null }], losers: [] };
  const { diagnostics, forecast } = await openForecast(page, fixture);
  await expect(forecast.locator("h3")).toHaveText("Season story");
  await expect(forecast.locator(".forecast-when")).toHaveText("2026");
  await expect(forecast.locator(":scope > .outlook-head")).toContainText("4-2Made the playoffs");
  await expect(forecast.locator(":scope > .outlook-note").first()).toHaveText(/^Before Week 1: \d+% to make the playoffs, projected \d-\d, 1st\.$/);
  await expect(forecast).toContainText("this league gives its last playoff spot to the highest-scoring team not already in");
  await expect(forecast.locator(":scope > .forecast-fact")).toHaveCount(0);
  await expect(forecast.locator("svg circle")).toHaveCount(7);
  await forecast.locator("details > summary").click();
  await expect(forecast.locator("details > summary")).toHaveText("Final standings");
  await expect(forecast.locator(".forecast-team .outlook-team-score")).toHaveText(["In", "In", "Out", "Out"]);
  await forecast.locator("svg").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(forecast.locator(".value-read")).toHaveText(/^Finished 4-2, \d(st|nd)\. Made the playoffs\.$/);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("SEASON-FORECAST.1 without projections it keeps last season's story and says when the next starts", async ({ page }) => {
  const { diagnostics, forecast } = await openForecast(page, forecastFixture({ weeksDone: 0, posted: 0, status: "pre_draft", projections: { 2026: {} } }));
  await expect(forecast.locator("h3")).toHaveText("Season story");
  await expect(forecast.locator(".forecast-when")).toHaveText("2025");
  await expect(forecast.locator(":scope > .outlook-head")).toContainText("5-1Made the playoffs");
  await expect(forecast.locator(":scope > .outlook-note").last()).toHaveText("The 2026 forecast starts when Sleeper posts season projections.");
  expect(diagnostics.errors).toEqual([]);
});

for (const failing of ["projections", "matchups/2"]) {
  test(`SEASON-FORECAST.1 says it is unavailable when ${failing} cannot load, and tries again on the next opening`, async ({ page }) => {
    const fixture = forecastFixture(), inner = fixture.sleeperRoute;
    let broken = true;
    fixture.sleeperRoute = path => broken && path.includes(failing) ? "FAIL" : inner(path);
    const { forecast } = await openForecast(page, fixture);
    await expect(forecast).toContainText("Season forecast is unavailable right now.");
    await expect(forecast.locator(".forecast-main, svg, details")).toHaveCount(0);
    // Team Outlook above it is not affected.
    await expect(page.locator("#portfolio-detail-100 .outlook-score").first()).toBeVisible();
    broken = false;
    const row = page.locator('#portfolioStandings [data-portfolio-league="100"]');
    await row.click();
    await row.click();
    await expect(forecast.locator(":scope > .outlook-head .forecast-main")).toBeVisible();
  });
}

test("SEASON-FORECAST.1 asks for each file once, also after a dashboard refresh", async ({ page }) => {
  const fixture = forecastFixture();
  const { forecast } = await openForecast(page, fixture);
  await expect(forecast.locator("svg")).toBeVisible();
  await page.evaluate(() => renderPortfolioStandings(selectedLeagues()));
  await expect(forecast.locator("svg")).toBeVisible();
  const count = part => fixture.asked.filter(path => path.includes(part)).length;
  expect([count("projections"), count("league/100/matchups/1"), count("league/100/matchups/6")]).toEqual([1, 1, 1]);
});

test("SEASON-FORECAST.1 an old season that is gone does not stop the forecast", async ({ page }) => {
  const fixture = forecastFixture(), inner = fixture.sleeperRoute;
  fixture.sleeperRoute = path => path.startsWith("/v1/league/90") ? "FAIL" : inner(path);
  const { diagnostics, forecast } = await openForecast(page, fixture);
  await expect(forecast.locator("svg")).toBeVisible();
  await expect(forecast).not.toContainText("last playoff spot");
  expect(diagnostics.errors).toEqual([]);
});

test("SEASON-FORECAST.1 redraft leagues have no forecast", async ({ page }) => {
  const fixture = forecastFixture({ type: 0 });
  const { forecast } = await openForecast(page, fixture);
  await expect(page.locator("#portfolio-detail-100 .portfolio-player-list").first()).toBeVisible();
  await expect(forecast).toHaveCount(0);
  expect(fixture.asked.filter(path => /projections|matchups\/[16]$/.test(path))).toEqual([]);
});

// TRADE-PARTNERS.1: I win now with a prime receiver to spare; team 4 is last and
// has a receiver of 29 who still scores. Real values are 100 above points.
function partnersFixture({ settings = {}, ...options } = {}) {
  const fixture = outlookFixture(options), row = id => fixture.market.periods[0].rows.find(entry => entry.id === id);
  const set = (id, value, average, age) => {
    row(id).value = value;
    fixture.players[id].age = age;
    fixture.seasonStats.find(stat => stat.player_id === id).stats.rec = average * 10;
  };
  set("100", 900, 24, 25); set("104", 850, 22, 25); set("102", 420, 13, 24); set("101", 300, 9, 27);
  set("402", 410, 17, 29);
  fixture.market.periods[0].rows.sort((a, b) => b.value - a.value);
  fixture.league = { ...fixture.league, scoring_settings: { ...fixture.league.scoring_settings, bonus_rec_te: .5 }, settings: { ...fixture.league.settings, playoff_week_start: 15, trade_deadline: 99, ...settings } };
  return fixture;
}

async function openPartners(page, fixture, loadLeagues = loadRecommendationDashboard) {
  const diagnostics = await prepare(page, fixture);
  await page.route("**/player_market_values.json", route =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture.market) }));
  await loadLeagues(page);
  await openTradeDesk(page);
  const section = page.locator("#tradeSuggestionsSection");
  await section.locator("summary").first().focus();
  await page.keyboard.press("Enter");
  return { diagnostics, section, league: section.locator('[data-suggest-league="100"]') };
}

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TRADE-DESK.1 the trade tools are rows of one section, one open at a time, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics, section } = await openPartners(page, partnersFixture());
    const desk = page.locator("#tradeDeskSection"), tools = desk.locator(".trade-desk-tools > details"), portfolio = page.locator("#portfolioSection");
    const isOpen = (target, open) => expect(target).toHaveJSProperty("open", open);
    await expect(section.locator(".suggest-league")).toHaveCount(1);
    // Rows a thumb can hit, and only open ones have a turned arrow.
    expect((await tools.filter({ visible: true }).locator("> summary").evaluateAll(all => all.map(row => row.getBoundingClientRect().height))).every(height => height >= 44 && height < 76)).toBe(true);
    await expect(tools.filter({ visible: true })).toHaveCount(4);
    const turned = id => page.locator(`#${id} > summary .section-chevron`).evaluate(el => { el.style.transition = "none"; return getComputedStyle(el).transform; });
    expect(await turned("sellNowSection")).toBe("none");
    expect(await turned("tradeSuggestionsSection")).not.toBe("none");
    // The open tool keeps its header in view, not the desk's as well.
    await expect(section.locator("> summary")).toHaveCSS("position", "sticky");
    await expect(desk.locator("> summary")).toHaveCSS("position", "static");
    // Only an open tool has its own ?: in a closed row a tap in the middle would hit it.
    await expect(section.locator("> summary .section-help-link")).toBeVisible();
    for (const id of ["sellNowSection", "buyNowSection", "tradeRecordSection"]) await expect(page.locator(`#${id} > summary .section-help-link`)).toBeHidden();
    await expect(desk.locator("> summary .section-help-link")).toHaveAttribute("href", "help/trades.html");
    await page.locator("#buyNowSection > summary").click();
    await isOpen(page.locator("#buyNowSection"), true);
    await isOpen(section, false);
    await isOpen(desk, true);
    await page.locator("#buyNowSection").getByRole("button", { name: "Close Buy Now" }).click();
    await isOpen(page.locator("#buyNowSection"), false);
    await expect(page.locator("#buyNowSection > summary")).toBeFocused();
    expect(await page.evaluate(() => [...document.querySelectorAll("#tradeDeskSection *")].every(item => item.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);
    // Another section closes the desk, and the tool inside ends its work.
    await section.locator("> summary").click();
    await isOpen(section, true);
    await portfolio.locator("> summary").click();
    await isOpen(desk, false);
    await isOpen(section, false);
    await expect(section.locator("#tradeSuggestionsBody")).toBeEmpty();
    await desk.locator("> summary").focus();
    await page.keyboard.press("Enter");
    await isOpen(portfolio, false);
    await expect(section.locator("> summary")).toBeVisible();
    await desk.getByRole("button", { name: "Close Trade Desk" }).click();
    await isOpen(desk, false);
    await expect(desk.locator("> summary")).toBeFocused();
    expect(diagnostics.errors).toEqual([]);
  });
}

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TRADE-DESK.2 the calculator is a row of Trade Desk, with a way back, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics } = await openPartners(page, partnersFixture()), desk = page.locator("#tradeDeskSection"), row = page.locator("#tradeCalculatorRow");
    await expect(row).toHaveAccessibleName("Trade Calculator Is it fair, and what does it do to both teams?");
    // Second, as wide and as tall as the other rows.
    expect(await page.evaluate(() => [...document.querySelector("#tradeDeskSection .trade-desk-tools").children].slice(0, 3).map(item => item.id))).toEqual(["tradeSuggestionsSection", "tradeCalculatorRow", "sellNowSection"]);
    const box = async target => (await target.boundingBox()), other = await box(page.locator("#sellNowSection > summary")), own = await box(row);
    expect(own.width).toBeCloseTo(other.width, 0);
    expect(own.height).toBeGreaterThanOrEqual(56);
    await row.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#tabbtn-players")).toHaveAttribute("aria-selected", "true");
    const back = page.locator("#tradeView").getByRole("button", { name: "‹ Back to Trade Desk" });
    await expect(back).toBeFocused();
    await expect(page.locator('[data-players-view="trade"]')).toHaveAttribute("aria-pressed", "true");
    await addToSide(page, 0, "Team1 Player1");
    await expect(back).toBeVisible();
    expect(await noSideways(page)).toBe(true);
    await back.click();
    await expect(page.locator("#tabbtn-teams")).toHaveAttribute("aria-selected", "true");
    await expect(desk).toHaveJSProperty("open", true);
    await expect(row).toBeFocused();
    await expect(row).toBeInViewport();
    // The trade is still there, and the other way in has no way back to the desk.
    await page.locator("#tabbtn-players").click();
    await expect(tradeSide(page, 0).locator(".trade-asset")).toHaveCount(1);
    await expect(back).toHaveCount(0);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

// A league trade in the calculator: my back and my 1st for team 2's.
async function openSeasonTrade(page, fixture) {
  const diagnostics = await prepare(page, fixture);
  await page.route("**/player_market_values.json", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture.market) }));
  await loadRecommendationDashboard(page, fixture.getNFLWeek?.());
  await openTradeDesk(page);
  await page.locator("#tradeCalculatorRow").click();
  await addToSide(page, 0, "Team1 Player1");
  await addToSide(page, 1, "Team2 Player1");
  return { diagnostics, box: page.locator(".trade-season") };
}
// {"2026 Playoffs": [mine, theirs], ...}, by the season each line stands under.
const seasonRows = box => box.locator("tbody tr:not(.trade-season-year)").evaluateAll(all => Object.fromEntries(all.map(row => [`${parseInt(row.parentElement.rows[0].textContent, 10)} ${row.cells[0].firstChild.textContent}`, [...row.cells].slice(1).map(cell => cell.textContent)])));
const NEXT_ROWS = ["2027 Score", "2027 Rank", "2027 2028 1st", "2028 Score", "2028 Rank"];

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TRADE-SEASON.1 what a trade does to both seasons, before and after, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const fixture = forecastFixture({ traded: [{ season: "2027", round: 1, roster_id: 3, owner_id: 1 }] }), { diagnostics, box } = await openSeasonTrade(page, fixture);
    const summary = box.locator("summary"), table = box.locator("table");
    await expect(summary).toHaveText("Season impact, both teamsPlayoff chance, record, place and next 1st");
    // Nothing is read or worked out before it opens.
    expect(fixture.asked.filter(path => /matchups|regular\/2026$/.test(path) && !/matchups\/4$/.test(path))).toEqual([]);
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(table).toBeVisible();
    await expect(box.locator("div > p").first()).toHaveText("The rest of the 2026 season, after Week 3, played 2,000 times with and without this trade.");
    await expect(table.locator("thead th")).toHaveCount(2);
    await expect(table.locator("thead th").first()).toHaveText("You");
    const rows = await seasonRows(box);
    expect(Object.keys(rows)).toEqual(["2026 Playoffs", "2026 Record", "2026 Place", "2026 2027 1st", ...NEXT_ROWS]);
    await expect(table.locator(".trade-season-year")).toHaveText(["2026 season", "2027 season", "2028 season"]);
    for (const cell of rows["2026 Playoffs"]) expect(cell).toMatch(/^([<>]?\d+% → [<>]?\d+%|[<>]?\d+% about the same)$/);
    for (const cell of rows["2026 Record"]) expect(cell).toMatch(/^\d-\d( → \d-\d| no change)$/);
    for (const cell of [...rows["2026 2027 1st"], ...rows["2027 2028 1st"]]) expect(cell).toMatch(/^1\.0\d( → 1\.0\d| no change)$/);
    // The numbers are those of the forecast itself, with the two players exchanged.
    const own = await page.evaluate(() => {
      const item = tradeLeague(), { season } = seasonForecasts.get(item), lists = season.rosterAt(3), change = (list, out, into) => list.filter(id => id !== out).concat(into);
      const after = SCCSeasonForecast.forecast(season, 3, { players: [change(lists[0], "101", "201"), change(lists[1], "201", "101"), lists[2], lists[3]] });
      return [SCCSeasonForecast.forecast(season, 3), after].map(at => at.teams.find(team => team.rosterId === 1).chance);
    });
    expect(rows["2026 Playoffs"][0]).toBe(await page.evaluate(([was, now]) => Math.abs(now - was) < .01 ? `${SCCSeasonForecast.percent(was, true)} about the same` : `${SCCSeasonForecast.percent(was, true)} → ${SCCSeasonForecast.percent(now, true)}`, own));
    expect(await noSideways(page)).toBe(true);
    expect(await box.evaluate(host => [...host.querySelectorAll("*")].filter(item => item.getBoundingClientRect().right > innerWidth || item.scrollWidth > item.clientWidth + 1 && item.clientWidth && getComputedStyle(item).display !== "inline").length)).toBe(0);
    expect((await summary.boundingBox()).height).toBeGreaterThanOrEqual(44);

    // Another piece: it stays open and follows, without asking Sleeper again.
    const asked = fixture.asked.length;
    await addToSide(page, 1, "2027 1st");
    await expect(box).toHaveJSProperty("open", true);
    await expect(table.locator("tr", { hasText: "2027 1st" }).locator("td").nth(1)).toContainText("goes to you");
    await addToSide(page, 0, "2028 1st");
    await expect(table.locator("tr", { hasText: "2028 1st" }).locator("td").first()).toContainText("goes to");
    await expect(summary).toBeVisible();
    expect(fixture.asked.length).toBe(asked);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

// The calculator redraws while it loads. A choice made in that instant goes to the list
// that was just replaced and is lost, so choose until it is kept.
async function chooseTeam(page, label, rosterId) {
  const select = page.getByLabel(label, { exact: true });
  await expect(async () => {
    await select.selectOption(String(rosterId));
    await expect(select).toHaveValue(String(rosterId), { timeout: 500 });
  }).toPass({ timeout: 15000 });
}

// A league trade between me and the team of this roster, one piece a side.
async function openAnswer(page, fixture, { rosterId = 4, send = "Team1 Player2", get = "Team4 Player0" } = {}) {
  const diagnostics = await prepare(page, fixture);
  await page.route("**/player_market_values.json", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture.market) }));
  await loadRecommendationDashboard(page);
  await openTradeDesk(page);
  await page.locator("#tradeCalculatorRow").click();
  await chooseTeam(page, "Team 2", String(rosterId));
  await addToSide(page, 0, send);
  await addToSide(page, 1, get);
  return { diagnostics, answer: page.locator(".trade-answer") };
}

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TRADE-ANSWER.1 an offer gets an answer, and a fair counter that can be used and undone, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics, answer } = await openAnswer(page, partnersFixture());
    await expect(answer.locator("h3")).toHaveText("Your answerCounter");
    await expect(answer.locator(".answer-checks li").first()).toHaveText(/^✗Price: \d+ points too little for you$/);
    await expect(answer.locator(".answer-checks li").nth(1)).toContainText("Win now (2026): you already have a quarterback for every spot, so Team4 Player0 would sit");
    await expect(answer).toContainText("They want Team1 Player2. Fair counters close to their offer:");
    // Counters take the place of "Even it out".
    await expect(page.locator(".trade-fixes")).toHaveCount(0);
    const counters = answer.locator(".answer-counters li"), use = counters.first().getByRole("button");
    await expect(counters.first().locator(".partner-pieces")).toHaveText([/^You getTeam4 Player2 \d+$/]);
    await expect(counters.first().locator("strong")).toHaveText("Team4 Player2");
    await expect(use).toHaveAccessibleName("Use: Team1 Player2 for Team4 Player2");
    expect((await use.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await noSideways(page)).toBe(true);
    expect(await answer.evaluate(host => [...host.querySelectorAll("*")].filter(item => item.getBoundingClientRect().right > innerWidth).length)).toBe(0);

    const asked = [];
    page.on("request", request => { if (/sleeper\.(app|com)/.test(request.url())) asked.push(request.url()); });
    await use.focus();
    await page.keyboard.press("Enter");
    await expect(answer.locator("h3")).toHaveText("Your counter");
    await expect(answer.locator(".answer-checks li").first()).toHaveText("✓Price: fair");
    await expect(answer.locator(".is-good")).not.toHaveCount(1);
    await expect(tradeSide(page, 1).locator(".trade-asset")).toHaveCount(1);
    await expect(tradeSide(page, 1)).toContainText("Team4 Player2");
    const back = answer.getByRole("button", { name: "‹ Back to the offer" });
    await expect(back).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(answer.locator("h3")).toHaveText("Your answerCounter");
    await expect(tradeSide(page, 1)).toContainText("Team4 Player0");
    await expect(use).toBeFocused();
    // Filled in by hand, the same trade is an offer.
    await tradeSide(page, 1).locator(".trade-remove").click();
    await expect(answer).toHaveCount(0);
    await addToSide(page, 1, "Team4 Player2");
    await expect(answer.locator("h3")).toHaveText("Your answerTake it");
    expect(asked).toEqual([]);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("TRADE-ANSWER.1 pass, a price worth taking, an injured player, and the same answer as Team 2", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { diagnostics, answer } = await openAnswer(page, partnersFixture(), { send: "Team1 Player3", get: "Team4 Player1" });
  await expect(answer.locator("h3")).toHaveText("Your answerPass");
  await expect(answer).toContainText("No fair counter within 2 changes helps your goal.");
  await expect(answer.getByRole("button")).toHaveCount(0);
  await tradeSide(page, 0).locator(".trade-remove").click();
  await addToSide(page, 0, "Hurt Runner");
  await tradeSide(page, 1).locator(".trade-remove").click();
  await addToSide(page, 1, "2027 1st");
  await expect(answer.locator("h3")).toHaveText("Your answerTake it");
  await expect(answer.locator(".answer-checks li").first()).toContainText("in your favor");
  await expect(answer).toContainText("Not for your goal, but you get much more value than you give");
  await expect(answer.locator(".answer-checks")).toContainText(/Hurt Runner: listed as \w+, counted as 0 points a week/);

  // My team as Team 2: the sides change places, the answer does not.
  await chooseTeam(page, "Team 1", "4");
  await addToSide(page, 0, "Team4 Player0");
  await addToSide(page, 1, "Team1 Player2");
  await expect(answer.locator("h3")).toHaveText("Your answerCounter");
  await answer.locator("[data-focus=answer-use-0]").click();
  await expect(tradeSide(page, 0)).toContainText("Team4 Player2");
  await expect(tradeSide(page, 1)).toContainText("Team1 Player2");

  // Two other teams: nobody to answer for, so the old way to even it out.
  await chooseTeam(page, "Team 2", "3");
  await addToSide(page, 0, "Team4 Player0");
  await addToSide(page, 1, "Team3 Player0");
  await expect(page.locator(".trade-verdict h3")).toContainText("toward");
  await expect(answer).toHaveCount(0);
  await expect(page.locator(".trade-fixes")).toHaveCount(1);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

test("TRADE-ANSWER.1 an idea of Trade Suggestions gets no answer until it is changed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { diagnostics, league } = await openPartners(page, partnersFixture()), answer = page.locator(".trade-answer");
  await league.locator(".suggest-toggle").click();
  await league.getByRole("button", { name: "Open in calculator" }).first().click();
  await expect(page.locator(".trade-verdict h3")).toHaveText("Fair trade");
  await expect(page.locator(".trade-season")).toBeVisible();
  await expect(answer).toHaveCount(0);
  const add = tradeSide(page, 1).locator(".trade-asset"), count = await add.count();
  await addToSide(page, 1, "2027 1st");
  await expect(add).toHaveCount(count + 1);
  await expect(answer.locator("h3")).toContainText("Your answer");
  await add.last().locator(".trade-remove").click();
  await expect(answer).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
});

test("TRADE-ANSWER.1 a league with one quarterback has no answer, but can still even it out", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const fixture = partnersFixture();
  fixture.league.roster_positions = fixture.league.roster_positions.filter(slot => slot !== "SUPER_FLEX");
  const { diagnostics, answer } = await openAnswer(page, fixture);
  await expect(page.locator(".trade-fixes")).toHaveCount(1);
  await expect(answer).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
});

test("TRADE-SEASON.1 after the regular season it is about the next one", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const fixture = forecastFixture({ weeksDone: 7 }), { diagnostics, box } = await openSeasonTrade(page, fixture);
  await expect(box.locator("summary")).toHaveText("Season impact, both teams2027 and 2028: score, rank and next 1st");
  await box.locator("summary").click();
  await expect(box.locator("div > p").first()).toHaveText("The 2026 regular season is over, so this is about 2027 and 2028.");
  const rows = await seasonRows(box);
  expect(Object.keys(rows)).toEqual(NEXT_ROWS);
  await expect(box.locator("tbody tr").last().locator("th")).toHaveText("Rankof 4");
  await expect(box.locator("tr", { hasText: "2028 1st" }).locator("th")).toHaveText("2028 1stestimate");
  await expect(box).toContainText("In past leagues such an estimate was 2 to 3 spots off on average.");
  // The same as Team Outlook for next season, without the trade.
  const found = await page.evaluate(() => {
    const item = tradeLeague(), next = nextTeamOutlook(item).outlook, later = laterTeamOutlook(item), one = at => at.teams.find(team => team.rosterId === 1);
    const aged = one(next).players.filter(player => player.points > 0).map(player => [SCCTeamOutlook.nextSeason(player.points, player.position, Number(player.age) > 0 ? Number(player.age) + 1 : null), one(later).players.find(same => same.id === player.id).points]);
    return { scores: [next, later].map(at => [1, 2].map(id => String(at.teams.find(team => team.rosterId === id).score))), aged, picks: [one(next).raw.picks, one(later).raw.picks] };
  });
  for (const [i, label] of ["2027 Score", "2028 Score"].entries()) expect(rows[label].map(cell => cell.split(" ")[0])).toEqual(found.scores[i]);
  // For 2028 players are one more year older, and picks keep their value.
  expect(found.aged.length).toBeGreaterThan(0);
  for (const [expected, points] of found.aged) expect(points).toBe(expected);
  expect(found.picks[1]).toBe(found.picks[0]);
  expect(fixture.asked.filter(path => /matchups\/[1-5]$/.test(path) || /regular\/2026$/.test(path) && /projections/.test(path))).toEqual([]);
  expect(diagnostics.errors).toEqual([]);
});

test("TRADE-SEASON.1 says why there is no playoff chance, and tries again after a failure", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const projections = { 2026: {} }, { box } = await openSeasonTrade(page, forecastFixture({ projections })), says = box.locator("div > p").first();
  await box.locator("summary").click();
  await expect(says).toHaveText("Playoff chances start when Sleeper posts 2026 projections.");
  expect(Object.keys(await seasonRows(box))).toEqual(NEXT_ROWS);
  await page.evaluate(() => { tradeSources.delete(tradeLeague()); seasonProjections.clear(); window.keptGetData = getData; getData = () => Promise.reject(new Error("offline")); tradePainted = null; renderTradeView(); });
  await expect(says).toHaveText("The season forecast is unavailable right now.");
  delete projections[2026];
  await page.evaluate(() => { getData = window.keptGetData; });
  await box.locator("summary").click();
  await box.locator("summary").click();
  await expect(says).toContainText("played 2,000 times");
  await expect(box.locator("tbody tr:not(.trade-season-year)")).toHaveCount(9);
});

test("TRADE-DESK.1 the desk opens as it was left, and a link to a tool opens it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { diagnostics, section, league } = await openPartners(page, partnersFixture()), desk = page.locator("#tradeDeskSection");
  await expect(league).toBeVisible();
  await page.reload();
  // Open again, with the tools listed and none of them open.
  await expect(desk).toHaveJSProperty("open", true);
  await expect(section).toHaveJSProperty("open", false);
  await loadRecommendationDashboard(page);
  await page.locator("#tabbtn-teams").click();
  await expect(section.locator("> summary")).toBeVisible();
  await desk.locator("> summary").click();
  await expect(desk).toHaveJSProperty("open", false);
  await page.reload();
  await expect(page.locator("#tradeSuggestionsSummary")).toBeAttached();
  await expect(desk).toHaveJSProperty("open", false);
  // From the calculator, with the desk closed.
  await loadRecommendationDashboard(page);
  await page.evaluate(() => openTradeSuggestions(leagueData[0]));
  await expect(desk).toHaveJSProperty("open", true);
  await expect(league.locator(".suggest-toggle")).toBeFocused();
  await expect(league.locator(".suggest-toggle")).toBeInViewport();
  expect(diagnostics.errors).toEqual([]);
});

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`PLAYER-CARD.4 a league row says what the teams want and opens the calculator, and back, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const fixture = partnersFixture(), { diagnostics } = await openPartners(page, fixture);
    await page.locator("#tabbtn-players").click();
    await page.locator('[data-players-view="market"]').click();
    await page.locator('.market-row[data-player-id="402"]').click();
    const card = page.locator("#playerCard"), row = card.locator(".card-leagues button.card-league");
    // Last of four, so building; his team's receivers and mine by rank.
    await expect(row.locator(".card-league-wants")).toHaveText(/^Build for 2027 · WRs\s\d(st|nd|rd|th),\syours\s\d(st|nd|rd|th)$/);
    await expect(card.locator(".card-trade-head span")).toHaveText("1 league open");
    await expect(card.locator(".card-more")).toHaveCount(0);
    expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(44);
    // Same price: receivers with him among them, best first; the others beside it, with one pick at most.
    const halves = card.locator(".card-peers > div");
    await expect(halves.locator("h4")).toHaveText(["Same price", "Other positions"]);
    await expect(halves.nth(0).locator(".card-peer-him .card-peer-name")).toContainText("T. Player2");
    for (const half of [0, 1]) {
      const values = (await halves.nth(half).locator(".card-peer b").allTextContents()).map(text => Number(text.replace(/,/g, "")));
      expect(values.length).toBeGreaterThan(1);
      expect(values).toEqual([...values].sort((x, y) => y - x));
    }
    expect((await halves.nth(1).locator(".card-peer-position").allTextContents()).filter(text => text === "Pick").length).toBeLessThanOrEqual(1);
    expect(await halves.nth(1).locator(".card-peer-position").allTextContents()).not.toContain("WR");
    expect(await page.evaluate(() => {
      const inside = document.querySelector(".trading-card-body").getBoundingClientRect();
      return [document.documentElement.scrollWidth <= innerWidth, [...document.querySelectorAll(".trading-card-body *")].every(item => item.getBoundingClientRect().right <= inside.right + 1)];
    })).toEqual([true, true]);

    // The calculator has the league, his manager and him on the side I get.
    await row.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator('[data-players-view="trade"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('#tradeView [data-trade-side="1"]')).toContainText("Team4 Player2");
    await expect(page.locator('#tradeView [data-trade-side="0"]')).not.toContainText("Player2");
    expect(await page.evaluate(() => [tradeState.leagueId, ...tradeState.teams])).toEqual(["100", 1, 4]);
    const back = page.locator('#tradeView [data-focus="trade-suggestions"]');
    await expect(back).toHaveText("‹ Back to Team4 Player2");
    await expect(back).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator('[data-players-view="market"]')).toHaveAttribute("aria-pressed", "true");
    await expect(row).toBeFocused();

    // My own player goes on the side I send. A goal I choose on Teams shows here.
    await page.locator('.market-row[data-player-id="102"]').click();
    const mine = card.locator(".card-mine button.card-league"), wants = mine.locator(".card-league-wants");
    await expect(wants).toHaveText(/^Win in 2026 · your\sWRs\s\d(st|nd|rd|th)$/);
    await page.evaluate(() => { saveChoice(TRADE_GOALS_KEY, JSON.stringify({ "100": "build" })); playersPainted = null; renderPlayers(); });
    await expect(wants).toHaveText(/^Build for 2027 · /);
    await mine.click();
    await expect(page.locator('#tradeView [data-trade-side="0"]')).toContainText("Team1 Player2");
    expect(diagnostics.errors).toEqual([]);
  });
}

test("PLAYER-CARD.4 a league whose picks do not load keeps its row and its way to the calculator", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = partnersFixture(), inner = fixture.sleeperRoute;
  fixture.sleeperRoute = path => /\/(traded_picks|drafts)$/.test(path) ? "FAIL" : inner(path);
  await openPartners(page, fixture);
  await page.locator("#tabbtn-players").click();
  await page.locator('[data-players-view="market"]').click();
  await page.locator('.market-row[data-player-id="402"]').click();
  const row = page.locator("#playerCard .card-leagues button.card-league");
  await expect(row.locator(".card-league-wants")).toHaveText("Dynasty");
  await row.click();
  await expect(page.locator('#tradeView [data-trade-side="1"]')).toContainText("Team4 Player2");
});

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TRADE-PARTNERS.1 leagues with a goal and a count, and an idea in the calculator and back at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics, section, league } = await openPartners(page, partnersFixture());
    // First in the Trade Desk; the closed row already has the goal and the count.
    expect(await page.evaluate(() => document.querySelector(".trade-desk-tools > .dashboard-section").id)).toBe("tradeSuggestionsSection");
    const toggle = league.locator(".suggest-toggle");
    await expect(toggle).toContainText("Contending · Goal: Win now (2026)");
    await expect(league.locator(".suggest-count strong")).toHaveText(/^[1-9]\d*$/);
    const count = Number(await league.locator(".suggest-count strong").textContent());
    await expect(section.locator("#tradeSuggestionsSummary")).toHaveText(new RegExp(`^${count} fair trades? in 1 league$`));
    await expect(league.locator(".partner")).toHaveCount(0);
    expect((await toggle.boundingBox()).height).toBeGreaterThanOrEqual(44);

    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toBeFocused();
    await expect(league.locator(".partner-idea")).toHaveCount(count);
    const goal = name => league.locator(".partner-goals").getByRole("button", { name, exact: true });
    // Every goal names its season, and the chosen one says what it means.
    await expect(league.locator(".partner-goals button")).toHaveText(["Win now · 2026", "Build · 2027", "Both · 2026 + 2027"]);
    await expect(goal("Win now · 2026")).toHaveAttribute("aria-pressed", "true");
    await expect(league.locator(".partner-meaning")).toHaveText("Win now means a better lineup for 2026. It may cost picks and young players, so value for 2027 and later.");
    await expect(league).toContainText("Win now (2026) is chosen because your team is Contending.");
    // My Team Outlook comes before the goal: the score line and four bars.
    await expect(league.locator(".suggest-outlook .outlook-label")).toHaveText("Contending");
    await expect(league.locator(".suggest-outlook .outlook-part-name")).toHaveText(["Lineup", "Value", "Depth", "Prime*"]);
    await expect(league.locator(".suggest-outlook .outlook-facts")).toContainText(/In prime\d of \d now, \d in 2027, \d in 2028/);
    expect(await league.locator(".suggest-body").evaluate(body => body.firstElementChild.className)).toBe("suggest-outlook");
    const team4 = league.locator(".partner").filter({ has: page.locator("h4", { hasText: /^Team 4$/ }) });
    // How good they are: score, label, place and record, also in words.
    await expect(team4.locator(".trade-team")).toHaveText(/^\d+(Rebuilding|On the rise)\dth of 4 · 4-8$/);
    await expect(team4.locator(".trade-team")).toHaveAttribute("aria-label", /^Team Outlook score \d+ of 100, .+, 4th of 4, record 4-8$/);
    await expect(league.locator(".suggest-outlook .outlook-place")).toHaveText("1st of 4 · 7-5");
    // Depth starts from the bar in my Team Outlook.
    const depth = await league.locator(".suggest-outlook .outlook-part").filter({ hasText: "Depth" }).textContent();
    const mineNow = Number(depth.match(/(\d+)$/)[1]);
    for (const line of await league.locator(".trade-depth").all()) await expect(line).toHaveText(new RegExp(`^Depth: you ${mineNow}(, no change| → \\d+ \\(\\d.+\\)), they \\d+(, no change| → \\d+ \\(\\d.+\\))$`));
    const idea = team4.locator(".partner-idea").filter({ hasText: "Team4 Player2" });
    await expect(idea.locator(".partner-effect").first()).toHaveText(/^You: \+\d+\.\d points a week, [+−]?\d+ future value$/);
    await expect(idea.locator(".partner-effect").nth(1)).toHaveText(/^They: /);
    expect(await noSideways(page)).toBe(true);

    // The calculator agrees: a fair trade with the same change to my lineup.
    if (!await idea.isVisible()) await team4.locator(".partner-more > summary").click();
    const gain = (await idea.locator(".partner-effect").first().textContent()).match(/\+\d+\.\d/)[0];
    const open = idea.getByRole("button", { name: /^Open in calculator: .+ for .*Team4 Player2/ });
    expect((await open.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await open.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#tabbtn-players")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(".trade-verdict h3")).toHaveText("Fair trade");
    await expect(page.getByLabel("Team 2")).toHaveValue("4");
    await expect(tradeSide(page, 1)).toContainText("Team4 Player2");
    await page.locator(".trade-impact summary").click();
    await expect(page.locator(".trade-impact-team").first()).toContainText(`(${gain})`);
    expect(await noSideways(page)).toBe(true);

    // Back lands on the same idea.
    await page.getByRole("button", { name: "Back to Trade Suggestions" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#tabbtn-teams")).toHaveAttribute("aria-selected", "true");
    await expect(open).toBeFocused();
    await expect(open).toBeInViewport();

    // Another goal is saved for this league and keeps the focus.
    await goal("Build · 2027").focus();
    await page.keyboard.press("Enter");
    await expect(goal("Build · 2027")).toHaveAttribute("aria-pressed", "true");
    await expect(goal("Build · 2027")).toBeFocused();
    await expect(toggle).toContainText("Goal: Build (2027)");
    await expect(league).toContainText("You chose Build (2027). We suggest Win now (2026) because your team is Contending.");
    await expect(league.locator(".partner-meaning")).toHaveText("Build means picks and players in their prime, for 2027 and later. It may cost points in 2026.");
    await expect(league).not.toContainText("Looking for trades");
    await page.evaluate(() => renderTradeSuggestions());
    await expect(goal("Build · 2027")).toBeFocused();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("scc_trade_goals_v1")))).toEqual({ 100: "build" });
    await goal("Win now · 2026").click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("scc_trade_goals_v1")))).toEqual({});
    await expect(league.locator(".suggest-count strong")).toHaveText(String(count));
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("TRADE-PARTNERS.1 a passed deadline turns suggestions and the calculator to next season; the calculator links here", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const { league } = await openPartners(page, partnersFixture({ settings: { trade_deadline: 11 } }));
  await expect(league.locator(".suggest-toggle")).toContainText("Goal: Win now (2027) · Trading closed");
  await expect(league.locator(".suggest-count strong")).toHaveText(/^[1-9]/);
  await league.locator(".suggest-toggle").click();
  await expect(league.locator(".suggest-outlook h3")).toHaveText("2027 Outlook");
  await expect(league.locator(".suggest-outlook .outlook-facts")).toContainText(/In prime\d of \d in 2027, \d in 2028, \d in 2029/);
  await expect(league).toContainText("These trades are for 2027: this league can't trade any more this season.");
  await expect(league.getByRole("button", { name: "Win now · 2027", exact: true })).toHaveAttribute("aria-pressed", "true");
  const effects = await league.locator(".partner-idea").first().locator(".partner-effect").allTextContents();
  expect(effects[0]).toMatch(/^You: \+\d+\.\d points a week in 2027, /);
  // Places for next season, the record of the last one played.
  await expect(league.locator(".partner .trade-team").first()).toHaveText(/\d(st|nd|rd|th) of 4 for 2027 · \d-\d in 2026$/);
  expect(effects[1]).toMatch(/^They: .* points a week in 2027, /);
  expect(await noSideways(page)).toBe(true);
  await league.locator(".partner-idea button").first().click();
  await page.locator(".trade-impact summary").click();
  await expect(page.locator(".trade-impact-team h4").first()).toHaveText("My team, 2027");
  await expect(page.locator(".trade-impact-team").first()).toContainText(`(${effects[0].match(/\+\d+\.\d/)[0]})`);
  await expect(page.locator(".trade-impact")).toContainText("2027 is for a team that can't trade any more this season");
  await expect(page.locator(".trade-impact")).not.toContainText("Best lineup by 2026");
  await page.getByRole("button", { name: "Back to Trade Suggestions" }).click();
  await league.locator(".suggest-toggle").click();
  await page.evaluate(() => { tradeSuggestions.from = null; tradePainted = null; });
  await page.locator("#tabbtn-players").click();
  await page.locator('[data-players-view="trade"]').click();
  await page.getByRole("button", { name: "See Trade Suggestions for this league" }).click();
  await expect(league.locator(".suggest-toggle")).toBeFocused();
  await expect(league.locator(".partner").first()).toBeVisible();
});

test("TRADE-PARTNERS.1 each team goes by this season while it can still win the title", async ({ page }) => {
  await openPartners(page, partnersFixture());
  const seasons = await page.evaluate(() => {
    const [item] = leagueData, ids = item.rosters.map(roster => Number(roster.roster_id)), all = {};
    const look = (name, week, changes = {}) => {
      currentNFLWeek = week;
      const season = tradeSeason({ ...item, ...changes });
      all[name] = ids.map(id => `${id}${season.racing(id) ? " title race" : season.next(id) ? " next" : ""}`);
    };
    const settings = { ...item.league.settings, playoff_teams: 4, playoff_week_start: 15 };
    const league = { ...item.league, settings };
    // 4 beat 1 and 2 beat 3; the final is next.
    const winners = [{ r: 1, m: 1, t1: 1, t2: 4, w: 4, l: 1 }, { r: 1, m: 2, t1: 2, t2: 3, w: 2, l: 3 },
      { r: 2, m: 3, t1: 4, t2: 2, t1_from: { w: 1 }, t2_from: { w: 2 }, p: 1 }, { r: 2, m: 4, t1: 1, t2: 3, t1_from: { l: 1 }, t2_from: { l: 2 }, p: 3 }];
    look("regular season", 13, { league });
    look("final week", 16, { league, playoff: { winners, losers: [] } });
    look("bracket failed", 16, { league, playoff: { error: true } });
    look("deadline passed", 13, { league: { ...league, settings: { ...settings, trade_deadline: 11 } } });
    look("season complete", 18, { league: { ...league, status: "complete" }, playoff: { winners, losers: [] } });
    return all;
  });
  expect(seasons).toEqual({
    "regular season": ["1", "2", "3", "4"], "final week": ["1 next", "2 title race", "3 next", "4 title race"],
    "bracket failed": ["1", "2", "3", "4"], "deadline passed": ["1 next", "2 next", "3 next", "4 next"],
    "season complete": ["1 next", "2 next", "3 next", "4 next"]
  });
});

test("TRADE-PARTNERS.1 no suggestions without superflex, and it says why", async ({ page }) => {
  const { league } = await openPartners(page, partnersFixture({ slots: ["QB", "RB", "WR", "TE", "FLEX", "BN"] }));
  await expect(league.locator(".suggest-count strong")).toHaveText("–");
  await league.locator(".suggest-toggle").click();
  await expect(league).toContainText("market values come from superflex leagues");
  await expect(league.locator(".partner")).toHaveCount(0);
});

for (const failing of ["stats", "picks"]) {
  test(`TRADE-PARTNERS.1 says it is unavailable when ${failing} cannot load`, async ({ page }) => {
    const fixture = partnersFixture(), inner = fixture.sleeperRoute;
    if (failing === "picks") fixture.sleeperRoute = path => path === "/v1/league/100/traded_picks" ? "FAIL" : inner(path);
    if (failing === "stats") fixture.seasonStats = [];
    const { league } = await openPartners(page, fixture);
    await expect(league.locator(".suggest-count strong")).toHaveText("–");
    await league.locator(".suggest-toggle").click();
    await expect(league).toContainText("Trade suggestions are unavailable right now.");
    await expect(league.locator(".partner")).toHaveCount(0);
  });
}

// TRADE-TARGETS.1: the league of partnersFixture. My running back is 27 and
// fading; team 4's receiver is 29 and still scores.
async function openTargets(page, id, { goal, trades = [], fixture = partnersFixture(), files } = {}) {
  if (goal) await page.addInitScript(choice => localStorage.setItem("scc_trade_goals_v1", JSON.stringify({ 100: choice })), goal);
  const diagnostics = await prepare(page, fixture);
  await page.route("**/player_market_values.json", route =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture.market) }));
  if (files) await serveInjuryFiles(page, files);
  const served = { trades, requests: 0 };
  await page.route("**/player_market_trades.json", route => {
    served.requests += 1;
    return served.trades ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ schemaVersion: 1, generatedAt: 1, names: {}, trades: served.trades }) }) : route.abort();
  });
  await loadRecommendationDashboard(page);
  await openTradeDesk(page);
  const section = page.locator(`#${id}Section`);
  await section.locator("summary").first().focus();
  await page.keyboard.press("Enter");
  await expect(section.locator(`#${id}Body`)).not.toContainText("Looking through");
  return { diagnostics, section, served, row: key => section.locator(`[data-target="${key}"]`) };
}
const targetDay = Date.parse(fixedDate) / 1000 - 86400;

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TRADE-TARGETS.1 Buy Now: who to go after, recent trades, the calculator and back at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const trades = [[targetDay, ["402", "101"], ["104"]], [targetDay - 86400, ["102"], ["402"]], [targetDay - 172800, ["100"], ["104"]]];
    const { diagnostics, section, served, row } = await openTargets(page, "buyNow", { trades });
    await expect(section.locator("#buyNowSummary")).toHaveText(/^\d+ players?, [1-9]\d* with a fair trade$/);
    await expect(section.locator(".target-heading")).toHaveText(["For your win now teams (2026)"]);
    const him = row("win:402"), toggle = him.locator(".suggest-toggle");
    await expect(toggle).toContainText("Team4 Player2");
    await expect(toggle).toContainText("WR · 29 · value");
    await expect(toggle).toContainText(/Scoring WR\d\..*prime/);
    await expect(toggle.locator(".suggest-count")).toHaveText("1of 1 league");
    expect((await toggle.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(served.requests).toBe(0);

    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toBeFocused();
    // Alone for one piece compares best, although it is older.
    await expect(him.locator(".target-trade")).toHaveCount(2);
    await expect(him.locator(".target-trade").first()).toContainText(/Team4 Player2 \d+ for Team1 Player2 \d+/);
    expect(served.requests).toBe(1);
    await expect(him.locator(".target-idea h5").first()).toHaveText("Team 4");
    await expect(him.locator(".target-league .partner-idea").first()).toContainText("Team4 Player2");
    expect(await noSideways(page)).toBe(true);

    const open = him.locator(".target-league").getByRole("button", { name: /^Open in calculator: .+ for .*Team4 Player2/ }).first();
    const name = await open.getAttribute("aria-label");
    await open.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".trade-verdict h3")).toHaveText("Fair trade");
    await expect(tradeSide(page, 1)).toContainText("Team4 Player2");
    await page.getByRole("button", { name: "Back to Buy Now" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#tabbtn-teams")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(":focus")).toHaveAttribute("aria-label", name);
    await expect(page.locator(":focus")).toBeInViewport();

    expect(diagnostics.unexpectedRequests).toEqual([]);

    // His card on Players has all of them; it loads his earlier seasons.
    await him.getByRole("button", { name: "All trades of Team4 Player2" }).click();
    await expect(page.locator("#tabbtn-players")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('#playersList [data-player-id="402"]')).toHaveAttribute("aria-expanded", "true");
    expect(diagnostics.errors).toEqual([]);
  });
}

test("TRADE-TARGETS.1 Sell Now lists fading starters of a building team, and follows its goal", async ({ page }) => {
  const { diagnostics, section, row } = await openTargets(page, "sellNow", { goal: "build" });
  await expect(row("sell:101").locator(".suggest-toggle")).toContainText("Team1 Player1");
  // In his prime, so he stays.
  await expect(row("sell:102")).toHaveCount(0);
  await row("sell:101").locator(".suggest-toggle").click();
  await expect(row("sell:101")).toContainText("None in the last 8 weeks.");
  // The other goal empties it, and says why.
  await page.locator("#tradeSuggestionsSection > summary").click();
  const league = page.locator('[data-suggest-league="100"]');
  await league.locator(".suggest-toggle").click();
  await league.getByRole("button", { name: /^Win now · 20/ }).click();
  await page.locator("#sellNowSection > summary").click();
  // Only the back on injured reserve is left, whose points a win now team misses.
  await expect(section.locator("[data-target]")).toHaveCount(1);
  await expect(row("replace:151")).toContainText("Hurt Runner");
  expect(diagnostics.errors).toEqual([]);
});

test("TRADE-TARGETS.1 a building team is shown 1sts, and a closed league says so", async ({ page }) => {
  const { section, row } = await openTargets(page, "buyNow", { goal: "build", fixture: partnersFixture({ settings: { trade_deadline: 11 } }) });
  await expect(section.locator(".target-heading")).toHaveText(["For your building teams (2028 and later)"]);
  await row("build:2027 1st").locator(".suggest-toggle").click();
  await expect(row("build:2027 1st")).toContainText("Future value that costs you nothing in the standings.");
  await expect(row("build:2027 1st")).toContainText("Trading closed.");
});

test("TRADE-TARGETS.1 recent trades that fail can be tried again", async ({ page }) => {
  const { row, served } = await openTargets(page, "buyNow", { trades: null });
  const him = row("win:402");
  await him.locator(".suggest-toggle").click();
  await expect(him).toContainText("The trades did not load.");
  await expect(him.locator(".target-idea").first()).toBeVisible();
  served.trades = [[targetDay, ["402"], ["104"]]];
  await him.getByRole("button", { name: "Try again" }).click();
  await expect(him.locator(".target-trade")).toHaveCount(1);
});

test("TRADE-TARGETS.1 says why there is nothing: no superflex, or no data", async ({ page }) => {
  const { section } = await openTargets(page, "buyNow", { fixture: partnersFixture({ slots: ["QB", "RB", "WR", "TE", "FLEX", "BN"] }) });
  await expect(section).toContainText("This needs a superflex league");
});

for (const failing of ["stats", "picks"]) {
  test(`TRADE-TARGETS.1 is unavailable when ${failing} cannot load`, async ({ page }) => {
    const fixture = partnersFixture(), inner = fixture.sleeperRoute;
    if (failing === "picks") fixture.sleeperRoute = path => path === "/v1/league/100/traded_picks" ? "FAIL" : inner(path);
    if (failing === "stats") fixture.seasonStats = [];
    const { section } = await openTargets(page, "buyNow", { fixture });
    await expect(section).toContainText("Buy Now is unavailable right now.");
  });
}

// INJURY-TRADES.1: partnersFixture in Week 13, with players on injured reserve. letters: the
// finished weeks of each, all healthy when left out. prices: his value on saved days.
function injuryFixture(hurt, options) {
  const fixture = partnersFixture(options);
  for (const [id, { status = "IR", value, average, age }] of Object.entries(hurt)) {
    fixture.players[id].injury_status = status;
    if (age) fixture.players[id].age = age;
    if (value) fixture.market.periods[0].rows.find(row => row.id === id).value = value;
    if (average) fixture.seasonStats.find(stat => stat.player_id === id).stats.rec = average * 10;
  }
  fixture.market.periods[0].rows.sort((a, b) => b.value - a.value);
  return fixture;
}
// Team 2 wins now with these two, also without its receiver.
const STRONG = { 200: { status: null, value: 900, average: 26 }, 204: { status: null, value: 800, average: 24 } };
async function serveInjuryFiles(page, { letters = {}, prices = {} } = {}) {
  await page.route("**/player_week_status.json", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
    schemaVersion: 1, season: 2026, through: 12, squad: [], players: { 102: "A".repeat(12), 202: "A".repeat(12), 402: "A".repeat(12), ...letters } }) }));
  await page.route("**/player_value_history.jsonl", route => route.fulfill({ status: 200, contentType: "application/octet-stream",
    body: Object.entries(prices).map(([date, values]) => JSON.stringify({ date, values })).join("\n") }));
}

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`INJURY-TRADES.1 Buy Now: a building team finds players on IR who keep their prime at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const files = { prices: { "2026-11-22": { 202: 510 }, "2026-11-29": { 202: 430 } } };
    const { diagnostics, section, row } = await openTargets(page, "buyNow", { goal: "build", files, fixture: injuryFixture({ 202: { value: 410, average: 20, age: 23 }, ...STRONG }) });
    await expect(section.locator(".target-heading").first()).toHaveText("Long injuries, still in their prime (building teams, 2027 and later)");
    const him = row("hurt:202"), toggle = him.locator(".suggest-toggle");
    // Listed once, and before everybody else.
    await expect(row("build:202")).toHaveCount(0);
    expect(await section.locator("[data-target]").first().getAttribute("data-target")).toBe("hurt:202");
    await expect(toggle.locator(".injury-new")).toHaveText("New");
    // The price of the day before his last game, in the points shown everywhere.
    const before = await page.evaluate(() => Math.round(marketPoints(510)));
    await expect(toggle.locator("small").first()).toHaveText(`Just went on IR: out at least 4 games. Value before: ${before}.`);
    await expect(toggle).toHaveAttribute("aria-label", `Team2 Player2, new on IR, Just went on IR: out at least 4 games. Value before: ${before}. Fair trades in 1 of 1 league`);
    await expect(section.locator("#buyNowNews")).toHaveText("1 new on IR");
    expect((await toggle.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await toggle.focus();
    await page.keyboard.press("Enter");
    // My healthy receiver for him at about the same value: no gain in value, and it is offered.
    const idea = him.locator(".partner-idea").filter({ hasText: "Team1 Player2" }).first();
    await expect(idea.locator(".partner-hurt")).toHaveText("IR");
    await expect(idea).toContainText("Team2 Player2 is out for long, but in his prime in 2027: a team that builds takes him for about equal value.");
    await expect(idea.locator(".partner-effect").first()).toHaveText(/^You: −\d+\.\d points a week, [+−]?\d+ future value$/);
    await expect(him.locator(".target-idea").first()).toContainText("Scoring less now also helps your own 2027 1st.");
    expect(await noSideways(page)).toBe(true);
    // The calculator agrees: fair, and right for a team that builds.
    await idea.getByRole("button", { name: /^Open in calculator: / }).click();
    await expect(page.locator(".trade-verdict h3")).toHaveText("Fair trade");
    await page.evaluate(() => { tradeState.idea = null; tradePainted = null; renderPlayers(); });
    await expect(page.locator(".trade-answer")).toContainText("Take it");
    await expect(page.locator(".trade-answer")).toContainText("listed as IR, counted as 0 points a week. In his prime in 2027, so a team that builds takes him for about equal value");
    expect(await noSideways(page)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

for (const [width, theme] of [[320, "dark"], [1280, "light"]]) {
  test(`INJURY-TRADES.1 a starter goes on IR: Today says so, and Sell Now replaces his points at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const fixture = injuryFixture({ 102: {} }), diagnostics = await prepare(page, fixture);
    await serveInjuryFiles(page);
    await page.route("**/player_market_values.json", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture.market) }));
    await loadRecommendationDashboard(page);
    const line = page.locator(".today-shortcut").first();
    await expect(line).toContainText("Replace an injured starter");
    await expect(line).toContainText("New on IR: Team1 Player2 in 1 league");
    expect((await line.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await line.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#tradeDeskNews")).toHaveText("New on IR: Team1 Player2 in 1 league");
    const section = page.locator("#sellNowSection"), him = section.locator('[data-target="replace:102"]');
    await expect(section).toHaveJSProperty("open", true);
    await expect(section.locator("#sellNowNews")).toHaveText("1 new on IR");
    await expect(section.locator(".target-heading").first()).toHaveText("Your injured starters (win now teams, 2026)");
    await expect(him.locator(".injury-new")).toBeVisible();
    await him.locator(".suggest-toggle").click();
    // My team and theirs, with what the trade does to both benches.
    await expect(him.locator(".target-league > .trade-team")).toHaveText(/^You\d+Contending1st of 4 · 7-5$/);
    await expect(him.locator(".target-idea .trade-team").first()).toHaveText(/^\d+Rebuilding\d(rd|th) of 4 · 4-8$/);
    await expect(him.locator(".trade-depth").first()).toHaveText(/^Depth: you \d+(, no change| → \d+ \(.+\)), they \d+(, no change| → \d+ \(.+\))$/);
    const points = await him.locator(".target-league > .partner-note").first().textContent();
    expect(points).toMatch(/^Your lineup scores \d+\.\d points a week less without him\.$/);
    // The team that builds takes him, and its older receiver helps me now.
    const idea = him.locator(".partner-idea").first();
    await expect(idea).toContainText("Team1 Player2");
    await expect(idea).toContainText("Team4 Player2");
    await expect(idea.locator(".partner-effect").first()).toHaveText(/^You: \+\d+\.\d points a week/);
    // He is 25 and a running back: no piece to build with, so he is listed without trades and is no news.
    await section.locator('[data-target="replace:151"] .suggest-toggle').click();
    await section.locator('[data-target="replace:151"] .partner-more > summary').click();
    await expect(section.locator('[data-target="replace:151"]')).toContainText("He is no piece to build with: too old or too little value.");
    expect(await noSideways(page)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("TRADE-DEPTH.1 the depth after a trade is that of the teams as they would be", async ({ page }) => {
  const { diagnostics, league } = await openPartners(page, partnersFixture());
  await league.locator(".suggest-toggle").click();
  await expect(league.locator(".trade-depth").first()).toContainText("they");
  const found = await page.evaluate(() => {
    const [item] = leagueData, { partners } = tradeSuggestion(item), { team, ideas: [idea] } = partners[0], { outlook } = teamOutlook(item);
    // The same league with both rosters already changed, rated from scratch.
    const swap = (list, out, into) => list.filter(id => !out.some(piece => piece.id === id)).concat(into.filter(piece => piece.position !== "PICK").map(piece => piece.id));
    const rosters = item.rosters.map(roster => Number(roster.roster_id) === 1 ? { ...roster, players: swap(roster.players, idea.sends, idea.gets) }
      : Number(roster.roster_id) === team.rosterId ? { ...roster, players: swap(roster.players, idea.gets, idea.sends) } : roster);
    const { outlook: after } = teamOutlook({ ...item, rosters }), depth = (teams, id) => Math.round(teams.find(row => row.rosterId === id).parts.depth);
    return { shown: tradeDepths(item, team.rosterId, idea, [false, false]).map(({ before, after: then }) => [before.score, then.score]),
      real: [1, team.rosterId].map(id => [depth(outlook.teams, id), depth(after.teams, id)]), picks: [...idea.sends, ...idea.gets].some(piece => piece.position === "PICK") };
  });
  expect(found.picks).toBe(false);
  expect(found.shown).toEqual(found.real);
  // Before a team's first game there is no record to show.
  expect(await page.evaluate(() => {
    const [item] = leagueData, rosters = item.rosters.map(roster => ({ ...roster, settings: { ...roster.settings, wins: 0, losses: 0, ties: 0 } }));
    return [tradeRecord(item, 1), tradeRecord(item, 1, true), tradeRecord({ ...item, rosters, myRoster: rosters[0] }, 1)];
  })).toEqual(["7-5", "7-5 in 2026", ""]);
  expect(diagnostics.errors).toEqual([]);
});

test("INJURY-TRADES.1 a player who goes on IR while the page is open is found within the hour, without a reload", async ({ page }) => {
  const fixture = partnersFixture(), diagnostics = await prepare(page, fixture);
  let asked = 0;
  page.on("request", request => { if (new URL(request.url()).pathname === "/v1/players/nfl") asked++; });
  await serveInjuryFiles(page);
  await page.route("**/player_market_values.json", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture.market) }));
  await loadRecommendationDashboard(page);
  const line = page.locator(".today-shortcut", { hasText: "Replace an injured starter" }), back = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const later = minutes => page.clock.setFixedTime(new Date(Date.parse(fixedDate) + minutes * 60000));
  expect(asked).toBe(1);
  fixture.players["102"].injury_status = "IR";
  // Not before an hour has passed: the directory is a large file.
  await later(59);
  await back();
  await expect(line).toHaveCount(0);
  expect(asked).toBe(1);
  await later(61);
  await back();
  await expect(line).toContainText("New on IR: Team1 Player2 in 1 league");
  expect(asked).toBe(2);
  // Nothing changed an hour later: nothing is drawn again.
  const drawn = await page.evaluate(() => { const before = playerDatabase; window.sameDirectory = () => before === playerDatabase; return sameDirectory(); });
  expect(drawn).toBe(true);
  await later(125);
  await back();
  await expect.poll(() => asked).toBe(3);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => sameDirectory())).toBe(true);
  expect(diagnostics.errors).toEqual([]);
});

test("INJURY-TRADES.1 is silent when nothing can come of it: old news, a building team, a closed league, a short injury", async ({ page }) => {
  const fixture = injuryFixture({ 102: {} }), diagnostics = await prepare(page, fixture);
  await serveInjuryFiles(page, { letters: { 102: "AAAAAAAAAIII" } });
  await page.route("**/player_market_values.json", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture.market) }));
  await loadRecommendationDashboard(page);
  await openTradeDesk(page);
  await page.locator("#sellNowSection > summary").click();
  const him = page.locator('[data-target="replace:102"]');
  // Three games on injured reserve: still listed, no news any more.
  await expect(him).toContainText("On IR since Week 10: out at least 1 more game.");
  await expect(him.locator(".injury-new")).toHaveCount(0);
  for (const id of ["tradeDeskNews", "sellNowNews", "buyNowNews"]) await expect(page.locator(`#${id}`)).toBeHidden();
  const listed = changes => page.evaluate(async given => {
    const [item] = leagueData;
    if (given.goal) localStorage.setItem("scc_trade_goals_v1", JSON.stringify({ 100: given.goal }));
    else localStorage.removeItem("scc_trade_goals_v1");
    item.league = { ...item.league, settings: { ...item.league.settings, trade_deadline: given.deadline || 99 } };
    playerDatabase = { ...playerDatabase, 102: { ...playerDatabase[102], injury_status: given.status || "IR" } };
    injuryWeeks.file.players[102] = given.letters || "A".repeat(12);
    await findTargets(item);
    const known = tradeSuggestion(item, false);
    return leagueTargets(item, known).found.filter(target => target.id === "102").map(target => `${target.kind}${target.fresh ? " new" : ""}`);
  }, changes);
  expect(await listed({})).toEqual(["replace new"]);
  expect(await listed({ goal: "build" })).toEqual([]);
  expect(await listed({ deadline: 11 })).toEqual([]);
  // Listed as out, and he played last week.
  expect(await listed({ status: "Out" })).toEqual([]);
  expect(diagnostics.errors).toEqual([]);
});

test("HELP-QUICK-START.1 Start here opens the guide inside the app, and its coin rests after the first time", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const diagnostics = await prepare(page);
  await page.goto(base);
  const above = () => page.evaluate(() => Boolean(document.getElementById("startHere").compareDocumentPosition(document.getElementById("todaySummary")) & Node.DOCUMENT_POSITION_FOLLOWING));
  expect(await above()).toBe(true);
  const link = page.locator("#startHere"), turning = () => link.locator(".start-coin").evaluate(coin => getComputedStyle(coin).animationName);
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "help/index.html");
  expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await turning()).toBe("start-coin");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await turning()).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await link.focus();
  await page.keyboard.press("Enter");
  const guide = page.frameLocator(".help-sheet iframe");
  await expect(guide.locator("h1")).toHaveText("Quick start");
  await expect(guide.locator(".guide-app-link")).toBeHidden();
  // The guide's own links stay inside, and Escape closes it from in there too.
  await guide.getByRole("link", { name: /Make a trade/ }).click();
  await expect(guide.locator("h1")).toHaveText("Make a trade");
  await guide.getByRole("link", { name: "‹ Quick start" }).focus();
  await page.keyboard.press("Escape");
  await expect(page.locator(".help-sheet")).toBeHidden();
  expect(page.context().pages()).toHaveLength(1);
  expect(await turning()).toBe("none");
  // Next time it is out of the way, still there, and still.
  expect(await above()).toBe(true);
  await page.reload();
  await expect(link).toBeVisible();
  expect(await above()).toBe(false);
  expect(await turning()).toBe("none");
  expect(diagnostics.errors).toEqual([]);
});

test("HELP-QUICK-START.1 every ? in the app and every link and picture in the guides leads somewhere", async ({ page }) => {
  const fs = require("node:fs"), path = require("node:path");
  const files = fs.readdirSync(path.join(__dirname, "help")).filter(name => name.endsWith(".html"));
  const read = name => fs.readFileSync(path.join(__dirname, "help", name), "utf8");
  const exists = (name, id) => files.includes(name) && (!id || new RegExp(`id="${id}"`).test(read(name)));
  const links = [...fs.readFileSync(path.join(__dirname, "index.html"), "utf8").matchAll(/href="help\/([a-z-]+\.html)(?:#([a-z-]+))?"/g)];
  expect(links.length).toBeGreaterThan(10);
  expect(links.filter(([, name, id]) => !exists(name, id)).map(([href]) => href)).toEqual([]);
  const reference = fs.readFileSync(path.join(__dirname, "HELP_REFERENCE.md"), "utf8");
  for (const name of ["index.html", "lineups.html", "games.html", "trades.html", "trade-record.html", "teams.html", "players.html", "leagues.html"]) {
    const html = read(name);
    for (const [href, file, id] of html.matchAll(/href="([a-z-]+\.html)?(?:#([a-z-]+))?"/g)) if (file || id) expect(exists(file || name, id), `${name}: ${href}`).toBe(true);
    for (const [, id] of html.matchAll(/HELP_REFERENCE\.md#([a-z-]+)/g)) expect(reference).toContain(`<a id="${id}"></a>`);
    for (const [tag] of html.matchAll(/<img [^>]+>/g)) expect(tag).toMatch(/ alt="[^"]{10,}"/);
    // Short enough to be read.
    expect(html.replace(/<head>[\s\S]*<\/head>|<[^>]+>/g, " ").trim().split(/\s+/).length).toBeLessThan(600);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(new URL(`help/${name}`, base).href);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    expect(await page.evaluate(async () => { const images = [...document.images]; for (const image of images) { image.loading = "eager"; await image.decode(); } return images.every(image => image.naturalWidth > 0); })).toBe(true);
  }
});

test("HELP-QUICK-START.1 every ? opens a quick card without leaving the page", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const diagnostics = await prepare(page);
  await page.goto(base);
  await page.locator("#tabbtn-lineups").click();
  const sheet = page.locator(".help-sheet"), section = page.locator("#suggestionsSection"), help = section.locator(".section-help-link").first();
  await help.click();
  await expect(sheet.locator("h2")).toHaveText("Lineup Suggestions");
  await expect(sheet.locator("h2")).toBeFocused();
  await expect(sheet.locator("ol li")).toHaveCount(3);
  await expect(sheet).toHaveAttribute("aria-labelledby", "helpSheetTitle");
  expect(await sheet.locator("img").evaluate(image => image.decode().then(() => image.naturalWidth > 0))).toBe(true);
  expect(await sheet.evaluate(box => box.scrollWidth <= box.clientWidth && box.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
  // The section under the ? did not open, and the page is still the app.
  expect(await section.evaluate(box => box.open)).toBe(false);
  await sheet.getByRole("button", { name: "Show me more" }).click();
  await expect(page.frameLocator(".help-sheet iframe").locator("h1")).toHaveText("Set my lineups");
  await sheet.getByRole("button", { name: "‹ Back" }).click();
  await sheet.getByRole("button", { name: "Got it" }).click();
  await expect(sheet).toBeHidden();
  // Outside the card closes it too.
  await help.click();
  await expect(sheet.locator("ol li")).toHaveCount(3);
  await page.mouse.click(160, 8);
  await expect(sheet).toBeHidden();
  // Every other ?, one right after the other.
  const seen = await page.evaluate(async () => {
    const titles = [];
    for (const link of document.querySelectorAll('.section-help-link[href*="#"]')) {
      link.click();
      const box = document.querySelector(".help-sheet");
      for (let i = 0; i < 200 && !box.querySelector("ol, .grade-rules"); i += 1) await new Promise(done => setTimeout(done, 20));
      titles.push([box.querySelectorAll("ol li, .grade-rules tbody tr").length, Boolean(box.querySelector(".help-sheet-lead"))]);
      box.close();
    }
    return titles;
  });
  expect(seen.length).toBeGreaterThan(14);
  expect(seen.every(([steps, lead]) => steps >= 2 && steps <= 4 && lead)).toBe(true);
  // Escape closes the card, not the Filters underneath it.
  await page.locator("#filterPill").click();
  await page.locator("#filtersHeading .section-help-link").click();
  await expect(sheet.locator("h2")).toHaveText("Filters");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page.locator("#filterSheet")).toBeVisible();
  expect(page.url()).toBe(new URL(base).href);
  expect(page.context().pages()).toHaveLength(1);
  expect(diagnostics.errors).toEqual([]);
});

test("HELP-QUICK-START.1 a card that cannot load says so and can be tried again", async ({ page }) => {
  await prepare(page);
  await page.goto(base);
  let fail = true;
  await page.route("**/help/trades.html", route => fail ? route.fulfill({ status: 503, body: "" }) : route.fallback());
  await openTradeDesk(page);
  await page.locator("#sellNowSection > summary").click();
  await page.locator("#sellNowSection .section-help-link").click();
  const sheet = page.locator(".help-sheet");
  await expect(sheet).toContainText("This help did not load.");
  fail = false;
  await sheet.getByRole("button", { name: "Try again" }).click();
  await expect(sheet.locator("h2")).toHaveText("Sell Now");
});

test("HELP-QUICK-START.1 old guide addresses lead to the new guides", async ({ page }) => {
  for (const [from, to] of [["lineup-alerts.html", "lineups.html#alerts"], ["lineup-suggestions.html#friday-games", "lineups.html#game-days"], ["lineup-suggestions.html", "lineups.html#suggestions"], ["auto-subs.html", "lineups.html#auto-subs"],
    ["gameday.html", "games.html#gameday"], ["playoffs.html", "games.html#playoffs"], ["monday-night-miracles.html", "games.html#miracles"], ["navigation.html", "index.html"], ["navigation.html#sell-now", "trades.html#sell-now"],
    ["portfolio-summary.html#team-outlook", "teams.html#outlook"], ["portfolio-summary.html", "teams.html#summary"], ["filters.html", "leagues.html#filters"], ["data-controls.html", "leagues.html#data"]]) {
    await page.goto(new URL(`help/${from}`, base).href);
    await expect(page).toHaveURL(new URL(`help/${to}`, base).href);
    if (to.includes("#")) await expect(page.locator(`#${to.split("#")[1]}`)).toHaveCount(1);
  }
});

async function openDraftLeague(page, { type = 1, width = 390, draft, picks }) {
  await page.setViewportSize({ width, height: 900 });
  const fixture = portfolioFixture(), inner = fixture.sleeperRoute, served = { draft, picks, requests: 0 };
  fixture.league = { ...fixture.league, draft_id: "d1", settings: { ...fixture.league.settings, type } };
  fixture.sleeperRoute = path => {
    if (!path.startsWith("/v1/draft/d1")) return inner(path);
    served.requests += 1;
    return path.endsWith("/picks") ? served.picks : served.draft;
  };
  const diagnostics = await prepare(page, fixture);
  await loadRecommendationDashboard(page);
  await page.locator("#portfolioSection > summary").click();
  const row = page.locator('#portfolioStandings [data-portfolio-league="100"]');
  await row.click();
  return { diagnostics, served, row, detail: page.locator("#portfolio-detail-100") };
}
const drafted = [
  { player_id: "q1", round: 1, pick_no: 8, metadata: { amount: "33" } },
  { player_id: "q2", round: 10, pick_no: 120, is_keeper: true, metadata: { amount: "120" } },
  { player_id: "r1", round: 2, pick_no: 21, metadata: { amount: "1" } }
];

for (const width of [320, 390, 1440]) for (const kind of ["auction", "snake"]) {
  test(`DRAFT-COST.1 ${kind} cost comes before the age at ${width}px`, async ({ page }) => {
    const { detail, diagnostics, served } = await openDraftLeague(page, { width, type: kind === "auction" ? 1 : 0, picks: drafted, draft: { status: "complete", type: kind, settings: { teams: 12 } } });
    const costs = group => detail.locator(`ul[aria-label="${group}"] .portfolio-player-draft`);
    await expect(costs("Quarterbacks")).toHaveText(kind === "auction" ? ["$33", "$120"] : ["1.08", "10.12"]);
    await expect(costs("Quarterbacks").nth(1)).toHaveAttribute("aria-label", kind === "auction" ? "Kept for $120" : "Kept for 10.12");
    // Picked up later: a dash, not zero.
    await expect(costs("Running Backs")).toHaveText([kind === "auction" ? "$1" : "2.09", "—"]);
    await expect(costs("Running Backs").nth(1)).toHaveAttribute("aria-label", "Not drafted");
    await expect(detail.locator(".portfolio-player-columns span")).toHaveText(["", "Draft", "Age", "PPG", "2026"]);
    expect(await detail.locator(".portfolio-player-draft, .portfolio-player-columns span:nth-child(2)").evaluateAll(cells => cells.every(cell => cell.scrollWidth <= cell.clientWidth))).toBe(true);
    expect(await detail.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    // Drawing the table again does not ask again.
    await page.evaluate(() => renderPortfolioStandings(selectedLeagues()));
    await expect(costs("Running Backs").first()).toBeVisible();
    expect(served.requests).toBe(2);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("DRAFT-COST.1 no column before the draft, for dynasty or Chopped", async ({ page }) => {
  const { detail, served } = await openDraftLeague(page, { picks: [], draft: { status: "pre_draft", type: "snake", settings: { teams: 12 } } });
  await expect(detail.locator(".portfolio-player-columns span")).toHaveText(["", "Age", "PPG", "2026"]);
  expect(served.requests).toBe(2);
  for (const type of [2, 3]) expect(await page.evaluate(kind => {
    const item = leagueData.find(entry => String(entry.league.league_id) === "100");
    return portfolioDraft(document.body, { ...item, league: { ...item.league, draft_id: "other", settings: { type: kind } } });
  }, type)).toBeNull();
  expect(served.requests).toBe(2);
});

test("DRAFT-COST.1 a draft that cannot load says so and is tried again", async ({ page }) => {
  const { detail, served, row } = await openDraftLeague(page, { picks: "FAIL", draft: { status: "complete", type: "auction", settings: { teams: 12 } } });
  await expect(detail).toContainText("Draft results are unavailable right now.");
  await expect(detail.locator(".portfolio-player-draft")).toHaveCount(0);
  await expect(detail.locator(".portfolio-player-rank").first()).toBeVisible();
  served.picks = drafted;
  await row.click();
  await row.click();
  await expect(detail.locator(".portfolio-player-draft").first()).toHaveText("$33");
});

for (const width of [320, 390, 1440]) {
  test(`ACCOUNT-ANYWHERE.1 sign in on any tab, reload and switch from the header at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const diagnostics = await prepare(page, { griddyAccount: true });
    await page.goto(base);
    const box = page.locator("#accountBox"), field = page.locator("#sleeperUsername"), chip = page.locator("#accountChip"), panel = page.locator("#accountPanel");
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const headerHeight = () => page.locator("#appHeader").evaluate(header => header.offsetHeight);
    for (const tab of ["today", "lineups", "live", "teams", "players"]) {
      await page.locator(`#tabbtn-${tab}`).click();
      await expect(field).toBeInViewport();
      // The box takes its own room: it never covers a section.
      expect(await page.evaluate(() => {
        const box = document.getElementById("accountBox").getBoundingClientRect(), panels = document.getElementById("tabPanels").getBoundingClientRect();
        return box.top >= panels.bottom || box.bottom <= panels.top;
      })).toBe(true);
    }
    expect(await fits()).toBe(true);
    await expect(chip).toBeHidden();
    await expect(page.locator("#activeTabTitle")).toBeVisible();
    await page.locator("#loadButton").click();
    await expect(page.locator("#status")).toHaveText("Enter a Sleeper username.");
    await expect(field).toBeFocused();
    await page.locator("#tabbtn-teams").click();
    const before = await headerHeight();
    // Enter works like the button, and you stay on the tab you are on.
    await field.fill("codeinedreamer");
    await field.press("Enter");
    await expect(chip).toBeVisible();
    await expect(field).toBeHidden();
    await expect(chip).toBeFocused();
    await expect(chip).toContainText("codeinedreamer");
    await expect(page.locator("#tabbtn-teams")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#activeTabTitle")).toBeHidden();
    expect(await headerHeight()).toBe(before);
    expect(await fits()).toBe(true);
    // One line: filter pill, name and ? side by side, none cut off.
    expect(await page.locator(".app-header-tools").evaluate(row => {
      const boxes = [...row.children].filter(item => item.offsetWidth).map(item => item.getBoundingClientRect());
      return boxes.length === 3 && boxes.every((item, i) => item.right <= innerWidth && (!i || item.left >= boxes[i - 1].right));
    })).toBe(true);

    await expect(page.locator("#loadButton")).toBeEnabled();
    await chip.click();
    await expect(panel).toBeVisible();
    await expect(panel.locator("h2")).toHaveText("codeinedreamer");
    await expect(panel.locator("#accountDetail")).toContainText("1 of 1 leagues loaded");
    expect((await panel.boundingBox()).y).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(chip).toBeFocused();
    await chip.click();
    const reloaded = page.waitForRequest("**/v1/league/100/rosters");
    await panel.getByRole("button", { name: "Reload my leagues" }).click();
    await reloaded;
    await expect(chip).toBeVisible();
    await expect(page.locator("#loadButton")).toBeEnabled();

    // Changing your mind keeps the leagues that are loaded.
    await chip.click();
    await panel.getByRole("button", { name: "Use another username" }).click();
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("");
    await field.fill("brow");
    await box.getByRole("button", { name: "Cancel" }).click();
    await expect(box.locator("#accountForm")).toBeHidden();
    expect(await page.evaluate(() => [loadedUsername, leagueData.length])).toEqual(["codeinedreamer", 1]);
    await chip.click();
    await panel.getByRole("button", { name: "Use another username" }).click();
    await field.fill("browser-test");
    await page.locator("#loadButton").click();
    await expect(chip).toContainText("browser-test");
    // Only the last one is remembered.
    expect(await page.evaluate(() => localStorage.getItem("sleeper_command_center_username"))).toBe("browser-test");
    expect(await page.evaluate(() => JSON.stringify(localStorage).includes("codeinedreamer"))).toBe(false);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("ACCOUNT-ANYWHERE.1 the last username loads by itself, once, on the last tab", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const release = Promise.withResolvers ? Promise.withResolvers() : (() => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; })();
  const diagnostics = await prepare(page);
  let rosters = 0;
  await page.route("**/v1/league/100/rosters", async route => { rosters += 1; await release.promise; await route.fallback(); });
  await page.addInitScript(() => {
    localStorage.setItem("sleeper_command_center_username", "browser-test");
    localStorage.setItem("scc_active_tab_v1", "teams");
  });
  await page.goto(base);
  await expect(page.locator("#accountProgressText")).toHaveText("Loading browser-test's leagues… 0 of 1");
  await expect(page.locator("#accountProgress")).toBeInViewport();
  await expect(page.locator("#sleeperUsername")).toBeHidden();
  release.resolve();
  await expect(page.locator("#accountChip")).toContainText("browser-test");
  await expect(page.locator("#accountProgress")).toBeHidden();
  await expect(page.locator("#tabbtn-teams")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#loadButton")).toBeEnabled();
  expect(rosters).toBe(1);
  expect(diagnostics.errors).toEqual([]);
});

test("ACCOUNT-ANYWHERE.1 shows progress until player data is in, and says when it is not", async ({ page }) => {
  await prepare(page);
  let answer;
  const asked = new Promise(resolve => page.route("**/v1/players/nfl", route => { answer = () => route.fulfill({ status: 503, body: "" }); resolve(); }));
  await page.goto(base);
  await signIn(page);
  await asked;
  await expect(page.locator("#accountProgressText")).toHaveText("Almost done…");
  // Opening the username field meanwhile: the end of the load leaves it open.
  await page.locator("#accountChip").click();
  await page.locator("#accountSwitch").click();
  await answer();
  await expect(page.locator("#loadButton")).toBeEnabled();
  await expect(page.locator("#sleeperUsername")).toBeVisible();
  await page.locator("#accountCancel").click();
  await expect(page.locator("#accountBox")).toHaveAttribute("data-state", "in");
  await page.locator("#accountChip").click();
  await expect(page.locator("#accountWarning")).toHaveText("Player names did not load. Try Reload.");
});

test("ACCOUNT-ANYWHERE.1 loads by itself when the browser kept the Load button disabled", async ({ page }) => {
  await prepare(page);
  await page.goto(base);
  await signIn(page);
  await expect(page.locator("#accountBox")).toHaveAttribute("data-state", "in");
  // What Firefox does when a page is refreshed during a load.
  await page.route(base, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace('<button id="loadButton"', '<button id="loadButton" disabled') });
  });
  await page.reload();
  await expect(page.locator("#accountBox")).toHaveAttribute("data-state", "in");
  await expect(page.locator("#accountChip")).toContainText("browser-test");
});

test("ACCOUNT-AVATAR.1 shows the Sleeper picture, or the icon when there is none or it fails", async ({ page }) => {
  await prepare(page);
  let avatar = "abc123", broken = false;
  await page.route("**/v1/user/browser-test", route => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ user_id: "200", display_name: "Browser Test", avatar }) }));
  await page.route("https://sleepercdn.com/avatars/**", route => broken ? route.fulfill({ status: 404, body: "" }) : route.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="red"/></svg>' }));
  await page.goto(base);
  const header = await page.locator("#appHeader").evaluate(el => el.offsetHeight);
  await signIn(page);
  const chip = page.locator("#accountChip"), panel = page.locator("#accountPanel");
  await expect(chip.locator("img")).toBeVisible();
  await expect(chip.locator("img")).toHaveAttribute("src", "https://sleepercdn.com/avatars/thumbs/abc123");
  await expect(chip.locator("svg")).toBeHidden();
  expect(await page.locator("#appHeader").evaluate(el => el.offsetHeight)).toBe(header);
  await chip.click();
  await expect(panel.locator("img")).toBeVisible();
  await expect(page.locator("#accountInitial")).toBeHidden();
  for (const [id, fails] of [[null, false], ["def456", true], ["../bad", false]]) {
    avatar = id; broken = fails;
    await page.reload();
    await expect(page.locator("#accountBox")).toHaveAttribute("data-state", "in");
    await expect(chip.locator("svg")).toBeVisible();
    await expect(chip.locator("img")).toBeHidden();
    await chip.click();
    await expect(page.locator("#accountInitial")).toBeVisible();
  }
});

test("ACCOUNT-ANYWHERE.1 a slow or missing NFL week does not stop the leagues", async ({ page }) => {
  await prepare(page);
  await page.route("**/v1/state/nfl", route => route.fulfill({ status: 503, body: "" }));
  await page.addInitScript(() => localStorage.setItem("sleeper_command_center_username", "browser-test"));
  await page.goto(base);
  await expect(page.locator("#accountChip")).toContainText("browser-test", { timeout: 15000 });
});

test("ACCOUNT-ANYWHERE.1 a failed load says why and keeps the name to try again", async ({ page }) => {
  await prepare(page);
  let fail = true;
  await page.route("**/v1/user/browser-test", route => fail ? route.fulfill({ status: 503, body: "" }) : route.fallback());
  await page.route("**/v1/user/nobody-here", route => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "null" }));
  await page.addInitScript(() => localStorage.setItem("sleeper_command_center_username", "browser-test"));
  await page.goto(base);
  await expect(page.locator("#accountHeading")).toHaveText("Your leagues did not load");
  await expect(page.locator("#status")).toContainText("Error:");
  await expect(page.locator("#sleeperUsername")).toHaveValue("browser-test");
  await page.locator("#sleeperUsername").fill("nobody-here");
  await page.locator("#loadButton").click();
  await expect(page.locator("#status")).toContainText('no Sleeper account is named "nobody-here"');
  await expect(page.locator("#accountChip")).toBeHidden();
  fail = false;
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
  await expect(page.locator("#accountChip")).toContainText("browser-test");
});

test("ACCOUNT-ANYWHERE.1 leagues that did not load are marked on the name", async ({ page }) => {
  await prepare(page);
  await page.route("**/v1/league/100/rosters", route => route.fulfill({ status: 503, body: "" }));
  await page.goto(base);
  await page.locator("#sleeperUsername").fill("browser-test");
  await page.locator("#loadButton").click();
  await expect(page.locator("#accountChip")).toHaveClass(/account-chip-warn/);
  await page.locator("#accountChip").click();
  await expect(page.locator("#accountDetail")).toContainText("0 of 1 leagues loaded");
  await expect(page.locator("#accountWarning")).toHaveText("1 league did not load. Try Reload.");
});

// YEAR.1: the app all year. week18 is a schedule on which every game is over.
const yearStates = {
  playoffs: { season: "2026", season_type: "post", week: 1, season_has_scores: true },
  offseason: { season: "2027", season_type: "off", week: 0, season_has_scores: false },
  preseason: { season: "2027", season_type: "pre", week: 2, season_start_date: "2027-09-09" }
};

async function openYear(page, state, { status = "complete", width = 390, options = {}, search = "" } = {}) {
  await page.setViewportSize({ width, height: 844 });
  const diagnostics = await prepare(page, {
    // Dynasty: a finished redraft league leaves Shares (YEAR.2).
    league: { ...league, status, settings: { ...league.settings, type: 2 } }, ...options,
    sleeperRoute: path => path === "/v1/state/nfl" ? typeof state === "function" ? state() : state : options.sleeperRoute?.(path)
  });
  await page.goto(`${base}/${search}`);
  await signIn(page);
  await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
  await expect(page.locator("#loadButton")).toBeEnabled();
  return diagnostics;
}

for (const [phase, state] of Object.entries(yearStates)) for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`YEAR.1 every tab works in the ${phase} at ${width}px`, async ({ page }) => {
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const diagnostics = await openYear(page, state, { width });
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const back = phase === "preseason" ? " The season starts Thursday, September 9." : "";
    const today = page.locator("#todaySummary .season-note");
    await expect(today).toHaveText(`The 2026 season is overLineups are back for Week 1 of 2027.${back}`);
    await expect(page.locator("#todaySummary .today-stats, #todaySummary .today-clear")).toHaveCount(0);
    // No way from Today into a section that is not there.
    await expect(page.locator("#todaySummary .today-shortcut-title")).toHaveText(["Portfolio Summary", "Players"]);
    for (const [tab, note, words] of [["lineups", "#lineupsSeasonNote", "Lineups are back"], ["live", "#liveSeasonNote", "Games and scores are back"]]) {
      await page.locator(`#tabbtn-${tab}`).click();
      await expect(page.locator(note)).toHaveText(`The 2026 season is over${words} for Week 1 of 2027.${back}`);
      await expect(page.locator(`#tab-${tab} > .tab-panel-inner > details:visible`)).toHaveCount(0);
    }
    await expect(page.locator("#tabBadge_lineups")).toBeHidden();
    await page.locator("#tabbtn-teams").click();
    await expect(page.locator("#portfolioSection")).toBeVisible();
    await page.locator("#tabbtn-players").click();
    await page.locator("#playersList [data-player-id='123']").first().click();
    const card = page.locator("#playerCard");
    await expect(card).toBeVisible();
    // His season stays; there is no "this week" any more.
    await expect(card.locator(".card-stat-form")).toBeVisible();
    await expect(card.locator(".card-stat-week")).toHaveCount(0);
    await expect(card.locator(".price-points")).toContainText("2026");
    expect(await page.evaluate(() => [currentNFLWeek, lastCompletedNFLWeek(), currentDataReady, document.documentElement.scrollWidth <= innerWidth])).toEqual([18, 18, true, true]);
    await expect(page.locator("#currentWeekStatus")).toHaveText("The 2026 season is over. Week 18 was its last week.");
    expect(diagnostics.errors).toEqual([]);
  });
}

test("YEAR.1 a finished league raises no alerts, an unfinished one still does", async ({ page }) => {
  const week = 14, players = { "123": { ...player, injury_status: "Out" } };
  const state = { season: "2026", season_type: "regular", week };
  const diagnostics = await openYear(page, state, { status: "post_season", options: { players } });
  await page.locator("#tabbtn-lineups").click();
  await expect(page.locator("#highPriorityCount")).not.toHaveText(/^(0|—)$/);
  await expect(page.locator("#lineupsSeasonNote")).toBeHidden();
  // The same league, now finished, while the NFL season goes on.
  await page.evaluate(() => { leagueData[0].league.status = "complete"; renderDashboard(); });
  await expect(page.locator("#highPriorityCount")).toHaveText("0");
  await expect(page.locator("#lineupsSeasonNote")).toHaveText("These leagues are finishedLineups are back for Week 1 of 2027.");
  await expect(page.locator("#lineupAlertsSection, #suggestionsSection, #autoSubsSection").filter({ visible: true })).toHaveCount(0);
  await page.locator("#tabbtn-live").click();
  await expect(page.locator("#gamedaySection")).toBeVisible();
  await expect(page.locator("#liveSeasonNote")).toBeHidden();
  await expect(page.locator("#mondayMiraclesSection")).toBeHidden();
  expect(diagnostics.errors).toEqual([]);
});

test("YEAR.1 week 18 turns into the playoffs while the page is open", async ({ page }) => {
  let state = { season: "2026", season_type: "regular", week: 18 };
  await openYear(page, () => state, { status: "post_season" });
  await page.locator("#tabbtn-lineups").click();
  await expect(page.locator("#lineupAlertsSection")).toBeVisible();
  state = yearStates.playoffs;
  await page.evaluate(() => checkNFLWeekRollover({ skipCooldown: true }));
  await expect(page.locator("#lineupsSeasonNote")).toBeVisible();
  await expect(page.locator("#lineupAlertsSection")).toBeHidden();
});

test("YEAR.1 a new season loads the page again once, and never in circles", async ({ page }) => {
  // Requests for the page itself: a reload may start before the first load is over.
  let loads = 0;
  page.on("request", request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) loads += 1; });
  await page.addInitScript(() => { if (!sessionStorage.seeded) { sessionStorage.seeded = "1"; localStorage.setItem("scc_season_v1", "2025"); } });
  await prepare(page);
  await page.goto(`${base}/`);
  await expect(page.locator("#currentWeekStatus")).toContainText("Current NFL week: 13");
  await signIn(page);
  await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
  expect(await page.evaluate(() => [SEASON, localStorage.getItem("scc_season_v1")])).toEqual(["2026", "2026"]);
  expect(loads).toBe(2);
});

test("YEAR.1 without storage a new season asks for a reload instead of looping", async ({ page }) => {
  // Requests for the page itself: a reload may start before the first load is over.
  let loads = 0;
  page.on("request", request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) loads += 1; });
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error("blocked"); }; });
  await prepare(page, { sleeperRoute: path => path === "/v1/state/nfl" ? { season: "2027", season_type: "regular", week: 1 } : undefined });
  await page.goto(`${base}/`);
  await expect(page.locator("#currentWeekStatus")).toContainText("Sleeper is in the 2027 season. Load this page again.");
  await page.waitForTimeout(500);
  expect(loads).toBe(1);
});

test("YEAR.1 an unreadable season status hides nothing and says so", async ({ page }) => {
  await openYear(page, { season: "2026", season_type: "summer", week: 3 }, { status: "in_season" });
  await expect(page.locator("#currentWeekStatus")).toContainText("could not be read");
  await page.locator("#tabbtn-lineups").click();
  await expect(page.locator("#lineupAlertsSection")).toBeVisible();
  await expect(page.locator("#lineupsSeasonNote")).toBeHidden();
});

// TITLE-GAMES.1: week 13 is finals week. League 100 plays for 1st, 101 for 3rd.
const finalsLeague = (id, name) => ({ ...playoffLeague, league_id: id, name, status: "post_season", settings: { ...playoffLeague.settings, playoff_week_start: 11 } });
const finalsBracket = title => {
  const done = (index, w, l, extra = {}) => ({ ...playoffBrackets.winners[index], ...extra, w, l });
  const pair = { t1: 1, t2: 8 }, others = { t1: 5, t2: 12 };
  return [
    done(0, 12, 11), { ...playoffBrackets.winners[1], t2: 7, w: 1, l: 7 },
    done(2, ...(title ? [5, 12] : [12, 5]), { t2: 12 }), { ...playoffBrackets.winners[3], t1: 8, t2: 1, w: title ? 1 : 8, l: title ? 8 : 1 },
    done(4, 11, 7, { t1: 11, t2: 7 }),
    { ...playoffBrackets.winners[5], ...(title ? { t1: 8, t2: 1 } : { t1: 12, t2: 8 }) },
    { ...playoffBrackets.winners[6], ...(title ? others : pair) }
  ];
};
const finalsOptions = {
  ...playoffHubOptions,
  exposureFixtures: true,
  sleeperRoute: path => {
    if (path === "/v1/user/200/leagues/nfl/2026") return [finalsLeague("101", "Bronze League"), finalsLeague("100", "Gold League")];
    if (/^\/v1\/league\/10[01]\/winners_bracket$/.test(path)) return finalsBracket(path.includes("/100/"));
    if (/^\/v1\/league\/10[01]\/losers_bracket$/.test(path)) return [];
    if (path === "/v1/league/101/rosters") return playoffHubOptions.rosters;
    if (path === "/v1/league/101/users") return playoffHubOptions.leagueUsers;
    if (/^\/v1\/league\/101\/matchups\/\d+$/.test(path)) return playoffHubOptions.matchupRows;
    return undefined;
  }
};

async function loadFinals(page) {
  await page.goto(base);
  await expect(page.locator("#currentWeekStatus")).toContainText("Current NFL week: 13");
  await signIn(page);
  await expect(page.locator("#status")).toContainText("Loaded 2 of 2 leagues");
  await expect(page.locator("#loadButton")).toBeEnabled();
}

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TITLE-GAMES.1 championship and 3rd-place games are listed apart at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const diagnostics = await prepare(page, finalsOptions);
    await loadFinals(page);
    await page.locator("#tabbtn-live").click();
    const section = page.locator("#playoffStandingsSection");
    await expect(page.locator("#playoffStandingsSummary")).toHaveText("Week 13 · 1 for 1st · 1 for 3rd");
    await section.locator(":scope > summary").click();
    const listed = list => page.locator(`${list} > :is(.playoff-group, .playoff-row, .playoff-game)`).evaluateAll(els => els.map(el => el.matches(".playoff-group")
      ? `# ${[...el.querySelectorAll("span:not(.stake-glyph)")].map(e => e.textContent).join(" ")}` : el.querySelector(".league-name-clip").title));
    expect(await listed("#playoffStandingsList")).toEqual(["# Championship game 1", "Gold League", "# 3rd-place game 1", "Bronze League"]);
    await expect(page.locator("#playoffStandingsList .playoff-pill")).toHaveText(["Championship", "3rd place"]);
    // The league type stays in front of the name.
    await expect(page.locator("#playoffStandingsList .league-type-icon")).toHaveCount(2);
    await page.locator("#playoffTab_matchups").click();
    await expect(page.locator("#playoffMatchupsList .playoff-game")).toHaveCount(2);
    expect((await listed("#playoffMatchupsList")).map(text => text.replace(/[01] of 1/, "n of 1")))
      .toEqual(["# Championship game n of 1 ahead", "Gold League", "# 3rd-place game n of 1 ahead", "Bronze League"]);
    // The headings say it, so the bracket symbols and their legend are gone.
    await expect(section.locator(".playoff-bracket-symbol")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // No separate filter: a 3rd-place game still counts under Title.
    await expect(page.locator("#countPlayoff_championship")).toHaveText("2");
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("TITLE-GAMES.1 the filled glyph takes the trophy's place, and the league type's only in Portfolio Summary", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const diagnostics = await prepare(page, finalsOptions);
  await loadFinals(page);
  const games = row => row.locator(".stake-game").evaluateAll(list => list.map(el => el.title));
  await page.locator("#tabbtn-lineups").click();
  const suggestions = page.locator("#suggestionsSection");
  if (await suggestions.getAttribute("open") === null) await suggestions.locator(":scope > summary").click();
  const pill = name => suggestions.locator(".league-card").filter({ hasText: name }).locator(".playoff-pill").first();
  await expect(pill("Gold")).toHaveText("Title");
  await expect(pill("Bronze")).toHaveText("3rd place");
  expect([await games(pill("Gold")), await games(pill("Bronze"))]).toEqual([["Playing for 1st"], ["Playing for 3rd"]]);
  await expect(suggestions.locator(".playoff-inline-trophy")).toHaveCount(0);

  await page.locator("#tabbtn-teams").click();
  const rows = page.locator("#portfolioStandings .portfolio-standing-toggle"), named = name => rows.filter({ hasText: name });
  await expect(rows).toHaveCount(2);
  expect([await games(named("Gold")), await games(named("Bronze"))]).toEqual([["Playing for 1st"], ["Playing for 3rd"]]);
  await expect(rows.locator(".league-type-icon")).toHaveCount(0);
  await expect(named("Bronze")).toHaveAttribute("aria-label", /^Bronze League\. Playing for 3rd\. /);

  await openGameDay(page);
  const mine = page.locator("#gamedayPanel details.exposure-player");
  for (const button of await page.locator(".gameday-day").all()) {
    await button.click();
    if (await mine.count()) break;
  }
  await mine.first().evaluate(el => { for (let d = el; d; d = d.parentElement?.closest("details")) d.open = true; });
  const leagues = mine.first().locator(".exposure-league");
  expect((await games(leagues)).sort()).toEqual(["Playing for 1st", "Playing for 3rd"]);
  await expect(leagues.locator(".league-type-icon")).toHaveCount(2);

  await page.locator("#tabbtn-players").click();
  await page.locator("#playersList [data-player-id='123']").first().click();
  const card = page.locator("#playerCard .card-mine");
  await expect(card.locator(".stake-game")).toHaveCount(2);
  await expect(card.locator(".league-type-icon")).toHaveCount(2);
  expect(diagnostics.errors).toEqual([]);
});

// YEAR.2: five finished leagues. Two were renewed for 2027 (900 from 100, and 904,
// not drafted yet, from 104), and 905 is new. Team 2 beat mine in every final.
function renewalOptions({ state = yearStates.offseason, status = "complete", next } = {}) {
  const fixture = outlookFixture(), base = fixture.league;
  const make = (id, name, type, extra = {}) => ({ ...base, league_id: id, name, season: "2026", status, previous_league_id: null, settings: { ...base.settings, type, trade_deadline: 11 }, ...extra });
  const old = [make("100", "Renewed Dynasty", 2, { status: "complete" }), make("101", "Waiting Dynasty", 2), make("102", "Old Redraft", 0), make("103", "Old Guillotine", 3), make("104", "Friends Redraft", 0)];
  const coming = (id, name, type, before) => make(id, name, type, { season: "2027", status: "pre_draft", previous_league_id: before });
  const renewed = [coming("904", "Friends Redraft", 0, "104"), coming("905", "Brand New Dynasty", 2, null), coming("900", "Renewed Dynasty", 2, "100")];
  const fresh = fixture.rosters.map(roster => ({ ...roster, settings: { wins: 0, losses: 0, ties: 0, fpts: 0 } }));
  const asked = [];
  return {
    ...fixture, asked, renewed,
    sleeperRoute: path => {
      asked.push(path);
      if (path === "/v1/state/nfl") return state;
      if (path === "/v1/user/200/leagues/nfl/2026") return old;
      if (path === "/v1/user/200/leagues/nfl/2027") return next ? next() : renewed;
      const whole = [...old, ...renewed].find(entry => path === `/v1/league/${entry.league_id}`);
      if (whole) return whole;
      const [, id, part] = path.match(/^\/v1\/league\/(\d+)\/(.+)$/) || [];
      if (part === "rosters") {
        if (id === "904") return fresh.map(roster => ({ ...roster, players: null, starters: null }));
        if (id === "103") return fixture.rosters.map(roster => ({ ...roster, settings: { ...roster.settings, eliminated: roster.roster_id === 2 ? null : 6 - roster.roster_id } }));
        return Number(id) >= 900 ? fresh : fixture.rosters;
      }
      if (part === "winners_bracket") return Number(id) >= 900 ? [] : [{ r: 1, m: 1, t1: 1, t2: 2, w: status === "complete" || id === "100" ? 2 : null, l: status === "complete" || id === "100" ? 1 : null, p: 1 }];
      if (part === "losers_bracket" || part === "traded_picks" || part === "drafts") return [];
      if (part === "users") return [{ user_id: "o2", display_name: "Second" }, { user_id: "o3", display_name: "Third" }];
      if (part?.startsWith("matchups/")) return fixture.rosters.map(roster => ({ roster_id: roster.roster_id, matchup_id: roster.roster_id < 3 ? 1 : 2, players: roster.players, starters: roster.starters, players_points: {}, points: 0 }));
      return undefined;
    }
  };
}

async function openRenewal(page, options, { width = 390, leagues = 6 } = {}) {
  await page.setViewportSize({ width, height: 900 });
  const diagnostics = await prepare(page, options);
  await page.route("**/player_market_values.json", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(options.market) }));
  await page.goto(base);
  await signIn(page);
  await expect(page.locator("#status")).toContainText(`Loaded ${leagues} of ${leagues} leagues`);
  await expect(page.locator("#loadButton")).toBeEnabled();
  await page.locator("#tabbtn-teams").click();
  return diagnostics;
}

const portfolioNames = (page, scope = "#portfolioStandings > ") => page.locator(`${scope}[data-portfolio-league] .portfolio-standing-name`);

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`YEAR.2 the offseason shows each league once, ranked for next season, at ${width}px`, async ({ page }) => {
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const options = renewalOptions(), diagnostics = await openRenewal(page, options, { width });
    await page.locator("#portfolioSection > summary").click();
    const table = page.locator("#portfolioStandings");
    await expect(table.locator("[data-waiting]")).toHaveCount(0);
    await expect(table.locator(".portfolio-standing-header")).toHaveText(["League", "2027*", "Score"]);
    // The renewed redraft league has no teams yet: it is an empty league.
    await expect(portfolioNames(page)).toHaveCount(3);
    expect((await portfolioNames(page).allTextContents()).sort()).toEqual(["Brand New", "Renewed", "Waiting"]);
    const row = table.locator('[data-portfolio-league="900"]');
    await expect(row.locator("[data-outlook-rank]")).toHaveText("1");
    await expect(row.locator("[data-outlook-score]")).toHaveText(/^\d+$/);
    await expect(row).toHaveAttribute("aria-label", /^Renewed Dynasty\. Renewed for 2027, ranked 1st of 4 for 2027, Team Outlook score \d+/);
    await expect(table.locator('[data-portfolio-league="101"]')).toHaveAttribute("aria-label", /^Waiting Dynasty\. Not renewed for 2027 yet/);
    await expect(page.locator("#portfolioHealthIndicator")).toHaveAttribute("aria-label", /^Ranks for 2027 for 3 ranked teams/);
    await expect(page.locator("#portfolioNoteOffseason")).toContainText("*2027 ranks your team for the next season");
    await expect(page.locator("#portfolioNoteSeason")).toBeHidden();

    // Finished redraft leagues, closed, by keyboard, with my final place. Guillotine leagues are in their own section.
    const finished = table.locator(".portfolio-finished"), summary = finished.locator(":scope > summary");
    await expect(summary).toHaveText("Finished 2026 leagues (1)");
    await expect(finished.locator("[data-portfolio-league]").first()).toBeHidden();
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(finished.locator("[data-portfolio-league]")).toHaveText([/Old Redraft2nd of 4/]);
    await finished.locator('[data-portfolio-league="102"]').click();
    await expect(page.locator("#portfolio-detail-102")).toBeVisible();
    await page.evaluate(() => renderDashboard());
    await expect(finished).toHaveAttribute("open", "");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await page.locator("#choppedSection > summary").click();
    await expect(page.locator('#choppedSection [data-chopped-league="103"]')).toContainText(/Old Guillotine.*2nd/);

    // Shares: the three dynasty leagues; the finished rosters no longer count.
    expect(await page.evaluate(() => leagueData.filter(rosterExpired).map(item => item.league.league_id))).toEqual(["102", "103"]);
    await page.locator("#tabbtn-players").click();
    await expect(page.locator("#exposureSectionSummary")).toContainText("3 leagues");
    expect(diagnostics.errors).toEqual([]);
  });
}

// LIVE-OFFSEASON.1: 101 is a title, 102 a last place (team 1 has the lowest Max PF there),
// 103 a guillotine league that chopped my team first; 904 is renewed without teams.
function endedOptions() {
  const options = renewalOptions(), inner = options.sleeperRoute;
  const final = (t1, t2, w, l) => [{ r: 1, m: 1, t1, t2, w, l, p: 1 }];
  options.sleeperRoute = path => {
    const answer = inner(path);
    if (path === "/v1/league/101/winners_bracket") return final(1, 2, 1, 2);
    if (path === "/v1/league/102/winners_bracket") return final(2, 3, 2, 3);
    if (path === "/v1/league/102/rosters") return answer.map(roster => ({ ...roster, settings: { ...roster.settings, ppts: roster.roster_id * 100 } }));
    if (path === "/v1/league/103/rosters") return answer.map(roster => ({ ...roster, players: roster.roster_id === 1 ? [] : roster.players, starters: roster.roster_id === 1 ? [] : roster.starters, settings: { ...roster.settings, eliminated: [null, 1, null, 2, 3][roster.roster_id] } }));
    return answer;
  };
  return options;
}

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`LIVE-OFFSEASON.1 Live shows how the season ended at ${width}px`, async ({ page }) => {
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const options = endedOptions(), diagnostics = await openRenewal(page, options, { width });
    // Teams asks for last year's leagues (CHOPPED.1); count from there.
    await expect.poll(() => options.asked).toContain("/v1/user/200/leagues/nfl/2025");
    const asked = options.asked.length;
    await page.locator("#tabbtn-live").click();
    const section = page.locator("#seasonResultsSection"), rows = section.locator(".season-result");
    await expect(section.locator(".section-title")).toHaveText("How 2026 ended");
    await expect(section.locator("#seasonResultsSummary")).toHaveText("1 title · 2 more in the top 3 · 5 leagues");
    // Titles first. The renewed leagues (one without teams yet) have last season's place.
    const label = async list => Promise.all((await list.all()).map(row => row.getAttribute("aria-label")));
    expect(await label(rows)).toEqual(["Waiting Dynasty: 1st of 4, record 7-5", "Friends Redraft: 2nd of 4, record 7-5", "Renewed Dynasty: 2nd of 4, record 7-5",
      "Old Guillotine: 4th of 4", "Old Redraft: 4th of 4, record 7-5"]);
    await expect(rows.first().locator(".trophy-gold")).toBeVisible();
    await expect(rows.nth(1).locator(".trophy-silver")).toBeVisible();
    // The rest is folded, opens by keyboard and stays open when the page redraws.
    const more = section.locator(".season-results-more > summary");
    await expect(more).toHaveText("See your other 2 leagues");
    await expect(rows.nth(3)).toBeHidden();
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(rows.nth(3)).toBeVisible();
    await page.evaluate(() => renderDashboard());
    await expect(rows.nth(3)).toBeVisible();
    await expect(more).toBeFocused();
    // The note is a line of text now, and nothing was asked for all this.
    await expect(page.locator("#liveSeasonNote")).toHaveText("The 2026 season is overGames and scores are back for Week 1 of 2027.");
    expect((await page.locator("#liveSeasonNote").boundingBox()).height).toBeLessThan(65);
    expect(options.asked.slice(asked).filter(path => path !== "/v1/state/nfl")).toEqual([]);
    expect(await noSideways(page)).toBe(true);
    // Against the section itself: the tab may still be sliding in.
    expect(await section.evaluate(el => [...el.querySelectorAll("*")].filter(item => item.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).map(item => item.className))).toEqual([]);
    // It follows the league filters.
    await page.locator("#filterPill").click();
    await page.locator('#leagueTypeFilters [data-league-type="dynasty"]').click();
    await expect(rows).toHaveCount(3);
    expect(diagnostics.errors).toEqual([]);
  });
}

test("LIVE-OFFSEASON.1 no results before a league is final, and none during the season", async ({ page }) => {
  await openYear(page, yearStates.playoffs, { status: "post_season" });
  await page.locator("#tabbtn-live").click();
  await expect(page.locator("#liveSeasonNote")).toBeVisible();
  await expect(page.locator("#liveSeasonNote")).not.toHaveClass(/is-line/);
  await expect(page.locator("#seasonResultsSection")).toBeHidden();
  await page.evaluate(() => { leagueData[0].playoff = { winners: [{ r: 1, m: 1, t1: Number(leagueData[0].myRoster.roster_id), t2: 99, w: Number(leagueData[0].myRoster.roster_id), l: 99, p: 1 }] }; renderDashboard(); });
  await expect(page.locator("#seasonResultsSummary")).toHaveText("1 title · 1 league");
  await page.evaluate(() => { seasonClock = { ...seasonClock, phase: "season" }; renderDashboard(); });
  await expect(page.locator("#seasonResultsSection")).toBeHidden();
  await expect(page.locator("#gamedaySection")).toBeVisible();
});

test("LIVE-OFFSEASON.1 a playoff box unticked in December hides nothing once the boxes are gone", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("scc_playoff_filter_v1", JSON.stringify({ championship: true, bye: true, placement: true, consolation: true, eliminated: false, regular: true })));
  const options = renewalOptions(), inner = options.sleeperRoute;
  options.sleeperRoute = path => path === "/v1/user/200/leagues/nfl/2026" ? inner(path).map(league => ({ ...league, settings: { ...league.settings, playoff_week_start: 15 } })) : inner(path);
  const diagnostics = await openRenewal(page, options);
  const state = () => page.evaluate(() => { updatePlayoffFilterCounts(); return { done: leagueData.filter(item => playoffStatus(item)?.status === "eliminated").length, hidden: leagueData.filter(item => !playoffFilterIncludes(item)).length }; });
  // Four finished leagues with a bracket; the guillotine league and the new one have none.
  expect(await state()).toEqual({ done: 4, hidden: 0 });
  await expect(page.locator("#playoffFilterBar")).toHaveJSProperty("hidden", true);
  await page.locator("#portfolioSection > summary").click();
  await expect(portfolioNames(page)).toHaveCount(3);
  // While a league still plays, the boxes show and count.
  await page.evaluate(() => { seasonClock = { ...seasonClock, phase: "season" }; leagueData.find(item => item.league.league_id === "101").league.status = "post_season"; });
  expect(await state()).toEqual({ done: 4, hidden: 4 });
  expect(diagnostics.errors).toEqual([]);
});

// YEAR.4: Today in the offseason. Drafts: 900 in two days, 905 without a day; 904 fails.
function todayOptions(extra = {}) {
  const options = renewalOptions(extra), route = options.sleeperRoute, asked = [];
  const time = new Date("2026-12-05T18:00:00Z").getTime();
  options.draftsAsked = asked;
  options.sleeperRoute = path => {
    const id = path.match(/^\/v1\/league\/(\d+)\/drafts$/)?.[1];
    if (!id) return route(path);
    asked.push(id);
    if (id === "904") return { error: "no list" };
    return [{ season: "2027", status: "pre_draft", start_time: id === "900" ? time : null }];
  };
  return options;
}
for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`YEAR.4 Today shows drafts, renewed leagues and value moves at ${width}px`, async ({ page }) => {
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const options = todayOptions();
    options.market = structuredClone(options.market);
    for (const period of options.market.periods) period.rows.forEach((row, i) => Object.assign(row, { trend: i % 2 ? -30 : 30, clear: true }));
    const diagnostics = await openRenewal(page, options, { width });
    await page.locator("#tabbtn-today").click();
    const host = page.locator("#todaySummary > #todayOffseason"), boxes = host.locator(".today-box");
    await expect(boxes.locator("h3")).toHaveText(["Next drafts", "Your 2027 leagues", "Biggest value moves"]);
    const drafts = boxes.nth(0);
    await expect(drafts.locator(":scope > .today-leagues .today-league")).toHaveCount(1);
    await expect(drafts.locator(":scope > .today-leagues .today-league")).toContainText(/Renewed.*Dec 5.*in 2 days/);
    await expect(drafts).toContainText("The draft dates of 1 league could not be loaded.");
    await expect(drafts.locator("summary")).toHaveText("No date yet: 1 league");
    // Opened by keyboard, it stays open and focused when the page is drawn again.
    await drafts.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(drafts.locator("details .today-league")).toHaveText(["Brand New"]);
    await page.evaluate(() => renderDashboard());
    await expect(drafts.locator("details")).toHaveAttribute("open", "");
    await expect(drafts.locator("summary")).toBeFocused();
    const own = boxes.nth(1);
    await expect(own.locator(".today-box-head span")).toHaveText("3 of 4 ready");
    await expect(own).toContainText("Trades are open in 3 leagues.");
    await expect(own.locator("summary")).toHaveText("Not renewed yet: 1 league");
    expect(await noSideways(page)).toBe(true);
    // Once per league, and only for renewed ones.
    expect(options.draftsAsked.filter(id => Number(id) < 900)).toEqual([]);
    const move = boxes.nth(2).locator(".today-move").first(), name = await move.locator("strong").textContent();
    await move.click();
    await expect(page.locator("#tabbtn-players")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#playerCard")).toBeVisible();
    await expect(page.locator("#playerSearch")).toHaveValue(name);
    await expect(page.locator('[data-players-view="market"]')).toHaveAttribute("aria-pressed", "true");
    expect(diagnostics.errors).toEqual([]);
  });
}

test("YEAR.4 before any league is renewed there are no drafts, and nothing is asked", async ({ page }) => {
  const options = todayOptions({ next: () => [] }), diagnostics = await openRenewal(page, options, { leagues: 5 });
  await page.locator("#tabbtn-today").click();
  const host = page.locator("#todayOffseason");
  await expect(host.locator("h3").first()).toHaveText("Your 2027 leagues");
  await expect(host).toContainText("0 of 2 ready");
  await expect(host).toContainText("Trading opens when a league is renewed in Sleeper.");
  expect(options.draftsAsked).toEqual([]);
  expect(diagnostics.errors).toEqual([]);
});

test("YEAR.4 in season Today stays as it is", async ({ page }) => {
  const diagnostics = await prepare(page);
  await loadRecommendationDashboard(page);
  await expect(page.locator("#todaySummary")).toBeVisible();
  await expect(page.locator("#todayOffseason")).toBeHidden();
  await expect(page.locator("#todayOffseason > *")).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
});

test("YEAR.2 a renewed league trades again, keeps my goal, its story and its pick estimates", async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.seeded) { sessionStorage.seeded = "1"; localStorage.setItem("scc_trade_goals_v1", JSON.stringify({ 100: "both", 101: "future" })); } });
  const options = renewalOptions(), diagnostics = await openRenewal(page, options);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("scc_trade_goals_v1")))).toEqual({ 900: "both", 101: "future" });
  expect(await page.evaluate(() => Object.fromEntries(leagueData.map(item => [item.league.league_id, leagueTrading(item.league).label]))))
    .toMatchObject({ 900: "Trades open through week 11", 905: "Trades open through week 11", 101: "Season over. Trading opens when the league is renewed" });
  const waiting = page.locator('#tradeSuggestionsBody [data-suggest-league="101"]'), open = page.locator('#tradeSuggestionsBody [data-suggest-league="900"]');
  await openTradeDesk(page);
  await page.locator("#tradeSuggestionsSection > summary").click();
  await expect(waiting.locator("small").first()).toContainText("Not renewed yet");
  await expect(open.locator("small").first()).toContainText("Goal: Both");
  await expect(open.locator("small").first()).not.toContainText("renewed");
  await open.locator("button").first().click();
  await expect(open).toContainText("These trades are for 2027: the league is renewed, so the 2027 season is next.");
  // Last season's record and place, not the new season's 0-0. A Chopped league has none.
  expect(await page.evaluate(() => leagueData.map(item => leagueRecord(item)?.record ?? null))).toEqual(["7-5", "7-5", "7-5", null, "7-5", null]);

  await page.locator("#portfolioSection > summary").click();
  await page.locator('#portfolioStandings [data-portfolio-league="900"]').click();
  const detail = page.locator("#portfolio-detail-900");
  await expect(detail.locator(".portfolio-history-row")).toHaveCount(1);
  await expect(detail.locator(".portfolio-history-row")).toHaveAttribute("aria-label", /^2026: 2nd of 4/);
  // The 2027 draft goes by 2026: team 4 had the lowest Max PF, team 2 won.
  await expect.poll(() => page.evaluate(() => { const item = leagueData.find(entry => entry.league.league_id === "900"), entry = portfolioPicksCache.get("900");
    return entry?.status === "ready" ? [1, 2, 3, 4].map(rosterId => SCCTrade.rosterPicks({ league: item.league, rosters: item.rosters, previous: lastResults(item), traded: [], drafts: [], rosterId }).filter(pick => pick.season === "2027").map(pick => pick.text).join()) : null; })).toEqual(["1.03", "1.04", "1.02", "1.01"]);
  // Weeks were played in the old league: nothing asks the new one for them.
  expect(options.asked.filter(path => /\/9\d\d\/matchups/.test(path))).toEqual([]);
  expect(diagnostics.errors).toEqual([]);
});

test("YEAR.2 during week 18 only the finished league moves on, and lineups go on without it", async ({ page }) => {
  const options = renewalOptions({ state: { season: "2026", season_type: "regular", week: 18 }, status: "post_season" });
  // The others have a new season too, but are still being played.
  options.renewed.push({ ...options.renewed[2], league_id: "901", previous_league_id: "101" });
  const diagnostics = await openRenewal(page, options);
  expect(await page.evaluate(() => leagueData.map(item => [item.league.league_id, lineupOpen(item)]))).toEqual([["900", false], ["101", true], ["102", true], ["103", true], ["104", true], ["905", false]]);
  await page.locator("#portfolioSection > summary").click();
  await expect(page.locator("#portfolioStandings .portfolio-standing-header").nth(1)).toHaveText("Place*");
  await expect(page.locator("#portfolioStandings .portfolio-finished")).toHaveCount(0);
  // Its place is still the one of the season on screen.
  await expect(page.locator('#portfolioStandings [data-portfolio-league="900"]')).toHaveAttribute("aria-label", /Place 1st, PF 1st/);
  await page.locator("#tabbtn-live").click();
  await expect(page.locator("#gamedaySection")).toBeVisible();
  expect(options.asked.filter(path => /\/9\d\d\/matchups/.test(path))).toEqual([]);
  expect(diagnostics.errors).toEqual([]);
});

test("YEAR.2 with only finished redraft leagues, the Players tab says why it is empty", async ({ page }) => {
  await openYear(page, yearStates.offseason, { options: { league: { ...league, status: "complete" } } });
  await page.locator("#tabbtn-players").click();
  await expect(page.locator("#tab-players")).toContainText("These leagues are finished for 2026. Your players are back once a league is renewed and drafted.");
  await page.locator('[data-players-view="market"]').click();
  await expect(page.locator("#tab-players")).not.toContainText("These leagues are finished");
});

test("YEAR.2 when next season's leagues can't be loaded, last season's stay and it says so", async ({ page }) => {
  const diagnostics = await openRenewal(page, renewalOptions({ next: () => "FAIL" }), { leagues: 5 });
  await expect(page.locator("#accountChip")).toHaveClass(/account-chip-warn/);
  await page.locator("#accountChip").click();
  await expect(page.locator("#accountWarning")).toHaveText("Leagues renewed for 2027 did not load. Try Reload.");
  expect(diagnostics.errors).toEqual([]);
});

test("YEAR.2 in season nothing asks for next season's leagues", async ({ page }) => {
  const asked = [];
  page.on("request", request => asked.push(new URL(request.url()).pathname));
  await prepare(page);
  await loadDashboard(page, base);
  expect(asked.filter(path => path.endsWith("/leagues/nfl/2027"))).toEqual([]);
});

// COMMISSIONER.1 — draft order and payouts for one username.
function commissionerFixture({ failing = new Set(), runs = true } = {}) {
  const requests = [], names = ["nytman", ...Array.from({ length: 11 }, (_, i) => i === 4 ? "a_manager_with_a_very_long_username" : `manager${i + 2}`)];
  const rosters = names.map((_, i) => ({ ...roster, roster_id: i + 1, owner_id: i ? `o${i + 1}` : "200",
    settings: { wins: 6, losses: 6, ties: 0, fpts: i === 7 ? 1900 : 1500 + i, ppts: 2000 + i * 10, ppts_decimal: 5 } }));
  const league2 = { ...league, name: "Office Dynasty League", settings: { ...league.settings, type: 2, playoff_week_start: 12, playoff_teams: 6, last_scored_leg: 13 } };
  const winners = [{ r: 1, m: 1, t1: 4, t2: 6, w: 6, l: 4 }, { r: 1, m: 2, t1: 9, t2: 3, w: 3, l: 9 },
    { r: 2, m: 3, t1: 1, t2: 6, w: 1, l: 6 }, { r: 2, m: 4, t1: 11, t2: 3, w: 11, l: 3 }, { r: 2, m: 5, t1: 4, t2: 9, w: 4, l: 9, p: 5 },
    { r: 3, m: 6, t1: 1, t2: 11, t1_from: { w: 3 }, t2_from: { w: 4 }, w: null, l: null, p: 1 },
    { r: 3, m: 7, t1: 6, t2: 3, t1_from: { l: 3 }, t2_from: { l: 4 }, w: null, l: null, p: 3 }];
  return { requests, failing, winners, griddyAccount: true, getNFLWeek: () => 14, league: league2, rosters, brackets: { winners, losers: [] },
    sleeperRoute: path => {
      // Two finished weeks (openCommissioner) in which everyone could play.
      if (/^\/v1\/league\/100\/matchups\/[12]$/.test(path)) return rosters.map(row => ({ roster_id: row.roster_id, matchup_id: 1, starters: row.starters }));
      if (/^\/v1\/projections\/nfl\/regular\/2026\/\d+$/.test(path)) return {};
      if (path !== "/v1/league/100/users") return undefined;
      requests.push(path);
      return failing.has("users") ? "FAIL" : names.map((name, i) => ({ user_id: i ? `o${i + 1}` : "200", display_name: name, is_owner: i ? null : runs }));
    } };
}
async function openCommissioner(page, username = "NYTman", status = { through: 2, players: { "123": "AA" } }) {
  await page.route("**/player_week_status.json", route => status.fail ? route.fulfill({ status: 503, body: "" })
    : route.fulfill({ contentType: "application/json", body: JSON.stringify({ schemaVersion: 1, season: 2026, squad: [], ...status }) }));
  await page.goto(base);
  await page.locator("#sleeperUsername").fill(username);
  await page.locator("#loadButton").click();
  await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
  await page.locator("#tabbtn-teams").click();
}

for (const runs of [true, false]) {
  test(`BEST-DEALS.1 picks are named and priced by their slot, ${runs ? "by the draft order of a league I run" : "as an estimate elsewhere"}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    const fixture = commissionerFixture({ runs }), route = fixture.sleeperRoute;
    Object.assign(fixture.league, { season: "2026", status: "in_season" });
    fixture.league.settings.draft_rounds = 2;
    fixture.sleeperRoute = path => path === "/v1/league/100/traded_picks" ? [] : path === "/v1/league/100/drafts" ? [{ season: "2026", status: "complete" }] : route(path);
    const diagnostics = await prepare(page, fixture);
    await openCommissioner(page);
    const [names, prices] = await page.evaluate(async () => {
      const [item] = leagueData;
      await Promise.all([loadPortfolioPicks(item), loadTradeInputs()]);
      const picks = [2, 9, 3].map(id => priced(tradeTeamAssets(item, id, currentMarket()).find(entry => entry.position === "PICK" && entry.name.startsWith("2027")), currentMarket()));
      return [picks.map(pick => pick.name), picks.map(pick => pick.value)];
    });
    // Team 9 lost in round one of the playoffs: by Max PF it picks 7th, by finish 7th too.
    expect(names[0]).toBe(runs ? "2027 1.01" : "2027 est. 1.01");
    expect(names[2]).toMatch(runs ? /^2027 est\. 1\.02–1\.10$/ : /^2027 est\. 1\.\d\d$/);
    expect(prices[0]).toBeGreaterThan(prices[1]);
    await page.locator("#portfolioSection > summary").click();
    await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
    const picks = page.locator("#portfolio-detail-100 .portfolio-picks");
    await expect(picks).toContainText(runs ? "By your draft order for this league" : "Playoff places: by current place");
    await expect(picks.locator("li").first().locator(".portfolio-pick-value")).toHaveText(runs ? "1.11–1.12" : /^1\.1\d$/);
    expect(await noSideways(page)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
  });
}

for (const width of [320, 390, 1280]) {
  test(`COMMISSIONER.1 lists the draft order and payouts at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    const fixture = commissionerFixture(), diagnostics = await prepare(page, fixture);
    await openCommissioner(page);
    const section = page.locator("#commissionerSection"), rows = section.locator("[data-commissioner=payouts], [data-commissioner='100']");
    await expect(section).toBeVisible();
    await section.locator("summary").first().click();
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator("summary")).toContainText("$30 of $240 decided");
    await expect(rows.nth(1).locator("summary")).toContainText("2 games left");
    await expect(section).toContainText("Was it renamed?");
    // The regular season is over: no alerts, and nobody to report.
    await expect(section.locator("[data-commissioner=alerts]")).toHaveCount(0);
    await expect(section.locator("[data-commissioner=lineups] > summary")).toContainText("0 avoidable");
    // By keyboard, like every other list that opens.
    await rows.nth(1).locator("summary").focus();
    await page.keyboard.press("Enter");
    const teams = rows.nth(1).locator("tbody tr"), team = name => teams.filter({ hasText: name });
    await expect(teams).toHaveCount(12);
    await expect(teams.nth(0)).toHaveText(/^1manager22,010\.05$/);
    await expect(teams.locator("td:first-child")).toHaveText(["1", "2 or 3", "2 or 10", "3 or 4", "4 or 10", "5", "6", "7", "8", "9", "11 or 12", "11 or 12"]);
    await expect(team("nytman").getByRole("img", { name: "Playing for 1st" })).toBeVisible();
    await expect(team("manager3").getByRole("img", { name: "Playing for 3rd" })).toBeVisible();
    await expect(team("manager8").getByRole("img", { name: "Most points" })).toBeVisible();
    await expect(rows.nth(1).locator(".commissioner-prizes li")).toHaveText([/nytman or manager11\$120$/, /nytman or manager11\$60$/, /manager3 or a_manager_with_a_very_long_username\$30$/, /manager8\$30$/]);
    await rows.nth(0).locator("summary").click();
    await expect(rows.nth(0).locator(".commissioner-people > li")).toHaveText([/manager8\$30/]);
    expect(await page.evaluate(() => [document.documentElement.scrollWidth > innerWidth + 1,
      [...document.querySelectorAll(".commissioner-table td, .commissioner-prizes li")].filter(cell => cell.scrollWidth > cell.clientWidth + 1).length])).toEqual([false, 0]);

    // The finals are decided while the section is open.
    Object.assign(fixture.winners[5], { w: 11, l: 1 });
    Object.assign(fixture.winners[6], { w: 6, l: 3 });
    await page.evaluate(games => { leagueData[0].playoff.winners = games; delete leagueData[0].playoff.resolvedWinners; renderDashboard(); }, fixture.winners);
    await expect(rows.nth(1).locator("summary")).toContainText("Final");
    await expect(teams.locator("td:first-child")).toHaveText(Array.from({ length: 12 }, (_, i) => String(i + 1)));
    await expect(teams.nth(11).getByRole("img", { name: "1st place" })).toBeVisible();
    await expect(teams.nth(9)).toContainText("a_manager_with_a_very_long_username");
    await expect(rows.nth(0).locator("summary")).toContainText("$240 of $240 decided");
    await expect(rows.nth(0).locator(".commissioner-person")).toHaveText(["manager11$120", "nytman$60", "a_manager_with_a_very_long_username$30", "manager8$30"]);
    expect(fixture.requests).toHaveLength(1);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`BETA.1 Beta Features is a section of its own below Commissioner at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const diagnostics = await prepare(page, commissionerFixture());
    await openCommissioner(page);
    const beta = page.locator("#betaSection"), commissioner = page.locator("#commissionerSection"), tools = beta.locator("> .trade-desk-tools > details"), title = page.locator("#titleProfileSection"), deals = page.locator("#bestDealsSection");
    const isOpen = (target, open) => expect(target).toHaveJSProperty("open", open);
    await expect(beta.locator("> summary .section-title")).toHaveText("Beta Features");
    expect((await beta.boundingBox()).y).toBeGreaterThan((await commissioner.boundingBox()).y);
    await expect(commissioner.locator(".trade-desk-tools")).toHaveCount(0);
    await beta.locator("> summary").focus();
    await page.keyboard.press("Enter");
    await expect(tools.locator("> summary .section-title")).toHaveText(["Best Deals", "Title Profile"]);
    expect((await tools.locator("> summary").evaluateAll(all => all.map(row => row.getBoundingClientRect().height))).every(height => height >= 44 && height < 76)).toBe(true);
    // One tool open at a time, and its header stays in view, not the section's as well.
    await title.locator("> summary").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#titleProfileBody")).not.toBeEmpty();
    await expect(beta.locator("> summary")).toHaveCSS("position", "static");
    await expect(title.locator("> summary")).toHaveCSS("position", "sticky");
    await deals.locator("> summary").click();
    await isOpen(title, false);
    await isOpen(beta, true);
    expect(await noSideways(page)).toBe(true);
    expect(await page.evaluate(() => [...document.querySelectorAll("#betaSection *")].every(item => item.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);
    // Another section closes it, and the tool inside ends its work.
    await commissioner.locator("> summary").click();
    await isOpen(beta, false);
    await isOpen(deals, false);
    await expect(page.locator("#bestDealsBody")).toBeEmpty();
    // A way back to a tool opens the section around it.
    await page.evaluate(() => SCCNav.openSection("titleProfileSection"));
    await expect(title.locator("> summary")).toBeVisible();
    await isOpen(commissioner, false);
    await beta.getByRole("button", { name: "Close Beta Features" }).click();
    await isOpen(beta, false);
    await isOpen(title, false);
    await expect(page.locator("body")).not.toContainText("Premium");
    expect(diagnostics.errors).toEqual([]);
  });
}

test("BETA.1 who tests the tools but runs no leagues sees Beta Features without Commissioner", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { diagnostics, section } = await openTitle(page, titleFixture());
  await expect(section.locator("> summary")).toBeVisible();
  await expect(page.locator("#commissionerSection")).toBeHidden();
  // Another account in the same visit: both are gone.
  await page.evaluate(() => { loadedUsername = "somebody-else"; renderBestDeals(); renderTitleProfile(); });
  await expect(page.locator("#betaSection")).toBeHidden();
  expect(diagnostics.errors).toEqual([]);
});

test("COMMISSIONER.1 is hidden for everyone else, and says when it can't check a league", async ({ page }) => {
  const fixture = commissionerFixture({ failing: new Set(["users"]) }), diagnostics = await prepare(page, fixture);
  await openCommissioner(page, "skol33");
  await expect(page.locator("#portfolioAllPicks")).toBeVisible();
  await expect(page.locator("#commissionerSection")).toBeHidden();
  expect(fixture.requests).toEqual([]);
  // Another account in the same visit.
  await page.locator("#accountChip").click();
  await expect(page.locator("#accountVersion")).toHaveText(`Version ${require("./version.js")}`);
  await expect(page).toHaveTitle(`Sleeper Command Center v${require("./version.js")}`);
  await page.locator("#accountSwitch").click();
  await page.locator("#sleeperUsername").fill("nytman");
  await page.locator("#loadButton").click();
  const section = page.locator("#commissionerSection");
  await section.locator("summary").first().click();
  await expect(section).toContainText("1 league could not be checked.");
  await expect(section).not.toContainText("You don't run");
  fixture.failing.clear();
  await section.getByRole("button", { name: "Try again" }).click();
  await expect(section.locator(".commissioner-row")).toHaveCount(3);
  expect(diagnostics.errors).toEqual([]);
});

test("COMMISSIONER.1 leaves out leagues that someone else runs", async ({ page }) => {
  const fixture = commissionerFixture({ runs: null });
  await prepare(page, fixture);
  await openCommissioner(page);
  const section = page.locator("#commissionerSection");
  await section.locator("summary").first().click();
  await expect(section).toContainText("You don't run a dynasty league this season.");
  await expect(section.locator(".commissioner-row")).toHaveCount(0);
});

test("COMMISSIONER.1 shows the bonus pick, top seeds and jackpot of a league that has them", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 1000 });
  const fixture = commissionerFixture(), users = fixture.sleeperRoute;
  fixture.league = { ...fixture.league, season: "2026", previous_league_id: "90" };
  fixture.brackets.losers = [{ r: 1, m: 1, t1: 2, t2: 5, w: 5, l: 2 }, { r: 2, m: 2, t1: 7, t2: 5, w: null, l: null, p: 1 }];
  fixture.sleeperRoute = path => path === "/v1/league/90/rosters" ? [{ roster_id: 8, owner_id: "200" }]
    : path === "/v1/league/90/winners_bracket" ? [{ r: 3, m: 6, t1: 8, t2: 2, w: 8, l: 2, p: 1 }] : users(path);
  const diagnostics = await prepare(page, fixture);
  await page.route("**/commissioner_leagues.js", route => route.fulfill({ contentType: "application/javascript", body:
    `globalThis.SCCCommissionerLeagues = { username: "nytman", usual: { first: 120, second: 60, third: 30, points: 30 }, leagues: {
      "Office Dynasty League": { bonus: true, prizes: { third: 0, bye: 50 }, jackpot: { yearly: 60, since: 2025 } } } };` }));
  await openCommissioner(page);
  const section = page.locator("#commissionerSection");
  await section.locator("summary").first().click();
  const box = section.locator("[data-commissioner='100']");
  await box.locator("summary").click();
  await expect(box.locator("tbody tr").last()).toHaveText("13manager5 or manager7Bonus");
  await expect(box).toContainText("bonus pick for the winner of the consolation bracket");
  await expect(box.locator(".commissioner-prizes li")).toHaveText([/^1st place/, /^2nd place/, "Top 2 seednytman$50", "Top 2 seedmanager11$50", /^Most points/, "JackpotIf nytman wins again$120"]);
  await expect(box.locator("tbody tr").filter({ hasText: "nytman" }).getByRole("img", { name: "Top 2 seed" })).toBeVisible();
  // 3rd place wins nothing here, so nobody is marked as playing for it.
  await expect(box.getByRole("img", { name: "Playing for 3rd" })).toHaveCount(0);
  await expect(section).not.toContainText("Was it renamed?");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)).toBe(false);
  // Out of the final: the pot goes on, with next year's amount.
  await expect(box).not.toContainText("Nobody can win");
  await page.evaluate(() => { commissionerState.members.get("100").champion = "o4"; renderCommissioner(); });
  await expect(box.locator(".commissioner-prizes li").last()).toHaveText("JackpotNot won this year$120");
  await expect(box).toContainText("Nobody can win the jackpot this year. In 2027 it is $180, if this year's champion wins again.");
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

// COMMISSIONER.3 — starters who could not play. Week 13 of a 14-week season; the
// Jets are on bye, and the Eagles have played already.
function lineupFixture() {
  const fixture = commissionerFixture(), known = fixture.sleeperRoute, requests = [];
  const person = (id, full_name, team, injury_status = null) => ({ ...player, player_id: id, full_name, team, injury_status });
  const starters = { 1: ["1"], 2: ["2", "0"], 3: ["3"], 4: ["4"], 5: ["5"], 6: ["6"], 7: ["7"], 8: ["8"], 9: ["9"] };
  fixture.rosters.forEach(row => { row.starters = starters[row.roster_id] || ["1"]; row.players = row.starters.filter(id => id !== "0"); });
  const past = {
    1: { 1: ["1"], 2: ["2", "3"], 5: ["4"], 6: ["4"] },
    2: { 2: ["2", "0", "4"], 3: ["6"], 5: ["5"], 8: ["10"], 9: ["10"] }
  };
  // Week 2: manager7 benches 9 (14 points) for 1 (5); 8 was questionable. manager8 starts a
  // passer without a projection. manager9 does too, but has only 1 on the bench.
  const bench = { 1: {}, 2: { 7: ["8", "9"], 8: ["9"] } }, points = { 1: 5, 8: 30, 9: 14 };
  return Object.assign(fixture, { requests, failing: new Set(), getNFLWeek: () => 13, gameDateOverrides: { "2026-13-0": "2026-12-02" },
    league: { ...fixture.league, settings: { ...fixture.league.settings, playoff_week_start: 15 } },
    status: { through: 2, squad: ["5"], players: { 1: "AA", 2: "BI", 3: "OA", 4: "LL", 5: "AP", 6: "A?", 8: "AQ", 9: "AA", 10: "AA" } },
    players: Object.fromEntries([person("1", "Healthy Starter", "MIN", "Questionable"), person("2", "Bye Week Player With A Long Name", "NYJ"), person("3", "Out Before Sunday", "MIN", "Out"),
      person("4", "Free Agent", null), person("5", "Squad Player", "MIN"), person("6", "Hurt In The Game", "PHI", "Out"), person("7", "Out On Thursday", "PHI", "IR"),
      person("8", "Suspended Player", "MIN", "Sus"), person("9", "Doubtful Player", "MIN", "Doubtful"), { ...person("10", "Backup Passer", "MIN"), position: "QB" }].map(row => [row.player_id, row])),
    sleeperRoute: path => {
      const week = path.match(/^\/v1\/league\/100\/matchups\/(\d+)$/)?.[1];
      if (path === "/v1/stats/nfl/regular/2026/13") return fixture.failing.has("stats") ? "FAIL" : { 6: { gp: 1 }, 7: { gms_active: 1 } };
      const projected = path.match(/^\/v1\/projections\/nfl\/regular\/2026\/(\d+)$/)?.[1];
      if (projected) return fixture.failing.has(`p${projected}`) ? "FAIL" : projected !== "2" ? {} : Object.fromEntries(Object.entries(points).map(([id, rec]) => [id,
        { pts_ppr: rec, rec, pass_yd: 0, pass_td: 0, pass_int: 0, rec_yd: 0, rec_td: 0, rush_yd: 0, rush_td: 0, fum_lost: 0 }]));
      if (week > 2) return undefined;
      if (week) {
        requests.push(week);
        return fixture.failing.has(week) ? "FAIL" : fixture.rosters.map(row => ({ roster_id: row.roster_id, matchup_id: 1, starters: past[week][row.roster_id] || ["1"], players: [...(past[week][row.roster_id] || []), "1", ...(bench[week][row.roster_id] || [])] }));
      }
      return known(path);
    } });
}

for (const width of [320, 390, 1280]) {
  test(`COMMISSIONER.3 alerts about this week's starters and counts the finished weeks at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    const fixture = lineupFixture(), diagnostics = await prepare(page, fixture);
    await openCommissioner(page, "nytman", fixture.status);
    const section = page.locator("#commissionerSection");
    await section.locator("summary").first().click();
    const alerts = section.locator("[data-commissioner=alerts]"), count = section.locator("[data-commissioner=lineups]");
    await expect(section.locator(".commissioner-row").first()).toHaveAttribute("data-commissioner", "alerts");
    // Open from the start; who was hurt in his game, doubtful or questionable is no alert.
    await expect(alerts.locator("summary")).toHaveText(/Week 13 alerts\s*6 managers/);
    await expect(alerts.locator(".lineup-manager")).toHaveText([
      /^manager2Bye Week Player With A Long NamebyeEmpty slot$/, /^manager3Out Before Sundayout · Sun 12:00 PM$/, /^manager4Free Agentno NFL team$/,
      /^manager5Squad Playerpractice squad · Sun 12:00 PM$/, /^manager7Out On Thursdayinjured reserve · game started$/, /^manager8Suspended Playerreserve list · Sun 12:00 PM$/
    ]);

    await expect(count.locator("summary").first()).toHaveText(/Lineup report\s*5 avoidable/);
    await count.locator("summary").first().focus();
    await page.keyboard.press("Enter");
    const people = count.locator(".lineup-person");
    await expect(people.locator("summary")).toHaveText(["manager22 avoidable", "manager51 avoidable", "manager71 avoidable", "manager81 avoidable", "a_manager_with_a_very_long_username0 avoidable"]);
    await people.nth(0).locator("summary").click();
    // The report card first. The healthy bench player fits one of the two spots each week.
    const card = people.nth(0).locator(".report-card");
    await expect(card.locator(".report-facts div")).toHaveText(["Red2Healthy replacement on the bench2 of 2 lineups", "Orange0Much better player on the bench0 of 2 lineups", "Yellow3No replacement, or a late scratch2 of 2 lineups"]);
    await expect(card.getByRole("img", { name: "Week 1: 1 red, 1 yellow; Week 2: 1 red, 2 yellow" })).toBeVisible();
    // A week has one box per color, so each color adds up to its number above.
    await expect(card.locator(".report-league")).toHaveText(/2 avoidable$/);
    await expect(card.locator(".report-weeks .is-red")).toHaveText(["1", "1"]);
    await expect(card.locator(".report-weeks .is-yellow")).toHaveText(["1", "2"]);
    await expect(card.locator(".report-line")).toHaveText(["Worst lineupWeek 2, 1 avoidable", "Could not playinjured reserve 1 · empty slot 1 · late scratch 1 · bye 1 · out 1", "Started againBye Week Player With A Long Name 2×"]);
    // Then week by week: words tell the difference as well as the color.
    await expect(people.nth(0).locator(".lineup-week")).toHaveText([
      /^Week 2.*RedBye Week Player With A Long Nameinjured reserveYellowEmpty slotno replacementYellowFree Agentlate scratch$/, /^Week 1.*RedBye Week Player With A Long NamebyeYellowOut Before Sundayout · no replacement$/]);
    await people.nth(4).locator("summary").click();
    await expect(people.nth(4).locator(".report-weeks .is-yellow")).toHaveText(["1"]);
    await expect(people.nth(4)).not.toContainText("Worst lineup");
    // A much better player on the bench has a mark of his own, with the projected gap.
    for (const [i, line] of [[2, "OrangeHealthy Starterover Doubtful Player +9.0"], [3, "OrangeBackup Passerover Doubtful Player +14.0"]]) {
      await people.nth(i).locator("summary").click();
      await expect(people.nth(i).locator(".lineup-starters li")).toHaveText([line]);
      await expect(people.nth(i).locator(".report-weeks .is-orange")).toHaveText(["1"]);
    }
    await expect(count).toContainText("1 starter could not be checked and is not counted.");
    await expect(count).toContainText("Weeks 1–2 of the regular season");
    // A redraw keeps what is open, and nothing is requested again.
    await page.evaluate(() => renderDashboard());
    await expect(people.nth(0).locator(".lineup-week")).toHaveCount(2);
    // The same by week, and back.
    await count.getByRole("button", { name: "By week" }).click();
    await expect(count.getByRole("button", { name: "By week" })).toBeFocused();
    await expect(people).toHaveText([/^Week 24 avoidable/, /^Week 11 avoidable/]);
    await people.nth(0).locator("summary").click();
    await expect(people.nth(0).locator(".lineup-league")).toHaveCount(1);
    await expect(people.nth(0).locator(".lineup-manager")).toHaveText([/^manager2RedBye Week Player.*late scratch$/, "manager5RedSquad Playerpractice squad", "manager7OrangeHealthy Starterover Doubtful Player +9.0", "manager8OrangeBackup Passerover Doubtful Player +14.0"]);
    await count.getByRole("button", { name: "By manager" }).click();
    await expect(people.nth(0).locator(".lineup-week")).toHaveCount(2);
    expect(await page.evaluate(() => [document.documentElement.scrollWidth > innerWidth + 1,
      [...document.querySelectorAll(".lineup-starters li, .lineup-person > summary, .report-card div, .report-card dd, .report-line")].filter(line => line.scrollWidth > line.clientWidth + 1).length])).toEqual([false, 0]);
    expect(fixture.requests.sort()).toEqual(["1", "2"]);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("COMMISSIONER.3 keeps finished weeks, and says what is missing", async ({ page }) => {
  const fixture = lineupFixture(), diagnostics = await prepare(page, fixture);
  fixture.failing.add("2").add("stats");
  await openCommissioner(page, "nytman", fixture.status);
  const section = page.locator("#commissionerSection"), count = section.locator("[data-commissioner=lineups]"), alerts = section.locator("[data-commissioner=alerts]");
  await section.locator("summary").first().click();
  // Without the scores nobody knows who played in the game that started.
  await expect(alerts).toContainText("2 starters could not be checked after kickoff.");
  await expect(alerts).not.toContainText("Out On Thursday");
  await count.locator("summary").first().click();
  await expect(count.locator("summary").first()).toContainText("1 avoidable");
  await expect(count).toContainText("1 lineup week could not be loaded and is missing from the count.");
  // Nor does a week count without its projections.
  fixture.failing.delete("2");
  fixture.failing.add("p2");
  await count.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => fixture.requests.length).toBe(3);
  await expect(count).toContainText("1 lineup week could not be loaded");
  fixture.failing.clear();
  await count.getByRole("button", { name: "Try again" }).click();
  await expect(count.locator("summary").first()).toContainText("5 avoidable");
  expect(fixture.requests).toEqual(["1", "2", "2", "2"]);
  // The next visit asks for no finished week.
  await page.reload();
  await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
  if (!await section.evaluate(box => box.open)) await section.locator("summary").first().click();
  await expect(count.locator("summary").first()).toContainText("5 avoidable");
  expect(fixture.requests).toHaveLength(4);
  expect(diagnostics.errors).toEqual([]);
});

test("COMMISSIONER.3 without the status file, before Week 1 is over, and in best ball", async ({ page }) => {
  const fixture = lineupFixture(), diagnostics = await prepare(page, fixture);
  fixture.status.fail = true;
  await openCommissioner(page, "nytman", fixture.status);
  const section = page.locator("#commissionerSection"), count = section.locator("[data-commissioner=lineups]");
  await section.locator("summary").first().click();
  await expect(count.locator("summary").first()).toContainText("Unavailable");
  // This week's alerts don't need it, except for practice squads.
  await expect(section.locator("[data-commissioner=alerts] summary")).toContainText("5 managers");
  await count.locator("summary").first().click();
  // The file of last season.
  Object.assign(fixture.status, { fail: false, season: 2025 });
  await count.getByRole("button", { name: "Try again" }).click();
  await expect(count.locator("summary").first()).toContainText("No finished week yet");
  await expect(count).toContainText("The count starts when Week 1 is over.");
  expect(fixture.requests).toEqual([]);
  await page.evaluate(() => { leagueData[0].league.settings.best_ball = 1; renderDashboard(); });
  await expect(count).toHaveCount(0);
  await expect(section.locator(".commissioner-row")).toHaveCount(2);
  expect(diagnostics.errors).toEqual([]);
});

// ---- BEST-DEALS.1: trades that favor me, by manager -------------------------------------------

// The league of partnersFixture, seen by a member. Team 3 has a receiver of 23 who
// scores more than his price. Last season is league 99. The manager of team 4 made
// six trades, and has my receiver (102) in four other leagues.
const DEALS_DAY = Date.parse(fixedDate) - 10 * 86400000;
function dealsFixture({ fail = () => false } = {}) {
  const fixture = partnersFixture(), inner = fixture.sleeperRoute, asked = [];
  const row = id => fixture.market.periods[0].rows.find(entry => entry.id === id);
  row("302").value = 330;
  fixture.players["302"].age = 23;
  fixture.seasonStats.find(stat => stat.player_id === "302").stats.rec = 230;
  row("402").value = 480;
  fixture.market.periods[0].rows.sort((a, b) => b.value - a.value);
  fixture.league = { ...fixture.league, previous_league_id: "99" };
  const trade = (n, week, adds, extra = {}) => ({ type: "trade", status: "complete", transaction_id: `t${week}-${n}`, status_updated: DEALS_DAY, creator: "o2",
    roster_ids: [2, 4], adds, draft_picks: [], waiver_budget: [], ...extra });
  const others = [1, 2, 3, 4].map(n => ({ league_id: `90${n}`, name: `Other ${n}`, season: "2026", status: "in_season", settings: { type: 2 }, scoring_settings: {}, roster_positions: ["QB"] }));
  fixture.sleeperRoute = path => {
    if (/transactions|\/user\/o\d|\/league\/(99|90\d)\//.test(path)) asked.push(path);
    if (fail(path)) return "FAIL";
    if (path === "/v1/league/100/transactions/3") return [1, 2, 3].map(n => trade(n, 3, { 402: 2, 202: 4, 203: 4 }));
    if (path === "/v1/league/99/transactions/5") return [1, 2].map(n => trade(n, 5, { 402: 2, 202: 4 }));
    if (/^\/v1\/league\/(99|100|90\d)\/transactions\/\d+$/.test(path)) return path.endsWith("901/transactions/2") ? [trade(1, 2, { 100: 1, 102: 2 }, { roster_ids: [1, 2] })] : [];
    if (path === "/v1/league/99/rosters") return fixture.rosters;
    if (path === "/v1/league/99") return { season: "2025", previous_league_id: "98" };
    if (path === "/v1/user/o4/leagues/nfl/2026") return others;
    if (/^\/v1\/user\/o\d\/leagues\/nfl\/2026$/.test(path)) return [];
    if (/^\/v1\/league\/90\d\/rosters$/.test(path)) return Array.from({ length: 10 }, (_, i) => ({ roster_id: i + 1, owner_id: i ? `z${i}` : "o4", players: i ? [] : ["102"] }));
    return inner(path);
  };
  return { fixture, asked };
}

async function openDeals(page, options, username = "browser-test") {
  const { fixture, asked } = dealsFixture(options), diagnostics = await prepare(page, fixture);
  const deals = require("./best_deals.js"), source = require("node:fs").readFileSync(require.resolve("./best_deals.js"), "utf8");
  await page.route("**/best_deals.js", route => route.fulfill({ status: 200, contentType: "text/javascript",
    body: source.replace(/const members = new Set\(\[.*?\]\)/, `const members = new Set(["${deals.code(username)}"])`) }));
  await page.route("**/player_market_values.json", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture.market) }));
  await page.route("**/player_value_history.jsonl", route => route.fulfill({ status: 200, contentType: "application/octet-stream",
    body: JSON.stringify({ date: new Date(DEALS_DAY - 86400000).toISOString().slice(0, 10), values: { 402: 480, 202: 500, 203: 200, 100: 900, 102: 420 } }) }));
  await loadRecommendationDashboard(page);
  await openBetaTools(page);
  const section = page.locator("#bestDealsSection");
  return { diagnostics, section, asked, row: owner => section.locator(`[data-deal="${owner}"]`) };
}
// The line is hidden before the work starts too, so the deals have to be there.
const dealsDone = async section => {
  await section.page().waitForFunction(() => !dealsRunning && tradeSuggestionLeagues().every(item => savedDeals(item) !== null), null, { timeout: 20000 });
  await expect(section.locator(".deal-work")).toBeHidden({ timeout: 20000 });
};

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`BEST-DEALS.1 a manager's profile, a deal in my favor, the calculator and back at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics, section, asked, row } = await openDeals(page);
    // Nothing is read before the section opens.
    expect(asked).toEqual([]);
    await section.locator("summary").first().focus();
    await page.keyboard.press("Enter");
    await dealsDone(section);
    await expect(section.locator("#bestDealsSummary")).toHaveText("1 deal with 1 manager");
    const him = row("o4"), toggle = him.locator(".suggest-toggle");
    await expect(toggle).toContainText("1 deal · trades often · likes Team1 Player2");
    await expect(toggle.locator(".suggest-count")).toHaveText("+129value");
    expect((await toggle.boundingBox()).height).toBeGreaterThanOrEqual(44);

    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toBeFocused();
    await dealsDone(section);
    const facts = him.locator(".deal-facts dd");
    await expect(facts).toHaveText(["5 in 2 seasons of the leagues you share, since 2025 (trades often). 1 this season in 4 other leagues.",
      /^Got \d+% more than they gave on average, in 6 trades\. 0 of 5 accepted offers cost them over 10%\.$/,
      "Gave one for several 3×.", "Got 1 QB, 5 WRs, 3 TEs. Gave 6 WRs.", "Team1 Player2 (4) of 5 leagues; 0.7 is usual."]);
    const deal = him.locator(".target-league");
    await expect(deal).toHaveCount(1);
    await expect(deal.locator(".deal-gain")).toHaveText("+129 value for you, 15% in your favor");
    await expect(deal).toContainText("Your goal here: Win now (2026).");
    await expect(deal.locator(".deal-pitch li").first()).toHaveText("They seem to like Team1 Player2: 4 of 5 leagues, where 0.7 is usual.");
    await expect(deal.locator(".partner-effect").nth(1)).toHaveText(/^They: \+\d/);
    expect(await noSideways(page)).toBe(true);
    expect(await page.evaluate(() => [...document.querySelectorAll("#bestDealsSection *")].every(item => item.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);

    // The calculator agrees, and its way back leads here.
    const open = deal.getByRole("button", { name: /^Open in calculator/ });
    await open.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".trade-verdict h3")).toHaveText(/leans|favors|Leans/i);
    await expect(page.locator(".trade-verdict p").first()).toContainText("129");
    await page.getByRole("button", { name: "Back to Best Deals" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#tabbtn-teams")).toHaveAttribute("aria-selected", "true");
    await expect(open).toBeFocused();
    await expect(open).toBeInViewport();
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);

    // Finished weeks and other managers' leagues are not asked for again.
    const first = asked.length;
    await page.reload();
    await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
    await openBetaTools(page);
    await section.locator("summary").first().click();
    await expect(row("o4")).toBeVisible();
    await dealsDone(section);
    expect(asked.slice(first)).toEqual(["/v1/league/100/transactions/12", "/v1/league/100/transactions/13"]);
  });
}

test("BEST-DEALS.1 Could rise lists young players who score above their price, and who has them", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const { diagnostics, section } = await openDeals(page);
  await section.locator("summary").first().click();
  await dealsDone(section);
  // The fixture has no trade for him, so one of the other deals becomes his.
  await page.evaluate(() => {
    const entries = savedDeals(tradeSuggestionLeagues()[0]), [idea] = entries.find(entry => entry.ideas.length).ideas;
    const third = entries.find(entry => entry.owner === "o3");
    third.rise.set("302", { ...idea, value: 40, pct: .15, gets: third.team.pieces().pieces.filter(piece => piece.id === "302") });
  });
  const view = section.getByRole("button", { name: "Could rise" });
  await view.focus();
  await page.keyboard.press("Enter");
  await expect(view).toBeFocused();
  await expect(view).toHaveAttribute("aria-pressed", "true");
  await expect(section).toContainText("A hint, not a forecast");
  // Only players with a trade have a row, with their trades counted. The others are
  // named in one closed line. The receiver of 29 scores above his price too, and is in neither.
  const rows = section.locator("[data-rise]"), row = rows.first(), rest = section.locator(".partner-more");
  await expect(rows).toHaveCount(1);
  await expect(row).toHaveAttribute("data-rise", "302");
  await expect(row.locator(".suggest-count")).toHaveText("1trade");
  await expect(row).toContainText("Team3 Player2 WR · 23 · value 245");
  await expect(row).toContainText("Scores WR3, priced WR4 · best +40 value");
  await expect(rest.locator("summary")).toHaveText("1 more player could rise, without a trade for now");
  await expect(rest.locator("li")).toBeHidden();
  await rest.locator("summary").click();
  await expect(rest.locator("li")).toHaveText("Team2 Player2WR · 25 · value 103");
  await row.locator(".suggest-toggle").click();
  const deal = row.locator(".target-league");
  await expect(deal).toContainText("Third has him");
  // The row says why he could rise, so the trade does not.
  await expect(deal).not.toContainText("could rise");
  // A trade that does little for the other team says so. Four trades: three, then the rest.
  await page.evaluate(() => {
    const entry = savedDeals(tradeSuggestionLeagues()[0]).find(one => one.owner === "o3");
    entry.rise.set("302", { ...entry.rise.get("302"), value: undefined, little: true });
    const rows = riseRows;
    window.riseRows = () => rows().map(one => one.id === "302" ? { ...one, leagues: [entry, entry, entry, entry] } : one);
    drawBestDeals();
  });
  await expect(deal.first().locator(".deal-gain")).toHaveText("Fair trade by market value, helps you more than them");
  await expect(deal).toHaveCount(3);
  await row.getByRole("button", { name: "Show 1 more" }).click();
  await expect(deal).toHaveCount(4);
  await deal.first().getByRole("button", { name: /^Open in calculator/ }).click();
  await expect(tradeSide(page, 1)).toContainText("Team3 Player2");
  await page.getByRole("button", { name: "Back to Best Deals" }).click();
  await expect(view).toHaveAttribute("aria-pressed", "true");
  await expect(deal.first().getByRole("button", { name: /^Open in calculator/ })).toBeFocused();
  expect(await noSideways(page)).toBe(true);
  expect(diagnostics.errors).toEqual([]);
});

test("BEST-DEALS.1 the time of year shows in Buy Now, Sell Now and Best Deals, and only when something usually moves", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const { diagnostics, section } = await openDeals(page);
  await section.locator("summary").first().click();
  await dealsDone(section);
  // Only one section is open at a time.
  const note = async id => {
    await page.evaluate(name => SCCNav.openSection(name), `${id}Section`);
    await expect(page.locator(`#${id}Body`)).not.toContainText("Looking through");
    await page.evaluate(() => { drawTradeTargets(); drawBestDeals(); });
    return page.locator(`#${id}Body .market-season`);
  };
  // January: 1sts to buy, old backs to sell, both in Best Deals.
  await page.evaluate(() => { const { on, of } = SCCMarketCalendar, day = new Date(2027, 0, 5); Object.assign(SCCMarketCalendar, { on: () => on(day), of: piece => of(piece, day) }); });
  const firsts = "1sts gained 0 to 11% from mid-December to mid-April", backs = "running backs of 27 or older lost 7 to 13% from December to mid-March", end = " (against other players, last four years).";
  for (const [id, text] of [["buyNow", firsts], ["sellNow", backs], ["bestDeals", `${firsts}; ${backs}`]]) {
    await expect(await note(id)).toHaveText(`Time of year: ${text}${end}`);
    expect(await noSideways(page)).toBe(true);
  }
  // A rookie counts as one: in fall rookies usually gain.
  expect(await page.evaluate(() => {
    const [id] = Object.keys(playerDatabase), { SEASONS } = SCCMarketCalendar, years = playerDatabase[id].years_exp;
    Object.assign(SCCMarketCalendar, { of: piece => SEASONS.find(season => season.key === "rookies" && season.test(piece)) || null });
    return [0, 1, null].map(value => { playerDatabase[id].years_exp = value; const found = pieceSeason({ id, position: "WR", age: 22 })?.key || ""; playerDatabase[id].years_exp = years; return found; });
  })).toEqual(["rookies", "", ""]);
  await page.evaluate(() => Object.assign(SCCMarketCalendar, { on: () => [] }));
  for (const id of ["buyNow", "sellNow", "bestDeals"]) await expect(await note(id)).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
});

for (const width of [320, 1280]) {
  test(`LEAGUE-LOGO.1 an open league shows its logo above its place, and nothing without one at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const fixture = outlookFixture();
    fixture.league.avatar = "logo123";
    const { diagnostics, outlook } = await openOutlook(page, fixture);
    await page.route("https://sleepercdn.com/avatars/logo123", route => route.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9" fill="red"/></svg>' }));
    await page.evaluate(() => { togglePortfolioLeague("100"); togglePortfolioLeague("100"); });
    const detail = page.locator("#portfolio-detail-100"), logo = detail.locator(".portfolio-league-logo");
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute("alt", "");
    const box = await logo.boundingBox(), place = await outlook.locator(".outlook-place").boundingBox();
    expect(box.width).toBe(62);
    expect(box.y + box.height).toBeLessThanOrEqual(place.y + 1);
    expect(Math.abs(box.x + box.width - place.x - place.width)).toBeLessThanOrEqual(2);
    expect(await noSideways(page)).toBe(true);
    // With an old portfolio.css in the browser's cache it is just as small, and on the right.
    await page.evaluate(() => { for (const sheet of document.styleSheets) if (/portfolio\.css/.test(sheet.href || "")) for (let i = sheet.cssRules.length; i--;) if (sheet.cssRules[i].cssText.includes("league-logo")) sheet.deleteRule(i); });
    const old = await logo.boundingBox(), panel = await detail.boundingBox();
    expect([old.width, old.height]).toEqual([62, 62]);
    expect(old.x).toBeGreaterThan(panel.x + panel.width / 2);
    // A picture that does not load, an odd id and no picture leave no gap.
    await logo.evaluate(image => image.dispatchEvent(new Event("error")));
    await expect(logo).toHaveCount(0);
    for (const avatar of [null, "../x"]) {
      expect(await page.evaluate(value => { const head = document.createElement("div"); appendLeagueLogo(head, { avatar: value }); return head.childElementCount; }, avatar)).toBe(0);
    }
    expect(diagnostics.errors).toEqual([]);
  });
}

test("SPEED.1 the large files load next to the rosters, and prices and schedule checks are not worked out again", async ({ page }) => {
  const diagnostics = await prepare(page, partnersFixture()), order = [], modes = {};
  page.on("request", request => order.push(new URL(request.url()).pathname));
  await page.addInitScript(() => { const real = window.fetch; window.fetch = (url, options) => { (window.__modes ||= {})[String(url)] = options?.cache; return real(url, options); }; });
  // The leagues answer late: the player list and season stats are asked for before that.
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route(/\/leagues\/nfl\/\d+$/, async route => { await held; await route.fallback(); });
  const loading = loadRecommendationDashboard(page);
  await expect.poll(() => order.some(path => path.endsWith("/players/nfl")) && order.some(path => /\/stats\/nfl\/\d+$/.test(path))).toBe(true);
  expect(order.some(path => path.endsWith("/rosters"))).toBe(false);
  release();
  await loading;
  Object.assign(modes, await page.evaluate(() => window.__modes));
  // Asked again each time, but not downloaded again when nothing changed; all else is never kept.
  expect(modes[Object.keys(modes).find(url => url.endsWith("/players/nfl"))]).toBe("no-cache");
  expect(modes[Object.keys(modes).find(url => url.endsWith("/rosters"))]).toBe("no-store");
  const checks = await page.evaluate(async () => {
    const broken = new Map(currentSchedule);
    Object.assign(broken, { week: currentSchedule.week, byeTeams: currentSchedule.byeTeams });
    const before = hasVerifiedNFLSchedule(broken.week, broken);
    broken.clear();
    await null;
    await null;
    return { before, after: hasVerifiedNFLSchedule(broken.week, broken), otherWeek: hasVerifiedNFLSchedule(currentSchedule.week + 1, currentSchedule) };
  });
  expect(checks).toEqual({ before: true, after: false, otherWeek: false });
  expect(diagnostics.errors).toEqual([]);
});

test("BEST-DEALS.1 is hidden from other usernames and asks for nothing", async ({ page }) => {
  const { diagnostics, section, asked } = await openDeals(page, {}, "someone-else");
  await expect(section).toBeHidden();
  await page.evaluate(() => { document.querySelector("#bestDealsSection").open = true; });
  await page.waitForTimeout(300);
  await expect(section).toBeHidden();
  await expect(section.locator("#bestDealsBody")).toBeEmpty();
  expect(asked).toEqual([]);
  expect(diagnostics.errors).toEqual([]);
});

test("BEST-DEALS.1 keeps its deals when past trades and other leagues do not load, and says so", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { diagnostics, section, row } = await openDeals(page, { fail: path => /transactions|\/user\/o4\//.test(path) });
  await section.locator("summary").first().click();
  const him = row("o4");
  await him.locator(".suggest-toggle").click();
  await expect(section.locator(".deal-work")).toHaveText(/^Sleeper is not answering as usual\. Reading goes on at \d+:\d\d [AP]M\.$/, { timeout: 20000 });
  await expect(him.locator(".deal-facts")).toContainText("Too little to judge: 0 trades with known values, 5 needed.");
  await expect(him.locator(".deal-facts")).toContainText("Their other leagues did not load.");
  await expect(him).toContainText("Some weeks could not be read, so counts may be low.");
  await expect(him.locator(".target-league")).toHaveCount(1);
  expect(diagnostics.errors).toEqual([]);
});

test("TRADE-RECORD.1 when Sleeper refuses, Best Deals stops asking, says until when, keeps what it read and goes on afterwards", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  // Refused after a few weeks of trades, until the test says otherwise.
  let read = 0, refuse = true;
  const { diagnostics, section, asked, row } = await openDeals(page, { fail: path => /transactions/.test(path) && refuse && ++read > 4 });
  await section.locator("summary").first().click();
  const work = section.locator(".deal-work");
  await expect(work).toHaveText(/^Sleeper is not answering as usual\. Reading goes on at/, { timeout: 20000 });
  const during = asked.length;
  await expect(row("o4")).toBeVisible();
  // Closing and opening, or a reload of the page's other data, asks for nothing more.
  await section.locator("summary").first().click();
  await section.locator("summary").first().click();
  await expect(work).toHaveText(/^Sleeper is not answering as usual/);
  expect(asked.length).toBe(during);
  expect(during).toBeLessThan(12);
  const kept = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("scc_deal_trades_v1"))).flatMap(league => Object.keys(league.weeks)).length);
  expect(kept).toBe(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // The rest is over.
  refuse = false;
  await page.evaluate(() => { localStorage.removeItem("scc_sleeper_rest_v1"); });
  await section.locator("summary").first().click();
  await section.locator("summary").first().click();
  await dealsDone(section);
  await row("o4").locator(".suggest-toggle").click();
  await expect(row("o4").locator(".deal-facts")).toContainText("5 in 2 seasons of the leagues you share", { timeout: 20000 });
  // Nothing that was read before was asked again, except the two newest weeks.
  const weeks = asked.slice(during).filter(path => path.startsWith("/v1/league/99/transactions/") && asked.slice(0, during).includes(path));
  expect(weeks.length).toBeLessThanOrEqual(2);
  expect(diagnostics.errors).toEqual([]);
});

test("TRADE-RECORD.1 after a rest Best Deals goes on by itself", async ({ page }) => {
  // Rests last three seconds here instead of 15 minutes.
  await page.addInitScript(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, text) {
      return save.call(this, key, key === "scc_sleeper_rest_v1" ? String(performance.timeOrigin + performance.now() + 3000) : text);
    };
  });
  let read = 0;
  const { diagnostics, section, row } = await openDeals(page, { fail: path => /transactions/.test(path) && ++read > 4 && read < 8 });
  await section.locator("summary").first().click();
  await expect(section.locator(".deal-work")).toHaveText(/^Sleeper is not answering as usual/, { timeout: 20000 });
  await dealsDone(section);
  await row("o4").locator(".suggest-toggle").click();
  await expect(row("o4").locator(".deal-facts")).toContainText("5 in 2 seasons of the leagues you share", { timeout: 20000 });
  await expect(row("o4")).not.toContainText("Some weeks could not be read");
  expect(diagnostics.errors).toEqual([]);
});

// ---- TRADE-RECORD.2: how my trades turned out -------------------------------------------------

// One league since 2024: 98, 99 and now 100, in Week 13 of 2026. My trades:
//   2026-10-07  tight end for tight end, of less value since
//   2026-09-20  between three teams: no grade
//   2025-11-12  for a player without a price: no grade
//   2025-08-20  a receiver (15 a week) and team 2's 1st of 2027 for a receiver (7 a week) and my 1st
//               of 2026, which became Team2 Player3
//   2024-09-25  (league 98, only with the older years) a quarterback who started in the title run
const recordTime = day => Date.parse(`${day}T18:00:00Z`);
function recordFixture({ fail = () => false, type = 2, recent = false } = {}) {
  const fixture = partnersFixture({ type }), inner = fixture.sleeperRoute, asked = [], points = { 102: 15, 202: 7, 203: 9, 103: 4, 303: 10, 104: 20, 304: 9 };
  const leagueOf = (league_id, season, previous_league_id) => ({ ...fixture.league, league_id, season, previous_league_id, status: season === "2026" ? "in_season" : "complete" });
  const leagues = { 98: leagueOf("98", "2024", "0"), 99: leagueOf("99", "2025", "98"), 100: leagueOf("100", "2026", "99") };
  fixture.league = leagues[100];
  fixture.leagueUsers = undefined;
  const week = last => fixture.rosters.map(({ roster_id, players, starters }) => ({ roster_id, matchup_id: roster_id < 3 ? 1 : 2, players, starters,
    players_points: Object.fromEntries(players.map(id => [id, points[id] ?? 8])), points: last ? 0 : starters.reduce((sum, id) => sum + (points[id] ?? 8), 0) }));
  const trade = (day, leg, adds, picks = [], roster_ids = [1, 2]) => ({ type: "trade", status: "complete", transaction_id: `t${day}`, created: recordTime(day), status_updated: recordTime(day), creator: "200", leg, roster_ids, adds,
    drops: Object.fromEntries(Object.entries(adds).map(([id, to]) => [id, roster_ids.find(team => team !== to)])), draft_picks: picks, waiver_budget: [] });
  const pick = (season, from, to) => ({ season, round: 1, roster_id: from, owner_id: to, previous_owner_id: to === 1 ? 2 : 1, league_id: null });
  const trades = {
    "98/4": [trade("2024-09-25", 4, { 104: 1, 304: 3 }, [], [1, 3])],
    "99/1": [trade("2025-08-20", 1, { 102: 1, 202: 2 }, [pick("2026", 1, 2), pick("2027", 2, 1)])],
    "99/10": [trade("2025-11-12", 10, { 101: 1, 401: 4 }, [], [1, 4])],
    "100/2": [trade("2026-09-20", 2, { 150: 1, 301: 3, 402: 4 }, [], [1, 3, 4])],
    "100/5": [trade("2026-10-07", 5, { 103: 1, 303: 3 }, [], [1, 3])]
  };
  if (recent) trades["100/11"] = [trade("2026-11-18", 11, { 104: 1, 304: 3 }, [], [1, 3])];
  const draft = { draft_id: "d26", league_id: "100", season: "2026", type: "linear", status: "complete", start_time: recordTime("2026-05-02"), created: recordTime("2026-03-01"), last_picked: recordTime("2026-05-04"),
    settings: { rounds: 4, teams: 4 }, slot_to_roster_id: { 1: 4, 2: 3, 3: 1, 4: 2 }, draft_order: null };
  fixture.sleeperRoute = path => {
    const [, id, kind, number] = path.match(/^\/v1\/league\/(98|99|100)(?:\/(\w+))?(?:\/(\d+))?$/) || [];
    const mine = path.match(/^\/v1\/user\/200\/leagues\/nfl\/(\d+)$/);
    // The app itself asks for the running week.
    if (id && path !== "/v1/league/100/matchups/13" && !["users", "rosters"].includes(kind) && !(id === "100" && !["transactions", "matchups"].includes(kind)) || /\/stats\/nfl\/regular\/|\/draft\//.test(path) || mine && mine[1] < 2026) asked.push(path);
    if (fail(path)) return "FAIL";
    if (mine) return Object.values(leagues).filter(league => league.season === mine[1]);
    if (/^\/(schedule|scores)\/nfl\/regular\/2025/.test(path) || id === "99" && kind === "users") return [];
    if (path === "/v1/draft/d26") return draft;
    if (path === "/v1/draft/d26/picks") return [{ round: 1, draft_slot: 3, player_id: "203", roster_id: 2 }];
    if (/^\/v1\/stats\/nfl\/regular\/20\d\d$/.test(path)) return Object.fromEntries(Object.keys(fixture.players).map(player => [player, { gp: 10, pts_ppr: 10 * (points[player] ?? 8) }]));
    if (!id) return inner(path);
    if (!kind) return leagues[id];
    if (kind === "rosters" && id !== "100") return fixture.rosters.map(team => ({ ...team, settings: { ...team.settings, wins: 10 - team.roster_id, losses: 4 + team.roster_id } }));
    if (kind === "winners_bracket") return id === "100" ? null : [{ r: 1, m: 1, t1: 1, t2: 2, w: id === "98" ? 1 : 2, l: id === "98" ? 2 : 1, p: 1 }];
    if (kind === "traded_picks") return id === "100" ? [pick("2027", 2, 1)] : [];
    if (kind === "drafts") return id === "100" ? [draft] : [];
    if (kind === "transactions") return trades[`${id}/${number}`] || [];
    if (kind === "matchups") return week(id === "100" && number > 12);
    return inner(path);
  };
  return { fixture, asked };
}

async function openRecord(page, options) {
  const { fixture, asked } = recordFixture(options), diagnostics = await prepare(page, fixture), ids = Object.keys(fixture.players);
  const file = (name, body) => page.route(`**/${name}`, route => route.fulfill({ status: 200, contentType: "application/octet-stream", body: typeof body === "string" ? body : JSON.stringify(body) }));
  const days = (...list) => list.map(([date, values]) => JSON.stringify({ date, values })).join("\n") + "\n", status = (season, through) => ({ schemaVersion: 1, season, through, squad: [],
    players: Object.fromEntries(ids.map(id => [id, (id === "102" && season === 2026 ? "AAIBQ" : "AAAAA").padEnd(through, "A")])) });
  const then = { 102: 400, 202: 400, 203: 250, 103: 300, 303: 300, "2026 R1": 300, "2027 R1": 300 };
  await file("player_market_values.json", fixture.market);
  await file("rookie_draft_history.json", pickHistory);
  await file("player_value_history_2022.jsonl", days(["2024-09-15", { 104: 300, 304: 300 }], ["2025-04-01", { 104: 500, 304: 300 }]));
  await file("player_value_history.jsonl", days(["2025-04-06", { ...then, 104: 500, 304: 300 }], ["2026-08-16", { ...then, 102: 520, 104: 500, 304: 300 }], ["2026-11-29", { ...then, 102: 600, 103: 200, 104: 500, 304: 300 }]));
  for (const year of [2022, 2023, 2024, 2025]) await file(`player_week_status_${year}.json`, status(year, 18));
  await file("player_week_status.json", status(2026, 12));
  if (options?.season) {
    await page.goto(`${base}/?season=${options.season}`);
    await signIn(page);
    await expect(page.locator("#status")).toContainText(/Loaded \d+ of \d+ leagues/);
  } else await loadRecommendationDashboard(page);
  await openTradeDesk(page);
  const section = page.locator("#tradeRecordSection");
  return { diagnostics, section, asked, rows: section.locator("[data-trade]"), row: day => section.locator(`[data-trade="t${day}"]`) };
}
const recordDone = section => section.page().waitForFunction(() => recordState.status === "ready", null, { timeout: 30000 });

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TRADE-RECORD.2 my trades with a grade then and now, and a trade on each of its dates, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics, section, asked, rows, row } = await openRecord(page);
    // Nothing is read before the section opens, except last year's leagues for the Chopped section.
    expect(asked.filter(path => path !== "/v1/user/200/leagues/nfl/2025")).toEqual([]);
    await section.locator("> summary").focus();
    await page.keyboard.press("Enter");
    await recordDone(section);
    await expect(section.locator("#tradeRecordSummary")).toHaveText("2 trades since August 2025");
    await expect(section.locator(".record-work")).toBeHidden();
    // B+ became better, the other trade worse; each by a whole letter.
    await expect(section.locator(".record-moves > span")).toHaveText(["1up a letter", "0same", "1down a letter"]);
    await expect(section.locator(".record-flow-foot")).toHaveText("Tap a grade to see its trades.");
    // The newest trade first.
    await expect(rows.locator(".record-names")).toHaveText(width < 1000
      ? ["T. Player3for T. Player3Browser Test League", "T. Player2, 2027 1stfor T. Player2, 2026 1.03Browser Test League · 2nd ’25"]
      : ["Team1 Player3for Team3 Player3Browser Test League", "Team1 Player2, 2027 1stfor Team2 Player2, 2026 1.03Browser Test League · 2nd ’25"]);
    expect((await rows.locator(".record-head").evaluateAll(all => all.map(head => head.getBoundingClientRect().height))).every(height => height >= 44)).toBe(true);
    // Nothing is cut off, and the grades stay on one line however tall a row gets.
    expect(await rows.evaluateAll(all => all.every(one => [...one.querySelectorAll(".record-names > strong, .record-names > span")].every(line => line.scrollWidth <= line.clientWidth)
      && Math.abs(one.querySelector(".record-then b").getBoundingClientRect().top - one.querySelector(".record-now b").getBoundingClientRect().top) < 1))).toBe(true);
    const deal = row("2025-08-20"), head = deal.locator(".record-head");
    await expect(head.locator(".record-then")).toHaveText("B+Aug ’25");
    await expect(head.locator(".record-now small")).toHaveText("Today");
    await expect(head.getByRole("img")).toHaveAttribute("aria-label", "better, now");

    await head.focus();
    await page.keyboard.press("Enter");
    await expect(head).toHaveAttribute("aria-expanded", "true");
    await expect(head).toBeFocused();
    const dates = deal.locator(".record-dates button"), versus = deal.locator(".record-versus tbody tr"), mine = deal.locator(".is-me tbody tr"), theirs = deal.locator(".is-them tbody tr");
    await expect(dates.locator("span")).toHaveText(["Aug ’25", "Aug ’26", "Today"]);
    await expect(dates.nth(2)).toHaveAttribute("aria-pressed", "true");
    // 15 against 7 and 9 a week, in 14 + 12 regular weeks and 3 of the playoffs.
    await expect(versus.locator("th")).toHaveText(["Value today", "Points from starts", "2nd ’25"]);
    await expect(deal.locator(".record-team tbody th").first()).toHaveText("Record");
    await expect(mine.locator("th")).toContainText([width < 1000 ? "T. Player2" : "Team1 Player2", "2027 1st"]);
    // My own 1st became a player: his name, and the spot he was picked at.
    await expect(theirs.nth(1)).toContainText("2026 1.03");
    await expect(theirs.nth(1)).toContainText("Player3");
    // Injured in Week 3 and a bye in Week 4 of 2026; he started in all other weeks.
    await expect(mine.first().locator("td").nth(2)).toHaveText("100%");
    await expect(mine.first().locator("td").nth(3)).toHaveText("1");

    // The trade date: values and the goal, nothing about later weeks.
    await dates.first().focus();
    await page.keyboard.press("Enter");
    await expect(dates.first()).toBeFocused();
    await expect(dates.first()).toHaveAttribute("aria-pressed", "true");
    await expect(versus.locator("th").first()).toHaveText("Value Aug ’25");
    await expect(versus.locator("th").nth(1)).toHaveText(/^Goal: (Win now|Build)(same lineup|lineup [+−]\d+\.\d a week)$/);
    await expect(deal.locator(".record-team")).toHaveCount(0);
    await expect(theirs.nth(1).locator("th")).toContainText("2026 1st");
    expect(await noSideways(page)).toBe(true);
    expect(await page.evaluate(() => [...document.querySelectorAll("#tradeRecordSection *")].every(item => item.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);

    const without = section.locator(".record-without");
    await without.locator("summary").click();
    await expect(without.locator("summary")).toHaveText("2 trades without a grade");
    await expect(without.locator("h4")).toHaveText(["Three or more teams (1)", "No market value (1)"]);
    await expect(without).toContainText("Sep ’26");
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);

    // What is over is not asked for again.
    await page.waitForTimeout(700);
    const first = asked.length;
    await page.reload();
    await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
    await page.locator("#tabbtn-teams").click();
    await section.locator("> summary").click();
    await expect(rows).toHaveCount(2);
    await recordDone(section);
    expect(asked.slice(first).sort()).toEqual(["/v1/league/100/transactions/12", "/v1/league/100/transactions/13"]);
  });
}

for (const [width, theme] of [[320, "light"], [1280, "dark"]]) {
  test(`TRADE-RECORD.2 the ? explains +1 and −1 on a scale, as the guide does, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics, section, asked } = await openRecord(page, { type: 0 });
    await section.locator("> summary").click();
    await section.locator(".section-help-link").click();
    const sheet = page.locator(".help-sheet");
    await expect(sheet.locator("h2")).toHaveText("Trade Grades");
    await expect(sheet.locator(".help-sheet-lead")).toHaveText("An even trade is a B. Each +1 moves it one step up, each −1 one step down.");
    // The same letters as the grades, in order, and the example adds up.
    const {LETTERS, EVEN} = require("./trade_record.js"), scale = sheet.locator(".grade-scale li");
    await expect(scale.locator("b")).toHaveText(LETTERS);
    await expect(scale.locator("span")).toHaveText(LETTERS.map((_, i) => i === EVEN ? "even" : i > EVEN ? `+${i - EVEN}` : `−${EVEN - i}`));
    await expect(sheet.locator(".grade-sum")).toHaveText("B even +2 value +1 points +1 3rd place = A+");
    expect(LETTERS[EVEN + 2 + 1 + 1]).toBe("A+");
    await expect(sheet.locator(".grade-rules tbody th")).toHaveText(["Value", "Points", "Top 3 finish", "Goal"]);
    await expect(sheet.locator(".grade-less")).toHaveText("Less value or fewer points give −1 the same way.");
    expect(await sheet.evaluate(box => box.scrollWidth <= box.clientWidth && [...box.querySelectorAll(".grade-scale *")].every(part => part.scrollWidth <= part.clientWidth + 1))).toBe(true);
    await sheet.getByRole("button", { name: "Show me more" }).click();
    const guide = page.frameLocator(".help-sheet iframe");
    await expect(guide.locator("#trade-record h2")).toHaveText("Trade Grades");
    await expect(guide.locator("#trade-record .grade-scale li")).toHaveCount(11);
    expect(asked.filter(path => /transactions/.test(path))).toEqual([]);
    expect(diagnostics.errors).toEqual([]);
  });
}

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TRADE-RECORD.3 whole seasons with and without all trades, and what works by position, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics, section, asked, rows } = await openRecord(page, { recent: true });
    await section.locator("> summary").click();
    await recordDone(section);
    const views = section.getByRole("group", { name: "What to show" }).getByRole("button"), cards = section.locator(".record-card"), read = asked.length;
    await expect(views).toHaveText(["My trades", "Seasons", "What works"]);
    await expect(views.first()).toHaveAttribute("aria-pressed", "true");
    expect((await views.evaluateAll(all => all.map(button => button.getBoundingClientRect().height))).every(height => height >= 44)).toBe(true);

    await views.nth(1).focus();
    await page.keyboard.press("Enter");
    await expect(views.nth(1)).toBeFocused();
    await expect(views.nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(rows).toHaveCount(0);
    await expect(section.locator(".record-flow")).toHaveCount(0);
    // 2025: 15 against 7 a week with the receiver, the other way round without him. 2026 is not over.
    await expect(cards).toHaveCount(1);
    const lines = cards.locator("button.record-line");
    await expect(cards.locator("h4")).toHaveText("Win now2 seasons+14 wins");
    await expect(cards.locator(".record-heads span")).toHaveText(["Newest first", "Record", "Est. without", "Wins"]);
    await expect(lines).toHaveText(["Browser Test League ’263 trades so far12–012–00 ⌄", "Browser Test League ’252 trades · 2nd14–00–14+14 ⌄"]);
    await expect(lines.nth(1)).toHaveAccessibleName("Browser Test League ’25, 2 trades, 2nd: 14–0, estimated 0–14 without your trades, +14 wins");
    await expect(lines.first()).toHaveAccessibleName("Browser Test League ’26, 3 trades so far: 12–0, estimated 12–0 without your trades, 0 wins");
    expect((await lines.evaluateAll(all => all.map(line => line.getBoundingClientRect().height))).every(height => height >= 44)).toBe(true);
    await expect(section.locator(".record-all")).toHaveCount(0);
    await expect(section.locator("#tradeRecordBody > .record-note")).toHaveText("Each season replayed without any of your trades that year. Tap one to see them.");

    // A season opens its trades, newest first: what each did in that season, and its grade now.
    await lines.nth(1).focus();
    await page.keyboard.press("Enter");
    await expect(lines.nth(1)).toBeFocused();
    await expect(lines.nth(1)).toHaveAttribute("aria-expanded", "true");
    const deals = section.locator(".record-part .record-trade"), names = width < 1000 ? ["T. Player2", "T. Player1"] : ["Team1 Player2", "Team1 Player1"];
    await expect(deals).toHaveCount(2);
    await expect(deals.first().locator(".record-names small")).toHaveText("Nov ’25 · No grade: no market value");
    await expect(deals.first().locator("button")).toHaveCount(0);
    await expect(deals.nth(1).locator(".record-names strong")).toContainText(names[0]);
    await expect(deals.nth(1).locator(".record-names small")).toHaveText("Aug ’25 · 2nd ’25");
    await expect(deals.nth(1).locator(".record-effect")).toHaveText("+14wins");
    await expect(deals.nth(1).locator(".record-now small")).toHaveText("Today");
    await expect(section.locator(".record-part .record-note")).toHaveText("Each trade by itself. Together they can do more or less.");
    // And a trade opens as in My trades, with its own dates.
    await deals.nth(1).locator(".record-head").click();
    await expect(deals.nth(1).locator(".record-dates button")).toHaveCount(3);
    await deals.nth(1).locator(".record-dates button").first().focus();
    await page.keyboard.press("Enter");
    await expect(deals.nth(1).locator(".record-dates button").first()).toBeFocused();
    await expect(deals.nth(1).locator(".record-versus tbody th").first()).toHaveText("Value Aug ’25");
    expect(await noSideways(page)).toBe(true);
    const inside = () => page.evaluate(() => [...document.querySelectorAll("#tradeRecordSection *")].every(item => item.getBoundingClientRect().right <= innerWidth + 1)
      && [...document.querySelectorAll("#tradeRecordSection .record-line > *")].every(cell => cell.scrollWidth <= cell.clientWidth + 1));
    expect(await inside()).toBe(true);
    // Side by side only where there is room.
    const place = () => cards.evaluateAll(all => new Set(all.map(card => Math.round(card.getBoundingClientRect().top))).size);

    await views.nth(2).click();
    // The trade of November has no later grade yet.
    await expect(cards).toHaveCount(2);
    await expect(cards.locator("h4")).toHaveText(["Best piece you got", "Best piece you gave"]);
    await expect(cards.first().locator(".record-heads span")).toHaveText(["B or better", "Wins"]);
    await expect(cards.first().locator("button.record-line")).toHaveText(["WR1 trade100%+14.0⌄", "TE1 trade0%0.0⌄"]);
    await expect(cards.first().locator("button.record-line").first()).toHaveAccessibleName("Best piece you got, WR: 1 trade, 100% are a B or better, +14.0 wins on average");
    // The title and the headings beside it don't touch.
    expect(await cards.first().locator(".record-heads > *").evaluateAll(all => all.every((cell, i) => { const box = one => { const range = document.createRange(); range.selectNodeContents(one); return range.getBoundingClientRect(); }; return !i || box(all[i - 1]).right + 3 < box(cell).left; }))).toBe(true);
    // The same trade is in both cards, and opens only where it was tapped.
    for (const card of [cards.first(), cards.nth(1)]) await card.locator("button.record-line").first().click();
    await expect(deals).toHaveCount(2);
    await expect(deals.locator(".record-effect")).toHaveText(["+14wins", "+14wins"]);
    await expect(deals.first().locator(".record-names small")).toHaveText("Browser Test League · Aug ’25 · 2nd ’25");
    await deals.nth(1).locator(".record-head").click();
    await expect(deals.nth(1).locator(".record-head")).toBeFocused();
    await expect(deals.locator(".record-body")).toHaveCount(1);
    await expect(deals.nth(1).locator(".record-versus tbody tr").first()).toBeVisible();
    expect(await place()).toBe(width < 1000 ? 2 : 1);
    expect(await noSideways(page)).toBe(true);
    expect(await inside()).toBe(true);
    // Up to the switch first. Under the sticky heading, Playwright would also scroll sideways
    // to reach it, past the Live tab, which then loads.
    await page.locator("#tab-teams").evaluate(panel => { panel.scrollTop = 0; });
    await views.first().click();
    await expect(rows).toHaveCount(3);
    await expect(section.locator(".record-trade.is-open")).toHaveCount(0);
    // Everything comes from what was read for the trades.
    expect(asked.length).toBe(read);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);

    // The next visit shows the seasons at once, and works out none that is over.
    await page.waitForTimeout(700);
    await page.reload();
    await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
    await page.locator("#tabbtn-teams").click();
    await page.evaluate(() => { window.replayed = []; const { season } = SCCTradeSeasons; SCCTradeSeasons.season = options => { replayed.push(options.chain[0].id); return season(options); }; });
    await section.locator("> summary").click();
    await recordDone(section);
    await views.nth(1).click();
    await expect(cards.locator("h4")).toHaveText("Win now2 seasons+14 wins");
    expect(await page.evaluate(() => replayed)).toEqual([]);
    expect(diagnostics.errors).toEqual([]);
  });
}

for (const width of [320, 1280]) {
  test(`TRADE-RECORD.3 both goals with long names, a loss, no change and Show all, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { diagnostics, section } = await openRecord(page);
    await section.locator("> summary").click();
    await recordDone(section);
    await section.getByRole("button", { name: "Seasons" }).click();
    const cards = section.locator(".record-card"), win = section.locator(".record-card.is-win"), build = section.locator(".record-card.is-build");
    await page.evaluate(() => {
      recordState.leagues.get("99").name = recordState.leagues.get("100").name = "The League of Extraordinarily Long Names and Some More";
      const deals = Array.from({ length: 12 }, (_, i) => ({ id: i ? `old${i}` : "t2025-08-20", time: 20 - i, date: i < 11 ? "2025-08-20" : "2022-02-01", sides: { me: [{ id: "102" }], them: [] } }));
      const one = (year, more) => ({ leagueId: "99", year, deals, win: true, running: false, games: 28, won: 17, without: 11, finish: "", sold: false, own: null, final: true, ...more }), own = (at, was) => ({ win: false, own: { season: "2026", at, was, sure: true } });
      recordState.years = new Map([one(2022, { without: 17 }), one(2023, { won: 13, without: 12 }), one(2024, { won: 12, without: 11 }), one(2025, { won: 9, without: 14.5 }), one(2026, { finish: "1st", won: 27, without: 10 }),
        one(2022, own(10, 12)), one(2023, own(7, 4)), one(2024, { win: false, sold: true }), one(2025, { win: false, sold: true }), one(2026, { win: false, running: true })].map((entry, i) => [String(i), entry]));
      drawTradeRecord();
    });
    const name = "The League of Extraordinarily Long Names and Some More", lines = card => card.locator("button.record-line");
    await expect(cards).toHaveCount(2);
    await expect(win.locator("h4")).toHaveText("Win now5 seasons+13.5 wins");
    await expect(lines(win)).toHaveCount(4);
    await expect(lines(win).first()).toHaveText(`${name} ’2612 trades · Title27–110–18+17 ⌄`);
    await expect(lines(win).nth(1)).toHaveText(`${name} ’2512 trades9–1914.5–13.5−5.5 ⌄`);
    await expect(build.locator("h4")).toHaveText("Build2 seasons−1 draft spot");
    await expect(build.locator(".record-heads span")).toHaveText(["Newest first", "Own 1st", "Est. without", "Spots"]);
    await expect(lines(build)).toHaveText([`${name} ’2312 trades1.071.04−3 ⌄`, `${name} ’2212 trades1.101.12+2 ⌄`]);
    await expect(lines(build).first()).toHaveAccessibleName(`${name} ’23, 12 trades: 1.07, estimated 1.04 without your trades, −3 draft spots`);
    await expect(build.locator(".record-note")).toHaveText(["2 more seasons without your own 1st.", "1 more season once the regular season is over."]);
    // Names are never cut, and no number leaves its column.
    expect(await cards.evaluateAll(all => all.every(card => [...card.querySelectorAll(".record-line > *, h4 > *")].every(cell => cell.scrollWidth <= cell.clientWidth + 1)))).toBe(true);
    expect(await noSideways(page)).toBe(true);
    // While a team builds, its trades count in spots. What was not graded says why.
    await lines(build).first().click();
    const deals = build.locator(".record-trade");
    await expect(deals).toHaveCount(12);
    await expect(deals.first().locator(".record-effect small")).toHaveText(/^spots?$/);
    await expect(deals.nth(1).locator(".record-names > span")).toHaveText("for budget money");
    await expect(deals.nth(1).locator(".record-names small")).toHaveText("Aug ’25 · No grade: not read yet");
    await expect(deals.last().locator(".record-names small")).toHaveText("Feb ’22 · No grade: no prices before April 2022");
    await expect(build.locator(".record-part .record-note")).toHaveText("Each trade by itself, in spots of your own 1st. Together they can do more or less.");
    expect(await noSideways(page)).toBe(true);
    await lines(build).first().click();
    await expect(deals).toHaveCount(0);
    const more = section.locator(".record-all");
    await expect(more).toHaveText("Show all 5");
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(lines(win)).toHaveCount(5);
    await expect(lines(win).last()).toHaveText(`${name} ’2212 trades17–1117–110 ⌄`);
    await expect(more).toHaveText("Show fewer");
    await expect(more).toBeFocused();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    expect(diagnostics.errors).toEqual([]);
  });
}

test("TRADE-RECORD.3 seasons and what works have words when there is nothing to show, and older years join them", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { diagnostics, section } = await openRecord(page), body = section.locator("#tradeRecordBody"), cards = section.locator(".record-card");
  await section.locator("> summary").click();
  await recordDone(section);
  await section.getByRole("button", { name: "Seasons" }).click();
  await section.getByRole("button", { name: "Read 2022 to 2024" }).click();
  await recordDone(section);
  // The view stays, and 2024 is there: won with the quarterback and with the one before him.
  await expect(section.getByRole("button", { name: "Seasons" })).toHaveAttribute("aria-pressed", "true");
  await expect(cards.locator("button.record-line > strong")).toHaveText(["Browser Test League ’26", "Browser Test League ’25", "Browser Test League ’24"]);
  await expect(cards.locator("button.record-line > small").last()).toHaveText("1 trade · Title");
  // More than five trades of a position: the newest five first, then all.
  await page.evaluate(() => { const entries = recordState.entries.get("99"), trade = entries.find(entry => !entry.why); for (let i = 1; i < 8; i++) entries.push({ ...trade, id: `copy${i}` }); });
  await section.getByRole("button", { name: "What works" }).click();
  const receivers = cards.first().locator('[data-line="me-WR"]');
  await receivers.locator("> button").click();
  await expect(receivers.locator(".record-trade")).toHaveCount(5);
  await receivers.getByRole("button", { name: "Show all 8" }).click();
  await expect(receivers.locator(".record-trade")).toHaveCount(8);
  await expect(receivers.getByRole("button", { name: "Show fewer" })).toBeFocused();
  await section.getByRole("button", { name: "Seasons" }).click();
  await page.evaluate(() => { recordState.years = new Map([["99", null]]); for (const entry of [...recordState.entries.values()].flat()) if (!entry.why) entry.columns[2] = null; drawTradeRecord(); });
  await expect(body).toContainText("No season with a trade before its playoffs yet.");
  await section.getByRole("button", { name: "What works" }).click();
  await expect(body).toContainText("No trade has a later grade yet. The first one comes six weeks after the trade.");
  await expect(cards).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
});

// Copies of the two graded trades with other letters, as many as `moves` says, some too new for a second grade, and some of a league I left before it.
const recordCopies = (page, moves, fresh = 0, left = 0) => page.evaluate(([moves, fresh, left]) => {
  const graded = [...recordState.entries.values()].flat().filter(entry => !entry.why), model = graded.find(entry => entry.columns.length > 1 && entry.columns.at(-1)), list = [];
  const copy = (from, to) => {
    const columns = structuredClone(to ? [model.columns[0], model.columns.at(-1)] : [model.columns[0], null]);
    columns[0].letter = from;
    if (to) columns[1].letter = to;
    list.push({ ...model, id: `copy${list.length}`, time: model.time - list.length, columns, next: to ? model.next : "2026-12-30" });
  };
  for (let i = 0; i < fresh + left; i++) copy("B");
  for (const entry of list.slice(fresh)) entry.next = null;
  for (const [key, n] of Object.entries(moves)) for (let i = 0; i < n; i++) copy(...key.split(" "));
  const skipped = [...recordState.entries.values()].flat().filter(entry => entry.why);
  recordState.entries = new Map([["100", [...list, ...skipped]]]);
  drawTradeRecord();
}, [moves, fresh, left]);

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TRADE-RECORD.4 from the grade on the trade date to the grade now, and the trades of a tapped grade, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics, section, rows } = await openRecord(page);
    await section.locator("> summary").click();
    await recordDone(section);
    const flow = section.locator(".record-flow"), chart = flow.locator(".record-flow-chart"), foot = flow.locator(".record-flow-foot"), moves = flow.locator(".record-moves > span");
    const from = flow.getByRole("group", { name: "Grade on the trade date" }).getByRole("button"), to = flow.getByRole("group", { name: "Grade now" }).getByRole("button");
    const more = section.locator('[data-focus="record-more"]'), bands = way => flow.locator(`svg path.is-${way}`), small = await chart.evaluate(one => one.getBoundingClientRect().height);
    await recordCopies(page, { "A A+": 9, "A− B": 6, "A+ C": 3, "B A": 12, "B− B+": 8, "B C−": 4, "B+ D": 2, "B F": 1, "C B": 1, "C C": 2, "C+ F": 2 }, 5);

    // Whole letters, D and F together; the trades without a later grade are only counted.
    await expect(flow.locator(".record-flow-dates span")).toHaveText(["Trade date", "Now"]);
    await expect(moves).toHaveText(["13up a letter", "19same", "18down a letter"]);
    await expect(from.locator("span")).toHaveText(["A18", "B27", "C5"]);
    await expect(to.locator("span")).toHaveText(["A21", "B15", "C9", "D/F5"]);
    await expect(foot).toHaveText("Tap a grade to see its trades. 5 are still too new.");
    await expect(flow.getByRole("img")).toHaveAttribute("aria-label", "From the trade date to now: 9 A to A, 6 A to B, 3 A to C, 12 B to A, 8 B to B, 4 B to C, 3 B to D/F, 1 C to B, 2 C to C, 2 C to D/F");
    await expect(from.nth(1)).toHaveAccessibleName("Trade date B: 27 trades");
    await expect(to.nth(3)).toHaveAccessibleName("Now D/F: 5 trades");
    expect([await bands("up").count(), await bands("same").count(), await bands("down").count(), await bands("dim").count()]).toEqual([2, 3, 5, 0]);
    await expect(bands("up").first().locator("title")).toHaveText("12 trades from B to A");
    await expect(rows).toHaveCount(10);
    await expect(more).toHaveText("Show 10 more of 55");
    await expect(section.locator(".record-without")).toHaveCount(1);

    // Room for a thumb, small with few trades, nothing cut off or outside, bands from bar to bar.
    const look = await flow.evaluate(host => {
      const box = one => one.getBoundingClientRect(), buttons = [...host.querySelectorAll(".record-flow-side button")], svg = box(host.querySelector(".record-flow-chart svg"));
      return { heights: buttons.map(one => box(one).height), chart: box(host.querySelector(".record-flow-chart")).height, cut: [...host.querySelectorAll("p > span, button, button span, .record-flow-foot > *")].filter(one => one.scrollWidth > one.clientWidth + 1 || box(one).right > innerWidth).length,
        gaps: [...host.querySelectorAll("i")].map(one => Math.min(Math.abs(box(one).right - svg.left), Math.abs(box(one).left - svg.right))), lines: [...host.querySelectorAll("p")].map(one => box(one).height), wide: box(host).width };
    });
    expect(look.heights.every(height => height >= 44)).toBe(true);
    expect(look.gaps.every(gap => gap < 1)).toBe(true);
    expect(look.cut).toBe(0);
    expect(look.lines.every(height => height < 20)).toBe(true);
    expect(look.chart).toBeGreaterThan(small);
    expect(look.chart).toBeLessThanOrEqual(212);
    expect(look.wide).toBeLessThanOrEqual(520);
    expect(await noSideways(page)).toBe(true);

    // A grade of the trade date, by keyboard: its bands, its trades, and where they are now.
    await more.click();
    await expect(rows).toHaveCount(20);
    await from.nth(1).focus();
    await page.keyboard.press("Enter");
    await expect(from.nth(1)).toBeFocused();
    await expect(from.nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(flow.locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(moves).toHaveText(["12up a letter", "8same", "7down a letter"]);
    await expect(from.locator("span")).toHaveText(["A18", "B27", "C5"]);
    await expect(to.locator("span")).toHaveText(["A12", "B8", "C4", "D/F3"]);
    await expect(foot.locator("b")).toHaveText("27 started as a B. Now 12 A, 8 B, 4 C, 3 D/F.");
    expect([await bands("up").count(), await bands("same").count(), await bands("down").count(), await bands("dim").count()]).toEqual([1, 1, 2, 6]);
    expect(await chart.evaluate(one => one.getBoundingClientRect().height)).toBeCloseTo(look.chart, 0);
    await expect(rows).toHaveCount(10);
    await expect(more).toHaveText("Show 10 more of 27");
    expect((await rows.locator(".record-then b").allTextContents()).every(letter => letter[0] === "B")).toBe(true);
    // Not those without a later grade, nor those without any.
    await expect(rows.locator(".record-now .is-waiting")).toHaveCount(0);
    await expect(section.locator(".record-without")).toHaveCount(0);
    expect(await noSideways(page)).toBe(true);

    // A grade of now takes its place.
    await to.nth(3).click();
    await expect(flow.locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(foot.locator("b")).toHaveText("5 are a D or F now. Started as 3 B, 2 C.");
    await expect(from.locator("span")).toHaveText(["A0", "B3", "C2"]);
    await expect(from.first()).toHaveClass(/is-faded/);
    await expect(rows.locator(".record-now b")).toHaveText(["D", "D", "F", "F", "F"]);
    await expect(more).toHaveCount(0);
    // It stays while the other views are open, and a trade can be opened.
    await rows.first().locator(".record-head").click();
    await expect(rows.first().locator(".record-versus")).toBeVisible();
    await section.locator("[data-focus=record-view-works]").click();
    await expect(flow).toHaveCount(0);
    await section.locator("[data-focus=record-view-trades]").click();
    await expect(rows).toHaveCount(5);

    // Show all, or the same grade again, shows everything.
    await foot.getByRole("button", { name: "Show all" }).focus();
    await page.keyboard.press("Enter");
    await expect(to.nth(3)).toBeFocused();
    await expect(more).toHaveText("Show 10 more of 55");
    await page.keyboard.press("Enter");
    await expect(rows).toHaveCount(5);
    await page.keyboard.press("Enter");
    await expect(rows).toHaveCount(10);
    await expect(flow.locator('[aria-pressed="true"]')).toHaveCount(0);
    await expect(section.locator(".record-without")).toHaveCount(1);

    // The picked grade is gone after a new reading: all trades again.
    await to.nth(3).click();
    await recordCopies(page, { "A A": 1, "C B": 1 }, 0, 1);
    await expect(moves).toHaveText(["1up a letter", "1same", "0down a letter"]);
    // The trade of the league I left is in the list, but it is not too new.
    await expect(foot).toHaveText("Tap a grade to see its trades.");
    await expect(rows).toHaveCount(3);
    await from.nth(1).click();
    await expect(foot.locator("b")).toHaveText("1 started as a C. Now 1 B.");
    await to.nth(0).click();
    await expect(foot.locator("b")).toHaveText("1 is an A now. Started as 1 A.");
    // Without a later grade there is nothing to draw.
    await recordCopies(page, {}, 2);
    await expect(flow).toHaveCount(0);
    await expect(rows).toHaveCount(2);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("TRADE-RECORD.2 older years are read only when asked for, then always, with a title and a final grade", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { diagnostics, section, asked, rows, row } = await openRecord(page);
  await section.locator("> summary").click();
  await recordDone(section);
  expect(asked.filter(path => path.includes("/league/98/"))).toEqual([]);
  await section.getByRole("button", { name: "Read 2022 to 2024" }).click();
  await recordDone(section);
  await expect(rows).toHaveCount(3);
  await expect(section.locator("#tradeRecordSummary")).toHaveText("3 trades since September 2024");
  const old = row("2024-09-25");
  await expect(old.locator(".record-names small")).toHaveText("Browser Test League · Title ’24, 2nd ’25");
  // Two years are over: no "Today".
  await expect(old.locator(".record-now small")).toHaveText("Sep ’26");
  await expect(section.getByRole("button", { name: /^Read 20/ })).toHaveCount(0);
  await old.locator(".record-head").click();
  await expect(old.locator(".record-place")).toHaveText("Title ’24, 2nd ’25");
  await page.reload();
  await expect(page.locator("#status")).toContainText("Loaded 1 of 1 leagues");
  await page.locator("#tabbtn-teams").click();
  await section.locator("> summary").click();
  await expect(rows).toHaveCount(3);
  await recordDone(section);
  expect(diagnostics.errors).toEqual([]);
  expect(diagnostics.unexpectedRequests).toEqual([]);
});

for (const [width, theme] of [[320, "light"], [1280, "dark"]]) {
  test(`TRADE-RECORD.2 a trade of the last six weeks has no grade for today yet, and says when, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics, section, rows, row } = await openRecord(page, { recent: true });
    await section.locator("> summary").click();
    await recordDone(section);
    await expect(rows).toHaveCount(3);
    // Neither better, nor the same, nor worse.
    await expect(section.locator(".record-moves > span")).toHaveText(["1up a letter", "0same", "1down a letter"]);
    await expect(section.locator(".record-flow-foot")).toHaveText("Tap a grade to see its trades. 1 is still too new.");
    const deal = row("2026-11-18"), head = deal.locator(".record-head");
    await expect(rows.first()).toHaveAttribute("data-trade", "t2026-11-18");
    await expect(head.locator(".record-then small")).toHaveText("Nov ’26");
    await expect(head.locator(".record-now")).toHaveText("–Dec 30");
    await expect(head.getByRole("img")).toHaveCount(0);
    await head.click();
    await expect(deal.locator(".record-dates button")).toHaveCount(1);
    await expect(deal.locator(".record-dates button")).toHaveAttribute("aria-pressed", "true");
    await expect(deal.locator(".record-next")).toHaveText("Next gradeDec 30");
    await expect(deal.locator(".record-versus tbody th").first()).toHaveText("Value Nov ’26");
    await expect(deal.locator(".record-team")).toHaveCount(0);
    expect(await noSideways(page)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
  });
}

test("TRADE-RECORD.2 a league season that does not load is named, the rest stays, and Try again reads it", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  let broken = true;
  const { diagnostics, section, rows } = await openRecord(page, { fail: path => broken && path === "/v1/league/99/traded_picks" });
  await section.locator("> summary").click();
  await recordDone(section);
  await expect(section.locator("#tradeRecordBody")).toContainText("1 league season could not be read.");
  await expect(rows).toHaveCount(1);
  broken = false;
  await section.getByRole("button", { name: "Try again" }).click();
  await recordDone(section);
  await expect(rows).toHaveCount(2);
  await expect(section.locator("#tradeRecordBody")).not.toContainText("could not be read");
  expect(diagnostics.errors).toEqual([]);
});

test("TRADE-RECORD.2 when Sleeper refuses, it says until when and goes on by itself", async ({ page }) => {
  await page.addInitScript(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, text) {
      return save.call(this, key, key === "scc_sleeper_rest_v1" ? String(performance.timeOrigin + performance.now() + 3000) : text);
    };
  });
  let read = 0;
  const { diagnostics, section, rows } = await openRecord(page, { fail: path => /matchups/.test(path) && ++read > 4 && read < 8 });
  await section.locator("> summary").click();
  await expect(section.locator(".record-work")).toHaveText(/^Sleeper is not answering as usual\. Reading goes on at \d+:\d\d [AP]M\.$/, { timeout: 20000 });
  await recordDone(section);
  await expect(rows).toHaveCount(2);
  await expect(section.locator(".record-work")).toBeHidden();
  expect(diagnostics.errors).toEqual([]);
});

// Before Week 1 there are no totals of the new season, and renewed leagues have no games.
for (const season of ["lastweek", "playoffs", "offseason", "renewed", "preseason"]) {
  test(`TRADE-RECORD.2 grades trades in every part of the year: ${season}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    const { diagnostics, section, rows, row } = await openRecord(page, { season });
    await section.locator("> summary").click();
    await recordDone(section);
    await expect(rows).toHaveCount(2);
    await expect(section.locator("#tradeRecordSummary")).toHaveText("2 trades since September 2024");
    await expect(section.locator("#tradeRecordBody")).not.toContainText("could not be read");
    const head = row("2025-08-20").locator(".record-head");
    await expect(head.locator(".record-names > span")).toHaveText(/^for\sT\.\sPlayer2, 2026\s1\.0\d$/);
    await head.click();
    // Not drafted in any of them: the spot is an estimate.
    await expect(row("2025-08-20").locator(".is-them tbody tr").nth(1).locator("th")).toHaveText(/2026 1\.0\destimated$/);
    await section.getByRole("button", { name: "Seasons" }).click();
    await expect(section.locator("button.record-line > strong")).toHaveText(["Browser Test League ’25", "Browser Test League ’24"]);
    expect(diagnostics.errors).toEqual([]);
  });
}

test("TRADE-RECORD.2 needs a dynasty league, and starts again with another account", async ({ page }) => {
  const { diagnostics, section, asked } = await openRecord(page, { type: 0 });
  await section.locator("> summary").click();
  await expect(section.locator("#tradeRecordBody")).toHaveText("No dynasty leagues here. Trade Grades is for trades in dynasty leagues.");
  expect(asked.filter(path => /transactions|\/league\/9/.test(path))).toEqual([]);
  await page.evaluate(() => resetDashboard());
  await expect(section).toHaveJSProperty("open", false);
  expect(diagnostics.errors).toEqual([]);
});

// ---- TITLE-PROFILE.1 ----
// Twelve teams, mine one of the best except for its backs, past the trade deadline in Week 16.
function titleFixture({ teams = 12, settings = {}, slots = ["QB", "RB", "WR", "TE", "SUPER_FLEX", "BN"] } = {}) {
  const fixture = outlookFixture({ slots }), players = {}, seasonStats = [], assets = [], rows = [], ids = {}, order = [3, 1, 2, ...Array.from({ length: 11 }, (_, i) => i + 4)];
  for (let team = 1; team <= teams; team++) ids[team] = ["QB", "RB", "WR", "TE", "QB"].map((position, i) => {
    const id = `${team}${String(i).padStart(2, "0")}`, place = order[team - 1], name = `Team${team} Player${i}`;
    players[id] = { player_id: id, full_name: name, position, fantasy_positions: [position], team: "DAL", age: 22 + (team + i) % 9, years_exp: 3, metadata: { rookie_year: i === 2 && team < 4 ? "2026" : "2023" } };
    // My backs are the worst of the league.
    const last = team === 1 && position === "RB";
    seasonStats.push({ player_id: id, stats: { pts_ppr: 1, gp: 12, rec: 12 * (last ? 3 : team === 1 ? 23 : 20 - place) } });
    assets.push({ id, name, position, team: "DAL", age: 25, rookie: false });
    rows.push(marketRow(id, last ? 110 : 800 - 40 * place - 20 * i, 5));
    return id;
  });
  for (const [round, value] of [[1, 350], [2, 200], [3, 150], [4, 120]]) {
    assets.push({ id: `2027 R${round}`, name: `2027 round ${round}`, position: "PICK", team: null, age: null, rookie: false });
    rows.push(marketRow(`2027 R${round}`, value, 4));
  }
  rows.sort((a, b) => b.value - a.value);
  const inner = fixture.sleeperRoute;
  return {
    ...fixture, players, seasonStats, getNFLWeek: () => 16,
    sleeperRoute: path => /\/matchups\/16$/.test(path) ? [] : /^\/v1\/projections\/nfl\/regular\/20\d\d$/.test(path) ? {} : inner(path),
    league: { ...fixture.league, name: "Twelve Friends", total_rosters: teams, settings: { ...fixture.league.settings, playoff_week_start: 15, trade_deadline: 11, ...settings } },
    rosters: Object.entries(ids).map(([id, own]) => ({ roster_id: Number(id), owner_id: id === "1" ? "200" : `o${id}`, players: own, starters: own, reserve: [], taxi: [],
      settings: { wins: 12 - id, losses: 1 + Number(id), ties: 0, fpts: 1200 - id, ppts: 1400 - id } })),
    market: { ...fixture.market, assets, periods: [{ ...fixture.market.periods[0], rows }] }
  };
}

async function openTitle(page, fixture, username = "browser-test", serveValues) {
  const diagnostics = await prepare(page, fixture), deals = require("./best_deals.js"), source = require("node:fs").readFileSync(require.resolve("./best_deals.js"), "utf8");
  await page.route("**/best_deals.js", route => route.fulfill({ status: 200, contentType: "text/javascript",
    body: source.replace(/const members = new Set\(\[.*?\]\)/, `const members = new Set(["${deals.code(username)}"])`) }));
  await page.route("**/player_market_values.json", serveValues || (route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture.market) })));
  await loadRecommendationDashboard(page, fixture.getNFLWeek?.());
  await openBetaTools(page);
  return { diagnostics, section: page.locator("#titleProfileSection") };
}

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TITLE-PROFILE.1 my chance in both seasons, and my team next to past finalists at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
    const { diagnostics, section } = await openTitle(page, titleFixture());
    await section.locator("summary").first().focus();
    await page.keyboard.press("Enter");
    const row = section.locator('[data-title-league="100"]'), toggle = row.locator(".title-toggle");
    await expect(section.locator(".title-head")).toContainText(/2027.*2028/);
    await expect(toggle).toHaveAttribute("aria-label", /^Twelve Friends\. Chance to reach the championship game: \d+% in 2027, \d+% in 2028\. Average team: 17%\.$/);
    await expect(section.locator("#titleProfileSummary")).toHaveText("Above average in 1 of 1 league for 2027");
    // What is on screen is what the module says, and the league adds up to 2: two teams get there.
    const known = await page.evaluate(() => { const { league, mine } = titleChance(leagueData[0]); return { next: mine.next, after: mine.after, all: league.teams.reduce((sum, team) => sum + team.next, 0) }; });
    expect(known.all).toBeCloseTo(2, 9);
    await expect(toggle.locator(".title-next")).toHaveText(`${Math.round(100 * known.next)}%`);
    await expect(toggle.locator(".title-after")).toHaveText(`${Math.round(100 * known.after)}%`);
    expect((await toggle.boundingBox()).height).toBeGreaterThanOrEqual(44);

    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toBeFocused();
    // The two groups have the names of the goals, each with its season.
    await expect(row.locator(".title-profile-box h4")).toHaveText(["Win now · 2027", "Build · 2028"]);
    await expect(row.locator(".title-profile-count").first()).toHaveText(/^What teams had that reached the championship game the season after\. For you that is 2027\. You match \d of 6\.$/);
    await expect(row.locator(".title-profile-count").last()).toHaveText(/two seasons later\. For you that is 2028\. You match \d of 3\.$/);
    // What is missing comes first.
    const first = row.locator(".title-measure").first();
    await expect(first.locator("strong")).toHaveText("Running backs");
    await expect(first.locator(".title-measure-match")).toHaveText("Not yet");
    await expect(first).toContainText("You: 12th of 12, value 10");
    await expect(first).toContainText("Got there: 24% of the top third, 10% of the bottom third");
    await expect(row.locator(".title-measure").filter({ hasText: "Receivers" }).locator(".title-measure-match")).toHaveText("Like a finalist");
    await expect(row.locator(".title-measure").filter({ hasText: "Rookies" })).toContainText("You: tied 1st of 12, 1 player");
    const sure = section.locator("summary", { hasText: "How sure is this?" });
    await sure.focus();
    await page.keyboard.press("Enter");
    await expect(section).toContainText("It is a chance, not a promise.");
    await expect(section).toContainText("which two teams reached the next championship game. Who wins it is up to one week, so that is not counted.");
    expect(await noSideways(page)).toBe(true);
    expect(await page.evaluate(() => [...document.querySelectorAll("#titleProfileSection *")].every(item => item.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);

    // The same numbers under the score in Portfolio Summary.
    await page.locator("#portfolioSection > summary").click();
    await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
    const line = page.locator("#portfolio-detail-100 .title-line");
    await expect(line).toHaveAttribute("aria-label", new RegExp(`^Chance to reach the championship game: ${Math.round(100 * known.next)}% in 2027, ${Math.round(100 * known.after)}% in 2028\\. Average team: 17%\\.$`));
    expect(await line.evaluate(el => el.previousElementSibling.className)).toBe("outlook-head");
    // No text is cut: a box can fit while its text does not.
    expect(await line.evaluate(el => [...el.children].filter(item => item.scrollWidth > item.clientWidth + 1).map(item => item.textContent))).toEqual([]);
    expect(await line.evaluate(el => [...el.querySelectorAll("*")].filter(item => item.getBoundingClientRect().right > el.getBoundingClientRect().right).map(item => `${item.className} ${item.textContent} ${item.getBoundingClientRect().right} ${el.getBoundingClientRect().right}`))).toEqual([]);
    expect(await noSideways(page)).toBe(true);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("TITLE-PROFILE.1 other accounts see neither the section nor the line", async ({ page }) => {
  const { diagnostics, section } = await openTitle(page, titleFixture(), "somebody-else");
  await expect(section).toBeHidden();
  await page.locator("#portfolioSection > summary").click();
  await page.locator('#portfolioStandings [data-portfolio-league="100"]').click();
  await expect(page.locator("#portfolio-detail-100 .outlook-head")).toBeVisible();
  await expect(page.locator(".title-line")).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
});

for (const [name, options, why] of [
  ["a team that can still win this season", { settings: { trade_deadline: 99 } }, "Your team can still win the 2026 title."],
  ["a league of another size", { teams: 6 }, "Tested in leagues of 10 to 14 teams only."],
  ["a league that starts one quarterback", { slots: ["QB", "RB", "WR", "TE", "BN"] }, "Market values come from superflex leagues, and this league starts one quarterback."]
]) test(`TITLE-PROFILE.1 no number for ${name}, and the reason`, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const fixture = titleFixture(options);
  if (options.settings) fixture.getNFLWeek = () => 13;
  const { diagnostics, section } = await openTitle(page, fixture);
  await section.locator("summary").first().click();
  const without = section.locator("summary", { hasText: "1 league without a number" });
  await without.click();
  await expect(section.locator(".target-rest")).toHaveText(`Twelve Friends${why}`);
  await expect(section.locator("[data-title-league]")).toHaveCount(0);
  await expect(section).not.toContainText("%.");
  expect(await noSideways(page)).toBe(true);
  expect(diagnostics.errors).toEqual([]);
});

test("TITLE-PROFILE.1 a closed trade deadline early in the season is no reason for a number", async ({ page }) => {
  const fixture = titleFixture();
  fixture.getNFLWeek = () => 13;
  const { section } = await openTitle(page, fixture);
  await section.locator("summary").first().click();
  await section.locator("summary", { hasText: "1 league without a number" }).click();
  await expect(section.locator(".target-rest")).toContainText("The 2026 season has to be nearly over first.");
});

test("TITLE-PROFILE.1 opened again while it still works for the last account: it finishes", async ({ page }) => {
  const { diagnostics, section } = await openTitle(page, titleFixture());
  await page.evaluate(() => {
    const load = loadPortfolioPicks;
    portfolioHasPicks = () => true;
    loadPortfolioPicks = async item => {
      loadPortfolioPicks = load;
      titleState = newTitleState();
      renderTitleProfile();
      await new Promise(resolve => setTimeout(resolve, 50));
    };
  });
  await section.locator("summary").first().click();
  await expect(section.locator('[data-title-league="100"] .title-next')).toHaveText(/^\d+%$/);
  await expect(section).not.toContainText("Working out");
  expect(diagnostics.errors).toEqual([]);
});

test("TITLE-PROFILE.1 without market values it says so, and never shows 0%", async ({ page }) => {
  const { section } = await openTitle(page, titleFixture(), "browser-test", route => route.fulfill({ status: 500, body: "" }));
  await section.locator("summary").first().click();
  await expect(section).toContainText("Title Profile is unavailable right now.");
  await expect(section.locator("[data-title-league]")).toHaveCount(0);
  await expect(section).not.toContainText("0%");
});

// ---- TITLE-PROFILE.2 ----
// The teams of titleFixture; mine also has a young receiver and quarterback to spare, and
// the teams that rebuild have backs who are good now but not for long.
function planFixture() {
  const fixture = titleFixture(), rows = fixture.market.periods[0].rows;
  for (const [id, position, value, points] of [["191", "WR", 430, 11], ["192", "QB", 390, 10]]) {
    fixture.players[id] = { player_id: id, full_name: `Spare ${position}`, name: `Spare ${position}`, position, fantasy_positions: [position], team: "DAL", age: 23, years_exp: 2, metadata: { rookie_year: "2024" } };
    fixture.seasonStats.push({ player_id: id, stats: { pts_ppr: 1, gp: 12, rec: 12 * points } });
    fixture.market.assets.push({ id, name: `Spare ${position}`, position, team: "DAL", age: 23, rookie: false });
    rows.push(marketRow(id, value, 5));
    fixture.rosters[0].players.push(id);
  }
  for (const team of [9, 10, 11, 12]) fixture.players[`${team}01`].age = 26;
  rows.sort((a, b) => b.value - a.value);
  return fixture;
}
async function openPlan(page, { width = 390, theme = "dark", fixture = planFixture(), init } = {}) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
  if (init) await page.addInitScript(init);
  const { diagnostics, section } = await openTitle(page, fixture);
  await section.locator("summary").first().click();
  const row = section.locator('[data-title-league="100"]');
  await row.locator(".title-toggle").click();
  return { diagnostics, section, row, box: row.locator(".title-plan"), goal: name => row.locator(`[data-focus="plan-goal-100-${name}"]`) };
}
// Every trade of a plan as the page has it, to compare with what is on screen.
const planOnPage = page => page.evaluate(() => {
  const { plan } = savedTitlePlan(leagueData[0], tradeSuggestion(leagueData[0]), titleChance(leagueData[0]).league), percent = SCCTitleChance.percent;
  return { steps: plan.steps.map(step => [percent(step.next), percent(step.after)]), raw: plan.steps, moves: plan.moves.map(move => ({ them: move.them, group: move.group, sends: move.sends.map(piece => piece.name), gets: move.gets.map(piece => piece.name), backs: move.gets.some(piece => piece.position === "RB") })) };
});

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TITLE-PROFILE.2 builds a plan with the keyboard, and shows what each trade does at ${width}px`, async ({ page }) => {
    const { diagnostics, row, box, goal } = await openPlan(page, { width, theme });
    // What each goal means, with its season.
    await goal("build").click();
    await expect(box).toContainText("Build raises your chance to reach the 2028 championship game, with picks and players in their prime. It may cost some of your chance for 2027.");
    await expect(goal("build")).toBeFocused();
    await goal("now").click();
    await expect(box).toContainText("Win now raises your chance to reach the 2027 championship game. It may cost some of your chance for 2028.");
    const build = box.locator(".plan-build");
    await expect(build).toHaveText(/^Build my planabout \d+ seconds?$/);
    expect((await build.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await build.focus();
    await page.keyboard.press("Enter");
    const title = box.locator('[data-focus="plan-result-100"]');
    await expect(title).toHaveText(/^Your plan: \d trades?$/);
    await expect(title).toBeFocused();
    const { steps, moves, raw } = await planOnPage(page);
    expect(raw.at(-1).next - raw[0].next).toBeGreaterThanOrEqual(.02);
    expect(new Set(moves.map(move => move.them)).size).toBe(moves.length);
    // The first number is the chance on top, the last one that of the whole plan.
    await expect(row.locator(".title-chances strong").first()).toHaveText(steps[0][0]);
    await expect(box.locator(".plan-title + .plan-chances dd").first()).toHaveText(`${steps[0][0]} → ${steps.at(-1)[0]}`);
    const shown = box.locator(".plan-move");
    await expect(shown).toHaveCount(moves.length);
    for (const [i, move] of moves.entries()) {
      await expect(shown.nth(i).locator(".plan-manager")).toHaveText(new RegExp(`^${i + 1}\\. `));
      for (const name of [...move.sends, ...move.gets]) await expect(shown.nth(i).locator(".partner-pieces").filter({ hasText: name })).not.toHaveCount(0);
      await expect(shown.nth(i).locator(".plan-chances dt")).toHaveText(["2027", "2028"]);
    }
    await expect(box).toContainText(/your estimated chance goes from (about 1 in \d+ to 1 in \d+|\d+% to \d+%) for 2027\. Each trade is fair by market value and helps the other team too, but a manager can still say no\./);
    expect(await noSideways(page)).toBe(true);
    expect(await row.evaluate(el => [...el.querySelectorAll(".title-plan *")].filter(item => item.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).length)).toBe(0);

    // To the calculator with exactly these pieces, and back to the same trade.
    const open = shown.first().getByRole("button", { name: /^Open in calculator/ });
    await open.click();
    await expect(page.locator("#tradeView")).toContainText(moves[0].sends[0]);
    await expect(page.locator("#tradeView")).toContainText(moves[0].gets[0]);
    await page.getByRole("button", { name: "‹ Back to Title Profile" }).click();
    await expect(open).toBeFocused();
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("TITLE-PROFILE.2 one goal per league: a change in one section shows in the other, and each goal keeps its plan", async ({ page }) => {
  const { diagnostics, section, box, goal } = await openPlan(page);
  await goal("now").click();
  await box.locator(".plan-build").click();
  await expect(box.locator(".plan-move").first()).toBeVisible();
  const { moves } = await planOnPage(page);
  // A plan may ask for backs; my team has the worst of the league.
  expect(moves.some(move => move.backs)).toBe(true);
  await openTradeDesk(page);
  await page.locator("#tradeSuggestionsSection > summary").click();
  await page.locator('[data-suggest-league="100"] .suggest-toggle').click();
  await page.locator('[data-focus="partner-goal-100-build"]').click();
  // One section is open at a time; the league in it stays open.
  await openBetaTools(page);
  await section.locator("summary").first().click();
  await expect(goal("build")).toHaveAttribute("aria-pressed", "true");
  await expect(goal("now")).toHaveAttribute("aria-pressed", "false");
  await expect(box.locator(".plan-move")).toHaveCount(0);
  await box.locator(".plan-build").click();
  // Also for the season after.
  await expect(box.locator('[data-focus="plan-result-100"]')).toHaveText(/^Your plan: \d trades?$/);
  await expect(box).toContainText(/your estimated chance goes from (about 1 in \d+ to 1 in \d+|\d+% to \d+%) for 2028\./);
  const build = await planOnPage(page);
  expect(build.moves.some(move => move.backs)).toBe(true);
  expect(build.raw.at(-1).after - build.raw[0].after).toBeGreaterThanOrEqual(.02);
  await goal("now").click();
  // The plan of before, at once.
  await expect(box.locator(".plan-build")).toHaveCount(0);
  expect((await planOnPage(page)).moves).toEqual(moves);
  await openTradeDesk(page);
  await page.locator("#tradeSuggestionsSection > summary").click();
  await expect(page.locator('[data-focus="partner-goal-100-now"]')).toHaveAttribute("aria-pressed", "true");
  expect(diagnostics.errors).toEqual([]);
});

test("TITLE-PROFILE.2 progress, Cancel with the keyboard, and the time of the last run", async ({ page }) => {
  const { diagnostics, box, goal } = await openPlan(page);
  await goal("now").click();
  await page.evaluate(() => {
    // Each manager takes 500 ms by the clock of the page, and a tenth of a second here.
    const search = SCCTitlePlan.search, wait = window.setTimeout;
    let now = 0;
    window.planLooks = [];
    performance.now = () => now;
    SCCTitlePlan.search = (state, options) => { now += 500; window.planLooks.push(options.deep); return search(state, options); };
    window.setTimeout = (run, ms, ...args) => wait(run, ms || 100, ...args);
  });
  await box.locator(".plan-build").focus();
  await page.keyboard.press("Enter");
  const cancel = box.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await expect(box.locator(".plan-says")).toHaveText(/^Trade 1 of up to 3: [1-9]\d* of 11 managers checked, about \d+ seconds? left$/);
  expect(await box.locator("progress").evaluate(bar => bar.value)).toBeGreaterThan(0);
  expect((await cancel.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press("Enter");
  await expect(box.locator(".plan-build")).toBeFocused();
  await expect(box.locator(".plan-work")).toHaveCount(0);
  expect(await page.evaluate(() => [titlePlanRun, localStorage.getItem("scc_plan_ms_v1")])).toEqual([null, null]);
  await page.evaluate(() => { window.planLooks = []; });
  await box.locator(".plan-build").click();
  // Nobody has another trade at first sight: a closer look before the plan ends.
  await expect(box.locator(".plan-says")).toHaveText(/^Looking closer for trade \d of up to 3: \d+ of \d+ managers checked, about \d+ seconds? left$/);
  await expect(box.locator(".plan-title").first()).toBeVisible();
  // The next estimate goes by this device: all of this run, over the 30 looks of a plan
  // that finds three trades at once.
  const looks = await page.evaluate(() => window.planLooks), seconds = looks.length / 2;
  expect(looks.at(-1)).toBe(true);
  expect(Number(await page.evaluate(() => localStorage.getItem("scc_plan_ms_v1")))).toBeCloseTo(1000 * seconds / 30, 0);
  // Another goal meanwhile stops it.
  await goal("both").click();
  await expect(box.locator(".plan-build")).toHaveText(`Build my planabout ${Math.round(seconds)} seconds`);
  await box.locator(".plan-build").click();
  await expect(box.locator(".plan-work")).toBeVisible();
  await goal("build").click();
  await expect(box.locator(".plan-work")).toHaveCount(0);
  await expect(box.locator(".plan-build")).toBeEnabled();
  expect(diagnostics.errors).toEqual([]);
});

test("TITLE-PROFILE.2 says so when no trade helps, when it fails, and when the league can't trade yet", async ({ page }) => {
  const { box, goal } = await openPlan(page);
  await goal("now").click();
  await page.evaluate(() => { window.search = SCCTitlePlan.search; SCCTitlePlan.search = () => { throw new Error("broken"); }; });
  await box.locator(".plan-build").click();
  await expect(box).toContainText("The plan could not be worked out.");
  await page.evaluate(() => { SCCTitlePlan.search = () => null; });
  await box.getByRole("button", { name: /^Try again/ }).click();
  await expect(box.locator(".plan-title").first()).toHaveText("No trade to suggest");
  await expect(box).toContainText("No fair trade raises your chance for this goal by 2 points or more right now.");
  await expect(box.locator(".plan-move")).toHaveCount(0);
  // Past the trade deadline nothing can be done "now".
  await page.evaluate(() => { SCCTitlePlan.search = window.search; titlePlans.delete(leagueData[0]); renderTitleProfile(); });
  await box.locator(".plan-build").click();
  await expect(box.locator(".plan-when").first()).toHaveText(/^(Once your league is renewed|Later, from .+)$/);
  await expect(box.locator(".plan-when").filter({ hasText: /^(Now|In the next 30 days)$/ })).toHaveCount(0);
});

// ---- TITLE-PROFILE.3 ----
// planFixture with more backs in the market: seven share a backfield; Proven
// Runner (RB19, on team 3) and My Runner (RB20, mine) scored far above their price; Lead
// Runner (RB21, nobody's) only led his backfield, before Second Runner.
function signFixture(more = {}) {
  const fixture = planFixture(), rows = fixture.market.periods[0].rows, scored = {};
  const add = (id, name, team, value, points, chances, age = 25) => {
    fixture.players[id] = { player_id: id, full_name: name, position: "RB", fantasy_positions: ["RB"], team, age, years_exp: 4, metadata: { rookie_year: "2022" } };
    fixture.seasonStats.push({ player_id: id, stats: { gp: 12, pts_ppr: 12 * points, rec: 12 * points, rush_att: 12 * (chances - 2), rec_tgt: 24 } });
    if (value) {
      fixture.market.assets.push({ id, name, position: "RB", team, age, rookie: false });
      rows.push(marketRow(id, value, 5));
    }
    scored[id] = points;
  };
  for (let i = 0; i < 7; i++) add(`940${i}`, `Filler Runner${i}`, "NYJ", 200 - i, 8, 12);
  add("410", "Proven Runner", "BUF", 160, 26, 12, 29);
  add("411", "My Runner", "MIA", 150, 15.5, 12);
  add("412", "Lead Runner", "CHI", 140, 9, 16);
  add("413", "Second Runner", "CHI", 0, 5, 6.5);
  for (const [other, team] of [["414", "BUF"], ["415", "MIA"]]) add(other, `Other ${team}`, team, 0, 4, 12);
  rows.sort((a, b) => b.value - a.value);
  fixture.rosters[2].players.push("410");
  fixture.rosters[0].players.push("411");
  const asked = [];
  return { ...fixture, asked, ...more, weekStats: week => {
    asked.push(week);
    if (more.fail?.(week)) return [];
    return Object.entries(scored).map(([id, points]) => ({ player_id: id, team: fixture.players[id].team, opponent: "KC", stats: { gp: 1, pts_ppr: points } }));
  } };
}
const signsOpen = async (page, fixture, theme = "dark") => {
  await page.addInitScript(choice => localStorage.setItem("scc.theme", choice), theme);
  const { diagnostics, section } = await openTitle(page, fixture);
  await section.locator("summary").first().click();
  return { diagnostics, section, view: name => section.locator(`[data-focus="title-view-${name}"]`), row: id => section.locator(`[data-sign="${id}"]`) };
};

for (const [width, theme] of [[320, "light"], [390, "dark"], [1280, "dark"]]) {
  test(`TITLE-PROFILE.3 players who could outscore their price, with the keyboard at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const fixture = signFixture(), { diagnostics, section, view, row } = await signsOpen(page, fixture, theme);
    await expect(view("leagues")).toHaveAttribute("aria-pressed", "true");
    // Team Outlook reads the last five weeks; Week 10 is asked for only in this view.
    await expect(section.locator('[data-title-league="100"]')).toBeVisible();
    expect(fixture.asked).not.toContain(10);
    await view("signs").focus();
    await page.keyboard.press("Enter");
    await expect(view("signs")).toBeFocused();
    await expect(view("signs")).toHaveAttribute("aria-pressed", "true");
    expect((await view("signs").boundingBox()).height).toBeGreaterThanOrEqual(44);
    await expect(section.locator("[data-sign]")).toHaveCount(3);
    expect([...fixture.asked].sort((a, b) => a - b)).toEqual([10, 11, 12, 13, 14, 15]);
    // Widest gap first, then the one who only led his backfield.
    expect(await section.locator("[data-sign]").evaluateAll(list => list.map(item => item.dataset.sign))).toEqual(["410", "411", "412"]);
    await expect(section).toContainText("About 1 in 4 did, against 1 in 10 without a sign: 4 or more points a game above the price in the season after. A hint, not a forecast.");
    await expect(row("410")).toContainText(/Proven Runner RB · 29 · value [1-9]\d*/);
    await expect(row("410")).toContainText("Scored 26.0 a game, 12.1 is usual at his price");
    await expect(row("410").locator(".suggest-count")).toHaveText("+13.9a game");
    await expect(row("411")).toContainText("yours in 1 of 1 league");
    await expect(row("412")).toContainText("Led his backfield, no strong rival · free agent in 1");
    await expect(row("412").locator(".suggest-count")).toHaveCount(0);

    await row("410").locator(".suggest-toggle").focus();
    await page.keyboard.press("Enter");
    await expect(row("410").locator(".suggest-toggle")).toBeFocused();
    await expect(row("410")).toContainText("26.0 PPR points a game in 2026, in 12 games. Players at his price (RB19) usually score 12.1 the season after.");
    await expect(row("410")).toContainText("26.0 a game since Week 10.");
    await expect(row("410")).not.toContainText("Led his backfield");
    await expect(row("410")).toContainText("Usually cheaper from mid-March: running backs of 27 or older lost 7 to 13% from December to mid-March");
    await expect(row("410").locator(".sign-leagues li")).toHaveCount(1);
    await expect(row("410").locator(".sign-leagues li")).toContainText(/Twelve Friends.*has him · \+\d+\.\d points a week for your lineup in 2027/);
    await row("412").locator(".suggest-toggle").click();
    await expect(row("412")).toContainText("Led his backfield with 16.0 carries and targets a game. Next on CHI now: Second Runner with 6.5 last season.");
    await expect(row("412").locator(".sign-leagues li")).toContainText("Free agent");
    await expect(row("412").getByRole("button", { name: /^Open in calculator/ })).toHaveCount(0);
    await row("411").locator(".suggest-toggle").click();
    await expect(row("411")).toContainText("On your team in Twelve Friends.");
    await expect(row("411").locator(".sign-leagues li")).toHaveCount(0);
    expect(await noSideways(page)).toBe(true);
    expect(await section.evaluate(el => [...el.querySelectorAll("#titleProfileBody *")].filter(item => item.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).length)).toBe(0);

    // To the calculator with him, and back to the same player.
    const open = row("410").getByRole("button", { name: "Open in calculator: Proven Runner in Twelve Friends" });
    expect((await open.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await open.click();
    await expect(page.locator("#tradeView")).toContainText("Proven Runner");
    await page.getByRole("button", { name: "‹ Back to Title Profile" }).click();
    await expect(open).toBeFocused();
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("TITLE-PROFILE.3 a plan to win now names them, a plan to build does not", async ({ page }) => {
  const { diagnostics, section } = await signsOpen(page, signFixture()), league = section.locator('[data-title-league="100"]'), box = league.locator(".title-plan");
  await league.locator(".title-toggle").click();
  await league.locator('[data-focus="plan-goal-100-now"]').click();
  await box.locator(".plan-build").click();
  await expect(box.locator('[data-focus="plan-result-100"]')).toBeVisible();
  const inPlan = await page.evaluate(() => savedTitlePlan(leagueData[0], tradeSuggestion(leagueData[0]), titleChance(leagueData[0]).league).plan.moves.some(move => move.gets.some(piece => piece.id === "410")));
  const title = box.locator(".plan-title").filter({ hasText: "Could outscore their price" });
  // Not named twice when the plan asks for him already.
  await expect(title).toHaveCount(inPlan ? 0 : 1);
  // Without trades it is still worth asking about him.
  await page.evaluate(() => { SCCTitlePlan.search = () => null; titlePlans.delete(leagueData[0]); renderTitleProfile(); });
  await box.locator(".plan-build").click();
  await expect(box.locator('[data-focus="plan-result-100"]')).toHaveText("No trade to suggest");
  await expect(title).toHaveCount(1);
  await expect(box).toContainText(/Proven Runner RB · 29 · value \d+.* has him\. \+\d+\.\d points a week for your lineup before this plan\. Scored 26\.0 a game, 12\.1 is usual at his price\./);
  await expect(box).not.toContainText("My Runner RB");
  await expect(box).not.toContainText("Lead Runner RB");
  await league.locator('[data-focus="plan-goal-100-build"]').click();
  await box.locator(".plan-build").click();
  await expect(box.locator('[data-focus="plan-result-100"]')).toBeVisible();
  await expect(title).toHaveCount(0);
  expect(diagnostics.errors).toEqual([]);
});

test("TITLE-PROFILE.3 weeks that do not load are said, and asked for again on opening", async ({ page }) => {
  let broken = true;
  const { section, view } = await signsOpen(page, signFixture({ fail: week => broken && week === 10 }));
  await view("signs").click();
  await expect(section).toContainText("The points or market values did not load. Close and open Title Profile to try again.");
  await expect(section.locator("[data-sign]")).toHaveCount(0);
  // The chances do not need them.
  await view("leagues").click();
  await expect(section.locator('[data-title-league="100"]')).toBeVisible();
  await view("signs").click();
  broken = false;
  await section.locator("summary").first().click();
  await section.locator("summary").first().click();
  await expect(section.locator("[data-sign]")).toHaveCount(3);
});

test("TITLE-PROFILE.3 waits for a whole season, and asks for nothing until then", async ({ page }) => {
  const fixture = signFixture({ getNFLWeek: () => 14 }), { section, view } = await signsOpen(page, fixture);
  await view("signs").click();
  await expect(section).toContainText("This goes by a whole season and comes back after Week 14.");
  await expect(section.locator("[data-sign]")).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(fixture.asked.filter(week => week < 9)).toEqual([]);
  expect(new Set(fixture.asked).size).toBeLessThanOrEqual(5);
});
