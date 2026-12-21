'use strict';
/* Nova Commander — file tools: properties, checksums and duplicates, sync and permissions, cloud accounts, folder notes and backgrounds. Loaded after tools.js and uses its globals. */
/* =========================================================
 * Properties
 * ======================================================= */
const rwx = (mode) => [...mode.padStart(3, '0')].map((d) => ['r', 'w', 'x'].map((c, i) => (d & (4 >> i) ? c : '-')).join('')).join('');
const ACCESS = ['None', 'Execute only', 'Write only', 'Write and execute', 'Read-only', 'Read and execute', 'Read and write', 'Read, write and execute'];
// Used/free pie chart, as in Nemo's Properties.
function pieSvg(used, total) {
  const f = total ? Math.min(used / total, 0.9999) : 0;
  const a = f * 2 * Math.PI, r = 90, cx = 95, cy = 95;
  const x = cx + r * Math.sin(a), y = cy - r * Math.cos(a);
  return `<svg viewBox="0 0 190 190" width="190" height="190"><circle cx="${cx}" cy="${cy}" r="${r}" fill="#6c9bd2" stroke="#2a3d55" stroke-width="1.5"/>`
    + (f > 0 ? `<path d="M${cx} ${cy}L${cx} ${cy - r}A${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${x} ${y}Z" fill="#fce94f" stroke="#7a6a10" stroke-width="1.5"/>` : '') + '</svg>';
}
async function showProperties(paths) {
  const [infos, vol] = await Promise.all([Promise.all(paths.map((p) => api.preview(p))), api.props(paths[0])]);
  const one = paths.length === 1 ? infos[0] : null;
  const name = one ? P.basename(paths[0]) || '/' : plural(paths.length, 'item');
  const isDir = one?.kind === 'dir';
  const groups = [];
  const g1 = [['Name', esc(name)]];
  if (one) {
    g1.push(['Type', isDir ? 'Folder (inode/directory)' : esc(typeName({ name, isDir: false }))]);
    if (isDir) g1.push(['Contents', one.count == null ? 'No access' : plural(one.count, 'item')]);
  } else {
    const files = infos.filter((i) => i.ok && i.kind !== 'dir').length;
    g1.push(['Contents', `${plural(infos.length - files, 'folder')}, ${plural(files, 'file')}`]);
  }
  g1.push(['Size', !one || isDir ? '<span data-dirsize>Calculating…</span>' : one.ok ? `${fmtSize(one.size)} (${one.size.toLocaleString()} bytes)` : esc(one.error)]);
  groups.push(g1);
  groups.push([['Location', esc(P.dirname(paths[0]))], ...(vol.volume ? [['Volume', esc(vol.volume)]] : [])]);
  if (one?.ok) groups.push([['Modified', esc(new Date(one.mtime).toLocaleString([], { dateStyle: 'full', timeStyle: 'medium' }))], ['Created', esc(new Date(one.ctime).toLocaleString([], { dateStyle: 'full', timeStyle: 'medium' }))]]);
  if (vol.total) groups.push([['Free space', fmtSize(vol.free)]]);
  const grid = groups.map((g) => g.map(([k, v]) => `<dt>${k}:</dt><dd>${v}</dd>`).join('')).join('<div class="np-gap"></div>');
  const used = vol.total - vol.free;
  const chart = vol.total ? `<div class="np-chart">${pieSvg(used, vol.total)}<div class="np-legend">
      <div><i style="background:#fce94f"></i>${fmtSize(used)} used</div>
      <div><i style="background:#6c9bd2"></i>${fmtSize(vol.free)} free</div>
      <div class="np-cap">Total capacity: ${fmtSize(vol.total)}</div>
      <div class="np-cap">Filesystem type: ${esc(vol.fstype || '')}</div></div></div>` : '';
  const m = one?.ok ? one.mode.padStart(3, '0') : null;
  const perms = m ? `<dl class="np-grid">
      <dt>Owner:</dt><dd>${esc(vol.owner || '')}</dd><dt>Access:</dt><dd>${ACCESS[+m[0]]}</dd>
      <div class="np-gap"></div>
      <dt>Group:</dt><dd>${esc(vol.group || '')}</dd><dt>Access:</dt><dd>${ACCESS[+m[1]]}</dd>
      <div class="np-gap"></div>
      <dt>Others:</dt><dd></dd><dt>Access:</dt><dd>${ACCESS[+m[2]]}</dd>
      <div class="np-gap"></div>
      <dt>Text view:</dt><dd class="np-mono">${isDir ? 'd' : '-'}${rwx(m)} (${m})</dd></dl>` : '<p>Not available for several items.</p>';
  const icon = one ? iconFor({ name, isDir }, { big: true }) : folderSvg();
  return dialog({
    title: `${name} Properties`,
    cls: 'np-modal',
    html: `<div class="np-tabs"><button class="on" data-np="basic">Basic</button><button data-np="perms">Permissions</button></div>
      <div class="np-page" data-page="basic"><div class="np-top"><div class="np-icon">${icon}</div><dl class="np-grid">${grid}</dl></div>${chart}</div>
      <div class="np-page" data-page="perms" hidden><div class="np-top"><div class="np-icon">${icon}</div>${perms}</div></div>
      <div class="m-actions"><button class="btn" data-copy>Copy path</button><span class="br-sp"></span><button class="btn primary" data-cancel>Close</button></div>`,
    setup: async (root) => {
      $('[data-copy]', root).onclick = () => copyPaths(paths);
      root.querySelectorAll('[data-np]').forEach((b) => { b.onclick = () => {
        root.querySelectorAll('[data-np]').forEach((x) => x.classList.toggle('on', x === b));
        root.querySelectorAll('[data-page]').forEach((pg) => { pg.hidden = pg.dataset.page !== b.dataset.np; });
      }; });
      const cell = $('[data-dirsize]', root);
      if (!cell) return;
      // Folders need a recursive walk; plain files just add their size.
      const sizes = await Promise.all(paths.map((p, i) => (infos[i].kind === 'dir' ? api.dirSize(p) : { size: infos[i].size || 0, partial: false })));
      const total = sizes.reduce((a, r) => a + r.size, 0);
      cell.textContent = `${sizes.some((r) => r.partial) ? 'more than ' : ''}${fmtSize(total)} (${total.toLocaleString()} bytes)`;
    },
  });
}

