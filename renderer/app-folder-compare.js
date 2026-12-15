'use strict';
/* Nova Commander — renderer. Folder compare between the two dual panes: marks what is only on one side and what differs,
 * jumps between the marks and selects them for the normal copy operations. Loaded after the previous app-*.js file;
 * uses the globals of app.js. The two-file compare and the highlight-both-panes toggle are separate (viewer.js, app-tabs.js). */

// The marks for the folders now shown in the two panes: { key, marks: Map rel -> 'left'|'right'|'differs' | null, inside: Set }.
let folderCmp = null;
let folderGen = 0; // bumped on every folder refresh, so marks are read again after files change
let curFolder = null; // { pane, fm } while a pane's rows are drawn

// The folder each pane is showing (its last column), in pane order.
const folderPairPaths = () => state.panes.map((p) => tabOf(p).columns.at(-1)?.path);
const folderCompareKey = () => {
  const [a, b] = folderPairPaths();
  return a && b ? [a, b, folderGen, state.folderContent ? 'content' : ''].join('\n') : '';
};

// Starts reading the marks for the current pair when they are not loaded yet, and returns them once they are there.
function folderMarksFor() {
  if (!state.folderCompare || !state.dual) return null;
  const key = folderCompareKey();
  if (!key) return null;
  if (folderCmp?.key !== key) loadFolderMarks(key);
  return folderCmp.key === key && folderCmp.marks ? folderCmp : null;
}

async function loadFolderMarks(key) {
  folderCmp = { key, marks: null, inside: null };
  const [left, right] = folderPairPaths();
  const r = await api.folderCompare(left, right, !!state.folderContent);
  if (folderCmp?.key !== key) return; // the folders moved on while this was read
  if (!r.ok) {
    state.folderCompare = false;
    folderCmp = null;
    toast(`Can’t compare folders — ${r.error}`, 'error');
  } else {
    const inside = new Set();
    for (const rel of Object.keys(r.marks)) if (rel.includes('/')) inside.add(rel.split('/')[0]);
    folderCmp.marks = new Map(Object.entries(r.marks));
    folderCmp.inside = inside;
  }
  for (const p of state.panes) renderPane(p);
}

// The row class for one entry: 'fc-only' (only in this pane's folder), 'fc-diff' (in both, and different),
// 'fc-inside' (a folder with differences somewhere below it). Marks are for the folders' direct children, by name.
function folderRowClass(pane, e, fm) {
  const mine = pane.index === 0 ? 'left' : 'right';
  const m = fm.marks.get(e.name);
  if (m === mine) return 'fc-only';
  if (m === 'differs') return 'fc-diff';
  if (e.isDir && fm.inside.has(e.name)) return 'fc-inside';
  return '';
}

// Rows that a copy should take: only-here and different. A folder with differences inside is not selected whole.
const isFolderDiff = (cls) => cls === 'fc-only' || cls === 'fc-diff';

// The marks, or a toast saying why there are none yet.
function marksOrToast() {
  const fm = folderMarksFor();
  if (fm) return fm;
  toast(state.folderCompare ? 'Still reading the folders…' : 'Turn on folder compare first (Ctrl+Alt+F)');
  return null;
}

// The last column of a pane (the folder it shows), where the marks apply; k is its index.
function lastCtx(pane) {
  const tab = tabOf(pane);
  const k = tab.columns.length - 1;
  return { tab, col: tab.columns[k], k };
}

// Moves the cursor to the next (or previous) marked row in the pane, wrapping at the ends.
function jumpDifference(pane, dir) {
  const fm = marksOrToast();
  if (!fm) return;
  const { tab, col, k } = lastCtx(pane);
  const vis = visible(tab, col);
  const marked = vis.map((e, i) => ({ e, i })).filter(({ e }) => folderRowClass(pane, e, fm));
  if (!marked.length) { toast('No differences in these folders'); return; }
  const cur = vis.findIndex((e) => e.path === col.cursor);
  const target = dir > 0
    ? (marked.find(({ i }) => i > cur) || marked[0])
    : ([...marked].reverse().find(({ i }) => i < cur) || marked.at(-1));
  selectEntry(pane, tab, k, target.e.path);
}

// Adds the marked rows of this pane to its selection, so Copy (F5) or Move (F6) takes them.
function selectDifferences(pane) {
  const fm = marksOrToast();
  if (!fm) return;
  const { tab, col } = lastCtx(pane);
  let n = 0;
  for (const e of visible(tab, col)) if (isFolderDiff(folderRowClass(pane, e, fm))) { col.sel.add(e.path); n++; }
  if (!n) toast('No differences to select in this folder');
  else toast(`Selected ${plural(n, 'difference')} — copy or move them with F5 or F6`);
  renderPane(pane);
}

function toggleFolderCompare() {
  if (!state.dual) { toast('Turn on dual pane (Ctrl+D) to compare folders'); return; }
  state.folderCompare = !state.folderCompare;
  folderCmp = null;
  for (const p of state.panes) renderPane(p);
}

// Same as the folder compare, but files that look the same (size and mtime) are read and compared byte for byte.
function toggleFolderContent() {
  state.folderContent = !state.folderContent;
  folderCmp = null;
  toast(state.folderContent ? 'Folder compare will also check file contents' : 'Folder compare checks size and time only');
  if (state.folderCompare) for (const p of state.panes) renderPane(p);
}
