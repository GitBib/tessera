import { askGroupName, confirmAction, hideToast, toast, wireGroupForm } from "./dialogs.js";
import { wireDragAndDrop } from "./dnd.js";
import { glyph } from "./dom.js";
import { cacheLayout, cachedBoardAndSettings, cachedTopSitesShown, cacheTopSitesShown } from "./layout-cache.js";
import * as ops from "./ops.js";
import { applyFilter, renderBoard, visibleGroups } from "./render.js";
import { DEFAULT_SETTINGS, emptyBoard, loadStoredBoard, normalizeLink, normalizeSettings } from "./schema.js";
import { fillSettingsForm, openImportPicker, openSettings, showSettingsError, wireSettings } from "./settings-dialog.js";
import { loadBoard, loadSettings, saveBoard, saveSettings, watchStorage } from "./store.js";
import { countLinks } from "./text.js";
import { openTileDialog, wireTileDialog } from "./tile-dialog.js";
import {
  canReadTopSites,
  clearTopSitesCache,
  loadTopSites,
  matchTopSitesCache,
  privateHosts,
  readTopSitesCache,
  releaseTopSites,
  requestTopSites,
  showsTopSites,
  topSitesQuery,
  isPrivateWindow,
  watchTopSitesPermission,
  writeTopSitesCache
} from "./top-sites.js";

const app = {
  board: emptyBoard(),
  settings: { ...DEFAULT_SETTINGS },
  topSites: [],
  topSitesTicket: 0,
  topSitesPending: false,
  topSitesPlaceholder: 0,
  confirmed: false,
  editing: false,
  revs: new Map()
};

const root = document.getElementById("board");
const search = document.getElementById("search");
const editToggle = document.getElementById("edit-toggle");
const privacyToggle = document.getElementById("privacy-toggle");

function concealPrivate() {
  hideToast();
  search.value = "";
  for (const dialog of document.querySelectorAll("dialog[open]")) {
    if (dialog.id !== "settings-dialog") dialog.close();
  }
}

function hidesShownGroup(next) {
  if (!app.settings.privacy) return false;
  const shown = new Set(shownGroups().map((group) => group.id));
  return next.groups.some((group) => group.private && shown.has(group.id));
}

function applySettings(settings) {
  const hiding = settings.privacy && !app.settings.privacy;
  app.settings = settings;
  if (hiding) concealPrivate();
  const html = document.documentElement;
  html.dataset.theme = settings.theme;
  html.dataset.size = settings.tileSize;
  html.dataset.clock = settings.clock ? "on" : "off";
  cacheLayout({ settings });
  fillSettingsForm(settings);
  updatePrivacyToggle();
  if (!showsTopSites(settings)) app.topSites = [];
}

function updatePrivacyToggle() {
  const on = app.settings.privacy;
  const label = on ? "Turn off privacy mode" : "Turn on privacy mode";
  privacyToggle.replaceChildren(glyph(on ? "eyeOff" : "eye"));
  privacyToggle.title = on ? `${label}: hidden groups are back` : `${label}: hide private groups`;
  privacyToggle.setAttribute("aria-label", label);
  privacyToggle.setAttribute("aria-pressed", String(on));
  privacyToggle.classList.toggle("active", on);
}

function togglePrivacy() {
  changeSettings({ ...app.settings, privacy: !app.settings.privacy });
}

function shownGroups() {
  return visibleGroups(app.board, app.settings);
}

function updateEditToggle() {
  editToggle.replaceChildren(glyph(app.editing ? "check" : "edit"), app.editing ? "Done" : "Edit");
  editToggle.setAttribute("aria-pressed", String(app.editing));
  editToggle.classList.toggle("primary", app.editing);
  const empty = app.board.groups.length ? "no" : "yes";
  editToggle.hidden = empty === "yes" && !app.editing;
  document.documentElement.dataset.empty = empty;
  cacheLayout({ board: app.board });
  document.body.classList.toggle("editing", app.editing);
}

