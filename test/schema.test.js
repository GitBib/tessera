import assert from "node:assert/strict";
import { test } from "node:test";
import {
  exportData,
  ImportError,
  loadStoredBoard,
  normalizeSettings,
  parseImport,
  safeIcon,
  safeUrl,
  urlFromInput
} from "../js/schema.js";

const legacy = {
  groups: [
    {
      name: "Media",
      links: [
        { name: "Library", url: "https://media.example.net/", description: "Films", icon: "icons/jellyfin.png" },
        { name: "Bad", url: "javascript:alert(1)", description: "", icon: "" },
        { name: "Box", url: "http://192.0.2.10:8080/", description: "", icon: "" }
      ]
    },
    { name: "Empty", links: [] }
  ]
};

test("safeUrl accepts only http and https", () => {
  assert.equal(safeUrl("https://example.com"), "https://example.com/");
  assert.equal(safeUrl("http://192.0.2.1:8090/x?y=1"), "http://192.0.2.1:8090/x?y=1");
  for (const bad of ["javascript:alert(1)", "data:text/html,hi", "file:///etc/passwd", "ftp://example.com", "about:blank", "//example.com", "", null, 42]) {
    assert.equal(safeUrl(bad), null, String(bad));
  }
});

test("urlFromInput adds https to bare hosts and rejects other schemes", () => {
  assert.equal(urlFromInput("example.com/path"), "https://example.com/path");
  assert.equal(urlFromInput("  http://example.com "), "http://example.com/");
  assert.equal(urlFromInput("javascript:alert(1)"), null);
  assert.equal(urlFromInput("data:text/html,hi"), null);
  assert.equal(urlFromInput("mailto:someone@example.org"), null);
  assert.equal(urlFromInput(""), null);
});

test("urlFromInput accepts bare host:port addresses", () => {
  assert.equal(urlFromInput("localhost:3000"), "https://localhost:3000/");
  assert.equal(urlFromInput("nas.lan:5000/web"), "https://nas.lan:5000/web");
  assert.equal(urlFromInput("example.org:8443"), "https://example.org:8443/");
});

test("safeUrl rejects addresses that grow past the limit when encoded", () => {
  const raw = `https://example.org/${"é".repeat(1100)}`;
  assert.ok(raw.length <= 2048);
  assert.equal(safeUrl(raw), null);
});

test("safeIcon allows bundled icons, http(s) and image data URLs only", () => {
  assert.equal(safeIcon("icons/sonarr.png"), "icons/sonarr.png");
  assert.equal(safeIcon("icons/not-bundled.png"), "");
  assert.equal(safeIcon("icons/../manifest.json"), "");
  assert.equal(safeIcon("https://example.com/a.png"), "https://example.com/a.png");
  assert.equal(safeIcon("data:image/png;base64,iVBORw0KGgo="), "data:image/png;base64,iVBORw0KGgo=");
  assert.equal(safeIcon("data:text/html;base64,PHNjcmlwdD4="), "");
  assert.equal(safeIcon("data:image/png;base64,<script>"), "");
  assert.equal(safeIcon("javascript:alert(1)"), "");
  assert.equal(safeIcon(`data:image/png;base64,${"A".repeat(300000)}`), "");
});

test("parseImport accepts the legacy groups/links format and drops unsafe links", () => {
  const { board, settings, stats } = parseImport(JSON.stringify(legacy));
  assert.equal(settings, null);
  assert.deepEqual(stats, { groups: 2, links: 2, skipped: 1 });
  const [media] = board.groups;
  assert.equal(media.name, "Media");
  assert.deepEqual(
    media.links.map((link) => [link.name, link.url, link.icon]),
    [
      ["Library", "https://media.example.net/", "icons/jellyfin.png"],
      ["Box", "http://192.0.2.10:8080/", ""]
    ]
  );
  assert.ok(media.links.every((link) => typeof link.id === "string" && link.id.length > 0));
});

test("parseImport round-trips an export with settings", () => {
  const { board } = parseImport(JSON.stringify(legacy));
  const settings = {
    theme: "dark",
    tileSize: "l",
    openIn: "new",
    clock: false,
    topSites: true,
    topSitesCount: 5,
    topSitesOpenIn: "new",
    topSitesPrivate: false,
    topSitesHidden: [],
    privacy: true
  };
  board.groups[0].private = true;
  const exported = exportData(board, { ...settings, topSitesHidden: ["https://secret.example.net/"] });
  assert.equal(exported.app, "tessera");
  assert.equal(exported.version, 1);
  assert.ok(!("id" in exported.groups[0]));
  assert.ok(!("topSitesHidden" in exported.settings));
  assert.equal(exported.groups[0].private, true);
  const again = parseImport(JSON.stringify(exported));
  assert.deepEqual(again.settings, settings);
  assert.equal(again.board.groups[0].private, true);
  assert.equal(again.board.groups[1].private, false);
  assert.deepEqual(
    again.board.groups.map((group) => group.links.map((link) => link.url)),
    board.groups.map((group) => group.links.map((link) => link.url))
  );
});

test("parseImport rejects malformed files with a readable error", () => {
  assert.throws(() => parseImport("{not json"), ImportError);
  assert.throws(() => parseImport(JSON.stringify({ links: [] })), ImportError);
  assert.throws(() => parseImport("null"), ImportError);
});

test("normalizeSettings ignores unknown values", () => {
  const garbage = {
    theme: "neon",
    tileSize: "xl",
    openIn: "popup",
    clock: "yes",
    topSites: 1,
    topSitesCount: 99,
    topSitesOpenIn: "window",
    topSitesPrivate: "no",
    topSitesHidden: "all",
    privacy: "on"
  };
  assert.deepEqual(normalizeSettings(garbage), {
    theme: "auto",
    tileSize: "m",
    openIn: "same",
    clock: true,
    topSites: false,
    topSitesCount: 8,
    topSitesOpenIn: "same",
    topSitesPrivate: true,
    topSitesHidden: [],
    privacy: false
  });
  assert.equal(normalizeSettings({ topSitesCount: 1.5 }).topSitesCount, 8);
  assert.equal(normalizeSettings({ topSitesCount: 16 }).topSitesCount, 16);
});

test("normalizeSettings keeps only safe, unique hidden site addresses", () => {
  const hidden = ["https://a.example.net/", "javascript:alert(1)", "https://a.example.net/", 42, "http://b.example.net/"];
  assert.deepEqual(normalizeSettings({ topSitesHidden: hidden }).topSitesHidden, ["https://a.example.net/", "http://b.example.net/"]);
});

test("loadStoredBoard keeps ids and survives garbage", () => {
  const stored = { groups: [{ id: "g1", name: "A", links: [{ id: "l1", name: "x", url: "https://example.org/" }] }], rev: "r" };
  const board = loadStoredBoard(stored);
  assert.equal(board.groups[0].id, "g1");
  assert.equal(board.groups[0].links[0].id, "l1");
  assert.deepEqual(loadStoredBoard(undefined), { groups: [] });
  assert.deepEqual(loadStoredBoard("oops"), { groups: [] });
});
