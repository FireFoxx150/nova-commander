'use strict';
const { lit } = require('../literal');
// Regex search runs in a worker thread and is stopped after 2 seconds (see regexFinder in main.js).
const assert = require('node:assert/strict');

const search = (c, id, opts) => c.js(`return api.search.start(${lit(id)}, ${lit(opts)});`);

module.exports = [
  {
    name: 'search: a regex finds the matching names',
    run: async (c) => {
      const d = c.dir('search-regex');
      c.file(d, 'report-2024.txt', 'x');
      c.file(d, 'notes.md', 'y');
      const r = await search(c, 'regex-ok', { root: d, query: '^report-\\d+', regex: true, matchCase: false, content: false, hidden: false });
      assert.equal(r.ok, true);
      assert.equal(r.count, 1);
    },
  },
  {
    name: 'search: a regex finds the matching line inside a file',
    run: async (c) => {
      const d = c.dir('search-regex-content');
      c.file(d, 'log.txt', 'first line\nhello world 42\nlast line');
      c.file(d, 'other.txt', 'nothing here');
      const r = await search(c, 'regex-content', { root: d, query: 'world \\d+', regex: true, matchCase: false, content: true, hidden: false });
      assert.equal(r.ok, true);
      assert.equal(r.count, 1);
    },
  },
  {
    name: 'search: a pattern that runs too long is stopped with an error',
    run: async (c) => {
      const d = c.dir('search-regex-slow');
      c.file(d, 'a'.repeat(30) + '!.txt', 'x');
      const r = await search(c, 'regex-slow', { root: d, query: '^(a+)+$', regex: true, matchCase: false, content: false, hidden: false });
      assert.equal(r.ok, false);
      assert.match(r.error, /too long/);
    },
  },
];
