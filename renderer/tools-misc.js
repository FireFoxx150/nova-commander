'use strict';
/* Nova Commander — more tools: scripts and programs, batch image editing, windows, columns and icon packs, bottom-bar commands and folders tree, tab sets. Loaded after tools-files.js and uses its globals. */
/* =========================================================
 * Scripts and programs
 * ======================================================= */
function scriptItems(paths, dir) {
  const items = state.scripts.map((sc) => ({ label: `Script: ${P.basename(sc)}`, icon: 'script', act: () => runScript(sc, paths, dir) }));
  // A plugin appears when every selected name matches one of its wildcards.
  const fits = (pl) => paths.length && paths.every((p) => pl.match.some((g) => wildcardRe(g).test(P.basename(p))));
  for (const pl of (state.plugins || []).filter(fits)) items.push({ label: `Plugin: ${pl.name}`, icon: 'script', act: () => runScript(pl.script, paths, dir) });
  items.push({ label: state.scripts.length ? 'Open scripts folder' : 'Add scripts…', icon: 'script', act: () => navigate(activePane(), tabOf(activePane()), state.scriptsDir) });
  return items;
}
async function runScript(script, paths, dir) {
  const id = `sc${++jobSeq}`;
  const name = P.basename(script);
  const task = taskToast(id, `Running ${name}…`, () => api.archive.cancel(id));
  const r = await api.runScript({ id, script, paths, cwd: dir, otherDir: state.dual ? currentDir(tabOf(otherPane())) : '' });
  task.close();
  const tail = r.output ? `\n${r.output.split('\n').slice(-8).join('\n')}` : '';
  if (r.cancelled) toast(`${name} was stopped`);
  else if (r.ok) toast(`${name} finished${tail}`, 'success', { timeout: tail ? 10000 : 4500 });
  else toast(`${name} failed (exit code ${r.code})${tail}`, 'error', { timeout: 10000 });
  await refreshDir(dir);
}
function runItems(e) {
  if (!e?.exec) return [];
  return [
    { label: 'Run', icon: 'play2', act: () => runProgram(e.path, false, false) },
    { label: 'Run with parameters…', icon: 'play2', act: () => runProgram(e.path, true, false) },
    { label: 'Run as administrator', icon: 'shield', act: () => runProgram(e.path, false, true) },
  ];
}
async function runProgram(p, withArgs, admin) {
  let args = [];
  if (withArgs) {
    const lineText = await promptDialog({ title: `Run ${P.basename(p)} with parameters`, body: 'Separate arguments with spaces; quote values that contain spaces.', confirm: 'Run' });
    if (lineText == null) return;
    args = await api.splitArgs(lineText);
  }
  const r = await api.runProgram(p, args, admin);
  if (!r.ok) toast(`Couldn't run ${P.basename(p)} — ${r.error}`, 'error');
  else toast(`Started ${P.basename(p)}${admin ? ' as administrator' : ''}`);
}

/* =========================================================
 * Batch image convert / resize / watermark (canvas, no external tools)
 * ======================================================= */
