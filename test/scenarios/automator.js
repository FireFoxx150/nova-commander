'use strict';
// File Automator: rules run top to bottom over a folder; the first matching rule decides.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = [
  {
    name: 'automator: plan picks the first matching enabled rule and skips folders and too-new files',
    run: async (c) => {
      const now = Date.now();
      const entries = [
        { name: 'a.jpg', path: '/x/a.jpg', isDir: false, mtime: now },
        { name: 'b.png', path: '/x/b.png', isDir: false, mtime: now },
        { name: 'old.png', path: '/x/old.png', isDir: false, mtime: now - 30 * 86400e3 },
        { name: 'sub', path: '/x/sub', isDir: true, mtime: now },
      ];
      const rules = [
        { match: '*.jpg', action: 'move', target: 'Images', on: true },
        { match: '*', action: 'trash', target: '', on: false },
        { match: '*.png', action: 'tag', target: '2', days: '7', on: true },
        { match: '*.png', action: 'copy', target: 'Old', on: true },
      ];
      const plan = await c.js(`return automatorPlan(${JSON.stringify(entries)}, ${JSON.stringify(rules)}).map((x) => [x.e.name, x.r.action]);`);
      assert.deepEqual(plan, [['a.jpg', 'move'], ['b.png', 'copy'], ['old.png', 'tag']]);
    },
  },
  {
    name: 'automator: rename targets expand {name}, {n} and keep the extension',
    run: async (c) => {
      const r = await c.js(`return ruleTarget({ action: 'rename', target: '{n}-{name}' }, { name: 'Photo.jpg', path: '/x/Photo.jpg', mtime: 0 }, 0);`);
      assert.equal(r, '1-Photo.jpg');
    },
  },
  {
    name: 'automator: running a move rule moves matching files into a folder inside the current one',
    run: async (c) => {
      const d = c.dir('automator');
      c.file(d, 'a.jpg', 'A');
      c.file(d, 'b.jpg', 'B');
      c.file(d, 'notes.txt', 'keep me');
      await c.js(`
        state.rules = [{ match: '*.jpg', action: 'move', target: 'Images', on: true }];
        const pane = activePane(); await navigate(pane, tabOf(pane), ${JSON.stringify(d)});
      `);
      await c.poll(`tabOf(activePane()).loaded === true`, 'folder loaded');
      await c.js(`
        const res = await api.list(${JSON.stringify(d)});
        fileAutomator(${JSON.stringify(d)}, res.entries);
      `);
      await c.poll(`document.querySelector('.fa-plan')?.textContent.includes('a.jpg')`, 'plan shown');
      await c.js(`document.querySelector('[data-submit]').click();`);
      await c.poll(`document.querySelector('#toasts').textContent.includes('File Automator handled 2 files')`, 'done toast');
      assert.equal(fs.readFileSync(path.join(d, 'Images', 'a.jpg'), 'utf8'), 'A');
      assert.equal(fs.readFileSync(path.join(d, 'Images', 'b.jpg'), 'utf8'), 'B');
      assert.equal(fs.existsSync(path.join(d, 'a.jpg')), false);
      assert.equal(fs.readFileSync(path.join(d, 'notes.txt'), 'utf8'), 'keep me');
      await c.js(`state.rules = [];`);
    },
  },
];
