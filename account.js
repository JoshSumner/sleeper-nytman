"use strict";

// ACCOUNT-ANYWHERE.1: one place to sign in and reload, on every tab.
//   form    nobody is loaded: a box with the username field above the tab bar
//   loading the same box shows the progress
//           until player data is in too
//   in      the box is gone; the name in the header opens a panel that drops
//           down, to reload or to use another username
// app.js loads the leagues and reports here with SCCAccount.set(). The last
// username that loaded is remembered by app.js and loads by itself.
(function () {
  const byId = id => document.getElementById(id);
  let state = "form", switching = false, report = {}, keepFocus = false;

  // The picture from Sleeper. The icon and the initial stay until it is in, and
  // for good when there is none or it does not load.
  function drawAvatar(id) {
    const url = /^\w+$/.test(id || "") ? `https://sleepercdn.com/avatars/thumbs/${id}` : "";
    document.querySelectorAll(".account-avatar").forEach(image => {
      if ((image.getAttribute("src") || "") === url) return;
      image.parentElement.classList.remove("has-avatar");
      if (url) image.src = url;
      else image.removeAttribute("src");
    });
  }

  function render() {
    const box = byId("accountBox"), chip = byId("accountChip");
    const shown = switching || state === "error" ? "form" : report.busy ? "loading" : state;
    // Hiding the form drops the focus; it comes back when loading ends.
    if (box.contains(document.activeElement)) keepFocus = true;
    box.dataset.state = shown;
    byId("accountForm").hidden = shown !== "form";
    byId("accountProgress").hidden = shown !== "loading";
    byId("accountCancel").hidden = !switching;
    byId("accountHeading").textContent = switching ? "Use another username"
      : state === "error" ? "Your leagues did not load" : "See your own leagues here";
    if (shown === "loading") {
      const { name, done, total, busy } = report;
      byId("accountProgressText").textContent = busy ? "Almost done…" : `Loading ${name}'s leagues…${total ? ` ${done} of ${total}` : ""}`;
      byId("accountProgressBar").style.width = `${total ? Math.round(done / total * 100) : 0}%`;
    }
    const loaded = state === "in";
    chip.hidden = !loaded;
    byId("activeTabTitle").hidden = loaded;
    if (loaded) {
      drawAvatar(report.avatar);
      byId("accountChipName").textContent = report.name;
      chip.classList.toggle("account-chip-warn", Boolean(report.warning));
      chip.setAttribute("aria-label", `Account: ${report.name}. Reload or use another username${report.warning ? `. ${report.warning}` : ""}`);
      byId("accountName").textContent = report.name;
      byId("accountInitial").textContent = report.name.slice(0, 1).toUpperCase();
      const time = report.at?.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      byId("accountDetail").textContent = `${report.done} of ${report.total} leagues loaded${time ? `, ${time}` : ""}`;
      byId("accountWarning").textContent = report.warning || "";
      byId("accountWarning").hidden = !report.warning;
    }
    if (shown === "loading") return;
    if (keepFocus && [document.body, null].includes(document.activeElement)) (loaded ? chip : byId("sleeperUsername")).focus({ preventScroll: true });
    keepFocus = false;
  }

  function set(next, details = {}) {
    // Progress keeps the name; a new load starts over.
    report = next === "loading" && !details.name ? { ...report, ...details } : { ...details };
    // The end of a load does not close the username field someone just opened.
    if (next !== "in" || state !== "in") switching = false;
    state = next;
    render();
  }

  function reload() {
    byId("accountPanel").close();
    byId("sleeperUsername").value = report.name;
    void loadLeagues();
  }

  // The leagues on screen stay until another username is really loaded.
  function useAnother() {
    byId("accountPanel").close();
    switching = true;
    byId("sleeperUsername").value = "";
    byId("status").textContent = "No password. The app only reads your leagues.";
    render();
    byId("sleeperUsername").focus();
  }

  function cancel() {
    switching = false;
    byId("sleeperUsername").value = report.name;
    render();
    byId("accountChip").focus({ preventScroll: true });
  }

  // Leagues and the NFL week load side by side, but playoff games need the week
  // first. It never waits long: without it the leagues still load.
  async function loadRemembered() {
    const name = byId("sleeperUsername").value.trim();
    if (!name) return;
    set("loading", { name });
    for (let i = 0; i < 60 && currentNFLWeek == null && state === "loading"; i += 1) await new Promise(done => setTimeout(done, 50));
    if (state === "loading" && !byId("loadButton").disabled) await loadLeagues();
  }

  document.querySelectorAll(".account-avatar").forEach(image => {
    image.addEventListener("load", () => image.parentElement.classList.add("has-avatar"));
    image.addEventListener("error", () => image.parentElement.classList.remove("has-avatar"));
  });
  byId("accountForm").addEventListener("submit", event => event.preventDefault());
  byId("accountChip").addEventListener("click", () => byId("accountPanel").showModal());
  byId("accountPanel").addEventListener("click", event => {
    if (event.target === byId("accountPanel")) byId("accountPanel").close();
  });
  byId("accountVersion").textContent = `Version ${globalThis.SCCVersion}`;
  byId("accountReload").addEventListener("click", reload);
  byId("accountSwitch").addEventListener("click", useAnother);
  byId("accountCancel").addEventListener("click", cancel);
  globalThis.SCCAccount = { set };
  // Firefox keeps a button disabled through a refresh; nothing is loading yet.
  byId("loadButton").disabled = false;
  render();
  void loadRemembered();
})();