const IMG_RE = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;
const IMG_KEY = 'nova-batch-images';
async function batchImages(paths, dir) {
  const imgs = paths.filter((p) => IMG_RE.test(p));
  if (!imgs.length) { toast('Select some images first'); return; }
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(IMG_KEY)) || {}; } catch { /* first use */ }
  const o = { format: 'keep', quality: 85, maxW: '', maxH: '', mark: '', pos: 'br', opacity: 60, out: 'suffix', suffix: '-edited', folder: 'converted', ...saved };
  const sel = (k, opts) => `<select data-k="${k}">${opts.map(([v, l]) => `<option value="${v}" ${String(o[k]) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const opts = await dialog({
    title: `Convert ${plural(imgs.length, 'image')}`,
    html: `<div class="cz-grid bi-grid">
        <label>Format</label>${sel('format', [['keep', 'Keep format'], ['jpeg', 'JPEG'], ['png', 'PNG'], ['webp', 'WebP']])}
        <label>Quality</label><div class="bi-row"><input type="range" min="40" max="100" data-k="quality" value="${o.quality}"><output>${o.quality}</output></div>
        <label>Fit within</label><div class="bi-row"><input type="number" min="1" data-k="maxW" placeholder="width" value="${esc(o.maxW)}"> × <input type="number" min="1" data-k="maxH" placeholder="height" value="${esc(o.maxH)}"> px <small>(blank = original size; never enlarges)</small></div>
        <label>Watermark</label><input data-k="mark" placeholder="Optional text, e.g. © 2026 Matthew" value="${esc(o.mark)}">
        <label>Position</label><div class="bi-row">${sel('pos', [['br', 'Bottom right'], ['bl', 'Bottom left'], ['tr', 'Top right'], ['tl', 'Top left'], ['c', 'Centre']])} opacity <input type="range" min="10" max="100" data-k="opacity" value="${o.opacity}"><output>${o.opacity}%</output></div>
        <label>Save as</label><div class="bi-row">${sel('out', [['suffix', 'Next to the originals, adding'], ['folder', 'In a sub-folder called']])}<input data-k="suffix" value="${esc(o.suffix)}"><input data-k="folder" value="${esc(o.folder)}"></div>
      </div>
      <p class="st-note">Originals are never changed. Animated GIFs keep only their first frame.</p>
      <div class="m-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-submit>Convert</button></div>`,
    setup: (root) => {
      const sync = () => {
        const out = $('[data-k="out"]', root).value;
        $('[data-k="suffix"]', root).hidden = out !== 'suffix';
        $('[data-k="folder"]', root).hidden = out !== 'folder';
        root.querySelectorAll('input[type=range]').forEach((r) => { r.nextElementSibling.textContent = r.dataset.k === 'opacity' ? `${r.value}%` : r.value; });
      };
      root.addEventListener('input', sync);
      sync();
    },
    submit: (root) => {
      const v = {};
      root.querySelectorAll('[data-k]').forEach((el) => { v[el.dataset.k] = el.value; });
      try { localStorage.setItem(IMG_KEY, JSON.stringify(v)); } catch { /* storage unavailable */ }
      return v;
    },
  });
  if (!opts) return;
  const outDir = opts.out === 'folder' ? `${dir === '/' ? '' : dir}/${opts.folder.trim() || 'converted'}` : dir;
  const id = `img${++jobSeq}`;
  let cancelled = false;
  const task = taskToast(id, `Converting ${plural(imgs.length, 'image')}…`, () => { cancelled = true; });
  const created = [], errors = [];
  for (let i = 0; i < imgs.length && !cancelled; i++) {
    task.set(Math.round((i / imgs.length) * 100));
    try { created.push(await convertImage(imgs[i], outDir, opts)); } catch (e) { errors.push(`${P.basename(imgs[i])}: ${e.message}`); }
  }
  task.close();
  if (created.length) {
    const entry = { type: 'create', pairs: created.map((to) => ({ to })) };
    pushUndo(entry);
    toast(`Saved ${plural(created.length, 'image')}${opts.out === 'folder' ? ` in “${P.basename(outDir)}”` : ''}`, 'success', { action: { label: 'Undo', fn: () => undo(entry) } });
  }
  if (errors.length) toast(errors.slice(0, 4).join('\n'), 'error', { timeout: 8000 });
  await refreshDirs([dir, outDir]);
}
async function convertImage(p, outDir, o) {
  const img = new Image();
  img.src = fileUri(p);
  await img.decode();
  const scale = Math.min(1, o.maxW ? +o.maxW / img.naturalWidth : 1, o.maxH ? +o.maxH / img.naturalHeight : 1);
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const srcExt = extOf(P.basename(p));
  const fmt = o.format === 'keep' ? ({ jpg: 'jpeg', jpeg: 'jpeg', webp: 'webp' }[srcExt] || 'png') : o.format;
  if (fmt === 'jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); } // JPEG has no transparency
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, w, h);
  if (o.mark.trim()) {
    const size = Math.max(12, Math.round(Math.min(w, h) / 22));
    g.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
    g.globalAlpha = +o.opacity / 100;
    g.fillStyle = '#fff';
    g.shadowColor = 'rgba(0,0,0,.6)';
    g.shadowBlur = size / 4;
    const tw = g.measureText(o.mark).width;
    const m = size;
    const x = o.pos.includes('r') ? w - tw - m : o.pos === 'c' ? (w - tw) / 2 : m;
    const y = o.pos.includes('b') ? h - m : o.pos === 'c' ? h / 2 + size / 3 : m + size;
    g.fillText(o.mark, x, y);
  }
  const blob = await new Promise((res) => c.toBlob(res, `image/${fmt}`, +o.quality / 100));
  if (!blob) throw new Error('could not encode');
  const base = P.basename(p).replace(/\.[^.]+$/, '');
  const name = `${base}${o.out === 'suffix' ? o.suffix : ''}.${fmt === 'jpeg' ? 'jpg' : fmt}`;
  const r = await api.writeNew(outDir, name, new Uint8Array(await blob.arrayBuffer()));
  if (!r.ok) throw new Error(r.error);
  return r.path;
}

