'use strict';
/* Nova Commander — renderer. Context menus. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Context menus
 * ======================================================= */
const menuEl = $('#ctxmenu');
// Menu items are '-' separators, { label, icon, key, act, disabled, danger },
// or { swatches: true, current, act(tagIndex) } for the colour-tag row.
function swatchRow(it, i) {
  const sw = TAGS.slice(1).map(([name, c], j) => `<button class="sw ${it.current === j + 1 ? 'on' : ''}" data-sw="${j + 1}" title="${name} (Alt+${j + 1})" style="--tag:${c}"></button>`).join('');
  return `<div class="mi-swatches" data-i="${i}"><span class="mi-sw-label">Tag</span>${sw}<button class="sw none" data-sw="0" title="Remove tag (Alt+0)">${line('x')}</button></div>`;
}
function showMenu(x, y, items) {
  menuEl.innerHTML = items.map((it, i) => it === '-' ? '<div class="msep"></div>' : it.swatches ? swatchRow(it, i) :
    `<div class="mi ${it.danger ? 'danger' : ''} ${it.disabled ? 'disabled' : ''}" data-i="${i}">${line(it.icon || '')}<span class="mi-label">${esc(it.label)}</span>${it.key ? `<span class="mi-key">${it.key}</span>` : ''}${it.sub ? '<span class="mi-key">▸</span>' : ''}</div>`).join('');
  menuEl.hidden = false;
  const r = menuEl.getBoundingClientRect();
  menuEl.style.left = Math.min(x, innerWidth - r.width - 6) + 'px';
  menuEl.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + 'px';
  menuEl.onclick = (e) => {
    const mi = e.target.closest('[data-i]');
    if (!mi) return;
    const it = items[+mi.dataset.i];
    const sw = e.target.closest('[data-sw]');
    if (it.swatches && !sw) return;
    if (it.sub) { showMenu(x, y, [{ label: 'Back', icon: 'back', act: () => showMenu(x, y, items) }, '-', ...it.sub]); return; }
    hideMenu();
    if (it.swatches) it.act(+sw.dataset.sw); else it.act();
  };
}
function hideMenu() { menuEl.hidden = true; }
document.addEventListener('mousedown', (e) => { if (!menuEl.hidden && !menuEl.contains(e.target)) hideMenu(); }, true);
window.addEventListener('blur', hideMenu);

