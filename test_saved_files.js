"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), crypto = require("node:crypto");
const { preparePages, stampPage } = require("./prepare_command_center_pages.js");

test("CACHE.1 a script or style gets the mark of its content, everything else stays", () => {
  const read = file => ({ "app.js": "1", "help/guide.css": "2" })[file];
  const mark = text => crypto.createHash("sha256").update(text).digest("hex").slice(0, 10);
  const page = '<link rel="icon" href="icon.svg"><link rel="stylesheet" href="https://x.test/a.css"><script src="https://x.test/b.js"></script><script src="app.js"></script><script>const html = "app.js";</script>';
  assert.equal(stampPage(page, "index.html", read), page.replace('src="app.js"', `src="app.js?v=${mark("1")}"`));
  assert.equal(stampPage('<link rel="stylesheet" href="guide.css">', "help/index.html", read), `<link rel="stylesheet" href="guide.css?v=${mark("2")}">`);
  // Another content, another address.
  assert.notEqual(stampPage(page, "index.html", () => "new"), stampPage(page, "index.html", read));
});

test("CACHE.1 every script and style of every published page is marked, and the mark fits the file", () => {
  const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "saved-")), "site");
  try {
    const files = preparePages(__dirname, folder);
    let checked = 0;
    for (const page of files.filter(file => file.endsWith(".html"))) {
      const html = fs.readFileSync(path.join(folder, page), "utf8");
      for (const [, address] of html.matchAll(/<(?:script\b[^>]*?\ssrc|link\b[^>]*?\brel="stylesheet"[^>]*?\shref)="([^":]+)"/g)) {
        const [file, mark] = address.split("?v="), content = fs.readFileSync(path.join(folder, path.dirname(page), file));
        assert.equal(mark, crypto.createHash("sha256").update(content).digest("hex").slice(0, 10), `${page}: ${address}`);
        checked++;
      }
      // Nothing but the marks differs from the page in the repository.
      assert.equal(html.replace(/\?v=[0-9a-f]{10}"/g, '"'), fs.readFileSync(path.join(__dirname, page), "utf8"));
    }
    assert.ok(checked > 100);
    for (const file of ["player_value_history_2022.jsonl", ...[2022, 2023, 2024, 2025].map(year => `player_week_status_${year}.json`)]) assert.ok(files.includes(file), file);
  } finally {
    fs.rmSync(path.dirname(folder), { recursive: true });
  }
});
