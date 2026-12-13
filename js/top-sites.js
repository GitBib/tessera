import { normalizeLink } from "./schema.js";

const PERMISSION = Object.freeze({ permissions: ["topSites"] });
const LIMIT = 8;

export function isPrivateWindow() {
  return browser.extension?.inIncognitoContext === true;
}

export function showsTopSites(settings) {
  return settings.topSites && !settings.privacy && !isPrivateWindow();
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

export async function loadTopSites() {
  if (!(await canReadTopSites())) return [];
  const sites = await browser.topSites.get({ newtab: true, includeFavicon: true, limit: LIMIT });
  const seen = new Set();
  const links = [];
  for (const site of sites) {
    if (site.type && site.type !== "url") continue;
    const link = normalizeLink({ url: site.url, name: site.title, icon: site.favicon });
    if (!link || seen.has(link.url)) continue;
    seen.add(link.url);
    links.push({ ...link, id: `top-${links.length}` });
    if (links.length === LIMIT) break;
  }
  return links;
}
