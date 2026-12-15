'use strict';
/* Nova Commander — renderer. Pane, tab strip, path bar, list and grid rendering. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Rendering — panes
 * ======================================================= */
function buildPane(pane) {
  pane.el.innerHTML = `
    <div class="tabs"></div>
    <div class="addr">
      <button class="ib" data-act="menu" title="Pane menu">${line('menu')}</button>
      <div class="crumbs" title="Click to type a path (Ctrl+L)"></div>
      <button class="ib" data-act="dual" title="Dual pane (Ctrl+D)">${line('dual')}</button>
    </div>
    <div class="pane-body side">
      <div class="parents"></div>
      <div class="current">
        <div class="cur-head">
          <div class="cur-left">
            <div class="cur-title"></div>
            <div class="cur-count"></div>
            <div class="cur-bar">
              <button class="ib" data-act="back" title="Back (Alt+←)">${line('back')}</button>
              <button class="ib" data-act="forward" title="Forward (Alt+→)">${line('forward')}</button>
              <button class="ib" data-act="up" title="Up one level (Backspace)">${line('up')}</button>
              <button class="ib" data-act="newfolder" title="New folder (Ctrl+Shift+N)">${line('folderPlus')}</button>
              <span class="sep"></span>
              <button class="ib" data-view="columns" title="Columns view (Ctrl+1)">${line('columns')}</button>
              <button class="ib" data-view="details" title="List view (Ctrl+2)">${line('details')}</button>
              <button class="ib" data-view="grid" title="Thumbnail view (Ctrl+3)">${line('grid')}</button>
            </div>
          </div>
          <div class="cur-right">
            <div class="cur-tools">
              <div class="filter">${line('search')}<input placeholder="Filter" spellcheck="false"></div>
              <button class="ib" data-act="type" title="Filter by type">${line('funnel')}</button>
              <button class="ib" data-act="search" title="Search in this folder (Ctrl+Shift+F)">${line('searchFolder')}</button>
              <button class="ib" data-act="refresh" title="Refresh (F5)">${line('refresh')}</button>
              <button class="ib" data-act="terminal" title="Open terminal here">${line('terminal')}</button>
            </div>
            <div class="cur-size"></div>
          </div>
        </div>
        <div class="list"></div>
      </div>
    </div>
    <div class="search">
      <div class="s-bar">
        <div class="s-input">${line('search')}<input spellcheck="false"></div>
        <button class="s-opt" data-opt="matchCase" title="Match case">Aa</button>
        <button class="s-opt" data-opt="regex" title="Regular expression">.*</button>
        <button class="s-opt" data-opt="content" title="Search inside text files (up to 2 MB)">${line('documents')}</button>
        <button class="s-opt" data-opt="hidden" title="Include hidden files and folders">${line('eye')}</button>
        <button class="s-opt s-cycle" data-cycle="minSize" title="Only files at least this big"></button>
        <button class="s-opt s-cycle" data-cycle="newer" title="Only items changed within this time"></button>
        <button class="btn s-go"></button>
        <button class="ib s-save" title="Save this search to the sidebar">${line('star')}</button>
        <button class="ib s-close" title="Close search (Esc)">${line('x')}</button>
      </div>
      <div class="s-status"></div>
      <div class="s-list"></div>
    </div>
    <div class="info"></div>
    <div class="pstatus"><span class="ps-count"></span><button class="ps-toggle"></button><span class="ps-sel"></span></div><input class="pane-zoom" type="range" min="72" max="320" step="8" title="Thumbnail size (this pane)" aria-label="Thumbnail size">`;
  pane.tabsEl = $('.tabs', pane.el);
  pane.crumbsEl = $('.crumbs', pane.el);
  pane.bodyEl = $('.pane-body', pane.el);
  pane.parentsEl = $('.parents', pane.el);
  pane.currentEl = $('.current', pane.el);
  pane.titleEl = $('.cur-title', pane.el);
  pane.listEl = $('.list', pane.el);
  pane.filterEl = $('.filter input', pane.el);
  pane.infoEl = $('.info', pane.el);
  pane.statusEl = $('.pstatus', pane.el);
  pane.searchEl = $('.search', pane.el);
  pane.sInput = $('.s-input input', pane.el);
  pane.pv = { token: 0, key: '' };
  new ResizeObserver(() => {
    if (layoutMode(pane) !== pane.mode || (tabOf(pane).view !== 'grid' && colsKey(pane) !== pane.colsKey)) renderBody(pane);
  }).observe(pane.bodyEl);
  bindPane(pane);
  bindSearch(pane);
}

