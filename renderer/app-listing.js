'use strict';
/* Nova Commander — renderer. Folder sizes, image/media metadata and sorting. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Column data
 * ======================================================= */
function makeCol(path, res) {
  const entries = res && res.ok ? res.entries : [];
  return { path, entries, map: new Map(entries.map((e) => [e.path, e])), sel: new Set(), cursor: null, anchor: null, error: res && !res.ok ? res.error : null };
}

/* Folder sizes are computed in the background and cached. */
const dirSizes = new Map(); // path -> { size, partial, t }
const sizeQueue = [];
let sizeBusy = 0;
const sizeOf = (e) => (e.isDir ? dirSizes.get(e.path)?.size ?? -1 : e.size);
function fmtDirSize(p) {
  const d = dirSizes.get(p);
  if (!d) return '';
  return (d.partial ? '>' : '') + fmtSize(d.size);
}
function queueDirSizes(pane) {
  const tab = tabOf(pane);
  const last = tab.columns[tab.columns.length - 1];
  if (!last) return;
  const now = Date.now();
  for (const e of visible(tab, last)) {
    if (!e.isDir || e.isLink) continue;
    const c = dirSizes.get(e.path);
    if ((c && now - c.t < 120000) || sizeQueue.includes(e.path)) continue;
    sizeQueue.push(e.path);
  }
  pumpSizes();
}
function stillShown(p) {
  return visiblePanes().some((pane) => { const t = tabOf(pane); return t.columns[t.columns.length - 1]?.map.has(p); });
}
function pumpSizes() {
  while (sizeBusy < 2 && sizeQueue.length) {
    const p = sizeQueue.shift();
    if (!stillShown(p)) continue;
    sizeBusy++;
    api.dirSize(p).then((r) => {
      dirSizes.set(p, { size: r.size, partial: r.partial, t: Date.now() });
      for (const pane of visiblePanes()) {
        const cell = pane.listEl.querySelector(`.row[data-path="${CSS.escape(p)}"] .c-size`);
        if (cell) { cell.textContent = fmtDirSize(p); cell.classList.remove('pending'); }
        if (tabOf(pane).columns.at(-1)?.map.has(p)) renderHeadInfo(pane);
      }
    }).finally(() => { sizeBusy--; pumpSizes(); });
  }
}
/* Image dimensions / photo date taken, read from file headers on demand (Taken / Dimensions
 * columns and the matching sorts). */
const metaCache = new Map(); // path -> { mtime, width, height, taken }
const META_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp']);
const metaOf = (e) => { const m = metaCache.get(e.path); return m && m.mtime === e.mtime ? m : {}; };
// Audio/video length via the built-in media engine (whatever Chromium can play), a few at a time.
const MEDIA_EXT = new Set(['mp4', 'webm', 'mkv', 'mov', 'm4v', 'ogv', 'mp3', 'wav', 'ogg', 'oga', 'flac', 'm4a', 'aac', 'opus']);
const durationQueue = [];
let durationBusy = 0;
function mediaDuration(p) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    const done = (d) => { clearTimeout(t); v.removeAttribute('src'); v.load(); resolve(d); };
    const t = setTimeout(() => done(null), 6000);
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => done(null);
    v.src = fileUri(p);
  });
}
function pumpDurations() {
  while (durationBusy < 3 && durationQueue.length) {
    const { e, pane } = durationQueue.shift();
    durationBusy++;
    mediaDuration(e.path).then((d) => {
      metaCache.set(e.path, { mtime: e.mtime, duration: d });
      clearTimeout(pane.metaT);
      pane.metaT = setTimeout(() => { if (!pane.renaming) renderBody(pane); }, 150);
    }).finally(() => { durationBusy--; pumpDurations(); });
  }
}
function queueMeta(pane, vis) {
  const tab = tabOf(pane);
  if (S().columns.duration || tab.sort.key === 'duration') {
    for (const e of vis) {
      if (e.isDir || !MEDIA_EXT.has(extOf(e.name)) || metaCache.get(e.path)?.mtime === e.mtime) continue;
      metaCache.set(e.path, { mtime: e.mtime }); // pending
      durationQueue.push({ e, pane });
    }
    pumpDurations();
  }
  const want = S().columns.taken || S().columns.dims || tab.sort.key === 'taken' || tab.sort.key === 'resolution';
  if (!want) return;
  const todo = vis.filter((e) => !e.isDir && META_EXT.has(extOf(e.name)) && metaCache.get(e.path)?.mtime !== e.mtime);
  if (!todo.length) return;
  for (const e of todo) metaCache.set(e.path, { mtime: e.mtime }); // mark as pending
  api.mediaMeta(todo.map((e) => e.path)).then((res) => {
    for (const e of todo) metaCache.set(e.path, { mtime: e.mtime, ...(res[e.path] || {}) });
    if (!pane.renaming) renderBody(pane);
  });
}

