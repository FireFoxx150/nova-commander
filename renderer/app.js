'use strict';
/* Nova Commander — renderer */

/* global api — exposed by preload.js */
const { iconFor, line, typeName, extOf, folderSvg } = window.Icons;
const HOME = api.home;

/* =========================================================
 * Utilities
 * ======================================================= */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = {
  dirname(p) { if (p === '/') return '/'; const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); },
  basename(p) { return p === '/' ? '/' : p.slice(p.lastIndexOf('/') + 1); },
  isInside(child, parent) { return child === parent || child.startsWith(parent === '/' ? '/' : parent + '/'); },
  display(p) { return p === HOME ? '~' : p.startsWith(HOME + '/') ? '~' + p.slice(HOME.length) : p; },
  expand(p) {
    p = p.trim();
    if (p === '~') return HOME;
    if (p.startsWith('~/')) p = HOME + p.slice(1);
    if (p.length > 1) p = p.replace(/\/+$/, '');
    return p;
  },
};
// Also encode ' ( ) so a file name can't break out of CSS url('…') or attribute values.
const fileUri = (p) => 'file://' + p.split('/').map((seg) => encodeURIComponent(seg).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join('/');
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function fmtSize(n) {
  if (n == null) return '';
  if (S().sizeUnits === 'bytes') return `${n.toLocaleString()} B`;
  const base = S().sizeUnits === 'decimal' ? 1000 : 1024;
  if (n < base) return `${n} B`;
  const u = S().sizeUnits === 'decimal' ? ['kB', 'MB', 'GB', 'TB', 'PB'] : ['KB', 'MB', 'GB', 'TB', 'PB'];
  let i = -1;
  do { n /= base; i++; } while (n >= base && i < u.length - 1);
  return `${n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : Math.round(n)} ${u[i]}`;
}
const pad = (n) => String(n).padStart(2, '0');
function fmtDay(ms) {
  const d = new Date(ms);
  const [y, m, day] = [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())];
  switch (state.settings.dateFormat) {
    case 'dmy': return `${day}/${m}/${y}`;
    case 'mdy': return `${m}/${day}/${y}`;
    case 'locale': return d.toLocaleDateString();
    default: return `${y}-${m}-${day}`;
  }
}
const isoDay = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
function fmtFull(ms) { const d = new Date(ms); return `${fmtDay(ms)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; }
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// Colour-coded file age:
// today = red→orange, 1–7 days = yellow→green, 7–30 days = green→cyan, 1–12 months = cyan→blue, 1 year+ = grey.
function ageInfo(ms) {
  const sec = Math.max(0, (Date.now() - ms) / 1000);
  const min = sec / 60, hr = min / 60, day = hr / 24, mon = day / 30.44, yr = day / 365.25;
  const hsl = (h) => `hsl(${h.toFixed(0)} 72% 58%)`;
  const lerp = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));
  if (hr < 1) return { label: `${Math.max(1, Math.floor(min))} m`, color: hsl(0) };
  if (day < 1) return { label: `${Math.floor(hr)} h`, color: hsl(lerp(0, 30, hr / 24)) };
  if (day < 7) return { label: `${Math.floor(day)} d`, color: hsl(lerp(52, 100, (day - 1) / 6)) };
  if (day < 30) return { label: `${Math.floor(day)} d`, color: hsl(lerp(110, 180, (day - 7) / 23)) };
  if (yr < 1) return { label: `${Math.max(1, Math.floor(mon))} M`, color: hsl(lerp(185, 228, (mon - 1) / 11)) };
  return { label: `${Math.floor(yr)} y`, color: `hsl(${(212 + Math.min(yr, 8) * 2).toFixed(0)} 52% 62%)` };
}

/* =========================================================
 * State
 * ======================================================= */
const THEMES = [['black', 'Black'], ['nord', 'Nord'], ['midnight', 'Midnight'], ['light', 'Light']];
const STYLE_VERSION = 2;
// Colour tags, indexed 1..7 (stored by index in the main process). Alt+1…7 toggles, Alt+0 clears.
const TAGS = [null, ['Red', '#f05252'], ['Orange', '#fb8c2c'], ['Yellow', '#f5cf3f'], ['Green', '#3fc56b'], ['Blue', '#3b8cf6'], ['Purple', '#a66cf0'], ['Grey', '#9aa0a6']];
const SORTS = [['name', 'Name'], ['type', 'Extension'], ['mtime', 'Date modified'], ['ctime', 'Date created'], ['size', 'Size'], ['tag', 'Colour tag'], ['taken', 'Date taken'], ['resolution', 'Resolution'], ['duration', 'Length']];
// Quick type filters (Icons.category values).
const TYPE_FILTERS = [
  ['', 'All items'], ['folder', 'Folders'], ['image', 'Images'], ['video', 'Videos'], ['audio', 'Audio'],
  ['doc', 'Documents', ['doc', 'pdf', 'sheet', 'slides', 'text']], ['archive', 'Archives'], ['code', 'Code'],
];

const DEFAULT_SETTINGS = {
  foldersFirst: true,
  showExtensions: true,
  dateFormat: 'iso', // iso | dmy | mdy | locale
  rowHeight: 23,
  fontSize: 13.5,
  gridSize: 112,
  accent: '', // '' = theme default
  confirmTrash: false,
  showRecent: true,
  recentMax: 30,
  keepTabAlias: false,
  hiddenPatterns: '', // extra names treated as hidden, e.g. "*.tmp, __pycache__"
  keys: {}, // action id -> [combo] overrides
  layout: 'side', // side | stacked (panes above each other)
  parentColWidth: 190,
  expandColumns: true, // widen a parent column to fit its names while the mouse rests on it
  springOpen: false, // open a folder when a drag rests on it for three quarters of a second
  moveToast: true, // show a message with Undo after moving or copying files
  thumbShadow: true, // soft shadow under thumbnails; turn off if scrolling thumbnail view glitches
  markRecent: true, // highlight items changed in the last hour
  showDrives: true,
  iconTheme: '', // '' = built-in icons, else a freedesktop icon theme id
  thumbCache: true,
  termShell: '', // shell for the terminal panel; '' = your login shell
  savedFilters: [], // named folder filters, {name, text}
  barHidden: [], // bottom-bar buttons hidden by the user
  sizeUnits: 'binary', // binary = KB of 1024 bytes, decimal = kB of 1000, bytes = exact
  defaultView: 'details', // view for newly opened folders
  previewTextKB: 64, // how much of a text file the preview panel reads
  thumbSkip: '', // extensions that never get a thumbnail, comma-separated
  fontFamily: '', // overrides the interface font; '' = built-in font
  toolbar: [], // command ids shown as buttons in the bottom bar
  showTree: true, // folder tree in the sidebar
  cloudCacheGB: 10, // local cache per cloud account, in GB
  cloudReadOnly: false, // mount cloud accounts read-only
  keepInTray: false,
  globalHotkey: '', // Electron accelerator, e.g. "Control+Alt+E"
  columns: { ext: true, age: true, mtime: true, ctime: false, size: true, dims: false, taken: false, duration: false, tag: false },
};
// Shared between windows (stored in window 1's record); everything else is per window.
const SHARED_KEYS = ['settings', 'favGroups', 'recent', 'savedSearches', 'dropList', 'savedWindows', 'tabSets', 'notes', 'folderBg', 'folderIcons', 'typeIcons', 'todos', 'recentDest', 'collapsed', 'rules', 'theme', 'showHidden', 'compare', 'autoMountDrives'];
const QUERY = new URLSearchParams(location.search);
const MAIN_WIN = (QUERY.get('w') || '1') === '1';

const state = {
  panes: [],
  active: 0,
  dual: true,
  info: false,
  showHidden: false,
  theme: 0,
  split: 0.5,
  favGroups: [{ name: 'Favorites', items: [] }], // items: { path, alias? }
  recent: [], // recently visited folders, newest first
  savedSearches: [], // { name, root, query, opts } shown in the sidebar; re-run each time they are opened (app-search.js)
  dropList: [], // paths collected on the Drop List shelf
  savedWindows: [], // { name, dual, split, panes }
  tabSets: [], // { name, panes } tabs of both panes, opened into the current window
  notes: {}, // folder path -> note text
  folderBg: {}, // folder path -> background image path
  folderIcons: {}, // folder path -> custom icon image
  typeIcons: {}, // extension -> custom icon image
  todos: {}, // folder path -> [{ text, done }]
  recentDest: [], // recent copy/move destinations, newest first
  collapsed: {}, // sidebar section id -> true
  compare: false, // highlight differences between the two panes
  folderCompare: false, // mark what differs between the two panes' folders (app-folder-compare.js)
  folderContent: false, // folder compare also hashes files that look the same
  rules: [], // File Automator rules
  scripts: [], // executables in the scripts folder
  settings: { ...DEFAULT_SETTINGS },
  clipboard: null, // {mode: 'copy'|'cut', paths, set}
  undo: [],
  places: [],
  drives: [],
  autoMountDrives: [], // filesystem UUIDs of drives to mount at startup
  templatesDir: '',
  tags: {}, // path -> TAGS index
  user: P.basename(HOME),
};
let uid = 0;
let jobSeq = 0;
const tagOf = (p) => state.tags[p] || 0;
const S = () => state.settings;

function newTab(path, view = S().defaultView, sort) {
  return { id: ++uid, path, view, columns: [], focusCol: 0, history: [path], hIndex: 0, filter: '', typeFilter: '', sort: sort || { key: 'name', dir: 1 }, token: 0, loaded: false, alias: '', aliasPath: '', lastUsed: Date.now() };
}
const tabLabel = (t) => (t.alias && (S().keepTabAlias || t.path === t.aliasPath) ? t.alias : dirLabel(t.path));
const tabOf = (pane) => pane.tabs[pane.activeTab];
const activePane = () => state.panes[state.dual ? state.active : 0];
const otherPane = () => state.panes[activePane().index === 0 ? 1 : 0];
const visiblePanes = () => state.panes.filter((p) => state.dual || p.index === 0);
const currentDir = (tab) => (tab.columns.length ? tab.columns[tab.columns.length - 1].path : tab.path);
const syncPath = (tab) => { tab.path = currentDir(tab); };
const placeByPath = (p) => state.places.find((x) => x.path === p);
function dirLabel(p) {
  if (p === '/') return 'File System';
  if (p === HOME) return state.user;
  // A drive's mount folder shows the drive's name (e.g. "DataDrive8tb") rather than its UUID.
  return state.drives.find((d) => d.path === p)?.name || P.basename(p);
}

const windowLayout = () => ({
  dual: state.dual, info: state.info, split: state.split, active: state.active,
  panes: state.panes.map((p) => ({ activeTab: p.activeTab, gridSize: p.gridSize, tabs: p.tabs.map((t) => ({ path: t.path, view: t.view, sort: t.sort, alias: t.alias, aliasPath: t.aliasPath })) })),
});
function saveState() {
  clearTimeout(saveState.t);
  saveState.t = setTimeout(() => {
    try {
      // Extra windows only update the shared part; window 1 also stores its layout.
      const rec = MAIN_WIN ? { ...windowLayout() } : (loadState() || {});
      for (const k of SHARED_KEYS) rec[k] = state[k];
      rec.v = STYLE_VERSION;
      localStorage.setItem('nova-state', JSON.stringify(rec));
    } catch { /* storage unavailable */ }
  }, 300);
}
// Another window changed shared settings: pick them up.
window.addEventListener('storage', (e) => {
  if (e.key !== 'nova-state' || !e.newValue) return;
  let rec;
  try { rec = JSON.parse(e.newValue); } catch { return; }
  for (const k of SHARED_KEYS) if (k in rec && k !== 'theme') state[k] = rec[k];
  state.settings = { ...DEFAULT_SETTINGS, ...state.settings };
  if (rec.theme !== state.theme) setTheme(rec.theme ?? 0);
  applySettings();
  renderAll();
});
function loadState() {
  try { return JSON.parse(localStorage.getItem('nova-state')) || null; } catch { return null; }
}