function renderAll() {
  for (const pane of state.panes) renderPane(pane);
  renderSidebar();
  updatePreview(true);
}

function renderPane(pane) {
  if (!pane.el) return;
  pane.el.classList.toggle('active', state.dual && state.active === pane.index);
  renderTabs(pane);
  renderToolbar(pane);
  renderBody(pane);
  // The size slider runs down the pane's right edge and only applies to thumbnail view.
  const zoom = $('.pane-zoom', pane.el);
  zoom.hidden = tabOf(pane).view !== 'grid';
  zoom.value = pane.gridSize || S().gridSize;
}
// Thumbnail size for one pane; the Settings slider is the default for both panes.
function setPaneZoom(pane, size) {
  pane.gridSize = Math.max(72, Math.min(320, size));
  $('.list-body.grid', pane.listEl)?.style.setProperty('--tile', `${pane.gridSize}px`);
  $('.pane-zoom', pane.el).value = pane.gridSize;
  saveState();
}

function renderTabs(pane) {
  const x = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  pane.tabsEl.innerHTML = pane.tabs.map((t, i) => `
    <div class="tab ${i === pane.activeTab ? 'active' : ''}" data-tab="${i}" data-drop="${esc(t.path)}" title="${esc(t.path)}">
      <span class="t-icon">${folderSvg()}</span>
      <span class="t-name">${esc(tabLabel(t))}</span>
      ${pane.tabs.length > 1 ? `<button class="t-close" data-close="${i}" title="Close tab (Ctrl+W)">${x}</button>` : ''}
    </div>`).join('') + `<button class="tab-add" title="New tab (Ctrl+T)"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>`;
}

function renderToolbar(pane) {
  const tab = tabOf(pane);
  $('[data-act="back"]', pane.el).disabled = tab.hIndex <= 0;
  $('[data-act="forward"]', pane.el).disabled = tab.hIndex >= tab.history.length - 1;
  $('[data-act="up"]', pane.el).disabled = currentDir(tab) === '/';
  pane.el.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === tab.view));
  if (pane.filterEl.value !== tab.filter) pane.filterEl.value = tab.filter;
  const typeBtn = $('[data-act="type"]', pane.el);
  typeBtn.classList.toggle('on', !!tab.typeFilter);
  typeBtn.title = tab.typeFilter ? `Showing: ${TYPE_FILTERS.find(([k]) => k === tab.typeFilter)[1]} (click to change)` : 'Filter by type';
  pane.titleEl.textContent = dirLabel(currentDir(tab));
  pane.currentEl.dataset.drop = currentDir(tab);
  $('[data-act="dual"]', pane.el).classList.toggle('on', state.dual);
  renderCrumbs(pane);
}

// Item count, total size and selection summary for the current folder.
function renderHeadInfo(pane) {
  const tab = tabOf(pane);
  const last = tab.columns[tab.columns.length - 1];
  if (!last) return;
  const vis = visible(tab, last);
  let total = 0, pending = false;
  for (const e of vis) {
    if (!e.isDir) total += e.size;
    else if (!e.isLink) { const d = dirSizes.get(e.path); if (d) total += d.size; else pending = true; }
  }
  const count = plural(vis.length, 'item');
  $('.cur-count', pane.el).textContent = count;
  $('.cur-size', pane.el).textContent = (pending ? '≥ ' : '') + fmtSize(total);
  $('.ps-count', pane.statusEl).textContent = count;
  const { col } = activeCtx(pane);
  let selTxt = '';
  if (col && col.sel.size) {
    let sz = 0;
    for (const p of col.sel) { const e = col.map.get(p); if (e) sz += e.isDir ? (dirSizes.get(p)?.size || 0) : e.size; }
    selTxt = `${col.sel.size} selected · ${fmtSize(sz)}`;
  }
  $('.ps-sel', pane.statusEl).textContent = selTxt;
  $('.ps-toggle', pane.statusEl).innerHTML = state.info ? '⌄ HIDE PREVIEW' : '⌃ SHOW PREVIEW';
}

