'use strict';
/* Nova Commander — renderer. Transfer, trash, undo, clipboard, create, rename and open-with. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * File operations
 * ======================================================= */
async function transfer(paths, destDir, mode) {
  paths = [...new Set(paths)];
  if (mode === 'move') paths = paths.filter((p) => P.dirname(p) !== destDir);
  const bad = paths.filter((p) => P.isInside(destDir, p));
  if (bad.length) { toast(`Can't ${mode} a folder into itself`, 'error'); paths = paths.filter((p) => !bad.includes(p)); }
  if (!paths.length) return;
  let policy = 'keep';
  const conflicts = await api.conflicts(paths, destDir);
  if (conflicts.length) {
    policy = await conflictDialog(conflicts, mode, destDir);
    if (!policy) return;
  }
  const res = await queueOp({ mode, paths, destDir, policy });
  const n = res.done.length;
  if (n) {
    const entry = { type: mode, pairs: res.done };
    pushUndo(entry);
    const what = n === 1 ? `“${P.basename(res.done[0].to)}”` : plural(n, 'item');
    if (S().moveToast) toast(`${mode === 'move' ? 'Moved' : 'Copied'} ${what} to ${dirLabel(destDir)}`, 'success', { action: { label: 'Undo', fn: () => undo(entry) } });
    recordDest(destDir);
  }
  if (res.cancelled) toast(`${mode === 'move' ? 'Move' : 'Copy'} cancelled${n ? ` — ${plural(n, 'item')} had already finished` : ''}`);
  if (res.errors.length) toast(res.errors.slice(0, 3).join('\n') + (res.errors.length > 3 ? `\n…and ${res.errors.length - 3} more` : ''), 'error', { timeout: 8000 });
  if (mode === 'move') searchForget(res.done.map((d) => d.from));
  await refreshDirs([destDir, ...paths.map(P.dirname)]);
  return res;
}

async function trashPaths(paths) {
  if (!paths.length) return;
  if (S().confirmTrash && !(await confirmDialog({ title: `Move ${paths.length === 1 ? `“${P.basename(paths[0])}”` : plural(paths.length, 'item')} to the Trash?`, items: paths.length > 1 ? paths.map(P.basename) : null, confirm: 'Move to Trash' }))) return;
  const r = await api.trash(paths);
  let left = r.failed || [];
  if (r.count) {
    const moved = paths.filter((p) => !left.includes(p));
    toast(`Moved ${r.count === 1 ? `“${P.basename(moved[0])}”` : plural(r.count, 'item')} to Trash`, 'success');
  }
  // Some drives (typically Windows/NTFS mounts) have no Trash the system will use: offer to delete instead.
  if (left.length) {
    const one = left.length === 1;
    const del = await confirmDialog({
      title: one ? `“${P.basename(left[0])}” can’t be moved to the Trash` : `${plural(left.length, 'item')} can’t be moved to the Trash`,
      body: 'This drive has no Trash the system can use — common on Windows (NTFS) drives. Delete permanently instead? This can’t be undone.',
      items: one ? null : left.map(P.basename),
      confirm: 'Delete permanently',
      danger: true,
    });
    if (del) {
      const d = await api.remove(left);
      if (d.count) toast(`Deleted ${one ? `“${P.basename(left[0])}”` : plural(d.count, 'item')}`, 'success');
      if (d.errors.length) toast(d.errors.join('\n'), 'error', { timeout: 8000 });
      const gone = await Promise.all(left.map((p) => api.stat(p)));
      left = left.filter((p, i) => gone[i].ok);
    }
  }
  searchForget(paths.filter((p) => !left.includes(p)));
  await refreshDirs(paths.map(P.dirname));
}

async function deletePermanently(paths) {
  if (!paths.length) return;
  const ok = await confirmDialog({
    title: `Permanently delete ${paths.length === 1 ? `“${P.basename(paths[0])}”` : plural(paths.length, 'item')}?`,
    body: 'This can’t be undone. The items will not go to the Trash.',
    items: paths.map(P.basename),
    confirm: 'Delete permanently',
    danger: true,
  });
  if (!ok) return;
  const r = await api.remove(paths);
  if (r.count) toast(`Deleted ${plural(r.count, 'item')}`, 'success');
  if (r.errors.length) toast(r.errors.join('\n'), 'error', { timeout: 8000 });
  searchForget(paths);
  await refreshDirs(paths.map(P.dirname));
}

