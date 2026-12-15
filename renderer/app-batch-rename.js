'use strict';
/* Nova Commander — renderer. Batch rename dialog. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Batch rename
 * ======================================================= */
function splitName(e) {
  const dot = e.name.lastIndexOf('.');
  return !e.isDir && dot > 0 ? [e.name.slice(0, dot), e.name.slice(dot + 1)] : [e.name, ''];
}
function applyCase(s, mode) {
  if (mode === 'lower') return s.toLowerCase();
  if (mode === 'upper') return s.toUpperCase();
  if (mode === 'title') return s.toLowerCase().replace(/(^|[\s_\-.([])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  return s;
}
// {name} {ext} {full} {n} {n:3} {date} {parent}, plus $1…$9 / $& from the regex match.
function expandTokens(tpl, ctx, groups) {
  return tpl.replace(/\{(name|ext|full|n|date|parent)(?::(\d+))?\}|\$(\d|&)/g, (all, tok, width, grp) => {
    if (grp !== undefined) return groups ? (grp === '&' ? groups[0] : groups[+grp] ?? '') : all;
    if (tok === 'n') return String(ctx.n).padStart(+width || 0, '0');
    return ctx[tok];
  });
}

function batchNames(items, o, existing) {
  let re = null;
  if (o.find) {
    try { re = new RegExp(o.regex ? o.find : o.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), o.matchCase ? 'g' : 'gi'); }
    catch { return { error: 'Invalid regular expression' }; }
  }
  const rows = items.map((e, i) => {
    const [base, ext] = splitName(e);
    const target = o.withExt ? e.name : base;
    const ctx = { name: base, ext, full: e.name, n: o.start + i * o.step, date: isoDay(e.mtime), parent: P.basename(P.dirname(e.path)) };
    let out;
    if (re) {
      out = target.replace(re, (...a) => {
        const named = typeof a[a.length - 1] === 'object';
        return expandTokens(o.replace, ctx, a.slice(0, a.length - (named ? 3 : 2)));
      });
    } else out = o.replace ? expandTokens(o.replace, ctx, null) : target;
    out = applyCase(out, o.case);
    return { e, newName: o.withExt || !ext ? out : `${out}.${ext}` };
  });
  // Names freed up by items that are themselves being renamed don't count as conflicts.
  const freed = new Set(rows.filter((r) => r.newName !== r.e.name).map((r) => r.e.name));
  const counts = new Map();
  for (const r of rows) counts.set(r.newName, (counts.get(r.newName) || 0) + 1);
  const enc = new TextEncoder();
  for (const r of rows) {
    if (r.newName === r.e.name) { r.status = 'same'; continue; }
    const n = r.newName;
    if (!n.trim() || n === '.' || n === '..' || n.includes('/') || n.includes('\0')) r.err = 'Invalid name';
    else if (enc.encode(n).length > 255) r.err = 'Too long';
    else if (counts.get(n) > 1) r.err = 'Duplicate';
    else if (existing.has(n) && !freed.has(n)) r.err = 'Already exists';
    r.status = r.err ? 'error' : 'ok';
  }
  return { rows };
}

const BR_KEY = 'nova-batch-rename';
async function openBatchRename(col, paths) {
  const items = paths.map((p) => col.map.get(p)).filter(Boolean);
  if (!items.length) return;
  const dir = col.path;
  const existing = new Set(col.entries.map((e) => e.name));
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(BR_KEY)) || {}; } catch { /* first use */ }
  const tokens = ['{name}', '{ext}', '{n}', '{n:3}', '{date}', '{parent}'];
  let rows = [];
  const read = (root) => {
    const v = (k) => $(`[data-k="${k}"]`, root);
    return {
      find: v('find').value, replace: v('replace').value, regex: v('regex').checked, matchCase: v('matchCase').checked,
      withExt: v('withExt').checked, case: v('case').value, start: Number(v('start').value) || 0, step: Number(v('step').value) || 1,
    };
  };
  const update = (root) => {
    const o = read(root);
    const res = batchNames(items, o, existing);
    const status = $('.br-status', root);
    const btn = $('[data-submit]', root);
    if (res.error) {
      rows = [];
      $('.br-rows', root).innerHTML = '';
      status.textContent = res.error;
      status.className = 'br-status bad';
      btn.disabled = true;
      return;
    }
    rows = res.rows;
    const shown = rows.slice(0, 1000);
    $('.br-rows', root).innerHTML = shown.map((r) => `<div class="br-row ${r.status}"><span class="old" title="${esc(r.e.name)}">${esc(r.e.name)}</span><span class="new" title="${esc(r.newName)}">${esc(r.newName)}</span><span class="why">${r.err || ''}</span></div>`).join('')
      + (rows.length > shown.length ? `<div class="br-more">…and ${rows.length - shown.length} more</div>` : '');
    const n = { ok: 0, same: 0, error: 0 };
    for (const r of rows) n[r.status]++;
    status.textContent = `${plural(n.ok, 'item')} to rename${n.same ? ` · ${n.same} unchanged` : ''}${n.error ? ` · ${plural(n.error, 'problem')}` : ''}`;
    status.className = `br-status ${n.error ? 'bad' : ''}`;
    btn.disabled = !!n.error || !n.ok;
  };
  const html = `
    <div class="br-grid">
      <label for="br-find">Find</label><input id="br-find" data-k="find" spellcheck="false" placeholder="Leave empty to rename everything with the template below" value="${esc(saved.find || '')}">
      <label for="br-rep">Replace</label><input id="br-rep" data-k="replace" spellcheck="false" placeholder="{name}" value="${esc(saved.replace || '')}">
    </div>
    <div class="br-tokens">${tokens.map((t) => `<button class="tok" data-token="${t}">${t}</button>`).join('')}<span class="br-hint">Regex groups: $1 $2 …</span></div>
    <div class="br-opts">
      <label><input type="checkbox" data-k="regex" ${saved.regex ? 'checked' : ''}> Regular expression</label>
      <label><input type="checkbox" data-k="matchCase" ${saved.matchCase ? 'checked' : ''}> Match case</label>
      <label><input type="checkbox" data-k="withExt" ${saved.withExt ? 'checked' : ''}> Include extension</label>
      <span class="br-sp"></span>
      <label>Case <select data-k="case">${[['', 'Keep'], ['lower', 'lower'], ['upper', 'UPPER'], ['title', 'Title']].map(([v, l]) => `<option value="${v}" ${saved.case === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>{n} from <input type="number" data-k="start" value="${saved.start ?? 1}"> step <input type="number" data-k="step" value="${saved.step ?? 1}"></label>
    </div>
    <div class="br-table"><div class="br-head"><span>Current name</span><span>New name</span><span></span></div><div class="br-rows"></div></div>
    <div class="br-foot"><span class="br-status"></span><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-submit>Rename</button></div>`;

  const go = await dialog({
    title: `Batch rename ${plural(items.length, 'item')}`,
    html,
    cls: 'wide',
    setup: (root) => {
      let t;
      root.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => update(root), 60); });
      root.addEventListener('change', () => update(root));
      root.addEventListener('click', (e) => {
        const tok = e.target.closest('[data-token]');
        if (!tok) return;
        const input = $('[data-k="replace"]', root);
        const s = input.selectionStart ?? input.value.length;
        input.setRangeText(tok.dataset.token, s, input.selectionEnd ?? s, 'end');
        input.focus();
        update(root);
      });
      update(root);
      const f = $('[data-k="find"]', root);
      f.focus();
      f.select();
    },
    submit: (root) => {
      const o = read(root);
      try { localStorage.setItem(BR_KEY, JSON.stringify(o)); } catch { /* storage unavailable */ }
      return rows.filter((r) => r.status === 'ok').map((r) => ({ from: r.e.path, to: (P.dirname(r.e.path) === '/' ? '/' : P.dirname(r.e.path) + '/') + r.newName }));
    },
  });
  if (!go || !go.length) return;
  const r = await api.batchRename(go);
  if (r.done.length) {
    const entry = { type: 'batchRename', pairs: r.done };
    pushUndo(entry);
    toast(`Renamed ${plural(r.done.length, 'item')}`, 'success', { action: { label: 'Undo', fn: () => undo(entry) } });
  }
  if (r.errors.length) toast(r.errors.slice(0, 4).join('\n'), 'error', { timeout: 8000 });
  await refreshDir(dir);
  // Keep the renamed items selected.
  for (const pane of state.panes) {
    const tab = tabOf(pane);
    const c = tab.columns.find((x) => x.path === dir);
    if (!c) continue;
    c.sel = new Set(r.done.map((d) => d.to).filter((p) => c.map.has(p)));
    c.cursor = c.anchor = [...c.sel][0] || null;
    renderPane(pane);
  }
}

