"use strict";

// The locked part (CHOPPED.4) inside Rivals and Players: for the owner's username only, and
// opened with a code. The username hides it, the code protects it. This device keeps the key,
// not the code, until "Lock again". Loads before chopped_players_view.js, which calls it.

const CHOPPED_KEY = "scc.choppedKey";
const choppedLock = {file:undefined, numbers:null, typed:"", says:"", busy:false};
const choppedOwner = () => String(loadedUsername || "").trim().toLowerCase() === "nytman";
const choppedStored = {
  get() { try { return localStorage.getItem(CHOPPED_KEY); } catch { return null; } },
  set(key) { try { key ? localStorage.setItem(CHOPPED_KEY,key) : localStorage.removeItem(CHOPPED_KEY); } catch { /* asked for again next time */ } }
};

// Reads the sealed file once, and opens it with this device's key.
async function loadChoppedLock() {
  if (choppedLock.file !== undefined) return;
  choppedLock.file = null;
  try {
    const answer = await fetch("chopped_locked.json",{cache:"no-cache"});
    if (!answer.ok) return;
    const file = await answer.json(), key = choppedStored.get();
    if (key) {
      choppedLock.numbers = await globalThis.SCCChoppedLock.openWith(file,key);
      // Sealed with another code since.
      if (!choppedLock.numbers) choppedStored.set(null);
    }
    choppedLock.file = file;
    drawChopped();
  } catch { choppedLock.file = undefined; }
}

async function openChoppedLock() {
  const lock = choppedLock;
  if (lock.busy || !lock.typed.trim()) return;
  Object.assign(lock,{busy:true,says:"Checking…"});
  drawChopped();
  const opened = await globalThis.SCCChoppedLock.open(lock.file,lock.typed).catch(() => null);
  Object.assign(lock,{busy:false,says:opened ? "" : "That is not the code.",typed:opened ? "" : lock.typed,numbers:opened?.value ?? null});
  if (opened) choppedStored.set(opened.key);
  drawChopped();
}

// Nothing without the owner's username, the numbers and the league's bids.
function choppedForecast(row, entry, found, {teams,offers}) {
  if (!choppedOwner()) return null;
  void loadChoppedLock();
  const {numbers} = choppedLock, {week} = found;
  if (!numbers || entry.status !== "ready") return null;
  const {budget} = row, list = offers.map(offer => ({id:offer.id,price:offer.low / budget,add:offer.add}));
  const all = teams.map(({id,team}) => {
    const left = globalThis.SCCChopped.left(entry.played,id,{budget,last:week}), most = Array(week).fill(0);
    for (const auction of entry.played.auctions) if (auction.week < week) most[auction.week] = Math.max(most[auction.week],auction.bids.find(bid => bid.team === id)?.amount ?? 0);
    return {id,points:found.rows.find(row => row.id === id).points,money:Math.max(0,row.leftOf(team)) / budget,past:Array.from({length:Math.max(0,week - 2)},(_,i) => ({most:most[i + 2] / budget,money:left[i] / budget}))};
  });
  const result = globalThis.SCCChoppedForecast.week(numbers,all,list,week);
  return result && {of:id => result.get(id),names:offer => globalThis.SCCChoppedForecast.names(numbers,result,list.find(one => one.id === offer.id),4).filter(id => id !== Number(row.mine.roster_id)).slice(0,3)};
}

// "Real bid: 85% likely. Highest about $180, usually under $330." Usually is 4 of 5 times in
// the study, and was 7 of 10 in the owner's leagues.
function choppedForecastWords(row, {chance,high,most}) {
  const step = row.budget / 100, near = share => choppedMoney(Math.round(Math.round(share * row.budget / step) * step)), likely = Math.min(95,Math.round(chance * 20) * 5);
  if (!chance) return "No money for a real bid.";
  return `Real bid: ${likely < 5 ? "under 5" : likely}% likely. Highest about ${near(high)}, usually under ${near(Math.max(most,high + .01))}.`;
}

// The box for the code, or the way to lock again.
function drawChoppedLock(host, week) {
  const lock = choppedLock;
  if (!choppedOwner() || !lock.file) return;
  if (lock.numbers) {
    append(host,"p",week < globalThis.SCCChoppedForecast.FIRST ? "Unlocked. Starts in week 4." : `Unlocked. A real bid is ${Math.round(100 * globalThis.SCCChoppedForecast.REAL)}% of the budget or more. Most likely spenders come first.`,"partner-note chopped-small");
    return tradeButton(host,"Lock again","chopped-lock","rankings-more",() => { Object.assign(lock,{numbers:null,typed:"",says:""}); choppedStored.set(null); drawChopped(); });
  }
  const form = append(host,"form","","chopped-lock"), label = append(form,"label","Locked. Code"), input = append(label,"input"), button = append(form,"button",lock.busy ? "Checking…" : "Open");
  Object.assign(input,{type:"password",autocomplete:"off",autocapitalize:"none",spellcheck:false,value:lock.typed});
  input.dataset.focus = "chopped-code";
  button.type = "submit";
  button.dataset.focus = "chopped-open";
  button.setAttribute("aria-disabled",String(lock.busy));
  input.addEventListener("input",() => { lock.typed = input.value; });
  form.addEventListener("submit",event => { event.preventDefault(); void openChoppedLock(); });
  const says = append(form,"p",lock.says,"partner-note");
  says.setAttribute("role","status");
}
