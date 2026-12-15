'use strict';
/* Nova Commander — renderer. Preview panel and file info. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Info / preview bar (bottom of each pane)
 * ======================================================= */
function updatePreview(force = false) {
  clearTimeout(updatePreview.t);
  updatePreview.t = setTimeout(() => { for (const p of visiblePanes()) renderInfo(p, force); }, 40);
}

function fmtDuration(sec) {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`;
}
// Dimensions / duration from the preview element itself, plus EXIF for JPEG photos.
function addMediaInfo(pane, entry, token) {
  const dl = $('.info-props', pane.infoEl);
  const add = (k, v, html) => {
    if (token !== pane.pv.token || !dl.isConnected) return;
    dl.insertAdjacentHTML('beforeend', `<dt>${k}</dt><dd title="${esc(v)}">${html || esc(v)}</dd>`);
  };
  const media = $('.info-thumb img, .info-thumb video, .info-thumb audio', pane.infoEl);
  if (media?.tagName === 'IMG') {
    const done = () => media.naturalWidth && add('Dimensions', `${media.naturalWidth} × ${media.naturalHeight}`);
    if (media.complete) done(); else media.addEventListener('load', done, { once: true });
  } else if (media) {
    media.addEventListener('loadedmetadata', () => {
      if (media.videoWidth) add('Dimensions', `${media.videoWidth} × ${media.videoHeight}`);
      if (Number.isFinite(media.duration)) add('Duration', fmtDuration(media.duration));
    }, { once: true });
    // Codec, bit rate and sample rate need ffprobe (returns null when it isn't installed).
    api.probe(entry.path).then((x) => {
      if (!x) return;
      if (x.codec) add('Codec', x.codec);
      if (x.bitRate) add('Bit rate', `${Math.round(x.bitRate / 1000)} kb/s`);
      if (x.sampleRate) add('Audio', `${(x.sampleRate / 1000).toFixed(1)} kHz${x.channels ? ` · ${x.channels === 2 ? 'stereo' : x.channels === 1 ? 'mono' : `${x.channels} ch`}` : ''}`);
    });
  }
  if (/\.jpe?g$/i.test(entry.name)) {
    api.exif(entry.path).then((x) => {
      if (!x) return;
      if (x.taken) add('Taken', x.taken);
      if (x.camera) add('Camera', x.camera);
      const shot = [x.aperture, x.exposure, x.iso, x.focal].filter(Boolean).join(' · ');
      if (shot) add('Shot', shot);
      if (x.gps) add('Location', `${x.gps.lat}, ${x.gps.lon}`, `<a href="#" data-map="${x.gps.lat},${x.gps.lon}">${x.gps.lat}, ${x.gps.lon} ↗</a>`);
    });
  }
}

async function renderInfo(pane, force) {
  if (!state.info || !pane.infoEl) return;
  // Describe either the search results or the focused folder column.
  let vis, sel, get, cursor, fallbackDir;
  if (pane.search.open) {
    const s = pane.search;
    vis = s.results; sel = searchSel(pane); get = (p) => s.map.get(p); cursor = s.cursor; fallbackDir = s.root;
  } else {
    const { tab, col } = activeCtx(pane);
    const last = tab.columns[tab.columns.length - 1];
    if (!col || !last) return;
    vis = visible(tab, last); sel = orderedSel(tab, col); get = (p) => col.map.get(p); cursor = col.cursor; fallbackDir = currentDir(tab);
  }
  let total = 0;
  for (const e of vis) total += e.isDir ? (dirSizes.get(e.path)?.size || 0) : e.size;
  let selSize = 0;
  for (const p of sel) { const e = get(p); if (e && !e.isDir) selSize += e.size; }
  const top = `<div class="info-top"><div>${plural(vis.length, 'item')}<br><span class="sel">${sel.length ? `${sel.length} selected` : '&nbsp;'}</span></div><div class="r">${fmtSize(total)}<br>${sel.length ? fmtSize(selSize) : '&nbsp;'}</div></div>`;
  const actions = `<div class="info-actions">
      <button data-a="cut" title="Cut (Ctrl+X)">${line('cut')}</button>
      <button data-a="copy" title="Copy (Ctrl+C)">${line('copy')}</button>
      <button data-a="paste" title="Paste (Ctrl+V)">${line('paste')}</button>
      <button data-a="rename" title="Rename (F2)">${line('rename')}</button>
      <button data-a="copypath" title="Copy path (Ctrl+Shift+C)">${line('link')}</button>
      <button data-a="trash" class="del" title="Move to Trash (Del)">${line('trash')}</button>
    </div>`;

  let entry = null;
  if (sel.length === 1) entry = get(sel[0]);
  else if (!sel.length && cursor) entry = get(cursor);
  if (sel.length > 1) {
    const key = 'multi:' + sel.join('|') + vis.length;
    if (key === pane.pv.key && !force) return;
    pane.pv.key = key; pane.pv.token++;
    pane.infoEl.innerHTML = `<div class="info-thumb"><div class="big-icon">${folderSvg()}</div></div><div class="info-main">${top}${actions}<dl class="info-props"><dt>Selected</dt><dd>${plural(sel.length, 'item')}</dd><dt>Size</dt><dd>${fmtSize(selSize)} (files)</dd></dl></div>`;
    return;
  }
  if (!entry) entry = { name: dirLabel(fallbackDir), path: fallbackDir, isDir: true };
  const key = `${entry.path}:${entry.mtime || ''}:${vis.length}:${sel.length}:${tagOf(entry.path)}`;
  if (key === pane.pv.key && !force) return;
  pane.pv.key = key;
  const token = ++pane.pv.token;
  const info = await api.preview(entry.path);
  if (token !== pane.pv.token) return;
  let thumb;
  if (!info.ok) thumb = `<div class="big-icon">${iconFor(entry, { big: true })}</div>`;
  else if (info.kind === 'image') thumb = `<img src="${esc(info.url)}" alt="">`;
  else if (info.kind === 'video') thumb = `<video src="${esc(info.url)}" controls muted preload="metadata"></video>`;
  else if (info.kind === 'audio') thumb = `<audio src="${esc(info.url)}" controls preload="metadata"></audio>`;
  else if (info.kind === 'text') thumb = `<pre>${esc(info.text.slice(0, 2000))}</pre>`;
  else thumb = `<div class="big-icon">${iconFor(entry, { big: true, special: placeByPath(entry.path)?.id })}</div>`;
  const props = [['Name', entry.name], ['Type', entry.isDir ? 'Directory' : typeName(entry)]];
  if (info.ok) {
    if (info.kind === 'dir') props.push(['Contains', info.count == null ? 'No access' : `${plural(info.folders, 'folder')}, ${plural(info.files, 'file')}`]);
    else props.push(['Size', `${fmtSize(info.size)}${info.size >= 1024 ? ` (${info.size.toLocaleString()} B)` : ''}`]);
    props.push(['Created', fmtFull(info.ctime)], ['Modified', fmtFull(info.mtime)], ['Age', ageInfo(info.mtime).label]);
    if (tagOf(entry.path)) props.push(['Tag', TAGS[tagOf(entry.path)][0]]);
  } else props.push(['Error', info.error]);
  pane.infoEl.innerHTML = `<div class="info-thumb">${thumb}</div><div class="info-main">${top}${actions}<dl class="info-props">${props.map(([k, v]) => `<dt>${k}</dt><dd title="${esc(v)}">${esc(v)}</dd>`).join('')}</dl></div>`;
  pane.infoEl.dataset.path = entry.path;
  if (info.ok) addMediaInfo(pane, entry, token);
  if (FONT_RE.test(entry.name)) {
    loadFontFamily(entry.path).then((family) => { if (token === pane.pv.token) $('.info-thumb', pane.infoEl).innerHTML = fontSampleHtml(family); }).catch(() => {});
  }
}

