"use strict";

/*
 * Sleeper pace (TRADE-RECORD.1)
 * Sleeper asks for under 1,000 calls a minute and may block a connection that makes
 * more. Every call of the page to Sleeper is counted here, whoever makes it. Reading
 * in the background (past trades, old seasons) waits for its turn: ten calls a second,
 * in all tabs together, and none while the last 60 seconds hold 600. What the page
 * needs on screen is counted too, but never held back.
 *
 * When Sleeper refuses (429 or 403), or three calls in a row fail, reading in the
 * background rests for 15 minutes, in every tab and after a reload.
 */
(function (root) {
  const LIMIT = 600, WINDOW = 60000, GAP = 100, REST = 15 * 60000, FAILURES = 3;
  const CALLS_KEY = "scc_sleeper_calls_v1", REST_KEY = "scc_sleeper_rest_v1", TURN_KEY = "scc_sleeper_turn_v1";

  const addressOf = input => String(input?.url ?? input);
  const isSleeper = input => /^https:\/\/api\.sleeper\.(app|com)\//.test(addressOf(input));

  // now: milliseconds since 1970. wait: a pause of so many milliseconds. store: reads
  // and writes texts that outlive the page. online: false only when the device knows
  // that it has no connection.
  function create({ now, wait, store = { get: () => null, set() {} }, online = () => true }) {
    const saved = key => { try { return JSON.parse(store.get(key)); } catch (_) { return null; } };
    let calls = (saved(CALLS_KEY) || []).filter(time => Number.isFinite(time) && time <= now()).sort((a, b) => a - b);
    let failed = 0, next = 0, line = Promise.resolve(), waiting = new Set(), alarm = false;
    const booked = new Map();   // address -> background calls that were counted before they start

    const recent = () => {
      const from = now() - WINDOW;
      while (calls.length && calls[0] <= from) calls.shift();
      return calls.length;
    };

    // Until when the background rests, or 0. A time far ahead comes from a wrong clock.
    function restsUntil() {
      const until = Number(saved(REST_KEY)) || 0;
      return until > now() && until <= now() + REST ? until : 0;
    }

    function rest() {
      failed = 0;
      store.set(REST_KEY, String(now() + REST));
    }

    function resting() {
      const error = new Error("Reading from Sleeper rests");
      error.resting = true;
      return error;
    }

    // The next free time of all tabs. A tab only writes down what it takes and never
    // holds anything, so one that the phone puts to sleep cannot stop the others.
    async function slot() {
      const time = now(), shared = Number(saved(TURN_KEY)) || 0;
      // A time far ahead comes from a wrong clock.
      const at = Math.max(time, next, shared - time <= 50 * GAP ? shared : 0);
      next = at + GAP;
      store.set(TURN_KEY, String(next));
      if (at > time) await wait(at - time);
    }

    async function turn(address, go) {
      for (;;) {
        while (recent() >= LIMIT && !restsUntil()) await wait(Math.max(1, calls[calls.length - LIMIT] + WINDOW - now()));
        if (!restsUntil()) await slot();
        if (restsUntil()) throw resting();
        if (recent() < LIMIT) break;
      }
      calls.push(now());
      booked.set(address, (booked.get(address) || 0) + 1);
      go();
    }

    // read(address) when it is this call's turn. Throws an error with resting: true
    // during a rest, without asking Sleeper.
    async function background(address, read) {
      if (restsUntil()) throw resting();
      await new Promise((go, stop) => {
        line = line.then(() => turn(address, go)).catch(stop);
      });
      return read(address);
    }

    function answered(status) {
      if (status === 429 || status === 403) rest();
      else if (status >= 500) broke();
      else failed = 0;
    }

    function broke() {
      if (++failed >= FAILURES) rest();
    }

    // fetch, with an eye on the calls to Sleeper. Answers stay as they are.
    const watch = fetcher => function (input, init) {
      if (!isSleeper(input)) return fetcher(input, init);
      const address = addressOf(input), early = booked.get(address);
      if (early) early > 1 ? booked.set(address, early - 1) : booked.delete(address);
      else calls.push(now());
      const answer = fetcher(input, init);
      answer.then(response => answered(response.status), error => {
        if (error?.name !== "AbortError" && online()) broke();
      });
      return answer;
    };

    // Runs each function once when the rest is over.
    async function afterRest(run) {
      waiting.add(run);
      if (alarm) return;
      alarm = true;
      for (let until; (until = restsUntil());) await wait(until - now() + 1);
      alarm = false;
      const ready = [...waiting];
      waiting = new Set();
      for (const each of ready) each();
    }

    const keep = () => { recent(); store.set(CALLS_KEY, JSON.stringify(calls)); };
    return { background, watch, restsUntil, afterRest, recent, keep };
  }

  const api = { create, isSleeper, LIMIT, WINDOW, GAP, REST, FAILURES };
  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }

  // The real time, also where a preview moves the date.
  const pace = create({
    now: () => root.performance.timeOrigin + root.performance.now(),
    wait: time => new Promise(resolve => setTimeout(resolve, time)),
    store: {
      get: key => { try { return root.localStorage.getItem(key); } catch (_) { return null; } },
      set: (key, text) => { try { root.localStorage.setItem(key, text); } catch (_) { /* private mode: this page only */ } }
    },
    online: () => root.navigator.onLine !== false
  });
  root.fetch = pace.watch(root.fetch.bind(root));
  root.addEventListener("pagehide", pace.keep);

  // For the screen, or "" when nothing rests.
  pace.note = () => {
    const until = pace.restsUntil();
    return until ? `Sleeper is not answering as usual. Reading goes on at ${new Date(until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` : "";
  };
  root.SCCSleeperPace = pace;
})(typeof globalThis !== "undefined" ? globalThis : this);
