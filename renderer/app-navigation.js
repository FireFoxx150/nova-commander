'use strict';
/* Nova Commander — renderer. Navigation, history, selection and directory refresh. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Navigation
 * ======================================================= */
function chainFor(path) {
  const root = P.isInside(path, HOME) ? HOME : '/';
  const chain = [];
  let cur = path;
  for (;;) {
    chain.unshift(cur);
    if (cur === root || cur === '/') break;
    cur = P.dirname(cur);
  }
  return chain;
}

async function navigate(pane, tab, path, { push = true, select = null, openSelected = true } = {}) {
  path = P.expand(path);
  const token = ++tab.token;
  const res = await api.list(path);
  if (token !== tab.token) return false;
  if (!res.ok) { toast(`Can't open ${P.display(path)} — ${res.error}`, 'error'); return false; }

  let cols;
  if (tab.view === 'columns') {
    const chain = chainFor(path);
    const lists = await Promise.all(chain.slice(0, -1).map((p) => api.list(p)));
    if (token !== tab.token) return false;
    cols = chain.map((p, i) => makeCol(p, i === chain.length - 1 ? res : lists[i]));
    for (let i = 0; i < cols.length - 1; i++) { cols[i].sel.add(chain[i + 1]); cols[i].cursor = cols[i].anchor = chain[i + 1]; }
  } else {
    cols = [makeCol(path, res)];
  }
  tab.columns = cols;
  tab.focusCol = cols.length - 1;
  tab.filter = '';
  tab.loaded = true;
  const last = cols[cols.length - 1];
  if (select && last.map.has(select)) {
    last.sel = new Set([select]);
    last.cursor = last.anchor = select;
    if (tab.view === 'columns' && openSelected && last.map.get(select).isDir) {
      const r = await api.list(select);
      if (token !== tab.token) return false;
      tab.columns.push(makeCol(select, r));
    }
  }
  syncPath(tab);
  addRecent(path);
  tab.lastUsed = Date.now();
  if (push && tab.history[tab.hIndex] !== path) {
    tab.history = tab.history.slice(0, tab.hIndex + 1);
    tab.history.push(path);
    tab.hIndex = tab.history.length - 1;
  }
  if (tabOf(pane) === tab) {
    if (pane.search.open) closeSearch(pane); // navigating shows the folder again
    renderPane(pane);
    scrollParentsToEnd(pane);
    ensureCursorVisible(pane);
    updatePreview();
  }
  renderSidebarCurrent();
  updateWatch();
  saveState();
  return true;
}

function openChild(pane, tab, k, dir, delay = 0, focusChild = false) {
  const token = ++tab.token;
  const run = async () => {
    if (token !== tab.token) return;
    const res = await api.list(dir);
    if (token !== tab.token) return;
    const col = tab.columns[k];
    if (!col || col.sel.size !== 1 || !col.sel.has(dir)) return;
    tab.columns.length = k + 1;
    tab.columns.push(makeCol(dir, res));
    if (res.ok) addRecent(dir);
    if (focusChild) tab.focusCol = k + 1;
    syncPath(tab);
    if (tabOf(pane) === tab) { renderPane(pane); scrollParentsToEnd(pane); }
    updatePreview();
    renderSidebarCurrent();
    updateWatch();
    saveState();
  };
  if (delay) setTimeout(run, delay); else run();
}

function goUp(pane = activePane()) {
  const tab = tabOf(pane);
  const cur = currentDir(tab);
  if (cur === '/') return;
  navigate(pane, tab, P.dirname(cur), { select: cur, openSelected: false });
}
function goHistory(pane, delta) {
  const tab = tabOf(pane);
  const i = tab.hIndex + delta;
  if (i < 0 || i >= tab.history.length) return;
  tab.hIndex = i;
  navigate(pane, tab, tab.history[i], { push: false });
}

