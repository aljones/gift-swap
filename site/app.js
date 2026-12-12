// Client-only gift exchange draw. Each person gives `k` gifts. Names
// separated by blank lines form groups; when two or more
// groups are given, nobody may give to or receive from someone in
// their own group. The draw finds k disjoint bijections (one per gift)
// from givers to recipients that skip same-group pairs, so every person
// gives exactly k distinct people and receives exactly k gifts. With a
// single group the only rule is: nobody draws themselves.
//
// Everyone is addressed by one index for the whole page: the people are
// the groups flattened in order, so person i is groups.flat()[i]. A
// draw is then an array indexed by giver holding the indexes of that
// giver's recipients, which keeps the assignments compact and keeps
// names out of the encoded output.
//
// There is no backend. A share link is this page's own URL with the
// whole exchange encoded in the `d` query parameter: base64url of a
// JSON object { t: title, k: gifts per person, g: the groups,
// a: recipient indexes per giver }. Including `a` is what puts the
// output in the link, so opening it replays that exact draw instead of
// re-rolling. The default names are not in this file either: a
// list arrives only through a `d` parameter someone chooses to use.
"use strict";

const form = document.getElementById("draw-form");
const titleInput = document.getElementById("title");
const namesInput = document.getElementById("names");
const giftsInput = document.getElementById("gifts");
const errorEl = document.getElementById("error");
const resultsEl = document.getElementById("results");
const listEl = document.getElementById("assignments");
const clearBtn = document.getElementById("clear");
const drawBtn = document.getElementById("draw");
const inputsEl = document.getElementById("inputs");
const printBtn = document.getElementById("print");
const shareBtn = document.getElementById("share");
const shareBox = document.getElementById("share-box");
const shareUrlInput = document.getElementById("share-url");
const shareMsg = document.getElementById("share-msg");
const titleHeading = document.getElementById("title-heading");
const introEl = document.getElementById("intro");
const mainEl = document.querySelector("main");

// The last successful draw: currentDraw[i] holds the person indexes
// giver i gives to, aligned with the flattened groups it was drawn
// from. It is null until a draw succeeds, which is what decides whether
// a share link carries output as well as input.
let currentDraw = null;
// The groups and count the shown draw was made from, kept as the
// serialized groups so staleness is a plain comparison.
let drawGroups = null;
let drawK = null;

// The title defaults to Christmas in the year the page was opened;
// a title from a link (or typed in) always wins over the default.
function defaultTitle() {
  return "Christmas " + new Date().getFullYear();
}

// ---------------------------------------------------------------- URL codec