function render() {
  renderBoard(root, {
    board: app.board,
    settings: app.settings,
    editing: app.editing,
    actions,
    topSites: app.topSites,
    placeholder: app.topSitesPlaceholder
  });
  applyFilter(root, search.value);
  updateEditToggle();
  updatePrivacyToggle();
}

async function commit(board, message, restore = null) {
  if (stillLoading()) return;
  app.board = board;
  render();
  if (app.settings.privacy) refreshTopSites();
  const rev = crypto.randomUUID();
  app.revs.set(rev, board);
  try {
    await saveBoard(board, rev);
  } catch (error) {
    app.revs.delete(rev);
    throw error;
  }
  if (!message) return;
  toast(message, restore ? { label: "Undo", run: () => commit(restore(app.board), "Restored") } : null);
}

function deleteLink(linkId) {
  const found = ops.findLink(app.board, linkId);
  if (!found) return;
  const { group, index, link } = structuredClone(found);
  return commit(ops.removeLink(app.board, linkId), "Tile deleted", (current) => ops.restoreLink(current, group, index, link));
}

async function editLink(link, groupId) {
  if (stillLoading()) return;
  const result = await openTileDialog({ groups: shownGroups(), groupId, link });
  if (!result) return;
  if (result.deleted) {
    await deleteLink(link.id);
    return;
  }
  let board = app.board;
  let targetId = result.groupId;
  const groupName = result.newGroupName || (board.groups.some((group) => group.id === targetId) ? null : result.groupName);
  if (groupName) {
    const created = ops.addGroup(board, groupName);
    board = created.board;
    targetId = created.group.id;
  }
  board = ops.saveLink(board, targetId, { ...result.link, id: link?.id });
  await commit(board, link?.id ? "Tile saved" : "Tile added");
}

const actions = {
  onAddLink: (groupId) => editLink(null, typeof groupId === "string" ? groupId : shownGroups()[0]?.id),
  onEditLink: (linkId) => {
    const found = ops.findLink(app.board, linkId);
    if (found) editLink(found.link, found.group.id);
  },
  onRemoveLink: deleteLink,
  onAddGroup: async () => {
    if (stillLoading()) return;
    const name = await askGroupName({ title: "New group" });
    if (name) await commit(ops.addGroup(app.board, name).board);
  },
  onRenameGroup: async (groupId) => {
    const group = app.board.groups.find((item) => item.id === groupId);
    const name = group && (await askGroupName({ title: "Rename group", value: group.name }));
    if (name) await commit(ops.renameGroup(app.board, groupId, name));
  },
  onMoveGroup: (groupId, delta) => {
    const shown = shownGroups();
    const neighbor = shown[shown.findIndex((group) => group.id === groupId) + delta];
    if (!neighbor) return;
    const indexOf = (id) => app.board.groups.findIndex((group) => group.id === id);
    commit(ops.moveGroup(app.board, groupId, indexOf(neighbor.id) - indexOf(groupId)));
  },
  onTogglePrivate: (groupId) => {
    const group = app.board.groups.find((item) => item.id === groupId);
    if (!group) return;
    const hidden = !group.private;
    commit(ops.setPrivate(app.board, groupId, hidden), hidden ? "The group will hide in privacy mode" : "The group stays visible in privacy mode");
  },
  onHideTopSite: (link) => {
    if (stillLoading()) return;
    const hidden = [...app.settings.topSitesHidden.filter((url) => url !== link.url), link.url];
    storeSettings({ ...app.settings, topSitesHidden: hidden });
    toast("Site hidden from frequently visited", {
      label: "Undo",
      run: () => storeSettings({ ...app.settings, topSitesHidden: app.settings.topSitesHidden.filter((url) => url !== link.url) })
    });
  },
  onRemoveGroup: async (groupId) => {
    const group = app.board.groups.find((item) => item.id === groupId);
    if (!group) return;
    if (group.links.length) {
      const ok = await confirmAction({
        title: `Delete “${group.name}”?`,
        text: `The group and its ${countLinks(group.links.length)} will be removed from the board.`
      });
      if (!ok) return;
    }
    const index = app.board.groups.findIndex((item) => item.id === groupId);
    if (index === -1) return;
    const snapshot = structuredClone(app.board.groups[index]);
    await commit(ops.removeGroup(app.board, groupId), "Group deleted", (current) => ops.restoreGroup(current, snapshot, index));
  },
  onToggleGroup: (groupId) => {
    const group = app.board.groups.find((item) => item.id === groupId);
    if (group) commit(ops.setCollapsed(app.board, groupId, !group.collapsed));
  },
  onImport: () => {
    if (stillLoading()) return;
    openSettings(app.settings);
    openImportPicker();
  }
};

