"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { create, isSleeper, LIMIT, WINDOW, REST } = require("./sleeper_pace.js");

const URL_ = "https://api.sleeper.app/v1/league/1";

// A clock that stands still until nothing else is going on, then goes to the next pause.
function setup({ answer = () => 200, online, store = new Map(), time = 1e12 } = {}) {
  const sleepers = [], sent = [];
  const pace = create({ now: () => time, wait: ms => new Promise(wake => sleepers.push({ at: time + ms, wake })),
    store: { get: key => store.get(key) ?? null, set: (key, text) => store.set(key, text) }, online });
  const fetcher = pace.watch(async input => {
    sent.push(time);
    const status = answer(sent.length, input);
    if (status instanceof Error) throw status;
    return { status };
  });
  async function until(stop) {
    for (let done = false; !done;) {
      for (let i = 0; i < 20; i++) await null;
      done = stop?.() || !sleepers.length;
      if (done) break;
      sleepers.sort((a, b) => a.at - b.at);
      time = Math.max(time, sleepers[0].at);
      sleepers.shift().wake();
    }
  }
  const read = address => pace.background(address, fetcher);
  return { pace, fetcher, read, sent, store, until, clock: () => time, go: ms => { time += ms; } };
}
const most = sent => Math.max(...sent.map((from, i) => sent.slice(i).filter(time => time < from + WINDOW).length));

test("reading in the background never goes over the limit in any 60 seconds", async () => {
  const { read, sent, until } = setup();
  const all = Promise.all(Array.from({ length: 1500 }, (_, i) => read(`${URL_}/${i}`)));
  await until();
  await all;
  assert.equal(sent.length, 1500);
  assert.ok(most(sent) <= LIMIT, `${most(sent)} in 60 seconds`);
  assert.ok(sent.at(-1) - sent[0] <= 3 * WINDOW, "and is no slower than it must be");
});

test("two tabs share the ten calls a second, and a tab that is put to sleep holds nobody up", async () => {
  const store = new Map(), sleepers = [], sent = [];
  let time = 1e12, asleep = false;
  const tab = name => {
    const pace = create({ now: () => time, wait: ms => new Promise(wake => sleepers.push({ at: time + ms, name, wake })),
      store: { get: key => store.get(key) ?? null, set: (key, text) => store.set(key, text) } });
    const fetcher = pace.watch(async () => { sent.push({ name, time }); return { status: 200 }; });
    return count => Array.from({ length: count }, () => void pace.background(URL_, fetcher));
  };
  const run = async until => {
    for (;;) {
      for (let i = 0; i < 20; i++) await null;
      const ready = sleepers.filter(one => !(asleep && one.name === "a")).sort((a, b) => a.at - b.at)[0];
      if (!ready || ready.at > until) return;
      time = Math.max(time, ready.at);
      sleepers.splice(sleepers.indexOf(ready), 1);
      ready.wake();
    }
  };
  const start = time;
  tab("a")(300);
  tab("b")(300);
  await run(start + 10000);
  const first = sent.slice();
  assert.ok(first.length >= 99 && first.length <= 102, String(first.length));
  for (const name of ["a", "b"]) assert.ok(first.filter(call => call.name === name).length > 40, name);
  asleep = true;
  await run(start + 20000);
  const second = sent.slice(first.length);
  assert.ok(second.length >= 97 && second.every(call => call.name === "b"), String(second.length));
});

test("without any storage the pace of this page still holds", async () => {
  const sleepers = [], sent = [];
  let time = 1e12;
  const pace = create({ now: () => time, wait: ms => new Promise(wake => sleepers.push({ at: time + ms, wake })) });
  const all = Promise.all(Array.from({ length: 50 }, () => pace.background(URL_, async () => { sent.push(time); })));
  for (let going = true; going;) {
    for (let i = 0; i < 20; i++) await null;
    const ready = sleepers.shift();
    if ((going = Boolean(ready))) { time = Math.max(time, ready.at); ready.wake(); }
  }
  await all;
  assert.ok(sent.slice(1).every((at, i) => at - sent[i] >= 100));
});

