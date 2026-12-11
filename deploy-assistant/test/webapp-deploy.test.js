'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const w = require('../src/backend/webapp-builder.js');
const { WebappDeployer } = require('../src/backend/webapp-deploy.js');

function rig(healthy) {
  const calls = [];
  const d = new WebappDeployer(fs.mkdtempSync(path.join(os.tmpdir(), 'wad-')), {
    docker: async (args) => { calls.push(args.join(' ')); if (args[0] === 'version') return '27.3.1'; if (args[0] === 'logs') return 'Error: no such table'; return ''; },
    health: async () => (healthy() ? 200 : 500),
    sleep: async () => {}
  });
  return { d, calls };
}

test('a healthy deploy becomes live, and the next one replaces it after its own check', async () => {
  let ok = true;
  const { d, calls } = rig(() => ok);
  const p = w.defaultProject('Plant Swap');
  const one = await d.deploy(p);
  assert.equal(one.state, 'live');
  assert.equal(one.url, 'http://localhost:8080');
  assert.ok(calls.includes('build -t plant-swap:1 ' + path.join(d.dir('plant-swap'), 'v1')));
  assert.ok(calls.some((c) => c.startsWith('run -d --name plant-swap-app-v1 ') && c.includes('-p 127.0.0.1:8080:8080') && c.includes('-v plant-swap-data:/data plant-swap:1')));
  assert.ok(fs.existsSync(path.join(d.dir('plant-swap'), 'v1', 'Dockerfile')));
  const two = await d.deploy(p);
  assert.equal(two.version, 2);
  assert.ok(calls.indexOf('stop plant-swap-app-v1') < calls.findIndex((c) => c.startsWith('run -d --name plant-swap-app-v2')));
  const r = d.record('plant-swap');
  assert.equal(r.live, 2);
  assert.deepEqual(r.versions.map((v) => v.state), ['kept', 'live']);
});

test('a failed health check removes the new version and starts the old one again', async () => {
  let ok = true;
  const { d, calls } = rig(() => ok);
  const p = w.defaultProject('Plant Swap');
  await d.deploy(p);
  ok = false;
  const r = await d.deploy(p);
  assert.equal(r.state, 'failed');
  assert.match(r.error, /health check did not pass \(it answered 500\)\. Version 2 was removed; version 1 still serves\./);
  assert.equal(r.logTail, 'Error: no such table');
  assert.ok(calls.includes('rm -f plant-swap-app-v2'));
  assert.equal(calls[calls.length - 1], 'start plant-swap-app-v1');
  assert.equal(d.record('plant-swap').live, 1);
});

test('rolling back starts a kept version and stops the live one', async () => {
  const { d, calls } = rig(() => true);
  const p = w.defaultProject('Plant Swap');
  await d.deploy(p); await d.deploy(p);
  await d.rollback('plant-swap', 1);
  assert.deepEqual(calls.slice(-2), ['stop plant-swap-app-v2', 'start plant-swap-app-v1']);
  assert.deepEqual(d.record('plant-swap').versions.map((v) => v.state), ['live', 'kept']);
  await assert.rejects(d.rollback('plant-swap', 9), /no version 9/);
});

test('a project with problems is never built into an image', async () => {
  const { d, calls } = rig(() => true);
  const p = w.defaultProject('Plant Swap');
  p.deploy.port = 80;
  const r = await d.deploy(p);
  assert.equal(r.state, 'failed');
  assert.match(r.error, /port/);
  assert.equal(calls.length, 0);
});

test('without Docker the deploy fails with the reason and nothing is left running', async () => {
  const d = new WebappDeployer(fs.mkdtempSync(path.join(os.tmpdir(), 'wad-')), { docker: async (args) => { if (args[0] === 'version') throw new Error('Docker is not installed on this computer.'); return ''; }, health: async () => 200, sleep: async () => {} });
  const r = await d.deploy(w.defaultProject('X'));
  assert.equal(r.state, 'failed');
  assert.match(r.error, /Docker is not installed/);
  assert.equal(d.record('x').live, 0);
});