/* =========================================================
 * Windows
 * ======================================================= */
async function saveWindowLayout() {
  const name = await promptDialog({ title: 'Save this window', body: 'Saves the tabs and panes so you can open them again later.', value: `Window ${state.savedWindows.length + 1}`, confirm: 'Save' });
  if (!name?.trim()) return;
  state.savedWindows = [...state.savedWindows.filter((w) => w.name !== name.trim()), { name: name.trim(), ...windowLayout() }];
  saveState();
  toast(`Saved “${name.trim()}”`);
}
async function savedWindowsDialog() {
  const listHtml = () => state.savedWindows.map((w, i) => `<div class="ow-item" data-i="${i}">${line('window')}<span>${esc(w.name)}</span><em>${plural(w.panes.reduce((n, p) => n + p.tabs.length, 0), 'tab')}</em><button class="btn sw-open" data-open="${i}">Open</button><button class="ib" data-del="${i}" title="Delete">${line('x')}</button></div>`).join('') || '<div class="br-more">No saved windows yet — use “Save this window…”.</div>';
  await dialog({
    title: 'Saved windows',
    cls: 'ow',
    html: `<div class="ow-list sw-list">${listHtml()}</div><div class="m-actions"><button class="btn" data-save>Save this window…</button><span class="br-sp"></span><button class="btn primary" data-cancel>Done</button></div>`,
    setup: (root, close) => root.addEventListener('click', async (e) => {
      const o = e.target.closest('[data-open]');
      if (o) { api.newWindow({ saved: state.savedWindows[+o.dataset.open].name }); close(null); return; }
      const d = e.target.closest('[data-del]');
      if (d) { state.savedWindows.splice(+d.dataset.del, 1); saveState(); $('.sw-list', root).innerHTML = listHtml(); return; }
      if (e.target.closest('[data-save]')) { close(null); saveWindowLayout(); }
    }),
  });
}

/* =========================================================
 * Columns, icon packs, thumbnail cache
 * ======================================================= */
