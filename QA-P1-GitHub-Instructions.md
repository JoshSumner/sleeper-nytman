# P1 release corrections — QA.01 and QA.02

Branch: `feature/injury-report-names`

Baseline: `cffdcfd698166afd1c204c1a5327b9fdf6327750`

Apply in order. Each search block is unique in the supplied baseline or preceding edit. Replace the entire search block, including its first and last lines. Leave unrelated code unchanged.

Browser execution is pending: Playwright is not installed in the current environment. The new tests are candidates, not confirmed passing browser tests.

## Change 1

**File:** `prepare_command_center_pages.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
  const files = new Set(["index.html", "nfl-injury-preview.html", "gameday.html", "gameday.css", "help/gameday.html", "nfl_injuries_combined.json", "nfl_injuries_staging.json", "nfl_team_sources.json", "help/help.css", "help/auto-subs.html", "help/data-controls.html", "help/lineup-alerts.html", "help/lineup-suggestions.html"]);
```

### Replace With

Replace the entire search block with:

```javascript
  const files = new Set(["index.html", "nfl-injury-preview.html", "gameday.html", "gameday.css", "help/gameday.html", "help/monday-night-miracles.html", "nfl_injuries_combined.json", "nfl_injuries_staging.json", "nfl_team_sources.json", "help/help.css", "help/auto-subs.html", "help/data-controls.html", "help/lineup-alerts.html", "help/lineup-suggestions.html"]);
```

## Change 2

**File:** `test_command_center_browser.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
    if (url.hostname === "www.googletagmanager.com") {
```

### Replace With

Replace the entire search block with:

```javascript
    if (options.exposureFixtures && url.hostname === "sleepercdn.com") {
      return route.fulfill({
        status: 200,
        contentType: "image/png",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAACgAAAAoCAIAAAADnC86AAAATElEQVR4nGN8+PAhw0AApgGxddTiUYtHLR4WFrPgl7aNbibb6MNLa/HIjrygHrV41OJRi0ctHrV41OJRi0ctHrV41OJRi0ctHkIWAwC1zAX1SE9D9wAAAABJRU5ErkJggg==", "base64")
      });
    }

    if (url.hostname === "www.googletagmanager.com") {
```

## Change 3

**File:** `test_command_center_browser.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
      if (path.startsWith("/stats/nfl/")) {
        return json([]);
       }
```

### Replace With

Replace the entire search block with:

```javascript
      if (path.startsWith("/stats/nfl/")) {
        if (options.exposureFixtures) {
          const week = Number(path.split("/").pop());
          const points = { 1: 10, 2: 0, 3: -2 }[week];
          if (points !== undefined) {
            return json([{ player_id: "123", stats: { pts_ppr: points } }]);
          }
        }
        return json([]);
       }
```

## Change 4

**File:** `test_command_center_browser.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
const base = "http://localhost:8000";
```

### Replace With

Replace the entire search block with:

```javascript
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
    expect(fs.readFileSync(path.join(destination, "help/monday-night-miracles.html"), "utf8"))
      .toBe(fs.readFileSync(path.join(__dirname, "help/monday-night-miracles.html"), "utf8"));
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});

for (const width of [390, 1440]) {
  test(`expanded Player Exposure renders at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const snapshot = stagingSnapshot();
    snapshot.events.push({ ...snapshot.events[0], player: "Example Player Jr." });
    const diagnostics = await prepare(page, {
      exposureFixtures: true,
      players: { "123": { ...player, number: 18 } },
      getStagingSnapshot: () => snapshot
    });
    await loadRecommendationDashboard(page);
    await page.locator("#exposureSection > summary").click();
    const toggle = page.locator(width === 390
      ? '.card-header[data-player-id="123"]'
      : '.player-button[data-player-id="123"]');
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    const host = width === 390
      ? toggle.locator("..").locator(".card-details")
      : toggle.locator("../..").locator("xpath=following-sibling::tr[1]").locator("td");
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
    const chart = host.locator(".ppr-chart-svg");
    await expect(chart).toBeVisible();
    await expect(chart.locator('rect[fill="currentColor"] > title')).toHaveText([
      "Week 1: 10.0 PPR (actual)", "Week 2: 0.0 PPR (actual)", "Week 3: -2.0 PPR (actual)"
    ]);
    await expect(chart.locator('rect[fill^="url(#ppr-projection-"] > title')).toHaveCount(5);
    await expect(chart.locator(".ppr-average")).toHaveCount(1);
    await expect(host.locator(".ppr-avg")).toHaveText("Avg 2.7");
    await expect(chart.locator('text[pointer-events="none"]')).toHaveCount(8);
    await toggle.click();
    await expect(host).toBeHidden();
    await toggle.click();
    await expect(host.locator(".exposure-profile")).toHaveCount(1);
    await expect(host.locator(".ppr-chart")).toHaveCount(1);
    expect(diagnostics.errors).toEqual([]);
    expect(diagnostics.unexpectedRequests).toEqual([]);
  });
}

test("healthy Player Exposure omits empty practice section", async ({ page }) => {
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

```

### Commit Message

```text
Fix help deployment and add Player Exposure browser regression coverage
```

Run the existing Test Command Center Browser workflow. Do not merge until the new tests pass. No P2/P3 fixes are included.
