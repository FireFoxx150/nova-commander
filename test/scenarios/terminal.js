'use strict';
const { lit } = require('../literal');
// Terminal panel: a shell started in the current folder, the cd button, and hiding the panel.
const assert = require('node:assert/strict');
const path = require('node:path');

// Everything currently on the xterm screen and scrollback.
const screenText = (c) => c.js(`
  const b = term.xterm.buffer.active;
  let s = '';
  for (let i = 0; i < b.length; i++) s += b.getLine(i).translateToString(true) + '\\n';
  return s;
`);
const waitForText = async (c, want, label) => {
  const deadline = Date.now() + 10000;
  let text = '';
  while (Date.now() < deadline) {
    text = await screenText(c);
    if (want.every((w) => text.includes(w))) return text;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timed out waiting for ${label}; screen was:\n${text.slice(-600)}`);
};
const openIn = async (c, dir) => {
  await c.js(`const pane = activePane(); await navigate(pane, tabOf(pane), ${lit(dir)});`);
  await c.poll(`tabOf(activePane()).loaded === true && tabOf(activePane()).columns.at(-1).path === ${lit(dir)}`, 'folder loaded');
};

module.exports = [
  {
    name: 'terminal: starts a shell in the current folder and runs a command',
    run: async (c) => {
      const d = c.dir('terminal');
      await openIn(c, d);
      await c.js(`toggleTerminal(true);`);
      await c.poll(`term && term.id`, 'shell started');
      assert.equal(await c.js(`return document.querySelector('#term').hidden`), false);
      assert.equal(await c.js(`return document.querySelector('.term-dir').textContent`), d);

      // $((6*7)) keeps the typed command from matching the printed output, which is 42.
      await c.js(`api.termInput(term.id, 'echo NOVA_$((6*7)) && pwd\\r');`);
      await waitForText(c, ['NOVA_42', d], 'command output');
    },
  },
  {
    name: 'terminal: the cd button moves the shell to the current folder, even with a quote in its name',
    run: async (c) => {
      const d = c.dir(path.join('terminal-cd', "it's here"));
      await openIn(c, path.dirname(d));
      await openIn(c, d);
      await c.js(`document.querySelector('[data-term="cd"]').click();`);
      await c.js(`api.termInput(term.id, 'echo NOVA_$((1+1))_$(pwd)\\r');`);
      await waitForText(c, [`NOVA_2_${d}`], 'the shell in the folder');
    },
  },
  {
    name: 'terminal: hiding the panel keeps the shell running',
    run: async (c) => {
      await c.js(`toggleTerminal(false);`);
      assert.equal(await c.js(`return document.querySelector('#term').hidden`), true);
      assert.equal(await c.js(`return !!(term && term.id)`), true);
    },
  },
];
