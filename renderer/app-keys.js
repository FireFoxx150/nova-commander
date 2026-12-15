'use strict';
/* Nova Commander — renderer. Keyboard: cursor movement, the command table and the key handler. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Keyboard
 * ======================================================= */
let typeBuf = '', typeT = 0;

function moveCursor(pane, tab, to, shift) {
  const k = tab.focusCol;
  const col = tab.columns[k];
  if (!col) return;
  const vis = visible(tab, col);
  if (!vis.length) return;
  let idx = vis.findIndex((e) => e.path === col.cursor);
  if (typeof to === 'number') idx = idx < 0 ? (to > 0 ? 0 : vis.length - 1) : Math.max(0, Math.min(vis.length - 1, idx + to));
  else if (to === 'home') idx = 0;
  else if (to === 'end') idx = vis.length - 1;
  selectEntry(pane, tab, k, vis[idx].path, { shift, delay: 90 });
}

/* Rebindable commands (Settings → Keyboard). Plain navigation keys — arrows, Enter,
 * Escape, Home/End, PageUp/Down, type-ahead — and Alt+0…7 tags stay fixed. */
const sel = () => selectedPaths();
const ACTIONS = [
  { id: 'terminal', label: 'Show or hide the terminal panel', keys: ['Ctrl+`'], run: () => toggleTerminal() },
  { id: 'comparePanes', label: 'Compare with other pane', keys: ['Ctrl+Alt+M'], run: () => toggleCompare() },
  { id: 'folderCompare', label: 'Compare folders of both panes', keys: ['Ctrl+Alt+F'], run: () => toggleFolderCompare() },
  { id: 'nextDifference', label: 'Next folder difference', keys: ['F8'], run: ({ pane }) => jumpDifference(pane, 1) },
  { id: 'prevDifference', label: 'Previous folder difference', keys: ['Shift+F8'], run: ({ pane }) => jumpDifference(pane, -1) },
  { id: 'selectDifferences', label: 'Select folder differences', keys: ['Ctrl+Alt+S'], run: ({ pane }) => selectDifferences(pane) },
  { id: 'folderContent', label: 'Folder compare: also check file contents', keys: ['Ctrl+Alt+C'], run: () => toggleFolderContent() },
  { id: 'view', label: 'View file', keys: ['F3', 'Ctrl+Q'], run: () => { const ps = sel(); if (ps.length === 1) viewFile(ps[0]); else toast('Select one file to view'); } },
  { id: 'edit', label: 'Edit file', keys: ['F4'], run: () => { const ps = sel(); if (ps.length === 1) editFile(ps[0]); else toast('Select one file to edit'); } },
  { id: 'compareFiles', label: 'Compare two files', keys: ['Ctrl+Alt+D'], run: () => { const ps = sel(); if (ps.length === 2) compareFiles(ps[0], ps[1]); else toast('Select exactly two files to compare'); } },
  { id: 'selectPattern', label: 'Select by pattern…', keys: ['+', 'Shift++'], run: ({ pane }) => selectByPattern(pane, true) },
  { id: 'deselectPattern', label: 'Deselect by pattern…', keys: ['-'], run: ({ pane }) => selectByPattern(pane, false) },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ id: `fav${n}`, label: `Go to favourite ${n}`, keys: [`Ctrl+Alt+${n}`], run: ({ pane }) => {
    const favs = state.favGroups.flatMap((g) => g.items);
    if (favs[n - 1]) navigate(pane, tabOf(pane), favs[n - 1].path);
  } })),
  { id: 'newTab', label: 'New tab', keys: ['Ctrl+T'], run: ({ pane }) => addTab(pane) },
  { id: 'closeTab', label: 'Close tab', keys: ['Ctrl+W'], run: ({ pane }) => closeTab(pane, pane.activeTab) },
  { id: 'reopenTab', label: 'Reopen closed tab', keys: ['Ctrl+Shift+T'], run: ({ pane }) => reopenTab(pane) },
  { id: 'nextTab', label: 'Next tab', keys: ['Ctrl+Tab'], run: ({ pane }) => activateTab(pane, (pane.activeTab + 1) % pane.tabs.length) },
  { id: 'prevTab', label: 'Previous tab', keys: ['Ctrl+Shift+Tab'], run: ({ pane }) => activateTab(pane, (pane.activeTab - 1 + pane.tabs.length) % pane.tabs.length) },
  { id: 'renameTab', label: 'Rename tab', keys: [], run: ({ pane }) => renameTab(pane, pane.activeTab) },
  { id: 'otherPane', label: 'Switch to the other pane', keys: ['Tab'], run: () => { if (state.dual) setActivePane(state.active === 0 ? 1 : 0); } },
  { id: 'editPath', label: 'Type a path', keys: ['Ctrl+L'], run: ({ pane }) => editPath(pane) },
  { id: 'filter', label: 'Filter this folder', keys: ['Ctrl+F'], run: ({ pane }) => { pane.filterEl.focus(); pane.filterEl.select(); } },
  { id: 'search', label: 'Search in this folder', keys: ['Ctrl+Shift+F'], run: ({ pane }) => openSearch(pane) },
  { id: 'back', label: 'Back', keys: ['Alt+Left'], run: ({ pane }) => goHistory(pane, -1) },
  { id: 'forward', label: 'Forward', keys: ['Alt+Right'], run: ({ pane }) => goHistory(pane, 1) },
  { id: 'up', label: 'Up one level', keys: ['Alt+Up', 'Backspace'], run: ({ pane }) => goUp(pane) },
  { id: 'refresh', label: 'Refresh', keys: ['F5', 'Ctrl+R'], run: ({ tab }) => { refreshDirs(tab.columns.map((c) => c.path)); loadPlaces(); } },
  { id: 'viewColumns', label: 'Columns view', keys: ['Ctrl+1'], run: ({ pane }) => setView(pane, 'columns') },
  { id: 'viewList', label: 'List view', keys: ['Ctrl+2'], run: ({ pane }) => setView(pane, 'details') },
  { id: 'viewGrid', label: 'Thumbnail view', keys: ['Ctrl+3'], run: ({ pane }) => setView(pane, 'grid') },
  { id: 'toggleHidden', label: 'Show / hide hidden files', keys: ['Ctrl+H'], run: () => toggleHidden() },
  { id: 'toggleDual', label: 'Dual pane on / off', keys: ['Ctrl+D'], run: () => toggleDual() },
  { id: 'togglePreview', label: 'Preview panel on / off', keys: ['Ctrl+P'], run: () => toggleInfo() },
  { id: 'selectAll', label: 'Select all', keys: ['Ctrl+A'], run: ({ pane, tab }) => selectAll(pane, tab, tab.focusCol) },
  { id: 'cut', label: 'Cut', keys: ['Ctrl+X'], run: () => setClipboard('cut', sel()) },
  { id: 'copy', label: 'Copy', keys: ['Ctrl+C'], run: () => setClipboard('copy', sel()) },
  { id: 'paste', label: 'Paste', keys: ['Ctrl+V'], run: ({ tab }) => paste(currentDir(tab)) },
  { id: 'copyPath', label: 'Copy path', keys: ['Ctrl+Shift+C'], run: ({ tab }) => { const ps = sel(); copyPaths(ps.length ? ps : [currentDir(tab)]); } },
  { id: 'duplicate', label: 'Duplicate', keys: ['Ctrl+Shift+D'], run: ({ col }) => { const ps = sel(); if (ps.length && col) transfer(ps, col.path, 'copy'); } },
  { id: 'rename', label: 'Rename (batch rename for several items)', keys: ['F2'], run: ({ pane, col }) => { const ps = sel(); if (ps.length === 1) startRename(pane, ps[0]); else if (ps.length && col) openBatchRename(col, ps); } },
  { id: 'batchRename', label: 'Batch rename', keys: ['Ctrl+F2'], run: ({ col }) => { const ps = sel(); if (ps.length && col) openBatchRename(col, ps); } },
  { id: 'newFolder', label: 'New folder', keys: ['Ctrl+Shift+N'], run: ({ tab }) => createItem('folder', currentDir(tab)) },
  { id: 'newFile', label: 'New text file', keys: ['Ctrl+Alt+N'], run: ({ tab }) => createItem('file', currentDir(tab)) },
  { id: 'newFolderFromSel', label: 'New folder with selection', keys: [], run: ({ col }) => col && newFolderWithSelection(col, sel()) },
  { id: 'trash', label: 'Move to Trash', keys: ['Delete'], run: () => trashPaths(sel()) },
  { id: 'deletePerm', label: 'Delete permanently', keys: ['Shift+Delete'], run: () => deletePermanently(sel()) },
  { id: 'properties', label: 'Properties', keys: ['Alt+Enter'], run: ({ tab }) => { const ps = sel(); showProperties(ps.length ? ps : [currentDir(tab)]); } },
  { id: 'moveOther', label: 'Move to other pane', keys: ['F6'], run: () => toOtherPane('move') },
  { id: 'copyOther', label: 'Copy to other pane', keys: ['Shift+F6'], run: () => toOtherPane('copy') },
  { id: 'dropList', label: 'Add to Drop List', keys: ['Alt+D'], run: ({ pane, col }) => { const ps = sel(); if (ps.length) addToDropList(selectionItems(ps, (p) => (pane.search.open ? pane.search.map : col.map).get(p))); } },
  { id: 'compress', label: 'Compress…', keys: [], run: ({ col }) => { const ps = sel(); if (ps.length && col) compress(ps, col.path, false); } },
  { id: 'extractHere', label: 'Extract here', keys: [], run: ({ col }) => { const ps = sel().filter((p) => isArchive(col?.map.get(p))); if (ps.length) extractArchives(ps, col.path, 'here'); } },
  { id: 'openWith', label: 'Open with…', keys: [], run: () => { const ps = sel(); if (ps.length === 1) openWithDialog(ps[0]); } },
  { id: 'symlink', label: 'Create symbolic link', keys: [], run: ({ col }) => { const ps = sel(); if (ps.length && col) makeLinks(ps, col.path, 'sym'); } },
  { id: 'addFavorite', label: 'Add folder to Favorites', keys: ['Ctrl+B'], run: ({ tab }) => addFavorites([currentDir(tab)]) },
  { id: 'undo', label: 'Undo', keys: ['Ctrl+Z'], run: () => undo() },
  { id: 'settings', label: 'Settings', keys: ['Ctrl+,'], run: () => openSettings() },
  { id: 'quickLook', label: 'Quick Look preview', keys: ['Space'], run: () => quickLook() },
  { id: 'pasteTab', label: 'New tab from clipboard path', keys: ['Ctrl+Shift+V'], run: () => pasteTab() },
  { id: 'newWindow', label: 'New window', keys: ['Ctrl+N'], run: ({ tab }) => api.newWindow({ path: currentDir(tab) }) },
  { id: 'copyTo', label: 'Copy to…', keys: ['F7'], run: () => copyToDialog(sel(), 'copy') },
  { id: 'moveTo', label: 'Move to…', keys: ['Shift+F7'], run: () => copyToDialog(sel(), 'move') },
  { id: 'closeStale', label: 'Close tabs unused for an hour', keys: [], run: ({ pane }) => closeStaleTabs(pane) },
  { id: 'note', label: 'Folder note', keys: [], run: ({ tab }) => editNote(currentDir(tab)) },
  { id: 'automator', label: 'File Automator', keys: [], run: ({ tab }) => fileAutomator(currentDir(tab), tab.columns.at(-1)?.entries || []) },
  { id: 'images', label: 'Convert / resize images', keys: [], run: ({ col }) => col && batchImages(sel(), col.path) },
  { id: 'connect', label: 'Connect to server', keys: [], run: () => connectDialog() },
];
const actionKeys = (a) => S().keys[a.id] ?? a.keys;
let keymap = new Map();
function buildKeymap() {
  keymap = new Map();
  for (const a of ACTIONS) for (const k of actionKeys(a)) if (!keymap.has(k)) keymap.set(k, a);
}
function comboOf(e) {
  let k = e.key;
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(k)) return null;
  if (/^Key[A-Z]$/.test(e.code)) k = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) k = e.code.slice(5);
  else if (k === ' ') k = 'Space';
  else if (k.startsWith('Arrow')) k = k.slice(5);
  else if (k.length === 1) k = k.toUpperCase();
  return [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', k].filter(Boolean).join('+');
}
const prettyKey = (c) => c.replace(/\bLeft\b/, '←').replace(/\bRight\b/, '→').replace(/\bUp\b/, '↑').replace(/\bDown\b/, '↓').replace('Delete', 'Del');
// Current shortcut of an action, for menus and tooltips.
const kb = (id) => { const a = ACTIONS.find((x) => x.id === id); const k = a && actionKeys(a)[0]; return k ? prettyKey(k) : ''; };

