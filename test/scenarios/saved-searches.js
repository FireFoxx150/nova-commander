'use strict';
const { lit } = require('../literal');
// Saved searches: save the current search to the sidebar, open it again (it runs again), and delete it from the context menu.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = [
  {
    name: 'saved searches: save, reopen (runs again with its filters), and delete from the context menu',
    run: async (c) => {
      const d = c.dir('saved-searches');
      c.file(d, 'alpha-report.txt', 'a');
      c.file(d, 'report-old.md', 'b');
      c.file(d, 'other.txt', 'c');

      // Save: the search bar's star button asks for a name, pre-filled with the query.
      await c.js(`const p0 = state.panes[0]; await navigate(p0, tabOf(p0), ${lit(d)}); openSearch(p0); p0.sInput.value = 'report'; p0.search.opts.matchCase = true; document.querySelector('.s-save').click();`);
      await c.poll(`document.querySelector('.modal-backdrop .m-input')`, 'save dialog open');
      assert.equal(await c.js(`return document.querySelector('.modal-backdrop .m-input').value;`), 'report');
      await c.js(`document.querySelector('.modal-backdrop .m-input').value = 'Reports'; document.querySelector('[data-submit]').click();`);
      await c.poll(`document.querySelector('[data-saved-search="0"]')`, 'sidebar entry listed');
      assert.equal(await c.js(`return document.querySelector('[data-saved-search="0"] .si-name').textContent;`), 'Reports');
      await c.poll(`JSON.parse(localStorage.getItem('nova-state') || '{}').savedSearches?.length === 1`, 'saved search written to storage');
      const stored = await c.js(`return JSON.parse(localStorage.getItem('nova-state')).savedSearches[0];`);
      assert.deepEqual(Object.keys(stored).sort(), ['name', 'opts', 'query', 'root'], 'an entry keeps the query, filters and folder, not results');
      assert.equal(stored.root, d);
      assert.equal(stored.query, 'report');
      assert.equal(stored.opts.matchCase, true);

      // Reopen: a file added after saving shows up, so the search ran again. The filter comes back too.
      c.file(d, 'report-new.txt', 'n');
      await c.js(`closeSearch(state.panes[0]); state.panes[0].search.opts.matchCase = false; document.querySelector('[data-saved-search="0"]').click();`);
      await c.poll(`state.panes[0].search.open && state.panes[0].search.done && !state.panes[0].search.running`, 'saved search finished');
      const names = await c.js(`return state.panes[0].search.results.map((e) => e.name).sort();`);
      assert.deepEqual(names, ['alpha-report.txt', 'report-new.txt', 'report-old.md']);
      assert.equal(await c.js(`return state.panes[0].search.opts.matchCase;`), true, 'the saved filters are restored');
      assert.equal(await c.js(`return state.panes[0].sInput.value;`), 'report');

      // Delete from the context menu: the entry goes from the state, the storage and the sidebar.
      await c.js(`document.querySelector('[data-saved-search="0"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));`);
      await c.poll(`!document.querySelector('#ctxmenu').hidden`, 'context menu open');
      await c.js(`[...document.querySelectorAll('#ctxmenu .mi')].find((m) => m.textContent.includes('Delete')).click();`);
      await c.poll(`!document.querySelector('[data-saved-search]')`, 'sidebar entry removed');
      assert.equal(await c.js(`return state.savedSearches.length;`), 0);
      await c.poll(`JSON.parse(localStorage.getItem('nova-state') || '{}').savedSearches?.length === 0`, 'deletion written to storage');
      await c.js(`closeSearch(state.panes[0]);`);
    },
  },
];