function renderCrumbs(pane) {
  if (pane.editingPath) return;
  const p = currentDir(tabOf(pane));
  const segs = [];
  if (P.isInside(p, HOME)) {
    segs.push({ label: state.user, path: HOME });
    let acc = HOME;
    for (const part of p.slice(HOME.length).split('/').filter(Boolean)) { acc += '/' + part; segs.push({ label: part, path: acc }); }
  } else {
    // Inside a mounted drive the crumbs start at the drive's name, not "mnt / <uuid>".
    const drive = state.drives.filter((d) => d.name && d.path !== '/' && P.isInside(p, d.path)).sort((x, y) => y.path.length - x.path.length)[0];
    let acc = '';
    if (drive) {
      segs.push({ label: drive.name, path: drive.path });
      acc = drive.path;
    } else segs.push({ label: 'File System', path: '/' });
    for (const part of p.slice(acc.length).split('/').filter(Boolean)) { acc += '/' + part; segs.push({ label: part, path: acc }); }
  }
  pane.crumbsEl.innerHTML = `<div class="c-scroll">${segs.map((s, i) => `${i ? '<span class="crumb-sep">/</span>' : ''}<span class="crumb" data-crumb="${esc(s.path)}" data-drop="${esc(s.path)}">${esc(s.label)}</span>`).join('')}</div>`;
  const sc = $('.c-scroll', pane.crumbsEl);
  sc.scrollLeft = sc.scrollWidth;
}

function editPath(pane) {
  if (pane.editingPath) return;
  pane.editingPath = true;
  const tab = tabOf(pane);
  const cur = currentDir(tab);
  pane.crumbsEl.innerHTML = `<input spellcheck="false" value="${esc(cur)}">`;
  const input = $('input', pane.crumbsEl);
  // Suggestions: subfolders of what's typed, then matching recent folders and favorites.
  const box = document.createElement('div');
  box.className = 'path-sugg';
  $('.addr', pane.el).appendChild(box);
  let items = [], idx = -1, token = 0;
  const icon = { dir: 'folder', recent: 'clock', fav: 'star' };
  const show = () => {
    box.hidden = !items.length;
    box.innerHTML = items.map((it, i) => `<div class="ps-item ${i === idx ? 'on' : ''}" data-i="${i}">${line(icon[it.kind])}<span>${esc(P.display(it.path))}</span></div>`).join('');
    box.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  const others = (q, out) => {
    const add = (p, kind) => { if (out.length < 16 && p !== cur && !out.some((o) => o.path === p) && (!q || P.display(p).toLowerCase().includes(q))) out.push({ path: p, kind }); };
    for (const p of state.recent) add(p, 'recent');
    for (const g of state.favGroups) for (const f of g.items) add(f.path, 'fav');
  };
  const suggest = async () => {
    const t = ++token;
    const raw = input.value;
    const out = [];
    if (raw === cur) others('', out);
    else {
      if (raw.startsWith('/') || raw.startsWith('~')) {
        const val = P.expand(raw);
        const dir = raw.endsWith('/') ? val || '/' : P.dirname(val);
        const prefix = raw.endsWith('/') ? '' : P.basename(val).toLowerCase();
        const r = await api.list(dir);
        if (t !== token) return;
        if (r.ok) {
          const dirs = r.entries.filter((e) => e.isDir && (state.showHidden || prefix.startsWith('.') || !isHidden(e)) && e.name.toLowerCase().startsWith(prefix));
          for (const e of sortEntries(dirs, { key: 'name', dir: 1 }).slice(0, 12)) out.push({ path: e.path, kind: 'dir' });
        }
      }
      others(raw.trim().toLowerCase(), out);
    }
    if (t !== token) return;
    items = out;
    idx = -1;
    show();
  };
  const done = async (go, target = null) => {
    if (!pane.editingPath) return;
    pane.editingPath = false;
    const val = target ?? input.value;
    box.remove();
    renderCrumbs(pane);
    if (go && val.trim()) {
      const p = P.expand(val);
      const st = await api.stat(p);
      if (st.ok && !st.entry.isDir) navigate(pane, tab, P.dirname(p), { select: p });
      else navigate(pane, tab, p);
    }
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); done(true, idx >= 0 ? items[idx].path : null); }
    else if (e.key === 'Escape') { e.preventDefault(); if (items.length && !box.hidden) { box.hidden = true; items = []; } else done(false); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      idx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length + 1) % (items.length + 1);
      if (idx === items.length) idx = -1;
      show();
    } else if (e.key === 'Tab' && items.length) {
      // Complete to the highlighted (or first) suggestion and keep typing below it.
      e.preventDefault();
      input.value = P.display(items[Math.max(0, idx)].path).replace(/\/?$/, '/');
      suggest();
    }
  });
  input.addEventListener('input', suggest);
  input.addEventListener('blur', () => done(false));
  box.addEventListener('mousedown', (e) => {
    e.preventDefault(); // keep focus in the input
    const it = e.target.closest('[data-i]');
    if (it) done(true, items[+it.dataset.i].path);
  });
  input.focus();
  input.select();
  suggest();
}

