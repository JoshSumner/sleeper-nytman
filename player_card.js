"use strict";

// PLAYER-CARD.3: the colors of the player card, from his NFL team, and what stands on it. Pure, so Node tests can run it.
(root => {
  // [field, trim]: the field is dark enough for white text on it in both themes.
  const TEAM_COLORS = {
    ARI: ["#7a1533", "#ffb612"], ATL: ["#8c1427", "#c3c9ce"], BAL: ["#2a1a6b", "#c9a24a"], BUF: ["#003a8c", "#e8505f"],
    CAR: ["#0b5a87", "#c3c9ce"], CHI: ["#10254a", "#e8662a"], CIN: ["#2b1a12", "#fb6a2c"], CLE: ["#3f2410", "#ff6a2b"],
    DAL: ["#0b2b5c", "#b6c0c6"], DEN: ["#12305a", "#fb6a2c"], DET: ["#005b8c", "#c3ccd3"], GB: ["#1f4037", "#ffb612"],
    HOU: ["#0a2342", "#e04a5c"], IND: ["#0b3a78", "#c9d2da"], JAX: ["#0b6472", "#d7a22a"], KC: ["#a11228", "#ffb81c"],
    LAC: ["#005a8c", "#ffc20e"], LAR: ["#003594", "#ffa300"], LV: ["#24282c", "#b9c0c6"], MIA: ["#005a62", "#fc7a3c"],
    MIN: ["#43236f", "#ffc62f"], NE: ["#0c2a4d", "#e04a5a"], NO: ["#2e2817", "#d3bc8d"], NYG: ["#0f2a66", "#e2525f"],
    NYJ: ["#125740", "#d5ded9"], PHI: ["#004c54", "#b4bdc2"], PIT: ["#2a2a22", "#ffb612"], SEA: ["#0b2a4f", "#69be28"],
    SF: ["#8f0f1a", "#c9a86a"], TB: ["#7d0f12", "#c8b39b"], TEN: ["#14365f", "#62a4e0"], WAS: ["#5a1414", "#ffb612"]
  };
  const FREE_AGENT = ["#2b3240", "#8b95a7"];

  const teamColors = team => {
    const [field, trim] = Object.hasOwn(TEAM_COLORS, String(team)) ? TEAM_COLORS[team] : FREE_AGENT;
    return { field, trim };
  };

  // The players and picks worth about as much as him, best first: `same` at his
  // position with him among them, `others` at the other positions. Rookie picks are
  // much alike, so at most one is there. Nothing at waiver level, and nothing far off:
  // within a quarter of his price (15 points for the cheapest), except the closest two.
  const PEERS = 6, CLOSE = .25, CLOSEST = 2;
  function peers(rows, id) {
    const me = rows.find(row => row.id === id);
    if (!(me?.points > 0)) return { same: [], others: [] };
    const near = rows.filter(row => row !== me && row.points > 0)
      .sort((a, b) => Math.abs(a.points - me.points) - Math.abs(b.points - me.points) || a.overall - b.overall);
    const pick = near.find(row => row.position === "PICK"), best = list => list.sort((a, b) => a.overall - b.overall);
    const close = (row, i) => i < CLOSEST || Math.abs(row.points - me.points) <= Math.max(15, me.points * CLOSE);
    return {
      same: best([me, ...near.filter(row => row.position === me.position).filter(close).slice(0, PEERS)]),
      others: best(near.filter(row => row.position !== me.position && (row.position !== "PICK" || row === pick)).filter(close).slice(0, PEERS + 1))
    };
  }

  // "C. Olave"; a pick's round comes before its year's end: "Early 2027 1st".
  function shortName({ name, position }) {
    const parts = String(name).trim().split(/\s+/);
    if (position !== "PICK") return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(" ")}` : parts[0];
    return /^(early|mid|late)$/.test(parts[1]) ? `${parts[1][0].toUpperCase()}${parts[1].slice(1)} ${parts[0]} ${parts.slice(2).join(" ")}` : parts.join(" ");
  }

  // What a team wants, in a few words. season: the one the team goes by; a goal always
  // names its season (owner, 2026-12-31).
  const goalText = (goal, season) => ({ now: `Win in ${season}`, build: `Build for ${Number(season) + 1}`, both: `${season} and ${Number(season) + 1}` })[goal] || "";

  // Map team -> its week off, from a season's games {week, home, away}. A team without
  // exactly one week off is left out: then it is not known.
  const SEASON_WEEKS = 18;
  function byeWeeks(games) {
    const played = new Map(), byes = new Map();
    for (const { week, home, away } of games) for (const team of [home, away]) if (team) (played.get(team) || played.set(team, new Set()).get(team)).add(Number(week));
    for (const [team, weeks] of played) {
      const off = Array.from({ length: SEASON_WEEKS }, (_, i) => i + 1).filter(week => !weeks.has(week));
      if (off.length === 1) byes.set(team, off[0]);
    }
    return byes;
  }

  // The weeks in which his team of that time was off. teams: his team in each finished
  // week, null in one without him. team: his team today. After a trade there can be two
  // weeks or none; when it is not clear which team counts, there is none.
  function byesOf({ byes, teams, team }) {
    const first = teams.find(Boolean), last = teams.findLastIndex(Boolean), found = [];
    for (let week = 1; week <= SEASON_WEEKS; week++) {
      if (teams[week - 1]) continue;
      const before = teams.slice(0, week - 1).findLast(Boolean);
      const then = week - 1 < last ? before || first : week > teams.length || !before || before === team ? team : null;
      if (then && byes.get(then) === week) found.push(week);
    }
    return found;
  }

  const api = { TEAM_COLORS, teamColors, peers, shortName, goalText, byeWeeks, byesOf };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCPlayerCard = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
