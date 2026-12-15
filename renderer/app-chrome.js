'use strict';
/* Nova Commander — renderer. Toolbar, menus and chrome buttons. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Chrome: title bar, sidebar, divider
 * ======================================================= */
function bindChrome() {
  $('#win-min').onclick = api.win.min;
  $('#win-max').onclick = api.win.max;
  $('#win-close').onclick = api.win.close;
  $('#titlebar').addEventListener('dblclick', (e) => { if (e.target.closest('.tb-drag')) api.win.max(); });

  $('#btn-theme').innerHTML = line('palette');
  $('#btn-hidden').innerHTML = line('eye');
  $('#btn-dual').innerHTML = line('dual');
  $('#btn-preview').innerHTML = line('panelBottom');
  $('#btn-undo').innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
  $('#btn-theme').onclick = () => setTheme(state.theme + 1);
  $('#btn-theme').oncontextmenu = (e) => {
    e.preventDefault();
    showMenu(e.clientX, e.clientY, THEMES.map(([, name], i) => ({ label: (i === state.theme ? '● ' : '') + name, icon: 'palette', act: () => setTheme(i) })));
  };
  $('#btn-undo').onclick = () => undo();
  $('#btn-settings').innerHTML = line('settings');
  $('#btn-settings').onclick = openSettings;
  bindOps();
  $('#btn-hidden').onclick = toggleHidden;
  $('#btn-dual').onclick = toggleDual;
  $('#btn-preview').onclick = toggleInfo;

  const sb = $('#sidebar');
  sb.addEventListener('click', (e) => {
    const fold = e.target.closest('[data-collapse]');
    if (fold) { const id = fold.dataset.collapse; if (state.collapsed[id]) delete state.collapsed[id]; else state.collapsed[id] = true; sidebarChanged(); return; }
    const um = e.target.closest('[data-unmount]');
    if (um) { unmountShare(um.dataset.unmount); return; }
    if (e.target.closest('[data-connect]')) { connectDialog(); return; }
    if (e.target.closest('[data-cloud-add]')) { addCloudAccount(); return; }
    if (e.target.closest('[data-cloud-refresh]')) { refreshCloud(); return; }
    const mu = e.target.closest('[data-mega-upload]');
    if (mu) { megaUpload(mu.dataset.megaUpload); return; }
    const cl = e.target.closest('[data-cloud]');
    if (cl) { openCloud(cl.dataset.cloud, cl.dataset.mounted === '1'); return; }
    const tg = e.target.closest('[data-tagged]');
    if (tg) { showTagged(+tg.dataset.tagged); return; }
    const sv = e.target.closest('[data-saved-search]');
    if (sv) { runSavedSearch(state.savedSearches[+sv.dataset.savedSearch]); return; }
    const add = e.target.closest('[data-fav-add]');
    if (add) { addFavorites([currentDir(tabOf(activePane()))], +add.dataset.favAdd); return; }
    if (e.target.closest('[data-recent-clear]')) { state.recent = []; sidebarChanged(); return; }
    const dl = e.target.closest('[data-dl]');
    if (dl) { if (dl.dataset.dl === 'clear') removeFromDropList(state.dropList.map((x) => x.path)); else applyDropList(dl.dataset.dl); return; }
    const rm = e.target.closest('[data-dl-remove]');
    if (rm) { removeFromDropList([rm.dataset.dlRemove]); return; }
    const dli = e.target.closest('[data-dl-item]');
    if (dli) { locate(dli.dataset.dlItem); return; }
    const treeTg = e.target.closest('[data-tree-toggle]');
    if (treeTg) { toggleTree(treeTg.dataset.treeToggle); return; }
    const mt = e.target.closest('[data-mount-dev]');
    if (mt) { mountDrive(mt.dataset.mountDev); return; }
    const it = e.target.closest('[data-nav]');
    if (!it) return;
    const pane = activePane();
    navigate(pane, tabOf(pane), it.dataset.nav);
  });
  sb.addEventListener('auxclick', (e) => {
    const it = e.target.closest('[data-nav]');
    if (it && e.button === 1) addTab(activePane(), it.dataset.nav);
  });
  sb.addEventListener('contextmenu', (e) => {
    const cl = e.target.closest('[data-cloud]');
    if (cl) { e.preventDefault(); cloudMenu(cl.dataset.cloud, cl.dataset.mounted === '1', e.clientX, e.clientY); return; }
    const ud = e.target.closest('[data-mount-dev]');
    if (ud) {
      e.preventDefault();
      const d = state.drives.find((x) => x.unmounted && x.dev === ud.dataset.mountDev);
      if (d) showMenu(e.clientX, e.clientY, driveItems(d));
      return;
    }
    const saved = e.target.closest('[data-saved-search]');
    if (saved) {
      e.preventDefault();
      const i = +saved.dataset.savedSearch;
      showMenu(e.clientX, e.clientY, [
        { label: 'Open', icon: 'open', act: () => runSavedSearch(state.savedSearches[i]) },
        { label: 'Rename…', icon: 'rename', act: () => renameSavedSearch(i) },
        '-',
        { label: 'Delete', icon: 'x', danger: true, act: () => deleteSavedSearch(i) },
      ]);
      return;
    }
    const head = e.target.closest('[data-group-head]');
    if (head) {
      e.preventDefault();
      const gi = +head.dataset.groupHead;
      const n = state.favGroups.length;
      showMenu(e.clientX, e.clientY, [
        { label: 'Add current folder', icon: 'plus', act: () => addFavorites([currentDir(tabOf(activePane()))], gi) },
        { label: 'New group…', icon: 'folderPlus', act: newFavGroup },
        { label: 'Rename group…', icon: 'rename', act: () => renameFavGroup(gi) },
        '-',
        { label: 'Move group up', icon: 'up', disabled: gi === 0, act: () => moveFavGroup(gi, -1) },
        { label: 'Move group down', icon: 'up', disabled: gi === n - 1, act: () => moveFavGroup(gi, 1) },
        '-',
        { label: 'Delete group', icon: 'x', danger: true, act: () => deleteFavGroup(gi) },
      ]);
      return;
    }
    const it = e.target.closest('[data-nav]');
    if (!it) return;
    e.preventDefault();
    const p = it.dataset.nav;
    const items = [
      { label: 'Open', icon: 'open', act: () => navigate(activePane(), tabOf(activePane()), p) },
      { label: 'Open in new tab', icon: 'tab', act: () => addTab(activePane(), p) },
      ...(state.dual ? [{ label: 'Open in other pane', icon: 'moveRight', act: () => navigate(otherPane(), tabOf(otherPane()), p) }] : []),
      { label: 'Open in terminal', icon: 'terminal', act: () => openTerminal(p) },
      { label: 'Copy path', icon: 'link', act: () => copyPaths([p]) },
    ];
    if (it.dataset.fav) {
      const key = it.dataset.fav;
      const { gi, ii, g } = favAt(key);
      items.push('-', { label: 'Rename…', icon: 'rename', act: () => renameFavorite(key) });
      if (ii > 0) items.push({ label: 'Move up', icon: 'up', act: () => moveFavorite(key, gi, ii - 1) });
      if (ii < g.items.length - 1) items.push({ label: 'Move down', icon: 'up', act: () => moveFavorite(key, gi, ii + 2) });
      state.favGroups.forEach((og, ogi) => { if (ogi !== gi) items.push({ label: `Move to “${og.name}”`, icon: 'moveRight', act: () => moveFavorite(key, ogi) }); });
      items.push({ label: 'New group…', icon: 'folderPlus', act: newFavGroup });
      items.push('-', { label: 'Remove from Favorites', icon: 'x', danger: true, act: () => removeFavorite(key) });
    } else if (it.dataset.mount) {
      items.push('-', { label: 'Unmount', icon: 'eject', act: () => unmountShare(p) });
    } else if (it.dataset.recent) {
      items.push('-', { label: 'Add to Favorites', icon: 'star', act: () => addFavorites([p]) });
      items.push({ label: 'Remove from Recent', icon: 'x', act: () => { state.recent = state.recent.filter((x) => x !== p); sidebarChanged(); } });
    } else items.push('-', { label: 'Add to Favorites', icon: 'star', act: () => addFavorites([p]) });
    const drv = it.classList.contains('sb-drive') && state.drives.find((x) => !x.unmounted && x.path === p);
    if (drv) items.push('-', ...driveItems(drv));
    showMenu(e.clientX, e.clientY, items);
  });

  const div = $('#pane-divider');
  div.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const box = $('#panes').getBoundingClientRect();
    const stacked = S().layout === 'stacked';
    const move = (ev) => {
      const f = stacked ? (ev.clientY - box.top) / box.height : (ev.clientX - box.left) / box.width;
      state.split = Math.min(0.8, Math.max(0.2, f));
      applySplit();
    };
    const up = () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); saveState(); };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  });
  div.addEventListener('dblclick', () => { state.split = 0.5; applySplit(); saveState(); });

  api.win.onState((max) => {
    $('#win-max').innerHTML = max
      ? '<svg viewBox="0 0 24 24"><rect x="5" y="8" width="11" height="11" rx="1"/><path d="M8 8V6a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-2"/></svg>'
      : '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>';
  });

  // A move fires several change events for one folder: refresh each folder once, after they settle.
  const changed = new Set();
  let changedT = 0;
  api.onChanged((dir) => {
    changed.add(dir);
    clearTimeout(changedT);
    changedT = setTimeout(() => { const dirs = [...changed]; changed.clear(); for (const d of dirs) refreshDir(d); }, 150);
  });
  // A thumbnail that can't be decoded falls back to the file-type icon.
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (img.tagName !== 'IMG' || !img.closest('.g-thumb')) return;
    const path = img.closest('[data-path]')?.dataset.path || '';
    img.outerHTML = iconFor({ name: P.basename(path), isDir: false }, { big: true });
  }, true);
  window.addEventListener('focus', () => { loadPlaces(); refreshCloud(); refreshTree(); });
  api.cloud.onChanged(() => refreshCloud());
  api.onDrivesChanged(() => loadPlaces());
  // Keep the age badges current.
  setInterval(() => { for (const p of visiblePanes()) if (!p.renaming && !drag) renderBody(p); }, 60000);
}

