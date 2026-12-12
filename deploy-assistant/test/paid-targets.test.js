'use strict';
// Paid deploy targets. Nothing here reaches Fly.io: flyctl and the health check are fakes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const builder = require('../src/backend/webapp-builder');
const paid = require('../src/backend/paid-targets');

const opts = { app: 'plant-swap', region: 'ams', token: 'fo1_' + 'x'.repeat(40) };
function setup(o = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'paid-'));
  const calls = [];
  const runner = (token) => async (args, ro = {}) => { calls.push({ token, args, cwd: ro.cwd }); if (o.fail && args[0] === o.fail) throw new Error('flyctl ' + args[0] + ' failed'); if (args[0] === 'apps' && args[1] === 'list') return JSON.stringify(o.apps || []); if (args[0] === 'volumes' && args[1] === 'list') return JSON.stringify(o.volumes || []); return 'ok'; };
  const health = o.health || (async () => 200);
  const conf = new paid.Confirmations(o.now);
  const d = new paid.FlyDeployer(root, { runner, health, sleep: async () => {}, confirmations: conf, tries: 2 });
  return { root, calls, d, conf };
}
function project() { const p = builder.defaultProject('Plant Swap'); return p; }

test('the estimate names each billed item, the total and where to check today\'s price', () => {
  const e = paid.estimate('fly');
  assert.equal(e.name, 'Fly.io');
  assert.equal(e.usdMonth, 2.09);
  assert.equal(e.lines.length, 2);
  assert.match(e.pricingUrl, /^https:\/\/fly\.io\//);
  assert.match(e.note, /estimate/i);
  assert.throws(() => paid.estimate('nowhere'), /no paid target/);
});

test('without a confirmation nothing runs, not even flyctl', async () => {
  const { d, calls } = setup();
  await assert.rejects(d.deploy(project(), opts, null), /Tick that you understand/);
  await assert.rejects(d.deploy(project(), opts, { id: 'made-up', understood: true }), /already used or never given/);
  const q = d.quote(opts.app);
  await assert.rejects(d.deploy(project(), opts, { id: q.confirmId, understood: false }), /Tick/);
  assert.equal(calls.length, 0);
});

test('a confirmation is used once, for its own app, and runs out after 15 minutes', async () => {
  let now = 0;
  const { d, calls } = setup({ now: () => now });
  const q = d.quote(opts.app);
  const r = await d.deploy(project(), opts, { id: q.confirmId, understood: true });
  assert.equal(r.state, 'live');
  const before = calls.length;
  await assert.rejects(d.deploy(project(), opts, { id: q.confirmId, understood: true }), /already used/);
  const other = d.quote('another-app');
  await assert.rejects(d.deploy(project(), opts, { id: other.confirmId, understood: true }), /another target or app/);
  const old = d.quote(opts.app); now += paid.QUOTE_TTL + 1;
  await assert.rejects(d.deploy(project(), opts, { id: old.confirmId, understood: true }), /over 15 minutes/);
  assert.equal(calls.length, before);
});

test('a confirmed deploy creates the app and volume once, deploys a numbered version and checks its health', async () => {
  const { d, calls, root } = setup();
  const q = d.quote(opts.app);
  const steps = [];
  const r = await d.deploy(project(), opts, { id: q.confirmId, understood: true }, { step: (k) => steps.push(k) });
  assert.equal(r.state, 'live');
  assert.equal(r.url, 'https://plant-swap.fly.dev');
  assert.deepEqual(steps, ['check', 'build', 'account', 'app', 'volume', 'deploy', 'health']);
  const args = calls.map((c) => c.args.slice(0, 2).join(' '));
  assert.deepEqual(args, ['version', 'apps list', 'apps create', 'volumes list', 'volumes create', 'deploy --app']);
  const dep = calls.find((c) => c.args[0] === 'deploy').args;
  assert.ok(dep.includes('--image-label') && dep.includes('v1'));
  assert.ok(calls.every((c) => c.token === opts.token));
  const toml = fs.readFileSync(path.join(root, 'plant-swap', 'fly-plant-swap-v1', 'fly.toml'), 'utf8');
  assert.match(toml, /app = "plant-swap"/);
  assert.match(toml, /path = "\/healthz"/);
  assert.match(toml, /memory = "256mb"/);
  assert.doesNotMatch(toml, new RegExp(opts.token));
});

test('an app and volume that already exist are not created again', async () => {
  const { d, calls } = setup({ apps: [{ Name: 'plant-swap' }], volumes: [{ Name: 'plant_swap_data' }] });
  const q = d.quote(opts.app);
  await d.deploy(project(), opts, { id: q.confirmId, understood: true });
  assert.ok(!calls.some((c) => c.args[1] === 'create'));
});

test('a failed health check puts the previous version back', async () => {
  let ok = true;
  const { d, calls } = setup({ health: async () => (ok ? 200 : 500) });
  await d.deploy(project(), opts, { id: d.quote(opts.app).confirmId, understood: true });
  ok = false;
  const r = await d.deploy(project(), opts, { id: d.quote(opts.app).confirmId, understood: true });
  assert.equal(r.state, 'failed');
  assert.match(r.error, /Version 1 was started again/);
  const last = calls[calls.length - 1].args;
  assert.ok(last.includes('registry.fly.io/plant-swap:v1'));
  assert.equal(d.record('plant-swap', opts.app).live, 1);
});

test('a flyctl failure is reported and the version is marked failed', async () => {
  const { d } = setup({ fail: 'deploy' });
  const r = await d.deploy(project(), opts, { id: d.quote(opts.app).confirmId, understood: true });
  assert.equal(r.state, 'failed');
  assert.match(r.error, /flyctl deploy failed/);
});

test('bad names are refused before the confirmation is spent', async () => {
  const { d } = setup();
  const q = d.quote(opts.app);
  await assert.rejects(d.deploy(project(), { ...opts, app: 'Bad Name' }, { id: q.confirmId, understood: true }), /app name/);
  await assert.rejects(d.deploy(project(), { ...opts, region: 'europe' }, { id: q.confirmId, understood: true }), /region/);
  const r = await d.deploy(project(), opts, { id: q.confirmId, understood: true });
  assert.equal(r.state, 'live');
});

test('stopping needs no confirmation because it lowers the bill; restoring needs one', async () => {
  const { d, calls } = setup();
  await d.deploy(project(), opts, { id: d.quote(opts.app).confirmId, understood: true });
  await d.deploy(project(), opts, { id: d.quote(opts.app).confirmId, understood: true });
  await assert.rejects(d.rollback('plant-swap', 1, opts, null), /Tick/);
  const r = await d.rollback('plant-swap', 1, opts, { id: d.quote(opts.app).confirmId, understood: true });
  assert.equal(r.live, 1);
  await d.stop('plant-swap', opts);
  assert.deepEqual(calls[calls.length - 1].args.slice(0, 3), ['scale', 'count', '0']);
  assert.equal(d.record('plant-swap', opts.app).live, 0);
});

test('the runner keeps the token out of logs and error text', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'backend', 'paid-targets.js'), 'utf8');
  assert.match(src, /FLY_API_TOKEN: token/);
  assert.match(src, /split\(token\)\.join\('…'\)/);
  assert.match(src, /token \? String\(t\)\.split/);
});