function itemMenu(x, y, pane, tab, col) {
  const paths = orderedSel(tab, col);
  const single = paths.length === 1 ? col.map.get(paths[0]) : null;
  const dirs = paths.filter((p) => col.map.get(p)?.isDir);
  const items = [];
  if (single?.isDir) {
    items.push({ label: 'Open', icon: 'open', key: 'Enter', act: () => navigate(pane, tab, single.path) });
    items.push({ label: 'Open in new tab', icon: 'tab', act: () => addTab(pane, single.path) });
    if (state.dual) items.push({ label: 'Open in other pane', icon: 'moveRight', act: () => navigate(otherPane(), tabOf(otherPane()), single.path) });
    items.push({ label: 'Open in terminal', icon: 'terminal', act: () => openTerminal(single.path) });
  } else {
    items.push({ label: paths.length > 1 ? `Open ${paths.length} items` : 'Open', icon: 'open', key: 'Enter', act: () => paths.slice(0, 12).forEach(openFile) });
    if (single) items.push({ label: 'Open with…', icon: 'appWindow', key: kb('openWith'), act: () => openWithDialog(single.path) });
    items.push(...runItems(single));
  }
  items.push({ label: 'Quick Look', icon: 'quicklook', key: kb('quickLook'), act: () => quickLook() });
  if (dirs.length) items.push({ label: 'Add to Favorites', icon: 'star', act: () => addFavorites(dirs) });
  items.push('-');
  items.push({ label: 'Cut', icon: 'cut', key: kb('cut'), act: () => setClipboard('cut', paths) });
  items.push({ label: 'Copy', icon: 'copy', key: kb('copy'), act: () => setClipboard('copy', paths) });
  if (single?.isDir) items.push({ label: 'Paste into folder', icon: 'paste', act: () => paste(single.path) });
  items.push({ label: 'Duplicate', icon: 'duplicate', key: kb('duplicate'), act: () => transfer(paths, col.path, 'copy') });
  items.push({ label: 'Copy to…', icon: 'copy', key: kb('copyTo'), act: () => copyToDialog(paths, 'copy') });
  items.push({ label: 'Move to…', icon: 'moveRight', key: kb('moveTo'), act: () => copyToDialog(paths, 'move') });
  items.push({ label: 'Add to Drop List', icon: 'tray', key: kb('dropList'), act: () => addToDropList(selectionItems(paths, (p) => col.map.get(p))) });
  if (state.dual) {
    items.push({ label: 'Move to other pane', icon: 'moveRight', key: kb('moveOther'), act: () => toOtherPane('move') });
    items.push({ label: 'Copy to other pane', icon: 'copy', key: kb('copyOther'), act: () => toOtherPane('copy') });
  }
  items.push('-');
  items.push(...archiveItems(paths, col.path, (p) => col.map.get(p)));
  items.push({ label: 'New folder with selection', icon: 'folderIn', key: kb('newFolderFromSel'), act: () => newFolderWithSelection(col, paths) });
  items.push({ label: paths.length > 1 ? 'Create symbolic links' : 'Create symbolic link', icon: 'symlink', key: kb('symlink'), act: () => makeLinks(paths, col.path, 'sym') });
  if (!dirs.length) items.push({ label: paths.length > 1 ? 'Create hard links' : 'Create hard link', icon: 'symlink', act: () => makeLinks(paths, col.path, 'hard') });
  if (single && !single.isDir) items.push({ label: 'Save as template', icon: 'template', act: () => saveAsTemplate(single.path) });
  if (paths.some((p) => IMG_RE.test(p))) items.push({ label: 'Convert / resize images…', icon: 'image', key: kb('images'), act: () => batchImages(paths, col.path) });
  if (single && IMG_RE.test(single.name)) items.push({ label: 'Use as folder background', icon: 'image', act: () => setFolderBg(col.path, single.path) });
  items.push({ label: 'Permissions…', icon: 'lock', act: () => permissionsDialog(paths) });
  if (single?.isDir) {
    items.push({ label: 'Change folder icon…', icon: 'image', act: () => chooseIcon('folder', single.path) });
    if (state.folderIcons[single.path]) items.push({ label: 'Reset folder icon', icon: 'x', act: () => setIcon('folder', single.path, null) });
  }
  if (single && !single.isDir) items.push({ label: 'Checksums…', icon: 'check', act: () => showChecksums(single.path) });
  if (single && !single.isDir && extOf(single.name)) {
    const ext = extOf(single.name);
    items.push({ label: `Use image as icon for .${ext} files…`, icon: 'image', act: () => chooseIcon('ext', ext) });
    if (state.typeIcons[ext]) items.push({ label: `Reset icon for .${ext} files`, icon: 'x', act: () => setIcon('ext', ext, null) });
  }
  items.push('-', ...scriptItems(paths, col.path));
  items.push('-');
  items.push({ label: 'Rename', icon: 'rename', key: kb('rename'), disabled: !single, act: () => startRename(pane, single.path) });
  items.push({ label: 'Batch rename…', icon: 'rename', key: kb('batchRename'), act: () => openBatchRename(col, paths) });
  items.push({ label: 'Copy path', icon: 'link', key: kb('copyPath'), act: () => copyPaths(paths) });
  items.push({ label: 'Show in system file manager', icon: 'reveal', act: () => api.reveal(paths[0]) });
  items.push(tagItem(paths));
  items.push('-');
  items.push({ label: 'Move to Trash', icon: 'trash', key: kb('trash'), danger: true, act: () => trashPaths(paths) });
  items.push({ label: 'Delete permanently', icon: 'x', key: kb('deletePerm'), danger: true, act: () => deletePermanently(paths) });
  items.push('-', { label: 'Properties', icon: 'info', key: kb('properties'), act: () => showProperties(paths) });
  showMenu(x, y, items);
}

