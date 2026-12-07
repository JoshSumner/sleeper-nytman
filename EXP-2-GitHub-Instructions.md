# EXP.2 - Expanded player trading card

Branch: `feature/injury-report-names`

Apply in order. Replace each complete search block, including its first and last lines. Leave all other code unchanged.

## Change 1

**File:** `app.js` (repository root)

**Branch:** `feature/injury-report-names`

### Search For

```javascript
function renderExposurePractice(host, player) {
```

### Replace With

```javascript
function renderExposureProfile(host, player) {
  if (host.querySelector(".exposure-profile")) return;
  const raw = playerDatabase?.[String(player.id)] || {};
  const profile = document.createElement("section");
  profile.className = "exposure-profile";
  host.prepend(profile);

  const number = String(raw.number ?? "").trim();
  if (/^\d{1,2}$/.test(number)) {
    const jersey = append(profile, "span", `#${number}`, "exposure-profile-number");
    jersey.setAttribute("aria-label", `Jersey number ${number}`);
  }

  if (/^\d+$/.test(String(player.id)) &&
      !/^(DEF|DST)$/i.test(String(player.position))) {
    const image = append(profile, "img", "", "exposure-profile-photo");
    image.alt = "";
    image.addEventListener("error", () => image.remove(), { once: true });
    image.src = `https://sleepercdn.com/content/nfl/players/${encodeURIComponent(String(player.id))}.png`;
  }

  const identity = append(profile, "div", "", "exposure-profile-identity");
  append(identity, "strong", player.name);
  append(identity, "span", `${player.position} · ${player.team}`);
}

function renderExposurePractice(host, player) {
```

## Change 2

**File:** `app.js` (repository root)

**Branch:** `feature/injury-report-names`

### Search For

```javascript
    if (desktopOpen) {
      renderExposurePractice(cell, p);
```

### Replace With

```javascript
    if (desktopOpen) {
      renderExposureProfile(cell, p);
      renderExposurePractice(cell, p);
```

## Change 3

**File:** `app.js` (repository root)

**Branch:** `feature/injury-report-names`

### Search For

```javascript
        renderExposurePractice(cell, p);
        if (!cell.querySelector(".ppr-chart")) makePprChart(cell,p);
```

### Replace With

```javascript
        renderExposureProfile(cell, p);
        renderExposurePractice(cell, p);
        if (!cell.querySelector(".ppr-chart")) makePprChart(cell,p);
```

## Change 4

**File:** `app.js` (repository root)

**Branch:** `feature/injury-report-names`

### Search For

```javascript
    if (mobileOpen) {
      renderExposurePractice(mobileDetails, p);
```

### Replace With

```javascript
    if (mobileOpen) {
      renderExposureProfile(mobileDetails, p);
      renderExposurePractice(mobileDetails, p);
```

## Change 5

**File:** `app.js` (repository root)

**Branch:** `feature/injury-report-names`

### Search For

```javascript
        renderExposurePractice(mobileDetails, p);
        if (!mobileDetails.querySelector(".ppr-chart")) makePprChart(mobileDetails,p);
```

### Replace With

```javascript
        renderExposureProfile(mobileDetails, p);
        renderExposurePractice(mobileDetails, p);
        if (!mobileDetails.querySelector(".ppr-chart")) makePprChart(mobileDetails,p);
```

## Change 6

**File:** `index.html` (repository root)

**Branch:** `feature/injury-report-names`

### Search For

```css
.exposure-practice[hidden] { display: none; }
```

### Replace With

```css
.exposure-practice[hidden] { display: none; }

.exposure-profile {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  align-items: flex-end;
  gap: 12px;
  min-height: 112px;
  max-width: 480px;
  margin: 0 0 16px;
  padding: 12px;
  box-sizing: border-box;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: linear-gradient(135deg, transparent, rgba(128,128,128,.09));
  color: var(--chart-color, var(--text));
}
.exposure-profile-number {
  position: absolute;
  top: 0;
  right: 10px;
  z-index: -1;
  font-size: clamp(54px, 14vw, 100px);
  font-weight: 800;
  font-style: italic;
  line-height: 1;
  opacity: .18;
  pointer-events: none;
}
.exposure-profile-photo {
  width: 112px;
  height: 100px;
  max-width: 38%;
  object-fit: contain;
  object-position: bottom;
  background: transparent;
  flex-shrink: 0;
}
.exposure-profile-identity {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.exposure-profile-identity strong { font-size: 18px; color: var(--text); }
.exposure-profile-identity span { font-size: 12px; color: var(--muted); }
```

### Commit Message

```text
Add expanded Player Exposure trading card with Sleeper headshot
```
