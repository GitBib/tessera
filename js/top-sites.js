import { normalizeLink } from "./schema.js";

const PERMISSION = Object.freeze({ permissions: ["topSites"] });
const SPARE = 8;
const MAX_REQUEST = 100;

export function isPrivateWindow() {
  return browser.extension?.inIncognitoContext === true;
}

export function showsTopSites(settings) {
  return settings.topSites && !(settings.privacy && settings.topSitesPrivate) && !isPrivateWindow();
}

export function canReadTopSites() {
  return browser.permissions.contains(PERMISSION);
}

export function requestTopSites() {
  return browser.permissions.request(PERMISSION);
}

export function releaseTopSites() {
  return browser.permissions.remove(PERMISSION);
}

export function watchTopSitesPermission(onChange) {
  browser.permissions.onAdded.addListener(onChange);
  browser.permissions.onRemoved.addListener(onChange);
}

export function siteHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function privateHosts(board) {
  return board.groups.filter((group) => group.private).flatMap((group) => group.links.map((link) => siteHost(link.url)));
}

function collect(sites, links, seen, count) {
  for (const site of sites) {
    if (links.length === count) return;
    if (site.type && site.type !== "url") continue;
    const link = normalizeLink({ url: site.url, name: site.title, icon: site.favicon });
    const host = link && siteHost(link.url);
    if (!host || seen.has(host)) continue;
    seen.add(host);
    links.push({ ...link, id: `top-${links.length}` });
  }
}

const CACHE = "topSitesCache";
const FRESH_MS = 15 * 60 * 1000;

export function topSitesQuery(settings, exclude) {
  return { count: settings.topSitesCount, hidden: settings.topSitesHidden, exclude };
}

function cacheKey({ count, hidden, exclude = [] }) {
  return JSON.stringify([count, [...hidden].sort(), [...exclude].sort()]);
}

export async function readTopSitesCache() {
  try {
    const stored = await browser.storage.session.get(CACHE);
    return stored[CACHE] ?? null;
  } catch {
    return null;
  }
}

export function matchTopSitesCache(cache, query, now = Date.now()) {
  if (!cache || cache.key !== cacheKey(query) || !Array.isArray(cache.links)) return null;
  const age = now - cache.at;
  if (!(age >= 0)) return null;
  return { links: cache.links, fresh: age < FRESH_MS };
}

export function writeTopSitesCache(query, links) {
  return browser.storage.session.set({ [CACHE]: { key: cacheKey(query), at: Date.now(), links } }).catch(() => {});
}

export function clearTopSitesCache() {
  return browser.storage.session.remove(CACHE).catch(() => {});
}

export async function loadTopSites({ count, hidden, exclude = [] }) {
  if (!(await canReadTopSites())) throw new Error("No access to frequently visited sites");
  const seen = new Set([...hidden.map(siteHost), ...exclude]);
  const limit = Math.min(count + seen.size + SPARE, MAX_REQUEST);
  const links = [];
  const home = browser.topSites.get({ newtab: true, includeFavicon: true, limit }).catch(() => null);
  const history = browser.topSites.get({ includeFavicon: true, onePerDomain: true, limit }).catch(() => null);
  const homeSites = await home;
  collect(homeSites ?? [], links, seen, count);
  let complete = homeSites !== null;
  if (links.length < count) {
    const historySites = await history;
    if (!homeSites && !historySites) throw new Error("Firefox did not return frequently visited sites");
    collect(historySites ?? [], links, seen, count);
    complete = complete && historySites !== null;
  }
  return { links, complete };
}
