"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { preparePages } = require("./prepare_command_center_pages.js");

test("every published page has the tab and home screen icons, and they are published", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "icon-")), site = path.join(folder, "site");
  try {
    const pages = preparePages(__dirname, site).filter(file => file.endsWith(".html"));
    assert.ok(pages.length >= 19);
    for (const page of pages) {
      const icons = [...fs.readFileSync(path.join(site, page), "utf8").matchAll(/<link rel="(icon|apple-touch-icon)" href="([^"]+)"/g)];
      assert.deepEqual(icons.map(icon => icon[1]), ["icon", "icon", "apple-touch-icon"], page);
      for (const [, , href] of icons) assert.ok(fs.statSync(path.join(site, path.dirname(page), href)).size > 0, `${page}: ${href}`);
    }
  } finally { fs.rmSync(folder, { recursive: true }); }
});
