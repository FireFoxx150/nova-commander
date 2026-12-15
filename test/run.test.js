'use strict';
// `npm test`. Starts Electron once on a scratch profile (test/harness.js), then reports each scenario as a test.
// Nothing touches the real home folder: HOME and every XDG folder point into a fresh temp directory.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const electron = require('electron'); // under plain Node this is the path to the Electron binary
const scenarios = require('./scenarios');

let running = null;
function runHarness() {
  if (!running) running = runElectron();
  return running;
}

async function runElectron() {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-test-'));
  const home = path.join(scratch, 'home');
  fs.mkdirSync(home);
  // Refuse to run if the scratch home could be the real one.
  assert.notEqual(path.resolve(home), path.resolve(os.homedir()));
  const resultsFile = path.join(scratch, 'results.json');
  const env = { ...process.env, HOME: home, SHELL: '/bin/bash', NOVA_TEST_SCRATCH: scratch, NOVA_TEST_RESULTS: resultsFile };
  for (const k of Object.keys(env)) if (/^XDG_/.test(k)) delete env[k];
  Object.assign(env, {
    XDG_CONFIG_HOME: path.join(scratch, 'config'),
    XDG_DATA_HOME: path.join(scratch, 'data'),
    XDG_CACHE_HOME: path.join(scratch, 'cache'),
    XDG_STATE_HOME: path.join(scratch, 'state'),
  });

  const child = spawn(electron, ['--ozone-platform=headless', '--disable-gpu', path.join(__dirname, 'harness.js')], {
    env,
    cwd: path.resolve(__dirname, '..'),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const timer = setTimeout(() => child.kill('SIGKILL'), 10 * 60 * 1000);
  const code = await new Promise((resolve) => child.on('close', resolve));
  clearTimeout(timer);

  let results;
  if (fs.existsSync(resultsFile)) results = JSON.parse(fs.readFileSync(resultsFile, 'utf8'));
  else results = [{ name: 'harness', ok: false, error: `Electron exited with code ${code} before writing results.\n${log.slice(-4000)}` }];
  if (!process.env.NOVA_TEST_KEEP) fs.rmSync(scratch, { recursive: true, force: true });
  else console.log(`kept scratch folder: ${scratch}`);
  return results;
}

for (const s of scenarios) {
  test(s.name, async (t) => {
    const results = await runHarness();
    const r = results.find((x) => x.name === s.name);
    if (!r) assert.fail(results.find((x) => x.name === 'harness')?.error || `no result for "${s.name}"`);
    if (r.skip) return t.skip(r.skip);
    if (!r.ok) assert.fail(r.error);
  });
}
