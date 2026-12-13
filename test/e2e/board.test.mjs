import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { demo, demoTopSites, launch, openBoard, serve } from "../../scripts/harness.mjs";

let server;
let browser;
const errors = [];

before(async () => {
  server = await serve();
  browser = await launch();
});

after(async () => {
  await browser?.close();
  server?.close();
  assert.deepEqual(errors, []);
});

const legacy = {
  groups: [
    {
      name: "Media",
      links: [
        { name: "Shows", url: "https://shows.example.net/", description: "Series", icon: "icons/sonarr.png" },
        { name: "Box", url: "http://192.0.2.10:8090/", description: "", icon: "" },
        { name: "Evil", url: "javascript:alert(1)", description: "", icon: "" }
      ]
    },
    { name: "Tools", links: [{ name: "Docs", url: "https://docs.example.org/", description: "", icon: "https://docs.example.org/x.png" }] }
  ]
};

const storedBoard = (page) => page.evaluate(() => window.__storage.board);

test("imports the legacy groups/links file and skips unsafe links", async () => {
  const { context, page } = await openBoard(browser, server, { board: { groups: [] }, errors, label: "import" });
  await page.click("#open-settings");
  await page.setInputFiles("#import-file", { name: "links.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(legacy)) });
  await page.waitForSelector("#import-review:not([hidden])");
  const summary = await page.textContent("#import-summary");
  assert.match(summary, /2 groups and 3 tiles/);
  assert.match(summary, /Skipped 1/);
  await page.click("#import-merge");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("a.tile").count(), 3);
  const board = await storedBoard(page);
  assert.deepEqual(board.groups.map((group) => group.name), ["Media", "Tools"]);
  assert.equal(await page.getAttribute('a.tile[href="http://192.0.2.10:8090/"]', "href"), "http://192.0.2.10:8090/");
  assert.equal(await page.locator('a.tile[href^="javascript"]').count(), 0);
  await context.close();
});

test("exports settings and groups as a JSON download", async () => {
  const { context, page } = await openBoard(browser, server, { settings: { theme: "dark" }, errors, label: "export" });
  await page.click("#open-settings");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-button")]);
  assert.match(download.suggestedFilename(), /^tessera-\d{4}-\d{2}-\d{2}\.json$/);
  const data = JSON.parse(await readFile(await download.path(), "utf8"));
  assert.equal(data.app, "tessera");
  assert.equal(data.settings.theme, "dark");
  assert.equal(data.groups.length, 4);
  assert.ok(!("id" in data.groups[0].links[0]));
  await context.close();
});

test("slash focuses search, Enter opens the first match, Escape clears", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "search" });
  await page.keyboard.press("/");
  await page.keyboard.type("upti");
  assert.equal(await page.locator("a.tile:visible").count(), 1);
  await page.keyboard.press("Escape");
  assert.equal(await page.inputValue("#search"), "");
  assert.equal(await page.locator("a.tile:visible").count(), 14);
  await page.keyboard.type("graf");
  await Promise.all([page.waitForURL("https://grafana.example.net/"), page.keyboard.press("Enter")]);
  await context.close();
});

test("drag and drop moves a tile into another group", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "dnd" });
  await page.click("#edit-toggle");
  const source = page.locator('.group[data-id="home"] .tile.editing', { hasText: "Jellyfin" });
  const target = page.locator('.group[data-id="ops"] .tile.editing', { hasText: "Grafana" });
  await source.dragTo(target, { targetPosition: { x: 10, y: 20 } });
  await page.waitForFunction(() => window.__storage.board?.groups?.[1]?.links?.[0]?.name === "Jellyfin");
  const board = await storedBoard(page);
  assert.deepEqual(board.groups[1].links.map((link) => link.name), ["Jellyfin", "Grafana", "Uptime Kuma", "Proxmox", "Pi-hole"]);
  assert.ok(!board.groups[0].links.some((link) => link.name === "Jellyfin"));
  await context.close();
});

test("an external link can be dropped after an internal tile move", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "dnd-external" });
  await page.click("#edit-toggle");
  await page.locator(".tile.editing", { hasText: "Jellyfin" }).dragTo(page.locator(".tile.editing", { hasText: "Grafana" }), { targetPosition: { x: 10, y: 20 } });
  await page.waitForFunction(() => window.__storage.board?.groups?.[1]?.links?.[0]?.name === "Jellyfin");
  const accepted = await page.evaluate(() => {
    const grid = document.querySelector('.group[data-id="work"] .grid');
    const transfer = new DataTransfer();
    transfer.setData("text/uri-list", "https://dropped.example.org/");
    const over = new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: transfer });
    grid.dispatchEvent(over);
    grid.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
    return over.defaultPrevented;
  });
  assert.equal(accepted, true);
  await page.waitForSelector("#tile-dialog[open]");
  assert.equal(await page.inputValue('input[name="url"]'), "https://dropped.example.org/");
  assert.equal(await page.inputValue("#tile-group"), "work");
  await context.close();
});

