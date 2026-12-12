// Group-rule smoke test: load app.js with a synthetic ?d= token, draw,
// and assert the invariants the page promises. The token is synthetic
// (invented names only) so this file is safe to publish.
import assert from "node:assert/strict";
import test from "node:test";

import { loadApp } from "./dom-stub.mjs";

// base64url of {"k":1,"g":[["Ann","Bo","Cy"],["Dee","Eve"],["Fay"]]}
const token =
  "eyJrIjoxLCJnIjpbWyJBbm4iLCJCbyIsIkN5Il0sWyJEZWUiLCJFdmUiXSxbIkZheSJdXX0";
const people = ["Ann", "Bo", "Cy", "Dee", "Eve", "Fay"];
const groupOf = { Ann: 0, Bo: 0, Cy: 0, Dee: 1, Eve: 1, Fay: 2 };

function parseRows(rows) {
  const pairs = [];
  for (const row of rows) {
    const m = row.match(/^([A-Za-z]+) gives to (.+)$/);
    assert.ok(m, `unparsable result row: ${row}`);
    for (const r of m[2].split(", ")) pairs.push([m[1], r]);
  }
  return pairs;
}

function checkDraw(pairs, k) {
  const gives = new Map();
  const receives = new Map();
  for (const [giver, recipient] of pairs) {
    assert.notEqual(giver, recipient, "nobody draws themself");
    assert.notEqual(
      groupOf[giver],
      groupOf[recipient],
      `same-group pair: ${giver} -> ${recipient}`
    );
    const g = gives.get(giver) ?? new Set();
    assert.ok(!g.has(recipient), `${giver} gives to ${recipient} twice`);
    g.add(recipient);
    gives.set(giver, g);
    receives.set(recipient, (receives.get(recipient) ?? 0) + 1);
  }
  for (const p of people) {
    assert.equal(gives.get(p)?.size, k, `${p} gives ${k} gifts`);
    assert.equal(receives.get(p), k, `${p} receives ${k} gifts`);
  }
}

test("a drawn exchange honours the group rule", () => {
  const { els, handlers, renderedRows } = loadApp({ search: "?d=" + token });
  assert.equal(els.names.value, "Ann\nBo\nCy\n\nDee\nEve\n\nFay");

  handlers["draw-form"].submit({ preventDefault() {} });
  assert.equal(els.error.hidden, true, `draw failed: ${els.error.textContent}`);
  checkDraw(parseRows(renderedRows()), 1);
});

test("k=2 with the same groups is feasible and valid", () => {
  const { els, handlers, renderedRows } = loadApp();
  els.names.value = "Ann\nBo\nCy\n\nDee\nEve\n\nFay";
  els.gifts.value = "2";
  handlers["draw-form"].submit({ preventDefault() {} });
  assert.equal(els.error.hidden, true, `draw failed: ${els.error.textContent}`);
  checkDraw(parseRows(renderedRows()), 2);
});

test("a group larger than all others combined is refused", () => {
  const { els, handlers } = loadApp();
  els.names.value = "Ann\nBo\nCy\nDee\n\nEve\n\nFay";
  els.gifts.value = "1";
  handlers["draw-form"].submit({ preventDefault() {} });
  assert.equal(els.error.hidden, false, "expected the draw to be refused");
});

test("a token that does not decode opens the page empty", () => {
  const { els } = loadApp({ search: "?d=not-a-token" });
  assert.equal(els.names.value, "");
});

test("a link replays its own draw instead of re-rolling", () => {
  const { els, handlers, renderedRows } = loadApp();
  els.names.value = "Ann\nBo\nCy\n\nDee\nEve\n\nFay";
  els.gifts.value = "1";
  handlers["draw-form"].submit({ preventDefault() {} });
  const first = parseRows(renderedRows());
  checkDraw(first, 1);
  // Re-importing the same assignments must render them unchanged.
  const state = { t: "T", k: 1, g: [["Ann","Bo","Cy"],["Dee","Eve"],["Fay"]],
    a: first.reduce((a, [g, r]) => (a[people.indexOf(g)].push(people.indexOf(r)), a),
        people.map(() => [])) };
  const bin = Buffer.from(JSON.stringify(state)).toString("binary");
  const tok = Buffer.from(bin, "binary").toString("base64url");
  const again = loadApp({ search: "?d=" + tok });
  assert.deepEqual(parseRows(again.renderedRows()), first);
});
