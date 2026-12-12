import { readFileSync } from "node:fs";

// A minimal DOM stub sufficient to load site/app.js in Node without a
// browser. app.js touches a small, fixed surface of the DOM: a set of
// elements by id, createElement for <li>/<span>, and a few globals.
// Everything else the page uses (URLSearchParams, TextEncoder,
// crypto.getRandomValues, atob) comes from Node itself.

export function loadApp({ search = "", href = "https://example.test/gift-swap/" } = {}) {
  const els = {};
  const handlers = {};
  const mk = (id) => (els[id] = {
    id,
    value: "",
    hidden: false,
    textContent: "",
    className: "",
    items: [],
    addEventListener(type, fn) { (handlers[id] ??= {})[type] = fn; },
    replaceChildren(...kids) { this.items = kids; },
    select() {},
    classList: { toggle() {} },
  });

  const document = {
    title: "",
    getElementById: (id) => els[id] ?? mk(id),
    querySelector: () => mk("main"),
    createElement() {
      return {
        children: [],
        textContent: "",
        className: "",
        appendChild(c) { this.children.push(c); },
        append(t) { this.text = (this.text ?? "") + t; },
      };
    },
  };

  const source = readFileSync(new URL("../site/app.js", import.meta.url), "utf8");
  const run = new Function(
    "document", "location", "history", "navigator", "window", "atob",
    source
  );
  run(
    document,
    { search, href },
    { replaceState() {} },
    { clipboard: { writeText: async () => {} } },
    { print() {} },
    (s) => Buffer.from(s, "base64").toString("binary")
  );

  // The rendered rows of the results list, as "Giver gives to A, B".
  const renderedRows = () =>
    els.assignments.items.map(
      (li) => (li.children[0]?.textContent ?? "") + (li.text ?? "")
    );

  return { els, handlers, document, renderedRows };
}
