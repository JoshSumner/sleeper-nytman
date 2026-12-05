# SCHED.9C / SCHED.10 — GitHub implementation instructions

Branch: `injury-report-testing`

Baseline: `2ccb2ace3f6371a2ff1ee6f3c12ade62b5d11f23`. Apply all changes before evaluating workflow results. Do not modify main or the injury JSON.

For each change, replace the entire exact Search For block with the Replace With block. Context lines are included to uniquely locate each edit. Apply changes in order.

## Change 1

**File:** `app.js`  
**Path:** `/app.js`  
**Branch:** `injury-report-testing`

### Search For

```javascript
const API = "https://api.sleeper.app/v1";
const STATS_API = "https://api.sleeper.com/stats/nfl";
const PROJ_API = "https://api.sleeper.com/projections/nfl";
const ESPN_API =
  "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";
const MIN_GAIN = 2.5;
const USERNAME_KEY = "sleeper_command_center_username";

```

### Replace With

```javascript
const API = "https://api.sleeper.app/v1";
const STATS_API = "https://api.sleeper.com/stats/nfl";
const PROJ_API = "https://api.sleeper.com/projections/nfl";
const SLEEPER_SCHEDULE_API = "https://api.sleeper.app";
const MIN_GAIN = 2.5;
const USERNAME_KEY = "sleeper_command_center_username";

```

## Change 2

**File:** `app.js`  
**Path:** `/app.js`  
**Branch:** `injury-report-testing`

### Search For

```javascript
  trackEvent("view_ppr_chart");
}


// Bye-week configuration supplied for 2026.
// Other weeks remain unverified.
const VERIFIED_BYES = {
  12: [],
  13: ["BAL","IND","LV","NYJ"],
  14: ["DAL","ARI"]
};

const NFL_TEAMS = new Set([
  "ARI","ATL","BAL","BUF","CAR","CHI","CIN","CLE",
```

### Replace With

```javascript
  trackEvent("view_ppr_chart");
}


const NFL_TEAMS = new Set([
  "ARI","ATL","BAL","BUF","CAR","CHI","CIN","CLE",
```

## Change 3

**File:** `app.js`  
**Path:** `/app.js`  
**Branch:** `injury-report-testing`

### Search For

```javascript

function byeStatus(team,week) {
  const code = normalizeTeam(team);

  if (!NFL_TEAMS.has(code)) return "unknown";

  if (!Object.prototype.hasOwnProperty.call(
    VERIFIED_BYES,week
  )) return "unknown";

  return VERIFIED_BYES[week].includes(code)
    ? "bye" : "not_bye";
}

```

### Replace With

```javascript

function byeStatus(team,week) {
  const code = normalizeTeam(team);
  if (!NFL_TEAMS.has(code) ||
      !hasVerifiedNFLSchedule(week,currentSchedule)) {
    return "unknown";
  }
  return currentSchedule.byeTeams.includes(code)
    ? "bye" : "not_bye";
}

```

## Change 4

**File:** `app.js`  
**Path:** `/app.js`  
**Branch:** `injury-report-testing`

### Search For

```javascript
// NFL SCHEDULE
// ----------------------------------

function parseSchedule(data) {
  if (!Array.isArray(data.events) ||
      !data.events.length) {
    throw new Error("No NFL games returned");
  }

  const games = new Map();

  for (const event of data.events) {
    const teams =
      event.competitions?.[0]?.competitors || [];

    const home = teams.find(
      t => t.homeAway === "home"
    );
    const away = teams.find(
      t => t.homeAway === "away"
    );

    const h = normalizeTeam(
      home?.team?.abbreviation
    );
    const a = normalizeTeam(
      away?.team?.abbreviation
    );

    if (!NFL_TEAMS.has(h) ||
        !NFL_TEAMS.has(a) || h === a) continue;

    const status = event.status?.type;

    const state = status?.completed ? "Final" :
      status?.state === "in" ? "Live" :
      status?.state === "pre" ? "Scheduled" : "Unknown";

    games.set(h,{
      home:true,opponent:a,date:event.date,state
    });
    games.set(a,{
      home:false,opponent:h,date:event.date,state
    });
  }

  if (!games.size) {
    throw new Error("No valid NFL games");
  }

  return games;
}

async function fetchSchedule(week) {
  const data = await getData(
    `${ESPN_API}?dates=${SEASON}` +
    `&seasontype=2&week=${week}&limit=100`
  );

  return parseSchedule(data);
}

function scheduleInfo(team,schedule) {
```

### Replace With