// Compare panes: rows are marked against the other pane's folder (set by renderBody).
let curCompare = null; // Map name -> entry from the other pane, or null when off
function compareState(e) {
  const o = curCompare.get(e.name);
  if (!o) return 'cmp-only';
  if (o.isDir !== e.isDir) return 'cmp-diff';
  if (!e.isDir && (o.size !== e.size || Math.abs(o.mtime - e.mtime) > 1000)) return 'cmp-diff';
  return '';
}
function rowClasses(e, col, focused) {
  const cls = ['row'];
  if (col.sel.has(e.path)) cls.push('sel');
  if (focused && col.cursor === e.path && (col.sel.size > 1 || !col.sel.has(e.path))) cls.push('cursor');
  if (isHidden(e)) cls.push('hidden-file');
  if (S().markRecent && !e.isDir && Date.now() - e.mtime < 3600e3) cls.push('recent-item');
  if (e.isLink) cls.push('link');
  if (tagOf(e.path)) cls.push('tagged');
  if (curCompare) { const d = compareState(e); if (d) cls.push(d); }
  if (curFolder?.fm && col === tabOf(curFolder.pane).columns.at(-1)) { const d = folderRowClass(curFolder.pane, e, curFolder.fm); if (d) cls.push(d); } // marks are for the last column only
  if (state.clipboard?.mode === 'cut' && state.clipboard.set.has(e.path)) cls.push('cut');
  return cls.join(' ');
}
const tagStyle = (p) => (tagOf(p) ? ` style="--tag:${TAGS[tagOf(p)][1]}"` : '');
function rowAttrs(e, col, focused) {
  return `class="${rowClasses(e, col, focused)}" data-path="${esc(e.path)}" draggable="true"${tagStyle(e.path)}${e.isDir ? ` data-drop="${esc(e.path)}"` : ''}${e.isLink ? ` title="Link${e.broken ? ' (broken)' : ''}"` : ''}`;
}
function rowIcon(e) {
  const place = e.isDir ? placeByPath(e.path) : null;
  return `<span class="r-icon">${iconFor(e, { special: place && place.id !== 'trash' ? place.id : null })}</span>`;
}
function parentRowHtml(e, col, focused) {
  return `<div ${rowAttrs(e, col, focused)}>${rowIcon(e)}<span class="r-name">${esc(e.name)}</span>${e.isDir ? `<span class="r-chev">${line('chevron')}</span>` : ''}</div>`;
}
// List-view columns (Name is always first). Settings → Columns chooses which are shown.
const COLUMNS = [
  { id: 'ext', label: 'Ext', sort: 'type', w: 46, cls: 'c-ext', cell: (e) => (e.isDir ? '[DIR]' : esc(extOf(e.name))) },
  { id: 'age', label: 'Age', sort: 'mtime', w: 44, cls: 'c-age num', cell: (e) => { const a = ageInfo(e.mtime); return `<i style="background:${a.color}">${a.label}</i>`; } },
  { id: 'mtime', label: 'Modified', sort: 'mtime', w: 82, cls: 'c-date', cell: (e) => fmtDay(e.mtime) },
  { id: 'ctime', label: 'Created', sort: 'ctime', w: 82, cls: 'c-date', cell: (e) => (e.ctime ? fmtDay(e.ctime) : '') },
  { id: 'taken', label: 'Taken', sort: 'taken', w: 106, cls: 'c-date', cell: (e) => esc(metaOf(e).taken || '') },
  { id: 'dims', label: 'Dimensions', sort: 'resolution', w: 84, cls: 'c-dims num', cell: (e) => { const m = metaOf(e); return m.width ? `${m.width}×${m.height}` : ''; } },
  { id: 'duration', label: 'Length', sort: 'duration', w: 58, cls: 'c-dims num', cell: (e) => (metaOf(e).duration != null ? fmtDuration(metaOf(e).duration) : '') },
  { id: 'tag', label: 'Tag', sort: 'tag', w: 30, cls: 'c-tag', cell: (e) => (tagOf(e.path) ? `<i class="tag-dot" style="--tag:${TAGS[tagOf(e.path)][1]}"></i>` : '') },
  { id: 'size', label: 'Size', sort: 'size', w: 70, cls: 'c-size num', cell: (e) => (e.isDir ? (e.isLink ? '' : fmtDirSize(e.path)) : fmtSize(e.size)) },
];
// Dropped in this order when the pane is too narrow (Age already conveys the modified date).
const COL_DROP = ['ctime', 'mtime', 'tag', 'ext', 'duration', 'taken', 'dims'];
function listColumns(pane) {
  let cols = COLUMNS.filter((c) => S().columns[c.id]);
  const avail = pane.currentEl.clientWidth || 800;
  for (const id of COL_DROP) {
    if (18 + 150 + cols.reduce((n, c) => n + c.w + 8, 0) + 24 <= avail) break;
    cols = cols.filter((c) => c.id !== id);
  }
  return cols;
}
const colsKey = (pane) => listColumns(pane).map((c) => c.id).join();
let listMaxSize = 1; // largest size in the current list, for the size bars
// Thumbnails that have finished loading. A grid rebuilt from markup reuses them without waiting, so they don't blank out.
const drawnThumbs = new Set();
const thumbUrls = new Map(); // path -> cached thumbnail URL, known once cacheThumbs has resolved it
document.addEventListener('load', (e) => { const p = e.target.closest?.('.g-thumb img') && e.target.closest('[data-path]')?.dataset.path; if (p) drawnThumbs.add(p); }, true);
function listRowHtml(e, col, focused, cols) {
  const ext = e.isDir ? '' : extOf(e.name);
  const base = ext ? esc(e.name.slice(0, -(ext.length + 1))) : esc(e.name);
  const name = ext && S().showExtensions ? `${base}<span class="r-ext">.${esc(e.name.slice(-ext.length))}</span>` : base;
  // The git badge goes inside the name cell: as its own grid cell it pushes the size column onto the next row.
  return `<div ${rowAttrs(e, col, focused)}>${rowIcon(e)}<span class="r-name">${name}${gitBadge(e)}</span>`
    + cols.map((c) => `<span class="${c.cls}${c.id === 'size' && e.isDir && !dirSizes.has(e.path) ? ' pending' : ''}"${c.id === 'size' ? ` style="--bar:${Math.min(100, Math.max(0, (sizeOf(e) / listMaxSize) * 100)).toFixed(1)}%"` : ''}>${c.cell(e)}</span>`).join('') + '</div>';
}