function currentTopSitesQuery(settings) {
  return topSitesQuery(settings, settings.privacy ? privateHosts(app.board) : []);
}

async function readTopSites(settings) {
  if (!showsTopSites(settings)) return { links: [] };
  const query = currentTopSitesQuery(settings);
  try {
    const { links, complete } = await loadTopSites(query);
    return complete ? { links, query } : { links };
  } catch {
    return { links: [] };
  }
}

async function refreshTopSites() {
  const ticket = ++app.topSitesTicket;
  const { links, query } = await readTopSites(app.settings);
  if (ticket !== app.topSitesTicket) return;
  if (query) {
    writeTopSitesCache(query, links);
    cacheTopSitesShown(links.length);
  }
  if (!app.topSitesPlaceholder && JSON.stringify(links) === JSON.stringify(app.topSites)) return;
  app.topSites = links;
  app.topSitesPlaceholder = 0;
  render();
}

function stillLoading() {
  if (app.confirmed) return false;
  toast("The board is still loading, try again in a moment");
  return true;
}

function storeSettings(settings) {
  if (stillLoading()) return;
  applySettings(settings);
  render();
  saveSettings(settings);
  refreshTopSites();
}

function reportSettingsProblem(message) {
  if (document.getElementById("settings-dialog").open) showSettingsError(message);
  else toast(message);
}

function changeSettings(next) {
  if (stillLoading()) {
    fillSettingsForm(app.settings);
    return;
  }
  const settings = app.topSitesPending ? { ...next, topSites: app.settings.topSites } : next;
  if (settings.topSites && !app.settings.topSites) {
    app.topSitesPending = true;
    requestTopSites()
      .catch(() => false)
      .then((granted) => {
        app.topSitesPending = false;
        storeSettings({ ...app.settings, topSites: granted });
        if (!granted) reportSettingsProblem("Firefox did not allow access to frequently visited sites");
      });
    return;
  }
  if (!settings.topSites && app.settings.topSites) {
    releaseTopSites().catch(() => {});
    clearTopSitesCache();
  }
  storeSettings(settings);
}

function importBoard(mode, data) {
  if (mode === "replace") {
    if (data.settings) {
      const { topSites, privacy, topSitesHidden } = app.settings;
      changeSettings({ ...data.settings, topSites, privacy, topSitesHidden });
    }
    commit(data.board, `Imported ${countLinks(data.stats.links)}`);
    return;
  }
  const { board, added } = ops.mergeBoards(app.board, data.board);
  commit(board, added ? `Added ${countLinks(added)}` : "Nothing new to add");
}

function isTyping(target) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

function wireKeyboard() {
  document.addEventListener("keydown", (event) => {
    if (document.querySelector("dialog[open]") || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "/" && !isTyping(event.target)) {
      event.preventDefault();
      search.focus();
      search.select();
    }
  });
  search.addEventListener("input", () => applyFilter(root, search.value));
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && search.value.trim()) {
      event.preventDefault();
      applyFilter(root, search.value)?.click();
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (search.value) {
        search.value = "";
        applyFilter(root, "");
      } else {
        search.blur();
      }
    } else if (event.key === "ArrowDown") {
      const first = applyFilter(root, search.value);
      if (first) {
        event.preventDefault();
        first.focus();
      }
    }
  });
}

function allowedSettings(stored, permitted) {
  return stored.topSites && !permitted ? { ...stored, topSites: false } : stored;
}

