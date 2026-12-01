/* Quick Look (Space) and font samples, moved out of tools.js. Loaded after app.js and tools.js. */
'use strict';

/* =========================================================
 * Quick Look (Space): a large preview you can step through
 * ======================================================= */
const OFFICE_RE = /\.(docx?|odt|rtf|xlsx?|ods|pptx?|odp)$/i;
const FONT_RE = /\.(ttf|otf|woff2?)$/i;
let fontSeq = 0;
async function loadFontFamily(p) {
  const family = `nova-font-${++fontSeq}`;
  const face = new FontFace(family, `url("${fileUri(p)}")`);
  await face.load();
  document.fonts.add(face);
  return family;
}
function fontSampleHtml(family, big = false) {
  return `<div class="font-sample${big ? ' big' : ''}" style="font-family:'${family}'"><div class="fs-aa">Aa Bb Cc</div><div>The quick brown fox jumps over the lazy dog</div>${big ? '<div class="fs-chars">ABCDEFGHIJKLMNOPQRSTUVWXYZ<br>abcdefghijklmnopqrstuvwxyz<br>0123456789 !?&amp;@#%(){}[]</div>' : ''}</div>`;
}

function quickLookList(pane) {
  if (pane.search.open) {
    const s = pane.search;
    return { list: searchVisible(s), start: s.cursor || searchSel(pane)[0] };
  }
  const { tab, col } = activeCtx(pane);
  if (!col) return { list: [], start: null };
  return { list: visible(tab, col), start: col.cursor || orderedSel(tab, col)[0] };
}
function quickLook() {
  if ($('.ql')) { closeQuickLook(); return; }
  const pane = activePane();
  const { list, start } = quickLookList(pane);
  if (!list.length) return;
  let idx = Math.max(0, list.findIndex((e) => e.path === start));
  const bd = document.createElement('div');
  bd.className = 'modal-backdrop ql';
  bd.innerHTML = `<div class="ql-box"><div class="ql-head"><span class="ql-name"></span><span class="ql-pos"></span><button class="ib" data-ql="open" title="Open (Enter)">${line('open')}</button><button class="ib" data-ql="close" title="Close (Space / Esc)">${line('x')}</button></div><div class="ql-body"></div><div class="ql-foot">← → to move through the folder · Enter opens · Space closes</div></div>`;
  $('#modal-root').appendChild(bd);
  let token = 0;
  const show = async () => {
    const e = list[idx];
    const t = ++token;
    $('.ql-name', bd).textContent = e.name;
    $('.ql-pos', bd).textContent = `${idx + 1} of ${list.length}`;
    const body = $('.ql-body', bd);
    body.innerHTML = '<div class="ql-wait">Loading…</div>';
    const html = await quickLookHtml(e);
    if (t !== token) return;
    body.innerHTML = html;
  };
  const move = (d) => { idx = (idx + d + list.length) % list.length; show(); };
  const onKey = (ev) => {
    ev.stopPropagation();
    if (['Escape', ' '].includes(ev.key)) { ev.preventDefault(); closeQuickLook(); }
    else if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') { ev.preventDefault(); move(1); }
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') { ev.preventDefault(); move(-1); }
    else if (ev.key === 'Enter') { ev.preventDefault(); const e = list[idx]; closeQuickLook(); if (e.isDir) navigate(pane, tabOf(pane), e.path); else openFile(e.path); }
  };
  bd.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ql]');
    if (b?.dataset.ql === 'close' || ev.target === bd) closeQuickLook();
    else if (b?.dataset.ql === 'open') { const e = list[idx]; closeQuickLook(); if (e.isDir) navigate(pane, tabOf(pane), e.path); else openFile(e.path); }
  });
  document.addEventListener('keydown', onKey, true);
  bd.close = () => { document.removeEventListener('keydown', onKey, true); bd.remove(); };
  show();
}
function closeQuickLook() { $('.ql')?.close(); }

async function quickLookHtml(e) {
  if (FONT_RE.test(e.name)) {
    try { return fontSampleHtml(await loadFontFamily(e.path), true); } catch { return '<div class="ql-wait">This font couldn’t be loaded</div>'; }
  }
  if (OFFICE_RE.test(e.name)) {
    const r = await api.officePreview(e.path);
    return r.ok ? `<iframe class="ql-doc" src="${esc(r.url)}#toolbar=0"></iframe>` : `<div class="ql-wait">No preview — ${esc(r.error)}</div>`;
  }
  if (/\.(eml|msg)$/i.test(e.name)) {
    const m = await (/\.msg$/i.test(e.name) ? api.outlookPreview(e.path) : api.mailPreview(e.path));
    if (!m.ok) return `<div class="ql-wait">${esc(m.error)}</div>`;
    return `<div class="ql-mail"><dl><dt>From</dt><dd>${esc(m.from)}</dd><dt>To</dt><dd>${esc(m.to)}</dd><dt>Date</dt><dd>${esc(m.date)}</dd><dt>Subject</dt><dd><b>${esc(m.subject)}</b></dd></dl><pre>${esc(m.text)}</pre></div>`;
  }
  const info = await api.preview(e.path, S().previewTextKB);
  if (!info.ok) return `<div class="ql-wait">${esc(info.error)}</div>`;
  switch (info.kind) {
    case 'image': return `<img class="ql-img" src="${esc(info.url)}" alt="">`;
    case 'video': return `<video class="ql-img" src="${esc(info.url)}" controls autoplay></video>`;
    case 'audio': return `<div class="ql-icon">${iconFor(e, { big: true })}</div><audio src="${esc(info.url)}" controls autoplay></audio>`;
    case 'pdf': return `<iframe class="ql-doc" src="${esc(info.url)}"></iframe>`;
    case 'text': return `<pre class="ql-text">${esc(info.text)}${info.truncated ? '\n…' : ''}</pre>`;
    case 'dir': return `<div class="ql-icon">${iconFor(e, { big: true })}</div><div class="ql-wait">${info.count == null ? 'No access' : `${plural(info.folders, 'folder')}, ${plural(info.files, 'file')}`}</div>`;
    default: return `<div class="ql-icon">${iconFor(e, { big: true })}</div><div class="ql-wait">${fmtSize(info.size)} · no preview for this type</div>`;
  }
}
