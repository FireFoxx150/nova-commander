'use strict';
const { lit } = require('../literal');
// Quick Look (Space): a preview you step through with the arrow keys.
const assert = require('node:assert/strict');

const key = (c, k) => c.js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ${lit(k)}, bubbles: true }));`);

module.exports = [
  {
    name: 'quick look: steps through a folder with the arrow keys and closes on Escape',
    run: async (c) => {
      const d = c.dir('quicklook');
      c.file(d, 'a.txt', 'alpha');
      c.file(d, 'b.txt', 'bravo');
      c.file(d, 'c.txt', 'charlie');
      await c.js(`const pane = activePane(); await navigate(pane, tabOf(pane), ${lit(d)});`);
      await c.poll(`tabOf(activePane()).columns.length > 0 && visible(tabOf(activePane()), tabOf(activePane()).columns.at(-1)).length === 3`, 'folder listed');

      await c.js(`quickLook();`);
      await c.poll(`document.querySelector('.ql-pos')?.textContent === '1 of 3'`, 'first item');
      await c.poll(`!document.querySelector('.ql-wait')`, 'preview loaded');
      assert.equal(await c.js(`return document.querySelector('.ql-name').textContent;`), 'a.txt');

      await key(c, 'ArrowRight');
      await c.poll(`document.querySelector('.ql-name')?.textContent === 'b.txt'`, 'second item');
      await key(c, 'ArrowLeft');
      await key(c, 'ArrowLeft');
      await c.poll(`document.querySelector('.ql-name')?.textContent === 'c.txt'`, 'wraps to the last item');

      await key(c, 'Escape');
      await c.poll(`!document.querySelector('.ql')`, 'closed');
    },
  },
  {
    name: 'quick look: does nothing in an empty folder',
    run: async (c) => {
      const d = c.dir('quicklook-empty');
      await c.js(`const pane = activePane(); await navigate(pane, tabOf(pane), ${lit(d)});`);
      await c.poll(`tabOf(activePane()).loaded === true`, 'folder loaded');
      await c.js(`quickLook();`);
      assert.equal(await c.js(`return !!document.querySelector('.ql');`), false);
    },
  },
  {
    name: 'font samples: the sample uses the loaded family and the big variant lists every glyph',
    run: async (c) => {
      const html = await c.js(`return [fontSampleHtml('nova-font-1'), fontSampleHtml('nova-font-1', true)];`);
      assert.match(html[0], /font-family:'nova-font-1'/);
      assert.doesNotMatch(html[0], /fs-chars/);
      assert.match(html[1], /class="font-sample big"/);
      assert.match(html[1], /fs-chars/);
    },
  },
];