// Empties ~/.local/share/Trash: the files and their .trashinfo records. Not undoable.
async function emptyTrash() {
  const base = `${HOME}/.local/share/Trash`;
  const files = await api.list(`${base}/files`);
  if (!files.ok) { toast(`Can't open the Trash — ${files.error}`, 'error'); return; }
  const info = await api.list(`${base}/info`);
  const paths = [...files.entries, ...(info.ok ? info.entries : [])].map((e) => e.path);
  if (!paths.length) { toast('The Trash is already empty'); return; }
  await deletePermanently(paths);
}

// Empties ~/.local/share/Trash: the files and their .trashinfo records. Not undoable.
async function emptyTrash() {
  const base = `${HOME}/.local/share/Trash`;
  const files = await api.list(`${base}/files`);
  if (!files.ok) { toast(`Can't open the Trash — ${files.error}`, 'error'); return; }
  const info = await api.list(`${base}/info`);
  const paths = [...files.entries, ...(info.ok ? info.entries : [])].map((e) => e.path);
  if (!paths.length) { toast('The Trash is already empty'); return; }
  await deletePermanently(paths);
}

function pushUndo(entry) {
  state.undo.push(entry);
  if (state.undo.length > 50) state.undo.shift();
  updateUndoBtn();
}
function updateUndoBtn() { $('#btn-undo').disabled = !state.undo.length; }

async function undo(entry) {
  if (!entry) entry = state.undo[state.undo.length - 1];
  if (!entry) { toast('Nothing to undo'); return; }
  const i = state.undo.indexOf(entry);
  if (i < 0) return; // already undone
  state.undo.splice(i, 1);
  updateUndoBtn();
  const dirs = [];
  if (entry.type === 'move') {
    const r = await api.undoMove(entry.pairs);
    for (const p of entry.pairs) dirs.push(P.dirname(p.from), P.dirname(p.to));
    if (r.errors.length) toast(r.errors.join('\n'), 'error');
    else toast(`Undid move of ${plural(entry.pairs.length, 'item')}`);
  } else if (entry.type === 'copy' || entry.type === 'create') {
    const r = await api.trash(entry.pairs.map((p) => p.to));
    for (const p of entry.pairs) dirs.push(P.dirname(p.to));
    if (r.errors.length) toast(r.errors.join('\n'), 'error');
    else toast(entry.type === 'copy' ? `Undid copy — ${plural(r.count, 'item')} sent to Trash` : 'Undid create — sent to Trash');
  } else if (entry.type === 'rename') {
    const r = await api.rename(entry.to, P.basename(entry.from));
    dirs.push(P.dirname(entry.from));
    if (!r.ok) toast(r.error, 'error'); else toast(`Renamed back to “${P.basename(entry.from)}”`);
  } else if (entry.type === 'batchRename') {
    const r = await api.batchRename(entry.pairs.map(({ from, to }) => ({ from: to, to: from })));
    for (const p of entry.pairs) dirs.push(P.dirname(p.from));
    if (r.errors.length) toast(r.errors.join('\n'), 'error');
    else toast(`Renamed ${plural(r.done.length, 'item')} back`);
  }
  await refreshDirs(dirs);
}

function setClipboard(mode, paths) {
  if (!paths.length) return;
  state.clipboard = { mode, paths, set: new Set(paths) };
  api.writeFilesClipboard(mode, paths);
  toast(`${mode === 'cut' ? 'Cut' : 'Copied'} ${paths.length === 1 ? `“${P.basename(paths[0])}”` : plural(paths.length, 'item')}`);
  for (const p of state.panes) { renderPane(p); renderSearch(p); }
}

