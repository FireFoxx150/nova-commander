'use strict';
/* Nova Commander — renderer. Search panel. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Recursive search (replaces the pane body while open)
 * ======================================================= */
// Values cycle through these in order when the search bar's size and age buttons are clicked.
const SEARCH_CYCLES = {
  minSize: [['any', 'Any size'], ['1M', 'Over 1 MB'], ['10M', 'Over 10 MB'], ['100M', 'Over 100 MB'], ['1G', 'Over 1 GB']],
  newer: [['any', 'Any date'], ['day', 'Last day'], ['week', 'Last week'], ['month', 'Last month'], ['year', 'Last year']],
};
function newSearch() {
  return {
    open: false, root: HOME, query: '', opts: { matchCase: false, regex: false, content: false, hidden: false, minSize: 'any', newer: 'any' },
    results: [], map: new Map(), sel: new Set(), cursor: null, anchor: null,
    id: null, running: false, dirs: 0, done: null, sort: { key: null, dir: 1 },
  };
}
function searchVisible(s) {
  if (!s.sort.key) return s.results;
  const { key, dir } = s.sort;
  return s.results.slice().sort((a, b) => {
    let r = 0;
    if (key === 'size') r = (a.size ?? -1) - (b.size ?? -1);
    else if (key === 'mtime') r = a.mtime - b.mtime;
    else if (key === 'dir') r = collator.compare(P.dirname(a.path), P.dirname(b.path));
    if (!r) r = collator.compare(a.name, b.name);
    return r * dir;
  });
}
const searchSel = (pane) => searchVisible(pane.search).filter((e) => pane.search.sel.has(e.path)).map((e) => e.path);

function openSearch(pane, root = currentDir(tabOf(pane))) {
  const s = pane.search;
  if (s.root !== root) {
    if (s.running) api.search.cancel(s.id);
    Object.assign(s, { root, results: [], map: new Map(), sel: new Set(), cursor: null, anchor: null, id: null, running: false, done: null });
  }
  s.open = true;
  pane.el.classList.add('searching');
  setActivePane(pane.index);
  renderSearch(pane);
  pane.sInput.focus();
  pane.sInput.select();
  updatePreview(true);
}
function closeSearch(pane) {
  const s = pane.search;
  if (s.running) api.search.cancel(s.id);
  s.open = false;
  pane.el.classList.remove('searching');
  if (document.activeElement === pane.sInput) pane.sInput.blur();
  updatePreview(true);
}
async function runSearch(pane) {
  const s = pane.search;
  const query = pane.sInput.value.trim();
  if (!query) return;
  if (s.running) api.search.cancel(s.id);
  const id = `s${++jobSeq}`;
  Object.assign(s, { id, query, results: [], map: new Map(), sel: new Set(), cursor: null, anchor: null, running: true, dirs: 0, done: null });
  renderSearch(pane);
  const r = await api.search.start(id, { root: s.root, query, ...s.opts });
  if (s.id !== id) return; // superseded by a newer search
  s.running = false;
  s.done = r;
  if (!r.ok) toast(r.error, 'error');
  renderSearch(pane);
}
api.search.onBatch(({ id, items, dirs }) => {
  const pane = state.panes.find((p) => p.search.id === id);
  if (!pane) return;
  const s = pane.search;
  s.dirs = dirs;
  for (const e of items) if (!s.map.has(e.path)) { s.results.push(e); s.map.set(e.path, e); }
  // Batches arrive quickly; coalesce re-renders.
  if (!pane.searchRenderT) pane.searchRenderT = setTimeout(() => { pane.searchRenderT = 0; renderSearch(pane); }, 120);
});
// Drop results that were moved or deleted.
function searchForget(paths) {
  for (const pane of state.panes) {
    const s = pane.search;
    if (!s.results.length) continue;
    const gone = (p) => paths.some((x) => P.isInside(p, x));
    const before = s.results.length;
    s.results = s.results.filter((e) => !gone(e.path));
    if (s.results.length === before) continue;
    s.map = new Map(s.results.map((e) => [e.path, e]));
    for (const p of [...s.sel]) if (!s.map.has(p)) s.sel.delete(p);
    if (s.cursor && !s.map.has(s.cursor)) s.cursor = null;
    renderSearch(pane);
  }
}

