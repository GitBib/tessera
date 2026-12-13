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

export async function loadTopSites({ count, hidden, exclude = [] }) {
  if (!(await canReadTopSites())) return [];
  const seen = new Set([...hidden.map(siteHost), ...exclude]);
  const limit = Math.min(count + seen.size + SPARE, MAX_REQUEST);
  const links = [];
  const [home, history] = await Promise.all([
    browser.topSites.get({ newtab: true, includeFavicon: true, limit }),
    browser.topSites.get({ includeFavicon: true, onePerDomain: true, limit })
  ]);
  collect(home, links, seen, count);
  collect(history, links, seen, count);
  return links;
}
