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
    name: 'search: a glob matches whole names with * and ?',
    run: async (c) => {
      const d = c.dir('search-glob');
      c.file(d, 'report-2024.txt', 'x');
      c.file(d, 'notes.md', 'y');
      const r = await search(c, 'glob-ok', { root: d, query: 'report-*.TXT', regex: false, matchCase: false, content: false, hidden: false });
      assert.equal(r.count, 1);
      const q = await search(c, 'glob-q', { root: d, query: 'note?.md', regex: false, matchCase: false, content: false, hidden: false });
      assert.equal(q.count, 1);
    },
  },
  {
    name: 'search: a glob with many * finishes at once instead of hanging',
    run: async (c) => {
      const d = c.dir('search-glob-slow');
      c.file(d, 'a'.repeat(60) + '.txt', 'x');
      const started = Date.now();
      const r = await search(c, 'glob-slow', { root: d, query: '*a*a*a*a*a*a*a*a*a*a*a*b', regex: false, matchCase: false, content: false, hidden: false });
      assert.equal(r.ok, true);
      assert.equal(r.count, 0);
      assert.ok(Date.now() - started < 2000, 'glob search took too long');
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