function highlightName(name, s) {
  if (s.opts.regex || s.opts.content || /[*?]/.test(s.query)) return esc(name);
  const i = s.opts.matchCase ? name.indexOf(s.query) : name.toLowerCase().indexOf(s.query.toLowerCase());
  if (i < 0 || !s.query) return esc(name);
  return `${esc(name.slice(0, i))}<mark>${esc(name.slice(i, i + s.query.length))}</mark>${esc(name.slice(i + s.query.length))}`;
}
function searchRowHtml(e, s) {
  const cls = ['row'];
  if (s.sel.has(e.path)) cls.push('sel');
  if (s.cursor === e.path && (s.sel.size > 1 || !s.sel.has(e.path))) cls.push('cursor');
  if (e.hidden) cls.push('hidden-file');
  if (tagOf(e.path)) cls.push('tagged');
  if (state.clipboard?.mode === 'cut' && state.clipboard.set.has(e.path)) cls.push('cut');
  const parent = P.dirname(e.path);
  const rel = parent === s.root ? '' : parent.slice(s.root === '/' ? 1 : s.root.length + 1);
  const age = ageInfo(e.mtime);
  return `<div class="${cls.join(' ')}" data-path="${esc(e.path)}" draggable="true"${tagStyle(e.path)}${e.isDir ? ` data-drop="${esc(e.path)}"` : ''}>`
    + `${rowIcon(e)}<span class="r-name">${highlightName(e.name, s)}${e.snippet ? `<span class="s-snip">${esc(e.snippet)}</span>` : ''}</span>`
    + `<span class="s-dir" title="${esc(parent)}">${esc(rel || '·')}</span>`
    + `<span class="c-age"><i style="background:${age.color}">${age.label}</i></span>`
    + `<span class="c-size">${e.isDir ? '' : fmtSize(e.size)}</span></div>`;
}
function renderSearch(pane) {
  const s = pane.search;
  if (!s?.open) return;
  pane.searchEl.querySelectorAll('[data-opt]').forEach((b) => b.classList.toggle('on', !!s.opts[b.dataset.opt]));
  pane.searchEl.querySelectorAll('[data-cycle]').forEach((b) => {
    const [, label] = SEARCH_CYCLES[b.dataset.cycle].find(([v]) => v === s.opts[b.dataset.cycle]);
    b.textContent = label;
    b.classList.toggle('on', s.opts[b.dataset.cycle] !== 'any');
  });
  $('.s-go', pane.searchEl).textContent = s.running ? 'Stop' : 'Search';
  pane.sInput.placeholder = s.opts.content ? 'Find text inside files' : s.opts.regex ? 'Regular expression for names' : 'Search names — * and ? work as wildcards';
  const where = P.display(s.root);
  let status;
  if (s.done?.tag) status = `${plural(s.results.length, 'item')} tagged ${TAGS[s.done.tag][0]}`;
  else if (s.running) status = `Searching ${where}… ${plural(s.results.length, 'result')} · ${s.dirs.toLocaleString()} folders`;
  else if (s.done?.ok) {
    status = `${plural(s.results.length, 'result')} in ${where} · ${s.done.dirs.toLocaleString()} folders · ${(s.done.ms / 1000).toFixed(1)} s`;
    if (s.done.truncated) status += ' · stopped at 10,000 results';
    else if (s.done.cancelled) status += ' · stopped';
  } else status = `Search in ${where}${s.opts.hidden ? '' : ' (hidden items skipped)'}`;
  const st = $('.s-status', pane.searchEl);
  st.textContent = status;
  st.classList.toggle('running', s.running);

  const vis = searchVisible(s);
  const head = (key, label, cls = '') => {
    const on = s.sort.key === key;
    return `<span class="${on ? 'sorted' : ''} ${cls}" data-sort="${key}">${label}${on ? (s.sort.dir > 0 ? ' ▴' : ' ▾') : ''}</span>`;
  };
  const old = $('.s-body', pane.searchEl);
  const top = old ? old.scrollTop : 0;
  let body;
  if (vis.length) body = vis.map((e) => searchRowHtml(e, s)).join('');
  else body = `<div class="empty">${s.running ? 'Searching…' : s.done ? 'No matches' : 'Type a name and press Enter'}</div>`;
  $('.s-list', pane.searchEl).innerHTML = `
    <div class="s-head"><span></span>${head('name', 'Name')}${head('dir', 'Folder')}${head('mtime', 'Age', 'num')}${head('size', 'Size', 'num')}</div>
    <div class="s-body ${activePane() === pane ? 'focused' : ''}">${body}</div>`;
  $('.s-body', pane.searchEl).scrollTop = top;
}
function searchCursorVisible(pane) {
  const s = pane.search;
  if (!s.cursor) return;
  pane.searchEl.querySelector(`.row[data-path="${CSS.escape(s.cursor)}"]`)?.scrollIntoView({ block: 'nearest' });
}
function searchSelect(pane, path, { ctrl = false, shift = false } = {}) {
  const s = pane.search;
  if (ctrl) {
    if (s.sel.has(path)) s.sel.delete(path); else s.sel.add(path);
    s.cursor = s.anchor = path;
  } else if (shift && s.anchor) {
    const vis = searchVisible(s).map((e) => e.path);
    let a = vis.indexOf(s.anchor);
    const b = vis.indexOf(path);
    if (a < 0) a = b;
    s.sel = new Set(vis.slice(Math.min(a, b), Math.max(a, b) + 1));
    s.cursor = path;
  } else {
    s.sel = new Set([path]);
    s.cursor = s.anchor = path;
  }
  renderSearch(pane);
  searchCursorVisible(pane);
  updatePreview();
}
function openSearchResult(pane, p) {
  const e = pane.search.map.get(p);
  if (!e) return;
  if (e.isDir) navigate(pane, tabOf(pane), p);
  else openFile(p);
}
function searchMenu(x, y, pane) {
  const s = pane.search;
  const paths = searchSel(pane);
  if (!paths.length) return;
  const single = paths.length === 1 ? s.map.get(paths[0]) : null;
  const items = [{ label: paths.length > 1 ? `Open ${paths.length} items` : 'Open', icon: 'open', key: 'Enter', act: () => (single ? openSearchResult(pane, single.path) : paths.slice(0, 12).forEach(openFile)) }];
  if (single) {
    items.push({ label: 'Show in folder', icon: 'reveal', act: () => locate(single.path) });
    items.push({ label: single.isDir ? 'Open in new tab' : 'Open folder in new tab', icon: 'tab', act: () => addTab(pane, single.isDir ? single.path : P.dirname(single.path)) });
  }
  items.push('-');
  items.push({ label: 'Cut', icon: 'cut', key: kb('cut'), act: () => setClipboard('cut', paths) });
  items.push({ label: 'Copy', icon: 'copy', key: kb('copy'), act: () => setClipboard('copy', paths) });
  items.push({ label: 'Copy path', icon: 'link', key: kb('copyPath'), act: () => copyPaths(paths) });
  if (state.dual) items.push({ label: 'Copy to other pane', icon: 'copy', key: kb('copyOther'), act: () => toOtherPane('copy') });
  items.push({ label: 'Add to Drop List', icon: 'tray', key: kb('dropList'), act: () => addToDropList(selectionItems(paths, (p) => s.map.get(p))) });
  items.push(tagItem(paths));
  items.push('-');
  items.push({ label: 'Move to Trash', icon: 'trash', key: kb('trash'), danger: true, act: () => trashPaths(paths) });
  items.push({ label: 'Delete permanently', icon: 'x', key: kb('deletePerm'), danger: true, act: () => deletePermanently(paths) });
  items.push('-', { label: 'Properties', icon: 'info', key: kb('properties'), act: () => showProperties(paths) });
  showMenu(x, y, items);
}