function tagItem(paths) {
  const t = tagOf(paths[0]);
  return { swatches: true, current: paths.every((p) => tagOf(p) === t) ? t : 0, act: (i) => setTag(paths, i) };
}
function archiveItems(paths, dir, get) {
  const items = [];
  const archives = paths.filter((p) => isArchive(get(p)));
  if (archives.length) {
    items.push({ label: 'Extract here', icon: 'unarchive', act: () => extractArchives(archives, dir, 'here') });
    items.push({ label: archives.length === 1 ? `Extract to “${archiveBase(P.basename(archives[0]))}/”` : 'Extract each to its own folder', icon: 'unarchive', act: () => extractArchives(archives, dir, 'folder') });
    items.push({ label: archives.length === 1 ? 'Test archive' : 'Test archives', icon: 'shield', act: () => testArchives(archives) });
    if (archives.length === 1 && paths.length === 1) items.push({ label: 'Browse archive…', icon: 'search', act: () => browseArchive(archives[0], dir) });
  }
  items.push({ label: `Compress to “${archiveName(paths, dir)}.zip”`, icon: 'archive', act: () => compress(paths, dir, true) });
  items.push({ label: 'Compress…', icon: 'archive', act: () => compress(paths, dir, false) });
  return items;
}
function sortItems(pane, tab) {
  return SORTS.map(([key, label]) => ({
    label: `Sort by ${label.toLowerCase()}${tab.sort.key === key ? (tab.sort.dir > 0 ? '  ▴' : '  ▾') : ''}`,
    icon: key === 'tag' ? 'star' : 'sort',
    act: () => setSort(pane, tab, key),
  }));
}
function setSort(pane, tab, key) {
  tab.sort = tab.sort.key === key ? { key, dir: -tab.sort.dir } : { key, dir: key === 'mtime' || key === 'size' ? -1 : 1 };
  renderBody(pane);
  saveState();
}

async function backgroundMenu(x, y, pane, tab, dir) {
  const tpl = await api.templates();
  showMenu(x, y, [
    { label: 'New folder', icon: 'folderPlus', key: kb('newFolder'), act: () => createItem('folder', dir) },
    { label: 'New text file', icon: 'filePlus', key: kb('newFile'), act: () => createItem('file', dir) },
    ...tpl.items.slice(0, 12).map((t) => ({ label: `New ${P.basename(t)}`, icon: 'template', act: () => createFromTemplate(t, dir) })),
    { label: tpl.items.length ? 'Edit templates…' : 'Add templates…', icon: 'template', act: () => navigate(pane, tab, tpl.dir).then((ok) => { if (!ok) toast(`Create ${P.display(tpl.dir)} and put files in it to use them as templates`); }) },
    '-',
    { label: 'Paste', icon: 'paste', key: kb('paste'), act: () => paste(dir) },
    { label: 'Select all', icon: 'selectAll', key: kb('selectAll'), act: () => selectAll(pane, tab, tab.columns.findIndex((c) => c.path === dir)) },
    '-',
    { label: 'Search in this folder…', icon: 'searchFolder', key: kb('search'), act: () => openSearch(pane, dir) },
    { label: state.showHidden ? 'Hide hidden files' : 'Show hidden files', icon: 'eye', key: kb('toggleHidden'), act: toggleHidden },
    { label: 'Refresh', icon: 'refresh', key: kb('refresh'), act: () => refreshDir(dir) },
    '-',
    { label: state.notes[dir] ? 'Edit folder note…' : 'Add folder note…', icon: 'note', key: kb('note'), act: () => editNote(dir) },
    { label: 'To-do list…', icon: 'note', act: () => editTodos(dir) },
    { label: 'Find duplicates…', icon: 'search', act: () => findDuplicates(dir) },
    { label: 'Rename in subfolders…', icon: 'rename', act: () => renameInTree(dir) },
    ...(state.dual ? [{ label: 'Sync this folder to other pane…', icon: 'refresh', act: () => syncTo(dir, currentDir(tabOf(otherPane()))) }] : []),
    ...(state.folderBg[dir] ? [{ label: 'Remove folder background', icon: 'image', act: () => setFolderBg(dir, null) }] : []),
    { label: 'File Automator…', icon: 'wand', key: kb('automator'), act: () => fileAutomator(dir, tab.columns.find((c) => c.path === dir)?.entries || []) },
    ...scriptItems([], dir),
    '-',
    { label: 'Sort by', icon: 'sort', sub: sortItems(pane, tab) },
    '-',
    { label: 'Add to Favorites', icon: 'star', key: kb('addFavorite'), act: () => addFavorites([dir]) },
    { label: 'Open in terminal', icon: 'terminal', act: () => openTerminal(dir) },
    { label: 'Copy folder path', icon: 'link', act: () => copyPaths([dir]) },
    { label: 'Open in new tab', icon: 'tab', act: () => addTab(pane, dir) },
    '-',
    { label: 'Properties', icon: 'info', key: kb('properties'), act: () => showProperties([dir]) },
  ]);
}

