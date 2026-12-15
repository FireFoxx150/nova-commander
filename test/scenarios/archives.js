'use strict';
// Archive create and extract through the real arc:* handlers (7-Zip, GNU tar, zstd).
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const hasCmd = (cmd) => { try { execFileSync('which', [cmd], { stdio: 'ignore' }); return true; } catch { return false; } };
const FORMATS = [
  ['zip', 'bundle.zip'],
  ['7z', 'bundle.7z'],
  ['tar.gz', 'bundle.tar.gz'],
  ['tar.xz', 'bundle.tar.xz'],
  ['tar', 'bundle.tar'],
  ['tar.zst', 'bundle.tar.zst'],
];
const sourceTree = (c, name) => {
  const d = c.dir(name);
  c.file(d, 'src/hello.txt', 'hello archive');
  c.file(d, 'src/nested/inner.txt', 'inner text');
  return d;
};

module.exports = [
  ...FORMATS.map(([format, file]) => ({
    name: `archives: create and extract round-trip for ${format}`,
    run: async (c) => {
      if (format === 'tar.zst' && !hasCmd('zstd')) c.skip('zstd is not installed');
      const d = sourceTree(c, `archive-${format}`);
      const out = path.join(d, 'out');
      fs.mkdirSync(out);
      const made = await c.js(`return api.archive.compress({ id: 'create-${format}', sources: [${JSON.stringify(path.join(d, 'src'))}], destDir: ${JSON.stringify(d)}, name: 'bundle', format: ${JSON.stringify(format)} });`);
      assert.equal(made.ok, true, made.error);
      assert.equal(made.path, path.join(d, file));
      assert.ok(fs.existsSync(made.path));

      const got = await c.js(`return api.archive.extract({ id: 'extract-${format}', archive: ${JSON.stringify(made.path)}, destDir: ${JSON.stringify(out)}, mode: 'here' });`);
      assert.equal(got.ok, true, got.error);
      assert.equal(fs.readFileSync(path.join(out, 'src', 'hello.txt'), 'utf8'), 'hello archive');
      assert.equal(fs.readFileSync(path.join(out, 'src', 'nested', 'inner.txt'), 'utf8'), 'inner text');
    },
  })),
  {
    name: 'archives: list shows the files inside a zip',
    run: async (c) => {
      const d = sourceTree(c, 'archive-list');
      const made = await c.js(`return api.archive.compress({ id: 'list-make', sources: [${JSON.stringify(path.join(d, 'src'))}], destDir: ${JSON.stringify(d)}, name: 'listed', format: 'zip' });`);
      const list = await c.js(`return api.archive.list(${JSON.stringify(made.path)});`);
      assert.equal(list.ok, true, list.error);
      const names = list.entries.map((e) => e.path ?? e.name);
      assert.ok(names.some((n) => n.endsWith('src/hello.txt')), `entries were ${JSON.stringify(names)}`);
    },
  },
  {
    name: 'archives: a password-protected zip asks for the password, then extracts with it',
    run: async (c) => {
      const d = sourceTree(c, 'archive-password');
      const made = await c.js(`return api.archive.compress({ id: 'pw-make', sources: [${JSON.stringify(path.join(d, 'src'))}], destDir: ${JSON.stringify(d)}, name: 'secret', format: 'zip', password: 'pw-123' });`);
      assert.equal(made.ok, true, made.error);
      const out = path.join(d, 'out');
      fs.mkdirSync(out);
      const none = await c.js(`return api.archive.extract({ id: 'pw-none', archive: ${JSON.stringify(made.path)}, destDir: ${JSON.stringify(out)}, mode: 'here' });`);
      assert.equal(none.ok, false);
      assert.equal(none.needPassword, true);
      const wrong = await c.js(`return api.archive.extract({ id: 'pw-wrong', archive: ${JSON.stringify(made.path)}, destDir: ${JSON.stringify(out)}, mode: 'here', password: 'nope' });`);
      assert.equal(wrong.needPassword, true);
      assert.equal(wrong.error, 'Wrong password');
      const right = await c.js(`return api.archive.extract({ id: 'pw-right', archive: ${JSON.stringify(made.path)}, destDir: ${JSON.stringify(out)}, mode: 'here', password: 'pw-123' });`);
      assert.equal(right.ok, true, right.error);
      assert.equal(fs.readFileSync(path.join(out, 'src', 'hello.txt'), 'utf8'), 'hello archive');
    },
  },
  {
    name: 'archives: a damaged archive reports an error and leaves no extract folder behind',
    run: async (c) => {
      const d = c.dir('archive-broken');
      const bad = c.file(d, 'broken.zip', 'this is not a zip file');
      const out = path.join(d, 'out');
      fs.mkdirSync(out);
      const r = await c.js(`return api.archive.extract({ id: 'broken', archive: ${JSON.stringify(bad)}, destDir: ${JSON.stringify(out)}, mode: 'here' });`);
      assert.equal(r.ok, false);
      assert.ok(r.error, 'an error message is expected');
      assert.deepEqual(fs.readdirSync(out), []);
    },
  },
];