// Keys for the search results. Returns true when the key was consumed; anything
// else (Delete, F6, Ctrl+C/X, Alt+digits, Ctrl+T…) falls through to the global handler.
function searchKey(e, pane) {
  const s = pane.search;
  const ctrl = e.ctrlKey || e.metaKey;
  const vis = searchVisible(s);
  const move = (to) => {
    if (!vis.length) return;
    let i = vis.findIndex((x) => x.path === s.cursor);
    if (typeof to === 'number') i = i < 0 ? (to > 0 ? 0 : vis.length - 1) : Math.max(0, Math.min(vis.length - 1, i + to));
    else i = to === 'home' ? 0 : vis.length - 1;
    searchSelect(pane, vis[i].path, { shift: e.shiftKey });
  };
  if (ctrl) {
    const k = e.key.toLowerCase();
    if (k === 'a') { e.preventDefault(); s.sel = new Set(vis.map((x) => x.path)); renderSearch(pane); updatePreview(); return true; }
    if (k === 'f' && !e.shiftKey) { e.preventDefault(); pane.sInput.focus(); pane.sInput.select(); return true; }
    return false;
  }
  if (e.altKey) return false;
  switch (e.key) {
    case 'ArrowDown': e.preventDefault(); move(1); return true;
    case 'ArrowUp': e.preventDefault(); move(-1); return true;
    case 'PageDown': e.preventDefault(); move(15); return true;
    case 'PageUp': e.preventDefault(); move(-15); return true;
    case 'Home': e.preventDefault(); move('home'); return true;
    case 'End': e.preventDefault(); move('end'); return true;
    case 'Enter': {
      e.preventDefault();
      const ps = searchSel(pane);
      if (ps.length === 1) openSearchResult(pane, ps[0]);
      else ps.filter((p) => !s.map.get(p)?.isDir).slice(0, 12).forEach(openFile);
      return true;
    }
    case 'Escape':
      e.preventDefault();
      if (s.running) api.search.cancel(s.id);
      else if (s.sel.size) { s.sel.clear(); renderSearch(pane); updatePreview(); }
      else closeSearch(pane);
      return true;
    case 'Delete': case 'F6': case 'F5': case 'F7': case 'Tab': case ' ': return false;
  }
  // Swallow everything else so it doesn't act on the hidden folder view.
  if (e.key.length === 1 || /^(F\d+|Backspace|ArrowLeft|ArrowRight)$/.test(e.key)) { e.preventDefault(); return true; }
  return false;
}