// Thumbnail view tiles: images show the picture itself, everything else a big icon.
const THUMB_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'ico', 'apng']);
const VIDEO_THUMB_EXT = new Set(['mp4', 'webm', 'mov', 'mkv', 'avi', 'wmv', 'flv', 'm4v', 'mpg', 'mpeg', 'ogv', '3gp']);
function gridTileHtml(e, col, focused) {
  const place = e.isDir ? placeByPath(e.path) : null;
  // Big images get their src from the thumbnail cache (cacheThumbs) instead of the full file.
  const cached = S().thumbCache && !e.isDir; // every image shows its small cached copy, not the full file
  // Videos start as their file icon; loadVideoThumbs swaps in a real frame once it's extracted.
  const skipThumb = S().thumbSkip.split(',').map((x) => x.trim().replace(/^\./, '').toLowerCase()).filter(Boolean).includes(extOf(e.name).toLowerCase());
  const isVideo = !e.isDir && !e.broken && !skipThumb && VIDEO_THUMB_EXT.has(extOf(e.name));
  const thumb = !e.isDir && !e.broken && !skipThumb && THUMB_EXT.has(extOf(e.name))
    ? `<img ${drawnThumbs.has(e.path) ? 'loading="eager" decoding="sync"' : 'loading="lazy" decoding="async"'} ${cached && !thumbUrls.has(e.path) ? 'data-full' : 'src'}="${esc(thumbUrls.get(e.path) || fileUri(e.path))}" alt="" draggable="false">`
    : isVideo ? `<span class="v-frame" data-video="${esc(e.path)}">${iconFor(e, { big: true })}</span>`
    : iconFor(e, { big: true, special: place && place.id !== 'trash' ? place.id : null });
  return `<div ${rowAttrs(e, col, focused)} title="${esc(e.name)}"><span class="r-icon g-thumb">${thumb}</span><span class="r-name">${esc(e.name)}</span></div>`;
}
function gridCols(pane) {
  const b = $('.list-body.grid', pane.listEl);
  return b ? Math.max(1, getComputedStyle(b).gridTemplateColumns.split(' ').length) : 1;
}

