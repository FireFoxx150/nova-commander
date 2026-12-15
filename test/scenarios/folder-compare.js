'use strict';
// Folder compare between the two dual panes: marks, jumps and selection for copy. Runs the real renderer and main process.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const HOUR = 3600 * 1000;

module.exports = [
  {
    name: 'folder compare: marks one-sided and differing items, and folders with differences inside',
    run: async (c) => {
      const d = c.dir('folder-compare');
      const L = path.join(d, 'left');
      const R = path.join(d, 'right');
      c.file(L, 'only-left.txt', 'x');
      c.file(R, 'only-right.txt', 'y');
      c.file(L, 'onlyfolder/f.txt', 'z');
      c.file(L, 'size.txt', 'short');
      c.file(R, 'size.txt', 'a much longer text');
      c.file(L, 'same.txt', 'same');
      c.file(R, 'same.txt', 'same');
      c.file(L, 'bytes.txt', 'abc'); // same size and time, different bytes: only the content check finds it
      c.file(R, 'bytes.txt', 'xyz');
      const same = new Date(Date.now() - HOUR);
      for (const f of [path.join(L, 'bytes.txt'), path.join(R, 'bytes.txt')]) fs.utimesSync(f, same, same);
      c.file(L, 'newer.txt', '1');
      c.file(R, 'newer.txt', '1');
      fs.utimesSync(path.join(R, 'newer.txt'), new Date(Date.now() + HOUR), new Date(Date.now() + HOUR)); // right is an hour newer
      c.file(L, 'tree/inner.txt', 'a');
      c.file(R, 'tree/inner.txt', 'bb');

      await c.js(`const [p0, p1] = state.panes; await navigate(p0, tabOf(p0), ${JSON.stringify(L)}); await navigate(p1, tabOf(p1), ${JSON.stringify(R)}); toggleFolderCompare();`);
      await c.poll(`folderCmp && folderCmp.marks && document.querySelector('.row.fc-only')`, 'folder marks drawn');

      const rowClasses = (i) => c.js(`return Object.fromEntries([...state.panes[${i}].el.querySelectorAll('.row[data-path]')].map((r) => [r.dataset.path.split('/').pop(), [...r.classList].filter((x) => x.startsWith('fc-')).join(' ')]));`);
      const left = await rowClasses(0);
      const right = await rowClasses(1);
      await c.js(`state.folderCompare = false; folderCmp = null; renderPane(state.panes[0]); renderPane(state.panes[1]);`);
      assert.equal(left['only-left.txt'], 'fc-only');
      assert.equal(left['onlyfolder'], 'fc-only');
      assert.equal(left['size.txt'], 'fc-diff');
      assert.equal(left['newer.txt'], 'fc-diff');
      assert.equal(left['tree'], 'fc-inside');
      assert.equal(left['same.txt'], '');
      assert.equal(left['bytes.txt'], '', 'same size and time is not marked without the content check');
      assert.equal(right['only-right.txt'], 'fc-only');
      assert.equal(right['size.txt'], 'fc-diff');
      assert.equal(right['newer.txt'], 'fc-diff');
      assert.equal(right['tree'], 'fc-inside');
      assert.equal(right['only-left.txt'], undefined, 'a file only on the left is not listed in the right pane');
    },
  },
  {
    name: 'folder compare: jump goes through the marks in order and wraps, and select takes only-here and different items',
    run: async (c) => {
      const d = c.dir('folder-compare-jump');
      const L = path.join(d, 'left');
      const R = path.join(d, 'right');
      c.file(L, 'a-only.txt', 'x');
      c.file(L, 'b-size.txt', 'short');
      c.file(R, 'b-size.txt', 'longer text');
      c.file(R, 'c-only.txt', 'y');
      c.file(L, 'd-same.txt', 'same');
      c.file(R, 'd-same.txt', 'same');

      await c.js(`const [p0, p1] = state.panes; await navigate(p0, tabOf(p0), ${JSON.stringify(L)}); await navigate(p1, tabOf(p1), ${JSON.stringify(R)}); state.folderCompare = true; state.folderContent = false; folderCmp = null; renderPane(p0); renderPane(p1);`);
      await c.poll(`folderCmp && folderCmp.marks`, 'marks loaded');

      // Left pane marks: a-only.txt (only here) and b-size.txt (differs). d-same.txt is not marked.
      const cursor = `tabOf(state.panes[0]).columns.at(-1).cursor.split('/').pop()`;
      const first = await c.js(`jumpDifference(state.panes[0], 1); return ${cursor};`);
      const second = await c.js(`jumpDifference(state.panes[0], 1); return ${cursor};`);
      const third = await c.js(`jumpDifference(state.panes[0], 1); return ${cursor};`);
      assert.deepEqual([first, second], ['a-only.txt', 'b-size.txt']);
      assert.equal(third, 'a-only.txt', 'the jump wraps back to the first mark');

      await c.js(`const p0 = state.panes[0]; const col = tabOf(p0).columns.at(-1); col.sel.clear(); selectDifferences(p0);`);
      const sel = await c.js(`return [...tabOf(state.panes[0]).columns.at(-1).sel].map((p) => p.split('/').pop()).sort();`);
      assert.deepEqual(sel, ['a-only.txt', 'b-size.txt']);

      await c.js(`state.folderCompare = false; folderCmp = null; renderPane(state.panes[0]); renderPane(state.panes[1]);`);
    },
  },
  {
    name: 'folder compare: the content check also marks same-size, same-time files whose bytes differ',
    run: async (c) => {
      const d = c.dir('folder-compare-content');
      const L = path.join(d, 'left');
      const R = path.join(d, 'right');
      c.file(L, 'bytes.txt', 'abc');
      c.file(R, 'bytes.txt', 'xyz');
      const same = new Date(Date.now() - HOUR);
      for (const f of [path.join(L, 'bytes.txt'), path.join(R, 'bytes.txt')]) fs.utimesSync(f, same, same);
      c.file(L, 'equal.txt', 'same');
      c.file(R, 'equal.txt', 'same');
      fs.utimesSync(path.join(R, 'equal.txt'), same, same);
      fs.utimesSync(path.join(L, 'equal.txt'), same, same);

      try {
        await c.js(`const [p0, p1] = state.panes; await navigate(p0, tabOf(p0), ${JSON.stringify(L)}); await navigate(p1, tabOf(p1), ${JSON.stringify(R)}); state.folderCompare = true; state.folderContent = false; folderCmp = null; renderPane(p0); renderPane(p1);`);
        await c.poll(`folderCmp && folderCmp.marks`, 'marks loaded');
        assert.equal(await c.js(`return folderCmp.marks.get('bytes.txt') || '';`), '');

        await c.js(`toggleFolderContent();`);
        await c.poll(`folderCmp && folderCmp.marks && folderCmp.marks.get('bytes.txt') === 'differs'`, 'content check marks bytes.txt');
        assert.equal(await c.js(`return folderCmp.marks.get('equal.txt') || '';`), '', 'identical bytes are not marked');
      } finally {
        await c.js(`state.folderContent = false; state.folderCompare = false; folderCmp = null; renderPane(state.panes[0]); renderPane(state.panes[1]);`);
      }
    },
  },
  {
    name: 'folder compare: a difference copied with the normal copy clears its mark (the copy keeps the time)',
    run: async (c) => {
      const d = c.dir('folder-compare-copy');
      const L = path.join(d, 'left');
      const R = path.join(d, 'right');
      fs.mkdirSync(R, { recursive: true });
      const old = c.file(L, 'copied.txt', 'carry me');
      const hourAgo = new Date(Date.now() - HOUR); // backdated, so a copy that loses the time would show as different
      fs.utimesSync(old, hourAgo, hourAgo);

      try {
        await c.js(`const [p0, p1] = state.panes; await navigate(p0, tabOf(p0), ${JSON.stringify(L)}); await navigate(p1, tabOf(p1), ${JSON.stringify(R)}); state.folderCompare = true; state.folderContent = false; folderCmp = null; renderPane(p0); renderPane(p1);`);
        await c.poll(`folderCmp && folderCmp.marks && folderCmp.marks.get('copied.txt') === 'left'`, 'copied.txt marked as only on the left');

        await c.js(`selectDifferences(state.panes[0]);`);
        const picked = await c.js(`return [...tabOf(state.panes[0]).columns.at(-1).sel];`);
        assert.deepEqual(picked, [old]);

        await c.js(`window.__copyDone = null; queueOp({ mode: 'copy', paths: [${JSON.stringify(old)}], destDir: ${JSON.stringify(R)} }).then((r) => { window.__copyDone = r; });`);
        await c.poll(`window.__copyDone`, 'copy finished');
        assert.equal(await c.js(`return window.__copyDone.errors.length;`), 0);
        const copied = path.join(R, 'copied.txt');
        assert.equal(fs.readFileSync(copied, 'utf8'), 'carry me');
        assert.equal(Math.round(fs.statSync(copied).mtimeMs / 1000), Math.round(hourAgo.getTime() / 1000), 'the copy keeps the time');

        await c.poll(`folderCmp && folderCmp.marks && !folderCmp.marks.has('copied.txt')`, 'mark cleared after the refresh');
      } finally {
        await c.js(`state.folderCompare = false; folderCmp = null; renderPane(state.panes[0]); renderPane(state.panes[1]);`);
      }
    },
  },
  {
    name: 'sync plan: still lists copies, replacements and removals for the Sync dialog',
    run: async (c) => {
      const d = c.dir('sync-plan');
      const src = path.join(d, 'src');
      const dst = path.join(d, 'dst');
      c.file(src, 'new.txt', 'n');
      c.file(src, 'changed.txt', 'longer');
      c.file(dst, 'changed.txt', 'x');
      c.file(dst, 'gone.txt', 'g');
      const plan = await c.js(`const p = await api.syncPlan(${JSON.stringify(src)}, ${JSON.stringify(dst)}, true); return p.actions.map((a) => [a.type, a.rel]);`);
      assert.deepEqual(plan, [['copy', 'new.txt'], ['update', 'changed.txt'], ['delete', 'gone.txt']]);
    },
  },
];
