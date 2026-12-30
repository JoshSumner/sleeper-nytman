"use strict";

/*
 * VERSION.1: a pull request that changes the site must raise version.js.
 *
 *   node check_version.js <git ref of main>
 *
 * Only files that are served count; the nightly data files, tests and documents
 * don't. It reads git and changes nothing.
 */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const parts = version => String(version).split(".").map(Number);
const valid = version => /^\d+\.\d+\.\d+$/.test(version);

// One step up: next season, next feature or next fix.
function isNext(from, to) {
  if (!valid(from) || !valid(to)) return false;
  const [season, feature, fix] = parts(from);
  return [[season + 1, 0, 0], [season, feature + 1, 0], [season, feature, fix + 1]].some(next => next.join(".") === to);
}

// What is wrong, or "". before is null when main has no version yet.
function problem({ before, now, changed, served }) {
  const site = changed.filter(file => served.includes(file) && !/\.jsonl?$/.test(file) && file !== "version.js");
  if (!valid(now)) return `version.js has no valid version: ${now}`;
  if (before == null || (before === now && !site.length)) return "";
  if (before === now) return `The site changes (${site.slice(0, 5).join(", ")}) but version.js is still ${now}. Raise it and add a line to VERSIONS.md.`;
  return isNext(before, now) ? "" : `${now} is not the next version after ${before}.`;
}

module.exports = { isNext, problem };

if (require.main === module) {
  const ref = process.argv[2], git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  if (!ref) throw new Error("Which git ref is main?");
  const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "version-")), "site");
  const served = require("./prepare_command_center_pages.js").preparePages(__dirname, folder);
  fs.rmSync(path.dirname(folder), { recursive: true });
  let before = null;
  try { before = git("show", `${ref}:version.js`).match(/VERSION = "([^"]+)"/)[1]; } catch (_) { /* main has none yet */ }
  const changed = git("diff", "--name-only", ref).split("\n").filter(Boolean);
  const now = require("./version.js"), wrong = problem({ before, now, changed, served });
  if (wrong) { console.error(wrong); process.exit(1); }
  console.log(`Version ${now}${before ? `, main has ${before}` : ""}: fine.`);
}
