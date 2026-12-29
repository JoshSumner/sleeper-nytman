"use strict";

// CLOSE-CALLS.1: prints the numbers for MODEL in close_calls.js. Run it by hand, about once
// a year:  node fit_start_chances.js 2025 2026
// It reads Sleeper's weekly projections and points (full PPR) for those seasons and fits how
// often players projected alike had a big or a small week.
// Not part of the app, and nothing runs it on its own.
const {BIG, SMALL, LEAST} = require("./close_calls.js");

const POSITIONS = ["QB", "RB", "WR", "TE"];
const TWO_WAY = {12530: "WR"};

async function rows(kind, season, week) {
  const response = await fetch(`https://api.sleeper.com/${kind}/nfl/${season}/${week}?season_type=regular`);
  if (!response.ok) throw new Error(`${kind} ${season} week ${week}: ${response.status}`);
  return (await response.json()).filter(row => row.stats).map(row => ({
    id: String(row.player_id), position: TWO_WAY[row.player_id] || row.player?.position, stats: row.stats
  })).filter(row => POSITIONS.includes(row.position));
}

async function week(season, number) {
  const [projected, played] = await Promise.all([rows("projections", season, number), rows("stats", season, number)]);
  const games = new Map(played.filter(row => row.stats.gp >= 1).map(row => [row.id, row]));
  return projected.filter(row => row.stats.pts_ppr >= LEAST && games.has(row.id))
    .map(({id, position, stats}) => ({position, projected: stats.pts_ppr, points: games.get(id).stats.pts_ppr ?? 0}));
}

// Logistic regression with one input, by Newton's method.
function fit(sample) {
  let [a, b] = [0, 0];
  for (let step = 0; step < 50; step++) {
    let ga = 0, gb = 0, aa = 1e-9, ab = 0, bb = 1e-9;
    for (const [x, hit] of sample) {
      const p = 1 / (1 + Math.exp(-a - b * x)), w = p * (1 - p);
      ga += hit - p; gb += (hit - p) * x; aa += w; ab += w * x; bb += w * x * x;
    }
    const det = aa * bb - ab * ab;
    a += (bb * ga - ab * gb) / det;
    b += (aa * gb - ab * ga) / det;
  }
  return `[${a.toFixed(3)}, ${b.toFixed(3)}]`;
}

(async () => {
  const seasons = process.argv.slice(2), all = [];
  if (!seasons.length) throw new Error("Name at least one season.");
  for (const season of seasons) for (let first = 1; first <= 18; first += 6) {
    const weeks = await Promise.all(Array.from({length: 6}, (_, i) => week(season, first + i)));
    // A week still to be played has no points yet.
    for (const list of weeks) if (list.length > 100) all.push(...list);
  }
  for (const position of POSITIONS) {
    const list = all.filter(row => row.position === position);
    const lines = [points => points >= BIG, points => points < SMALL].map(hit => fit(list.map(row => [row.projected, Number(hit(row.points))])));
    console.log(`${position}: [${lines.join(", ")}], // ${list.length} games`);
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