```javascript
// NFL SCHEDULE
// ----------------------------------

function parseSchedule(season,weekly,week) {
  const result = globalThis.NFL_SleeperWeeklySchedule
    .adaptSleeperWeeklySchedule(season,weekly,{
      season:Number(SEASON),week,season_type:"REG"
    });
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
    games.set(h,{home:true,opponent:a,date,state});
    games.set(a,{home:false,opponent:h,date,state});
  }
  games.week = week;
  games.byeTeams = Object.freeze([...result.schedule.teams_without_games]);
  if (!hasVerifiedNFLSchedule(week,games)) {
    throw new Error("Incomplete validated NFL schedule");
  }
  return games;
}

async function fetchSchedule(week) {
  const [season,weekly] = await Promise.all([
    getData(`${SLEEPER_SCHEDULE_API}/schedule/nfl/regular/${SEASON}`),
    getData(`${SLEEPER_SCHEDULE_API}/scores/nfl/regular/${SEASON}/${week}`)
  ]);
  return parseSchedule(season,weekly,week);
}

function scheduleInfo(team,schedule) {
```

## Change 5

**File:** `app.js`  
**Path:** `/app.js`  
**Branch:** `injury-report-testing`

### Search For

```javascript
    currentProjections = next;
    currentDataReady = true;

    const byeTeams = VERIFIED_BYES[week];

    const byeNote = byeTeams
      ? `${byeTeams.length} configured bye teams`
      : "Bye schedule unverified";

    text("currentWeekStatus",
```

### Replace With

```javascript
    currentProjections = next;
    currentDataReady = true;

    const byeTeams = schedule.byeTeams;

    const byeNote = byeTeams
      ? `${byeTeams.length} verified bye teams`
      : "Bye schedule unverified";

    text("currentWeekStatus",
```

## Change 6

**File:** `app.js`  
**Path:** `/app.js`  
**Branch:** `injury-report-testing`

### Search For

```javascript
    return false;
  }

  const byeTeams = VERIFIED_BYES[week];

  const byes = new Set(
    Array.isArray(byeTeams) ? byeTeams : []
  );

  if (
    Array.isArray(byeTeams) &&
```

### Replace With

```javascript
    return false;
  }

  const byeTeams = schedule.byeTeams;

  if (schedule.week !== week || !Array.isArray(byeTeams)) return false;

  const byes = new Set(byeTeams);

  if (
    Array.isArray(byeTeams) &&
```

## Change 7

**File:** `app.js`  
**Path:** `/app.js`  
**Branch:** `injury-report-testing`

### Search For

```javascript
      "regular";

  
  // Validate schedule coverage, including known bye teams.
  const byeTeams = VERIFIED_BYES[currentNFLWeek];

  const scheduleCoverageReady =
    currentSchedule instanceof Map &&
    (
      (
        currentSchedule.size === NFL_TEAMS.size &&
        [...NFL_TEAMS].every(team =>
          currentSchedule.has(team)
        ) &&
        (
          !Array.isArray(byeTeams) ||
          byeTeams.length === 0
        )
      ) ||
      (
        Array.isArray(byeTeams) &&
        currentSchedule.size + byeTeams.length ===
          NFL_TEAMS.size &&
        [...NFL_TEAMS].every(team =>
          currentSchedule.has(team) !==
            byeTeams.includes(team)
        )
      )
    );

  const dataReady =
    modulesReady &&
```

### Replace With

```javascript
      "regular";

  
  // Validate schedule coverage, including verified bye teams.
  const scheduleCoverageReady =
    hasVerifiedNFLSchedule(currentNFLWeek,currentSchedule);

  const dataReady =
    modulesReady &&
```

## Change 8

**File:** `app.js`  
**Path:** `/app.js`  
**Branch:** `injury-report-testing`

### Search For

```javascript

  append(
    reportDetails, "p",
    "ESPN — NFL matchup and kickoff information."
  );

  append(
```

### Replace With

```javascript

  append(
    reportDetails, "p",
    "Sleeper — NFL matchup and kickoff information."
  );

  append(
```

### Commit Message

```text
SCHED.9C/SCHED.10 - Update app.js for Sleeper schedule integration
```

## Change 9

**File:** `index.html`  
**Path:** `/index.html`  
**Branch:** `injury-report-testing`

### Search For

```html

<script src="monday_night_miracles.js"></script>
<script src="monday_night_scoring.js"></script>  
<script src="app.js"></script>

</body>
```

### Replace With

```html

<script src="monday_night_miracles.js"></script>
<script src="monday_night_scoring.js"></script>  
<script src="nfl_sleeper_schedule_validation.js"></script>
<script src="nfl_sleeper_weekly_schedule.js"></script>
<script src="app.js"></script>

</body>
```

### Commit Message

```text
SCHED.9C/SCHED.10 - Update index.html for Sleeper schedule integration
```

## Change 10

**File:** `test_command_center_browser.js`  
**Path:** `/test_command_center_browser.js`  
**Branch:** `injury-report-testing`

### Search For