function chooseColumns() {
  dialog({
    title: 'List columns',
    html: `<p>Name is always shown. Columns that don’t fit a narrow pane are hidden automatically.</p>
      ${COLUMNS.map((c) => `<label class="st-row"><input type="checkbox" data-col="${c.id}" ${S().columns[c.id] ? 'checked' : ''}><span>${c.label}${c.id === 'taken' || c.id === 'dims' ? '<small>Read from photo files as you browse</small>' : ''}</span></label>`).join('')}
      <div class="m-actions"><button class="btn primary" data-cancel>Done</button></div>`,
    setup: (root) => root.addEventListener('change', (e) => {
      const el = e.target.closest('[data-col]');
      if (!el) return;
      S().columns = { ...S().columns, [el.dataset.col]: el.checked };
      settingsChanged();
    }),
  });
}
async function applyIconPack() {
  const theme = S().iconTheme;
  window.Icons.setPack(theme ? await api.resolveIcons(theme, window.Icons.PACK_NAMES) : null);
  if (state.panes.length) renderAll();
}
// Video tiles: pull one frame per file (two at a time) and swap it in for the film icon.
let videoQueue = [], videoRunning = 0;
function loadVideoThumbs(pane) {
  for (const f of pane.listEl.querySelectorAll('.v-frame[data-video]')) {
    const p = f.dataset.video;
    f.removeAttribute('data-video');
    videoQueue.push({ p, f });
  }
  pumpVideoThumbs();
}
function pumpVideoThumbs() {
  while (videoRunning < 2 && videoQueue.length) {
    const { p, f } = videoQueue.shift();
    if (!f.isConnected) continue;
    videoRunning++;
    api.videoThumb(p).then((r) => {
      if (r.ok && f.isConnected) f.innerHTML = `<img src="${esc(r.url)}" alt="" draggable="false">`;
    }).catch(() => {}).finally(() => { videoRunning--; pumpVideoThumbs(); });
  }
}
// Large images in thumbnail view load from a cached 256 px WebP once one has been made.
const thumbBusy = new Set();
function cacheThumbs(pane) {
  for (const img of pane.listEl.querySelectorAll('.g-thumb img[data-full]')) {
    const full = img.dataset.full;
    img.removeAttribute('data-full');
    const p = img.closest('[data-path]')?.dataset.path;
    if (!p) continue;
    api.thumb(p).then(({ key, url }) => {
      if (url) { img.src = url; thumbUrls.set(p, url); return; }
      img.src = full;
      if (!key || thumbBusy.has(key)) return;
      const make = async () => {
        const s = 256 / Math.max(img.naturalWidth, img.naturalHeight);
        if (!(s < 1)) return;
        thumbBusy.add(key);
        try {
          const c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * s);
          c.height = Math.round(img.naturalHeight * s);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const blob = await new Promise((res) => c.toBlob(res, 'image/webp', 0.82));
          const url = blob && await api.putThumb(key, new Uint8Array(await blob.arrayBuffer()));
          if (url) { // swap the full-size photo for its small copy, once that has loaded, so it stops using the memory
            thumbUrls.set(p, url);
            const small = new Image();
            small.onload = () => { if (img.isConnected) img.src = url; };
            small.src = url;
          }
        } catch { /* leave uncached */ } finally { thumbBusy.delete(key); }
      };
      if (img.complete && img.naturalWidth) make(); else img.addEventListener('load', make, { once: true });
    });
  }
}

/* =========================================================
 * Bottom-bar commands and the Folders tree
 * ======================================================= */
