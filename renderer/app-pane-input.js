'use strict';
/* Nova Commander — renderer. Marquee selection and per-pane mouse bindings. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Pane events
 * ======================================================= */
// Left-drag from empty space (or, in list view, from the Ext/Age/Date/Size cells of a row)
// draws a selection box. Ctrl/Shift adds to the existing selection.
function bindMarquee(pane) {
  pane.bodyEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const box = e.target.closest('.list-body, .pcol');
    if (!box || e.target.closest('.rename-input, .list-head, [data-note]')) return;
    const row = e.target.closest('.row[data-path]');
    const listCells = !box.classList.contains('grid') && box.classList.contains('list-body');
    if (row && !(listCells && !e.target.closest('.r-name, .r-icon'))) return;
    if (e.offsetX > box.clientWidth) return; // on the scrollbar
    e.preventDefault(); // no native file drag or text selection from here
    const tab = tabOf(pane);
    const k = +box.dataset.col;
    const col = tab.columns[k];
    if (!col) return;
    const keep = e.ctrlKey || e.metaKey || e.shiftKey ? new Set(col.sel) : new Set();
    const at = (ev) => { const r = box.getBoundingClientRect(); return { x: ev.clientX - r.left + box.scrollLeft, y: ev.clientY - r.top + box.scrollTop }; };
    const start = at(e);
    let rectEl = null, hit = new Set();
    const move = (ev) => {
      const cur = at(ev);
      if (!rectEl && Math.hypot(cur.x - start.x, cur.y - start.y) < 4) return;
      const br = box.getBoundingClientRect();
      // shortcut: scrolls only while the mouse moves, upgrade to a timer if long lists feel slow.
      if (ev.clientY > br.bottom - 16) box.scrollTop += 20; else if (ev.clientY < br.top + 16) box.scrollTop -= 20;
      if (!rectEl) { rectEl = document.createElement('div'); rectEl.className = 'marquee'; document.body.appendChild(rectEl); }
      const x1 = Math.min(start.x, cur.x), x2 = Math.max(start.x, cur.x), y1 = Math.min(start.y, cur.y), y2 = Math.max(start.y, cur.y);
      const clip = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      const L = clip(x1 - box.scrollLeft + br.left, br.left, br.right), R = clip(x2 - box.scrollLeft + br.left, br.left, br.right);
      const T = clip(y1 - box.scrollTop + br.top, br.top, br.bottom), B = clip(y2 - box.scrollTop + br.top, br.top, br.bottom);
      Object.assign(rectEl.style, { left: `${L}px`, top: `${T}px`, width: `${R - L}px`, height: `${B - T}px` });
      hit = new Set(keep);
      for (const r of box.querySelectorAll('.row[data-path]')) {
        const rr = r.getBoundingClientRect();
        const rx = rr.left - br.left + box.scrollLeft, ry = rr.top - br.top + box.scrollTop;
        const inside = rx < x2 && rx + rr.width > x1 && ry < y2 && ry + rr.height > y1;
        if (inside) hit.add(r.dataset.path);
        r.classList.toggle('sel', hit.has(r.dataset.path));
      }
    };
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      if (!rectEl) return; // plain click: the click handler deals with it
      rectEl.remove();
      pane.marqueeDone = true;
      setTimeout(() => { pane.marqueeDone = false; }, 0); // only swallow this drag's own click
      if (hit.size === 1) { selectEntry(pane, tab, k, [...hit][0]); return; }
      col.sel = hit;
      const vis = visible(tab, col).filter((x) => hit.has(x.path));
      col.cursor = col.anchor = vis.length ? vis[vis.length - 1].path : null;
      tab.focusCol = k;
      if (tab.view === 'columns') { tab.columns.length = k + 1; tab.token++; }
      syncPath(tab);
      renderPane(pane);
      updatePreview();
      renderSidebarCurrent();
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  });
}

function colIndexFrom(el, tab) {
  const c = el.closest('[data-col]');
  return c ? +c.dataset.col : tab.columns.length - 1;
}

