'use strict';
/* Nova Commander — renderer. Drag and drop. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Drag & drop — default action is MOVE, hold Ctrl to copy
 * ======================================================= */
let drag = null;          // internal drag: { paths, dirs }
let dropEl = null;
let spring = { el: null, t: 0 };
const tipEl = $('#drag-tip');
const ghostEl = $('#drag-ghost');

let favDrag = null; // key "group:index" of a favorite being reordered
function beginDrag(e, paths, first) {
  e.dataTransfer.effectAllowed = 'all';
  e.dataTransfer.setData('application/x-nova-paths', JSON.stringify(paths));
  e.dataTransfer.setData('text/uri-list', paths.map(fileUri).join('\r\n'));
  e.dataTransfer.setData('text/plain', paths.join('\n'));
  ghostEl.innerHTML = `<span class="r-icon">${iconFor(first)}</span><span>${esc(first.name)}</span>${paths.length > 1 ? `<span class="badge">${paths.length}</span>` : ''}`;
  e.dataTransfer.setDragImage(ghostEl, 14, 16);
  document.body.classList.add('dragging');
}
function clearFavIns() {
  document.querySelectorAll('.ins-before, .ins-after, .ins-end').forEach((el) => el.classList.remove('ins-before', 'ins-after', 'ins-end'));
}

document.addEventListener('dragstart', (e) => {
  const fav = e.target.closest?.('[data-fav]');
  if (fav) {
    favDrag = fav.dataset.fav;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-nova-fav', favDrag);
    return;
  }
  const dl = e.target.closest?.('[data-dl-item], [data-dl-all]');
  if (dl) {
    const items = dl.dataset.dlItem ? state.dropList.filter((x) => x.path === dl.dataset.dlItem) : state.dropList.slice();
    if (!items.length) return;
    drag = { paths: items.map((x) => x.path), dirs: items.filter((x) => x.isDir).map((x) => x.path), fromDropList: true };
    beginDrag(e, drag.paths, { name: P.basename(items[0].path), isDir: items[0].isDir });
    return;
  }
  const row = e.target.closest?.('.row[data-path]');
  if (!row || row.classList.contains('renaming')) return;
  const pane = state.panes.find((p) => p.el === row.closest('.pane'));
  if (!pane) return;
  const path = row.dataset.path;
  // Rows come from a folder column or from the search results; both expose sel/cursor/anchor/map.
  let src, ordered;
  if (row.closest('.search')) {
    src = pane.search;
    ordered = () => searchSel(pane);
  } else {
    const tab = tabOf(pane);
    src = tab.columns[colIndexFrom(row, tab)];
    ordered = () => orderedSel(tab, src);
  }
  let paths;
  if (src.sel.has(path)) paths = ordered();
  else {
    // Select just the dragged row without re-rendering (re-rendering would cancel the drag).
    src.sel = new Set([path]);
    src.cursor = src.anchor = path;
    row.parentElement.querySelectorAll('.row.sel').forEach((r) => r.classList.remove('sel'));
    row.classList.add('sel');
    paths = [path];
  }
  drag = { paths, dirs: paths.filter((p) => src.map.get(p)?.isDir) };
  beginDrag(e, paths, src.map.get(paths[0]) || { name: P.basename(paths[0]), isDir: false });
});

function dropInfo(target, e) {
  if (!target) return { valid: false };
  const dir = target.dataset.drop;
  const external = !drag;
  if (external && !e.dataTransfer.types.includes('Files') && !e.dataTransfer.types.includes('text/uri-list')) return { valid: false };
  if (dir === 'trash:') return { valid: true, mode: 'trash', label: 'Move to Trash' };
  if (dir.startsWith('fav:')) {
    const gi = +dir.slice(4) || 0;
    if (drag && !drag.dirs.length) return { valid: false, reason: 'Only folders can be added to Favorites' };
    return { valid: true, mode: 'fav', gi, label: `Add to ${state.favGroups[gi]?.name || 'Favorites'}` };
  }
  if (dir === 'drop:') {
    if (drag?.fromDropList) return { valid: false, reason: 'Already on the Drop List' };
    return { valid: true, mode: 'droplist', label: 'Add to the Drop List' };
  }
  // Plain drag moves, Ctrl copies, Ctrl+Shift creates symbolic links.
  const mode = e.ctrlKey && e.shiftKey ? 'link' : e.ctrlKey ? 'copy' : 'move';
  if (drag && mode !== 'link') {
    if (drag.paths.some((p) => P.isInside(dir, p))) return { valid: false, reason: 'Can’t drop a folder into itself' };
    if (mode === 'move' && drag.paths.every((p) => P.dirname(p) === dir)) return { valid: false, reason: 'Already in this folder · hold Ctrl to duplicate' };
  }
  const verb = { move: 'Move to', copy: 'Copy to', link: 'Create links in' }[mode];
  return { valid: true, mode, dir, label: `${verb} ${dirLabel(dir)}` };
}

function setDropEl(el) {
  if (dropEl === el) return;
  dropEl?.classList.remove('drop-target');
  dropEl = el;
  dropEl?.classList.add('drop-target');
}

function showTip(e, info) {
  if (!info.label && !info.reason) { tipEl.hidden = true; return; }
  tipEl.hidden = false;
  tipEl.className = info.valid ? (info.mode === 'copy' ? 'copy' : '') : 'invalid';
  tipEl.innerHTML = info.valid ? `${esc(info.label)}${info.mode === 'move' ? '<kbd>Ctrl = copy</kbd><kbd>Ctrl+Shift = link</kbd>' : ''}` : esc(info.reason);
  tipEl.style.left = e.clientX + 16 + 'px';
  tipEl.style.top = e.clientY + 18 + 'px';
}