// Buttons for the commands the user picked in Settings → Toolbar. Each runs the command for the active pane.
function renderBottomTools() {
  const box = $('#sb-tools');
  if (!box) return;
  box.innerHTML = S().toolbar.map((id) => ACTIONS.find((a) => a.id === id)).filter(Boolean)
    .map((a) => `<button class="sb-btn tool" data-tool="${esc(a.id)}" title="${esc(a.label)}">${esc(a.label)}</button>`).join('');
  box.onclick = (e) => {
    const b = e.target.closest('[data-tool]');
    if (!b) return;
    const a = ACTIONS.find((x) => x.id === b.dataset.tool);
    const { pane, tab, col } = activeCtx();
    a.run({ pane, tab, col });
  };
}
// Folder tree: each folder's sub-folders are loaded the first time it is opened.
const treeCache = new Map(); // dir -> sub-folders, sorted
const treeOpen = new Set(); // expanded dirs
async function loadTree(dir) {
  const r = await api.list(dir);
  treeCache.set(dir, r.ok ? r.entries.filter((e) => e.isDir && !e.name.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name)) : []);
}
async function ensureTree(dir) {
  if (treeCache.has(dir)) return;
  treeCache.set(dir, []); // placeholder so repeated renders don't load twice
  await loadTree(dir);
  renderSidebar();
}
// Reloads the home folder and every expanded folder, so new or removed folders show up.
async function refreshTree() {
  await Promise.all([HOME, ...treeOpen].map(loadTree));
  renderSidebar();
}
async function toggleTree(dir) {
  if (treeOpen.has(dir)) treeOpen.delete(dir);
  else { treeOpen.add(dir); await ensureTree(dir); }
  renderSidebar();
}
function treeHtml(dir, depth = 0) {
  let h = '';
  for (const d of treeCache.get(dir) || []) {
    const open = treeOpen.has(d.path);
    h += `<div class="sb-item tree-item" style="padding-left:${8 + depth * 14}px" data-nav="${esc(d.path)}" data-drop="${esc(d.path)}" title="${esc(d.path)}"><span class="tree-x" data-tree-toggle="${esc(d.path)}">${open ? '▾' : '▸'}</span><span class="si-name">${esc(d.name)}</span></div>`;
    if (open) h += treeHtml(d.path, depth + 1);
  }
  return h;
}

/* =========================================================
 * Tab sets: every tab in both panes, saved by name and opened in the current window
 * ======================================================= */
// Replaces the tabs of each pane the set covers. Unloaded tabs load when they're selected.
function openTabSet(set) {
  set.panes.forEach((sp, i) => {
    const pane = state.panes[i];
    if (!pane || !sp.tabs?.length) return;
    pane.tabs = sp.tabs.map((t) => Object.assign(newTab(t.path, t.view, t.sort), { alias: t.alias || '', aliasPath: t.aliasPath || '' }));
    pane.activeTab = Math.min(sp.activeTab || 0, pane.tabs.length - 1);
  });
  for (const pane of visiblePanes()) activateTab(pane, pane.activeTab);
  toast(`Opened tab set “${set.name}”`);
}
async function tabSetsDialog() {
  const listHtml = () => state.tabSets.map((s, i) => `<div class="ow-item" data-i="${i}">${line('tab')}<span>${esc(s.name)}</span><em>${plural(s.panes.reduce((n, p) => n + (p.tabs?.length || 0), 0), 'tab')}</em><button class="btn" data-open="${i}">Open</button><button class="ib" data-del="${i}" title="Delete this set">${line('x')}</button></div>`).join('')
    || '<div class="sb-empty">No tab sets yet. Save the tabs you have open to make one.</div>';
  await dialog({
    title: 'Tab sets',
    cls: 'ow',
    html: `<div class="ow-list ts-list">${listHtml()}</div><div class="m-actions"><button class="btn" data-save>Save current tabs…</button><span class="br-sp"></span><button class="btn primary" data-cancel>Done</button></div>`,
    setup: (root, close) => root.addEventListener('click', async (e) => {
      const o = e.target.closest('[data-open]');
      if (o) { openTabSet(state.tabSets[+o.dataset.open]); close(null); return; }
      const d = e.target.closest('[data-del]');
      if (d) { state.tabSets.splice(+d.dataset.del, 1); saveState(); $('.ts-list', root).innerHTML = listHtml(); return; }
      if (e.target.closest('[data-save]')) { close(null); saveTabSet(); }
    }),
  });
}
async function saveTabSet() {
  const name = await promptDialog({ title: 'Save tab set', body: 'Saves every tab in both panes so you can open them again later.', value: `Tabs ${state.tabSets.length + 1}`, confirm: 'Save' });
  if (!name?.trim()) return;
  state.tabSets = [...state.tabSets.filter((s) => s.name !== name.trim()), { name: name.trim(), panes: windowLayout().panes }];
  saveState();
  toast(`Saved tab set “${name.trim()}”`);
}
