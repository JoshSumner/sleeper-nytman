"use strict";
const fs = require("node:fs");
const path = require("node:path");
function preparePages(root, destination) {
  if (fs.existsSync(destination)) throw new Error("Destination must not exist");
  const files = new Set(["index.  const files = new Set(["index.html", "nfl-injury-preview.html", "gameday.html", "gameday.css", "help/gameday.html", "help/monday-night-miracles.html", "nfl_injuries_combined.json", "nfl_injuries_staging.json", "nfl_team_sources.json", "help/help.css", "help/auto-subs.html", "help/data-controls.html", "help/lineup-alerts.html", "help/lineup-suggestions.html"]);html", "nfl-injury-preview.html", "gameday.html", "gameday.css", "help/gameday.html", "nfl_injuries_combined.json", "nfl_injuries_staging.json", "nfl_team_sources.json", "help/help.css", "help/auto-subs.html", "help/data-controls.html", "help/lineup-alerts.html", "help/lineup-suggestions.html"]);
  for (const name of ["index.html", "nfl-injury-preview.html", "gameday.html"]) {
    const html = fs.readFileSync(path.join(root,name),"utf8");
    for (const match of html.matchAll(/<script\s+src="([a-zA-Z0-9_-]+\.js)"/g)) files.add(match[1]);
  }
  for (const name of files) {
    const source = path.join(root,name);
    if (!fs.lstatSync(source).isFile()) throw new Error("Invalid public asset: " + name);
    const target = path.join(destination,name);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.copyFileSync(source,target);
  }
  return [...files];
}
module.exports = { preparePages };
if (require.main === module) preparePages(process.cwd(),process.argv[2]);
