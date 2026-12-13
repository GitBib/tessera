import { cacheLayout } from "./js/layout-cache.js";
import { addToInbox } from "./js/ops.js";
import { loadStoredBoard, normalizeLink, normalizeSettings } from "./js/schema.js";
import { loadBoard, loadSettings, saveBoard } from "./js/store.js";
import { clearTopSitesCache } from "./js/top-sites.js";

const MENU_ID = "tessera-add";
const BADGE_MS = 1800;

async function createMenus() {
  await browser.menus.removeAll();
  browser.menus.create({
    id: MENU_ID,
    title: "Add to Tessera",
    contexts: ["page", "tab", "link"]
  });
}

function linkFromClick(info, tab) {
  if (info.linkUrl) {
    return normalizeLink({ url: info.linkUrl, name: info.linkText || "" });
  }
  const url = tab?.url || info.pageUrl;
  const favicon = typeof tab?.favIconUrl === "string" && tab.favIconUrl.startsWith("data:image/") ? tab.favIconUrl : "";
  return normalizeLink({ url, name: tab?.title || "", icon: favicon });
}

async function flashBadge(tabId, text) {
  if (tabId === undefined || tabId < 0) return;
  await browser.action.setBadgeBackgroundColor({ color: "#2B4DA3", tabId });
  await browser.action.setBadgeText({ text, tabId });
  setTimeout(() => browser.action.setBadgeText({ text: "", tabId }), BADGE_MS);
}

async function cacheStoredLayout() {
  const [board, settings] = await Promise.all([loadBoard(), loadSettings()]);
  cacheLayout({ board, settings });
}

browser.runtime.onInstalled.addListener(createMenus);
browser.runtime.onInstalled.addListener(cacheStoredLayout);
browser.permissions.onRemoved.addListener((removed) => {
  if (removed.permissions?.includes("topSites")) clearTopSitesCache();
});
browser.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  cacheLayout({
    board: changes.board ? loadStoredBoard(changes.board.newValue) : null,
    settings: changes.settings ? normalizeSettings(changes.settings.newValue) : null
  });
});
browser.runtime.onStartup.addListener(createMenus);

browser.menus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID) return;
  const link = linkFromClick(info, tab);
  if (!link) {
    await flashBadge(tab?.id, "✕");
    return;
  }
  const { board, added } = addToInbox(await loadBoard(), link);
  if (added) {
    await saveBoard(board);
    cacheLayout({ board });
  }
  await flashBadge(tab?.id, added ? "+1" : "✓");
});

browser.action.onClicked.addListener(() => {
  browser.tabs.create({ url: browser.runtime.getURL("board.html") });
});
