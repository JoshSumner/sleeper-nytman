"use strict";

/*
 * Season calendar (YEAR.1): which part of the year it is, and which NFL season the
 * numbers on screen belong to. Loads before app.js and gameday.js.
 *
 * Outside the regular season the app keeps the last finished season at week 18, so
 * points, ranks and trade goals stay as they were on its last day.
 */
(function (root) {
  const LAST_WEEK = 18;
  const STORE = "scc_season_v1";
  const whole = value => value != null && value !== "" && Number.isInteger(Number(value)) ? Number(value) : null;
  const dayOf = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

  // The season being played, or the last one played. A guess from the date, for
  // the moment before Sleeper answers.
  function seasonFor(date) {
    return date.getFullYear() - (date.getMonth() >= 8 ? 0 : 1);
  }

  /*
   * Sleeper's season status as {phase, season, week, next, starts}, or null when it
   * makes no sense. phase: "season", "playoffs", "offseason" or "preseason".
   * season: the one played or last played. week: its week, 18 once it is over.
   * starts: the day the next season begins, or null until Sleeper has it.
   */
  function read(state, now = new Date()) {
    const named = whole(state?.season), week = whole(state?.week), type = String(state?.season_type || "").toLowerCase();
    if (named === null || named < 2000 || named > 2100) return null;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(state.season_start_date || "") ? state.season_start_date : null;
    const result = (phase, season) => ({
      phase, season, week: phase === "season" ? week : LAST_WEEK, next: season + 1,
      starts: phase !== "season" && day && day.startsWith(String(season + 1)) ? day : null
    });
    if (type === "regular") {
      if (week === null || week < 0) return null;
      if (week > LAST_WEEK) return result("playoffs", named);
      return week === 0 ? result("preseason", named - 1) : result("season", named);
    }
    if (type === "post") return result("playoffs", named);
    if (type === "pre") return result("preseason", named - 1);
    if (type !== "off") return null;
    // Sleeper names the coming season at some point in the offseason: played or not?
    const played = day && day.startsWith(String(named)) ? day <= dayOf(now)
      : typeof state.season_has_scores === "boolean" ? state.season_has_scores
      : named <= seasonFor(now);
    return result("offseason", played ? named : named - 1);
  }

  // A finished league has no lineup left to set.
  function leagueFinished(league) {
    return String(league?.status || "") === "complete";
  }

  // Any part of the year on the real, finished 2025 season. On this computer only,
  // like the practice report preview: ?season=playoffs, offseason or preseason.
  // lastweek is week 18, when most leagues are finished and the NFL is not. In
  // renewed and preseason the 2026 leagues are shown as if they were just renewed.
  const PREVIEWS = {
    lastweek: { season: "2025", season_type: "regular", week: 18 },
    playoffs: { season: "2025", season_type: "post", week: 1, season_has_scores: true },
    offseason: { season: "2025", season_type: "off", week: 0, season_has_scores: true },
    renewed: { season: "2025", season_type: "off", week: 0, season_has_scores: true },
    preseason: { season: "2026", season_type: "pre", week: 2, season_start_date: "2026-09-09" }
  };

  function preview(place = root.location) {
    if (!["localhost", "127.0.0.1", "[::1]"].includes(place?.hostname)) return null;
    const name = new URLSearchParams(place.search).get("season");
    const chopped = previewChopped(place);
    if (chopped) return { season: String(chopped.season), season_type: "regular", week: chopped.week };
    return name && Object.hasOwn(PREVIEWS, name) ? { ...PREVIEWS[name] } : null;
  }

  // A finished week of Chopped leagues (chopped_replay.js): ?season=chopped&week=7, 2026
  // unless &year=2025.
  function previewChopped(place = root.location) {
    if (!["localhost", "127.0.0.1", "[::1]"].includes(place?.hostname)) return null;
    const asked = new URLSearchParams(place.search), week = whole(asked.get("week")) ?? 7;
    return asked.get("season") === "chopped" && week >= 1 && week <= 17 ? { season: asked.get("year") === "2025" ? 2025 : 2026, week } : null;
  }

  // In a preview: whether next season's leagues are there yet. Null outside one.
  function previewRenewed(place = root.location) {
    return preview(place) ? ["renewed", "preseason"].includes(new URLSearchParams(place.search).get("season")) : null;
  }

  function saved(store) {
    try {
      const season = whole(store.getItem(STORE));
      return season !== null && season >= 2000 && season <= 2100 ? season : null;
    } catch (_) {
      return null;
    }
  }

  const storage = () => { try { return root.localStorage; } catch (_) { return null; } };

  // The season to start with: Sleeper's last answer, else the date.
  function startSeason({ place = root.location, store = storage(), now = new Date() } = {}) {
    const shown = preview(place);
    return String(shown ? read(shown, now).season : saved(store) ?? seasonFor(now));
  }

  /*
   * Sleeper's season is another one than the page started with. True when it could be
   * saved, so that loading the page again starts with it; false would go in circles.
   */
  function adopt(season, store = storage()) {
    if (saved(store) === season) return false;
    try { store.setItem(STORE, String(season)); } catch (_) { return false; }
    return saved(store) === season;
  }

  // Sleeper's status, or the one being previewed. get: loads a path of the public API.
  function load(get) {
    const shown = preview();
    return shown ? Promise.resolve(shown) : get();
  }

  const api = { LAST_WEEK, STORE, seasonFor, read, leagueFinished, preview, previewChopped, previewRenewed, startSeason, adopt, load };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SCCSeasonClock = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
