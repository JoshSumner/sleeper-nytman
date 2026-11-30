
/*
 * Sleeper Auto-Sub league detection
 *
 * Read-only. Does not change lineups or league settings.
 */

(function (root) {
  "use strict";

  function getAutoSubSettings(league) {
    if (!league || typeof league !== "object") {
      return null;
    }

    const settings = league.settings || {};
    const maxSubs = Number(settings.max_subs);

    if (
      !Number.isInteger(maxSubs) ||
      maxSubs < 0 ||
      maxSubs > 3
    ) {
      return {
        leagueId: String(league.league_id || ""),
        leagueName: league.name || "Unknown league",
        enabled: false,
        verified: false,
        reason: "Invalid or missing Auto-Sub limit"
      };
    }

    const startTimeRule =
      settings.sub_start_time_eligibility;

    const starterActiveRule =
      settings.sub_lock_if_starter_active;

    return {
      leagueId: String(league.league_id || ""),
      leagueName: league.name || "Unknown league",

      enabled: maxSubs > 0,
      verified: true,
      maxSubs,

      // Preserve original Sleeper API values.
      startTimeRule,
      starterActiveRule,

      rosterPositions:
        league.roster_positions || []
    };
  }

  function detectAutoSubLeagues(leagues) {
    if (!Array.isArray(leagues)) {
      return {
        totalLeagues: 0,
        enabledLeagues: 0,
        totalAllowedPairs: 0,
        unknownLeagues: 0,
        leagues: []
      };
    }

    const results = leagues.map(item => {
      const league = item?.league || item;
      return getAutoSubSettings(league);
    }).filter(Boolean);

    const enabled = results.filter(
      item => item.enabled && item.verified
    );

    return {
      totalLeagues: results.length,
      enabledLeagues: enabled.length,
      totalAllowedPairs: enabled.reduce(
        (sum, item) => sum + item.maxSubs, 0
      ),
      unknownLeagues: results.filter(
        item => !item.verified
      ).length,
      leagues: results
    };
  }

  const api = {
    getAutoSubSettings,
    detectAutoSubLeagues
  };

  if (
    typeof module !== "undefined" &&
    module.exports
  ) {
    module.exports = api;
  }

  if (root) {
    root.NFLAutoSubs = api;
  }

})(typeof globalThis !== "undefined"
  ? globalThis : null);