function bindPane(pane) {
  pane.el.addEventListener('mousedown', () => lightActivate(pane.index));

  pane.el.querySelector('.addr [data-act="menu"]').addEventListener('click', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    paneMenu(r.left, r.bottom + 2, pane);
  });

  pane.el.querySelector('.cur-bar').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const tab = tabOf(pane);
    if (b.dataset.act === 'back') goHistory(pane, -1);
    else if (b.dataset.act === 'forward') goHistory(pane, 1);
    else if (b.dataset.act === 'up') goUp(pane);
    else if (b.dataset.act === 'newfolder') createItem('folder', currentDir(tab));
    else if (b.dataset.act === 'refresh') refreshDirs(tab.columns.map((c) => c.path));
    else if (b.dataset.view) setView(pane, b.dataset.view);
  });
  pane.el.querySelector('.cur-tools').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    const tab = tabOf(pane);
    if (b?.dataset.act === 'refresh') refreshDirs(tab.columns.map((c) => c.path));
    else if (b?.dataset.act === 'terminal') openTerminal(currentDir(tab));
    else if (b?.dataset.act === 'search') openSearch(pane);
    else if (b?.dataset.act === 'type') {
      const r = b.getBoundingClientRect();
      showMenu(r.left, r.bottom + 2, TYPE_FILTERS.map(([k, label]) => ({
        label: `${label}${tab.typeFilter === k ? '  ●' : ''}`, icon: k ? 'funnel' : 'selectAll',
        act: () => { tab.typeFilter = k; tab.focusCol = tab.columns.length - 1; renderPane(pane); updatePreview(); },
      })));
    }
  });
  pane.el.querySelector('.addr [data-act="dual"]').addEventListener('click', toggleDual);
  pane.statusEl.querySelector('.ps-toggle').addEventListener('click', toggleInfo);
  pane.el.querySelector('.pane-zoom').addEventListener('input', (e) => setPaneZoom(pane, +e.target.value));

  pane.crumbsEl.addEventListener('click', (e) => {
    const c = e.target.closest('[data-crumb]');
    if (c) navigate(pane, tabOf(pane), c.dataset.crumb);
    else if (!e.target.closest('input')) editPath(pane);
  });

  pane.filterEl.addEventListener('input', () => {
    const tab = tabOf(pane);
    tab.filter = pane.filterEl.value;
    tab.focusCol = tab.columns.length - 1;
    renderBody(pane);
    updatePreview();
  });
  pane.filterEl.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation(); // keep the pane's own menu from replacing this one
    const tab = tabOf(pane);
    showMenu(e.clientX, e.clientY, [
      { label: 'Save this filter…', icon: 'star', disabled: !tab.filter, act: () => saveFilter(tab.filter) },
      ...(S().savedFilters.length ? ['-'] : []),
      ...S().savedFilters.map((f) => ({ label: f.name, icon: 'search', act: () => { pane.filterEl.value = f.text; pane.filterEl.dispatchEvent(new Event('input')); } })),
    ]);
  });
  pane.filterEl.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { pane.filterEl.value = ''; pane.filterEl.dispatchEvent(new Event('input')); pane.filterEl.blur(); }
    else if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      pane.filterEl.blur();
      const tab = tabOf(pane);
      const k = tab.columns.length - 1;
      const first = visible(tab, tab.columns[k])[0];
      if (first) selectEntry(pane, tab, k, first.path);
    }
  });

  pane.tabsEl.addEventListener('click', (e) => {
    const close = e.target.closest('[data-close]');
    if (close) { closeTab(pane, +close.dataset.close); return; }
    if (e.target.closest('.tab-add')) { addTab(pane); return; }
    const t = e.target.closest('[data-tab]');
    // Clicks re-render the tabs, so Chromium never fires dblclick on them; use the click count.
    if (t && e.detail === 2) renameTab(pane, +t.dataset.tab);
    else if (t) activateTab(pane, +t.dataset.tab);
  });
  pane.tabsEl.addEventListener('auxclick', (e) => {
    const t = e.target.closest('[data-tab]');
    if (t && e.button === 1) closeTab(pane, +t.dataset.tab);
  });
  pane.tabsEl.addEventListener('dblclick', (e) => { if (!e.target.closest('.tab')) addTab(pane); });
  // Ctrl + wheel resizes thumbnails.
  pane.listEl.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey) || tabOf(pane).view !== 'grid') return;
    e.preventDefault();
    setPaneZoom(pane, (pane.gridSize || S().gridSize) + (e.deltaY < 0 ? 12 : -12));
  }, { passive: false });
  pane.tabsEl.addEventListener('contextmenu', (e) => {
    const t = e.target.closest('[data-tab]');
    if (!t) return;
    e.preventDefault();
    tabMenu(e.clientX, e.clientY, pane, +t.dataset.tab);
  });

  pane.infoEl.addEventListener('click', (e) => {
    const map = e.target.closest('[data-map]');
    if (map) { e.preventDefault(); const [lat, lon] = map.dataset.map.split(','); api.openMap(+lat, +lon); return; }
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const tab = tabOf(pane);
    const paths = selectedPaths();
    switch (b.dataset.a) {
      case 'cut': setClipboard('cut', paths); break;
      case 'copy': setClipboard('copy', paths); break;
      case 'paste': paste(currentDir(tab)); break;
      case 'rename': if (paths.length === 1) startRename(pane, paths[0]); break;
      case 'copypath': copyPaths(paths.length ? paths : [currentDir(tab)]); break;
      case 'trash': trashPaths(paths); break;
    }
  });

  const body = pane.bodyEl;
  bindMarquee(pane);
  body.addEventListener('click', (e) => {
    if (pane.marqueeDone) { pane.marqueeDone = false; return; }
    if (e.target.closest('.rename-input') || e.target.closest('.cur-bar') || e.target.closest('.cur-title')) return;
    const tab = tabOf(pane);
    if (e.target.closest('[data-note]')) { editNote(currentDir(tab)); return; }
    if (e.target.closest('[data-todo]')) { editTodos(currentDir(tab)); return; }
    const sortH = e.target.closest('[data-sort]');
    if (sortH) { setSort(pane, tab, sortH.dataset.sort); return; }
    if (e.target.closest('.list-head')) return;
    const row = e.target.closest('.row[data-path]');
    const k = colIndexFrom(e.target, tab);
    if (!row) {
      const col = tab.columns[k];
      if (!col) return;
      tab.focusCol = k;
      col.sel.clear();
      col.cursor = null;
      if (tab.view === 'columns') { tab.columns.length = k + 1; tab.token++; }
      syncPath(tab);
      renderPane(pane);
      updatePreview();
      renderSidebarCurrent();
      return;
    }
    const mods = { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey };
    // The first click re-renders the list, so Chromium never fires dblclick on the row;
    // treat the second click of a double-click as "open". Open what the first click hit:
    // in columns view the list shifts between the clicks.
    if (e.detail === 2 && !mods.ctrl && !mods.shift && pane.firstClick) {
      const { path, isDir } = pane.firstClick;
      pane.firstClick = null;
      if (isDir) navigate(pane, tab, path); else openFile(path);
      return;
    }
    pane.firstClick = { path: row.dataset.path, isDir: !!tab.columns[k]?.map.get(row.dataset.path)?.isDir };
    selectEntry(pane, tab, k, row.dataset.path, { ...mods, focusChild: !mods.ctrl && !mods.shift });
  });
  body.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    setActivePane(pane.index);
    const tab = tabOf(pane);
    const k = colIndexFrom(e.target, tab);
    const col = tab.columns[k];
    if (!col) return;
    const row = e.target.closest('.row[data-path]');
    if (row) {
      const p = row.dataset.path;
      if (!col.sel.has(p)) selectEntry(pane, tab, k, p);
      else { tab.focusCol = k; renderPane(pane); }
      itemMenu(e.clientX, e.clientY, pane, tab, tab.columns[k]);
    } else {
      backgroundMenu(e.clientX, e.clientY, pane, tab, col.path);
    }
  });
}