document.addEventListener('keydown', (e) => {
  if (document.querySelector('.modal-backdrop')) return;
  if (!menuEl.hidden) { if (e.key === 'Escape') hideMenu(); return; }
  if (e.target.matches?.('input, textarea, select')) return;

  const pane = activePane();
  const tab = tabOf(pane);
  const col = tab.columns[tab.focusCol];
  const ctrl = e.ctrlKey || e.metaKey;
  const key = e.key;
  const handled = () => e.preventDefault();

  if (pane.search.open && searchKey(e, pane)) return;

  // Alt+1…7 toggles a colour tag on the selection, Alt+0 clears it.
  const digit = e.altKey && !ctrl && /^Digit([0-7])$/.exec(e.code);
  if (digit) { handled(); setTag(selectedPaths(), +digit[1]); return; }

  const combo = comboOf(e);
  const action = combo && keymap.get(combo);
  if (action) { handled(); action.run({ pane, tab, col }); return; }
  if (ctrl || e.altKey) return;

  const grid = tab.view === 'grid';
  switch (key) {
    case 'ArrowDown': handled(); moveCursor(pane, tab, grid ? gridCols(pane) : 1, e.shiftKey); return;
    case 'ArrowUp': handled(); moveCursor(pane, tab, grid ? -gridCols(pane) : -1, e.shiftKey); return;
    case 'PageDown': handled(); moveCursor(pane, tab, grid ? gridCols(pane) * 4 : 15, e.shiftKey); return;
    case 'PageUp': handled(); moveCursor(pane, tab, grid ? -gridCols(pane) * 4 : -15, e.shiftKey); return;
    case 'Home': handled(); moveCursor(pane, tab, 'home', e.shiftKey); return;
    case 'End': handled(); moveCursor(pane, tab, 'end', e.shiftKey); return;
    case 'ArrowRight': {
      if (grid) { handled(); moveCursor(pane, tab, 1, e.shiftKey); return; }
      if (tab.view !== 'columns' || !col) return;
      handled();
      const next = tab.columns[tab.focusCol + 1];
      if (next && col.sel.size === 1 && col.sel.has(next.path)) {
        tab.focusCol++;
        const first = next.cursor ? next.cursor : visible(tab, next)[0]?.path;
        if (first) selectEntry(pane, tab, tab.focusCol, first, { delay: 90 });
        else { renderPane(pane); updatePreview(); }
      }
      return;
    }
    case 'ArrowLeft':
      if (grid) { handled(); moveCursor(pane, tab, -1, e.shiftKey); return; }
      if (tab.view !== 'columns') return;
      handled();
      if (tab.focusCol > 0) {
        const child = tab.columns[tab.focusCol];
        child.sel.clear(); child.cursor = null;
        tab.focusCol--;
        tab.columns.length = tab.focusCol + 2;
        syncPath(tab);
        renderPane(pane);
        ensureCursorVisible(pane);
        updatePreview();
      } else goUp(pane);
      return;
    case 'Enter': {
      handled();
      if (!col) return;
      const paths = orderedSel(tab, col);
      if (paths.length === 1) activateEntry(pane, tab, tab.focusCol, paths[0]);
      else paths.filter((p) => !col.map.get(p)?.isDir).slice(0, 12).forEach(openFile);
      return;
    }
    case 'Escape':
      if (tab.filter || tab.typeFilter) { tab.filter = ''; tab.typeFilter = ''; renderPane(pane); return; }
      if (col && col.sel.size) { col.sel.clear(); if (tab.view === 'columns') tab.columns.length = tab.focusCol + 1; syncPath(tab); renderPane(pane); updatePreview(); }
      return;
  }

  // Type-ahead: jump to the first item that starts with the typed text.
  if (key.length === 1 && col && key !== ' ') {
    clearTimeout(typeT);
    typeBuf += key.toLowerCase();
    typeT = setTimeout(() => { typeBuf = ''; }, 900);
    const vis = visible(tab, col);
    const hit = vis.find((x) => x.name.toLowerCase().startsWith(typeBuf)) || vis.find((x) => x.name.toLowerCase().includes(typeBuf));
    if (hit) selectEntry(pane, tab, tab.focusCol, hit.path, { delay: 150 });
  }
});

document.addEventListener('mouseup', (e) => {
  if (e.button === 3) { e.preventDefault(); goHistory(activePane(), -1); }
  if (e.button === 4) { e.preventDefault(); goHistory(activePane(), 1); }
});

