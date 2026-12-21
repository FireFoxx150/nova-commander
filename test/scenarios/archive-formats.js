'use strict';
const { lit } = require('../literal');
// Formats added to the archive browser: .tar.lz / .tlz (lzip), .tar.lzo (lzop), .zipx. Each one is listed,
// extracted and tested through the real arc:* handlers. Bare .lz and .lzo stay unlisted (7-Zip can't read them).
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const hasCmd = (cmd) => { try { execFileSync('which', [cmd], { stdio: 'ignore' }); return true; } catch { return false; } };
const call = (c, fn, args) => c.js(`return api.archive.${fn}(${lit(args)});`);
const isArchive = (c, name) => c.js(`return isArchive({ name: ${lit(name)}, isDir: false });`);

// A small tree with a plain file and an unsafe symlink (absolute target), so a tar-based format is checked for the link too.
function treeWithLink(c, name) {
  const d = c.dir(name);
  c.file(d, 'src/hello.txt', 'hello archive');
  fs.symlinkSync('/etc/hostname', path.join(d, 'src', 'escape'));
  return d;
}

// Lists, extracts and tests one archive. With `unsafeLink`, the link must be dropped and reported, not extracted.
async function checkRoundTrip(c, archive, out, { unsafeLink = true } = {}) {
  const list = await call(c, 'list', archive);
  assert.equal(list.ok, true, list.error);
  const names = list.entries.map((e) => e.path);
  assert.ok(names.some((n) => n.endsWith('src/hello.txt')), `entries were ${JSON.stringify(names)}`);

  fs.mkdirSync(out);
  const got = await call(c, 'extract', { id: `extract-${path.basename(archive)}`, archive, destDir: out, mode: 'here' });
  assert.equal(got.ok, true, got.error);
  assert.equal(fs.readFileSync(path.join(out, 'src', 'hello.txt'), 'utf8'), 'hello archive');
  if (unsafeLink) {
    assert.equal(fs.existsSync(path.join(out, 'src', 'escape')), false, 'the unsafe symlink must not be extracted');
    assert.match(got.warning || '', /unsafe symlink/i);
  }

  const tested = await call(c, 'test', { id: `test-${path.basename(archive)}`, archive });
  assert.equal(tested.ok, true, tested.error);
}

module.exports = [
  {
    name: 'archive formats: .tar.lz and .tlz (lzip) are listed, extracted with the unsafe link dropped, and tested',
    run: async (c) => {
      if (!hasCmd('lzip')) c.skip('lzip is not installed');
      const d = treeWithLink(c, 'format-tar-lz');
      const tar = path.join(d, 'bundle.tar');
      execFileSync('tar', ['-cf', tar, '-C', d, 'src']);
      execFileSync('lzip', ['-k', tar]); // bundle.tar.lz
      assert.equal(await isArchive(c, 'bundle.tar.lz'), true);
      await checkRoundTrip(c, path.join(d, 'bundle.tar.lz'), path.join(d, 'out-lz'));

      const tlz = path.join(d, 'bundle.tlz');
      fs.copyFileSync(path.join(d, 'bundle.tar.lz'), tlz);
      assert.equal(await isArchive(c, 'bundle.tlz'), true);
      await checkRoundTrip(c, tlz, path.join(d, 'out-tlz'));
    },
  },
  {
    name: 'archive formats: .tar.lzo (lzop) is listed, extracted with the unsafe link dropped, and tested',
    run: async (c) => {
      if (!hasCmd('lzop')) c.skip('lzop is not installed');
      const d = treeWithLink(c, 'format-tar-lzo');
      const tar = path.join(d, 'bundle.tar');
      execFileSync('tar', ['-cf', tar, '-C', d, 'src']);
      execFileSync('lzop', ['-f', '-o', path.join(d, 'bundle.tar.lzo'), tar]);
      assert.equal(await isArchive(c, 'bundle.tar.lzo'), true);
      await checkRoundTrip(c, path.join(d, 'bundle.tar.lzo'), path.join(d, 'out'));
    },
  },
  {
    name: 'archive formats: .tar.lz4 (lz4) is listed, extracted with the unsafe link dropped, and tested; a cut file fails the test',
    run: async (c) => {
      if (!hasCmd('lz4')) c.skip('lz4 is not installed');
      const d = treeWithLink(c, 'format-tar-lz4');
      const tar = path.join(d, 'bundle.tar');
      execFileSync('tar', ['-cf', tar, '-C', d, 'src']);
      execFileSync('lz4', ['-q', tar, path.join(d, 'bundle.tar.lz4')]);
      assert.equal(await isArchive(c, 'bundle.tar.lz4'), true);
      await checkRoundTrip(c, path.join(d, 'bundle.tar.lz4'), path.join(d, 'out'));

      const cut = path.join(d, 'cut.tar.lz4');
      fs.writeFileSync(cut, fs.readFileSync(path.join(d, 'bundle.tar.lz4')).subarray(0, 60));
      const tested = await call(c, 'test', { id: 'test-cut-lz4', archive: cut });
      assert.equal(tested.ok, false, 'a truncated .tar.lz4 must not pass the test');
    },
  },
  {
    name: 'archive formats: .arj is listed and extracted through 7-Zip',
    run: async (c) => {
      if (!hasCmd('arj')) c.skip('arj is not installed');
      const d = c.dir('format-arj');
      c.file(d, 'src/hello.txt', 'hello archive');
      execFileSync('arj', ['a', '-r', path.join(d, 'bundle.arj'), 'src'], { cwd: d, stdio: 'ignore' }); // -e would drop the folder name
      assert.equal(await isArchive(c, 'bundle.arj'), true);
      await checkRoundTrip(c, path.join(d, 'bundle.arj'), path.join(d, 'out'), { unsafeLink: false });
    },
  },
  {
    name: 'archive formats: .zipx is listed and extracted through 7-Zip like a zip',
    run: async (c) => {
      // 7-Zip reads .zipx by its contents, not its name. Only the name is new here, so this uses a plain zip.
      const d = c.dir('format-zipx');
      c.file(d, 'src/hello.txt', 'hello archive');
      execFileSync('7z', ['a', '-tzip', '-y', path.join(d, 'bundle.zip'), path.join(d, 'src')], { cwd: d, stdio: 'ignore' });
      fs.renameSync(path.join(d, 'bundle.zip'), path.join(d, 'bundle.zipx'));
      assert.equal(await isArchive(c, 'bundle.zipx'), true);
      await checkRoundTrip(c, path.join(d, 'bundle.zipx'), path.join(d, 'out'), { unsafeLink: false });
    },
  },
  {
    name: 'archive formats: bare .lz and .lzo are not listed as archives',
    run: async (c) => {
      assert.equal(await isArchive(c, 'notes.lz'), false);
      assert.equal(await isArchive(c, 'notes.lzo'), false);
      assert.equal(await isArchive(c, 'notes.tar.lz'), true);
      assert.equal(await isArchive(c, 'notes.tar.lzo'), true);
      assert.equal(await isArchive(c, 'notes.tar.lz4'), true);
    },
  },
];
