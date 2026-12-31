"use strict";

// The version of the site: season.feature.fix. The rules are in AGENTS.md
// ("Version number"), the list of versions in VERSIONS.md.
(function (root) {
  const VERSION = "1.63.0";
  if (typeof module === "object" && module.exports) module.exports = VERSION;
  else {
    root.SCCVersion = VERSION;
    document.title = `Sleeper Command Center v${VERSION}`;
  }
})(globalThis);