function showBoard(board, settings, topCache) {
  if (hidesShownGroup(board)) concealPrivate();
  app.board = board;
  applySettings(settings);
  const cached = showsTopSites(settings) ? matchTopSitesCache(topCache, currentTopSitesQuery(settings)) : null;
  app.topSites = cached ? cached.links : [];
  app.topSitesPlaceholder =
    !cached && showsTopSites(settings) ? Math.min(cachedTopSitesShown(settings.topSitesCount), settings.topSitesCount) : 0;
  render();
  return cached;
}

async function init() {
  wireTileDialog();
  wireGroupForm();
  wireSettings({
    getState: () => ({ board: app.board, settings: app.settings }),
    onSettings: changeSettings,
    onImport: importBoard,
    onClear: () => {
      const previous = structuredClone(app.board);
      return commit(emptyBoard(), "Board cleared", (current) => ops.restoreBoard(current, previous));
    }
  });
  wireDragAndDrop(root, {
    isEditing: () => app.editing,
    onMove: (linkId, groupId, index) => commit(ops.moveLink(app.board, linkId, groupId, index)),
    onDropUrl: (groupId, url, title) => {
      const link = normalizeLink({ url, name: title });
      if (!link) {
        toast("Only http and https links can be added");
        return;
      }
      editLink({ ...link, id: undefined }, groupId || shownGroups()[0]?.id);
    }
  });
  wireKeyboard();
  document.getElementById("open-settings").append(glyph("settings"));
  document.getElementById("open-settings").addEventListener("click", () => {
    if (!stillLoading()) openSettings(app.settings);
  });
  privacyToggle.addEventListener("click", togglePrivacy);
  editToggle.addEventListener("click", () => {
    if (stillLoading()) return;
    app.editing = !app.editing;
    render();
  });

  const pending = {};
  let drawn = false;
  const onBoard = (next, rev) => {
    const own = rev ? app.revs.get(rev) : undefined;
    if (own) {
      app.revs.delete(rev);
      if (app.board === own || app.revs.size) return;
    }
    if (hidesShownGroup(next)) concealPrivate();
    app.board = next;
    render();
    if (app.settings.privacy) refreshTopSites();
  };
  const onSettings = (next) => {
    applySettings(next);
    render();
    refreshTopSites();
  };
  watchStorage({
    onBoard: (next, rev) => {
      if (app.confirmed) return onBoard(next, rev);
      pending.board = next;
      if (drawn) onBoard(next);
    },
    onSettings: (next) => {
      if (app.confirmed) return onSettings(next);
      pending.settings = next;
      if (drawn) onSettings(next);
    }
  });

  const reading = Promise.all([loadBoard(), loadSettings()]);
  const topCache = await readTopSitesCache();
  const permittedEarly = await canReadTopSites();
  const copy = isPrivateWindow() ? null : cachedBoardAndSettings();
  let cached = null;
  if (copy) {
    const earlyStored = pending.settings ?? normalizeSettings(copy.settings);
    cached = showBoard(pending.board ?? loadStoredBoard(copy.board), allowedSettings(earlyStored, permittedEarly), topCache);
    drawn = true;
  }
  const [readBoard, readSettings] = await reading;
  const permitted = await canReadTopSites();
  const board = pending.board ?? readBoard;
  const stored = pending.settings ?? readSettings;
  const settings = allowedSettings(stored, permitted);
  if (!drawn || JSON.stringify([app.board, app.settings]) !== JSON.stringify([board, settings])) {
    cached = showBoard(board, settings, topCache);
  }
  app.confirmed = true;
  if (stored.topSites && !settings.topSites) {
    saveSettings(settings);
    clearTopSitesCache();
  }

  watchTopSitesPermission(async () => {
    if (app.settings.topSites && !(await canReadTopSites())) {
      clearTopSitesCache();
      storeSettings({ ...app.settings, topSites: false });
      return;
    }
    refreshTopSites();
  });

  if (!cached?.fresh) await refreshTopSites();
  if (location.hash === "#settings") openSettings(app.settings);
}

init();
