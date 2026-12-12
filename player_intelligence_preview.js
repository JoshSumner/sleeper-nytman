"use strict";
/* Local-only review adapter: never requests Bluesky or publishes research artifacts. */
(function(root) {
  const localPreview = ["localhost", "127.0.0.1", "[::1]"].includes(root.location?.hostname) &&
    new URLSearchParams(root.location.search).get("intelligencePreview") === "1";
  // Public mode is controlled by a deployment-time shared config, never localStorage.
  // Only public snapshots explicitly prepared for publication are accepted.
  let mode = localPreview ? "preview" : "unknown";
  let configLoading = null;
  let records = null;
  let loading = null;
  function safeUrl(value) {
    try { const u = new URL(value); return u.protocol === "https:" &&
      u.hostname === "bsky.app" && u.pathname.startsWith("/profile/") && u.pathname.includes("/post/") ? u.href : null; }
    catch { return null; }
  }
  function validRecord(record) {
    return record && typeof record.summary === "string" && record.summary.trim().length > 0 &&
      record.summary.length <= 450 && Array.isArray(record.sources) &&
      record.sources.length <= 30;
  }
  function select(data, playerId, period, selectedMode = "preview") {
    const validFlags = selectedMode === "public" ?
      data && data.prototypeOnly === false && data.reviewOnly === false && data.publicationAllowed === true :
      data && data.prototypeOnly === true && data.reviewOnly === true && data.publicationAllowed === false;
    if (!period || !data || data.schemaVersion !== 1 || !validFlags ||
      Number(data.season) !== Number(period.season) || Number(data.week) !== Number(period.week)) return null;
    const rec = data.players && Object.prototype.hasOwnProperty.call(data.players, playerId) ? data.players[playerId] : null;
    return validRecord(rec) ? rec : null;
  }
  function render(card, record) {
    card.querySelector(".intel-preview")?.remove();
    if (!record) return;
    const section = document.createElement("section"); section.className = "intel-preview";
    section.setAttribute("aria-label", "Supplemental Injury Outlook");
    const header = document.createElement("div"); header.className = "intel-preview-header";
    const heading = document.createElement("span"); heading.className = "intel-preview-heading";
    const symbol = document.createElement("span"); symbol.className = "intel-preview-icon"; symbol.setAttribute("aria-hidden", "true"); symbol.textContent = "▤";
    heading.append(symbol, document.createTextNode(mode === "public" ? " Injury Outlook" : " Injury Outlook · Preview")); header.append(heading);
    const validSources = record.sources.filter(s => s && safeUrl(s.url));
    const accounts = new Set(validSources.map(s => s.account).filter(Boolean));
    if (accounts.size) { const count = document.createElement("span"); count.className = "intel-preview-count";
      count.textContent = accounts.size + (accounts.size === 1 ? " account" : " accounts"); header.append(count); }
    section.append(header);
    const summary = document.createElement("p"); summary.className = "intel-preview-summary";
    summary.textContent = record.summary; section.append(summary);
    const note = document.createElement("div"); note.className = "intel-preview-note";
    const dates = validSources.map(s => Date.parse(s.publishedAt)).filter(Number.isFinite);
    const latest = dates.length ? new Date(Math.max(...dates)).toLocaleString("en-US", {timeZone:"America/Chicago",month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"}) : null;
    note.textContent = "Supplemental reporting" + (mode === "public" ? "" : " · local preview only") + (latest ? " · Latest: " + latest : ""); section.append(note);
    if (validSources.length) {
      const details = document.createElement("details"); const trigger = document.createElement("summary");
      trigger.textContent = "View sources (" + validSources.length + ")"; details.append(trigger);
      for (const source of validSources) {
        const row = document.createElement("div"); row.className = "intel-preview-source";
        const link = document.createElement("a"); link.href = safeUrl(source.url); link.target = "_blank";
        link.rel = "noopener noreferrer"; link.textContent = source.account || "Bluesky post";
        row.append(link);
        if (typeof source.publishedAt === "string" && !Number.isNaN(Date.parse(source.publishedAt))) {
          const when = document.createElement("span");
          when.textContent = " · " + new Date(source.publishedAt).toLocaleString("en-US", {timeZone:"America/Chicago",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"});
          row.append(when);
        }
        details.append(row);
      }
      section.append(details);
    }
    const divider = card.querySelector(".practice-divider");
    if (divider) card.insertBefore(section, divider); else card.append(section);
  }
  function mount(card, playerId, period) {
    const apply = () => { if (card.isConnected && mode !== "off") render(card, select(records, playerId, period, mode)); };
    function loadData() {
      if (mode === "off") return;
      if (records) { apply(); return; }
      if (!loading) {
        const path = mode === "preview" ? "player_intelligence_preview_fixture.json" : "player_intelligence.json";
        loading = root.fetch(path, {cache:"no-store"})
          .then(r => { if (!r.ok) throw Error("intelligence unavailable"); return r.json(); })
          .then(d => { records = d; return d; }).catch(() => { records = {}; return records; });
      }
      loading.then(apply);
    }
    if (mode !== "unknown") { loadData(); return; }
    if (!configLoading) {
      configLoading = root.fetch("player_intelligence_config.json", {cache:"no-store"})
        .then(r => r.ok ? r.json() : null)
        .then(c => { mode = c && c.enabled === true && c.schemaVersion === 1 ? "public" : "off"; })
        .catch(() => { mode = "off"; });
    }
    configLoading.then(loadData);
  }
  const api = {select, safeUrl, validRecord, mount};
  root.PlayerIntelligencePreview = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
