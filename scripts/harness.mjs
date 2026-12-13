import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { chromium } from "playwright";

const root = resolve(import.meta.dirname, "..");
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };

const tile = (name, host, description, icon = "") => ({ name, url: `https://${host}/`, description, icon: icon ? `icons/${icon}.png` : "" });

const site = (title, host, icon = "") => ({ type: "url", url: `https://${host}/`, title, favicon: icon ? `icons/${icon}.png` : undefined });

export const demoTopSites = [
  site("Wikipedia", "en.wikipedia.org"),
  site("YouTube", "www.youtube.com", "youtube"),
  { type: "url", url: "javascript:alert(1)", title: "Script" },
  site("Grafana board", "grafana.example.net", "grafana"),
  { type: "search", url: "https://www.google.com/", title: "@google" },
  site("Wikipedia again", "en.wikipedia.org"),
  site("Mastodon", "mastodon.social", "mastodon"),
  site("", "news.example.org"),
  site("Reddit", "www.reddit.com", "reddit"),
  site("Weather", "weather.example.com")
];

export const demo = {
  groups: [
    {
      id: "home",
      name: "Home",
      links: [
        tile("Home Assistant", "home.example.net", "Lights, heating, sensors", "home-assistant"),
        tile("Jellyfin", "media.example.net", "Films and series", "jellyfin"),
        tile("Immich", "photos.example.net", "Family photo library", "immich"),
        tile("Nextcloud", "cloud.example.net", "Files and calendars", "nextcloud"),
        tile("Paperless", "docs.example.net", "Scanned documents", "paperless-ngx"),
        tile("Recipes", "food.example.net", "What to cook this week")
      ]
    },
    {
      id: "ops",
      name: "Monitoring",
      links: [
        tile("Grafana", "grafana.example.net", "Dashboards", "grafana"),
        tile("Uptime Kuma", "status.example.net", "Uptime checks and alerts", "uptime-kuma"),
        tile("Proxmox", "pve.example.net", "Virtual machines", "proxmox"),
        tile("Pi-hole", "dns.example.net", "Network-wide ad blocking", "pi-hole")
      ]
    },
    {
      id: "work",
      name: "Daily",
      links: [
        tile("GitHub", "github.com", "Code and reviews", "github"),
        tile("Mail", "mail.example.org", "", "proton-mail"),
        tile("Feeds", "rss.example.net", "Morning reading", "freshrss"),
        tile("Mozilla", "www.mozilla.org", "")
      ]
    },
    { id: "later", name: "Reading list", collapsed: true, links: [tile("Example", "example.com", "Read later")] }
  ]
};

function stub({ board, settings, topSites, granted, answer, incognito }) {
  const data = { board, settings };
  const listeners = [];
  const permissionListeners = { added: [], removed: [] };
  const allowed = new Set(granted);
  const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
  window.__opened = [];
  window.__storage = data;
  window.__permission = { answer, requests: 0, granted: allowed };
  window.browser = {
    extension: { inIncognitoContext: incognito },
    permissions: {
      async contains({ permissions }) {
        return permissions.every((name) => allowed.has(name));
      },
      async request({ permissions }) {
        window.__permission.requests += 1;
        if (!window.__permission.answer) return false;
        permissions.forEach((name) => allowed.add(name));
        setTimeout(() => permissionListeners.added.forEach((listener) => listener({ permissions })), 0);
        return true;
      },
      async remove({ permissions }) {
        permissions.forEach((name) => allowed.delete(name));
        setTimeout(() => permissionListeners.removed.forEach((listener) => listener({ permissions })), 0);
        return true;
      },
      onAdded: { addListener: (listener) => permissionListeners.added.push(listener) },
      onRemoved: { addListener: (listener) => permissionListeners.removed.push(listener) }
    },
    topSites: {
      async get(options) {
        if (!allowed.has("topSites")) throw new Error("Missing topSites permission");
        window.__topSitesCalls = [...(window.__topSitesCalls ?? []), options];
        const rows = options.newtab ? Math.min(options.limit, 8) : options.limit;
        return clone(topSites).slice(0, rows);
      }
    },
    storage: {
      local: {
        async get(keys) {
          const list = typeof keys === "string" ? [keys] : keys;
          return Object.fromEntries(list.filter((key) => data[key] !== undefined).map((key) => [key, clone(data[key])]));
        },
        async set(items) {
          const changes = {};
          for (const [key, value] of Object.entries(items)) {
            changes[key] = { oldValue: clone(data[key]), newValue: clone(value) };
            data[key] = clone(value);
          }
          setTimeout(() => listeners.forEach((listener) => listener(changes, "local")), 0);
        }
      },
      session: {
        async get(key) {
          const stored = JSON.parse(sessionStorage.getItem("__session") || "{}");
          return key in stored ? { [key]: stored[key] } : {};
        },
        async set(items) {
          const stored = JSON.parse(sessionStorage.getItem("__session") || "{}");
          sessionStorage.setItem("__session", JSON.stringify({ ...stored, ...items }));
        },
        async remove(key) {
          const stored = JSON.parse(sessionStorage.getItem("__session") || "{}");
          delete stored[key];
          sessionStorage.setItem("__session", JSON.stringify(stored));
        }
      },
      onChanged: { addListener: (listener) => listeners.push(listener) }
    },
    runtime: { getURL: (path) => `${location.origin}/${path}` },
    tabs: { create: async (options) => window.__opened.push(options.url) }
  };
  localStorage.setItem("tessera-theme", settings?.theme || "auto");
  localStorage.setItem("tessera-size", settings?.tileSize || "m");
}

export function serve() {
  const server = createServer(async (request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname)).replace(/^([/\\])+/, "");
    const file = join(root, path || "board.html");
    if (!file.startsWith(root)) return response.writeHead(403).end();
    try {
      if (!(await stat(file)).isFile()) throw new Error("not a file");
      response.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
      createReadStream(file).pipe(response);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server)));
}

export function launch() {
  return chromium.launch({ headless: true, args: ["--mute-audio"] });
}

export async function openBoard(
  browser,
  server,
  {
    board = demo,
    settings = {},
    topSites = [],
    granted = [],
    answer = true,
    incognito = false,
    viewport,
    errors = [],
    label = "page"
  } = {}
) {
  const context = await browser.newContext({
    viewport: viewport || { width: 1440, height: 960 },
    deviceScaleFactor: 2,
    timezoneId: "UTC",
    locale: "en-GB",
    acceptDownloads: true
  });
  await context.addInitScript(stub, {
    board,
    settings: { theme: "auto", tileSize: "m", openIn: "same", clock: true, topSites: false, ...settings },
    topSites,
    granted,
    answer,
    incognito
  });
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>stub</title>" }));
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(`${label}: ${error.message}`));
  page.on("console", (message) => message.type() === "error" && errors.push(`${label}: ${message.text()}`));
  await page.clock.setFixedTime(new Date("2026-12-12T09:41:00Z"));
  await page.goto(`http://127.0.0.1:${server.address().port}/board.html`);
  await page.waitForSelector("#board:not([aria-busy])");
  return { context, page };
}