function selectEntry(pane, tab, k, path, { ctrl = false, shift = false, delay = 0, focusChild = false } = {}) {
  const col = tab.columns[k];
  if (!col) return;
  setActivePane(pane.index, false);
  tab.focusCol = k;
  if (ctrl) {
    if (col.sel.has(path)) col.sel.delete(path); else col.sel.add(path);
    col.cursor = col.anchor = path;
  } else if (shift && col.anchor) {
    const vis = visible(tab, col).map((e) => e.path);
    let a = vis.indexOf(col.anchor);
    const b = vis.indexOf(path);
    if (a < 0) a = b;
    const [lo, hi] = a < b ? [a, b] : [b, a];
    col.sel = new Set(vis.slice(lo, hi + 1));
    col.cursor = path;
  } else {
    col.sel = new Set([path]);
    col.cursor = col.anchor = path;
  }
  if (tab.view === 'columns') {
    const entry = col.map.get(path);
    const next = tab.columns[k + 1];
    const single = col.sel.size === 1 && col.sel.has(path) && entry?.isDir;
    const keep = single && next && next.path === path;
    if (keep && focusChild) tab.focusCol = k + 1;
    if (!keep) {
      tab.columns.length = k + 1;
      tab.token++; // cancel pending child loads
      if (single) openChild(pane, tab, k, path, delay, focusChild);
    }
  }
  syncPath(tab);
  if (!patchGridSel(pane)) renderPane(pane);
  ensureCursorVisible(pane);
  updatePreview();
  renderSidebarCurrent();
}
// Grid view: a selection change only swaps the sel/cursor classes, so the thumbnails aren't redrawn.
function patchGridSel(pane) {
  const tab = tabOf(pane);
  const col = tab.columns.at(-1);
  const body = pane.listEl.querySelector(':scope > .list-body.grid');
  if (!body || tab.view !== 'grid' || tab.columns.length !== 1 || !col?.shownPaths || body.dataset.path !== col.path || body.querySelector(':scope > .empty')) return false;
  const focused = activePane() === pane && tab.focusCol === 0;
  body.classList.toggle('focused', focused);
  const rows = new Map([...body.querySelectorAll(':scope > .row[data-path]')].map((el) => [el.dataset.path, el]));
  for (const el of body.querySelectorAll(':scope > .row.sel, :scope > .row.cursor')) el.classList.remove('sel', 'cursor');
  for (const path of col.sel) rows.get(path)?.classList.add('sel');
  const cur = rows.get(col.cursor);
  if (cur && focused && (col.sel.size > 1 || !col.sel.has(col.cursor))) cur.classList.add('cursor');
  renderHeadInfo(pane);
  return true;
}

function activateEntry(pane, tab, k, path) {
  const e = tab.columns[k]?.map.get(path);
  if (!e) return;
  if (e.isDir) navigate(pane, tab, path);
  else openFile(path);
}

async function openFile(p) {
  const r = await api.open(p);
  if (!r.ok) toast(`Couldn't open “${P.basename(p)}” — ${r.error}`, 'error');
}

/* =========================================================
 * Refresh & watching
 * ======================================================= */
async function refreshDir(dir) {
  gitCache.delete(dir);
  folderGen++; // folder compare marks are read again
  const res = await api.list(dir);
  const touched = new Set();
  for (const pane of state.panes) {
    for (const tab of pane.tabs) {
      const k = tab.columns.findIndex((c) => c.path === dir);
      if (k < 0) continue;
      const col = tab.columns[k];
      if (!res.ok) {
        touched.add(pane);
        if (res.code === 'ENOENT') {
          tab.columns.length = k;
          if (!tab.columns.length) { navigate(pane, tab, P.dirname(dir), { push: false }); continue; }
          tab.focusCol = Math.min(tab.focusCol, tab.columns.length - 1);
          tab.columns[tab.columns.length - 1].sel.delete(dir);
        } else col.error = res.error;
        syncPath(tab);
        continue;
      }
      // Same listing as last time: nothing to redraw, so the thumbnails don't reload.
      const sigOf = (list) => list.map((e) => `${e.path}|${e.size}|${e.mtime}`).join('\n');
      const sig = sigOf(res.entries);
      if ((col.sig ?? sigOf(col.entries)) === sig) { col.sig = sig; continue; } // a folder's first refresh compares with what was loaded
      touched.add(pane);
      col.sig = sig;
      col.entries = res.entries;
      col.map = new Map(res.entries.map((e) => [e.path, e]));
      col.error = null;
      for (const p of [...col.sel]) if (!col.map.has(p)) col.sel.delete(p);
      if (col.cursor && !col.map.has(col.cursor)) col.cursor = null;
      if (col.anchor && !col.map.has(col.anchor)) col.anchor = null;
      const next = tab.columns[k + 1];
      if (next && !col.map.has(next.path)) {
        tab.columns.length = k + 1;
        tab.focusCol = Math.min(tab.focusCol, k);
      }
      syncPath(tab);
    }
  }
  for (const pane of touched) if (!pane.renaming && !patchGrid(pane)) renderPane(pane);
  if (touched.size) { updatePreview(true); updateWatch(); }
}
async function refreshDirs(dirs) {
  invalidateSizes([...dirs]);
  for (const d of new Set(dirs)) await refreshDir(d);
}

function updateWatch() {
  const dirs = new Set();
  for (const pane of visiblePanes()) for (const c of tabOf(pane).columns) dirs.add(c.path);
  api.watch([...dirs]);
}

