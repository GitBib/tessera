import { iconSlug } from "./icons.js";

export const NEW_GROUP_NAME = "New";
export const UNTITLED_GROUP = "Untitled";
export const EXPORT_APP = "tessera";
export const EXPORT_VERSION = 1;

export const LIMITS = Object.freeze({
  name: 80,
  description: 160,
  group: 60,
  url: 2048,
  dataUrl: 262144,
  hiddenSites: 500
});

export const TOP_SITES_COUNT = Object.freeze({ min: 2, max: 16 });

export const DEFAULT_SETTINGS = Object.freeze({
  theme: "auto",
  tileSize: "m",
  openIn: "same",
  clock: true,
  topSites: false,
  topSitesCount: 8,
  topSitesOpenIn: "same",
  topSitesPrivate: true,
  topSitesHidden: Object.freeze([]),
  privacy: false
});

const CHOICES = Object.freeze({
  theme: ["auto", "light", "dark"],
  tileSize: ["s", "m", "l"],
  openIn: ["same", "new"],
  topSitesOpenIn: ["same", "new"]
});

const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/]+={0,2}$/;

export class ImportError extends Error {}

export function createId() {
  return crypto.randomUUID();
}

export function emptyBoard() {
  return { groups: [] };
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value, max) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

export function safeUrl(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (raw.length > LIMITS.url || !/^https?:\/\//i.test(raw)) return null;
  try {
    const url = new URL(raw);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname) return null;
    return url.href.length <= LIMITS.url ? url.href : null;
  } catch {
    return null;
  }
}

export function urlFromInput(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return safeUrl(raw);
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(raw)) return null;
  return safeUrl(`https://${raw}`);
}

export function safeIcon(value) {
  if (typeof value !== "string" || !value) return "";
  if (iconSlug(value)) return value;
  if (value.startsWith("data:")) return value.length <= LIMITS.dataUrl && DATA_IMAGE.test(value) ? value : "";
  return safeUrl(value) || "";
}

export function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

function keptId(raw, keepIds) {
  return keepIds && typeof raw.id === "string" && raw.id ? raw.id : createId();
}

export function normalizeLink(raw, { keepIds = false } = {}) {
  if (!isObject(raw)) return null;
  const url = safeUrl(raw.url ?? raw.href);
  if (!url) return null;
  return {
    id: keptId(raw, keepIds),
    name: text(raw.name ?? raw.title, LIMITS.name) || hostOf(url),
    url,
    description: text(raw.description, LIMITS.description),
    icon: safeIcon(raw.icon)
  };
}

export function normalizeGroup(raw, { keepIds = false } = {}) {
  if (!isObject(raw)) return { group: null, skipped: 0 };
  const items = raw.links ?? raw.tiles ?? raw.items;
  const list = Array.isArray(items) ? items : [];
  const links = list.map((item) => normalizeLink(item, { keepIds })).filter(Boolean);
  return {
    group: {
      id: keptId(raw, keepIds),
      name: text(raw.name ?? raw.title, LIMITS.group) || UNTITLED_GROUP,
      collapsed: raw.collapsed === true,
      private: raw.private === true,
      links
    },
    skipped: list.length - links.length
  };
}

export function normalizeBoard(raw, { keepIds = false } = {}) {
  const source = Array.isArray(raw) ? { groups: raw } : raw;
  if (!isObject(source) || !Array.isArray(source.groups)) {
    throw new ImportError("The file has no list of groups (the groups field)");
  }
  let skipped = 0;
  const groups = [];
  for (const item of source.groups) {
    const { group, skipped: lost } = normalizeGroup(item, { keepIds });
    skipped += lost;
    if (group) groups.push(group);
    else skipped += 1;
  }
  return { board: { groups }, skipped };
}

export function normalizeSettings(raw) {
  const source = isObject(raw) ? raw : {};
  const settings = { ...DEFAULT_SETTINGS };
  for (const [key, options] of Object.entries(CHOICES)) {
    if (options.includes(source[key])) settings[key] = source[key];
  }
  if (typeof source.clock === "boolean") settings.clock = source.clock;
  if (typeof source.topSites === "boolean") settings.topSites = source.topSites;
  if (typeof source.privacy === "boolean") settings.privacy = source.privacy;
  if (typeof source.topSitesPrivate === "boolean") settings.topSitesPrivate = source.topSitesPrivate;
  const count = source.topSitesCount;
  if (Number.isInteger(count) && count >= TOP_SITES_COUNT.min && count <= TOP_SITES_COUNT.max) settings.topSitesCount = count;
  const hidden = Array.isArray(source.topSitesHidden) ? source.topSitesHidden.map(safeUrl).filter(Boolean) : [];
  settings.topSitesHidden = [...new Set(hidden)].slice(-LIMITS.hiddenSites);
  return settings;
}

export function loadStoredBoard(raw) {
  try {
    return normalizeBoard(raw, { keepIds: true }).board;
  } catch {
    return emptyBoard();
  }
}

export function parseImport(content) {
  let data;
  try {
    data = JSON.parse(content);
  } catch {
    throw new ImportError("The file is not valid JSON");
  }
  const { board, skipped } = normalizeBoard(data);
  const settings = isObject(data) && isObject(data.settings) ? normalizeSettings(data.settings) : null;
  const links = board.groups.reduce((sum, group) => sum + group.links.length, 0);
  return { board, settings, stats: { groups: board.groups.length, links, skipped } };
}

function sharedSettings(settings) {
  const shared = normalizeSettings(settings);
  delete shared.topSitesHidden;
  return shared;
}

export function exportData(board, settings) {
  return {
    app: EXPORT_APP,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    settings: sharedSettings(settings),
    groups: board.groups.map((group) => ({
      name: group.name,
      collapsed: group.collapsed,
      private: group.private === true,
      links: group.links.map(({ name, url, description, icon }) => ({ name, url, description, icon }))
    }))
  };
}