test("Escape in the group dialog cancels a rename", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "rename" });
  await page.click("#edit-toggle");
  await page.click('.group[data-id="home"] [aria-label="Rename group"]');
  await page.fill('#group-form input[name="name"]', "Changed");
  await page.keyboard.press("Escape");
  await page.click('.group[data-id="home"] [aria-label="Rename group"]');
  await page.fill('#group-form input[name="name"]', "Changed again");
  await page.click('#group-dialog .button[data-close]');
  assert.equal(await page.textContent('.group[data-id="home"] h2'), "Home");
  await page.click('.group[data-id="home"] [aria-label="Rename group"]');
  await page.fill('#group-form input[name="name"]', "House");
  await page.keyboard.press("Enter");
  await page.waitForSelector('.group[data-id="home"] h2:has-text("House")');
  await context.close();
});

test("undo restores the deleted tile without reverting later edits", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "undo-later" });
  await page.click("#edit-toggle");
  const tile = page.locator(".tile.editing", { hasText: "Immich" });
  await tile.hover();
  await tile.locator(".tile-remove").click();
  await page.click('.group[data-id="ops"] [aria-label="Rename group"]');
  await page.fill('#group-form input[name="name"]', "Servers");
  await page.keyboard.press("Enter");
  await page.waitForSelector('.group[data-id="ops"] h2:has-text("Servers")');
  await page.click(".toast-action");
  await page.waitForSelector('.tile.editing:has-text("Immich")');
  const board = await storedBoard(page);
  assert.equal(board.groups[1].name, "Servers");
  assert.deepEqual(board.groups[0].links.map((link) => link.name).slice(0, 3), ["Home Assistant", "Jellyfin", "Immich"]);
  await context.close();
});

test("a tile saved with letters keeps them when edited again", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "letters" });
  await page.click("#edit-toggle");
  await page.click('.tile.editing:has-text("Recipes")');
  assert.equal(await page.getAttribute('#icon-tabs [data-tab="letters"]', "aria-selected"), "true");
  await page.fill('input[name="name"]', "Grafana notes");
  await page.click('#tile-form button[type="submit"]');
  await page.waitForSelector('.tile.editing:has-text("Grafana notes")');
  const board = await storedBoard(page);
  assert.equal(board.groups[0].links.find((link) => link.name === "Grafana notes").icon, "");
  await context.close();
});

test("deleting a tile can be undone", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "undo" });
  await page.click("#edit-toggle");
  const tile = page.locator(".tile.editing", { hasText: "Immich" });
  await tile.hover();
  await tile.locator(".tile-remove").click();
  assert.equal(await page.locator(".tile.editing", { hasText: "Immich" }).count(), 0);
  await page.click(".toast-action");
  await page.waitForSelector('.tile.editing:has-text("Immich")');
  await context.close();
});

test("adds a tile through the dialog and rejects non-http addresses", async () => {
  const { context, page } = await openBoard(browser, server, { board: { groups: [] }, errors, label: "add" });
  await page.click(".empty .button.primary");
  await page.fill('input[name="name"]', "Example");
  await page.fill('input[name="url"]', "javascript:alert(1)");
  await page.click('#tile-form button[type="submit"]');
  assert.match(await page.textContent("#tile-url-error"), /web address/);
  assert.ok(await page.locator("#tile-dialog[open]").isVisible());
  await page.fill('input[name="url"]', "example.org/start");
  await page.click('#tile-form button[type="submit"]');
  await page.waitForSelector('a.tile[href="https://example.org/start"]');
  const board = await storedBoard(page);
  assert.equal(board.groups[0].name, "Links");
  assert.equal(board.groups[0].links[0].name, "Example");
  await context.close();
});

test("settings apply at once and persist", async () => {
  const { context, page } = await openBoard(browser, server, { settings: { theme: "light" }, errors, label: "settings" });
  await page.click("#open-settings");
  await page.click('label:has(input[name="theme"][value="dark"])');
  await page.click('label:has(input[name="tileSize"][value="l"])');
  await page.click('label:has(input[name="openIn"][value="new"])');
  assert.equal(await page.getAttribute("html", "data-theme"), "dark");
  assert.equal(await page.getAttribute("html", "data-size"), "l");
  assert.equal(await page.getAttribute("a.tile >> nth=0", "target"), "_blank");
  const settings = await page.evaluate(() => window.__storage.settings);
  assert.deepEqual(settings, {
    theme: "dark",
    tileSize: "l",
    openIn: "new",
    clock: true,
    topSites: false,
    topSitesCount: 8,
    topSitesOpenIn: "same",
    topSitesPrivate: true,
    topSitesHidden: [],
    privacy: false
  });
  await context.close();
});

const topSitesSwitch = 'label:has(input[name="topSites"])';

