"use strict";

/*
 * Time of year in the trade market (BEST-DEALS.1): what usually gains or loses value
 * in the months ahead. Pure.
 *
 * From about 100,000 completed trades, January 2022 to December 2026, in the leagues of
 * Player Market Values. Every change is measured against the same players on both
 * days, because quiet months move all values. Startup drafts are left out.
 *
 * Only what never went the other way in the four years tested, and moved by 7% or
 * more on average, is here. Tested and left out: veterans do not win value back between March and
 * September, they are not at their highest in December, 1sts gain only 2 to 7% in
 * April, and rookies do not drop in September and October.
 *
 * test(piece): {position, age, first (a 1st), second (a 2nd), rookie}. from and to:
 * month and day on which the hint shows, some weeks before the span ends. years:
 * percent in each year, oldest first.
 */
(function (root) {
  const first = piece => Boolean(piece.first), second = piece => Boolean(piece.second), rookie = piece => Boolean(piece.rookie);
  const SEASONS = [
    { key: "firsts-fall", up: true, name: "1sts", test: first, from: [9, 15], to: [12, 14], span: "from mid-September to March", until: "March", years: [9, 15, 10, 4] },
    { key: "firsts-winter", up: true, name: "1sts", test: first, from: [12, 15], to: [3, 20], span: "from mid-December to mid-April", until: "mid-April", years: [9, 10, 11, 0] },
    { key: "seconds", up: true, name: "2nds", test: second, from: [9, 15], to: [11, 30], span: "from mid-September to March", until: "March", years: [13, 22, 11, 7] },
    { key: "rookies", up: true, name: "rookies", test: rookie, from: [9, 15], to: [11, 30], span: "from mid-September to March", until: "March", years: [25, 21, 10, 14] },
    { key: "old-backs", up: false, name: "running backs of 27 or older", test: piece => piece.position === "RB" && piece.age >= 27, from: [12, 1], to: [2, 20], span: "from December to mid-March", until: "mid-March", years: [-13, -10, -10, -7] },
    { key: "quarterbacks", up: true, name: "quarterbacks under 29", test: piece => piece.position === "QB" && piece.age > 0 && piece.age < 29, from: [3, 1], to: [5, 5], span: "from mid-March to June", until: "June", years: [5, 5, 13, 9] }
  ];

  const at = ([month, day]) => month * 100 + day;
  // What counts on this day.
  function on(date) {
    const today = at([date.getMonth() + 1, date.getDate()]);
    return SEASONS.filter(({ from, to }) => at(from) <= at(to) ? today >= at(from) && today <= at(to) : today >= at(from) || today <= at(to));
  }
  const of = (piece, date) => on(date).find(season => season.test(piece)) || null;

  // "4 to 15%", without a sign: the words say gained or lost.
  function range({ years }) {
    const sizes = years.map(Math.abs);
    return `${Math.min(...sizes)} to ${Math.max(...sizes)}%`;
  }
  const words = season => `${season.name} ${season.up ? "gained" : "lost"} ${range(season)} ${season.span}`;

  const api = { SEASONS, on, of, range, words };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCMarketCalendar = api;
})(globalThis);