function encodeState(state) {
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  let bin = "";
  for (const byte of bytes) bin += String.fromCharCode(byte);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Returns the decoded state, or null for a missing, hand-edited, or
// truncated token, which the page treats as "no link at all".
function decodeState(token) {
  if (!token) return null;
  try {
    const bin = atob(
      token.replace(/-/g, "+").replace(/_/g, "/") +
        "=".repeat((4 - (token.length % 4)) % 4)
    );
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const state = JSON.parse(new TextDecoder().decode(bytes));
    const groups = normalizeGroups(state && state.g);
    // The normalized groups replace the raw ones, so everything the
    // page later does with the link -- the textarea, the draw checks,
    // the staleness baseline -- sees exactly the names parseGroups()
    // will read back out of the textarea.
    return groups ? Object.assign({}, state, { g: groups }) : null;
  } catch {
    return null;
  }
}

// The link's groups as the page would have parsed them, or null if they
// are not a non-empty list of non-empty groups of names. Names are
// trimmed here because the textarea round-trip trims them: a link that
// arrived with "Ann " would otherwise hold two different people called
// Ann, one of them a self-gift the page refuses to draw. A name
// spanning lines is rejected outright -- it cannot survive the textarea,
// where a newline ends the name and a blank line ends the group.
function normalizeGroups(groups) {
  if (!Array.isArray(groups) || groups.length === 0) return null;
  const normalized = [];
  for (const group of groups) {
    if (!Array.isArray(group) || group.length === 0) return null;
    const names = [];
    for (const name of group) {
      const trimmed = typeof name === "string" ? name.trim() : "";
      if (!trimmed || /[\r\n]/.test(trimmed)) return null;
      names.push(trimmed);
    }
    normalized.push(names);
  }
  return normalized;
}

// The current inputs, with the drawn assignments when `withDraw` is set.
function currentState(withDraw) {
  const state = {
    t: titleInput.value.trim(),
    k: Number(giftsInput.value),
    g: parseGroups(),
  };
  if (withDraw) state.a = currentDraw;
  return state;
}

// ----------------------------------------------------------------- the draw

function shuffle(arr) {
  const rnd = crypto.getRandomValues(new Uint32Array(arr.length));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rnd[i] % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function dropDraw() {
  currentDraw = null;
  drawGroups = null;
  drawK = null;
}

// The controls that only make sense while no draw is showing (Draw, and
// the title/count/names inputs) and while one is showing (Clear results,
// Print). A draw replaces the form rather than sitting under it, so the
// only way back to a new draw is Clear results.
function setDrawShowing(showing) {
  inputsEl.hidden = showing;
  introEl.hidden = showing;
  drawBtn.hidden = showing;
  clearBtn.hidden = !showing;
  printBtn.hidden = !showing;
  resultsEl.hidden = !showing;
  // The heading stays at the top of the page; the class reveals it by
  // dropping the clip. With the inputs and the intro hidden, it lands
  // directly above the results.
  mainEl.classList.toggle("drawing", showing);
}

function fail(message) {
  errorEl.textContent = message;
  errorEl.hidden = false;
  setDrawShowing(false);
  dropDraw();
}

// One randomized attempt at a bijection (a permutation of everyone)
// that respects the group rule and avoids pairs already used by an
// earlier gift. Returns the giver -> recipient index map, or null if
// this attempt got stuck; the caller retries.
function tryBijection(people, groupOf, used, grouped) {
  const pool = shuffle([...people]);
  const assign = new Map();
  for (const giver of shuffle([...people])) {
    const idx = pool.findIndex(
      (r) =>
        r !== giver &&
        (!grouped || groupOf[r] !== groupOf[giver]) &&
        !used[giver].has(r)
    );
    if (idx === -1) return null;
    const [recipient] = pool.splice(idx, 1);
    assign.set(giver, recipient);
  }
  for (const [giver, recipient] of assign) used[giver].add(recipient);
  return assign;
}

// The textarea text as groups of names: a blank line between names
// starts a new group. This is the page's only reading of the names, and
// the same shape a link carries.
function parseGroups() {
  return namesInput.value
    .split(/\n[ \t]*\n/)
    .map((block) => block.split("\n").map((s) => s.trim()).filter(Boolean))
    .filter((g) => g.length > 0);
}

// The inverse, used when a link's groups fill the textarea.
function groupsToText(groups) {
  return groups.map((group) => group.join("\n")).join("\n\n");
}

// Which group each flattened person belongs to.
function groupIndexes(groups) {
  const groupOf = [];
  groups.forEach((group, gi) => group.forEach(() => groupOf.push(gi)));
  return groupOf;
}

function showDraw(people, draw) {
  listEl.replaceChildren(
    ...people.map((name, i) => {
      const li = document.createElement("li");
      const giver = document.createElement("span");
      giver.className = "giver";
      giver.textContent = name;
      li.appendChild(giver);
      li.append(" gives to " + draw[i].map((r) => people[r]).join(", "));
      return li;
    })
  );
  setDrawShowing(true);
}

// Whether the shown draw still belongs to the current inputs. Editing
// the names or the count after a draw makes it stale, so a link built
// then must carry input only rather than claim the old draw.
function drawIsCurrent() {
  return (
    currentDraw !== null &&
    JSON.stringify(parseGroups()) === drawGroups &&
    Number(giftsInput.value) === drawK
  );
}

// Editing the names or the count after a draw leaves the shown results
// describing people who are no longer in the list, so the draw and any
// link built from it are dropped until the next Draw.
function dropStaleDraw() {
  if (!currentDraw || drawIsCurrent()) return;
  dropDraw();
  setDrawShowing(false);
  shareBox.hidden = true;
}

function draw() {
  const groups = parseGroups();
  // A single block (or none) means no grouping, even if the textarea
  // has stray blank lines around it.
  const grouped = groups.length > 1;
  const people = groups.flat();
  const uniq = new Set(people.map((s) => s.toLowerCase()));
  const k = Number(giftsInput.value);
  const largest = groups.length ? Math.max(...groups.map((g) => g.length)) : 0;
  // With groups, each gift is a bijection with no same-group pair.
  // Two necessary conditions are checked up front: no group may hold
  // more than half the pool (its members would run out of outside
  // recipients), and the gift count may not exceed the number of
  // people outside the largest group. Some combinations that pass
  // both can still be unsatisfiable; the retry loop reports those.
  const maxK = grouped ? people.length - largest : people.length - 1;

  if (people.length < 2) return fail("Add at least two names, one per line.");
  if (uniq.size !== people.length) return fail("Names must be unique.");
  if (!Number.isInteger(k) || k < 1) return fail("Gifts per person must be a whole number of 1 or more.");
  if (grouped && largest * 2 > people.length) {
    return fail("One group has more people than all other groups combined, so its members cannot all give outside their group.");
  }
  if (k > maxK) {
    return fail(
      grouped
        ? "With these groups, gifts per person must be at most " + maxK + "."
        : "Gifts per person must be fewer than the number of people."
    );
  }

  const groupOf = groupIndexes(groups);
  const indexes = people.map((_, i) => i);
  const used = people.map(() => new Set());
  const assignments = people.map(() => []);
  for (let d = 0; d < k; d++) {
    let assign = null;
    for (let attempt = 0; attempt < 2000 && !assign; attempt++) {
      assign = tryBijection(indexes, groupOf, used, grouped);
    }
    if (!assign) return fail("The draw could not find a valid combination. Try fewer gifts per person.");
    for (const [giver, recipient] of assign) assignments[giver].push(recipient);
  }

  errorEl.hidden = true;
  currentDraw = assignments;
  drawGroups = JSON.stringify(groups);
  drawK = k;
  showDraw(people, assignments);
}

// The assignments a link carries, checked against the groups rather
// than trusted: every row must hold k distinct indexes of other
// people, no row may cross a group, and everyone must appear exactly k
// times as a recipient. Anything else is not a draw this page would
// have made, so it is dropped and the link's names load without
// results, ready to draw fresh.
function importDraw(state, groups) {
  const people = groups.flat();
  const k = Number(state.k);
  if (!Number.isInteger(k) || k < 1) return null;
  if (!Array.isArray(state.a) || state.a.length !== people.length) return null;
  if (new Set(people.map((s) => s.toLowerCase())).size !== people.length) {
    return null;
  }
  const grouped = groups.length > 1;
  const groupOf = groupIndexes(groups);
  const received = people.map(() => 0);
  for (let giver = 0; giver < people.length; giver++) {
    const row = state.a[giver];
    if (!Array.isArray(row) || row.length !== k) return null;
    if (new Set(row).size !== k) return null;
    for (const r of row) {
      if (!Number.isInteger(r) || r < 0 || r >= people.length) return null;
      if (r === giver) return null;
      if (grouped && groupOf[r] === groupOf[giver]) return null;
      received[r]++;
    }
  }
  if (received.some((count) => count !== k)) return null;
  return { people: people, assignments: state.a };
}

// ------------------------------------------------------------------ wiring

function applyTitle() {
  const title = titleInput.value.trim() || defaultTitle();
  titleHeading.textContent = title;
  document.title = title + " · Gift Swap";
}

function loadFromUrl() {
  const state = decodeState(new URLSearchParams(location.search).get("d"));
  if (!state) {
    titleInput.value = defaultTitle();
    applyTitle();
    return;
  }
  titleInput.value =
    typeof state.t === "string" && state.t.trim() ? state.t.trim() : defaultTitle();
  namesInput.value = groupsToText(state.g);
  const k = Number(state.k);
  if (Number.isInteger(k) && k >= 1) giftsInput.value = String(k);
  applyTitle();

  const imported = importDraw(state, state.g);
  if (!imported) return;
  currentDraw = imported.assignments;
  drawGroups = JSON.stringify(state.g);
  drawK = k;
  errorEl.hidden = true;
  showDraw(imported.people, imported.assignments);
  shareUrlInput.value = location.href;
  shareMsg.textContent = "This link holds the names and the draw above.";
  shareBox.hidden = false;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  applyTitle();
  // A new draw invalidates any link shown, so hide it; the draw itself
  // is what re-enables sharing.
  shareBox.hidden = true;
  draw();
});

titleInput.addEventListener("input", applyTitle);
namesInput.addEventListener("input", dropStaleDraw);
giftsInput.addEventListener("input", dropStaleDraw);

shareBtn.addEventListener("click", async () => {
  const withDraw = drawIsCurrent();
  history.replaceState(null, "", "?d=" + encodeState(currentState(withDraw)));
  shareUrlInput.value = location.href;
  shareMsg.textContent = withDraw
    ? "Copied. Anyone with this link sees these names and this draw."
    : "Copied. Anyone with this link gets these names and draws their own.";
  shareBox.hidden = false;
  try {
    await navigator.clipboard.writeText(location.href);
  } catch {
    // Clipboard blocked (no permission or insecure context): the field
    // below is selected, so the link copies by hand.
  }
  shareUrlInput.select();
});

// Clearing the results drops the draw outright rather than hiding it,
// so a link built afterwards carries the names and settings only and
// its recipient draws their own.
clearBtn.addEventListener("click", () => {
  dropDraw();
  setDrawShowing(false);
  shareBox.hidden = true;
});

printBtn.addEventListener("click", () => window.print());

loadFromUrl();