test("frequently visited sites appear after Firefox grants access", async () => {
  const { context, page } = await openBoard(browser, server, { topSites: demoTopSites, errors, label: "top-sites" });
  assert.equal(await page.locator(".top-sites").count(), 0);
  await page.click("#open-settings");
  await page.click(topSitesSwitch);
  await page.waitForSelector(".top-sites");
  assert.equal(await page.evaluate(() => window.__permission.requests), 1);
  assert.deepEqual(await page.evaluate(() => window.__topSitesCalls.slice(0, 2)), [
    { newtab: true, includeFavicon: true, limit: 16 },
    { includeFavicon: true, onePerDomain: true, limit: 16 }
  ]);
  const names = await page.locator(".top-sites .tile-name").allTextContents();
  assert.deepEqual(names, ["Wikipedia", "YouTube", "Grafana board", "Mastodon", "news.example.org", "Reddit", "Weather"]);
  assert.equal((await page.evaluate(() => window.__storage.settings)).topSites, true);
  assert.ok(await page.isChecked('input[name="topSites"]'));
  await page.keyboard.press("Escape");
  await page.keyboard.press("/");
  await page.keyboard.type("grafana");
  assert.equal(await page.locator("a.tile:visible").count(), 2);
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.evaluate(() => document.activeElement.closest(".top-sites") === null), true);
  await page.keyboard.press("Escape");
  await page.click("#edit-toggle");
  assert.equal(await page.locator(".top-sites").count(), 0);
  await context.close();
});

test("declining access keeps the switch off", async () => {
  const { context, page } = await openBoard(browser, server, { topSites: demoTopSites, answer: false, errors, label: "top-sites-declined" });
  await page.click("#open-settings");
  await page.click(topSitesSwitch);
  await page.waitForFunction(() => document.getElementById("top-sites-error").textContent !== "");
  assert.ok(await page.isVisible("#top-sites-error"));
  assert.equal(await page.isChecked('input[name="topSites"]'), false);
  assert.equal(await page.locator(".top-sites").count(), 0);
  assert.equal((await page.evaluate(() => window.__storage.settings)).topSites, false);
  await context.close();
});

