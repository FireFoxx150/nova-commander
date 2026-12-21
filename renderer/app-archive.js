'use strict';
/* Nova Commander — renderer. Archive extract, compress and the format dialog. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Archives
 * ======================================================= */
// tar.lz / tar.lzo / tlz are tar files and go through tar (lzip, lzop); bare .lz and .lzo are not listed, since 7-Zip can't read them.
const ARCHIVE_RE = /\.(zip|zipx|7z|rar|jar|apk|arj|iso|cab|deb|rpm|cpio|wim|gz|bz2|xz|zst|lzma|tar|tar\.lz|tar\.lzo|tar\.lz4|tlz|tgz|tbz2?|txz|tzst)$/i;
const isArchive = (e) => !!e && !e.isDir && ARCHIVE_RE.test(e.name);
function archiveBase(name) {
  const m = name.match(/\.tar\.\w+$/i) || name.match(/\.[^.]+$/);
  return m && m.index > 0 ? name.slice(0, m.index) : name;
}
function archiveName(paths, dir) {
  if (paths.length !== 1) return dirLabel(dir);
  const name = P.basename(paths[0]);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}
function locate(p) {
  const pane = activePane();
  navigate(pane, tabOf(pane), P.dirname(p), { select: p, openSelected: false });
}

async function extractArchives(paths, destDir, mode, entries = null) {
  for (const p of paths) {
    let password = null;
    for (;;) {
      const id = `x${++jobSeq}`;
      const task = taskToast(id, `Extracting “${P.basename(p)}”…`, () => api.archive.cancel(id));
      const r = await api.archive.extract({ id, archive: p, destDir, mode, password, entries });
      task.close();
      if (r.ok) {
        toast(`Extracted “${P.basename(p)}” to “${P.basename(r.path)}”`, 'success', { action: { label: 'Show', fn: () => locate(r.path) } });
        if (r.warning) toast(`Some files had problems: ${r.warning}`, 'error', { timeout: 8000 });
        break;
      }
      if (r.cancelled) { toast('Extraction cancelled'); await refreshDir(destDir); return; }
      if (r.needPassword) {
        password = await promptDialog({ title: `Password for “${P.basename(p)}”`, body: r.error, password: true, confirm: 'Extract' });
        if (password == null) break;
        continue;
      }
      toast(`Couldn't extract “${P.basename(p)}” — ${r.error}`, 'error', { timeout: 8000 });
      break;
    }
  }
  await refreshDir(destDir);
}

// Checks each archive without extracting it, and reports OK or the first error. Asks for a password when one is needed.
async function testArchives(paths) {
  for (const p of paths) {
    let password = null;
    for (;;) {
      const id = `t${++jobSeq}`;
      const task = taskToast(id, `Testing “${P.basename(p)}”…`, () => api.archive.cancel(id));
      const r = await api.archive.test({ id, archive: p, password });
      task.close();
      if (r.ok) { toast(`“${P.basename(p)}” is OK`, 'success'); break; }
      if (r.cancelled) { toast('Test cancelled'); break; }
      if (r.needPassword) {
        password = await promptDialog({ title: `Password for “${P.basename(p)}”`, body: r.error, password: true, confirm: 'Test' });
        if (password == null) break;
        continue;
      }
      toast(`“${P.basename(p)}” is damaged — ${r.error}`, 'error', { timeout: 8000 });
      break;
    }
  }
}

const FORMATS = [['zip', '.zip'], ['7z', '.7z'], ['tar.gz', '.tar.gz'], ['tar.xz', '.tar.xz'], ['tar.zst', '.tar.zst'], ['tar', '.tar']];
const FMT_KEY = 'nova-compress-format';

function compressDialog(base, count) {
  let fmt = 'zip';
  try { fmt = localStorage.getItem(FMT_KEY) || 'zip'; } catch { /* default */ }
  if (!FORMATS.some(([f]) => f === fmt)) fmt = 'zip';
  return dialog({
    title: `Compress ${plural(count, 'item')}`,
    html: `
      <div class="cz-grid">
        <label>Name</label><div class="cz-name"><input data-k="name" spellcheck="false" value="${esc(base)}"><span class="cz-ext"></span></div>
        <label>Format</label><select data-k="format">${FORMATS.map(([f, e]) => `<option value="${f}" ${f === fmt ? 'selected' : ''}>${e.slice(1)}</option>`).join('')}</select>
        <label>Password</label><input data-k="password" type="password" placeholder="Optional — zip and 7z only">
      </div>
      <div class="m-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-submit>Compress</button></div>`,
    setup: (root) => {
      const sync = () => {
        const f = $('[data-k="format"]', root).value;
        $('.cz-ext', root).textContent = FORMATS.find(([x]) => x === f)[1];
        const pw = $('[data-k="password"]', root);
        pw.disabled = !(f === 'zip' || f === '7z');
        if (pw.disabled) pw.value = '';
        $('[data-submit]', root).disabled = !$('[data-k="name"]', root).value.trim();
      };
      root.addEventListener('input', sync);
      root.addEventListener('change', sync);
      sync();
      const n = $('[data-k="name"]', root);
      n.focus();
      n.select();
    },
    submit: (root) => {
      const format = $('[data-k="format"]', root).value;
      try { localStorage.setItem(FMT_KEY, format); } catch { /* storage unavailable */ }
      return { name: $('[data-k="name"]', root).value.trim(), format, password: $('[data-k="password"]', root).value || null };
    },
  });
}

async function compress(paths, destDir, quick) {
  if (!paths.length) return;
  const base = archiveName(paths, destDir);
  const opts = quick ? { name: base, format: 'zip', password: null } : await compressDialog(base, paths.length);
  if (!opts) return;
  const id = `c${++jobSeq}`;
  const what = paths.length === 1 ? `“${P.basename(paths[0])}”` : plural(paths.length, 'item');
  const task = taskToast(id, `Compressing ${what}…`, () => api.archive.cancel(id));
  const r = await api.archive.compress({ id, sources: paths, destDir, ...opts });
  task.close();
  if (r.ok) {
    pushUndo({ type: 'create', pairs: [{ to: r.path }] });
    toast(`Created “${P.basename(r.path)}”`, 'success', { action: { label: 'Show', fn: () => locate(r.path) } });
  } else if (r.cancelled) toast('Compression cancelled');
  else toast(`Couldn't compress — ${r.error}`, 'error', { timeout: 8000 });
  await refreshDir(destDir);
}

