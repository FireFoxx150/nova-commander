'use strict';
/* Nova Commander — tools: startup, opening paths and tabs, tag lists, network shares and devices, archive browser,
 * and copy/move to recent folders. The rest of the tools are in tools-files.js and tools-misc.js.
 * Loaded after app.js and uses its globals. */

/* =========================================================
 * Startup
 * ======================================================= */
function initTools() {
  loadScripts();
  applyIconPack();
  if (MAIN_WIN) applyBackground();
  window.addEventListener('focus', loadScripts);
}
// Tray / keep running and the global shortcut live in the main process; window 1 owns them.
async function applyBackground() {
  api.setBackground(S().keepInTray);
  const r = await api.setHotkey(S().globalHotkey);
  if (!r.ok && S().globalHotkey) toast(`Global shortcut ${S().globalHotkey}: ${r.error}`, 'error', { timeout: 8000 });
  return r;
}
async function loadScripts() {
  const r = await api.scripts();
  state.scripts = r.items;
  state.scriptsDir = r.dir;
  state.plugins = await api.plugins();
}

/* =========================================================
 * Opening paths, tabs
 * ======================================================= */
async function openPathInTab(p) {
  const st = await api.stat(p);
  if (!st.ok) { toast(`Can't open ${P.display(p)}`, 'error'); return; }
  const pane = activePane();
  const dir = st.entry.isDir ? p : P.dirname(p);
  const cur = tabOf(pane);
  const t = newTab(dir, cur.view, cur.sort);
  pane.tabs.push(t);
  pane.activeTab = pane.tabs.length - 1;
  renderPane(pane);
  await navigate(pane, t, dir, { push: false, select: st.entry.isDir ? null : p, openSelected: false });
}
// "New tab from clipboard path": copied files or a path / file:// URI as text.
async function pasteTab() {
  const files = await api.readFilesClipboard();
  let p = files?.paths[0];
  if (!p) {
    const text = (await api.readText()).trim().split('\n')[0].trim();
    try { p = text.startsWith('file://') ? decodeURIComponent(new URL(text).pathname) : P.expand(text); } catch { p = ''; }
  }
  if (!p || !p.startsWith('/')) { toast('The clipboard doesn’t contain a path'); return; }
  openPathInTab(p);
}
function closeStaleTabs(pane, minutes = 60) {
  const cutoff = Date.now() - minutes * 60e3;
  const active = tabOf(pane);
  const gone = pane.tabs.filter((t) => t !== active && (t.lastUsed || 0) < cutoff);
  if (!gone.length) { toast(`No tabs unused for ${minutes} minutes`); return; }
  for (const t of gone) rememberClosed(pane, t, pane.tabs.indexOf(t));
  pane.tabs = pane.tabs.filter((t) => !gone.includes(t));
  activateTab(pane, pane.tabs.indexOf(active));
  toast(`Closed ${plural(gone.length, 'tab')} unused for ${minutes} minutes`, 'info', { action: { label: 'Reopen', fn: async () => { for (let i = 0; i < gone.length; i++) await reopenTab(pane); } } });
}

/* =========================================================
 * Everything with one colour tag (shown in the search panel)
 * ======================================================= */
async function showTagged(color) {
  const pane = activePane();
  const paths = Object.keys(state.tags).filter((p) => state.tags[p] === color);
  const stats = await Promise.all(paths.map((p) => api.stat(p)));
  const items = stats.filter((r) => r.ok).map((r) => r.entry);
  openSearch(pane, '/');
  const s = pane.search;
  if (s.running) api.search.cancel(s.id);
  Object.assign(s, { id: null, running: false, query: '', results: items, map: new Map(items.map((e) => [e.path, e])), sel: new Set(), cursor: null, anchor: null, done: { ok: true, count: items.length, dirs: 0, ms: 0, tag: color } });
  pane.sInput.value = '';
  pane.sInput.blur();
  renderSearch(pane);
  updatePreview(true);
}

/* =========================================================
 * Network shares & devices
 * ======================================================= */