// Parent columns sit beside the list when there's room, otherwise above it.
function layoutMode(pane) {
  const tab = tabOf(pane);
  const parents = Math.max(0, tab.columns.length - 1);
  if (!parents) return 'side';
  const w = pane.bodyEl.clientWidth || 800;
  return w - Math.min(parents, 3) * S().parentColWidth >= 560 ? 'side' : 'stacked';
}

// Git badges: the status of each folder's git repository, fetched once and kept until refreshed.
const gitCache = new Map(); // dir -> { exact: Map(path -> letter), dirs: Set(path) } | { none: true }
const gitBusy = new Set();
let curGit = null; // the badges for the folder being drawn
function loadGit(dir) {
  if (gitCache.has(dir) || gitBusy.has(dir)) return;
  gitBusy.add(dir);
  api.gitStatus(dir).then((r) => {
    const info = { exact: new Map(), dirs: new Set() };
    if (!r.repo) info.none = true;
    for (const { path: p, code } of r.entries || []) {
      const letter = code === '??' ? 'U' : (code[1] !== ' ' ? code[1] : code[0]);
      info.exact.set(p, letter);
      for (let up = P.dirname(p); up.length > dir.length && P.isInside(up, dir); up = P.dirname(up)) info.dirs.add(up);
    }
    gitCache.set(dir, info);
  }).catch(() => gitCache.set(dir, { none: true })).finally(() => {
    gitBusy.delete(dir);
    // Only a repository has badges to draw; redrawing a plain folder here would reload its thumbnails for nothing.
    const g = gitCache.get(dir);
    if (g && !g.none) for (const pane of visiblePanes()) if (tabOf(pane).columns.at(-1)?.path === dir) renderBody(pane);
  });
}
function gitBadge(e) {
  const info = curGit;
  if (!info || info.none) return '';
  const letter = info.exact.get(e.path) || (e.isDir && info.dirs.has(e.path) ? 'M' : '');
  return letter ? `<span class="git-badge git-${letter}" title="Git: ${letter === 'U' ? 'untracked' : letter === 'M' ? 'modified' : letter === 'A' ? 'added' : letter === 'D' ? 'deleted' : letter}">${letter}</span>` : '';
}

// Files came or went in a grid that is already on screen: add and remove tiles in place, so the rest of the grid isn't redrawn.
// Returns false when a full redraw is needed.
const tileSig = (e) => `${e.size}|${e.mtime}`; // what a grid tile shows that can change under it
function patchGrid(pane) {
  if (state.folderCompare) return false; // marks on reused tiles would go stale: redraw the whole grid
  const tab = tabOf(pane);
  const col = tab.columns.at(-1);
  const body = pane.listEl.querySelector(':scope > .list-body.grid');
  if (!body || tab.view !== 'grid' || tab.columns.length !== 1 || !col?.shownPaths || body.dataset.path !== col.path || body.querySelector(':scope > .empty')) return false;
  const vis = visible(tab, col);
  if (!vis.length) return false;
  const next = vis.map((e) => e.path);
  const have = new Map([...body.querySelectorAll(':scope > .row[data-path]')].map((el) => [el.dataset.path, el]));
  const gone = [...have.keys()].filter((p) => !col.map.has(p));
  const focused = activePane() === pane && tab.focusCol === 0;
  const tileHtml = (p) => { const t = document.createElement('div'); t.innerHTML = gridTileHtml(col.map.get(p), col, focused); return t.firstElementChild; };
  const changed = next.filter((p) => have.has(p) && col.tileSig?.get(p) !== tileSig(col.map.get(p)));
  if (!gone.length && !changed.length && next.every((p) => have.has(p))) return false;
  for (const p of gone) { have.get(p).remove(); have.delete(p); }
  // A tile whose size or date changed (a folder you dropped a file onto) is swapped alone, not the whole grid.
  for (const p of changed) { const el = tileHtml(p); have.get(p).replaceWith(el); have.set(p, el); }
  const added = changed.map((p) => col.map.get(p));
  let ref = null; // build from the end, so each new tile goes in front of the one that follows it
  for (let i = next.length - 1; i >= 0; i--) {
    let el = have.get(next[i]);
    if (!el) {
      el = tileHtml(next[i]);
      body.insertBefore(el, ref);
      added.push(vis[i]);
    }
    ref = el;
  }
  // A changed date can move a tile in the sort order; only a full redraw puts it right.
  if ([...body.querySelectorAll(':scope > .row[data-path]')].some((el, i) => el.dataset.path !== next[i])) return false;
  col.tileSig = new Map(vis.map((e) => [e.path, tileSig(e)]));
  col.shownPaths = next;
  renderHeadInfo(pane);
  if (added.length) queueMicrotask(() => { queueDirSizes(pane); queueMeta(pane, vis); cacheThumbs(pane); loadVideoThumbs(pane); });
  return true;
}

