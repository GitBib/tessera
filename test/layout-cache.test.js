import assert from "node:assert/strict";
import { test } from "node:test";
import { cachedBoardAndSettings, cacheLayout } from "../js/layout-cache.js";

function fakeStorage() {
  const stored = new Map();
  globalThis.localStorage = {
    getItem: (key) => (stored.has(key) ? stored.get(key) : null),
    setItem: (key, value) => stored.set(key, String(value)),
    removeItem: (key) => stored.delete(key)
  };
  return stored;
}

test("cacheLayout stores what the first paint needs", () => {
  const stored = fakeStorage();
  const settings = { theme: "dark", tileSize: "l", clock: false };
  cacheLayout({ settings });
  cacheLayout({ board: { groups: [] } });
  assert.deepEqual(Object.fromEntries(stored), {
    "tessera-theme": "dark",
    "tessera-size": "l",
    "tessera-clock": "off",
    "tessera-settings": JSON.stringify(settings),
    "tessera-empty": "yes",
    "tessera-board": JSON.stringify({ groups: [] })
  });
  cacheLayout({ board: { groups: [{ links: [] }] } });
  assert.equal(stored.get("tessera-empty"), "no");
  assert.deepEqual(cachedBoardAndSettings(), { board: { groups: [{ links: [] }] }, settings });
  delete globalThis.localStorage;
});

test("the board copy is skipped when too large and ignored when unreadable", () => {
  const stored = fakeStorage();
  cacheLayout({ settings: { theme: "auto", tileSize: "m", clock: true } });
  cacheLayout({ board: { groups: [] } });
  cacheLayout({ board: { groups: [{ name: "x".repeat(2_000_001), links: [] }] } });
  assert.equal(stored.has("tessera-board"), false);
  assert.equal(cachedBoardAndSettings(), null);
  stored.set("tessera-board", "{broken");
  assert.equal(cachedBoardAndSettings(), null);
  delete globalThis.localStorage;
});