async function connectDialog() {
  const r = await dialog({
    title: 'Connect to server',
    html: `<div class="cz-grid">
        <label>Address</label><input data-k="uri" spellcheck="false" value="smb://" placeholder="smb://nas/share · sftp://user@host · ftp://host · dav://host">
        <label>User</label><input data-k="user" spellcheck="false" placeholder="Empty to connect as guest">
        <label>Password</label><input data-k="password" type="password">
        <label>Domain</label><input data-k="domain" spellcheck="false" placeholder="WORKGROUP">
      </div>
      <div class="nc-hosts"></div>
      <div class="m-actions"><button class="btn" data-scan>Find servers</button><span class="br-sp"></span><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-submit>Connect</button></div>`,
    setup: (root) => {
      const uri = $('[data-k="uri"]', root);
      const hosts = $('.nc-hosts', root);
      uri.focus();
      uri.setSelectionRange(uri.value.length, uri.value.length);
      root.addEventListener('click', async (e) => {
        if (e.target.closest('[data-scan]')) {
          hosts.textContent = 'Looking for servers on the network…';
          const list = await api.net.scan();
          hosts.innerHTML = list.length ? list.map((h) => `<button class="tok" data-host="${esc(h)}">${esc(h)}</button>`).join('') : 'No servers advertise themselves here — type an address instead.';
          return;
        }
        const h = e.target.closest('[data-host]');
        if (h) {
          uri.value = `smb://${h.dataset.host}/`;
          hosts.textContent = `Reading shares on ${h.dataset.host}…`;
          const res = await api.net.shares(h.dataset.host);
          hosts.innerHTML = res.ok && res.shares.length ? res.shares.map((x) => `<button class="tok" data-share="${esc(x)}">${esc(x)}</button>`).join('') : esc(res.error || 'No shares visible without signing in — enter a user and connect.');
          return;
        }
        const sh = e.target.closest('[data-share]');
        if (sh) uri.value = uri.value.replace(/\/?[^/]*$/, `/${sh.dataset.share}`);
      });
    },
    submit: (root) => {
      const v = (k) => $(`[data-k="${k}"]`, root).value.trim();
      if (!/^[a-z0-9+]+:\/\/./i.test(v('uri'))) { toast('Enter an address such as smb://server/share', 'error'); return undefined; }
      return { uri: v('uri'), user: v('user'), password: $('[data-k="password"]', root).value, domain: v('domain') };
    },
  });
  if (!r) return;
  const before = new Set((state.netMounts || []).map((m) => m.path));
  const id = `net${++jobSeq}`;
  const task = taskToast(id, `Connecting to ${r.uri}…`);
  const res = await api.net.connect({ ...r, anonymous: !r.user });
  task.close();
  if (!res.ok) { toast(`Couldn't connect — ${res.error}`, 'error', { timeout: 8000 }); return; }
  await loadPlaces();
  const added = (state.netMounts || []).find((m) => !before.has(m.path));
  if (added) navigate(activePane(), tabOf(activePane()), added.path);
  else toast('Connected');
}
async function unmountShare(p) {
  for (const pane of state.panes) {
    const tab = tabOf(pane);
    if (P.isInside(currentDir(tab), p)) await navigate(pane, tab, HOME);
  }
  const r = await api.net.unmount(p);
  if (!r.ok) toast(`Couldn't unmount — ${r.error}`, 'error');
  await loadPlaces();
}

/* =========================================================
 * Archive browser: folders inside the archive, extract a selection
 * ======================================================= */