function renderBody(pane) {
  const tab = tabOf(pane);
  const lastIdx = tab.columns.length - 1;
  curGit = gitCache.get(tab.columns[lastIdx]?.path) || null;
  if (tab.columns[lastIdx] && !gitCache.has(tab.columns[lastIdx].path)) loadGit(tab.columns[lastIdx].path);
  // Compare panes: the other pane's current folder, by name.
  const other = state.compare && state.dual ? state.panes[pane.index === 0 ? 1 : 0] : null;
  const oc = other ? tabOf(other).columns.at(-1) : null;
  curCompare = oc ? new Map(oc.entries.map((x) => [x.name, x])) : null;
  curFolder = { pane, fm: folderMarksFor() }; // folder compare marks (app-folder-compare.js)
  const isActive = activePane() === pane;
  pane.mode = layoutMode(pane);
  pane.bodyEl.className = `pane-body ${pane.mode}`;

  // Parent columns
  const tops = {};
  pane.parentsEl.querySelectorAll('.pcol').forEach((c) => { tops[c.dataset.path] = c.scrollTop; });
  const left = pane.parentsEl.scrollLeft;
  let html = '';
  for (let k = 0; k < lastIdx; k++) {
    const col = tab.columns[k];
    const focused = isActive && k === tab.focusCol;
    const vis = visible(tab, col);
    html += `<div class="pcol ${focused ? 'focused' : ''}" data-col="${k}" data-path="${esc(col.path)}" data-drop="${esc(col.path)}">`;
    html += col.error ? `<div class="empty err">${esc(col.error)}</div>` : vis.map((e) => parentRowHtml(e, col, focused)).join('');
    html += '</div>';
  }
  pane.parentsEl.innerHTML = html;
  pane.parentsEl.classList.toggle('expand-hover', S().expandColumns);
  pane.parentsEl.scrollLeft = left;
  pane.parentsEl.querySelectorAll('.pcol').forEach((c) => { if (tops[c.dataset.path]) c.scrollTop = tops[c.dataset.path]; });

  // Current folder list
  const col = tab.columns[lastIdx];
  if (!col) { pane.listEl.innerHTML = ''; return; }
  const oldBody = $('.list-body', pane.listEl);
  const top = oldBody && oldBody.dataset.path === col.path ? oldBody.scrollTop : 0;
  const focused = isActive && tab.focusCol === lastIdx;
  const vis = visible(tab, col);
  const head = (key, label, cls = '') => {
    const s = tab.sort.key === key;
    return `<span class="${s ? 'sorted' : ''} ${cls}" data-sort="${key}">${label}${s ? (tab.sort.dir > 0 ? ' ▴' : ' ▾') : ''}</span>`;
  };
  const grid = tab.view === 'grid';
  let body;
  if (col.error) body = `<div class="empty err">${esc(col.error)}</div>`;
  else if (!vis.length) body = `<div class="empty">${tab.filter || tab.typeFilter ? 'No matches' : 'Empty folder'}</div>`;
  const cols = grid ? [] : listColumns(pane);
  pane.colsKey = cols.map((c) => c.id).join();
  listMaxSize = Math.max(1, vis.reduce((m, e) => Math.max(m, sizeOf(e)), 0));
  if (!col.error && vis.length) body = vis.map((e) => (grid ? gridTileHtml(e, col, focused) : listRowHtml(e, col, focused, cols))).join('');
  queueMicrotask(() => { renderHeadInfo(pane); queueDirSizes(pane); queueMeta(pane, vis); if (grid) { cacheThumbs(pane); loadVideoThumbs(pane); } });
  const note = state.notes[col.path];
  const todos = state.todos[col.path] || [];
  const todoHtml = todos.length ? `<div class="folder-todo" data-todo title="Open this folder's to-do list"><span class="todo-count">${todos.filter((t) => t.done).length}/${todos.length}</span><span>To-do</span></div>` : '';
  const noteHtml = (note ? `<div class="folder-note" data-note title="Click to edit this folder's note">${line('documents')}<span>${esc(note)}</span></div>` : '') + todoHtml;
  const bg = state.folderBg[col.path];
  const bgAttr = bg ? ` style="--bg-img:url('${esc(fileUri(bg))}')"` : '';
  if (grid) {
    pane.listEl.innerHTML = `${noteHtml}<div class="list-body grid ${focused ? 'focused' : ''}${bg ? ' has-bg' : ''}" data-col="${lastIdx}" data-path="${esc(col.path)}" style="--tile:${pane.gridSize || S().gridSize}px;${bg ? `--bg-img:url('${esc(fileUri(bg))}')` : ''}">${body}</div>`;
    $('.list-body', pane.listEl).scrollTop = top;
    col.shownPaths = vis.map((e) => e.path); // what the grid shows, so a later change can patch it in place
    col.tileSig = new Map(vis.map((e) => [e.path, tileSig(e)]));
    return;
  }
  pane.listEl.style.setProperty('--cols', `18px minmax(110px, 1fr) ${cols.map((c) => `${c.w}px`).join(' ')}`);
  pane.listEl.innerHTML = `${noteHtml}
    <div class="list-head"><span></span>${head('name', 'Name')}${cols.map((c) => head(c.sort, c.label, c.cls)).join('')}</div>
    <div class="list-body ${focused ? 'focused' : ''}${bg ? ' has-bg' : ''}" data-col="${lastIdx}" data-path="${esc(col.path)}"${bgAttr}>${body}</div>`;
  $('.list-body', pane.listEl).scrollTop = top;
}