test("turning frequently visited sites off gives the permission back", async () => {
  const { context, page } = await openBoard(browser, server, {
    settings: { topSites: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label: "top-sites-off"
  });
  await page.waitForSelector(".top-sites");
  await page.click("#open-settings");
  await page.click(topSitesSwitch);
  await page.waitForFunction(() => !document.querySelector(".top-sites"));
  assert.equal(await page.evaluate(() => window.__permission.granted.has("topSites")), false);
  assert.equal((await page.evaluate(() => window.__storage.settings)).topSites, false);
  await context.close();
});

test("a revoked permission switches the section off", async () => {
  const { context, page } = await openBoard(browser, server, {
    settings: { topSites: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label: "top-sites-revoked"
  });
  await page.waitForSelector(".top-sites");
  await page.evaluate(() => browser.permissions.remove({ permissions: ["topSites"] }));
  await page.waitForFunction(() => !document.querySelector(".top-sites"));
  assert.equal((await page.evaluate(() => window.__storage.settings)).topSites, false);
  await context.close();
});

test("privacy mode hides marked groups with their names and the frequently visited row", async () => {
  const marked = structuredClone(demo);
  marked.groups[1].private = true;
  const { context, page } = await openBoard(browser, server, {
    board: marked,
    settings: { topSites: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label: "privacy"
  });
  await page.waitForSelector(".top-sites");
  assert.ok(await page.isVisible("text=Monitoring"));
  assert.equal(await page.getAttribute("#privacy-toggle", "aria-pressed"), "false");
  await page.click("#privacy-toggle");
  await page.waitForFunction(() => !document.querySelector(".top-sites"));
  assert.equal(await page.locator(".group h2", { hasText: "Monitoring" }).count(), 0);
  assert.equal(await page.locator(".group h2", { hasText: "Home" }).count(), 1);
  assert.equal(await page.getAttribute("#privacy-toggle", "aria-pressed"), "true");
  assert.equal(await page.getAttribute("#privacy-toggle", "aria-label"), "Turn off privacy mode");
  assert.equal((await page.evaluate(() => window.__storage.settings)).privacy, true);
  await page.keyboard.press("/");
  await page.keyboard.type("uptime");
  assert.equal(await page.locator("a.tile:visible").count(), 0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.click("#edit-toggle");
  await page.click(".tile-add >> nth=0");
  const options = await page.locator('#tile-dialog select[name="group"] option').allTextContents();
  assert.ok(!options.includes("Monitoring"));
  await page.keyboard.press("Escape");
  await page.click("#edit-toggle");
  await page.click("#privacy-toggle");
  await page.waitForSelector(".top-sites");
  assert.equal(await page.locator(".group h2", { hasText: "Monitoring" }).count(), 1);
  await context.close();
});

test("a group is marked for privacy mode from edit mode", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "mark-private" });
  await page.click("#edit-toggle");
  await page.click('.group[data-id="ops"] button[aria-label="Hide this group in privacy mode"]');
  await page.waitForFunction(() => window.__storage.board.groups.find((group) => group.id === "ops").private === true);
  assert.equal(await page.getAttribute('.group[data-id="ops"] button[aria-pressed]', "aria-pressed"), "true");
  await page.click("#edit-toggle");
  assert.equal(await page.locator('.group[data-id="ops"] .group-private').count(), 1);
  await page.click("#privacy-toggle");
  await page.waitForFunction(() => !document.querySelector('.group[data-id="ops"]'));
  await context.close();
});

test("privacy mode with every group marked says so instead of looking broken", async () => {
  const marked = structuredClone(demo);
  marked.groups.forEach((group) => (group.private = true));
  const { context, page } = await openBoard(browser, server, { board: marked, settings: { privacy: true }, errors, label: "all-private" });
  assert.ok(await page.isVisible(".privacy-note"));
  assert.equal(await page.locator(".group").count(), 0);
  await context.close();
});

test("the frequently visited row can stay visible in privacy mode", async () => {
  const { context, page } = await openBoard(browser, server, {
    settings: { topSites: true, topSitesPrivate: false, privacy: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label: "row-public"
  });
  await page.waitForSelector(".top-sites");
  await context.close();
});

test("a private window never reads or shows frequently visited sites", async () => {
  const { context, page } = await openBoard(browser, server, {
    settings: { topSites: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    incognito: true,
    errors,
    label: "private-window"
  });
  assert.equal(await page.locator(".top-sites").count(), 0);
  assert.equal(await page.evaluate(() => window.__topSitesCalls), undefined);
  await context.close();
});

test("the number of frequently visited sites follows the slider", async () => {
  const { context, page } = await openBoard(browser, server, {
    settings: { topSites: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label: "count"
  });
  await page.waitForSelector(".top-sites");
  await page.click("#open-settings");
  await page.locator("#top-sites-count").fill("3");
  await page.waitForFunction(() => document.querySelectorAll(".top-sites .tile").length === 3);
  assert.equal(await page.textContent("#top-sites-count-value"), "3");
  assert.equal((await page.evaluate(() => window.__storage.settings)).topSitesCount, 3);
  assert.equal((await page.evaluate(() => window.__topSitesCalls.at(-1))).limit, 11);
  await context.close();
});

test("more sites than one Firefox Home row come from history, and hidden sites stay hidden", async () => {
  const many = Array.from({ length: 14 }, (_, index) => ({
    type: "url",
    url: `https://site${index}.example.org/`,
    title: `Site ${index}`
  }));
  const { context, page } = await openBoard(browser, server, {
    settings: { topSites: true, topSitesCount: 12, topSitesHidden: ["https://site1.example.org/somewhere"] },
    topSites: many,
    granted: ["topSites"],
    errors,
    label: "backfill"
  });
  await page.waitForFunction(() => document.querySelectorAll(".top-sites .tile").length === 12);
  const names = await page.locator(".top-sites .tile-name").allTextContents();
  assert.ok(!names.includes("Site 1"));
  assert.equal(names.at(-1), "Site 12");
  await context.close();
});

test("privacy mode keeps private names out of toasts, open dialogs and the visible row", async () => {
  const marked = structuredClone(demo);
  marked.groups[1].private = true;
  const { context, page } = await openBoard(browser, server, {
    board: marked,
    settings: { topSites: true, topSitesPrivate: false },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label: "conceal"
  });
  await page.waitForSelector(".top-sites");
  assert.ok((await page.locator(".top-sites .tile-name").allTextContents()).includes("Grafana board"));
  await page.click('.top-sites button[aria-label="Hide YouTube from frequently visited"]');
  await page.waitForSelector("#toast.visible");
  assert.ok(!(await page.textContent("#toast")).includes("YouTube"));
  await page.click("#privacy-toggle");
  await page.waitForFunction(() => !document.querySelector("#toast.visible"));
  const names = await page.locator(".top-sites .tile-name").allTextContents();
  assert.ok(!names.includes("Grafana board"));
  assert.ok(names.includes("Wikipedia"));
  await page.click("#privacy-toggle");
  await page.click("#edit-toggle");
  await page.click('.group[data-id="ops"] .tile >> nth=0');
  await page.waitForSelector("#tile-dialog[open]");
  await page.evaluate(() => browser.storage.local.set({ settings: { ...window.__storage.settings, privacy: true } }));
  await page.waitForFunction(() => !document.querySelector("#tile-dialog[open]"));
  assert.equal(await page.locator('.group[data-id="ops"]').count(), 0);
  await context.close();
});

test("privacy mode refills the row past private sites, clears search and reacts to another tab", async () => {
  const marked = structuredClone(demo);
  marked.groups[1].private = true;
  marked.groups[1].links.push({ id: "yt", name: "Clips", url: "https://youtube.com/", description: "", icon: "" });
  const { context, page } = await openBoard(browser, server, {
    board: marked,
    settings: { topSites: true, topSitesPrivate: false, topSitesCount: 2 },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label: "refill"
  });
  await page.waitForSelector(".top-sites");
  await page.fill("#search", "uptime");
  await page.click("#privacy-toggle");
  await page.waitForFunction(() => document.querySelectorAll(".top-sites .tile").length === 2 && !document.querySelector('.top-sites a[href*="grafana"]'));
  assert.deepEqual(await page.locator(".top-sites .tile-name").allTextContents(), ["Wikipedia", "Mastodon"]);
  assert.equal(await page.inputValue("#search"), "");
  await page.click("#edit-toggle");
  await page.click('.group[data-id="home"] .tile >> nth=0');
  await page.waitForSelector("#tile-dialog[open]");
  await page.evaluate(() => {
    const board = structuredClone(window.__storage.board);
    board.groups.find((group) => group.id === "home").private = true;
    return browser.storage.local.set({ board });
  });
  await page.waitForFunction(() => !document.querySelector("#tile-dialog[open]"));
  assert.equal(await page.locator('.group[data-id="home"]').count(), 0);
  await context.close();
});

test("merging a private group into a same-named group keeps it private", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "merge-private" });
  await page.click("#open-settings");
  const backup = {
    app: "tessera",
    version: 1,
    groups: [{ name: "Home", private: true, links: [{ name: "Diary", url: "https://diary.example.org/" }] }]
  };
  await page.setInputFiles("#import-file", { name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await page.click("#import-merge");
  await page.waitForFunction(() => window.__storage.board.groups.find((group) => group.id === "home").private === true);
  await context.close();
});

test("a frequently visited site can be hidden, undone and restored", async () => {
  const { context, page } = await openBoard(browser, server, {
    settings: { topSites: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label: "dismiss"
  });
  await page.waitForSelector(".top-sites");
  await page.hover('.top-sites .tile-cell:has-text("YouTube")');
  await page.click('.top-sites button[aria-label="Hide YouTube from frequently visited"]');
  await page.waitForFunction(() => ![...document.querySelectorAll(".top-sites .tile-name")].some((node) => node.textContent === "YouTube"));
  assert.deepEqual((await page.evaluate(() => window.__storage.settings)).topSitesHidden, ["https://www.youtube.com/"]);
  await page.click("#toast button");
  await page.waitForFunction(() => [...document.querySelectorAll(".top-sites .tile-name")].some((node) => node.textContent === "YouTube"));
  await page.click('.top-sites button[aria-label="Hide YouTube from frequently visited"]');
  await page.waitForFunction(() => window.__storage.settings.topSitesHidden.length === 1);
  await page.click("#open-settings");
  assert.equal(await page.textContent("#top-sites-hidden-label"), "1 site hidden");
  await page.click("#top-sites-restore");
  await page.waitForFunction(() => window.__storage.settings.topSitesHidden.length === 0);
  assert.ok(await page.isHidden("#top-sites-restore"));
  await context.close();
});

test("frequently visited sites have their own rule for opening links", async () => {
  const { context, page } = await openBoard(browser, server, {
    settings: { topSites: true, openIn: "same" },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label: "open-rule"
  });
  await page.waitForSelector(".top-sites");
  await page.click("#open-settings");
  await page.click('label:has(input[name="topSitesOpenIn"][value="new"])');
  await page.waitForFunction(() => document.querySelector(".top-sites a.tile")?.target === "_blank");
  assert.equal(await page.getAttribute('.group[data-id="home"] a.tile >> nth=0', "target"), null);
  assert.equal((await page.evaluate(() => window.__storage.settings)).topSitesOpenIn, "new");
  await context.close();
});

test("a permission revoked while no board was open switches the row off on the next tab", async () => {
  const { context, page } = await openBoard(browser, server, {
    settings: { topSites: true },
    topSites: demoTopSites,
    errors,
    label: "revoked-offline"
  });
  await page.waitForFunction(() => window.__storage.settings.topSites === false);
  assert.equal(await page.locator(".top-sites").count(), 0);
  await page.click("#open-settings");
  assert.equal(await page.isChecked('input[name="topSites"]'), false);
  await context.close();
});

test("searching an empty board with frequently visited sites reports no matches", async () => {
  const { context, page } = await openBoard(browser, server, {
    board: { groups: [] },
    settings: { topSites: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label: "empty-search"
  });
  await page.waitForSelector(".top-sites");
  await page.keyboard.press("/");
  await page.keyboard.type("zzz-nothing");
  assert.ok(await page.isVisible(".no-results"));
  assert.equal(await page.isVisible(".empty"), false);
  await page.keyboard.press("Escape");
  assert.ok(await page.isVisible(".empty"));
  await context.close();
});

test("searching an empty board without the row keeps the first-run panel", async () => {
  const { context, page } = await openBoard(browser, server, { board: { groups: [] }, errors, label: "empty-search-plain" });
  await page.keyboard.press("/");
  await page.keyboard.type("zzz");
  assert.ok(await page.isVisible(".empty"));
  await context.close();
});

test("replacing the board from a backup keeps privacy mode", async () => {
  const { context, page } = await openBoard(browser, server, {
    settings: { topSites: true, privacy: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label: "import-privacy"
  });
  await page.click("#open-settings");
  const backup = { app: "tessera", version: 1, settings: { theme: "dark" }, groups: [{ name: "Restored", links: [{ name: "Docs", url: "https://docs.example.org/" }] }] };
  await page.setInputFiles("#import-file", { name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await page.click("#import-replace");
  await page.click("#confirm-ok");
  await page.waitForFunction(() => window.__storage.settings.theme === "dark");
  assert.equal((await page.evaluate(() => window.__storage.settings)).privacy, true);
  assert.equal(await page.evaluate(() => window.__topSitesCalls), undefined);
  assert.equal(await page.locator(".top-sites").count(), 0);
  await context.close();
});

for (const [name, settings, viewport] of [
  ["with the clock and frequently visited sites", { topSites: true }],
  ["without the clock", { clock: false, topSites: true }],
  ["on an empty board", {}],
  ["in a window where the date wraps", { topSites: true }, { width: 760, height: 900 }]
]) {
  test(`reloading the board moves nothing on screen ${name}`, async () => {
    const { context, page } = await openBoard(browser, server, {
      board: name === "on an empty board" ? { groups: [] } : demo,
      settings,
      viewport,
      topSites: demoTopSites,
      granted: ["topSites"],
      errors,
      label: "stable"
    });
    await context.addInitScript(() => {
      window.__shifts = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__shifts.push(entry.sources.map((source) => source.node?.id || source.node?.className || "?").join(","));
        }
      }).observe({ type: "layout-shift", buffered: true });
      const slow = (fn) => async (...args) => {
        await new Promise((resolve) => setTimeout(resolve, 120));
        return fn(...args);
      };
      browser.storage.local.get = slow(browser.storage.local.get);
      browser.topSites.get = slow(browser.topSites.get);
      browser.permissions.contains = slow(browser.permissions.contains);
    });
    await page.reload();
    await page.waitForSelector("#board:not([aria-busy])");
    await page.waitForTimeout(400);
    assert.deepEqual(await page.evaluate(() => window.__shifts), []);
    await context.close();
  });
}

test("the clock never runs into the toolbar just above the narrow layout", async () => {
  const { context, page } = await openBoard(browser, server, { viewport: { width: 724, height: 900 }, errors, label: "header-fit" });
  await page.click("#edit-toggle");
  const [clockRight, toolbarLeft, scrollWidth] = await page.evaluate(() => [
    document.getElementById("clock-time").getBoundingClientRect().right,
    document.querySelector(".toolbar").getBoundingClientRect().left,
    document.documentElement.scrollWidth
  ]);
  assert.ok(clockRight <= toolbarLeft, `${clockRight} > ${toolbarLeft}`);
  assert.equal(scrollWidth, 724);
  await context.close();
});

test("the board shows at once while Firefox is still reading frequently visited sites", async () => {
  const { context, page } = await openBoard(browser, server, {
    settings: { topSites: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label: "fast-paint"
  });
  await page.waitForSelector(".top-sites");
  await context.addInitScript(() => {
    const get = browser.topSites.get;
    browser.topSites.get = async (...args) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return get(...args);
    };
  });
  await page.evaluate(() => sessionStorage.removeItem("__session"));
  const started = Date.now();
  await page.reload();
  await page.waitForSelector("#board:not([aria-busy])");
  assert.ok(Date.now() - started < 1200, "the board waited for top sites");
  assert.equal(await page.locator(".group h2", { hasText: "Home" }).count(), 1);
  assert.equal(await page.locator(".top-sites-loading .tile-skeleton").count(), 7);
  await page.waitForSelector(".top-sites .tile-name");
  assert.equal(await page.locator(".top-sites-loading").count(), 0);
  assert.equal(await page.locator(".top-sites a.tile").count(), 7);
  await context.close();
});

async function openWithTopSites(label) {
  const opened = await openBoard(browser, server, {
    settings: { topSites: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label
  });
  await opened.page.waitForSelector(".top-sites .tile-name");
  await opened.page.waitForFunction(() => sessionStorage.getItem("__session")?.includes("topSitesCache"));
  return opened;
}

test("a recent new tab reuses frequently visited sites without asking Firefox again", async () => {
  const { context, page } = await openWithTopSites("cache-fresh");
  await page.reload();
  await page.waitForSelector("#board:not([aria-busy])");
  assert.equal(await page.locator(".top-sites a.tile").count(), 7);
  assert.equal(await page.locator(".top-sites-loading").count(), 0);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__topSitesCalls), undefined);
  await context.close();
});

test("an old cache shows at once and is refreshed in the background", async () => {
  const { context, page } = await openWithTopSites("cache-stale");
  await page.evaluate(() => {
    const stored = JSON.parse(sessionStorage.getItem("__session"));
    stored.topSitesCache.at -= 16 * 60 * 1000;
    stored.topSitesCache.links[0].name = "Old entry";
    sessionStorage.setItem("__session", JSON.stringify(stored));
  });
  await context.addInitScript(() => {
    const get = browser.topSites.get;
    browser.topSites.get = async (...args) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      return get(...args);
    };
  });
  await page.reload();
  await page.waitForSelector("#board:not([aria-busy])");
  assert.equal(await page.locator(".top-sites .tile-name").first().textContent(), "Old entry");
  await page.waitForFunction(() => document.querySelector(".top-sites .tile-name")?.textContent === "Wikipedia");
  assert.ok((await page.evaluate(() => window.__topSitesCalls)).length >= 1);
  await context.close();
});

test("changing what the row shows or turning it off drops the cache", async () => {
  const { context, page } = await openWithTopSites("cache-reset");
  await page.click("#open-settings");
  await page.locator("#top-sites-count").fill("3");
  await page.waitForFunction(() => document.querySelectorAll(".top-sites .tile").length === 3);
  await page.click('label:has(input[name="topSites"])');
  await page.waitForFunction(() => !(sessionStorage.getItem("__session") || "").includes("topSitesCache"));
  await context.close();
});

test("an empty answer from Firefox is remembered, so the next tab draws no placeholder row", async () => {
  const { context, page } = await openBoard(browser, server, {
    settings: { topSites: true },
    topSites: [],
    granted: ["topSites"],
    errors,
    label: "cache-empty"
  });
  await page.waitForFunction(() => sessionStorage.getItem("__session")?.includes("topSitesCache"));
  assert.equal(await page.evaluate(() => localStorage.getItem("tessera-top-shown")), "0");
  await page.reload();
  await page.waitForSelector("#board:not([aria-busy])");
  assert.equal(await page.locator(".top-sites-loading, .top-sites").count(), 0);
  await context.close();
});

test("a row built while one Firefox query failed is shown but not cached", async () => {
  const { context, page } = await openBoard(browser, server, {
    settings: { topSites: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    errors,
    label: "cache-partial"
  });
  await page.waitForSelector(".top-sites");
  await context.addInitScript(() => {
    const get = browser.topSites.get;
    browser.topSites.get = (options) => (options.newtab ? get(options) : Promise.reject(new Error("history unavailable")));
  });
  await page.evaluate(() => sessionStorage.removeItem("__session"));
  await page.reload();
  await page.waitForSelector(".top-sites .tile-name");
  assert.equal(await page.locator(".top-sites a.tile").count(), 5);
  await page.waitForTimeout(300);
  assert.ok(!(await page.evaluate(() => sessionStorage.getItem("__session") || "")).includes("topSitesCache"));
  await context.close();
});

function slowStorage(ms) {
  return [
    (delay) => {
      const get = browser.storage.local.get;
      browser.storage.local.get = async (...args) => {
        await new Promise((resolve) => setTimeout(resolve, delay));
        return get(...args);
      };
    },
    ms
  ];
}

test("the board draws from its local copy while Firefox storage is slow, without moving", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "slow-storage" });
  await context.addInitScript(() => {
    window.__shifts = [];
    new PerformanceObserver((list) => window.__shifts.push(...list.getEntries().map((entry) => entry.value))).observe({
      type: "layout-shift",
      buffered: true
    });
  });
  await context.addInitScript(...slowStorage(1500));
  const started = Date.now();
  await page.reload();
  await page.waitForSelector("#board:not([aria-busy])");
  assert.ok(Date.now() - started < 1000, "the board waited for Firefox storage");
  assert.equal(await page.locator(".group h2", { hasText: "Home" }).count(), 1);
  await page.waitForTimeout(1800);
  assert.deepEqual(await page.evaluate(() => window.__shifts), []);
  assert.equal(await page.locator(".group h2", { hasText: "Home" }).count(), 1);
  await context.close();
});

test("an outdated local copy is replaced by what Firefox has stored", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "stale-copy" });
  await page.evaluate(() => {
    const board = JSON.parse(localStorage.getItem("tessera-board"));
    board.groups[0].name = "Old name";
    localStorage.setItem("tessera-board", JSON.stringify(board));
    const settings = JSON.parse(localStorage.getItem("tessera-settings"));
    localStorage.setItem("tessera-settings", JSON.stringify({ ...settings, privacy: false }));
  });
  await context.addInitScript(...slowStorage(500));
  await page.reload();
  await page.waitForSelector("#board:not([aria-busy])");
  assert.equal(await page.locator(".group h2", { hasText: "Old name" }).count(), 1);
  await page.waitForFunction(() => [...document.querySelectorAll(".group h2")].some((title) => title.textContent === "Home"));
  assert.equal(await page.locator(".group h2", { hasText: "Old name" }).count(), 0);
  await context.close();
});