function bindSearch(pane) {
  pane.search = newSearch();
  const el = pane.searchEl;
  pane.sInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    const s = pane.search;
    if (e.key === 'Enter') { e.preventDefault(); runSearch(pane); }
    else if (e.key === 'Escape') { e.preventDefault(); if (s.running) api.search.cancel(s.id); else closeSearch(pane); }
    else if (e.key === 'ArrowDown' && s.results.length) {
      e.preventDefault();
      pane.sInput.blur();
      searchSelect(pane, searchVisible(s)[0].path);
    }
  });
  $('.s-bar', el).addEventListener('click', (e) => {
    const s = pane.search;
    const opt = e.target.closest('[data-opt]');
    const cyc = e.target.closest('[data-cycle]');
    if (opt || cyc) {
      if (opt) s.opts[opt.dataset.opt] = !s.opts[opt.dataset.opt];
      else { const list = SEARCH_CYCLES[cyc.dataset.cycle]; const i = list.findIndex(([v]) => v === s.opts[cyc.dataset.cycle]); s.opts[cyc.dataset.cycle] = list[(i + 1) % list.length][0]; }
      renderSearch(pane);
      if (pane.sInput.value.trim() && (s.done || s.running)) runSearch(pane);
      pane.sInput.focus();
    } else if (e.target.closest('.s-go')) {
      if (s.running) api.search.cancel(s.id); else runSearch(pane);
    } else if (e.target.closest('.s-save')) saveCurrentSearch(pane);
    else if (e.target.closest('.s-close')) closeSearch(pane);
  });
  const list = $('.s-list', el);
  list.addEventListener('click', (e) => {
    const s = pane.search;
    const h = e.target.closest('[data-sort]');
    if (h) {
      const key = h.dataset.sort;
      s.sort = s.sort.key === key ? { key, dir: -s.sort.dir } : { key, dir: key === 'mtime' || key === 'size' ? -1 : 1 };
      renderSearch(pane);
      return;
    }
    const row = e.target.closest('.row[data-path]');
    if (!row) { s.sel.clear(); renderSearch(pane); updatePreview(); return; }
    if (e.detail === 2 && !e.ctrlKey && !e.metaKey && !e.shiftKey) { openSearchResult(pane, row.dataset.path); return; }
    searchSelect(pane, row.dataset.path, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });
  });
  list.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    setActivePane(pane.index);
    const row = e.target.closest('.row[data-path]');
    if (!row) return;
    if (!pane.search.sel.has(row.dataset.path)) searchSelect(pane, row.dataset.path);
    searchMenu(e.clientX, e.clientY, pane);
  });
}


/* =========================================================
 * Saved searches. An entry keeps the query, the filters and the folder searched, never the results.
 * Opening one runs the search again in the active pane; nothing refreshes in the background.
 * ======================================================= */
const sameSearch = (a, b) => a.root === b.root && a.query === b.query && Object.keys(newSearch().opts).every((k) => a.opts[k] === b.opts[k]);
async function saveCurrentSearch(pane) {
  const cur = { query: pane.sInput.value.trim(), root: pane.search.root, opts: { ...pane.search.opts } };
  if (!cur.query) { toast('Type what to search for first'); return; }
  const dup = state.savedSearches.find((sv) => sameSearch(sv, cur));
  if (dup) { toast(`Already saved as “${dup.name}”`); return; }
  const name = await promptDialog({ title: 'Save search', body: `Runs again each time you open it, in ${P.display(cur.root)}.`, value: cur.query, confirm: 'Save' });
  if (!name?.trim()) return;
  state.savedSearches.push({ name: name.trim(), ...cur });
  sidebarChanged();
  toast(`Saved “${name.trim()}” to the sidebar`);
}
function runSavedSearch(sv, pane = activePane()) {
  openSearch(pane, sv.root);
  pane.search.opts = { ...newSearch().opts, ...sv.opts };
  pane.sInput.value = sv.query;
  runSearch(pane);
}
async function renameSavedSearch(i) {
  const sv = state.savedSearches[i];
  const name = await promptDialog({ title: 'Rename saved search', value: sv.name, confirm: 'Rename' });
  if (!name?.trim()) return;
  sv.name = name.trim();
  sidebarChanged();
}
function deleteSavedSearch(i) {
  state.savedSearches.splice(i, 1);
  sidebarChanged();
}
