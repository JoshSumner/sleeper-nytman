# EXP.2B.4 — Trading card refinement

Baseline: `6f2ba1c640d575e7dbb5c748c510c6c594b238c2`. Apply both changes in order on `feature/injury-report-names`.

## Change 1

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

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
        const url = `https://sleepercdn.com/content/nfl/players/${encodeURIComponent(String(player.id))}.jpg`;
    getExposureHeadshot(url).then(src => {
      if (image.isConnected) image.src = src;
    });
  }

  const identity = append(profile, "div", "", "exposure-profile-identity");
  append(identity, "strong", player.name);
  append(identity, "span", `${player.position} · ${player.team}`);
}
```

### Replace With

Replace the entire renderExposureProfile function, including its closing brace. Leave renderExposurePractice and the background removal/cache functions unchanged.

```javascript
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
  append(identity, "span", `${player.position} · ${player.team}`);
}
```

## Change 2

**File:** `index.html` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```css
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

### Replace With

Replace the entire CSS block shown, from .exposure-profile through the final .exposure-profile-identity span rule. Leave .exposure-practice-days and all subsequent CSS unchanged.

```css
.exposure-profile {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  width: 100%;
  max-width: 480px;
  margin: 0 0 16px;
  box-sizing: border-box;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: linear-gradient(135deg, transparent, rgba(128,128,128,.09));
  color: var(--chart-color, var(--text));
}
.exposure-profile-logo {
  position: absolute;
  top: 12px;
  right: 4%;
  width: 44%;
  height: 148px;
  object-fit: contain;
  background: transparent;
  opacity: .13;
  z-index: -1;
  pointer-events: none;
}
.exposure-profile-number {
  position: absolute;
  top: 12px;
  left: 5%;
  z-index: -1;
  font-size: clamp(72px, 24vw, 132px);
  font-weight: 900;
  font-style: italic;
  line-height: 1;
  opacity: .18;
  pointer-events: none;
}
.exposure-profile-portrait {
  display: flex;
  justify-content: center;
  align-items: flex-end;
  min-width: 0;
  padding-top: 8px;
}
.exposure-profile-photo {
  display: block;
  width: min(100%, 280px);
  height: auto;
  aspect-ratio: 350 / 254;
  object-fit: contain;
  object-position: center bottom;
  background: transparent;
}
.exposure-profile-identity {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 0;
  margin-top: -24px;
  padding: 4px 12px 12px;
  text-align: center;
  overflow-wrap: anywhere;
  background: linear-gradient(to bottom, transparent, rgba(12,16,23,.72));
}
.exposure-profile-portrait:not(:has(img)) {
  min-height: 104px;
}
.exposure-profile-portrait:not(:has(img)) + .exposure-profile-identity {
  margin-top: 0;
}
.exposure-profile-identity strong {
  font-size: clamp(18px, 5.5vw, 25px);
  line-height: 1.15;
  color: var(--text);
  text-shadow: 0 2px 5px rgba(0,0,0,.85);
}
.exposure-profile-identity span { font-size: 12px; color: var(--muted); }
```

### Commit Message

Commit both changes together.

```text
Refine expanded player trading cards with layered team branding
```

## Acceptance testing

Confirm workflows pass, download the updated ZIP, add the staging JSON, restart Ruby and open http://localhost:8000/?injuryPreview=1. Test desktop and mobile, including long names, missing images, team defenses, transparent logos, number without #, and unchanged practice reports. The name overlaps only the bottom 24px of the portrait row and wraps downward. This is a layout safeguard, not face detection; inspect unusual portrait crops. Logo opacity is 13%. Browser rendering and live image quality are not independently verified.