function invalidateSizes(dirs) {
  for (const k of [...dirSizes.keys()]) if (dirs.some((d) => P.isInside(d, k))) dirSizes.delete(k);
}

function sortEntries(list, { key, dir }) {
  const foldersFirst = S().foldersFirst;
  return list.slice().sort((a, b) => {
    if (foldersFirst && a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    let r = 0;
    if (key === 'size') r = sizeOf(a) - sizeOf(b);
    else if (key === 'mtime') r = a.mtime - b.mtime;
    else if (key === 'ctime') r = (a.ctime || 0) - (b.ctime || 0);
    else if (key === 'type') r = collator.compare(extOf(a.name), extOf(b.name));
    else if (key === 'tag') r = (tagOf(a.path) || 99) - (tagOf(b.path) || 99);
    else if (key === 'taken') r = collator.compare(metaOf(a).taken || '', metaOf(b).taken || '');
    else if (key === 'resolution') r = (metaOf(a).width || 0) * (metaOf(a).height || 0) - (metaOf(b).width || 0) * (metaOf(b).height || 0);
    else if (key === 'duration') r = (metaOf(a).duration ?? -1) - (metaOf(b).duration ?? -1);
    if (!r) r = collator.compare(a.name, b.name);
    return r * dir;
  });
}

// "Files to treat as hidden" setting: comma-separated names with * and ? wildcards.
let hiddenRe = null;
function compileHidden() {
  const parts = S().hiddenPatterns.split(',').map((s) => s.trim()).filter(Boolean);
  hiddenRe = parts.length ? new RegExp(`^(?:${parts.map((g) => g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')).join('|')})$`, 'i') : null;
}
const isHidden = (e) => e.hidden || (hiddenRe && hiddenRe.test(e.name));
function typeMatch(e, filter) {
  if (filter === 'folder') return e.isDir;
  if (e.isDir) return false;
  const def = TYPE_FILTERS.find(([k]) => k === filter);
  const cat = window.Icons.category(e);
  return def?.[2] ? def[2].includes(cat) : cat === filter;
}

function visible(tab, col) {
  const isLast = col === tab.columns[tab.columns.length - 1];
  let list = col.entries;
  if (!state.showHidden) list = list.filter((e) => !isHidden(e) || col.sel.has(e.path));
  if (isLast && tab.filter) {
    const f = tab.filter.toLowerCase();
    list = list.filter((e) => e.name.toLowerCase().includes(f));
  }
  if (isLast && tab.typeFilter) list = list.filter((e) => typeMatch(e, tab.typeFilter));
  return sortEntries(list, isLast ? tab.sort : { key: 'name', dir: 1 });
}

function orderedSel(tab, col) {
  const vis = visible(tab, col).filter((e) => col.sel.has(e.path)).map((e) => e.path);
  for (const p of col.sel) if (!vis.includes(p)) vis.push(p);
  return vis;
}

function activeCtx(pane = activePane()) {
  const tab = tabOf(pane);
  const col = tab.columns[tab.focusCol] || tab.columns[tab.columns.length - 1];
  return { pane, tab, col };
}
function selectedPaths() {
  if (activePane().search.open) return searchSel(activePane());
  const { tab, col } = activeCtx();
  return col ? orderedSel(tab, col) : [];
}

