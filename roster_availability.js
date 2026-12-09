(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.SCCRosterAvailability = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  function hasUsableCurrentRoster(myRoster) {
    return !!myRoster &&
      Array.isArray(myRoster.players) &&
      Array.isArray(myRoster.starters);
  }

  function isEmptyLeagueEntry(rosters, myRoster) {
    if (!Array.isArray(rosters) || rosters.length === 0) {
      return false;
    }

    if (!myRoster) return true;

    return !Array.isArray(myRoster.players) ||
      myRoster.players.length === 0;
  }

  function isRetrievalSuccessful(item) {
    return !!item && !item.failed;
  }

  return {
    hasUsableCurrentRoster,
    isEmptyLeagueEntry,
    isRetrievalSuccessful
  };
});
