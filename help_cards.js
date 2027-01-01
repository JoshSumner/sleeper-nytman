"use strict";

// HELP-QUICK-START.1: every "?" opens a quick card on top of the page, so nobody
// leaves the app or has to load their leagues again. A card is the matching
// section of a guide (help/*.html): its title, first line, picture and steps, or
// its parts marked data-card when it has any.
// "Show me more" opens the whole guide in the same sheet. Without this script,
// or with a modifier key, the links open the guide like any other page.
(function () {
  const pages = new Map();
  let sheet = null, latest = 0;

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(text, className, onClick) {
    const node = make("button", className, text);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  }

  // One request per guide and visit; a failed one is asked for again.
  function page(url) {
    const key = url.pathname;
    if (!pages.has(key)) {
      const loading = fetch(key).then(response => {
        if (!response.ok) throw new Error(`Help page ${response.status}`);
        return response.text();
      }).then(html => new DOMParser().parseFromString(html, "text/html"));
      loading.catch(() => pages.delete(key));
      pages.set(key, loading);
    }
    return pages.get(key);
  }

  function open() {
    if (!sheet) {
      sheet = make("dialog", "help-sheet");
      sheet.setAttribute("aria-labelledby", "helpSheetTitle");
      sheet.addEventListener("click", event => { if (event.target === sheet) sheet.close(); });
      // Escape closes this sheet only, not Filters underneath it.
      sheet.addEventListener("keydown", event => { if (event.key === "Escape") event.stopPropagation(); });
      sheet.addEventListener("close", () => {
        // This event comes a moment late: another card may be open already.
        if (sheet.open) return;
        latest += 1;
        sheet.replaceChildren();
      });
      document.body.append(sheet);
    }
    if (!sheet.open) sheet.showModal();
  }

  function fill(kind, title, ...content) {
    title.id = "helpSheetTitle";
    title.tabIndex = -1;
    const box = make("div", `help-sheet-box help-sheet-${kind}`);
    box.append(...content);
    sheet.replaceChildren(box);
    title.focus({ preventScroll: true });
  }

  const actions = (...buttons) => {
    const row = make("div", "help-sheet-actions");
    row.append(...buttons);
    return row;
  };

  function showGuide(url, back) {
    open();
    const bar = make("div", "help-sheet-bar"), title = make("h2", "", "Help"), frame = make("iframe");
    bar.append(back ? button("‹ Back", "help-sheet-text", back) : make("span"), title, button("Done", "help-sheet-text", () => sheet.close()));
    frame.title = "Guide";
    frame.src = url.href;
    frame.addEventListener("load", () => {
      try {
        frame.contentDocument.addEventListener("keydown", event => { if (event.key === "Escape") sheet.close(); });
      } catch (error) { /* not one of our pages */ }
    });
    fill("guide", title, bar, frame);
  }

  async function showCard(url) {
    const request = ++latest;
    open();
    const waiting = make("h2", "", "Help");
    fill("card", waiting, make("div", "help-sheet-handle"), waiting, make("p", "help-sheet-lead", "Loading…"));
    let section = null;
    try {
      section = (await page(url)).getElementById(url.hash.slice(1));
      if (!section) throw new Error("No such section");
    } catch (error) {
      if (request !== latest) return;
      const title = make("h2", "", "Help");
      fill("card", title, make("div", "help-sheet-handle"), title, make("p", "help-sheet-lead", "This help did not load. Check your connection."),
        actions(button("Try again", "help-sheet-main", () => showCard(url)), button("Close", "help-sheet-other", () => sheet.close())));
      return;
    }
    if (request !== latest) return;
    const title = make("h2", "", section.querySelector("h2").textContent), content = [make("div", "help-sheet-handle"), title];
    // A section may keep a picture just for its card in a <template>.
    const own = section.querySelector("template"), picture = (own ? own.content : section).querySelector("img"), marked = section.querySelectorAll("[data-card]");
    for (const part of marked.length ? marked : [section.querySelector("p"), picture, section.querySelector("ol")]) {
      if (!part) continue;
      const copy = document.importNode(part, true);
      if (part === picture) {
        copy.src = new URL(part.getAttribute("src"), url).href;
        copy.loading = "eager";
        copy.className = "help-sheet-picture";
      } else if (!marked.length || !copy.className) copy.className = copy.localName === "ol" ? "help-sheet-steps" : "help-sheet-lead";
      content.push(copy);
    }
    content.push(actions(button("Got it", "help-sheet-main", () => sheet.close()),
      button("Show me more", "help-sheet-other", () => showGuide(url, () => showCard(url)))));
    fill("card", title, ...content);
  }

  document.addEventListener("click", event => {
    const link = event.target.closest?.('a[href*="help/"]');
    if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin || typeof HTMLDialogElement !== "function") return;
    event.preventDefault();
    if (url.hash && !link.dataset.helpGuide) showCard(url);
    else showGuide(url);
  }, true);
})();
