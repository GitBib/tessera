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
    return new URL(url).hostname;
  } catch {
    return "";
  }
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

export async function loadTopSites({ count, hidden }) {
  if (!(await canReadTopSites())) return [];
  const limit = Math.min(count + hidden.length + SPARE, MAX_REQUEST);
  const seen = new Set(hidden.map(siteHost));
  const links = [];
  collect(await browser.topSites.get({ newtab: true, includeFavicon: true, limit }), links, seen, count);
  if (links.length < count) {
    collect(await browser.topSites.get({ includeFavicon: true, onePerDomain: true, limit }), links, seen, count);
  }
  return links;
}
