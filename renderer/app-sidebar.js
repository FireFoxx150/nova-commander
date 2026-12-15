'use strict';
/* Nova Commander — renderer. Sidebar, drives, favorites, recent folders and the drop list. Moved out of app.js. Loaded after the previous app-*.js file; uses the globals of app.js. */
/* =========================================================
 * Sidebar
 * ======================================================= */
// Sidebar section with a collapsible header (click the title to fold it).
function sbSection(id, title, body, { head = '', attrs = '' } = {}) {
  const folded = !!state.collapsed[id];
  return `<div class="sb-sec${folded ? ' folded' : ''}" ${attrs}><div class="sb-head"${attrs.includes('data-group=') ? ` data-group-head="${attrs.match(/data-group="(\d+)"/)[1]}"` : ''}><span class="t" data-collapse="${esc(id)}" title="Click to ${folded ? 'expand' : 'collapse'}"><i class="fold">${line('chevron')}</i>${esc(title)}</span>${head}</div>${folded ? '' : body}</div>`;
}
function renderSidebar() {
  const box = $('#sb-boxes');
  let html = '';
  if (S().showDrives) {
    let body = '';
    for (const d of state.drives) {
      if (d.unmounted) {
        body += `<div class="sb-drive is-unmounted" data-mount-dev="${esc(d.dev)}" title="${esc(d.dev)} — click to mount">
        <span class="d-icon">${line('drive')}</span>
        <span class="d-name">${esc(d.name)}</span>
        <span class="d-free">Not mounted</span>
      </div>`;
        continue;
      }
      const used = d.total ? (d.total - d.free) / d.total : 0;
      body += `<div class="sb-drive" data-nav="${esc(d.path)}" data-drop="${esc(d.path)}" title="${esc(d.path)}">
        <span class="d-icon">${line(d.removable ? 'usb' : 'drive')}</span>
        <span class="d-name">${esc(d.name)}</span>
        ${d.total ? `<span class="d-free">${fmtGB(d.free)} / ${fmtGB(d.total, true)}</span><span class="d-bar"><i class="${used > 0.9 ? 'full' : ''}" style="width:${(used * 100).toFixed(1)}%"></i></span>` : ''}
      </div>`;
    }
    html += sbSection('drives', 'Drives', body);
  }
  let places = '';
  for (const p of state.places) {
    const drop = p.id === 'trash' ? 'trash:' : p.path;
    const icon = p.id === 'trash' ? `<span class="si-icon">${line('trash')}</span>`
      : `<span class="si-icon folder">${iconFor({ name: p.name, isDir: true }, { special: p.id === 'home' ? null : p.id })}</span>`;
    places += `<div class="sb-item" data-nav="${esc(p.path)}" data-drop="${esc(drop)}" title="${esc(p.path)}">${icon}<span class="si-name">${esc(p.name)}</span></div>`;
  }
  html += sbSection('places', state.user, places);
  if (S().showTree) { ensureTree(HOME); html += sbSection('folders', 'Folders', treeHtml(HOME) || '<div class="sb-empty">No folders</div>'); }
  state.favGroups.forEach((g, gi) => {
    let body = g.items.length ? '' : `<div class="sb-empty">Drop folders here or press +</div>`;
    g.items.forEach((f, ii) => {
      body += `<div class="sb-item" draggable="true" data-nav="${esc(f.path)}" data-drop="${esc(f.path)}" data-fav="${gi}:${ii}" title="${esc(f.path)}"><span class="si-icon folder">${iconFor({ name: P.basename(f.path), path: f.path, isDir: true })}</span><span class="si-name">${esc(f.alias || dirLabel(f.path))}</span></div>`;
    });
    html += sbSection(`fav:${g.name}`, g.name, body, { head: `<button class="ib" data-fav-add="${gi}" title="Add current folder to ${esc(g.name)}">${line('plus')}</button>`, attrs: `data-drop="fav:${gi}" data-group="${gi}"` });
  });
  // Saved searches (app-search.js): clicking one runs its search again in the active pane.
  if (state.savedSearches.length) {
    const body = state.savedSearches.map((sv, i) => `<div class="sb-item" data-saved-search="${i}" title="${esc(sv.query)} in ${esc(P.display(sv.root))}"><span class="si-icon">${line('search')}</span><span class="si-name">${esc(sv.name)}</span></div>`).join('');
    html += sbSection('saved-searches', 'Saved searches', body);
  }
  // Colour tags in use, with counts; clicking one lists everything with that tag.
  const counts = {};
  for (const t of Object.values(state.tags)) counts[t] = (counts[t] || 0) + 1;
  if (Object.keys(counts).length) {
    let body = '';
    for (let i = 1; i < TAGS.length; i++) if (counts[i]) body += `<div class="sb-item" data-tagged="${i}" title="Show everything tagged ${TAGS[i][0]}"><span class="si-icon"><i class="tag-dot" style="--tag:${TAGS[i][1]}"></i></span><span class="si-name">${TAGS[i][0]}</span><span class="si-count">${counts[i]}</span></div>`;
    html += sbSection('tags', 'Tags', body);
  }
  // GVfs mounts: network shares and phones (MTP).
  let net = '';
  for (const m of state.netMounts || []) {
    net += `<div class="sb-item" data-nav="${esc(m.path)}" data-drop="${esc(m.path)}" data-mount="${esc(m.path)}" title="${esc(m.path)}"><span class="si-icon">${line(m.kind === 'phone' ? 'phone' : 'network')}</span><span class="si-name">${esc(m.label)}</span><button class="ib si-eject" data-unmount="${esc(m.path)}" title="Unmount">${line('eject')}</button></div>`;
  }
  net += `<div class="sb-item sb-action" data-connect><span class="si-icon">${line('plus')}</span><span class="si-name">Connect to server…</span></div>`;
  html += sbSection('network', 'Network & devices', net);
  // Cloud accounts (rclone), each mounted as a folder under ~/Cloud.
  const cs = state.cloud;
  let cloud = '';
  if (cs && cs.flatpak) cloud = `<div class="sb-empty">Cloud accounts need the .deb version of Nova Commander. The Flatpak can’t mount them.</div>`;
  else if (cs && cs.installed === false) cloud = `<div class="sb-empty">Install rclone to add cloud accounts:<br><code>sudo apt install rclone fuse3</code></div>`;
  else if (cs && cs.error) cloud = `<div class="sb-empty">${esc(cs.error)}</div>`;
  else for (const a of cs?.accounts || []) {
    const st = a.mounted ? 'mounted' : a.mounting ? 'connecting…' : 'not mounted';
    cloud += `<div class="sb-item" data-cloud="${esc(a.name)}" data-mounted="${a.mounted ? 1 : 0}" title="${esc(a.mountpoint)}"><span class="si-icon">${line('cloud')}</span><span class="si-name">${esc(a.name)}</span><span class="sb-st">${st}</span></div>`;
  }
  if (!cs?.flatpak) cloud += `<div class="sb-item sb-action" data-cloud-add><span class="si-icon">${line('plus')}</span><span class="si-name">Add cloud account…</span></div>`;
  html += sbSection('cloud', 'Cloud', cloud, { head: `<button class="ib" data-cloud-refresh title="Refresh">${line('refresh')}</button>` });
  // MEGA accounts (rclone remotes of type mega) get an upload row in their own section.
  if (cs?.installed && !cs.flatpak) {
    const megas = (cs.accounts || []).filter((a) => a.type === 'mega');
    let mega = megas.map((a) => `<div class="sb-item sb-action" data-mega-upload="${esc(a.name)}" title="Copy files from this computer into ${esc(a.name)}"><span class="si-icon">${line('upload')}</span><span class="si-name">Upload to ${esc(a.name)}…</span></div>`).join('');
    if (!megas.length) mega = `<div class="sb-empty">No MEGA account yet</div>`;
    mega += `<div class="sb-item sb-action" data-cloud-add><span class="si-icon">${line('plus')}</span><span class="si-name">Add MEGA account…</span></div>`;
    html += sbSection('mega', 'MEGA', mega);
  }
  if (S().showRecent && state.recent.length) {
    let body = '';
    for (const p of state.recent.slice(0, 8)) {
      body += `<div class="sb-item" data-nav="${esc(p)}" data-drop="${esc(p)}" data-recent="${esc(p)}" title="${esc(p)}"><span class="si-icon">${line('clock')}</span><span class="si-name">${esc(dirLabel(p))}</span></div>`;
    }
    html += sbSection('recent', 'Recent', body, { head: `<button class="ib" data-recent-clear title="Clear recent folders">${line('x')}</button>` });
  }
  box.innerHTML = html;
  renderDropList();
  renderSidebarCurrent();
}
function fmtGB(n, unit) {
  const g = n / 1024 ** 3;
  const t = g >= 1000 ? `${(g / 1024).toFixed(g >= 10240 ? 0 : 1)}` : g >= 10 ? `${Math.round(g)}` : g.toFixed(1);
  return unit ? `${t} ${g >= 1000 ? 'TB' : 'GB'}` : t;
}
function renderSidebarCurrent() {
  if (!state.panes.length) return;
  const cur = currentDir(tabOf(activePane()));
  document.querySelectorAll('#sidebar [data-nav]').forEach((el) => el.classList.toggle('is-current', el.dataset.nav === cur));
}
async function mountDrive(dev) {
  try {
    const mp = await api.mountDrive(dev);
    await loadPlaces();
    const pane = activePane();
    navigate(pane, tabOf(pane), mp);
  } catch (err) {
    toast(`Couldn't mount ${dev}: ${err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, 'error');
  }
}
const errText = (err) => err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
// Menu entries for a drive: mount or unmount it, and whether it opens at startup. `d` is an entry from state.drives.
function driveItems(d) {
  const items = [];
  if (d.unmounted) items.push({ label: 'Mount', icon: 'drive', act: () => mountDrive(d.dev) });
  else if (/^\/(media|mnt|run\/media)\//.test(d.path)) {
    items.push({ label: 'Unmount', icon: 'eject', act: () => ejectDrive(d, false) });
    items.push({ label: 'Safely remove', icon: 'eject', act: () => ejectDrive(d, true) });
  }
  if (d.uuid) {
    const on = state.autoMountDrives.includes(d.uuid);
    items.push({ label: on ? 'Stop mounting at startup' : 'Mount at startup', icon: 'drive', act: () => toggleAutoMount(d) });
  }
  return items;
}
async function ejectDrive(d, powerOff) {
  const ok = await confirmDialog({
    title: powerOff ? `Safely remove “${d.name}”?` : `Unmount “${d.name}”?`,
    body: powerOff ? 'Unmounts the drive and powers it off so it can be unplugged. Anything still copying to or from it will fail.' : 'Unmounts the drive. Anything still copying to or from it will fail.',
    confirm: powerOff ? 'Safely remove' : 'Unmount',
  });
  if (!ok) return;
  // Move any tab inside the drive back to Home first, or the unmount fails as busy.
  for (const pane of state.panes) {
    for (const tab of pane.tabs) {
      const dir = currentDir(tab);
      if (dir === d.path || dir.startsWith(d.path + '/')) await navigate(pane, tab, HOME, { push: false });
    }
  }
  try {
    await api.unmountDrive(d.path, { powerOff });
    toast(powerOff ? `“${d.name}” is safe to unplug` : `Unmounted “${d.name}”`);
  } catch (err) {
    toast(`Couldn't ${powerOff ? 'remove' : 'unmount'} “${d.name}”: ${errText(err)}`, 'error');
  }
  await loadPlaces();
}
function toggleAutoMount(d) {
  const on = state.autoMountDrives.includes(d.uuid);
  state.autoMountDrives = on ? state.autoMountDrives.filter((u) => u !== d.uuid) : [...state.autoMountDrives, d.uuid];
  saveState();
  toast(on ? `“${d.name}” won’t mount at startup` : `“${d.name}” will mount at startup`);
}
// At startup, mount the drives the user chose to open automatically, if they are plugged in and not mounted yet.
async function autoMountDrives() {
  const failed = [];
  let tried = false;
  for (const uuid of state.autoMountDrives) {
    const d = state.drives.find((x) => x.unmounted && x.uuid === uuid);
    if (!d) continue;
    tried = true;
    try { await api.mountDrive(d.dev); } catch (err) { failed.push(d.name); }
  }
  if (failed.length) toast(`Couldn't mount at startup: ${failed.join(', ')}`, 'error');
  if (tried) await loadPlaces();
}
async function loadPlaces() {
  const r = await api.places();
  state.places = r.places;
  state.drives = r.drives;
  state.user = r.user || state.user;
  state.netMounts = await api.net.mounts();
  renderSidebar();
}
function sidebarChanged() { renderSidebar(); saveState(); }

/* Favorites: named groups of { path, alias } shown as sidebar sections. */
function addFavorites(paths, gi = 0) {
  const g = state.favGroups[gi] || state.favGroups[0];
  let n = 0;
  for (const p of paths) if (!g.items.some((f) => f.path === p)) { g.items.push({ path: p }); n++; }
  if (n) { sidebarChanged(); toast(`Added ${n === 1 ? `“${dirLabel(paths[0])}”` : plural(n, 'folder')} to ${g.name}`); }
}
const favAt = (key) => { const [gi, ii] = key.split(':').map(Number); return { gi, ii, g: state.favGroups[gi], f: state.favGroups[gi]?.items[ii] }; };
function removeFavorite(key) {
  const { g, ii } = favAt(key);
  g.items.splice(ii, 1);
  sidebarChanged();
}
async function renameFavorite(key) {
  const { f } = favAt(key);
  const v = await promptDialog({ title: 'Favorite name', body: `Shown in the sidebar for ${P.display(f.path)}. Leave empty to use the folder name.`, value: f.alias || dirLabel(f.path), confirm: 'Save' });
  if (v == null) return;
  f.alias = v.trim() && v.trim() !== dirLabel(f.path) ? v.trim() : undefined;
  sidebarChanged();
}
// Move a favorite to position `ii` of group `gi` (end of the group when ii is null).
function moveFavorite(key, gi, ii = null) {
  const from = favAt(key);
  const [item] = from.g.items.splice(from.ii, 1);
  const to = state.favGroups[gi];
  if (ii == null) ii = to.items.length;
  else if (gi === from.gi && from.ii < ii) ii--;
  to.items.splice(ii, 0, item);
  sidebarChanged();
}
async function newFavGroup() {
  const name = await promptDialog({ title: 'New favorites group', value: 'New group', confirm: 'Create' });
  if (!name?.trim()) return;
  state.favGroups.push({ name: name.trim(), items: [] });
  sidebarChanged();
}
async function renameFavGroup(gi) {
  const g = state.favGroups[gi];
  const name = await promptDialog({ title: 'Rename group', value: g.name, confirm: 'Rename' });
  if (!name?.trim()) return;
  g.name = name.trim();
  sidebarChanged();
}
async function deleteFavGroup(gi) {
  const g = state.favGroups[gi];
  if (g.items.length && !(await confirmDialog({ title: `Delete the group “${g.name}”?`, body: `Its ${plural(g.items.length, 'favorite')} will be removed from the sidebar. The folders themselves are not touched.`, confirm: 'Delete group', danger: true }))) return;
  state.favGroups.splice(gi, 1);
  if (!state.favGroups.length) state.favGroups.push({ name: 'Favorites', items: [] });
  sidebarChanged();
}
function moveFavGroup(gi, delta) {
  const to = gi + delta;
  if (to < 0 || to >= state.favGroups.length) return;
  const [g] = state.favGroups.splice(gi, 1);
  state.favGroups.splice(to, 0, g);
  sidebarChanged();
}

/* Recently visited folders. */
function addRecent(p) {
  if (state.recent[0] === p) return;
  state.recent = [p, ...state.recent.filter((x) => x !== p)].slice(0, S().recentMax);
  if (S().showRecent) renderSidebar();
}

/* Drop List: a shelf for collecting items from many folders, then copying or moving them in one go. */
function renderDropList() {
  const el = $('#droplist');
  const n = state.dropList.length;
  el.classList.toggle('has-items', n > 0);
  el.innerHTML = `<div class="dl-head"><span class="dl-title" ${n ? 'draggable="true" data-dl-all title="Drag to drop everything somewhere"' : ''}>${line('tray')}<span>Drop List</span>${n ? `<b>${n}</b>` : ''}</span>`
    + (n ? `<button class="ib" data-dl="copy" title="Copy all into the current folder">${line('copy')}</button><button class="ib" data-dl="move" title="Move all into the current folder">${line('folderIn')}</button><button class="ib" data-dl="clear" title="Clear the list">${line('x')}</button>` : '')
    + '</div>'
    + (n ? `<div class="dl-items">${state.dropList.map((it) => `<div class="dl-item" draggable="true" data-dl-item="${esc(it.path)}" title="${esc(it.path)}"><span class="r-icon">${iconFor({ name: P.basename(it.path), isDir: it.isDir })}</span><span class="si-name">${esc(P.basename(it.path))}</span><button class="dl-x" data-dl-remove="${esc(it.path)}" title="Remove from list">${line('x')}</button></div>`).join('')}</div>`
      : '<div class="dl-empty">Drag files here to collect them</div>');
}
function addToDropList(items) {
  let n = 0;
  for (const it of items) if (!state.dropList.some((x) => x.path === it.path)) { state.dropList.push(it); n++; }
  if (!n) { toast('Already on the Drop List'); return; }
  renderDropList();
  saveState();
  toast(`Added ${n === 1 ? `“${P.basename(items[0].path)}”` : plural(n, 'item')} to the Drop List`);
}
function removeFromDropList(paths) {
  const gone = new Set(paths);
  state.dropList = state.dropList.filter((x) => !gone.has(x.path));
  renderDropList();
  saveState();
}
async function applyDropList(mode) {
  if (!state.dropList.length) return;
  const dest = currentDir(tabOf(activePane()));
  const res = await transfer(state.dropList.map((x) => x.path), dest, mode);
  if (res && mode === 'move') removeFromDropList(res.done.map((d) => d.from));
}
function selectionItems(paths, get) {
  return paths.map((p) => ({ path: p, isDir: !!get(p)?.isDir }));
}