test("a private window ignores its own copy, so private groups never flash", async () => {
  const board = structuredClone(demo);
  board.groups[1].private = true;
  const { context, page } = await openBoard(browser, server, { board, settings: { privacy: true }, incognito: true, errors, label: "stale-privacy" });
  assert.equal(await page.locator(".group h2", { hasText: "Monitoring" }).count(), 0);
  await page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("tessera-settings"));
    localStorage.setItem("tessera-settings", JSON.stringify({ ...settings, privacy: false }));
  });
  await context.addInitScript(() => {
    window.__flashed = false;
    new MutationObserver(() => {
      if ([...document.querySelectorAll(".group h2")].some((title) => title.textContent === "Monitoring")) window.__flashed = true;
    }).observe(document, { childList: true, subtree: true });
  });
  await context.addInitScript(...slowStorage(300));
  await page.reload();
  await page.waitForSelector("#board:not([aria-busy])");
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.__flashed), false);
  assert.equal(await page.locator(".group h2", { hasText: "Home" }).count(), 1);
  await context.close();
});

test("changes made before Firefox storage answers are refused instead of overwriting newer data", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "early-edit" });
  await page.evaluate(() => {
    const board = JSON.parse(localStorage.getItem("tessera-board"));
    board.groups[0].name = "Old name";
    localStorage.setItem("tessera-board", JSON.stringify(board));
  });
  await context.addInitScript(...slowStorage(800));
  await page.reload();
  await page.waitForSelector("#board:not([aria-busy])");
  await page.locator(".group-toggle").first().click();
  await page.locator("#toast", { hasText: "still loading" }).waitFor();
  await page.click("#open-settings");
  await page.click("#edit-toggle");
  assert.equal(await page.evaluate(() => document.getElementById("settings-dialog").open), false);
  assert.equal(await page.evaluate(() => document.body.classList.contains("editing")), false);
  await page.waitForFunction(() => [...document.querySelectorAll(".group h2")].some((title) => title.textContent === "Home"));
  const stored = await page.evaluate(() => window.__storage.board);
  assert.equal(stored.groups[0].name, "Home");
  assert.notEqual(stored.groups[0].collapsed, true);
  await page.locator(".group-toggle").first().click();
  await page.waitForFunction(() => window.__storage.board.groups[0].collapsed === true);
  await context.close();
});

