"use strict";

/*
 * Trade season (TRADE-SEASON.1): a league with a trade made, and what changed for a team.
 * Pure. The season itself is played by season_forecast.js, next season's teams are rated by
 * team_outlook.js; this only moves players and picks, and compares.
 *
 * teams: the two roster ids. sends: what each of them sends, in the same order.
 */
(function (root) {
  // A smaller change says nothing: of a chance, and of an outlook's score.
  const SAME = .01, SAME_SCORE = 2;

  // Player ids per team after the trade, in the order of ids.
  function rostersAfter(ids, lists, teams, sends) {
    return ids.map((id, i) => {
      const side = teams.indexOf(id), list = lists[i].map(String);
      if (side < 0) return list;
      return [...new Set(list.filter(player => !sends[side].includes(player)).concat(sends[1 - side]))];
    });
  }

  // The teams of an outlook after the trade, as evaluate() takes them. players: ids each
  // side sends; picks: keys ("pick:2027:1:4"). Somebody from a taxi squad may play then.
  function outlookAfter(rated, teams, players, picks) {
    const of = id => rated.find(team => team.rosterId === id);
    return rated.map(team => {
      const side = teams.indexOf(team.rosterId);
      let list = team.players, pickList = team.pickList;
      if (side >= 0) {
        const other = of(teams[1 - side]);
        list = list.filter(player => !players[side].includes(player.id))
          .concat((other?.players || []).filter(player => players[1 - side].includes(player.id)).map(player => ({ ...player, taxi: false })));
        pickList = pickList.filter(pick => !picks[side].includes(pick.key))
          .concat((other?.pickList || []).filter(pick => picks[1 - side].includes(pick.key)));
      }
      return { rosterId: team.rosterId, players: list, pickList, picks: pickList.reduce((sum, pick) => sum + pick.points, 0) };
    });
  }

  // Who has a pick once the trade is made. owner: who has it now.
  function ownerAfter(key, owner, teams, picks) {
    const side = picks.findIndex(list => list.includes(key));
    return side < 0 ? owner : teams[1 - side];
  }

  // way: 1 better, -1 worse, 0 the same or neither. low: a smaller number is better.
  const shift = (before, after, low = false) => Math.sign(after - before) * (low ? -1 : 1) || 0;
  const chanceShift = (before, after, least = SAME) => Math.abs(after - before) < least ? 0 : shift(before, after);

  const api = { SAME, SAME_SCORE, rostersAfter, outlookAfter, ownerAfter, shift, chanceShift };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCTradeSeason = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