async function browseArchive(p, destDir, password = null, startCwd = '') {
  const r = await api.archive.list(p, password);
  if (!r.ok) {
    if (r.needPassword) {
      const pw = await promptDialog({ title: `Password for “${P.basename(p)}”`, body: r.error, password: true, confirm: 'Open' });
      if (pw != null) browseArchive(p, destDir, pw, startCwd);
      return;
    }
    toast(`Couldn't read “${P.basename(p)}” — ${r.error}`, 'error', { timeout: 8000 });
    return;
  }
  // Build a folder tree; some archives only list files, so parents are derived from paths.
  const tree = new Map();
  const ensure = (dir) => {
    if (tree.has(dir)) return tree.get(dir);
    const node = { dirs: new Set(), files: [], mtime: 0 };
    tree.set(dir, node);
    if (dir) ensure(dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '').dirs.add(dir);
    return node;
  };
  ensure('');
  let files = 0, total = 0;
  for (const e of r.entries) {
    if (e.isDir) { ensure(e.path).mtime = e.mtime; continue; }
    files++;
    total += e.size;
    ensure(e.path.includes('/') ? e.path.slice(0, e.path.lastIndexOf('/')) : '').files.push(e);
  }
  let cwd = tree.has(startCwd) ? startCwd : '';
  const sel = new Set();
  const base = (x) => x.slice(x.lastIndexOf('/') + 1);
  const when = (ms) => (ms ? `${isoDay(ms)} ${pad(new Date(ms).getHours())}:${pad(new Date(ms).getMinutes())}` : '');
  const row = (path, isDir, size, mtime, label = base(path)) => `<div class="arc-row${sel.has(path) ? ' on' : ''}" data-entry="${esc(path)}" data-dir="${isDir ? 1 : ''}"><input type="checkbox" ${sel.has(path) ? 'checked' : ''}><span class="r-icon">${iconFor({ name: base(path), isDir })}</span><span class="a-name" title="${esc(path)}">${esc(label)}</span><span class="a-size">${isDir ? '' : fmtSize(size)}</span><span class="a-date">${when(mtime)}</span></div>`;
  const rowsHtml = (filter) => {
    if (filter) {
      const f = filter.toLowerCase();
      const hits = r.entries.filter((e) => e.path.toLowerCase().includes(f)).slice(0, 2000);
      return hits.map((e) => row(e.path, e.isDir, e.size, e.mtime, e.path)).join('') || '<div class="br-more">No matches</div>';
    }
    const node = tree.get(cwd);
    const dirs = [...node.dirs].sort(collator.compare);
    const fl = node.files.slice().sort((a, b) => collator.compare(a.path, b.path));
    return (cwd ? `<div class="arc-row up" data-up><span></span><span class="r-icon">${line('up')}</span><span class="a-name">..</span><span></span><span></span></div>` : '')
      + dirs.map((d) => row(d, true, 0, tree.get(d).mtime)).join('')
      + fl.slice(0, 3000).map((e) => row(e.path, false, e.size, e.mtime)).join('')
      + (fl.length > 3000 ? `<div class="br-more">…and ${fl.length - 3000} more files</div>` : '')
      + (!dirs.length && !fl.length ? '<div class="br-more">Empty folder</div>' : '');
  };
  const crumbs = () => [`<span class="crumb" data-cd="">${esc(P.basename(p))}</span>`, ...cwd.split('/').filter(Boolean).map((part, i, a) => `<span class="crumb-sep">/</span><span class="crumb" data-cd="${esc(a.slice(0, i + 1).join('/'))}">${esc(part)}</span>`)].join('');
  const choice = await dialog({
    title: P.basename(p),
    cls: 'wide',
    html: `
      <div class="arc-sum">${plural(files, 'file')} · ${fmtSize(total)} uncompressed${r.encrypted ? ' · <span class="arc-lock">encrypted</span>' : ''}${r.truncated ? ' · listing truncated' : ''}</div>
      <div class="arc-bar"><div class="arc-crumbs crumbs"></div><div class="filter arc-filter">${line('search')}<input placeholder="Filter whole archive" spellcheck="false"></div></div>
      <div class="arc-list"></div>
      <div class="m-actions"><span class="arc-selinfo"></span><button class="btn" data-cancel>Close</button><button class="btn" data-pick="selected" disabled>Extract selected</button><button class="btn" data-edit="add" title="Add files from your computer into the folder you are viewing">Add files here…</button><button class="btn danger" data-edit="remove" disabled>Delete selected</button><button class="btn" data-value="folder">Extract to “${esc(archiveBase(P.basename(p)))}/”</button><button class="btn primary" data-value="here">Extract here</button></div>`,
    setup: (root, close) => {
      const input = $('.arc-filter input', root);
      const redraw = () => {
        $('.arc-list', root).innerHTML = rowsHtml(input.value.trim());
        $('.arc-crumbs', root).innerHTML = crumbs();
        $('.arc-selinfo', root).textContent = sel.size ? `${plural(sel.size, 'item')} selected` : '';
        $('[data-pick]', root).disabled = !sel.size;
        $('[data-edit="remove"]', root).disabled = !sel.size;
      };
      input.addEventListener('input', redraw);
      root.addEventListener('click', (e) => {
        if (e.target.closest('[data-pick]')) { close({ mode: 'here', entries: [...sel] }); return; }
        const ed = e.target.closest('[data-edit]');
        if (ed) { close({ edit: ed.dataset.edit, entries: [...sel], cwd }); return; }
        const cd = e.target.closest('[data-cd]');
        if (cd) { cwd = cd.dataset.cd; input.value = ''; redraw(); return; }
        if (e.target.closest('[data-up]')) { cwd = cwd.includes('/') ? cwd.slice(0, cwd.lastIndexOf('/')) : ''; redraw(); return; }
        const rowEl = e.target.closest('[data-entry]');
        if (!rowEl) return;
        const path = rowEl.dataset.entry;
        // Checkbox (or Ctrl-click) selects; clicking a folder opens it.
        if (e.target.matches('input') || e.ctrlKey || !rowEl.dataset.dir) {
          if (sel.has(path)) sel.delete(path); else sel.add(path);
        } else { cwd = path; input.value = ''; }
        redraw();
      });
      redraw();
      input.focus();
    },
  });
  if (!choice) return;
  if (choice.edit) { await editArchive(p, destDir, choice); return; }
  if (typeof choice === 'object') extractArchives([p], destDir, choice.mode, choice.entries);
  else extractArchives([p], destDir, choice);
}