/* =========================================================
 * Checksums and duplicate files
 * ======================================================= */
async function showChecksums(p) {
  const r = await api.checksums(p);
  if (!r.ok) { toast(r.error, 'error'); return; }
  await dialog({
    title: `Checksums: ${P.basename(p)}`,
    cls: 'props-modal',
    html: `<dl class="props"><dt>MD5</dt><dd class="np-mono">${r.md5}</dd><dt>SHA-256</dt><dd class="np-mono">${r.sha256}</dd></dl>
      <div class="m-actions"><button class="btn" data-copy-sha>Copy SHA-256</button><span class="br-sp"></span><button class="btn primary" data-cancel>Close</button></div>`,
    setup: (root) => { $('[data-copy-sha]', root).onclick = () => api.copyText(r.sha256); },
  });
}

async function findDuplicates(dir) {
  toast('Searching for duplicates…');
  const r = await api.duplicates(dir);
  const groups = r.groups;
  if (!groups.length) { toast(`No duplicates found in ${P.basename(dir) || dir} (${plural(r.scanned, 'file')} checked)`); return; }
  const list = groups.map((g, gi) => `<div class="dup-group"><div class="dup-head">${g.paths.length} identical files · ${fmtSize(g.size)} each</div>${g.paths.map((p, i) =>
    `<label class="dup-row"><input type="checkbox" data-dup="${esc(p)}" ${i === 0 ? '' : 'checked'}><span title="${esc(p)}">${esc(P.display(p))}</span></label>`).join('')}</div>`).join('');
  const picked = await dialog({
    title: `${plural(groups.length, 'duplicate group')} in ${dirLabel(dir)}`,
    cls: 'dup-modal',
    html: `<p>The first copy in each group is kept. Ticked copies are sent to the Trash.${r.partial ? ' The search stopped early, so some duplicates may be missing.' : ''}</p>
      <div class="dup-list">${list}</div>
      <div class="m-actions"><button class="btn" data-cancel>Cancel</button><span class="br-sp"></span><button class="btn danger" data-submit>Move ticked to Trash</button></div>`,
    submit: (root) => [...root.querySelectorAll('[data-dup]:checked')].map((c) => c.dataset.dup),
  });
  if (picked?.length) await trashPaths(picked);
}

/* =========================================================
 * Sync, permissions and rename across subfolders
 * ======================================================= */