async function paste(destDir) {
  let clip = state.clipboard;
  const sys = await api.readFilesClipboard();
  if (sys && (!clip || sys.paths.join('\n') !== clip.paths.join('\n'))) clip = sys;
  if (!clip) { toast('Clipboard is empty'); return; }
  const mode = clip.mode === 'cut' ? 'move' : 'copy';
  await transfer(clip.paths, destDir, mode);
  if (mode === 'move') {
    state.clipboard = null;
    api.copyText('');
    for (const p of state.panes) renderPane(p);
  }
}

async function createItem(kind, dir) {
  const r = kind === 'folder' ? await api.mkdir(dir, 'New folder') : await api.newFile(dir, 'New file.txt');
  if (!r.ok) { toast(r.error, 'error'); return; }
  pushUndo({ type: 'create', pairs: [{ to: r.path }] });
  await selectAndRename(dir, r.path);
}
// Select a freshly created item in the active pane and start renaming it.
async function selectAndRename(dir, path, rename = true) {
  await refreshDir(dir);
  const pane = activePane();
  const tab = tabOf(pane);
  const k = tab.columns.findIndex((c) => c.path === dir);
  if (k < 0) return;
  const col = tab.columns[k];
  col.sel = new Set([path]);
  col.cursor = col.anchor = path;
  tab.columns.length = k + 1;
  tab.token++;
  tab.focusCol = k;
  syncPath(tab);
  renderPane(pane);
  ensureCursorVisible(pane);
  if (rename) startRename(pane, path);
}

async function newFolderWithSelection(col, paths) {
  if (!paths.length) return;
  const r = await api.mkdir(col.path, 'New folder');
  if (!r.ok) { toast(r.error, 'error'); return; }
  pushUndo({ type: 'create', pairs: [{ to: r.path }] });
  await transfer(paths, r.path, 'move');
  await selectAndRename(col.path, r.path);
}

async function makeLinks(paths, destDir, kind) {
  if (!paths.length) return;
  const r = await api.link(paths, destDir, kind);
  if (r.done.length) {
    const entry = { type: 'create', pairs: r.done.map((d) => ({ to: d.to })) };
    pushUndo(entry);
    toast(`Created ${plural(r.done.length, kind === 'hard' ? 'hard link' : 'link')} in ${dirLabel(destDir)}`, 'success', { action: { label: 'Undo', fn: () => undo(entry) } });
  }
  if (r.errors.length) toast(r.errors.join('\n'), 'error', { timeout: 8000 });
  await refreshDir(destDir);
}

async function createFromTemplate(tpl, dir) {
  const r = await api.fromTemplate(tpl, dir);
  if (!r.ok) { toast(r.error, 'error'); return; }
  pushUndo({ type: 'create', pairs: [{ to: r.path }] });
  await selectAndRename(dir, r.path);
}
async function saveAsTemplate(p) {
  const r = await api.saveTemplate(p);
  if (r.ok) toast(`Saved “${P.basename(r.path)}” as a template`, 'success', { action: { label: 'Show', fn: () => locate(r.path) } });
  else toast(r.error, 'error');
}

