"use strict";

/*
 * Commissioner settings (COMMISSIONER.1). This file is public.
 *
 * username  who sees the Commissioner section
 * usual     prizes of every league without its own entry below
 * leagues   exceptions, by the exact league name in Sleeper:
 *   prizes  only the amounts that differ, e.g. { first: 150, points: 0 }.
 *           bye: for each of the top two seeds
 *   last    the final places that pick last, in draft order. Everyone else picks
 *           before them by Max PF, lowest first. Without it: 3rd, 2nd, 1st
 *   bonus   true: the consolation winner gets one more pick after the first round
 *   jackpot { yearly, since, name }: grows every season from "since" on, for a
 *           champion who wins again. name: what the league calls it, if not Jackpot.
 *           Once it is won, or the champion leaves, set "since" to the
 *           season after
 *
 * From the leagues' bylaws (2026-12-30).
 */
(function (root) {
  const settings = {
    username: "nytman",
    usual: { first: 120, second: 60, third: 30, points: 30 },
    leagues: {
      // Empire league: 10 teams at $50, half of it for the pot.
      "Bushleague 2.0": { prizes: { second: 70 }, jackpot: { yearly: 250, since: 2024, name: "Empire pot" } },
      // Winner takes all: 12 teams at $20.
      "Fight Milk - Hostile Takover!": { last: [5, 6, 3, 4, 2, 1], prizes: { first: 240, second: 0, third: 0, points: 0 } },
      "Project Badass": { last: [5, 6, 4, 3, 2, 1], bonus: true, prizes: { first: 250, second: 125, third: 75, points: 50, bye: 50 } },
      "Fight Milk 6 Dynasty League": { last: [5, 6, 4, 3, 2, 1] },
      "Fight Milk 8, The Ocho Dynasty": { jackpot: { yearly: 60, since: 2025 } },
      "Milk Steak 🥛🥩 Dynasty Bestball": { prizes: { first: 140, second: 70, points: 0 } }
    }
  };
  if (typeof module === "object" && module.exports) module.exports = settings;
  else root.SCCCommissionerLeagues = settings;
})(globalThis);
