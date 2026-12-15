'use strict';
/* Nova Commander — renderer. Settings dialog and applying settings. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Settings
 * ======================================================= */
const BAR_BUTTONS = [['btn-settings', 'Settings'], ['btn-theme', 'Theme'], ['btn-hidden', 'Show hidden files'], ['btn-dual', 'Dual pane'], ['btn-preview', 'Preview panel'], ['btn-term', 'Terminal'], ['btn-undo', 'Undo'], ['btn-ops', 'File operations']];
function applySettings() {
  for (const [id] of BAR_BUTTONS) $(`#${id}`).hidden = S().barHidden.includes(id);
  document.body.classList.toggle('no-thumb-shadow', !S().thumbShadow);
  if (S().fontFamily) document.documentElement.style.setProperty('--font', S().fontFamily); else document.documentElement.style.removeProperty('--font');
  renderBottomTools();
  const root = document.documentElement.style;
  root.setProperty('--row-h', `${S().rowHeight}px`);
  root.setProperty('--fs', `${S().fontSize}px`);
  root.setProperty('--pcol-w', `${S().parentColWidth}px`);
  $('#panes').classList.toggle('stacked', S().layout === 'stacked');
  if (S().accent) root.setProperty('--accent', S().accent); else root.removeProperty('--accent');
  compileHidden();
  buildKeymap();
}
function settingsChanged() {
  applySettings();
  renderAll();
  saveState();
}

async function renameTab(pane, i) {
  const t = pane.tabs[i];
  const v = await promptDialog({ title: 'Tab name', body: 'Leave empty to show the folder name.', value: tabLabel(t), confirm: 'Save' });
  if (v == null) return;
  t.alias = v.trim() && v.trim() !== dirLabel(t.path) ? v.trim() : '';
  t.aliasPath = t.alias ? t.path : '';
  renderTabs(pane);
  saveState();
}

