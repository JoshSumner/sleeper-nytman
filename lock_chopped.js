"use strict";

// Seals the numbers of the locked part (CHOPPED.4) with a code. For the owner, on their own
// computer: node lock_chopped.js [file with the numbers]. The code is asked for twice, is
// not shown, and is saved nowhere. Running it again changes the code.
const fs = require("node:fs"), path = require("node:path"), readline = require("node:readline"), lock = require("./chopped_lock.js");

function ask(question) {
  return new Promise(resolve => {
    const line = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    line.question(question, answer => { line.close(); process.stdout.write("\n"); resolve(answer); });
    line._writeToOutput = () => {};
    line.on("SIGINT", () => { process.stdout.write("\nNothing changed.\n"); process.exit(1); });
  });
}

(async () => {
  const from = process.argv[2] || path.join(__dirname, "../chopped-research/data/forecast.json"), to = path.join(__dirname, "chopped_locked.json");
  const numbers = JSON.parse(fs.readFileSync(from, "utf8"));
  if (!process.stdin.isTTY) throw new Error("Run this in a terminal window.");
  console.log("Choose a code of four or five random words. You need it once on each device. What you type is not shown.");
  const code = await ask("Code: ");
  if (!lock.strong(code)) throw new Error("Too short: take at least four words with a space between them. Nothing changed.");
  if (lock.clean(await ask("Again: ")) !== lock.clean(code)) throw new Error("The two were not the same. Nothing changed.");
  const locked = await lock.seal(numbers, code), check = await lock.open(locked, code);
  if (JSON.stringify(check?.value) !== JSON.stringify(numbers)) throw new Error("The lock could not be opened again. Nothing changed.");
  fs.writeFileSync(to, JSON.stringify(locked) + "\n");
  console.log("Done: chopped_locked.json is sealed with your code.");
})().catch(error => { console.error(error.message); process.exit(1); });
