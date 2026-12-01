/* File Automator, moved out of tools.js. Loaded after app.js and tools.js. */
'use strict';

/* =========================================================
 * File Automator: rules applied to the files of a folder
 * ======================================================= */
const RULE_ACTIONS = [['move', 'Move to folder'], ['copy', 'Copy to folder'], ['tag', 'Colour tag'], ['rename', 'Rename to'], ['trash', 'Move to Trash']];
const globRe = (list) => {
  const parts = list.split(',').map((x) => x.trim()).filter(Boolean);
  return parts.length ? new RegExp(`^(?:${parts.map((g) => g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')).join('|')})$`, 'i') : null;
};
// First matching rule wins for each file.
function automatorPlan(entries, rules) {
  const plan = [];
  const compiled = rules.filter((r) => r.on !== false).map((r) => ({ r, re: globRe(r.match || '') }));
  const now = Date.now();
  entries.forEach((e) => {
    if (e.isDir) return;
    const hit = compiled.find(({ r, re }) => re && re.test(e.name) && (!r.days || now - e.mtime >= +r.days * 86400e3));
    if (hit) plan.push({ e, r: hit.r });
  });
  return plan;
}
function ruleTarget(r, e, i) {
  if (r.action === 'rename') {
    const [base, ext] = splitName(e);
    const name = expandTokens(r.target || '{name}', { name: base, ext, full: e.name, n: i + 1, date: isoDay(e.mtime), parent: P.basename(P.dirname(e.path)) }, null);
    return ext && !name.includes('.') ? `${name}.${ext}` : name;
  }
  if (r.action === 'tag') return TAGS[+r.target || 1]?.[0] || 'Red';
  return r.target || '';
}
async function fileAutomator(dir, entries) {
  const rulesHtml = () => state.rules.map((r, i) => `<div class="fa-rule" data-i="${i}">
      <input type="checkbox" data-f="on" ${r.on === false ? '' : 'checked'} title="Rule on/off">
      <input data-f="match" value="${esc(r.match || '')}" placeholder="*.jpg, *.png" spellcheck="false">
      <input data-f="days" type="number" min="0" value="${esc(r.days || '')}" placeholder="any age" title="Only files older than this many days">
      <select data-f="action">${RULE_ACTIONS.map(([v, l]) => `<option value="${v}" ${r.action === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      ${r.action === 'tag' ? `<select data-f="target">${TAGS.slice(1).map(([n], j) => `<option value="${j + 1}" ${+r.target === j + 1 ? 'selected' : ''}>${n}</option>`).join('')}</select>`
        : r.action === 'trash' ? '<span></span>'
        : `<input data-f="target" value="${esc(r.target || '')}" placeholder="${r.action === 'rename' ? '{date} {name}' : 'Images (inside this folder) or /full/path'}" spellcheck="false">`}
      <button class="ib" data-del title="Delete rule">${line('x')}</button></div>`).join('') || '<div class="br-more">No rules yet — add one below.</div>';
  const planHtml = () => {
    const plan = automatorPlan(entries, state.rules);
    if (!plan.length) return '<div class="br-more">No files in this folder match the rules.</div>';
    return plan.slice(0, 500).map(({ e, r }, i) => `<div class="br-row ok"><span class="old">${esc(e.name)}</span><span class="new">${esc(RULE_ACTIONS.find(([v]) => v === r.action)[1])} ${esc(ruleTarget(r, e, i))}</span><span></span></div>`).join('');
  };
  const go = await dialog({
    title: `File Automator — ${dirLabel(dir)}`,
    cls: 'wide',
    html: `<p>Rules run top to bottom on the files of this folder; the first match decides. Patterns use * and ?.</p>
      <div class="fa-head"><span></span><span>Files</span><span>Older than (days)</span><span>Action</span><span>Target</span><span></span></div>
      <div class="fa-rules"></div>
      <div class="fa-add"><button class="btn" data-add>Add rule</button></div>
      <div class="br-table"><div class="br-head"><span>File</span><span>Will be</span><span></span></div><div class="br-rows fa-plan"></div></div>
      <div class="m-actions"><button class="btn" data-cancel>Close</button><button class="btn primary" data-submit>Run rules</button></div>`,
    setup: (root) => {
      const redraw = (rules = true) => {
        if (rules) $('.fa-rules', root).innerHTML = rulesHtml();
        $('.fa-plan', root).innerHTML = planHtml();
        saveState();
      };
      root.addEventListener('click', (e) => {
        if (e.target.closest('[data-add]')) { state.rules.push({ match: '*.jpg', action: 'move', target: 'Images', on: true }); redraw(); return; }
        const del = e.target.closest('[data-del]');
        if (del) { state.rules.splice(+del.closest('[data-i]').dataset.i, 1); redraw(); }
      });
      const edit = (e) => {
        const el = e.target.closest('[data-f]');
        if (!el) return;
        const r = state.rules[+el.closest('[data-i]').dataset.i];
        r[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value;
        if (el.dataset.f === 'action') { r.target = r.action === 'tag' ? '1' : ''; redraw(); } else redraw(false);
      };
      root.addEventListener('input', edit);
      root.addEventListener('change', edit);
      redraw();
    },
    submit: () => true,
  });
  if (!go) return;
  await runAutomator(dir, automatorPlan(entries, state.rules));
}
async function runAutomator(dir, plan) {
  if (!plan.length) { toast('Nothing to do'); return; }
  // Group the plan into one operation per action + target.
  const groups = new Map();
  plan.forEach(({ e, r }, i) => {
    const key = r.action === 'rename' ? 'rename' : `${r.action}\0${r.target || ''}`;
    if (!groups.has(key)) groups.set(key, { r, items: [] });
    groups.get(key).items.push({ e, i });
  });
  for (const { r, items } of groups.values()) {
    const paths = items.map(({ e }) => e.path);
    if (r.action === 'move' || r.action === 'copy') {
      let target = (r.target || '').trim();
      if (!target) continue;
      target = target.startsWith('/') || target.startsWith('~') ? P.expand(target) : `${dir === '/' ? '' : dir}/${target}`;
      const st = await api.stat(target);
      if (!st.ok) {
        if (P.dirname(target) === dir) { const m = await api.mkdir(dir, P.basename(target)); if (!m.ok) { toast(m.error, 'error'); continue; } target = m.path; }
        else { toast(`${P.display(target)} doesn’t exist`, 'error'); continue; }
      }
      await transfer(paths, target, r.action);
    } else if (r.action === 'tag') await api.setTag(paths, +r.target || 1);
    else if (r.action === 'trash') await trashPaths(paths);
    else if (r.action === 'rename') {
      const pairs = items.map(({ e, i }) => ({ from: e.path, to: `${dir === '/' ? '' : dir}/${ruleTarget(r, e, i)}` })).filter((x) => x.from !== x.to);
      const res = await api.batchRename(pairs);
      if (res.done.length) pushUndo({ type: 'batchRename', pairs: res.done });
      if (res.errors.length) toast(res.errors.slice(0, 3).join('\n'), 'error', { timeout: 8000 });
    }
  }
  toast(`File Automator handled ${plural(plan.length, 'file')}`, 'success');
  await refreshDir(dir);
}