test('a deployed version keeps its project for comparing, and every deployed app is listed', async () => {
  const { d } = rig(() => true);
  const p = w.defaultProject('Plant Swap');
  await d.deploy(p);
  const back = d.versionProject('plant-swap', 1);
  assert.deepEqual(back.pages, p.pages);
  assert.throws(() => d.versionProject('plant-swap', 9), /no saved project/);
  await d.deploy(w.defaultProject('Book Club'));
  assert.deepEqual(d.apps().map((a) => a.slug).sort(), ['book-club', 'plant-swap']);
  assert.equal(d.apps().find((a) => a.slug === 'plant-swap').live, 1);
});

test('over SSH the build files are copied to the host, built there, and reachable on its network', async () => {
  const { sshTarget } = require('../src/backend/webapp-deploy.js');
  const cmds = [], copied = {};
  const fakeSsh = {
    withHost: async (inst, fn) => { assert.equal(inst.host.address, 'garden.local'); return fn({}); },
    exec: async (c, cmd, o = {}) => {
      cmds.push(cmd);
      if (cmd === 'printf %s "$HOME"') return { code: 0, out: '/home/pi', err: '' };
      if (o.input) { let b = ''; for await (const d of o.input) b += d; copied[cmd.split("tee '")[1].split("' > /dev/null")[0]] = b; return { code: 0, out: '', err: '' }; }
      if (cmd.startsWith('docker version')) return { code: 0, out: '27.3.1', err: '' };
      return { code: 0, out: '', err: '' };
    }
  };
  const target = sshTarget({ id: 'h1', name: 'Garden Pi', address: 'garden.local' }, fakeSsh);
  const seen = [];
  const d = new WebappDeployer(fs.mkdtempSync(path.join(os.tmpdir(), 'wad-')), { target, health: async (port) => { seen.push(port); return 200; }, sleep: async () => {} });
  const r = await d.deploy(w.defaultProject('Plant Swap'));
  assert.equal(r.state, 'live', r.error);
  assert.equal(r.url, 'http://garden.local:8080');
  assert.ok(copied['/home/pi/ham-web-apps/plant-swap/v1/Dockerfile'].startsWith('# Written by the web app builder'));
  assert.ok(Object.keys(copied).includes('/home/pi/ham-web-apps/plant-swap/v1/public/pages/home.html'));
  assert.ok(cmds.includes("docker 'build' '-t' 'plant-swap:1' '/home/pi/ham-web-apps/plant-swap/v1'"));
  assert.ok(cmds.some((c) => c.includes("'-p' '0.0.0.0:8080:8080'")));
  assert.ok(fs.existsSync(path.join(d.dir('plant-swap'), 'versions-ssh-h1.json')));
  assert.equal(d.record('plant-swap').live, 1);
});

test('names with quotes cannot break out of the remote command', () => {
  const { shq } = require('../src/backend/webapp-deploy.js');
  assert.equal(shq("a'b; rm -rf /"), "'a'\\''b; rm -rf /'");
});

test('pushing needs a built version and a registry name, and explains a refused sign-in', async () => {
  const calls = [];
  const d = new WebappDeployer(fs.mkdtempSync(path.join(os.tmpdir(), 'wad-')), { docker: async (a) => { calls.push(a.join(' ')); if (a[0] === 'push') throw new Error('denied: requested access to the resource is denied'); return ''; }, health: async () => 200, sleep: async () => {} });
  await d.deploy(w.defaultProject('Plant Swap'));
  await assert.rejects(d.push('plant-swap', 1, 'not a name'), /Name the image/);
  await assert.rejects(d.push('plant-swap', 4, 'ghcr.io/me/plant-swap'), /did not build/);
  await assert.rejects(d.push('plant-swap', 1, 'ghcr.io/me/plant-swap'), /docker login/);
  assert.ok(calls.includes('tag plant-swap:1 ghcr.io/me/plant-swap:1'));
});
