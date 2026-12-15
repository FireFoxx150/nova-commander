'use strict';
// removeEscapingLinks (main.js): after extraction, any symlink that is absolute or points outside the
// extracted folder is deleted and reported. Exercised through arc:extract, the only caller.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

module.exports = [
  {
    name: 'unsafe links: tar symlinks that escape the folder are removed, safe ones are kept',
    run: async (c) => {
      const d = c.dir('symlinks-tar');
      const tree = path.join(d, 'tree');
      c.file(tree, 'file.txt', 'real');
      c.file(tree, 'sub/inner.txt', 'deep');
      fs.symlinkSync('file.txt', path.join(tree, 'ok'));           // safe: stays inside
      fs.symlinkSync('sub/inner.txt', path.join(tree, 'okdeep'));  // safe: stays inside
      fs.symlinkSync('/etc/hostname', path.join(tree, 'abs'));     // absolute
      fs.symlinkSync('../../..', path.join(tree, 'up'));           // climbs out of the folder
      fs.symlinkSync('../../../..', path.join(tree, 'sub', 'deep')); // climbs out from a subfolder
      const archive = path.join(d, 'links.tar');
      execFileSync('tar', ['-cf', archive, '-C', tree, '.']);

      const out = path.join(d, 'out');
      fs.mkdirSync(out);
      const r = await c.js(`return api.archive.extract({ id: 'links-tar', archive: ${JSON.stringify(archive)}, destDir: ${JSON.stringify(out)}, mode: 'folder' });`);
      assert.equal(r.ok, true, r.error);
      const root = r.path;
      assert.match(r.warning, /^Skipped unsafe symlinks: /);
      for (const bad of ['abs', 'up', 'sub/deep']) assert.ok(!fs.existsSync(path.join(root, bad)) && !isLink(path.join(root, bad)), `${bad} should be removed`);
      assert.equal(fs.readlinkSync(path.join(root, 'ok')), 'file.txt');
      assert.equal(fs.readFileSync(path.join(root, 'okdeep'), 'utf8'), 'deep');
      assert.equal(fs.readFileSync(path.join(root, 'file.txt'), 'utf8'), 'real');
    },
  },
  {
    name: 'unsafe links: a zip with an escaping symlink extracts the rest and names the skipped link',
    run: async (c) => {
      const d = c.dir('symlinks-zip');
      const tree = path.join(d, 'tree');
      c.file(tree, 'ok.txt', 'fine');
      fs.symlinkSync('/etc/passwd', path.join(tree, 'evil'));
      const archive = path.join(d, 'links.zip');
      execFileSync('zip', ['-q', '-r', '-y', archive, '.'], { cwd: tree });

      const out = path.join(d, 'out');
      fs.mkdirSync(out);
      const r = await c.js(`return api.archive.extract({ id: 'links-zip', archive: ${JSON.stringify(archive)}, destDir: ${JSON.stringify(out)}, mode: 'folder' });`);
      assert.equal(r.ok, true, r.error);
      assert.match(r.warning, /Skipped unsafe symlink: evil/);
      assert.equal(fs.readFileSync(path.join(r.path, 'ok.txt'), 'utf8'), 'fine');
      assert.ok(!isLink(path.join(r.path, 'evil')), 'the escaping link must not exist');
    },
  },
];

function isLink(p) {
  try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; }
}