const SYNC_LABEL = { mkdir: 'New folder', copy: 'Copy', update: 'Replace', delete: 'Trash' };
// Sync `src` into `dst`: preview first, then apply on confirm.
async function syncTo(src, dst) {
  if (!dst || dst === src || P.isInside(dst, src) || P.isInside(src, dst)) { toast('Pick two folders that are not inside each other'); return; }
  let deleteExtra = false;
  const preview = (root, plan) => {
    const counts = {};
    for (const a of plan.actions) counts[a.type] = (counts[a.type] || 0) + 1;
    $('.sync-summary', root).textContent = plan.actions.length
      ? Object.entries(counts).map(([k, n]) => `${n} ${SYNC_LABEL[k].toLowerCase()}`).join(' · ')
      : 'Already in sync';
    $('.sync-list', root).innerHTML = plan.actions.slice(0, 300).map((a) => `<li><span class="sync-tag sync-${a.type}">${SYNC_LABEL[a.type]}</span> ${esc(a.rel)}</li>`).join('')
      + (plan.actions.length > 300 ? `<li>…and ${plan.actions.length - 300} more</li>` : '');
    $('[data-submit]', root).disabled = !plan.actions.length;
  };
  let plan = await api.syncPlan(src, dst, false);
  const picked = await dialog({
    title: `Sync ${dirLabel(src)} → ${dirLabel(dst)}`,
    cls: 'sync-modal',
    html: `<p>Make <b>${esc(dirLabel(dst))}</b> match <b>${esc(dirLabel(src))}</b>. Nothing changes until you confirm. Anything replaced or removed goes to the Trash.</p>
      <label class="sync-opt"><input type="checkbox" class="sync-del"> Also remove files in the destination that aren't in the source</label>
      <p class="sync-summary"></p><ul class="sync-list"></ul>
      <div class="m-actions"><button class="btn" data-cancel>Cancel</button><span class="br-sp"></span><button class="btn primary" data-submit>Sync</button></div>`,
    setup: (root) => {
      preview(root, plan);
      $('.sync-del', root).onchange = async (e) => {
        deleteExtra = e.target.checked;
        plan = await api.syncPlan(src, dst, deleteExtra);
        preview(root, plan);
      };
    },
    submit: () => plan.actions,
  });
  if (!picked?.length) return;
  const r = await api.syncApply(picked);
  toast(`Synced: ${plural(r.done, 'change')}${r.errors.length ? ` · ${plural(r.errors.length, 'error')}` : ''}`, r.errors.length ? 'error' : 'success');
  if (r.errors.length) toast(r.errors.slice(0, 3).join('\n'), 'error', { timeout: 8000 });
  await refreshDirs([src, dst]);
}

// Permissions (octal) for one or more items; folders can apply it to everything inside.
async function permissionsDialog(paths) {
  const first = await api.preview(paths[0]);
  const cur = first.ok ? first.mode.padStart(3, '0') : '644';
  const dirs = (await Promise.all(paths.map((p) => api.preview(p)))).some((i) => i.kind === 'dir');
  const r = await dialog({
    title: paths.length === 1 ? `Permissions: ${P.basename(paths[0])}` : `Permissions: ${plural(paths.length, 'item')}`,
    html: `<p>Octal mode, for example <b>755</b> (owner read/write/run, everyone else read/run) or <b>644</b>.</p>
      <label class="perm-field">Mode <input class="m-input perm-mode" value="${cur}" maxlength="4" spellcheck="false"></label>
      <div class="perm-err" aria-live="polite"></div>
      ${dirs ? '<label class="perm-opt"><input type="checkbox" class="perm-rec"> Apply to everything inside the folders too</label>' : ''}
      <div class="m-actions"><button class="btn" data-cancel>Cancel</button><span class="br-sp"></span><button class="btn primary" data-submit>Apply</button></div>`,
    setup: (root) => { const i = $('.perm-mode', root); i.focus(); i.select(); },
    submit: (root) => {
      const mode = $('.perm-mode', root).value.trim();
      if (!/^[0-7]{3,4}$/.test(mode)) { $('.perm-err', root).textContent = 'Use three or four octal digits, such as 755.'; return undefined; }
      return { mode, recursive: !!$('.perm-rec', root)?.checked };
    },
  });
  if (!r) return;
  const res = await api.chmod(paths, r.mode, r.recursive);
  toast(`Set ${r.mode} on ${plural(res.count, 'item')}${res.errors.length ? ` · ${plural(res.errors.length, 'error')}` : ''}`, res.errors.length ? 'error' : 'success');
  if (res.errors.length) toast(res.errors.slice(0, 3).join('\n'), 'error', { timeout: 8000 });
  await refreshDirs(paths.map(P.dirname));
}

