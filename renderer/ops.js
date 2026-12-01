/* Operation queue ("Taskmaster"), moved out of app.js. Loaded after app.js; uses its globals. */

/* Operation queue ("Taskmaster"): transfers run one at a time with byte progress, pause and cancel. */
const ops = [];
let opsRunning = false, opsPinned = false, opsDismissed = false, opsHideT = 0, opsRenderT = 0;
const OP_SHOW_DELAY = 350; // quick operations never show the panel

function queueOp(job) {
  return new Promise((resolve) => {
    ops.push({ id: `op${++jobSeq}`, ...job, total: job.paths.length, status: 'queued', index: 0, name: '', bytesDone: 0, bytesTotal: null, resolve });
    renderOps();
    pumpOps();
  });
}
async function pumpOps() {
  if (opsRunning) return;
  const op = ops.find((o) => o.status === 'queued');
  if (!op) return;
  opsRunning = true;
  Object.assign(op, { status: 'running', started: Date.now(), paused: false });
  setTimeout(renderOps, OP_SHOW_DELAY + 20);
  renderOps();
  const res = await api.transfer({ id: op.id, sources: op.paths, destDir: op.destDir, mode: op.mode, policy: op.policy });
  Object.assign(op, { status: res.cancelled ? 'cancelled' : res.errors.length ? 'failed' : 'done', result: res, finished: Date.now() });
  opsRunning = false;
  renderOps();
  op.resolve(res);
  pumpOps();
}
function opControl(id, action) {
  const op = ops.find((o) => o.id === id);
  if (!op) return;
  if (op.status === 'queued' && action === 'cancel') {
    op.status = 'cancelled';
    op.result = { done: [], skipped: [], errors: [], cancelled: true };
    op.resolve(op.result);
  } else if (op.status === 'running') {
    api.opControl(op.id, action);
    op.paused = action === 'pause';
  }
  renderOps();
}
api.onProgress((d) => {
  const op = ops.find((o) => o.id === d.id);
  if (!op || d.finished) return;
  Object.assign(op, { index: d.index, name: d.name, bytesDone: d.bytesDone, bytesTotal: d.bytesTotal });
  if (!opsRenderT) opsRenderT = setTimeout(() => { opsRenderT = 0; renderOps(); }, 150);
});

function opRowHtml(o) {
  const moving = o.mode === 'move';
  const r = o.result;
  let label, pct, sub = '';
  if (o.status === 'queued') { label = `${moving ? 'Move' : 'Copy'} ${plural(o.total, 'item')} to ${dirLabel(o.destDir)}`; pct = 0; sub = 'Waiting…'; }
  else if (o.status === 'running') {
    label = `${moving ? 'Moving' : 'Copying'} ${o.index} of ${o.total} — ${o.name}`;
    pct = o.bytesTotal ? o.bytesDone / o.bytesTotal : (o.index - 1) / o.total;
    if (o.bytesTotal) {
      const secs = Math.max(0.5, (Date.now() - o.started) / 1000);
      const rate = o.bytesDone / secs;
      const left = rate > 0 ? (o.bytesTotal - o.bytesDone) / rate : 0;
      sub = `${fmtSize(o.bytesDone)} of ${fmtSize(o.bytesTotal)} · ${fmtSize(rate)}/s${left > 2 ? ` · ${left > 90 ? `${Math.round(left / 60)} min` : `${Math.round(left)} s`} left` : ''}`;
    } else sub = `to ${dirLabel(o.destDir)}`;
    if (o.paused) sub = `Paused · ${sub}`;
  } else {
    const n = r.done.length;
    label = o.status === 'cancelled' ? `Cancelled${n ? ` after ${plural(n, 'item')}` : ''}` : `${moving ? 'Moved' : 'Copied'} ${plural(n, 'item')} to ${dirLabel(o.destDir)}`;
    pct = 1;
    if (r.errors.length) sub = `${plural(r.errors.length, 'error')}: ${r.errors[0]}`;
  }
  const btns = o.status === 'running'
    ? `<button class="ib" data-op="${o.paused ? 'resume' : 'pause'}" title="${o.paused ? 'Resume' : 'Pause'}">${line(o.paused ? 'play' : 'pause')}</button><button class="ib" data-op="cancel" title="Cancel">${line('x')}</button>`
    : o.status === 'queued' ? `<button class="ib" data-op="cancel" title="Remove from queue">${line('x')}</button>` : '';
  return `<div class="op ${o.status}${o.paused ? ' paused' : ''}" data-id="${o.id}"><div class="op-text"><div class="op-label" title="${esc(label)}">${esc(label)}</div>${sub ? `<div class="op-sub" title="${esc(sub)}">${esc(sub)}</div>` : ''}<div class="t-progress"><i style="width:${(pct * 100).toFixed(1)}%"></i></div></div>${btns}</div>`;
}
function renderOps() {
  const el = $('#ops');
  const now = Date.now();
  const active = ops.filter((o) => o.status === 'queued' || o.status === 'running');
  const badge = $('#btn-ops .badge');
  badge.hidden = !active.length;
  badge.textContent = active.length;
  $('#btn-ops').classList.toggle('on', opsPinned);
  const slow = active.some((o) => o.status === 'queued' || now - o.started >= OP_SHOW_DELAY);
  clearTimeout(opsHideT);
  if (slow) el.dataset.seen = '1';
  if (!active.length) opsDismissed = false;
  // Keep finished operations visible briefly once the panel has been shown.
  if (!active.length && el.dataset.seen && !opsPinned) {
    opsHideT = setTimeout(() => { delete el.dataset.seen; renderOps(); }, 4000);
  }
  const show = ops.length && (opsPinned || ((slow || el.dataset.seen) && !opsDismissed));
  el.hidden = !show;
  if (show) {
    // Always a single line at the bottom of the window: just the current operation.
    const finished = ops.length - active.length;
    const main = ops.find((o) => o.status === 'running') || active[0] || ops[ops.length - 1];
    el.innerHTML = `<div class="ops-bar">${opRowHtml(main)}`
      + (active.length > 1 ? `<span class="ops-clear">${active.length - 1} more queued</span>` : '')
      + (finished ? '<button class="ops-clear" data-ops="clear">Clear finished</button>' : '')
      + `<button class="ib" data-ops="close" title="Hide">${line('x')}</button></div>`;
  }
  $('#toasts').style.bottom = show ? `${el.offsetHeight + 44}px` : '';
}
function bindOps() {
  $('#btn-ops').innerHTML += line('activity');
  $('#btn-ops').onclick = () => { opsPinned = !opsPinned; if (!ops.length && opsPinned) toast('No file operations yet'); renderOps(); };
  $('#ops').addEventListener('click', (e) => {
    const b = e.target.closest('[data-op]');
    if (b) { opControl(b.closest('[data-id]').dataset.id, b.dataset.op); return; }
    const h = e.target.closest('[data-ops]');
    if (h?.dataset.ops === 'clear') { for (let i = ops.length - 1; i >= 0; i--) if (!['queued', 'running'].includes(ops[i].status)) ops.splice(i, 1); renderOps(); }
    else if (h?.dataset.ops === 'close') { opsPinned = false; opsDismissed = ops.some((o) => o.status === 'queued' || o.status === 'running'); delete $('#ops').dataset.seen; renderOps(); }
  });
}