function colEl(pane, k) {
  const tab = tabOf(pane);
  return k === tab.columns.length - 1 ? $('.list-body', pane.listEl) : $(`.pcol[data-col="${k}"]`, pane.parentsEl);
}

function ensureCursorVisible(pane) {
  const tab = tabOf(pane);
  const col = tab.columns[tab.focusCol];
  const scope = colEl(pane, tab.focusCol);
  if (!scope) return;
  if (col && col.cursor) {
    const row = scope.querySelector(`.row[data-path="${CSS.escape(col.cursor)}"]`);
    if (row) row.scrollIntoView({ block: 'nearest' });
  }
  if (scope.classList.contains('pcol')) {
    const box = pane.parentsEl;
    const l = scope.offsetLeft, r = l + scope.offsetWidth;
    if (l < box.scrollLeft) box.scrollLeft = l;
    else if (r > box.scrollLeft + box.clientWidth) box.scrollLeft = r - box.clientWidth;
  }
}
function scrollParentsToEnd(pane) { pane.parentsEl.scrollLeft = pane.parentsEl.scrollWidth; }

function setActivePane(i, render = true) {
  if (!state.dual) i = 0;
  if (state.active === i) return;
  state.active = i;
  if (render) for (const p of state.panes) renderPane(p);
  else for (const p of state.panes) if (p.index !== i) renderPane(p);
  renderSidebarCurrent();
  updatePreview();
  saveState();
}

// Swap highlight classes only: a full re-render on mousedown would replace
// the element under the cursor and swallow the click or drag.
function lightActivate(i) {
  if (!state.dual) i = 0;
  if (state.active === i) return;
  state.active = i;
  for (const p of state.panes) {
    const on = p.index === i;
    p.el.classList.toggle('active', state.dual && on);
    p.el.querySelectorAll('.focused').forEach((el) => el.classList.remove('focused'));
    if (on) colEl(p, tabOf(p).focusCol)?.classList.add('focused');
  }
  renderSidebarCurrent();
  saveState();
}