// Find and replace in file names across a folder and everything inside it. Preview, then rename.
async function renameInTree(dir) {
  const files = (await api.walk(dir)).filter((f) => !/(^|\/)\.git(\/|$)/.test(f)); // never touch git's own files
  let pairs = [];
  const build = (root) => {
    const find = $('.rt-find', root).value, replace = $('.rt-replace', root).value;
    pairs = [];
    const rows = [];
    if (!find) { $('.rt-list', root).innerHTML = '<li class="empty">Type what to find</li>'; $('[data-submit]', root).disabled = true; return; }
    const taken = new Set();
    for (const f of files) {
      const name = P.basename(f);
      if (!name.includes(find)) continue;
      const to = P.dirname(f) + '/' + name.split(find).join(replace);
      if (to === f) continue;
      if (taken.has(to) || (to !== f && exists_(to))) { rows.push(`<li class="conflict">${esc(P.display(f))} — a file with that name already exists</li>`); continue; }
      taken.add(to);
      pairs.push({ from: f, to });
      rows.push(`<li>${esc(P.display(f))} <span class="rt-arrow">→</span> ${esc(name.split(find).join(replace))}</li>`);
    }
    $('.rt-list', root).innerHTML = rows.slice(0, 300).join('') || '<li class="empty">Nothing matches</li>';
    $('.rt-count', root).textContent = `${plural(pairs.length, 'file')} will be renamed`;
    $('[data-submit]', root).disabled = !pairs.length;
  };
  const exists_ = (p) => knownNames.has(p);
  const knownNames = new Set(files);
  const done = await dialog({
    title: `Rename in ${dirLabel(dir)} and subfolders`,
    cls: 'rt-modal',
    html: `<div class="rt-fields"><label>Find <input class="m-input rt-find" spellcheck="false"></label><label>Replace with <input class="m-input rt-replace" spellcheck="false"></label></div>
      <p class="rt-count"></p><ul class="rt-list"></ul>
      <div class="m-actions"><button class="btn" data-cancel>Cancel</button><span class="br-sp"></span><button class="btn primary" data-submit>Rename</button></div>`,
    setup: (root) => {
      root.querySelectorAll('.rt-find, .rt-replace').forEach((i) => i.addEventListener('input', () => build(root)));
      $('.rt-find', root).focus();
      build(root);
    },
    submit: () => pairs,
  });
  if (!done?.length) return;
  const r = await api.batchRename(done);
  toast(`Renamed ${plural(r.done?.length || 0, 'file')}${r.errors?.length ? ` · ${plural(r.errors.length, 'error')}` : ''}`, r.errors?.length ? 'error' : 'success');
  await refreshDirs([...new Set(done.map((p) => P.dirname(p.from)))]);
}

/* =========================================================
 * Cloud accounts (rclone): mounted as folders under ~/Cloud
 * ======================================================= */
async function refreshCloud() {
  state.cloud = await api.cloud.status();
  renderSidebar();
}
// Open a cloud account: mount it first if needed, then show its folder.
async function openCloud(name, mounted) {
  const dir = `${HOME}/Cloud/${name}`;
  if (!mounted) {
    toast(`Connecting to ${name}…`);
    const r = await api.cloud.mount(name, { cacheGB: S().cloudCacheGB, readOnly: S().cloudReadOnly });
    if (!r.ok) { toast(`Couldn’t connect to ${name} — ${r.error}`, 'error', { timeout: 9000 }); await refreshCloud(); return; }
  }
  const pane = activePane();
  navigate(pane, tabOf(pane), dir);
  await refreshCloud();
}
function addCloudAccount() {
  showTerminal(HOME);
  term?.id && api.termInput(term.id, 'rclone config\r');
  toast('Finish the sign-in in the terminal, then press Refresh in the Cloud section');
}
// Upload files from disk into the root of a MEGA account.
async function megaUpload(name) {
  const files = await api.pickFiles();
  if (!files.length) return;
  toast(`Uploading ${plural(files.length, 'item')} to ${name}…`);
  const r = await api.cloud.upload(name, files);
  if (r.ok) toast(`Uploaded ${plural(files.length, 'item')} to ${name}`, 'success');
  else toast(`Upload to ${name} failed — ${r.error}`, 'error', { timeout: 9000 });
}
async function cloudMenu(name, mounted, x, y) {
  showMenu(x, y, [
    { label: mounted ? 'Open' : 'Connect and open', icon: 'open', act: () => openCloud(name, mounted) },
    mounted
      ? { label: 'Disconnect', icon: 'x', act: async () => { const r = await api.cloud.unmount(name); if (!r.ok) toast(`Couldn’t disconnect ${name} — ${r.error}`, 'error', { timeout: 8000 }); await refreshCloud(); } }
      : { label: 'Connect', icon: 'link', act: () => openCloud(name, false) },
    '-',
    { label: 'Remove account…', icon: 'trash', danger: true, act: () => { showTerminal(HOME); term?.id && api.termInput(term.id, `rclone config delete ${name}\r`); toast('Confirm the removal in the terminal'); } },
  ]);
}

