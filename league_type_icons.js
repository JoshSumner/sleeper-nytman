"use strict";

// League type glyphs (UI-REDESIGN.1): one small outlined square before a
// league name, in the same color as its League type filter tile.
// Redraft and Keeper share one group, matching the combined filter tile.
(function (root) {
  const GROUPS = ["dynasty", "redraft", "chopped", "other"];

  const GROUP_LABELS = {
    dynasty: "Dynasty",
    redraft: "Redraft / Keeper",
    chopped: "Chopped",
    other: "Other"
  };

  // Paths drawn on a 12 x 12 grid, stroked with currentColor.
  const GLYPHS = {
    dynasty: { d: "M1.5 9.5h9l-.5-6-2.5 2.5L6 2 4.5 6 2 3.5z", join: "round" },
    redraft: { d: "M10 6a4 4 0 1 1-1.2-2.8M10 1.5v2.5H7.5", cap: "round" },
    chopped: { d: "M2 10 8 4M6 2l4 4-2 2-4-4z", cap: "round" }
  };

  // leagueType() values in app.js: Dynasty, Redraft, Keeper, Chopped, Other.
  function typeGroup(type) {
    const value = String(type || "").toLowerCase();
    if (value === "dynasty") return "dynasty";
    if (value === "redraft" || value === "keeper") return "redraft";
    if (value === "chopped") return "chopped";
    return "other";
  }

  // Sleeper settings.type: 0 Redraft, 1 Keeper, 2 Dynasty, 3 Chopped.
  function leagueTypeName(league) {
    if (league?.settings?.type == null) return "Other";
    return ({0: "Redraft", 1: "Keeper", 2: "Dynasty", 3: "Chopped"})[Number(league.settings.type)] || "Other";
  }

  // Accessible name: the league's own type, so Keeper still says Keeper.
  function typeLabel(type) {
    const group = typeGroup(type);
    if (group === "redraft") {
      return String(type).toLowerCase() === "keeper" ? "Keeper" : "Redraft";
    }
    return GROUP_LABELS[group];
  }

  function createIcon(doc, type, options = {}) {
    const group = typeGroup(type);
    const icon = doc.createElement("span");
    icon.className = `league-type-icon league-type-${group}` +
      (options.large ? " league-type-icon-large" : "");
    const label = `${typeLabel(type)} league`;
    if (options.decorative) {
      icon.setAttribute("aria-hidden", "true");
    } else {
      icon.setAttribute("role", "img");
      icon.setAttribute("aria-label", label);
    }
    icon.title = label;

    const glyph = GLYPHS[group];
    if (!glyph) {
      icon.textContent = "?";
      return icon;
    }
    const ns = "http://www.w3.org/2000/svg";
    const svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 12 12");
    svg.setAttribute("width", "10");
    svg.setAttribute("height", "10");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    if (glyph.join) svg.setAttribute("stroke-linejoin", glyph.join);
    if (glyph.cap) svg.setAttribute("stroke-linecap", glyph.cap);
    const path = doc.createElementNS(ns, "path");
    path.setAttribute("d", glyph.d);
    svg.appendChild(path);
    icon.appendChild(svg);
    return icon;
  }

  // The same icon as an HTML string, for renderers that build markup.
  function iconHtml(type) {
    const group = typeGroup(type);
    const label = `${typeLabel(type)} league`;
    const glyph = GLYPHS[group];
    const inner = glyph
      ? `<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8"${glyph.join ? ` stroke-linejoin="${glyph.join}"` : ""}${glyph.cap ? ` stroke-linecap="${glyph.cap}"` : ""}><path d="${glyph.d}"></path></svg>`
      : "?";
    return `<span class="league-type-icon league-type-${group}" role="img" aria-label="${label}" title="${label}">${inner}</span>`;
  }

  // UX.1: the glyph already says the league type, so "Dynasty League",
  // "Dynasty" and "Best Ball" / "Bestball" are dropped from league names
  // wherever a list shows them (any league type). The full name stays in the
  // tooltip and in the league's open panel. A name that would be left with
  // fewer than two characters is shown whole.
  const NAME_NOISE = /\b(?:dynasty\s+league|dynasty|best[\s-]*ball)\b/gi;
  const EDGE_PUNCTUATION = /^[\s,:;|·\-\u2013\u2014]+|[\s,:;|·\-\u2013\u2014]+$/g;
  function shortLeagueName(name) {
    const full = String(name ?? "").trim();
    const short = full.replace(NAME_NOISE, " ")
      .replace(/\s{2,}/g, " ")
      .replace(/\s+([,:;])/g, "$1")
      .replace(EDGE_PUNCTUATION, "")
      .trim();
    return short.length >= 2 ? short : full;
  }

  const api = { GROUPS, GROUP_LABELS, GLYPHS, typeGroup, typeLabel, leagueTypeName, createIcon, iconHtml, shortLeagueName };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCLeagueTypeIcons = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
