'use strict';
// Copy operations panel (Taskmaster): transfers run one at a time, show progress, and can be paused or cancelled.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = [
  {
    name: 'operations: a copy finishes, reports the item, and writes the file',
    run: async (c) => {
      const d = c.dir('operations');
      const src = c.file(d, 'src/small.txt', 'copy me');
      const dest = path.join(d, 'dest');
      fs.mkdirSync(dest);
      await c.js(`window.__opDone = null; queueOp({ mode: 'copy', paths: [${JSON.stringify(src)}], destDir: ${JSON.stringify(dest)} }).then((r) => { window.__opDone = r; });`);
      await c.poll(`window.__opDone`, 'copy finished');
      assert.equal(fs.readFileSync(path.join(dest, 'small.txt'), 'utf8'), 'copy me');
      assert.equal(await c.js(`return window.__opDone.done.length;`), 1);
      assert.equal(await c.js(`return window.__opDone.errors.length;`), 0);
    },
  },
  {
    name: 'operations: a large copy can be paused and cancelled, and the queue moves on',
    run: async (c) => {
      const d = c.dir('operations-big');
      // Over 8 MB takes the chunked copy path, which checks for pause and cancel between chunks.
      const big = c.file(d, 'src/big.bin', Buffer.alloc(64 * 1024 * 1024, 7));
      const small = c.file(d, 'src/after.txt', 'second');
      const dest = path.join(d, 'dest');
      fs.mkdirSync(dest);
      await c.js(`
        window.__results = [];
        queueOp({ mode: 'copy', paths: [${JSON.stringify(big)}], destDir: ${JSON.stringify(dest)} }).then((r) => window.__results.push(r));
        queueOp({ mode: 'copy', paths: [${JSON.stringify(small)}], destDir: ${JSON.stringify(dest)} }).then((r) => window.__results.push(r));
        opControl(ops.find((o) => o.paths[0] === ${JSON.stringify(big)}).id, 'pause');
      `);
      const bigOp = `ops.find((o) => o.paths[0] === ${JSON.stringify(big)})`;
      await c.poll(`${bigOp}.paused === true && ${bigOp}.status === 'running'`, 'big copy paused while running');
      assert.equal(await c.js(`return ops.find((o) => o.paths[0] === ${JSON.stringify(small)}).status;`), 'queued');
      assert.equal(await c.js(`return !document.querySelector('#ops').hidden;`), true);
      assert.match(await c.js(`return document.querySelector('#ops').textContent;`), /Paused/);

      await c.js(`opControl(ops.find((o) => o.paths[0] === ${JSON.stringify(big)}).id, 'cancel');`);
      await c.poll(`window.__results.length === 2`, 'both queued jobs settled');
      const [a, b] = await c.js(`return window.__results.map((r) => ({ cancelled: !!r.cancelled, done: r.done.length }));`);
      assert.equal(a.cancelled, true);
      assert.equal(b.done, 1);
      assert.equal(fs.readFileSync(path.join(dest, 'after.txt'), 'utf8'), 'second');
    },
  },
];
