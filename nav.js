"use strict";

// NAV.1: five swipeable tabs (Today, Lineups, Live, Teams, Players), a filter
// pill that opens the existing Filters panel as a sheet on every tab, and the
// open-section rules (one open section per tab, sticky header, end cap).
// Presentation only: every section keeps its own ids and app.js logic. Today
// mirrors the counts and summaries the sections already render.
(function () {
  const TABS = ["today", "lineups", "live", "teams", "players"];
  const TAB_LABELS = { today: "Today", lineups: "Lineups", live: "Live", teams: "Teams", players: "Players" };
  const TAB_KEY = "scc_active_tab_v1";
  const byId = id => document.getElementById(id);
  const reduceMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let activeTab = "today";
  let scrollFrame = 0;
  let programmaticTarget = null;

  // POLISH.1: signed out (no saved Sleeper username) always opens on Today,
  // where Start here is.
  function signedIn() {
    try {
      return Boolean(String(localStorage.getItem("sleeper_command_center_username") || "").trim());
    } catch (error) {
      return false;
    }
  }

  function storedTab() {
    if (!signedIn()) return null;
    try {
      const value = localStorage.getItem(TAB_KEY);
      return TABS.includes(value) ? value : null;
    } catch (error) {
      return null;
    }
  }

  function setActive(name, { store = true } = {}) {
    if (!TABS.includes(name)) return;
    const changed = document.body.dataset.activeTab !== name;
    activeTab = name;
    for (const button of document.querySelectorAll(".tab-button[data-tab]")) {
      const selected = button.dataset.tab === name;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
    }
    for (const panel of document.querySelectorAll(".tab-panel[data-tab]")) {
      panel.classList.toggle("tab-panel-active", panel.dataset.tab === name);
    }
    const title = byId("activeTabTitle");
    if (title) title.textContent = TAB_LABELS[name];
    document.body.dataset.activeTab = name;
    applyHeaderTab();
    // PLAYERS.1: the Players tab loads its files on the first visit.
    if (changed) document.dispatchEvent(new CustomEvent("scc:tab", { detail: name }));
    if (store) {
      try { localStorage.setItem(TAB_KEY, name); } catch (error) { /* private mode */ }
    }
  }

  // POLISH.1: the header is compact on every tab but Today. Its height
  // changes with the tab, so while a finger or mouse button is down (a swipe,
  // or a press that moves focus into another tab) the change waits for the
  // release: content never jumps under a press or mid-swipe.
  let pointerDown = false;
  function applyHeaderTab() {
    if (pointerDown) return;
    if (document.body.dataset.headerTab !== activeTab) document.body.dataset.headerTab = activeTab;
  }
  function trackPointer() {
    document.addEventListener("pointerdown", () => { pointerDown = true; }, true);
    const release = () => {
      pointerDown = false;
      // After the click that this release produces.
      setTimeout(applyHeaderTab, 0);
    };
    document.addEventListener("pointerup", release, true);
    document.addEventListener("pointercancel", release, true);
  }

  function selectTab(name, { smooth = true, focusPanel = false } = {}) {
    const container = byId("tabPanels");
    const panel = byId(`tab-${name}`);
    if (!container || !panel) return;
    if (Math.abs(container.scrollLeft - panel.offsetLeft) > 1) {
      programmaticTarget = name;
      clearTimeout(selectTab.timer);
      selectTab.timer = setTimeout(() => { programmaticTarget = null; }, 900);
    }
    container.scrollTo({ left: panel.offsetLeft, behavior: smooth && !reduceMotion() ? "smooth" : "auto" });
    setActive(name);
    if (focusPanel) panel.focus({ preventScroll: true });
  }

  function onPanelsScroll() {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      const container = byId("tabPanels");
      if (!container || !container.clientWidth) return;
      const index = Math.round(container.scrollLeft / container.clientWidth);
      const name = TABS[Math.max(0, Math.min(TABS.length - 1, index))];
      if (programmaticTarget) {
        if (name !== programmaticTarget) return;
        programmaticTarget = null;
      }
      if (name !== activeTab) setActive(name);
    });
  }

  function panelOf(element) {
    return element && element.closest ? element.closest(".tab-panel[data-tab]") : null;
  }

  // Keep the visible tab in step with whatever has focus (keyboard, tests,
  // links), so a section in another tab is never left half on screen.
  function followFocus(event) {
    const panel = panelOf(event.target);
    if (panel && panel.dataset.tab !== activeTab) setActive(panel.dataset.tab);
  }

  // Shows a section: its tab, and the section around it (such as Trade Desk) opened too.
  function openSection(id) {
    const section = byId(id);
    const panel = panelOf(section);
    if (!section || !panel) return null;
    for (let box = section.closest("details"); box; box = box.parentElement.closest("details")) box.open = true;
    selectTab(panel.dataset.tab, { smooth: false });
    return { section, panel };
  }

  function goToSection(id) {
    const shown = openSection(id);
    if (!shown) return;
    const { section, panel } = shown;
    requestAnimationFrame(() => {
      const summary = section.querySelector(":scope > summary") || section;
      panel.scrollTop += summary.getBoundingClientRect().top - panel.getBoundingClientRect().top;
      summary.focus({ preventScroll: true });
    });
  }

  // ---- Open-section rules -------------------------------------------------

  // One open at a time: on a tab, and among the tools of Trade Desk and Beta Features.
  const SECTIONS = ".tab-panel-inner > details.dashboard-section, .trade-desk-tools > details.dashboard-section";

  function sectionsBeside(section) {
    return [...section.parentElement.children].filter(other => other !== section && other.matches("details.dashboard-section"));
  }

  function sectionTitle(section) {
    const title = section.querySelector(":scope > summary .section-title, :scope > .section-title");
    if (!title) return "section";
    const copy = title.cloneNode(true);
    for (const link of copy.querySelectorAll("a, .section-help-link")) link.remove();
    return copy.textContent.replace(/\s+/g, " ").trim() || "section";
  }

  function addEndCap(section) {
    if (section.querySelector(":scope > .section-endcap")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "section-endcap";
    const name = sectionTitle(section);
    button.setAttribute("aria-label", `Close ${name}`);
    const label = document.createElement("span");
    label.textContent = `End of ${name} · Close`;
    button.append(label);
    button.insertAdjacentHTML("beforeend",
      '<svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 15l6-6 6 6"/></svg>');
    button.addEventListener("click", () => {
      const summary = section.querySelector(":scope > summary");
      section.open = false;
      const panel = panelOf(section);
      if (panel && summary) {
        const offset = summary.getBoundingClientRect().top - panel.getBoundingClientRect().top;
        if (offset < 0) panel.scrollTop += offset;
        summary.focus({ preventScroll: true });
      }
    });
    section.append(button);
  }

  function initSections() {
    for (const section of document.querySelectorAll(SECTIONS)) {
      addEndCap(section);
      section.addEventListener("toggle", () => {
        if (!section.open) return;
        // UX.1: locked Thursday/Friday/Saturday sections move tabs, so look the
        // panel up when the section opens.
        const panel = panelOf(section);
        if (!panel) return;
        const summary = section.querySelector(":scope > summary");
        const before = summary ? summary.getBoundingClientRect().top : 0;
        let closedAbove = false;
        for (const other of sectionsBeside(section)) {
          if (!other.open) continue;
          if (other.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING) closedAbove = true;
          other.open = false;
        }
        // Closing a section above would pull this one up out of view; put
        // its header back where the tap happened.
        if (closedAbove && summary) {
          requestAnimationFrame(() => {
            panel.scrollTop += summary.getBoundingClientRect().top - before;
          });
        }
      });
    }
  }

  // Closing a section with tools closes the tool inside, which ends its work and empties
  // it, as closing that tool does. Trade Desk (TRADE-DESK.1) opens as it was left.
  function initTools() {
    for (const tools of document.querySelectorAll(".trade-desk-tools")) {
      const section = tools.closest("details");
      section.addEventListener("toggle", () => {
        if (!section.open) for (const tool of tools.querySelectorAll(":scope > details[open]")) tool.open = false;
      });
    }
    const desk = byId("tradeDeskSection"), key = "scc_trade_desk_open_v1";
    if (!desk) return;
    try { desk.open = localStorage.getItem(key) === "1"; } catch (_) { /* private mode */ }
    desk.addEventListener("toggle", () => {
      try { localStorage.setItem(key, desk.open ? "1" : "0"); } catch (_) { /* private mode */ }
    });
  }

  // ---- Filter sheet ---------------------------------------------------------

  let lastFocus = null;

  function setBackgroundInert(inert) {
    for (const id of ["appHeader", "tabBar", "tabPanels", "accountBox"]) {
      const element = byId(id);
      if (!element) continue;
      if (inert) element.setAttribute("inert", "");
      else element.removeAttribute("inert");
    }
  }

  function openFilters() {
    const sheet = byId("filterSheet");
    if (!sheet || !sheet.hidden) return;
    lastFocus = document.activeElement;
    // POLISH.1: the empty-league list starts collapsed every time.
    const emptyList = byId("emptyLeagueList");
    if (emptyList) emptyList.open = false;
    sheet.hidden = false;
    byId("filterPill")?.setAttribute("aria-expanded", "true");
    setBackgroundInert(true);
    document.body.classList.add("filter-sheet-open");
    const first = sheet.querySelector("#leagueTypeFilters button") || byId("filterSheetDone");
    first?.focus({ preventScroll: true });
  }

  function closeFilters() {
    const sheet = byId("filterSheet");
    if (!sheet || sheet.hidden) return;
    sheet.hidden = true;
    byId("filterPill")?.setAttribute("aria-expanded", "false");
    setBackgroundInert(false);
    document.body.classList.remove("filter-sheet-open");
    (lastFocus && document.contains(lastFocus) ? lastFocus : byId("filterPill"))?.focus({ preventScroll: true });
  }

  function filtersNarrowed() {
    const tiles = [...document.querySelectorAll("#leagueTypeFilters [data-league-type]")];
    const bar = byId("playoffFilterBar");
    if (bar && !bar.hidden) tiles.push(...bar.querySelectorAll("[data-status]:not([hidden])"));
    const toggle = byId("bestBallToggle");
    return tiles.some(tile => tile.getAttribute("aria-pressed") === "false") ||
      (toggle && toggle.getAttribute("aria-checked") === "false");
  }

  function updateFilterPill() {
    const pill = byId("filterPill");
    const text = byId("filterPillText");
    if (!pill || !text) return;
    const status = (byId("filterShowingStatus")?.textContent || "").trim();
    const match = status.match(/Showing\s+(\d+)\s+of\s+(\d+)/i);
    const label = match ? `${match[1]} of ${match[2]} leagues` : "Filters";
    if (text.textContent !== label) text.textContent = label;
    pill.setAttribute("aria-label", match ? `Filters: showing ${match[1]} of ${match[2]} leagues` : "Filters");
    pill.classList.toggle("filter-pill-narrowed", filtersNarrowed());
  }

  // ---- Today ----------------------------------------------------------------

  function readCount(id) {
    const value = (byId(id)?.textContent || "").trim();
    return /^\d+$/.test(value) ? Number(value) : null;
  }

  function sectionShown(id) {
    const section = byId(id);
    return !!section && !section.hidden;
  }

  function textOf(id) {
    return (byId(id)?.textContent || "").replace(/\s+/g, " ").trim();
  }

  function suggestionCount() {
    const dots = byId("suggestionsSectionDots");
    if (!dots || dots.hidden) return 0;
    return dots.querySelectorAll(".section-suggestion-dot").length;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  const SHORTCUTS = [
    // INJURY-TRADES.1: only when a starter of a win now team just went on injured reserve.
    { section: "sellNowSection", title: "Replace an injured starter", summary: "tradeDeskNews", tab: "teams", tone: "red" },
    { section: "thursdaySuggestionsSection", summary: "thursdaySuggestionsSectionSummary", dots: "thursdaySuggestionsSectionDots", tab: "lineups", tone: "accent" },
    { section: "fridaySuggestionsSection", summary: "fridaySuggestionsSectionSummary", extra: "fridaySuggestionsSectionCountdown", dots: "fridaySuggestionsSectionDots", tab: "lineups", tone: "purple" },
    { section: "saturdaySuggestionsSection", summary: "saturdaySuggestionsSectionSummary", extra: "saturdaySuggestionsSectionCountdown", dots: "saturdaySuggestionsSectionDots", tab: "lineups", tone: "purple" },
    { section: "suggestionsSection", summary: "suggestionsSectionSummary", dots: "suggestionsSectionDots", tab: "lineups", tone: "accent", needsDots: true },
    { section: "playoffStandingsSection", summary: "playoffStandingsSummary", tab: "live", tone: "yellow" },
    { section: "autoSubsSection", summary: "autoSubsSectionSummary", tab: "lineups", tone: "blue" },
    { section: "mondayMiraclesSection", summary: "mondayMiraclesSectionSummary", tab: "live", tone: "yellow", mondayOnly: true },
    { section: "portfolioSection", summary: "portfolioRefreshTime", health: "portfolioHealthIndicator", tab: "teams", tone: "blue" },
    { section: "exposureSection", summary: "exposureSectionSummary", tab: "players", tone: "green" }
  ];

  // NAV.1A: Monday Night Miracles shows on Today only on Mondays (Central time,
  // the NFL schedule's clock).
  function isMondayCentral() {
    try {
      return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "America/Chicago" }).format(new Date()) === "Mon";
    } catch (error) {
      return new Date().getDay() === 1;
    }
  }

  function dotsShown(id) {
    const dots = id ? byId(id) : null;
    return !!dots && !dots.hidden && !!dots.querySelector(".section-suggestion-dot");
  }

  let todayKey = "";
  const todayRefs = {};

  // ---- Locked Thursday / Friday / Saturday (UX.1) --------------------------
  // Once every game of the slate has kicked off, app.js marks the section
  // data-slate-locked: it moves to the Live tab (read-only) and Today shows a
  // one-line pointer instead of the shortcut. It moves back when unlocked.
  const SLATE_SECTIONS = ["thursdaySuggestionsSection", "fridaySuggestionsSection", "saturdaySuggestionsSection"];
  const slateHomes = new Map();

  function slateLocked(id) {
    const section = byId(id);
    return !!section && section.hasAttribute("data-slate-locked");
  }

  function placeSlateSections() {
    const live = byId("tab-live")?.querySelector(":scope > .tab-panel-inner");
    if (!live) return;
    for (const id of SLATE_SECTIONS) {
      const section = byId(id);
      if (!section) continue;
      if (!slateHomes.has(id)) {
        const marker = document.createComment(`${id} home`);
        section.before(marker);
        slateHomes.set(id, marker);
      }
      const locked = slateLocked(id);
      const inLive = section.parentElement === live;
      if (locked && !inLive) {
        section.open = false;
        // After GameDay and Playoffs, before Monday Night Miracles.
        const anchor = byId("mondayMiraclesSection");
        if (anchor && anchor.parentElement === live) anchor.before(section);
        else live.append(section);
      } else if (!locked && inLive) {
        section.open = false;
        slateHomes.get(id).after(section);
      }
    }
  }

  function todayModel() {
    const action = readCount("highPriorityCount");
    const review = readCount("questionableCount");
    const loaded = action != null && review != null;
    const swaps = suggestionCount();
    // YEAR.1: outside the season the same words as on Lineups, in place of the counts.
    const note = byId("lineupsSeasonNote");
    const rest = note && !note.hidden ? { title: note.querySelector("h2").textContent, text: note.querySelector("p").textContent } : null;
    const monday = isMondayCentral();
    const shortcuts = SHORTCUTS.filter(item => sectionShown(item.section) && textOf(item.summary) &&
        (!item.mondayOnly || monday) && (!item.needsDots || dotsShown(item.dots)))
      .map(item => {
        const locked = slateLocked(item.section);
        return {
          ...item,
          tab: locked ? "live" : item.tab,
          tone: locked ? "muted" : item.tone,
          locked,
          title: item.title || sectionTitle(byId(item.section)),
          text: locked
            ? "Locked · see them on Live"
            : [textOf(item.summary), item.extra && !byId(item.extra)?.hidden ? textOf(item.extra) : ""].filter(Boolean).join(" · ")
        };
      });
    return { loaded, action: action || 0, review: review || 0, swaps, shortcuts, rest };
  }

  function statButton(kind, label, section) {
    const button = el("button", `today-stat today-stat-${kind}`);
    button.type = "button";
    const count = el("strong", "today-stat-count", "0");
    button.append(count, el("span", "today-stat-label", label));
    button.addEventListener("click", () => goToSection(section));
    return { button, count };
  }

  function renderToday() {
    const host = byId("todaySummary");
    if (!host) return;
    const model = todayModel();
    const clear = model.loaded && !model.action && !model.review && !model.swaps;
    const key = [model.loaded, clear, model.rest?.title, model.rest?.text, model.shortcuts.map(item => item.section + (item.locked ? ":locked" : "")).join(",")].join("|");
    if (key !== todayKey) {
      todayKey = key;
      // YEAR.4: this box is drawn elsewhere, so it must never leave the page.
      const offseason = byId("todayOffseason");
      if (offseason && host.contains(offseason)) host.after(offseason);
      host.replaceChildren();
      for (const name of Object.keys(todayRefs)) delete todayRefs[name];
      if (!model.loaded) {
        host.hidden = true;
        return;
      }
      host.hidden = false;
      if (model.rest) {
        const card = el("div", "season-note");
        card.append(el("h2", "", model.rest.title), el("p", "", model.rest.text));
        host.append(card);
        if (offseason) host.append(offseason);
      } else if (clear) {
        const card = el("div", "today-clear");
        card.insertAdjacentHTML("afterbegin",
          '<svg aria-hidden="true" viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/></svg>');
        card.append(el("strong", "today-clear-title", "All lineups look set"), el("span", "today-clear-text", "No alerts or suggestions in your filtered leagues."));
        host.append(card);
      } else {
        host.append(el("h2", "today-heading", "Needs you"));
        const stats = el("div", "today-stats");
        const action = statButton("red", "Action needed", "lineupAlertsSection");
        const review = statButton("orange", "Review", "lineupAlertsSection");
        const swaps = statButton("purple", "Suggestions", "suggestionsSection");
        stats.append(action.button, review.button, swaps.button);
        host.append(stats);
        Object.assign(todayRefs, { action, review, swaps });
      }
      if (model.shortcuts.length) {
        host.append(el("h2", "today-heading", "Around your leagues"));
        const list = el("div", "today-shortcuts");
        todayRefs.rows = {};
        for (const item of model.shortcuts) {
          const row = el("button", `today-shortcut today-tone-${item.tone}${item.locked ? " today-shortcut-locked" : ""}`);
          row.type = "button";
          const body = el("span", "today-shortcut-body");
          const title = el("span", "today-shortcut-title", item.title);
          const text = el("span", "today-shortcut-text", item.text);
          body.append(title, text);
          let dots = null, health = null;
          if (item.dots) {
            dots = el("span", "today-shortcut-dots");
            dots.setAttribute("role", "img");
            body.append(dots);
          }
          if (item.health) {
            health = el("span", "portfolio-health today-shortcut-health");
            health.setAttribute("role", "img");
            body.append(health);
          }
          row.append(body, el("span", "today-shortcut-tab", TAB_LABELS[item.tab]));
          row.addEventListener("click", () => goToSection(item.section));
          list.append(row);
          todayRefs.rows[item.section] = { title, text, dots, health };
        }
        host.append(list);
      }
    }
    if (todayRefs.action) {
      todayRefs.action.count.textContent = String(model.action);
      todayRefs.review.count.textContent = String(model.review);
      todayRefs.swaps.count.textContent = String(model.swaps);
      todayRefs.action.button.setAttribute("aria-label", `${model.action} action needed. Open Lineup Alerts`);
      todayRefs.review.button.setAttribute("aria-label", `${model.review} to review. Open Lineup Alerts`);
      todayRefs.swaps.button.setAttribute("aria-label", `${model.swaps} suggestions. Open Lineup Suggestions`);
    }
    for (const item of model.shortcuts) {
      const refs = todayRefs.rows?.[item.section];
      if (!refs) continue;
      if (refs.text.textContent !== item.text) refs.text.textContent = item.text;
      if (refs.title.textContent !== item.title) refs.title.textContent = item.title;
      if (refs.dots) mirrorChildren(refs.dots, byId(item.dots));
      if (refs.health) mirrorChildren(refs.health, byId(item.health)?.querySelector(".portfolio-health-track"), true);
    }
  }

  // Copies a section's dots (suggestion dots or the Portfolio health track)
  // onto its Today row, with the same accessible label.
  function mirrorChildren(target, source, wrapTrack = false) {
    const shown = !!source && !source.hidden && !source.closest("[hidden]");
    const markup = shown ? source.innerHTML : "";
    if (target.dataset.mirror !== markup) {
      target.dataset.mirror = markup;
      target.replaceChildren();
      if (shown) {
        const copy = source.cloneNode(true);
        copy.removeAttribute("id");
        for (const node of copy.querySelectorAll("[id]")) node.removeAttribute("id");
        if (wrapTrack) target.append(copy);
        else target.append(...copy.childNodes);
      }
    }
    const label = shown ? (wrapTrack ? source.parentElement : source).getAttribute("aria-label") : null;
    if (label) target.setAttribute("aria-label", label);
    else target.removeAttribute("aria-label");
    target.hidden = !shown;
  }

  function updateBadges() {
    const badge = byId("tabBadge_lineups");
    if (!badge) return;
    const action = readCount("highPriorityCount") || 0;
    const review = readCount("questionableCount") || 0;
    const count = action || review;
    badge.hidden = !count;
    badge.textContent = count ? String(count) : "";
    badge.classList.toggle("tab-badge-orange", !action && !!review);
    const button = byId("tabbtn-lineups");
    if (button) button.setAttribute("aria-label", count ? `Lineups, ${action ? `${action} action needed` : `${review} to review`}` : "Lineups");
  }

  let refreshFrame = 0;
  function scheduleRefresh() {
    if (refreshFrame) return;
    refreshFrame = requestAnimationFrame(() => {
      refreshFrame = 0;
      placeSlateSections();
      updateFilterPill();
      renderToday();
      updateBadges();
    });
  }

  function observe() {
    const ids = ["filterShowingStatus", "leagueTypeFilters", "playoffFilterBar", "bestBallToggle",
      "highPriorityCount", "questionableCount", "suggestionsSectionDots",
      ...SHORTCUTS.flatMap(item => [item.section, item.summary, item.extra, item.dots, item.health].filter(Boolean))];
    const observer = new MutationObserver(scheduleRefresh);
    for (const id of new Set(ids)) {
      const element = byId(id);
      if (!element) continue;
      // Sections: only their hidden state and header; summaries: their text.
      if (element.tagName === "DETAILS") observer.observe(element, { attributes: true, attributeFilter: ["hidden", "data-slate-locked"] });
      else observer.observe(element, { attributes: true, childList: true, subtree: true, characterData: true });
    }
    for (const item of SHORTCUTS) {
      const title = byId(item.section)?.querySelector(":scope > summary .section-title, :scope > .section-title");
      if (title) observer.observe(title, { childList: true, subtree: true, characterData: true });
    }
  }

  function init() {
    const container = byId("tabPanels");
    if (!container) return;
    trackPointer();
    const tablist = document.querySelector(".tab-bar [role=tablist]");
    for (const button of document.querySelectorAll(".tab-button[data-tab]")) {
      button.addEventListener("click", () => {
        const name = button.dataset.tab;
        const panel = byId(`tab-${name}`);
        // Tapping the tab you are on goes back to its top.
        if (name === activeTab && panel) panel.scrollTo({ top: 0, behavior: reduceMotion() ? "auto" : "smooth" });
        selectTab(name);
      });
    }
    tablist?.addEventListener("keydown", event => {
      const index = TABS.indexOf(activeTab);
      let next = null;
      if (event.key === "ArrowRight") next = TABS[(index + 1) % TABS.length];
      else if (event.key === "ArrowLeft") next = TABS[(index - 1 + TABS.length) % TABS.length];
      else if (event.key === "Home") next = TABS[0];
      else if (event.key === "End") next = TABS[TABS.length - 1];
      if (!next) return;
      event.preventDefault();
      selectTab(next);
      byId(`tabbtn-${next}`)?.focus();
    });
    container.addEventListener("scroll", onPanelsScroll, { passive: true });
    container.addEventListener("focusin", followFocus);
    window.addEventListener("resize", () => {
      const panel = byId(`tab-${activeTab}`);
      if (panel) container.scrollTo({ left: panel.offsetLeft, behavior: "auto" });
    });

    byId("filterPill")?.addEventListener("click", openFilters);
    for (const closer of document.querySelectorAll("[data-filter-close]")) closer.addEventListener("click", closeFilters);
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !byId("filterSheet")?.hidden) {
        event.preventDefault();
        closeFilters();
      }
    });

    initSections();
    initTools();
    placeSlateSections();
    observe();
    initPlayersIcon();
    setInterval(scheduleRefresh, 60 * 1000);
    // GAMEDAY-LIVE.1: old GameDay links arrive as index.html#gameday.
    const start = location.hash === "#gameday" ? "live" : storedTab() || "today";
    setActive(start, { store: false });
    if (start !== "today") requestAnimationFrame(() => selectTab(start, { smooth: false }));
    scheduleRefresh();
  }

  // ---- Players tab icon (NAV.1A) ------------------------------------------
  // Owner choice: Justin Jefferson for the Vikings accounts, Caleb Williams for
  // the Bears account (theme.js marks both on <html>), a helmet for everyone
  // else. Sleeper's headshot, background removed like the trading card.
  // The first match counts: one account's own choice comes before its team's.
  const ACCOUNT_PLAYERS = [
    { attribute: "data-bijan-account", id: "9509", name: "Bijan Robinson" },
    { attribute: "data-griddy-account", id: "6794", name: "Justin Jefferson" },
    { attribute: "data-iceman-account", id: "11560", name: "Caleb Williams" }
  ];
  let playersIconId;

  // UX.1: everyone else gets the head of their best, most-owned player
  // (app.js picks it with players_icon.js and marks it on <html>); the
  // helmet stays only when no player qualifies.
  function computedPlayer(root) {
    const id = root.getAttribute("data-players-icon-id");
    return id ? { id, name: root.getAttribute("data-players-icon-name") || "Player" } : null;
  }

  function updatePlayersIcon() {
    const slot = byId("playersTabIcon");
    const image = byId("playersTabHead");
    if (!slot || !image) return;
    const root = document.documentElement;
    const choice = ACCOUNT_PLAYERS.find(item => root.hasAttribute(item.attribute)) || computedPlayer(root);
    const id = choice ? choice.id : null;
    if (id === playersIconId) return;
    playersIconId = id;
    slot.classList.remove("has-player-head");
    slot.dataset.player = choice ? choice.name : "helmet";
    if (!id) {
      image.removeAttribute("src");
      return;
    }
    const url = `https://sleepercdn.com/content/nfl/players/${id}.jpg`;
    const show = src => {
      if (playersIconId !== id) return;
      image.onload = () => { if (playersIconId === id) slot.classList.add("has-player-head"); };
      image.onerror = () => slot.classList.remove("has-player-head");
      image.src = src;
    };
    const cutout = typeof globalThis.getExposureHeadshot === "function" ? globalThis.getExposureHeadshot(url) : null;
    if (cutout && typeof cutout.then === "function") cutout.then(show, () => show(url));
    else show(url);
  }

  function initPlayersIcon() {
    updatePlayersIcon();
    new MutationObserver(updatePlayersIcon).observe(document.documentElement, {
      attributes: true, attributeFilter: ["data-bijan-account", "data-griddy-account", "data-iceman-account", "data-players-icon-id"]
    });
  }

  // Start here is on top of Today, its gold coin turning, until the guide has
  // been opened once. From the next visit it rests below the summary.
  function initStartHere() {
    const link = byId("startHere"), key = "scc_quick_start_opened_v1";
    if (!link) return;
    const rest = () => link.classList.remove("is-new");
    try {
      if (localStorage.getItem(key)) {
        rest();
        byId("todaySummary").after(link);
      }
    } catch (_) { /* private mode */ }
    link.addEventListener("click", () => {
      rest();
      try { localStorage.setItem(key, "1"); } catch (_) { /* private mode */ }
    });
  }
  initStartHere();

  globalThis.SCCNav = { selectTab, goToSection, openSection, openFilters, closeFilters, get activeTab() { return activeTab; } };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