```javascript
  }
};

const schedule = {
  events: [{
    id: "300",
    date: "2026-12-06T18:00:00Z",
    status: {
      type: {
        state: "pre",
        completed: false
      }
    },
    competitions: [{
      competitors: [
        {
          homeAway: "home",
          team: { abbreviation: "PHI" }
        },
        {
          homeAway: "away",
          team: { abbreviation: "DAL" }
        }
      ]
    }]
  }]
};

function stagingSnapshot(week = 13) {
  return {
```

### Replace With

```javascript
  }
};

const { NFL_TEAMS } = require("./nfl_sleeper_schedule_validation.js");

function seasonSchedule() {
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
      games.push({game_id:`2026-${week}-${i}`,week,home:teams[i],away:teams[i+1],date,status:"pre_game"});
    }
  }
  return games;
}

function weeklySchedule(week) {
  return seasonSchedule().filter(game => game.week === week).map(game => {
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
```

## Change 11

**File:** `test_command_center_browser.js`  
**Path:** `/test_command_center_browser.js`  
**Branch:** `injury-report-testing`

### Search For

```javascript
      }
    }

    if (
      url.hostname === "site.api.espn.com" &&
      path.endsWith("/scoreboard")
    ) {
      const requestedWeek = Number(
        url.searchParams.get("week")
      );

      if (requestedWeek === 14) {
        const nextSchedule =
          JSON.parse(JSON.stringify(schedule));

        nextSchedule.events[0].id = "301";

        nextSchedule.events[0].date =
          "2026-12-13T18:00:00Z";

        nextSchedule.events[0]
          .competitions[0]
          .competitors[1]
          .team.abbreviation = "NYG";

        return json(nextSchedule);
      }

      return json(schedule);
    }

    if (
```

### Replace With

```javascript
      }
    }

    if (url.hostname === "api.sleeper.app") {
      if (path === "/schedule/nfl/regular/2026") return json(seasonSchedule());
      if (path.startsWith("/scores/nfl/regular/2026/")) {
        return json(weeklySchedule(Number(path.split("/").pop())));
      }
    }

    if (
```

## Change 12

**File:** `test_command_center_browser.js`  
**Path:** `/test_command_center_browser.js`  
**Branch:** `injury-report-testing`

### Search For

```javascript
    .toContainText("Sleeper");

  await expect(reportDetails)
    .toContainText("ESPN");

  await expect(reportDetails)
    .toContainText("NFL practice reports");
```

### Replace With

```javascript
    .toContainText("Sleeper");

  await expect(reportDetails)
    .toContainText("Sleeper — NFL matchup and kickoff information.");

  await expect(reportDetails)
    .toContainText("NFL practice reports");
```

### Commit Message

```text
SCHED.9C/SCHED.10 - Update test_command_center_browser.js for Sleeper schedule integration
```

## Change 13

**File:** `data-controls.html`  
**Path:** `/help/data-controls.html`  
**Branch:** `injury-report-testing`

### Search For

```html
      </li>

      <li>
        ESPN provides NFL schedules and game status.
      </li>

      <li>
```

### Replace With

```html
      </li>

      <li>
        Sleeper provides NFL schedules and game status.
      </li>

      <li>
```

### Commit Message

```text
SCHED.9C/SCHED.10 - Update help/data-controls.html for Sleeper schedule integration
```

## Change 14

**File:** `lineup-alerts.html`  
**Path:** `/help/lineup-alerts.html`  
**Branch:** `injury-report-testing`

### Search For

```html
      </li>

      <li>
        ESPN provides NFL schedules
        and game status information.
      </li>

```

### Replace With

```html
      </li>

      <li>
        Sleeper provides NFL schedules
        and game status information.
      </li>

```

### Commit Message

```text
SCHED.9C/SCHED.10 - Update help/lineup-alerts.html for Sleeper schedule integration
```

## Change 15

**File:** `lineup-suggestions.html`  
**Path:** `/help/lineup-suggestions.html`  
**Branch:** `injury-report-testing`

### Search For

```html
      </li>

      <li>
        ESPN provides NFL schedule and
        game status information.
      </li>

```

### Replace With

```html
      </li>

      <li>
        Sleeper provides NFL schedule and
        game status information.
      </li>

```

### Commit Message

```text
SCHED.9C/SCHED.10 - Update help/lineup-suggestions.html for Sleeper schedule integration
```

## Validation

Run Test NFL Snapshot Validation and Test Command Center Browser on the final commit. Expected Snapshot Validation baseline: 588 tests; browser suite: 30 defined executions, not yet validated. Then use the existing Ruby local testing guide with the latest staging artifact. Verify current and historical schedules, byes, unavailable schedule handling, lineup alerts, suggestions, Auto-Subs, locks and desktop/mobile layout. Do not merge until approved.

## Limitations

These edits reproduce the existing candidate exactly. Non-browser regression results are from the prior audit. Browser execution and live Sleeper CORS remain unverified. No GitHub changes were made.
