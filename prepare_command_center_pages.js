"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

// CACHE.1: browsers may keep a file for ten minutes, and could mix old and new ones
// after a release. Each script and style is asked for with a mark of its content, so
// a changed file has a new address and an unchanged one is not loaded again.
// read(file) gives the content of a published file, as index.html names it.
function stampPage(html, page, read) {
  return html.replace(/(<script\b[^>]*?\ssrc="|<link\b[^>]*?\brel="stylesheet"[^>]*?\shref=")([\w./-]+\.(?:js|css))"/g, (_, before, file) => {
    const content = read(path.posix.join(path.posix.dirname(page), file));
    return `${before}${file}?v=${crypto.createHash("sha256").update(content).digest("hex").slice(0, 10)}"`;
  });
}
function preparePages(root, destination) {
  if (fs.existsSync(destination)) throw new Error("Destination must not exist");
  const files = new Set([
    "index.html",
    "icon.svg",
    "icon-48.png",
    "icon-180.png",
    "theme.css",
    "iceman.css",
    "griddy.css",
    "griddy-player.webp",
    "griddy-chime.wav",
    "iceman-player.webp",
    "iceman-player-still.png",
    "nightman.JPG",
    "nfl-injury-preview.html",
    "gameday.html",
    "gameday.css",
    "player_exposure.css",
    "monday_matchup.css",
    "scc-mnm-logo.webp",
    "help/gameday.html",
    "help/monday-night-miracles.html",
    "help/playoffs.html",
    "help/filters.html",
    "playoffs.css",
    "portfolio.css",
    "filters_alerts.css",
    "league_type_icons.css",
    "nav.css",
    "account.css",
    "ux_improvements.css",
    "ui_polish.css",
    "player_rankings.css",
    "player_market_values.css",
    "pick_view.css",
    "player_card.css",
    "fonts/barlow-condensed-700.woff2",
    "fonts/barlow-condensed-800.woff2",
    "fonts/OFL.txt",
    "players_list.css",
    "trade_view.css",
    "team_outlook.css",
    "season_forecast.css",
    "trade_partners.css",
    "trade_targets.css",
    "best_deals.css",
    "trade_record.css",
    "chopped.css",
    "title_profile.css",
    "today_offseason.css",
    "commissioner.css",
    "help/navigation.html",
    "help/portfolio-summary.html",
    "nfl_injuries_combined.json",
    "nfl_injuries_staging.json",
    "nfl_team_sources.json",
    "wolves_next_game.json",
    "player_market_values.json",
    "player_market_trades.json",
    "player_value_history.jsonl",
    "player_value_history_2022.jsonl",
    "player_week_status.json",
    "rookie_draft_history.json",
    "player_intelligence_config.json",
    "help/guide.css",
    "help/index.html",
    "help/guide.js",
    "help/lineups.html",
    "help/games.html",
    "help/trades.html",
    "help/trade-record.html",
    "help/teams.html",
    "help/players.html",
    "help/leagues.html",
    "help/auto-subs.html",
    "help/data-controls.html",
    "help/lineup-alerts.html",
    "help/lineup-suggestions.html"
  ]);
  // Publish intelligence only when explicitly enabled and a validated public snapshot exists.
  const controlPath = path.join(root,"player_intelligence_enabled.json");
  const control = fs.existsSync(controlPath) ? JSON.parse(fs.readFileSync(controlPath,"utf8")) : {};
  const intelligenceEnabled = control.schemaVersion === 1 && control.enabled === true;
  const config = {schemaVersion:1,enabled:intelligenceEnabled};
  if (intelligenceEnabled) {
    const snapshot = path.join(root,"player_intelligence.json");
    if (!fs.existsSync(snapshot)) throw new Error("Cannot enable Player Intelligence without published snapshot");
    const data = JSON.parse(fs.readFileSync(snapshot,"utf8"));
    if (data.schemaVersion !== 1 || data.prototypeOnly !== false || data.reviewOnly !== false ||
        data.publicationAllowed !== true || !data.players || typeof data.players !== "object")
      throw new Error("Invalid public Player Intelligence snapshot");
    files.add("player_intelligence.json");
  }
  // The sealed numbers of the locked Chopped part, once they exist.
  if (fs.existsSync(path.join(root,"chopped_locked.json"))) files.add("chopped_locked.json");
  // Who could not play in the seasons before this one; each new season adds a file.
  for (const name of fs.readdirSync(root)) if (/^player_week_status_\d{4}\.json$/.test(name)) files.add(name);
  for (const name of ["index.html", "nfl-injury-preview.html", "gameday.html"]) {
    const html = fs.readFileSync(path.join(root,name),"utf8");
    for (const match of html.matchAll(/<script\s+src="([a-zA-Z0-9_-]+\.js)"/g)) files.add(match[1]);
  }
  // Pictures come with the guides that show them.
  for (const name of [...files].filter(file => /^help\/.+\.html$/.test(file))) {
    for (const match of fs.readFileSync(path.join(root,name),"utf8").matchAll(/<img src="(images\/[a-z0-9-]+\.png)"/g)) files.add("help/" + match[1]);
  }
  for (const name of files) {
    const source = path.join(root,name);
    if (name === "player_intelligence_config.json") {
      fs.mkdirSync(path.dirname(path.join(destination,name)),{recursive:true});
      fs.writeFileSync(path.join(destination,name),JSON.stringify(config)+"\n");
      continue;
    }
    if (!fs.lstatSync(source).isFile()) throw new Error("Invalid public asset: " + name);
    const target = path.join(destination,name);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    if (name.endsWith(".html")) fs.writeFileSync(target,stampPage(fs.readFileSync(source,"utf8"),name,file => fs.readFileSync(path.join(root,file))));
    else fs.copyFileSync(source,target);
  }
  return [...files];
}
module.exports = { preparePages, stampPage };
if (require.main === module) preparePages(process.cwd(),process.argv[2]);
