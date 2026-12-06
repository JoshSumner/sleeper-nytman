
/*
 * NFL injury matching utilities.
 * No browser dependencies or network calls.
 */

(function (root) {
  "use strict";

  function normalizeName(value) {
    return String(value || "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/[.\-']/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Verified alternate names keyed by permanent Sleeper player ID.
  const PLAYER_NAME_ALIASES = Object.freeze({
    "8122": Object.freeze(["Bam Knight"])
  });

  function normalizeIdentityName(value) {
    return normalizeName(value)
      .replace(/\s+(?:jr|sr|ii|iii|iv|v)$/, "")
      .replace(/\b(?:[a-z]\s+)+[a-z]\b/g, initials =>
        initials.replace(/\s+/g, "")
      )
      .trim();
  }

  function matchInjuryPlayer(sleeper, teams) {
    if (!sleeper || !Array.isArray(teams)) {
      return null;
    }

    const name = normalizeName(sleeper.name);
    const team = String(
      sleeper.team || ""
    ).toUpperCase();

    const position = String(
      sleeper.position || ""
    ).toUpperCase();

    if (!name || !team || !position) {
      return null;
    }

    const matchingTeams = teams.filter(
      entry => entry.team === team
    );

    if (matchingTeams.length !== 1) {
      return null;
    }

    const positionCandidates = (
      matchingTeams[0].players || []
    ).filter(player =>
      String(player.position || "").toUpperCase()
        === position
    );

    const exactCandidates = positionCandidates.filter(
      player => normalizeName(player.player) === name
    );

    const normalizedCandidates = positionCandidates.filter(
      player =>
        normalizeIdentityName(player.player) ===
        normalizeIdentityName(sleeper.name)
    );

    const sleeperId = String(
      sleeper.id || sleeper.player_id || ""
    );

    const aliases = Object.prototype.hasOwnProperty.call(
      PLAYER_NAME_ALIASES, sleeperId
    ) ? PLAYER_NAME_ALIASES[sleeperId] : [];

    const aliasCandidates = positionCandidates.filter(
      player => aliases.some(alias =>
        normalizeIdentityName(alias) ===
        normalizeIdentityName(player.player)
      )
    );

    const candidates = exactCandidates.length > 0
      ? exactCandidates
      : normalizedCandidates.length > 0
        ? normalizedCandidates
        : aliasCandidates;

    if (candidates.length !== 1) {
      return null;
    }

    return {
      player: candidates[0],
      match_method: exactCandidates.length > 0
        ? "EXACT"
        : normalizedCandidates.length > 0
          ? "NORMALIZED"
          : "ALIAS",
      team: matchingTeams[0].team,
      freshness: matchingTeams[0].freshness,
      source_url: matchingTeams[0].source_url
    };
  }

  const api = {
    normalizeName,
    matchInjuryPlayer
  };

  if (typeof module !== "undefined" &&
      module.exports) {
    module.exports = api;
  }

  if (root) {
    root.NFLInjuryMatching = api;
  }

})(typeof globalThis !== "undefined"
  ? globalThis : null);
