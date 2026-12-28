"use strict";

// PLAYER-CARD.3: the colors of the player card, from his NFL team. Pure, so Node tests can run it.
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

  const api = { TEAM_COLORS, teamColors };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCPlayerCard = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