// Adding files or deleting entries rewrites the archive; the browser reopens in the same folder.
async function editArchive(p, destDir, { edit, entries, cwd }) {
  if (edit === 'add') {
    const files = await api.pickFiles();
    if (files.length) {
      const r = await api.archive.edit({ archive: p, op: 'add', innerDir: cwd, paths: files });
      if (r.ok) toast(`Added ${plural(files.length, 'item')} to ${P.basename(p)}`, 'success');
      else toast(r.error, 'error', { timeout: 8000 });
    }
  } else if (edit === 'remove') {
    const ok = await confirmDialog({
      title: `Delete ${plural(entries.length, 'item')} from ${P.basename(p)}?`,
      body: 'The archive is rewritten, and deleted items can’t be recovered from it.',
      items: entries, confirm: 'Delete', danger: true,
    });
    if (ok) {
      const r = await api.archive.edit({ archive: p, op: 'remove', entries });
      if (r.ok) toast(`Deleted ${plural(entries.length, 'item')} from ${P.basename(p)}`, 'success');
      else toast(r.error, 'error', { timeout: 8000 });
    }
  }
  await browseArchive(p, destDir, null, cwd);
}

/* =========================================================
 * Copy / move to a recent destination
 * ======================================================= */
function recordDest(dir) {
  state.recentDest = [dir, ...state.recentDest.filter((d) => d !== dir)].slice(0, 12);
  saveState();
}
async function copyToDialog(paths, mode) {
  if (!paths.length) return;
  const src = new Set(paths.map(P.dirname));
  const cands = [];
  const add = (p, why) => { if (p && !src.has(p) && !cands.some((c) => c.path === p)) cands.push({ path: p, why }); };
  if (state.dual) add(currentDir(tabOf(otherPane())), 'other pane');
  for (const d of state.recentDest) add(d, 'recent');
  for (const g of state.favGroups) for (const f of g.items) add(f.path, g.name);
  for (const d of state.recent) add(d, 'visited');
  const verb = mode === 'move' ? 'Move' : 'Copy';
  const dest = await dialog({
    title: `${verb} ${paths.length === 1 ? `“${P.basename(paths[0])}”` : plural(paths.length, 'item')} to…`,
    cls: 'ow',
    html: `<input class="m-input ct-path" spellcheck="false" placeholder="Folder path (~ works)" value="${esc(cands[0] ? P.display(cands[0].path) : '')}">
      <div class="ow-list ct-list">${cands.map((c, i) => `<div class="ow-item${i === 0 ? ' on' : ''}" data-i="${i}">${line('folder')}<span>${esc(P.display(c.path))}</span><em>${esc(c.why)}</em></div>`).join('') || '<div class="br-more">No recent folders yet</div>'}</div>
      <div class="m-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-submit>${verb}</button></div>`,
    setup: (root, close) => {
      const input = $('.ct-path', root);
      root.addEventListener('click', (e) => {
        const it = e.target.closest('[data-i]');
        if (!it) return;
        root.querySelectorAll('.ow-item').forEach((x) => x.classList.toggle('on', x === it));
        input.value = P.display(cands[+it.dataset.i].path);
        if (e.detail === 2) close(cands[+it.dataset.i].path);
      });
      input.focus();
      input.select();
    },
    submit: (root) => P.expand($('.ct-path', root).value) || undefined,
  });
  if (!dest) return;
  const st = await api.stat(dest);
  if (!st.ok || !st.entry.isDir) { toast(`${P.display(dest)} isn’t a folder`, 'error'); return; }
  transfer(paths, dest, mode);
}

