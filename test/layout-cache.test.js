import assert from "node:assert/strict";
import { test } from "node:test";
import { cacheLayout } from "../js/layout-cache.js";

test("cacheLayout stores what the first paint needs", () => {
  const stored = new Map();
  globalThis.localStorage = { setItem: (key, value) => stored.set(key, value) };
  cacheLayout({ settings: { theme: "dark", tileSize: "l", clock: false } });
  cacheLayout({ board: { groups: [] } });
  assert.deepEqual(Object.fromEntries(stored), {
    "tessera-theme": "dark",
    "tessera-size": "l",
    "tessera-clock": "off",
    "tessera-empty": "yes"
  });
  cacheLayout({ board: { groups: [{ links: [] }] } });
  assert.equal(stored.get("tessera-empty"), "no");
  delete globalThis.localStorage;
});
