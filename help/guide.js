// Follows the app's light or dark choice, and leaves out the links back to the
// app when the guide is shown inside it (help_cards.js).
(function () {
  const root = document.documentElement;
  try { root.dataset.theme = localStorage.getItem("scc.theme") === "light" ? "light" : "dark"; } catch (error) { /* private mode */ }
  if (window.self !== window.top) root.classList.add("in-app");
})();
