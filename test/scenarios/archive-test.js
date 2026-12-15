'use strict';
const { lit } = require('../literal');
// "Test archive" (arc:test): checks integrity without extracting. Good and damaged archives, per tool.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const hasCmd = (cmd) => { try { execFileSync('which', [cmd], { stdio: 'ignore' }); return true; } catch { return false; } };
const call = (c, fn, args) => c.js(`return api.archive.${fn}(${lit(args)});`);
const sourceTree = (c, name) => {
  const d = c.dir(name);
  c.file(d, 'src/hello.txt', 'hello archive');
  c.file(d, 'src/nested/inner.txt', 'inner text');
  return d;
};
const makeArchive = (c, d, name, format, password) => call(c, 'compress', { id: `make-${name}`, sources: [path.join(d, 'src')], destDir: d, name, format, ...(password ? { password } : {}) });
// Cuts the file in half, so the end of the stream is missing.
const truncateHalf = (file) => fs.truncateSync(file, Math.floor(fs.statSync(file).size / 2));
const listing = (d) => fs.readdirSync(d).sort();

module.exports = [
  {
    name: 'archive test: a good zip reports OK and writes nothing',
    run: async (c) => {
      const d = sourceTree(c, 'test-good-zip');
      const made = await makeArchive(c, d, 'good', 'zip');
      assert.equal(made.ok, true, made.error);
      const before = listing(d);
      const r = await call(c, 'test', { id: 'test-good', archive: made.path });
      assert.equal(r.ok, true, r.error);
      assert.deepEqual(listing(d), before, 'testing must not add or change files');
    },
  },
  {
    name: 'archive test: a zip with corrupt file data reports the CRC or data error',
    run: async (c) => {
      const d = sourceTree(c, 'test-crc');
      // Stored (not deflated) data, so changing one byte of the text breaks the CRC without touching the headers.
      const zip = path.join(d, 'stored.zip');
      execFileSync('7z', ['a', '-tzip', '-mx=0', '-y', zip, 'src'], { cwd: d, stdio: 'ignore' });
      const buf = fs.readFileSync(zip);
      const at = buf.indexOf('hello archive');
      assert.ok(at > 0, 'the stored text should be in the zip');
      buf.write('jello archive', at);
      fs.writeFileSync(zip, buf);
      const r = await call(c, 'test', { id: 'test-crc', archive: zip });
      assert.equal(r.ok, false);
      assert.match(r.error, /crc|data error/i);
    },
  },
  {
    name: 'archive test: a file that is not a zip reports that it cannot be opened',
    run: async (c) => {
      const d = c.dir('test-not-zip');
      const bad = c.file(d, 'broken.zip', 'this is not a zip file');
      const r = await call(c, 'test', { id: 'test-not-zip', archive: bad });
      assert.equal(r.ok, false);
      assert.match(r.error, /cannot open|not.*archive/i);
    },
  },
  {
    name: 'archive test: a truncated tar.gz reports an error',
    run: async (c) => {
      const d = sourceTree(c, 'test-truncated-gz');
      const made = await makeArchive(c, d, 'cut', 'tar.gz');
      assert.equal(made.ok, true, made.error);
      truncateHalf(made.path);
      const r = await call(c, 'test', { id: 'test-cut-gz', archive: made.path });
      assert.equal(r.ok, false);
      assert.match(r.error, /unexpected|end of file|eof|error/i);
    },
  },
  {
    name: 'archive test: a truncated tar.zst reports an error',
    run: async (c) => {
      if (!hasCmd('zstd')) c.skip('zstd is not installed');
      const d = sourceTree(c, 'test-truncated-zst');
      const made = await makeArchive(c, d, 'cut', 'tar.zst');
      assert.equal(made.ok, true, made.error);
      truncateHalf(made.path);
      const r = await call(c, 'test', { id: 'test-cut-zst', archive: made.path });
      assert.equal(r.ok, false);
      assert.ok(r.error, 'an error message is expected');
    },
  },
  {
    name: 'archive test: a bare .zst is checked with zstd, and a cut one fails',
    run: async (c) => {
      if (!hasCmd('zstd')) c.skip('zstd is not installed');
      const d = c.dir('test-bare-zst');
      const src = c.file(d, 'notes.txt', 'some notes '.repeat(50));
      const zst = path.join(d, 'notes.txt.zst');
      execFileSync('zstd', ['-q', '-o', zst, src]);
      const good = await call(c, 'test', { id: 'test-bare-good', archive: zst });
      assert.equal(good.ok, true, good.error);
      truncateHalf(zst);
      const bad = await call(c, 'test', { id: 'test-bare-cut', archive: zst });
      assert.equal(bad.ok, false);
      assert.ok(bad.error, 'an error message is expected');
    },
  },
  {
    name: 'archive test: a damaged plain tar reports an error',
    run: async (c) => {
      const d = c.dir('test-junk-tar');
      const junk = c.file(d, 'junk.tar', 'x'.repeat(2048));
      const r = await call(c, 'test', { id: 'test-junk-tar', archive: junk });
      assert.equal(r.ok, false);
      assert.ok(r.error, 'an error message is expected');
    },
  },
  {
    name: 'archive test: an encrypted zip asks for the password, then tests with it',
    run: async (c) => {
      const d = sourceTree(c, 'test-password');
      const made = await makeArchive(c, d, 'secret', 'zip', 'pw-123');
      assert.equal(made.ok, true, made.error);
      const before = listing(d);
      const none = await call(c, 'test', { id: 'test-pw-none', archive: made.path });
      assert.equal(none.ok, false);
      assert.equal(none.needPassword, true);
      const wrong = await call(c, 'test', { id: 'test-pw-wrong', archive: made.path, password: 'nope' });
      assert.equal(wrong.needPassword, true);
      assert.equal(wrong.error, 'Wrong password');
      const right = await call(c, 'test', { id: 'test-pw-right', archive: made.path, password: 'pw-123' });
      assert.equal(right.ok, true, right.error);
      assert.deepEqual(listing(d), before, 'testing must not add or change files');
    },
  },
];