test("a change stored while the board is still being read is not lost", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "change-during-read" });
  await context.addInitScript(() => {
    const get = browser.storage.local.get;
    browser.storage.local.get = async (...args) => {
      const result = await get(...args);
      await new Promise((resolve) => setTimeout(resolve, 800));
      return result;
    };
  });
  await page.reload();
  await page.waitForSelector("#board:not([aria-busy])");
  await page.evaluate(() => {
    const board = structuredClone(window.__storage.board);
    board.groups[0].name = "Changed elsewhere";
    return browser.storage.local.set({ board });
  });
  await page.waitForTimeout(1200);
  assert.equal(await page.locator(".group h2", { hasText: "Changed elsewhere" }).count(), 1);
  assert.match(await page.evaluate(() => localStorage.getItem("tessera-board")), /Changed elsewhere/);
  await context.close();
});

test("privacy mode turned on while the board is still being read hides private groups at once", async () => {
  const board = structuredClone(demo);
  board.groups[1].private = true;
  const { context, page } = await openBoard(browser, server, { board, errors, label: "privacy-during-read" });
  await context.addInitScript(...slowStorage(1500));
  await page.reload();
  await page.waitForSelector("#board:not([aria-busy])");
  assert.equal(await page.locator(".group h2", { hasText: "Monitoring" }).count(), 1);
  await page.evaluate(() => browser.storage.local.set({ settings: { ...window.__storage.settings, privacy: true } }));
  await page.waitForTimeout(200);
  assert.equal(await page.locator(".group h2", { hasText: "Monitoring" }).count(), 0);
  await page.waitForTimeout(1500);
  assert.equal(await page.locator(".group h2", { hasText: "Monitoring" }).count(), 0);
  assert.equal(await page.locator("#privacy-toggle").getAttribute("aria-pressed"), "true");
  await context.close();
});