function modal({ title, body, items, buttons }) {
  return new Promise((resolve) => {
    const bd = document.createElement('div');
    bd.className = 'modal-backdrop';
    bd.innerHTML = `<div class="modal" role="dialog"><h3>${esc(title)}</h3>${body ? `<p>${esc(body)}</p>` : ''}
      ${items && items.length ? `<ul>${items.slice(0, 50).map((i) => `<li>${esc(i)}</li>`).join('')}${items.length > 50 ? `<li>…and ${items.length - 50} more</li>` : ''}</ul>` : ''}
      <div class="m-actions">${buttons.map((b, i) => `<button class="btn ${b.cls || ''}" data-b="${i}">${esc(b.label)}</button>`).join('')}</div></div>`;
    const close = (v) => { bd.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); }
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const p = buttons.find((b) => b.primary); close(p ? p.value : null); }
    };
    bd.addEventListener('click', (e) => {
      const b = e.target.closest('[data-b]');
      if (b) close(buttons[+b.dataset.b].value);
      else if (e.target === bd) close(null);
    });
    document.addEventListener('keydown', onKey, true);
    $('#modal-root').appendChild(bd);
    bd.querySelector('.btn.primary, .btn.danger')?.focus();
  });
}

function conflictDialog(names, mode, destDir) {
  return modal({
    title: names.length === 1 ? `“${names[0]}” already exists in ${dirLabel(destDir)}` : `${names.length} items already exist in ${dirLabel(destDir)}`,
    body: `Choose what to do with the ${mode === 'move' ? 'items you’re moving' : 'copies'}. Replaced items are sent to the Trash.`,
    items: names.length > 1 ? names : null,
    buttons: [
      { label: 'Cancel', value: null },
      { label: 'Skip', value: 'skip' },
      { label: 'Replace', value: 'replace' },
      { label: 'Keep both', value: 'keep', cls: 'primary', primary: true },
    ],
  });
}

function confirmDialog({ title, body, items, confirm, danger }) {
  return modal({
    title, body, items,
    buttons: [{ label: 'Cancel', value: false }, { label: confirm, value: true, cls: danger ? 'danger' : 'primary', primary: true }],
  });
}

// Form dialog: `html` is the body; [data-cancel] closes, [data-value] closes with
// its value, [data-submit] (or Enter) resolves with submit(root) unless that returns undefined.
function dialog({ title, html, cls = '', setup, submit }) {
  return new Promise((resolve) => {
    const bd = document.createElement('div');
    bd.className = 'modal-backdrop';
    bd.innerHTML = `<div class="modal ${cls}" role="dialog"><h3>${esc(title)}</h3>${html}</div>`;
    const root = $('.modal', bd);
    const close = (v) => { bd.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const doSubmit = async () => {
      if (!submit || root.querySelector('[data-submit]')?.disabled) return;
      const v = await submit(root);
      if (v !== undefined) close(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); }
      else if (e.key === 'Enter' && !e.target.matches('textarea, button')) { e.preventDefault(); e.stopPropagation(); doSubmit(); }
    };
    bd.addEventListener('click', (e) => {
      const v = e.target.closest('[data-value]');
      if (e.target.closest('[data-cancel]')) close(null);
      else if (v) close(v.dataset.value);
      else if (e.target.closest('[data-submit]')) doSubmit();
    });
    document.addEventListener('keydown', onKey, true);
    $('#modal-root').appendChild(bd);
    setup?.(root, close);
  });
}

function promptDialog({ title, body, value = '', password = false, confirm = 'OK' }) {
  return dialog({
    title,
    html: `${body ? `<p>${esc(body)}</p>` : ''}<input class="m-input" type="${password ? 'password' : 'text'}" spellcheck="false" value="${esc(value)}">
      <div class="m-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-submit>${esc(confirm)}</button></div>`,
    setup: (root) => { const i = $('input', root); i.focus(); i.select(); },
    submit: (root) => $('input', root).value,
  });
}
