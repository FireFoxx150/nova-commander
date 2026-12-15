'use strict';
// Runs inside Electron's main process (started by test/run.test.js). It loads the real main.js with a scratch
// profile, waits for the real window (real preload, real renderer), then runs each scenario against it.
// Results go to NOVA_TEST_RESULTS as JSON. Nothing here reads or writes the user's home folder: HOME and the
// XDG folders are set by the runner to a scratch directory.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const SCRATCH = process.env.NOVA_TEST_SCRATCH;
const RESULTS = process.env.NOVA_TEST_RESULTS;
const WORK = path.join(SCRATCH, 'work');
const SCENARIO_TIMEOUT = 60000;

class Skip extends Error {}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Ask the window's renderer, using the real preload bridge (`api`) and the renderer's own functions.
function makeContext(win) {
  const js = (code) => win.webContents.executeJavaScript(`(async () => {\n${code}\n})()`, true);
  const poll = async (expr, label, ms = 10000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await js(`return !!(${expr});`)) return;
      await sleep(50);
    }
    throw new Error(`timed out waiting for: ${label}`);
  };
  const dir = (name) => {
    const d = path.join(WORK, name);
    fs.rmSync(d, { recursive: true, force: true });
    fs.mkdirSync(d, { recursive: true });
    return d;
  };
  const file = (folder, rel, content) => {
    const p = path.join(folder, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
    return p;
  };
  // Closes any dialog or Quick Look left open, so one scenario can't break the next.
  const reset = () => js(`
    document.querySelectorAll('.modal-backdrop').forEach((b) => (b.close ? b.close() : b.remove()));
    document.querySelectorAll('.ql').forEach((b) => (b.close ? b.close() : b.remove()));
  `);
  return { js, poll, dir, file, reset, skip: (why) => { throw new Skip(why); }, scratch: SCRATCH, work: WORK, home: path.join(SCRATCH, 'home') };
}

async function waitForWindow() {
  for (let i = 0; i < 400; i++) {
    const w = BrowserWindow.getAllWindows()[0];
    if (w && !w.webContents.isLoading()) {
      const ready = await w.webContents.executeJavaScript(
        'typeof navigate === "function" && typeof activePane === "function" && !!activePane().tabs && tabOf(activePane()).loaded === true',
      ).catch(() => false);
      if (ready) return w;
    }
    await sleep(50);
  }
  throw new Error('the Nova Commander window never finished loading');
}

async function main() {
  if (!SCRATCH || !RESULTS) throw new Error('NOVA_TEST_SCRATCH and NOVA_TEST_RESULTS must be set');
  fs.mkdirSync(WORK, { recursive: true });
  app.setPath('userData', path.join(SCRATCH, 'config', 'Nova Commander'));
  // main.js opens the folder named on the command line; point it at the scratch work folder.
  process.argv = [process.execPath, WORK];
  require(path.resolve(__dirname, '..', 'main.js'));

  await app.whenReady();
  const win = await waitForWindow();
  const ctx = makeContext(win);
  const scenarios = require('./scenarios');
  const results = [];
  for (const s of scenarios) {
    let result;
    try {
      await Promise.race([
        s.run(ctx),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`no result within ${SCENARIO_TIMEOUT / 1000} s`)), SCENARIO_TIMEOUT)),
      ]);
      result = { name: s.name, ok: true };
    } catch (e) {
      result = e instanceof Skip ? { name: s.name, skip: e.message } : { name: s.name, ok: false, error: String((e && e.stack) || e) };
    }
    results.push(result);
    await ctx.reset().catch(() => {});
  }
  fs.writeFileSync(RESULTS, JSON.stringify(results, null, 2));
}

main()
  .catch((e) => {
    fs.writeFileSync(RESULTS, JSON.stringify([{ name: 'harness', ok: false, error: String((e && e.stack) || e) }], null, 2));
  })
  .finally(() => app.quit());
