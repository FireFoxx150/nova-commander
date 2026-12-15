'use strict';
/* Nova Commander — renderer. Toasts, progress toasts and colour tags. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Toasts, modals
 * ======================================================= */
function toast(msg, type = 'info', { action, timeout = 4500 } = {}) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span class="t-msg">${esc(msg).replace(/\n/g, '<br>')}</span>${action ? `<button class="t-act">${esc(action.label)}</button>` : ''}`;
  if (action) $('.t-act', el).onclick = () => { el.remove(); action.fn(); };
  $('#toasts').appendChild(el);
  const all = $('#toasts').children;
  while (all.length > 5) all[0].remove();
  const t = setTimeout(() => el.remove(), action ? Math.max(timeout, 7000) : timeout);
  el.addEventListener('mouseenter', () => clearTimeout(t));
  el.addEventListener('mouseleave', () => setTimeout(() => el.remove(), 2500));
  return el;
}

// Progress toast for long-running jobs (archives). Shown after a short delay so quick jobs don't flash.
const tasks = new Map();
function taskToast(id, label, onCancel) {
  const t = { el: null, pct: null };
  t.timer = setTimeout(() => {
    t.el = document.createElement('div');
    t.el.className = 'toast';
    t.el.innerHTML = `<div class="t-msg"><div class="op-label">${esc(label)}</div><div class="t-progress ${t.pct == null ? 'indeterminate' : ''}"><i style="width:${t.pct ?? 0}%"></i></div></div>${onCancel ? '<button class="t-act">Cancel</button>' : ''}`;
    if (onCancel) $('.t-act', t.el).onclick = onCancel;
    $('#toasts').appendChild(t.el);
  }, 300);
  t.set = (pct) => {
    t.pct = pct;
    if (!t.el) return;
    const bar = $('.t-progress', t.el);
    bar.classList.remove('indeterminate');
    $('i', bar).style.width = `${pct}%`;
  };
  t.close = () => { clearTimeout(t.timer); t.el?.remove(); tasks.delete(id); };
  tasks.set(id, t);
  return t;
}
api.archive.onProgress(({ id, percent }) => tasks.get(id)?.set(percent));

/* =========================================================
 * Colour tags
 * ======================================================= */
// Toggle semantics: applying the tag every selected item already has removes it.
function setTag(paths, color) {
  if (!paths.length) return;
  if (color && paths.every((p) => tagOf(p) === color)) color = 0;
  api.setTag(paths, color || null);
}
api.onTags((t) => {
  state.tags = t;
  for (const p of state.panes) { if (!p.renaming) renderPane(p); renderSearch(p); }
  renderSidebar(); // Tags section counts
  updatePreview(true);
});