test("what the page needs on screen is counted and never waits; the background makes room for it", async () => {
  const { pace, fetcher, read, sent, until, clock } = setup(), start = clock();
  for (let i = 0; i < 550; i++) void fetcher(URL_);
  assert.equal(pace.recent(), 550);
  assert.ok(sent.every(time => time === start));
  const all = Promise.all(Array.from({ length: 100 }, () => read(URL_)));
  await until();
  await all;
  assert.equal(sent.length, 650);
  assert.equal(sent.filter(time => time < start + WINDOW).length, LIMIT);
  assert.ok(most(sent) <= LIMIT);
  // Even over the limit a tap gets its answer at once.
  for (let i = 0; i < 700; i++) void fetcher(URL_);
  assert.equal(sent.at(-1), clock());
  assert.equal(pace.recent() >= 700, true);
});

test("only calls to Sleeper count, whatever form the address has", async () => {
  const { pace, fetcher } = setup();
  await fetcher("player_market_values.json");
  await fetcher("https://sleepercdn.com/avatars/1");
  await fetcher("https://example.com/?next=https://api.sleeper.app/v1");
  assert.equal(pace.recent(), 0);
  await fetcher(new URL("https://api.sleeper.com/schedule/nfl/regular/2026"));
  await fetcher({ url: URL_ });
  assert.equal(pace.recent(), 2);
  assert.equal(isSleeper("https://api.sleeper.app.example.com/"), false);
});

for (const status of [429, 403]) test(`after ${status} the background rests for 15 minutes, also after a reload, and then goes on`, async () => {
  const store = new Map(), first = setup({ store, answer: n => n === 3 ? status : 200 });
  const results = Promise.allSettled(Array.from({ length: 10 }, () => first.read(URL_)));
  await first.until();
  const all = await results;
  assert.equal(first.sent.length, 3);
  assert.equal(all.filter(one => one.reason?.resting).length, 7);
  assert.equal(first.pace.restsUntil(), first.sent[2] + REST);
  // Another visit during the rest.
  const again = setup({ store, time: first.clock() });
  await assert.rejects(again.read(URL_), error => error.resting === true);
  assert.equal(again.sent.length, 0);
  assert.equal((await again.fetcher(URL_)).status, 200);
  let resumed = 0;
  const resume = () => { resumed++; };
  void again.pace.afterRest(resume);
  void again.pace.afterRest(resume);
  await again.until();
  assert.equal(resumed, 1);
  assert.equal(again.pace.restsUntil(), 0);
  await again.read(URL_);
  assert.equal(again.sent.length, 2);
});

test("three failures in a row count as a refusal; an answer in between, a cancelled call or no connection do not", async () => {
  const lost = () => new TypeError("Failed to fetch"), cancelled = Object.assign(new Error(), { name: "AbortError" });
  const run = async (answers, online) => {
    const { pace, fetcher } = setup({ answer: n => answers[n - 1], online });
    for (const _ of answers) await fetcher(URL_).catch(() => {});
    return pace.restsUntil() > 0;
  };
  assert.equal(await run([lost(), 503, lost()]), true);
  assert.equal(await run([lost(), lost(), 200, lost(), lost()]), false);
  assert.equal(await run([500, 500, 404, 500]), false);
  assert.equal(await run([cancelled, cancelled, cancelled]), false);
  assert.equal(await run([lost(), lost(), lost()], () => false), false);
});

test("calls of the page before a reload still count; damaged or impossible entries do not matter", async () => {
  const store = new Map(), first = setup({ store });
  for (let i = 0; i < 40; i++) void first.fetcher(URL_);
  first.pace.keep();
  const second = setup({ store });
  assert.equal(second.pace.recent(), 40);
  second.go(WINDOW);
  assert.equal(second.pace.recent(), 0);
  const broken = setup({ store: new Map([["scc_sleeper_calls_v1", "[1,"], ["scc_sleeper_rest_v1", String(9e15)]]) });
  assert.equal(broken.pace.recent(), 0);
  assert.equal(broken.pace.restsUntil(), 0);
});

test("the page loads the pace before everything that calls Sleeper", () => {
  const html = require("node:fs").readFileSync(require("node:path").join(__dirname, "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script src="([\w./-]+\.js)"/g)].map(match => match[1]);
  const callers = scripts.filter(file => /\bfetch\(|getData\(/.test(require("node:fs").readFileSync(require("node:path").join(__dirname, file), "utf8")));
  assert.ok(callers.length > 3);
  for (const file of callers.filter(file => file !== "sleeper_pace.js")) assert.ok(scripts.indexOf("sleeper_pace.js") < scripts.indexOf(file), file);
});
