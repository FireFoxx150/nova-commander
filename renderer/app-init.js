'use strict';
/* Nova Commander — renderer. Boot. Loaded last of the app-*.js files; waits for tools.js on DOMContentLoaded. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Boot
 * ======================================================= */
async function init() {
  const saved = loadState();
  if (saved) {
    // Extra windows take the shared part, plus a saved layout if one was asked for.
    if (!MAIN_WIN) {
      const layout = (saved.savedWindows || []).find((w) => w.name === QUERY.get('saved'));
      Object.assign(saved, { dual: true, info: false, split: 0.5, active: 0, panes: null }, layout || {});
    }
    for (const k of ['savedWindows', 'tabSets', 'notes', 'folderBg', 'folderIcons', 'typeIcons', 'todos', 'recentDest', 'collapsed', 'rules', 'autoMountDrives']) if (saved[k]) state[k] = saved[k];
    syncIcons();
    state.dual = saved.dual ?? true;
    state.info = saved.info ?? true;
    state.showHidden = !!saved.showHidden;
    state.split = saved.split || 0.5;
    state.active = saved.active || 0;
    state.settings = { ...DEFAULT_SETTINGS, ...(saved.settings || {}), keys: { ...(saved.settings?.keys || {}) }, columns: { ...DEFAULT_SETTINGS.columns, ...(saved.settings?.columns || {}) } };
    if (Array.isArray(saved.favGroups) && saved.favGroups.length) state.favGroups = saved.favGroups;
    else if (Array.isArray(saved.favorites)) state.favGroups = [{ name: 'Favorites', items: saved.favorites.map((p) => ({ path: p })) }]; // pre-1.2 format
    state.recent = Array.isArray(saved.recent) ? saved.recent : [];
    state.savedSearches = Array.isArray(saved.savedSearches) ? saved.savedSearches : [];
    state.dropList = Array.isArray(saved.dropList) ? saved.dropList : [];
    if (saved.v !== STYLE_VERSION) {
      // First run with the current dark style: switch to its defaults.
      state.info = false;
      saved.theme = 0;
      for (const sp of saved.panes || []) for (const t of sp.tabs || []) t.view = 'details';
    }
  }
  applySettings();
  for (const t of await api.userThemes()) THEMES.push([t.base, t.name, t.vars]);
  setTheme(saved?.theme ?? 0);
  syncToggles();
  updateUndoBtn();

  const [, tags] = await Promise.all([loadPlaces(), api.tags()]);
  if (MAIN_WIN) autoMountDrives();
  state.tags = tags || {};
  const downloads = state.places.find((p) => p.id === 'downloads')?.path || HOME;
  for (let i = 0; i < 2; i++) {
    const s = saved?.panes?.[i];
    const tabs = s?.tabs?.length ? s.tabs.map((t) => Object.assign(newTab(t.path, t.view, t.sort), { alias: t.alias || '', aliasPath: t.aliasPath || '' })) : [newTab(i === 0 ? HOME : downloads)];
    const pane = { index: i, el: $('#pane' + i), tabs, activeTab: Math.min(s?.activeTab || 0, tabs.length - 1), closed: [], gridSize: s?.gridSize };
    state.panes.push(pane);
    buildPane(pane);
  }
  applySplit();
  bindChrome();
  bindTerminal();
  refreshCloud();

  await Promise.all(state.panes.map(async (pane) => {
    if (pane.index === 1 && !state.dual) return;
    const tab = tabOf(pane);
    const okNav = await navigate(pane, tab, tab.path, { push: false });
    if (!okNav) await navigate(pane, tab, HOME, { push: false });
  }));
  renderAll();
  initTools();
  // A folder handed to the app (command line, "open folder" from the desktop) opens in a new tab.
  const open = (p) => openPathInTab(p);
  api.onOpenPath(open);
  if (QUERY.get('path')) open(QUERY.get('path'));
}

// Wait for tools.js (loaded after this file) before starting.
document.addEventListener('DOMContentLoaded', init);
