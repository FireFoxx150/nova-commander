'use strict';
// Viewer (F3), editor (F4), two-file compare and the pure helpers behind them. Runs the real renderer functions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const closeDialog = (c) => c.js(`document.querySelector('.modal-backdrop [data-cancel]').click();`);
const toastText = (c) => c.js(`return document.querySelector('#toasts').textContent;`);

module.exports = [
  {
    name: 'viewer: hexDump formats offset, hex and ASCII columns',
    run: async (c) => {
      const out = await c.js(`return hexDump(new Uint8Array([72, 105, 0, 127]));`);
      assert.match(out, /^00000000 {2}48 69 00 7f\s+Hi\.\.\n$/);
    },
  },
  {
    name: 'viewer: looksBinary is true only when a NUL byte appears',
    run: async (c) => {
      const r = await c.js(`return [looksBinary(new Uint8Array([65, 0])), looksBinary(new Uint8Array([65, 66]))];`);
      assert.deepEqual(r, [true, false]);
    },
  },
  {
    name: 'compare: lineDiff marks removed and added lines',
    run: async (c) => {
      const r = await c.js(`return lineDiff(['a', 'b', 'c'], ['a', 'x', 'c']);`);
      assert.deepEqual(r, [[' ', 'a'], ['-', 'b'], ['+', 'x'], [' ', 'c']]);
    },
  },
  {
    name: 'select by pattern: wildcardRe matches * and ? case-insensitively and escapes dots',
    run: async (c) => {
      const r = await c.js(`return [wildcardRe('*.jpg').test('A.JPG'), wildcardRe('a?c.txt').test('abc.txt'), wildcardRe('a?c.txt').test('abbc.txt'), wildcardRe('a.b').test('axb')];`);
      assert.deepEqual(r, [true, true, false, false]);
    },
  },
  {
    name: 'viewer: shows text as text, and binary files as hex, with a Text/Hex switch',
    run: async (c) => {
      const d = c.dir('viewer');
      const txt = c.file(d, 'notes.txt', 'hello\nworld');
      const bin = c.file(d, 'blob.dat', Buffer.from([0, 1, 2, 3, 65]));
      await c.js(`viewFile(${JSON.stringify(txt)});`);
      await c.poll(`document.querySelector('.viewer')?.textContent === 'hello\\nworld'`, 'text view');
      await c.js(`document.querySelector('[data-mode="hex"]').click();`);
      await c.poll(`document.querySelector('.viewer')?.textContent.startsWith('00000000')`, 'hex switch');
      await closeDialog(c);
      await c.poll(`!document.querySelector('.modal-backdrop')`, 'viewer closed');

      await c.js(`viewFile(${JSON.stringify(bin)});`);
      await c.poll(`document.querySelector('.viewer')?.textContent.startsWith('00000000')`, 'binary opens as hex');
      await closeDialog(c);
    },
  },
  {
    name: 'viewer: a missing file shows an error toast and no dialog',
    run: async (c) => {
      await c.js(`viewFile(${JSON.stringify(path.join(c.work, 'viewer', 'nope.txt'))});`);
      await c.poll(`document.querySelector('#toasts').textContent.includes('Can’t open nope.txt')`, 'error toast');
      assert.equal(await c.js(`return !!document.querySelector('.viewer');`), false);
    },
  },
  {
    name: 'editor: Ctrl+S saves the text in place and keeps the file mode',
    run: async (c) => {
      const d = c.dir('editor');
      const p = c.file(d, 'todo.txt', 'before\n');
      fs.chmodSync(p, 0o640);
      await c.js(`editFile(${JSON.stringify(p)});`);
      await c.poll(`document.querySelector('.editor')`, 'editor open');
      await c.js(`
        const ed = document.querySelector('.editor');
        ed.value = 'after\\nsecond line\\n';
        ed.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
      `);
      await c.poll(`!document.querySelector('.modal-backdrop')`, 'editor closed after save');
      assert.equal(fs.readFileSync(p, 'utf8'), 'after\nsecond line\n');
      assert.equal(fs.statSync(p).mode & 0o777, 0o640);
      assert.match(await toastText(c), /Saved todo\.txt/);
    },
  },
  {
    name: 'editor: Escape discards changes',
    run: async (c) => {
      const d = c.dir('editor-escape');
      const p = c.file(d, 'keep.txt', 'original');
      await c.js(`editFile(${JSON.stringify(p)});`);
      await c.poll(`document.querySelector('.editor')`, 'editor open');
      await c.js(`
        document.querySelector('.editor').value = 'changed';
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      `);
      await c.poll(`!document.querySelector('.modal-backdrop')`, 'editor closed');
      assert.equal(fs.readFileSync(p, 'utf8'), 'original');
    },
  },
  {
    name: 'editor: refuses binary files and files over 1 MB',
    run: async (c) => {
      const d = c.dir('editor-refuse');
      const bin = c.file(d, 'image.bin', Buffer.from([0, 9, 9]));
      const big = c.file(d, 'big.txt', Buffer.alloc((await c.js(`return VIEW_MAX`)) + 1, 'a'));
      await c.js(`editFile(${JSON.stringify(bin)});`);
      await c.poll(`document.querySelector('#toasts').textContent.includes('looks like a binary file')`, 'binary refusal');
      assert.equal(await c.js(`return !!document.querySelector('.editor');`), false);
      await c.js(`editFile(${JSON.stringify(big)});`);
      await c.poll(`document.querySelector('#toasts').textContent.includes('too large to edit')`, 'size refusal');
      assert.equal(await c.js(`return !!document.querySelector('.editor');`), false);
    },
  },
  {
    name: 'compare: two text files show removed and added rows',
    run: async (c) => {
      const d = c.dir('compare');
      const a = c.file(d, 'a.txt', 'one\ntwo\nthree');
      const b = c.file(d, 'b.txt', 'one\n2\nthree');
      await c.js(`compareFiles(${JSON.stringify(a)}, ${JSON.stringify(b)});`);
      await c.poll(`document.querySelector('.diff-row')`, 'diff rows');
      const r = await c.js(`return {
        del: [...document.querySelectorAll('.diff-del')].map((e) => e.textContent),
        add: [...document.querySelectorAll('.diff-add')].map((e) => e.textContent),
      };`);
      assert.deepEqual(r.del, ['-two']);
      assert.deepEqual(r.add, ['+2']);
      await closeDialog(c);
    },
  },
  {
    name: 'compare: refuses binary files',
    run: async (c) => {
      const d = c.dir('compare-bin');
      const a = c.file(d, 'a.bin', Buffer.from([0, 1]));
      const b = c.file(d, 'b.txt', 'text');
      await c.js(`compareFiles(${JSON.stringify(a)}, ${JSON.stringify(b)});`);
      await c.poll(`document.querySelector('#toasts').textContent.includes('works on text files')`, 'refusal toast');
      assert.equal(await c.js(`return !!document.querySelector('.diff');`), false);
    },
  },
];