/* =========================================================
 * Folder notes and backgrounds
 * ======================================================= */
async function editNote(dir) {
  const v = await dialog({
    title: `Note for ${dirLabel(dir)}`,
    html: `<p>Shown at the top of this folder. Leave empty to remove it.</p><textarea class="note-text" spellcheck="true">${esc(state.notes[dir] || '')}</textarea>
      <div class="m-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-submit>Save</button></div>`,
    setup: (root) => { const t = $('textarea', root); t.focus(); t.setSelectionRange(t.value.length, t.value.length); },
    submit: (root) => $('textarea', root).value,
  });
  if (v == null) return;
  if (v.trim()) state.notes[dir] = v.trim(); else delete state.notes[dir];
  saveState();
  for (const p of state.panes) renderPane(p);
}
// Custom icons: folders by path, file types by extension. Images come from a file picker.
async function chooseIcon(kind, key) {
  const img = await api.pickImage();
  if (img) setIcon(kind, key, img);
}
function setIcon(kind, key, img) {
  const map = kind === 'folder' ? state.folderIcons : state.typeIcons;
  if (img) map[key] = img; else delete map[key];
  syncIcons();
  saveState();
  for (const p of state.panes) renderPane(p);
}
function syncIcons() {
  const urls = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, fileUri(v)]));
  window.Icons.setCustom({ folders: urls(state.folderIcons), ext: urls(state.typeIcons) });
}

// Folder to-do list: a small checklist shown in the folder header.
function editTodos(dir) {
  return new Promise((resolve) => {
    const items = () => (state.todos[dir] ||= []);
    const bd = document.createElement('div');
    bd.className = 'modal-backdrop';
    bd.innerHTML = `<div class="modal todo-modal" role="dialog"><h3>To-do: ${esc(dirLabel(dir))}</h3>
      <ul class="todo-list"></ul>
      <input class="m-input todo-add" placeholder="Add an item, then press Enter" spellcheck="false">
      <div class="m-actions"><button class="btn primary" data-close>Done</button></div></div>`;
    const ul = $('.todo-list', bd), input = $('.todo-add', bd);
    const draw = () => {
      ul.innerHTML = items().map((t, i) => `<li><label><input type="checkbox" data-i="${i}" ${t.done ? 'checked' : ''}><span class="${t.done ? 'done' : ''}">${esc(t.text)}</span></label><button class="ib" data-del="${i}" title="Remove">${line('x')}</button></li>`).join('') || '<li class="empty">Nothing yet</li>';
    };
    const close = () => {
      if (!items().length) delete state.todos[dir];
      bd.remove();
      document.removeEventListener('keydown', onKey, true);
      saveState();
      for (const p of state.panes) renderPane(p);
      resolve();
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    bd.addEventListener('click', (e) => {
      if (e.target === bd || e.target.closest('[data-close]')) return close();
      const del = e.target.closest('[data-del]');
      if (del) { items().splice(+del.dataset.del, 1); draw(); }
    });
    bd.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-i]');
      if (cb) { items()[+cb.dataset.i].done = cb.checked; draw(); }
    });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && input.value.trim()) { items().push({ text: input.value.trim(), done: false }); input.value = ''; draw(); }
    });
    document.addEventListener('keydown', onKey, true);
    $('#modal-root').appendChild(bd);
    draw();
    input.focus();
  });
}
function setFolderBg(dir, img) {
  if (img) state.folderBg[dir] = img; else delete state.folderBg[dir];
  saveState();
  for (const p of state.panes) renderPane(p);
}