function paneMenu(x, y, pane) {
  const tab = tabOf(pane);
  const dir = currentDir(tab);
  const views = [['columns', 'Columns view', 'viewColumns'], ['details', 'List view', 'viewList'], ['grid', 'Thumbnail view', 'viewGrid']];
  showMenu(x, y, [
    { label: 'New tab', icon: 'tab', key: kb('newTab'), act: () => addTab(pane) },
    { label: 'Reopen closed tab', icon: 'undoTab', key: kb('reopenTab'), disabled: !pane.closed.length, act: () => reopenTab(pane) },
    { label: 'Rename tab…', icon: 'rename', key: kb('renameTab'), act: () => renameTab(pane, pane.activeTab) },
    { label: 'New tab from clipboard path', icon: 'clipboard', key: kb('pasteTab'), act: pasteTab },
    { label: 'Close tabs unused for an hour', icon: 'x', key: kb('closeStale'), act: () => closeStaleTabs(pane) },
    '-',
    { label: 'New window', icon: 'window', key: kb('newWindow'), act: () => api.newWindow({ path: dir }) },
    { label: 'Saved windows…', icon: 'window', act: savedWindowsDialog },
    { label: 'Save this window…', icon: 'window', act: saveWindowLayout },
    { label: 'Tab sets…', icon: 'tab', act: tabSetsDialog },
    '-',
    ...views.map(([v, label, id]) => ({ label: `${label}${tab.view === v ? '  ●' : ''}`, icon: v === 'grid' ? 'grid' : v, key: kb(id), act: () => setView(pane, v) })),
    { label: state.showHidden ? 'Hide hidden files' : 'Show hidden files', icon: 'eye', key: kb('toggleHidden'), act: toggleHidden },
    { label: 'Search in this folder…', icon: 'searchFolder', key: kb('search'), act: () => openSearch(pane) },
    { label: state.compare ? '✓ Compare with other pane' : 'Compare with other pane', icon: 'columns', key: kb('comparePanes'), act: toggleCompare },
    { label: state.folderCompare ? '✓ Compare folders of both panes' : 'Compare folders of both panes', icon: 'columns', key: kb('folderCompare'), act: toggleFolderCompare },
    { label: 'Next folder difference', icon: 'columns', key: kb('nextDifference'), act: () => jumpDifference(pane, 1) },
    { label: 'Select folder differences', icon: 'columns', key: kb('selectDifferences'), act: () => selectDifferences(pane) },
    { label: 'Choose columns…', icon: 'columns', act: chooseColumns },
    { label: S().layout === 'stacked' ? 'Panes side by side' : 'Panes above each other', icon: 'dual', act: () => { S().layout = S().layout === 'stacked' ? 'side' : 'stacked'; settingsChanged(); applySplit(); } },
    '-',
    { label: 'Sort by', icon: 'sort', sub: sortItems(pane, tab) },
    '-',
    { label: 'Add to Favorites', icon: 'star', key: kb('addFavorite'), act: () => addFavorites([dir]) },
    { label: 'Open in terminal', icon: 'terminal', act: () => openTerminal(dir) },
    { label: 'Copy folder path', icon: 'link', act: () => copyPaths([dir]) },
    { label: 'Show in system file manager', icon: 'reveal', act: () => api.open(dir) },
    { label: 'Show terminal panel', icon: 'terminal', act: () => toggleTerminal(true) },
    { label: 'Connect to server…', icon: 'network', key: kb('connect'), act: connectDialog },
    '-',
    { label: 'Settings…', icon: 'settings', key: kb('settings'), act: openSettings },
  ]);
}

async function openTerminal(dir) {
  const r = await api.terminal(dir);
  if (!r.ok) toast(r.error, 'error');
}

function selectAll(pane, tab, k) {
  if (k < 0) k = tab.focusCol;
  const col = tab.columns[k];
  if (!col) return;
  col.sel = new Set(visible(tab, col).map((e) => e.path));
  tab.focusCol = k;
  if (tab.view === 'columns') { tab.columns.length = k + 1; tab.token++; }
  syncPath(tab);
  renderPane(pane);
  updatePreview();
}

