'use strict';
/* Nova Commander — renderer. Tabs, view toggles and the dual-pane and compare switches. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Tabs, view, toggles
 * ======================================================= */
async function addTab(pane, path, activate = true) {
  const t = newTab(path || currentDir(tabOf(pane)), tabOf(pane)?.view || 'columns', tabOf(pane)?.sort);
  pane.tabs.push(t);
  if (activate) pane.activeTab = pane.tabs.length - 1;
  renderPane(pane);
  await navigate(pane, t, t.path, { push: false });
}
// Closed tabs are remembered per pane so Ctrl+Shift+T can bring them back.
function rememberClosed(pane, tab, index) {
  pane.closed.push({ path: tab.path, view: tab.view, sort: tab.sort, history: tab.history, hIndex: tab.hIndex, index });
  if (pane.closed.length > 25) pane.closed.shift();
}
function closeTab(pane, i) {
  if (pane.tabs.length <= 1) return;
  rememberClosed(pane, pane.tabs[i], i);
  pane.tabs.splice(i, 1);
  if (pane.activeTab >= pane.tabs.length) pane.activeTab = pane.tabs.length - 1;
  else if (i < pane.activeTab) pane.activeTab--;
  activateTab(pane, pane.activeTab);
}
function closeOtherTabs(pane, keep) {
  if (pane.tabs.length <= 1) return;
  pane.tabs.forEach((t, i) => { if (i !== keep) rememberClosed(pane, t, i); });
  pane.tabs = [pane.tabs[keep]];
  activateTab(pane, 0);
}
function closeTabsRight(pane, i) {
  const gone = pane.tabs.splice(i + 1);
  gone.forEach((t, j) => rememberClosed(pane, t, i + 1 + j));
  activateTab(pane, Math.min(pane.activeTab, i));
}
async function reopenTab(pane) {
  const c = pane.closed.pop();
  if (!c) { toast('No recently closed tabs'); return; }
  const t = newTab(c.path, c.view, c.sort);
  t.history = c.history;
  t.hIndex = c.hIndex;
  const at = Math.min(c.index, pane.tabs.length);
  pane.tabs.splice(at, 0, t);
  pane.activeTab = at;
  renderPane(pane);
  if (!(await navigate(pane, t, c.path, { push: false }))) await navigate(pane, t, HOME, { push: false });
}
function tabMenu(x, y, pane, i) {
  const t = pane.tabs[i];
  const many = pane.tabs.length > 1;
  showMenu(x, y, [
    { label: 'New tab', icon: 'tab', key: kb('newTab'), act: () => addTab(pane) },
    { label: 'Duplicate tab', icon: 'duplicate', act: () => addTab(pane, t.path) },
    { label: 'Rename tab…', icon: 'rename', key: kb('renameTab'), act: () => renameTab(pane, i) },
    ...(state.dual ? [{ label: 'Open in other pane', icon: 'moveRight', act: () => addTab(otherPane(), t.path) }] : []),
    '-',
    { label: 'Close tab', icon: 'x', key: kb('closeTab'), disabled: !many, act: () => closeTab(pane, i) },
    { label: 'Close other tabs', icon: 'x', disabled: !many, act: () => closeOtherTabs(pane, i) },
    { label: 'Close tabs to the right', icon: 'x', disabled: i === pane.tabs.length - 1, act: () => closeTabsRight(pane, i) },
    { label: 'Reopen closed tab', icon: 'undoTab', key: kb('reopenTab'), disabled: !pane.closed.length, act: () => reopenTab(pane) },
    { label: 'Close tabs unused for an hour', icon: 'x', key: kb('closeStale'), act: () => closeStaleTabs(pane) },
    { label: 'New tab from clipboard path', icon: 'clipboard', key: kb('pasteTab'), act: pasteTab },
    '-',
    { label: 'Copy folder path', icon: 'link', act: () => copyPaths([t.path]) },
    { label: 'Add to Favorites', icon: 'star', act: () => addFavorites([t.path]) },
  ]);
}
function activateTab(pane, i) {
  pane.activeTab = i;
  const tab = tabOf(pane);
  tab.lastUsed = Date.now();
  if (!tab.loaded) navigate(pane, tab, tab.path, { push: false });
  renderPane(pane);
  scrollParentsToEnd(pane);
  updateWatch();
  updatePreview();
  renderSidebarCurrent();
  saveState();
}
function setView(pane, view) {
  const tab = tabOf(pane);
  if (tab.view === view) return;
  const col = tab.columns[tab.focusCol];
  const sel = col && col.sel.size === 1 ? [...col.sel][0] : null;
  const dir = col ? col.path : currentDir(tab);
  tab.view = view;
  navigate(pane, tab, dir, { push: false, select: sel, openSelected: false });
}
function toggleHidden() {
  state.showHidden = !state.showHidden;
  syncToggles();
  for (const p of state.panes) renderPane(p);
  saveState();
}
function toggleDual() {
  state.dual = !state.dual;
  if (!state.dual) state.active = 0;
  syncToggles();
  applySplit();
  const p1 = state.panes[1];
  if (state.dual && !tabOf(p1).loaded) navigate(p1, tabOf(p1), tabOf(p1).path, { push: false });
  for (const p of state.panes) renderPane(p);
  updateWatch();
  updatePreview(true);
  saveState();
}
function toggleCompare() {
  state.compare = !state.compare;
  if (!state.dual && state.compare) toast('Turn on dual pane (Ctrl+D) to compare panes');
  for (const p of state.panes) renderPane(p);
  saveState();
}
function toggleInfo() {
  state.info = !state.info;
  syncToggles();
  for (const p of state.panes) if (p.statusEl) renderHeadInfo(p);
  updatePreview(true);
  saveState();
}
let userThemeVars = []; // CSS variables set by the current user theme, cleared when switching
function setTheme(i) {
  state.theme = ((i % THEMES.length) + THEMES.length) % THEMES.length;
  const [id, name, vars = {}] = THEMES[state.theme];
  const root = document.documentElement;
  for (const k of userThemeVars) root.style.removeProperty(k);
  userThemeVars = Object.keys(vars);
  for (const k of userThemeVars) root.style.setProperty(k, vars[k]);
  root.dataset.theme = id;
  $('#btn-theme').title = `Theme: ${name} (click to change)`;
  saveState();
}
function syncToggles() {
  $('#btn-hidden').classList.toggle('on', state.showHidden);
  $('#btn-dual').classList.toggle('on', state.dual);
  $('#btn-preview').classList.toggle('on', state.info);
  $('#panes').classList.toggle('single', !state.dual);
  document.body.classList.toggle('no-info', !state.info);
}
function applySplit() {
  // A lone pane must take all the space: a flex-grow below 1 would leave part of it empty.
  state.panes[0].el.style.flex = state.dual ? `${state.split} 1 0` : '1 1 0';
  state.panes[1].el.style.flex = `${1 - state.split} 1 0`;
}

