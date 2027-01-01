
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

  function normalizeIdentityName(value) {
    return normalizeName(value)
      .replace(/\s+(?:jr|sr|ii|iii|iv|v)$/, "")
      .replace(/\b(?:[a-z]\s+)+[a-z]\b/g, initials =>
        initials.replace(/\s+/g, "")
      )
      .trim();
  }

  // Restricted Damerau-Levenshtein similarity on normalized full names.
  function nameSimilarity(left, right) {
    const a = normalizeIdentityName(left).replace(/\s/g, "");
    const b = normalizeIdentityName(right).replace(/\s/g, "");
    if (!a || !b) return 0;
    const d = Array.from({ length: a.length + 1 }, (_, i) =>
      Array.from({ length: b.length + 1 }, (_, j) => i === 0 ? j : j === 0 ? i : 0));
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1,
          d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
      }
    }
    return 1 - d[a.length][b.length] / Math.max(a.length, b.length);
  }

  // PRACTICE-REPORTS.3 (owner rule): HB is RB, and a combined label such as WR/CB
  // fits each of its parts, also a second position that Sleeper lists.
  const positionName = value => {
    const label = String(value || "").trim().toUpperCase();
    return label === "HB" ? "RB" : label;
  };
  const isCombined = value => String(value || "").includes("/");

  function positionFits(label, sleeper) {
    if (positionName(label) === positionName(sleeper.position)) return true;
    if (!isCombined(label)) return false;
    const own = [sleeper.position, ...(Array.isArray(sleeper.fantasy_positions) ? sleeper.fantasy_positions : [])]
      .map(positionName).filter(Boolean);
    return String(label).split("/").map(positionName).some(part => own.includes(part));
  }

  function matchInjuryPlayer(sleeper, teams, options = {}) {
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
      positionFits(player.position, sleeper)
    );
    // A combined label needs the whole name, never a similar one.
    const approximateCandidates = positionCandidates.filter(player => !isCombined(player.position));

    const exactCandidates = positionCandidates.filter(
      player => normalizeName(player.player) === name
    );

    const normalizedCandidates = positionCandidates.filter(
      player =>
        normalizeIdentityName(player.player) ===
         normalizeIdentityName(sleeper.name)
    );

    const lastName = value => {
      const parts = normalizeIdentityName(value).split(" ");
      return parts.length > 1 ? parts[parts.length - 1] : "";
    };
    const surname = lastName(sleeper.name);
    const lastNameCandidates = options.allowLastName === true && surname
      ? approximateCandidates.filter(player => lastName(player.player) === surname)
      : [];

    const spellingCandidates = options.allowSpelling === true && surname
      ? approximateCandidates.filter(player => lastName(player.player) &&
        nameSimilarity(sleeper.name, player.player) >= 0.9)
      : [];

    const candidates = exactCandidates.length > 0
      ? exactCandidates
      : normalizedCandidates.length > 0
        ? normalizedCandidates
        : lastNameCandidates.length > 0
          ? lastNameCandidates
          : spellingCandidates;

    if (candidates.length !== 1) {
      return null;    }

    return {
      player: candidates[0],
      match_method: exactCandidates.length > 0
        ? "EXACT"
        : normalizedCandidates.length > 0
          ? "NORMALIZED"
          : lastNameCandidates.length > 0
            ? "LAST_NAME"
            : "SPELLING",
      team: matchingTeams[0].team,
      freshness: matchingTeams[0].freshness,
      source_url: matchingTeams[0].source_url
    };
  }

  const api = {
    normalizeName,
    nameSimilarity,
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
