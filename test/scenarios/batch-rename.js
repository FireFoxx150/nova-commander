'use strict';
const { lit } = require('../literal');
// Batch rename (fs:batchRename): plain renames, a refused overwrite, and a swap that needs the staging names.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rename = (c, pairs) => c.js(`return api.batchRename(${lit(pairs)});`);

module.exports = [
  {
    name: 'batch rename: renames a file and keeps its content',
    run: async (c) => {
      const d = c.dir('batch-rename-plain');
      const a = c.file(d, 'a.txt', 'alpha');
      const r = await rename(c, [{ from: a, to: path.join(d, 'b.txt') }]);
      assert.deepEqual(r.errors, []);
      assert.equal(fs.readFileSync(path.join(d, 'b.txt'), 'utf8'), 'alpha');
      assert.equal(fs.existsSync(a), false);
    },
  },
  {
    name: 'batch rename: refuses an existing target and leaves both files alone',
    run: async (c) => {
      const d = c.dir('batch-rename-taken');
      const a = c.file(d, 'a.txt', 'alpha');
      const b = c.file(d, 'b.txt', 'beta');
      const r = await rename(c, [{ from: a, to: b }]);
      assert.equal(r.errors.length, 1);
      assert.equal(fs.readFileSync(a, 'utf8'), 'alpha');
      assert.equal(fs.readFileSync(b, 'utf8'), 'beta');
    },
  },
  {
    name: 'batch rename: swapping two names goes through the staging names',
    run: async (c) => {
      const d = c.dir('batch-rename-swap');
      const a = c.file(d, 'a.txt', 'one');
      const b = c.file(d, 'b.txt', 'two');
      const r = await rename(c, [{ from: a, to: b }, { from: b, to: a }]);
      assert.deepEqual(r.errors, []);
      assert.equal(fs.readFileSync(a, 'utf8'), 'two');
      assert.equal(fs.readFileSync(b, 'utf8'), 'one');
    },
  },
];