function openSettings() {
  const s = S();
  const chk = (k, label, hint = '') => `<label class="st-row"><input type="checkbox" data-set="${k}" ${s[k] ? 'checked' : ''}><span>${label}${hint ? `<small>${hint}</small>` : ''}</span></label>`;
  const opt = (k, v, label) => `<option value="${v}" ${String(s[k]) === String(v) ? 'selected' : ''}>${label}</option>`;
  const general = `
    <label class="st-field"><span>Size units</span><select data-set="sizeUnits">${opt('sizeUnits', 'binary', 'KB = 1024 bytes')}${opt('sizeUnits', 'decimal', 'kB = 1000 bytes')}${opt('sizeUnits', 'bytes', 'Exact bytes')}</select></label>
    <label class="st-field"><span>Default view</span><select data-set="defaultView">${opt('defaultView', 'details', 'Details')}${opt('defaultView', 'grid', 'Thumbnails')}${opt('defaultView', 'columns', 'Columns')}</select></label>
    <label class="st-field"><span>Text preview</span><input type="number" min="1" max="1024" data-set="previewTextKB" value="${s.previewTextKB}"><span>KB</span></label>
    <label class="st-field"><span>No thumbnails for</span><input data-set="thumbSkip" spellcheck="false" placeholder="e.g. gif, svg" value="${esc(s.thumbSkip)}"></label>
    <label class="st-field"><span>Font</span><input data-set="fontFamily" spellcheck="false" placeholder="Built-in font" value="${esc(s.fontFamily)}"></label>
    ${chk('foldersFirst', 'Keep folders above files')}
    ${chk('showExtensions', 'Show file extensions in names', 'The Ext column always shows them')}
    ${chk('confirmTrash', 'Ask before moving items to the Trash')}
    ${chk('keepTabAlias', 'Keep a renamed tab’s name when it moves to another folder')}
    ${chk('showRecent', 'Show recent folders in the sidebar')}
    <label class="st-field"><span>Remember</span><input type="number" min="5" max="200" data-set="recentMax" value="${s.recentMax}"><span>recent folders</span></label>
    <label class="st-field"><span>Date format</span><select data-set="dateFormat">${opt('dateFormat', 'iso', '2026-10-14')}${opt('dateFormat', 'dmy', '14/10/2026')}${opt('dateFormat', 'mdy', '10/14/2026')}${opt('dateFormat', 'locale', 'System format')}</select></label>
    <label class="st-field wide"><span>Also treat as hidden</span><input data-set="hiddenPatterns" spellcheck="false" placeholder="e.g. *.tmp, __pycache__, desktop.ini" value="${esc(s.hiddenPatterns)}"></label>
    ${chk('markRecent', 'Highlight files changed in the last hour')}
    ${chk('showDrives', 'Show the Drives section in the sidebar')}
    ${chk('showTree', 'Show the Folders tree in the sidebar')}
    ${chk('thumbCache', 'Cache thumbnails of large images', 'Makes thumbnail view faster the next time')}
    <h4 class="st-h">Bottom bar</h4>
    ${BAR_BUTTONS.map(([id, label]) => `<label class="st-row"><input type="checkbox" data-set="barHidden" data-value="${id}" ${s.barHidden.includes(id) ? '' : 'checked'}><span>${label}</span></label>`).join('')}
    <h4 class="st-h">Toolbar</h4>
    <p class="st-note">Commands shown as buttons at the bottom of the sidebar.</p>
    <div class="tool-list">${ACTIONS.map((a) => `<label class="st-row"><input type="checkbox" data-set="toolbar" data-value="${a.id}" ${s.toolbar.includes(a.id) ? 'checked' : ''}><span>${esc(a.label)}</span></label>`).join('')}</div>
    <h4 class="st-h">Terminal</h4>
    <label class="st-field"><span>Shell</span><input data-set="termShell" spellcheck="false" placeholder="Your login shell, e.g. /usr/bin/fish" value="${esc(s.termShell)}"></label>
    <h4 class="st-h">Cloud</h4>
    <label class="st-field"><span>Cache per account</span><input type="number" min="1" max="500" data-set="cloudCacheGB" value="${s.cloudCacheGB}"><span>GB</span></label>
    ${chk('cloudReadOnly', 'Mount cloud accounts read-only', 'Nothing can be changed or deleted in the cloud from this computer')}
    <div class="st-field"><span>Thumbnail cache</span><span class="tc-size">…</span><button class="btn" data-tc-clear>Clear</button></div>
    <h4 class="st-h">System</h4>
    <div class="st-field"><span>Default file manager</span><span class="fm-state">…</span><button class="btn" data-fm hidden>Make Nova the default</button></div>
    ${chk('keepInTray', 'Keep running in the tray when the last window closes')}
    <div class="st-field"><span>Global shortcut</span><kbd class="hk">${esc(s.globalHotkey || 'none')}</kbd><button class="btn" data-hk>Set…</button><button class="btn" data-hk-clear ${s.globalHotkey ? '' : 'disabled'}>Clear</button></div>
    <p class="st-note">The global shortcut brings Nova to the front from anywhere (press it again to hide).</p>`;
  const appearance = `
    <label class="st-field"><span>Theme</span><select data-set="theme">${THEMES.map(([, n], i) => `<option value="${i}" ${state.theme === i ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="st-field"><span>Accent colour</span><input type="color" data-set="accent" value="${s.accent || getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#f7801d'}"><button class="btn" data-accent-reset ${s.accent ? '' : 'disabled'}>Theme default</button></label>
    <label class="st-field"><span>Row height</span><select data-set="rowHeight">${opt('rowHeight', 20, 'Compact')}${opt('rowHeight', 23, 'Normal')}${opt('rowHeight', 28, 'Comfortable')}</select></label>
    <label class="st-field"><span>Text size</span><input type="range" min="12" max="16" step="0.5" data-set="fontSize" value="${s.fontSize}"><output>${s.fontSize}px</output></label>
    <label class="st-field"><span>Thumbnail size</span><input type="range" min="72" max="320" step="8" data-set="gridSize" value="${s.gridSize}"><output>${s.gridSize}px</output></label>
    <label class="st-field"><span>Pane layout</span><select data-set="layout">${opt('layout', 'side', 'Side by side')}${opt('layout', 'stacked', 'Above each other')}</select></label>
    <label class="st-field"><span>Parent column width</span><input type="range" min="130" max="340" step="10" data-set="parentColWidth" value="${s.parentColWidth}"><output>${s.parentColWidth}px</output></label>
    ${chk('expandColumns', 'Widen a parent column to fit long names while the mouse rests on it')}
    ${chk('springOpen', 'Open a folder when a drag rests on it', 'Off: dragging over a folder never opens it')}
    ${chk('moveToast', 'Show a message after moving or copying files', 'Undo is still available with Ctrl+Z')}
    ${chk('thumbShadow', 'Shadow under thumbnails', 'Turn off if thumbnail view glitches while scrolling')}
    <label class="st-field"><span>Icons</span><select data-set="iconTheme"><option value="">Nova (built-in)</option></select></label>
    <div class="st-field"><span>List columns</span><button class="btn" data-columns>Choose columns…</button></div>
    <p class="st-note">Tip: Ctrl + mouse wheel resizes thumbnails too.</p>`;
  const keyRows = () => ACTIONS.map((a) => {
    const keys = actionKeys(a);
    const custom = s.keys[a.id] !== undefined;
    return `<div class="kb-row" data-action="${a.id}"><span class="kb-label">${esc(a.label)}</span><span class="kb-keys">${keys.map((k) => `<kbd>${esc(prettyKey(k))}</kbd>`).join('') || '<em>none</em>'}</span><button class="btn kb-set">Change</button><button class="ib kb-reset" title="Reset to default" ${custom ? '' : 'disabled'}>${line('undoTab')}</button></div>`;
  }).join('');
  const keyboard = `<div class="kb-note">Click <b>Change</b>, then press the new shortcut. Backspace removes it, Esc cancels.</div><div class="kb-list">${keyRows()}</div><div class="kb-foot"><span class="kb-msg"></span><button class="btn" data-kb-reset-all>Reset all shortcuts</button></div>`;

  dialog({
    title: 'Settings',
    cls: 'wide settings',
    html: `<div class="st-tabs"><button class="on" data-st="general">General</button><button data-st="appearance">Appearance</button><button data-st="keyboard">Keyboard</button></div>
      <div class="st-page" data-page="general">${general}</div>
      <div class="st-page" data-page="appearance" hidden>${appearance}</div>
      <div class="st-page" data-page="keyboard" hidden>${keyboard}</div>
      <div class="m-actions"><button class="btn primary" data-cancel>Done</button></div>`,
    setup: (root) => {
      const msg = (t) => { $('.kb-msg', root).textContent = t; };
      // Things that need the main process: default file manager, cache size, icon themes.
      const showFM = (r) => { $('.fm-state', root).textContent = r.isNova ? 'Nova Commander' : (r.current || 'not set').replace(/\.desktop$/, ''); $('[data-fm]', root).hidden = r.isNova; };
      api.defaultFM().then(showFM);
      const showTC = (r) => { $('.tc-size', root).textContent = `${plural(r.count, 'image')} · ${fmtSize(r.size)}`; };
      api.thumbStats(false).then(showTC);
      api.iconThemes().then((themes) => {
        const sel = $('[data-set="iconTheme"]', root);
        sel.insertAdjacentHTML('beforeend', themes.map((t) => `<option value="${esc(t.id)}" ${s.iconTheme === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join(''));
      });
      root.addEventListener('click', async (e) => {
        if (e.target.closest('[data-fm]')) { showFM(await api.defaultFM(true)); return; }
        if (e.target.closest('[data-tc-clear]')) { showTC(await api.thumbStats(true)); return; }
        if (e.target.closest('[data-columns]')) { chooseColumns(); return; }
        if (e.target.closest('[data-hk-clear]')) { s.globalHotkey = ''; settingsChanged(); applyBackground(); $('.hk', root).textContent = 'none'; e.target.closest('[data-hk-clear]').disabled = true; return; }
        if (e.target.closest('[data-hk]')) {
          // Capture a key combination for the system-wide shortcut (needs a modifier).
          $('.hk', root).textContent = 'Press keys…';
          const onKey = async (ev) => {
            ev.preventDefault();
            ev.stopImmediatePropagation();
            const combo = comboOf(ev);
            if (!combo) return;
            window.removeEventListener('keydown', onKey, true);
            if (combo === 'Escape' || !/^(Ctrl|Alt|Shift)\+/.test(combo) || /^Shift\+[^+]+$/.test(combo)) { $('.hk', root).textContent = s.globalHotkey || 'none'; if (combo !== 'Escape') toast('Use Ctrl or Alt (plus a key) for a global shortcut'); return; }
            const accel = combo.replace(/^Ctrl\b/, 'Control');
            const prev = s.globalHotkey;
            s.globalHotkey = accel;
            const r = await applyBackground();
            if (!r.ok) s.globalHotkey = prev;
            settingsChanged();
            $('.hk', root).textContent = s.globalHotkey || 'none';
            $('[data-hk-clear]', root).disabled = !s.globalHotkey;
          };
          window.addEventListener('keydown', onKey, true);
          return;
        }
        const tabBtn = e.target.closest('[data-st]');
        if (tabBtn) {
          root.querySelectorAll('[data-st]').forEach((b) => b.classList.toggle('on', b === tabBtn));
          root.querySelectorAll('[data-page]').forEach((p) => { p.hidden = p.dataset.page !== tabBtn.dataset.st; });
          return;
        }
        if (e.target.closest('[data-accent-reset]')) {
          s.accent = '';
          settingsChanged();
          e.target.closest('[data-accent-reset]').disabled = true;
          $('[data-set="accent"]', root).value = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
          return;
        }
        if (e.target.closest('[data-kb-reset-all]')) { s.keys = {}; settingsChanged(); $('.kb-list', root).innerHTML = keyRows(); msg('All shortcuts are back to their defaults.'); return; }
        const row = e.target.closest('[data-action]');
        if (!row) return;
        const a = ACTIONS.find((x) => x.id === row.dataset.action);
        if (e.target.closest('.kb-reset')) { delete s.keys[a.id]; settingsChanged(); $('.kb-list', root).innerHTML = keyRows(); msg(''); return; }
        if (!e.target.closest('.kb-set')) return;
        // Capture the next key press (window capture runs before the dialog's own handler).
        row.classList.add('capturing');
        $('.kb-keys', row).innerHTML = '<em>Press a shortcut…</em>';
        const onKey = (ev) => {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          const combo = comboOf(ev);
          if (!combo) return;
          window.removeEventListener('keydown', onKey, true);
          if (combo === 'Escape') { msg(''); }
          else if (combo === 'Backspace') { s.keys[a.id] = []; msg(`${a.label} has no shortcut now.`); }
          else {
            const clash = ACTIONS.find((x) => x !== a && actionKeys(x).includes(combo));
            if (clash) s.keys[clash.id] = actionKeys(clash).filter((k) => k !== combo);
            s.keys[a.id] = [combo];
            msg(clash ? `${prettyKey(combo)} was moved from “${clash.label}”.` : '');
          }
          settingsChanged();
          $('.kb-list', root).innerHTML = keyRows();
        };
        window.addEventListener('keydown', onKey, true);
      });
      root.addEventListener('input', (e) => {
        const el = e.target.closest('[data-set]');
        if (!el) return;
        const k = el.dataset.set;
        if (k === 'theme') { setTheme(+el.value); if (!s.accent) $('[data-set="accent"]', root).value = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(); return; }
        if (k === 'toolbar') { const id = el.dataset.value; s.toolbar = s.toolbar.filter((x) => x !== id).concat(el.checked ? [id] : []); settingsChanged(); return; }
        if (k === 'barHidden') { const id = el.dataset.value; s.barHidden = s.barHidden.filter((x) => x !== id).concat(el.checked ? [] : [id]); settingsChanged(); return; }
        if (el.type === 'checkbox') s[k] = el.checked;
        else if (el.type === 'number' || el.type === 'range' || k === 'rowHeight' || k === 'parentColWidth') s[k] = Number(el.value) || DEFAULT_SETTINGS[k];
        else s[k] = el.value;
        if (k === 'accent') $('[data-accent-reset]', root).disabled = false;
        if (k === 'recentMax') state.recent = state.recent.slice(0, s.recentMax);
        if (k === 'gridSize') for (const p of state.panes) p.gridSize = undefined; // slider sets both panes
        const out = el.parentElement.querySelector('output');
        if (out) out.textContent = `${el.value}px`;
        settingsChanged();
        if (k === 'keepInTray') applyBackground();
        if (k === 'iconTheme') applyIconPack();
        if (k === 'layout') applySplit();
      });
    },
  });
}