test("privacy mode switched on and off again while the board is read ends up off", async () => {
  const board = structuredClone(demo);
  board.groups[1].private = true;
  const { context, page } = await openBoard(browser, server, { board, errors, label: "privacy-flip-during-read" });
  await context.addInitScript(...slowStorage(1200));
  await page.reload();
  await page.waitForSelector("#board:not([aria-busy])");
  await page.evaluate(async () => {
    await browser.storage.local.set({ settings: { ...window.__storage.settings, privacy: true } });
    await new Promise((resolve) => setTimeout(resolve, 50));
    await browser.storage.local.set({ settings: { ...window.__storage.settings, privacy: false } });
  });
  await page.waitForTimeout(1500);
  assert.equal(await page.locator(".group h2", { hasText: "Monitoring" }).count(), 1);
  assert.equal(await page.locator("#privacy-toggle").getAttribute("aria-pressed"), "false");
  await context.close();
});

test("a group marked private while the board is read disappears at once in privacy mode", async () => {
  const { context, page } = await openBoard(browser, server, { settings: { privacy: true }, errors, label: "private-during-read" });
  await context.addInitScript(...slowStorage(1500));
  await page.reload();
  await page.waitForSelector("#board:not([aria-busy])");
  assert.equal(await page.locator(".group h2", { hasText: "Monitoring" }).count(), 1);
  await page.evaluate(() => {
    const board = structuredClone(window.__storage.board);
    board.groups[1].private = true;
    return browser.storage.local.set({ board });
  });
  await page.waitForTimeout(200);
  assert.equal(await page.locator(".group h2", { hasText: "Monitoring" }).count(), 0);
  await page.waitForTimeout(1500);
  assert.equal(await page.locator(".group h2", { hasText: "Monitoring" }).count(), 0);
  await context.close();
});

test("an own save that lands after another writer's change still wins on screen", async () => {
  const { context, page } = await openBoard(browser, server, { errors, label: "own-after-external" });
  await page.evaluate(() => {
    const set = browser.storage.local.set;
    const external = structuredClone(window.__storage.board);
    external.groups[0].name = "From the menu";
    browser.storage.local.set = async (items) => {
      browser.storage.local.set = set;
      await set({ board: external });
      return set(items);
    };
  });
  await page.locator(".group-toggle").first().click();
  await page.waitForTimeout(300);
  const stored = await page.evaluate(() => window.__storage.board);
  assert.equal(stored.groups[0].collapsed, true);
  assert.equal(await page.locator(".group.collapsed").count(), (await page.evaluate(() => window.__storage.board.groups.filter((group) => group.collapsed).length)));
  assert.equal(await page.locator(".group h2", { hasText: stored.groups[0].name }).count(), 1);
  await context.close();
});