function springLoad(target) {
  const isFolderRow = target && target.matches('.row[data-drop]');
  const isTab = target && target.matches('.tab:not(.active)');
  if (!S().springOpen || (!isFolderRow && !isTab)) { clearTimeout(spring.t); spring.el = null; return; }
  if (spring.el === target) return;
  clearTimeout(spring.t);
  spring.el = target;
  spring.t = setTimeout(() => {
    if (spring.el !== target || !target.isConnected) return;
    const pane = state.panes.find((p) => p.el === target.closest('.pane'));
    if (!pane) return;
    if (isTab) { activateTab(pane, +target.dataset.tab); return; }
    const tab = tabOf(pane);
    if (tab.view === 'columns') selectEntry(pane, tab, colIndexFrom(target, tab), target.dataset.path);
    else navigate(pane, tab, target.dataset.path);
  }, 750);
}

document.addEventListener('dragover', (e) => {
  e.preventDefault();
  if (favDrag) {
    // Reordering favorites: show where the item will land.
    clearFavIns();
    const over = e.target.closest?.('[data-fav]');
    const sec = e.target.closest?.('[data-group]');
    if (over) {
      const r = over.getBoundingClientRect();
      over.classList.add(e.clientY > r.top + r.height / 2 ? 'ins-after' : 'ins-before');
    } else if (sec) sec.classList.add('ins-end');
    e.dataTransfer.dropEffect = over || sec ? 'move' : 'none';
    tipEl.hidden = true;
    return;
  }
  const target = e.target.closest?.('[data-drop]') || null;
  const info = dropInfo(target, e);
  setDropEl(info.valid ? target : null);
  e.dataTransfer.dropEffect = info.valid ? ({ copy: 'copy', fav: 'copy', droplist: 'copy', link: 'link' }[info.mode] || 'move') : 'none';
  showTip(e, info);
  springLoad(info.valid ? target : null);
});

document.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) { setDropEl(null); tipEl.hidden = true; }
});

function endDrag() {
  if (!drag && !dropEl && tipEl.hidden) return;
  drag = null;
  setDropEl(null);
  tipEl.hidden = true;
  clearTimeout(spring.t);
  spring.el = null;
  document.body.classList.remove('dragging');
  for (const p of state.panes) {
    if (!patchGridSel(p)) renderPane(p); // grid view: sync the highlight only, so the thumbnails aren't redrawn after every drop
    renderSearch(p);
    // A drag may have selected a folder without opening its column; open it now.
    const tab = tabOf(p);
    const col = tab.columns[tab.focusCol];
    if (tab.view === 'columns' && col && col.sel.size === 1) {
      const sel = [...col.sel][0];
      if (col.map.get(sel)?.isDir && tab.columns[tab.focusCol + 1]?.path !== sel) {
        tab.columns.length = tab.focusCol + 1;
        openChild(p, tab, tab.focusCol, sel);
      }
    }
  }
  updatePreview();
}
document.addEventListener('dragend', () => { favDrag = null; clearFavIns(); endDrag(); });
document.addEventListener('mousemove', (e) => { if (drag && !e.buttons) endDrag(); });

document.addEventListener('drop', async (e) => {
  e.preventDefault();
  if (favDrag) {
    const key = favDrag;
    favDrag = null;
    clearFavIns();
    const over = e.target.closest?.('[data-fav]');
    const sec = e.target.closest?.('[data-group]');
    if (over && over.dataset.fav !== key) {
      const { gi, ii } = favAt(over.dataset.fav);
      const r = over.getBoundingClientRect();
      moveFavorite(key, gi, e.clientY > r.top + r.height / 2 ? ii + 1 : ii);
    } else if (!over && sec) moveFavorite(key, +sec.dataset.group);
    return;
  }
  const target = e.target.closest?.('[data-drop]') || null;
  const info = dropInfo(target, e);
  let paths = drag?.paths;
  const dirs = drag?.dirs;
  const fromDropList = !!drag?.fromDropList;
  if (!paths) {
    paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
    if (!paths.length) {
      paths = (e.dataTransfer.getData('text/uri-list') || '').split(/\r?\n/)
        .filter((u) => u.startsWith('file://')).map((u) => decodeURIComponent(new URL(u).pathname));
    }
  }
  endDrag();
  if (!info.valid || !paths || !paths.length) return;
  if (info.mode === 'trash') { trashPaths(paths); return; }
  if (info.mode === 'fav') {
    let favDirs = dirs;
    if (!favDirs) {
      const stats = await Promise.all(paths.map((p) => api.stat(p)));
      favDirs = paths.filter((p, i) => stats[i].ok && stats[i].entry.isDir);
    }
    addFavorites(favDirs, info.gi);
    return;
  }
  if (info.mode === 'droplist') {
    const stats = dirs ? null : await Promise.all(paths.map((p) => api.stat(p)));
    addToDropList(paths.map((p, i) => ({ path: p, isDir: dirs ? dirs.includes(p) : !!stats[i].entry?.isDir })));
    return;
  }
  if (info.mode === 'link') { makeLinks(paths, info.dir, 'sym'); return; }
  const res = await transfer(paths, info.dir, info.mode);
  if (fromDropList && info.mode === 'move' && res) removeFromDropList(res.done.map((d) => d.from));
});