/* "Open with": applications that declare the file's MIME type, then everything else. */
async function openWithDialog(p) {
  const r = await api.apps(p);
  const list = [
    ...r.apps.map((a) => ({ ...a, rec: true })).sort((a, b) => (b.id === r.defaultId) - (a.id === r.defaultId)),
    ...r.others,
  ];
  let selIdx = list.length ? 0 : -1;
  const rows = (f) => {
    const q = f.toLowerCase();
    let html = '', section = null;
    list.forEach((a, i) => {
      if (q && !a.name.toLowerCase().includes(q)) return;
      const sec = a.rec ? 'Suggested' : 'Other applications';
      if (sec !== section) { html += `<div class="ow-sec">${sec}</div>`; section = sec; }
      html += `<div class="ow-item ${i === selIdx ? 'on' : ''}" data-i="${i}">${line('appWindow')}<span>${esc(a.name)}</span>${a.id === r.defaultId ? '<em>default</em>' : ''}</div>`;
    });
    return html || '<div class="br-more">No applications found</div>';
  };
  const choice = await dialog({
    title: `Open “${P.basename(p)}” with`,
    html: `<div class="ow-mime">${esc(r.mime || 'Unknown type')}</div>
      <div class="filter arc-filter">${line('search')}<input placeholder="Find an application" spellcheck="false"></div>
      <div class="ow-list">${rows('')}</div>
      <label class="ow-def"><input type="checkbox" data-k="def" ${r.mime ? '' : 'disabled'}> Always use this application for ${esc(r.mime || 'this type')}</label>
      <div class="m-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-submit ${selIdx < 0 ? 'disabled' : ''}>Open</button></div>`,
    cls: 'ow',
    setup: (root, close) => {
      const input = $('.arc-filter input', root);
      const listEl = $('.ow-list', root);
      const redraw = () => { listEl.innerHTML = rows(input.value.trim()); listEl.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); };
      input.addEventListener('input', () => {
        const q = input.value.trim().toLowerCase();
        selIdx = list.findIndex((a) => !q || a.name.toLowerCase().includes(q));
        $('[data-submit]', root).disabled = selIdx < 0;
        redraw();
      });
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const vis = [...listEl.querySelectorAll('[data-i]')].map((el) => +el.dataset.i);
        const at = vis.indexOf(selIdx);
        selIdx = vis[Math.max(0, Math.min(vis.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))] ?? selIdx;
        redraw();
      });
      listEl.addEventListener('click', (e) => {
        const it = e.target.closest('[data-i]');
        if (!it) return;
        if (e.detail === 2) close({ app: list[+it.dataset.i], makeDefault: $('[data-k="def"]', root).checked });
        else { selIdx = +it.dataset.i; redraw(); }
      });
      input.focus();
    },
    submit: (root) => (selIdx >= 0 ? { app: list[selIdx], makeDefault: $('[data-k="def"]', root).checked } : undefined),
  });
  if (!choice) return;
  const res = await api.openWith(p, choice.app, r.mime, choice.makeDefault);
  if (!res.ok) toast(`Couldn't open with ${choice.app.name} — ${res.error}`, 'error', { timeout: 8000 });
  else if (choice.makeDefault) toast(`${choice.app.name} is now the default for ${r.mime}`);
}

function startRename(pane, path) {
  const tab = tabOf(pane);
  const k = tab.focusCol;
  const scope = colEl(pane, k);
  const row = scope && scope.querySelector(`.row[data-path="${CSS.escape(path)}"]`);
  if (!row) return;
  row.scrollIntoView({ block: 'nearest' });
  const nameEl = $('.r-name', row);
  const old = P.basename(path);
  const input = document.createElement('input');
  input.className = 'rename-input';
  input.value = old;
  input.spellcheck = false;
  nameEl.replaceWith(input);
  row.classList.add('renaming');
  row.draggable = false;
  pane.renaming = true;
  input.focus();
  const dot = old.lastIndexOf('.');
  input.setSelectionRange(0, dot > 0 && !tab.columns[k].map.get(path)?.isDir ? dot : old.length);
  let finished = false;
  const finish = async (commit) => {
    if (finished) return;
    finished = true;
    pane.renaming = false;
    const name = input.value.trim();
    if (!commit || !name || name === old) { renderPane(pane); return; }
    const r = await api.rename(path, name);
    if (!r.ok) { toast(r.error, 'error'); renderPane(pane); return; }
    pushUndo({ type: 'rename', from: path, to: r.path });
    const dir = P.dirname(path);
    await refreshDir(dir);
    const col = tab.columns.find((c) => c.path === dir);
    if (col) selectEntry(pane, tab, tab.columns.indexOf(col), r.path);
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
  for (const ev of ['mousedown', 'click', 'dblclick']) input.addEventListener(ev, (e) => e.stopPropagation());
}

function toOtherPane(mode) {
  if (!state.dual) { toast('Turn on dual pane (Ctrl+D) to send items to the other pane'); return; }
  const paths = selectedPaths();
  if (!paths.length) return;
  transfer(paths, currentDir(tabOf(otherPane())), mode);
}

function copyPaths(paths) {
  api.copyText(paths.join('\n'));
  toast(paths.length === 1 ? 'Path copied' : `${plural(paths.length, 'path')} copied`);
}

