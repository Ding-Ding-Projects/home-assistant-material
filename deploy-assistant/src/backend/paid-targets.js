'use strict';
// Web app builder: deploy targets that cost money. Today that is Fly.io.
//
// Rule: nothing here spends money unless the person confirmed it in the app. The page asks
// for a quote first; the quote says what will be billed and roughly how much, and gives a
// one-time confirmation id. Only a deploy that brings back that id, unused, unexpired and
// for the same target and app, with the person's own tick, can run a command that creates
// anything billable. Stopping, which lowers the bill, needs no confirmation.
//
// The price is not fetched: the figures below are Fly.io's list prices when this was
// written, shown as an estimate with a link to Fly.io's own pricing page to check today's.
// Deploying uses Fly.io's own command-line tool (flyctl) with a token the person pastes;
// this app signs up for nothing and never stores a card. Tests pass a fake runner.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const builder = require('./webapp-builder');

const QUOTE_TTL = 15 * 60 * 1000;
const PAID_TARGETS = {
  fly: {
    id: 'fly', name: 'Fly.io', pricingUrl: 'https://fly.io/docs/about/pricing/', tokenHelp: 'An access token from the Fly.io dashboard or from flyctl tokens create org.',
    // List prices when this was written (December 2026), in US dollars a month. Estimates only.
    lines: [
      { what: 'One machine: a shared CPU and 256 MB of memory, running all month', usdMonth: 1.94 },
      { what: 'One 1 GB volume for the app\'s data', usdMonth: 0.15 }
    ],
    plus: 'plus outbound traffic beyond Fly.io\'s allowance, billed by Fly.io',
    billedBy: 'Fly.io bills the account the token belongs to, while the machine and the volume exist.'
  }
};

/** What a deploy to target would cost, as an estimate the person must confirm. */
function estimate(targetId) {
  const t = PAID_TARGETS[targetId];
  if (!t) throw new Error('There is no paid target named ' + targetId + '.');
  const total = Math.round(t.lines.reduce((n, l) => n + l.usdMonth, 0) * 100) / 100;
  return { target: t.id, name: t.name, lines: t.lines.map((l) => ({ ...l })), usdMonth: total, plus: t.plus, billedBy: t.billedBy, pricingUrl: t.pricingUrl, asOf: '2026-12', note: 'An estimate from ' + t.name + '\'s list prices when this app was written. ' + t.name + '\'s pricing page has today\'s.' };
}

/** One-time confirmations: issued with a quote, used once by the deploy it was for. */
class Confirmations {
  constructor(now = () => Date.now()) { this.now = now; this.open = new Map(); }
  quote(targetId, app) {
    const e = estimate(targetId);
    const id = crypto.randomUUID();
    this.open.set(id, { target: targetId, app: String(app || ''), usdMonth: e.usdMonth, at: this.now() });
    for (const [k, v] of this.open) if (this.now() - v.at > QUOTE_TTL) this.open.delete(k);
    return { ...e, app: String(app || ''), confirmId: id, expiresInMinutes: QUOTE_TTL / 60000 };
  }
  // Throws unless id is an open quote for this target and app, then closes it.
  consume(id, targetId, app, understood) {
    if (understood !== true) throw new Error('Tick that you understand ' + (PAID_TARGETS[targetId] || { name: 'the provider' }).name + ' will bill you. Nothing was deployed.');
    const q = this.open.get(id);
    if (!q) throw new Error('That cost confirmation was already used or never given. Look at the cost again and confirm it. Nothing was deployed.');
    this.open.delete(id);
    if (this.now() - q.at > QUOTE_TTL) throw new Error('That cost confirmation is over 15 minutes old. Look at the cost again and confirm it. Nothing was deployed.');
    if (q.target !== targetId || q.app !== String(app || '')) throw new Error('That cost confirmation was for another target or app. Nothing was deployed.');
    return q;
  }
}

const APP = /^[a-z][a-z0-9-]{1,61}[a-z0-9]$/;
const REGION = /^[a-z]{3}$/;
function checkFly(o) {
  if (!APP.test(String(o.app || ''))) throw new Error('The Fly.io app name is lower-case letters, numbers and dashes, 3 to 63 long, such as plant-swap.');
  if (!REGION.test(String(o.region || ''))) throw new Error('The region is a three-letter Fly.io code, such as ams, iad or syd.');
  if (typeof o.token !== 'string' || o.token.length < 20 || /[\s]/.test(o.token)) throw new Error('Paste a Fly.io access token.');
}

/** fly.toml for one web app project: one small machine, its health check and its data volume. */
function flyToml(project, o) {
  const port = project.deploy.port;
  return [
    '# Written by the web app builder in Deploy Assistant. Edit the project, not this file.',
    'app = "' + o.app + '"',
    'primary_region = "' + o.region + '"',
    '',
    '[http_service]',
    '  internal_port = ' + port,
    '  force_https = true',
    '  auto_stop_machines = "off"',
    '  min_machines_running = 1',
    '',
    '  [[http_service.checks]]',
    '    method = "GET"',
    '    path = "/healthz"',
    '    interval = "15s"',
    '    timeout = "4s"',
    '    grace_period = "10s"',
    '',
    '[[vm]]',
    '  cpu_kind = "shared"',
    '  cpus = 1',
    '  memory = "256mb"',
    '',
    '[mounts]',
    '  source = "' + o.app.replace(/-/g, '_') + '_data"',
    '  destination = "/data"',
    ''
  ].join('\n');
}

// flyctl, run with the token in its environment only; the token is never written to a file or log.
function flyRunner(token, o = {}) {
  const { spawn } = require('node:child_process');
  const hide = (t) => (token ? String(t).split(token).join('…') : String(t));
  return (args, opts = {}) => new Promise((resolve, reject) => {
    const c = spawn(o.bin || 'flyctl', args, { cwd: opts.cwd, windowsHide: true, env: { ...process.env, ...(token ? { FLY_API_TOKEN: token } : {}), FLY_NO_UPDATE_CHECK: '1' } });
    let out = '', err = '';
    const line = (d) => { if (opts.log) String(d).split(/\r?\n/).filter(Boolean).forEach((l) => opts.log('  ' + hide(l))); };
    c.stdout.on('data', (d) => { out += d; line(d); });
    c.stderr.on('data', (d) => { err += d; line(d); });
    c.on('error', (e) => reject(e.code === 'ENOENT' ? new Error('flyctl, Fly.io\'s command-line tool, is not installed on this computer. Install it from Fly.io, then try again.') : e));
    c.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error('flyctl ' + args[0] + ' stopped with code ' + code + (err.trim() ? ': ' + hide(err.trim().split('\n').slice(-2).join(' | ')) : '') + '.'))));
  });
}

class FlyDeployer {
  constructor(root, o = {}) {
    this.root = root;
    this.confirmations = o.confirmations || new Confirmations();
    this.runner = o.runner || ((token) => flyRunner(token));
    this.health = o.health || (async (url) => { try { const r = await fetch(url + '/healthz', { signal: AbortSignal.timeout(8000) }); return r.status; } catch { return 0; } });
    this.sleep = o.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.tries = o.tries || 5;
  }
  recordFile(slug, app) { return path.join(this.root, slug, 'versions-fly-' + app + '.json'); }
  record(slug, app) { try { return JSON.parse(fs.readFileSync(this.recordFile(slug, app), 'utf8')); } catch { return { live: 0, versions: [] }; } }
  write(slug, app, r) { const f = this.recordFile(slug, app); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(r, null, 2)); fs.renameSync(f + '.tmp', f); }
  quote(app) { return this.confirmations.quote('fly', app); }
  // flyctl's version needs no token.
  async version() { return (await this.runner('')(['version'])).split('\n')[0]; }

  /**
   * Deploys one numbered version. confirm is { id, understood } from the cost confirmation;
   * without it nothing runs, not even flyctl.
   */
  async deploy(project, o, confirm, cb = {}) {
    checkFly(o);
    this.confirmations.consume(confirm && confirm.id, 'fly', o.app, confirm && confirm.understood);
    const step = cb.step || (() => {}), log = cb.log || (() => {});
    const fly = this.runner(o.token);
    const slug = project.slug, rec = this.record(slug, o.app);
    const n = (rec.versions.reduce((m, v) => Math.max(m, v.n), 0) || 0) + 1;
    const entry = { n, at: new Date().toISOString(), state: 'building', app: o.app, region: o.region };
    rec.versions.push(entry); this.write(slug, o.app, rec);
    const done = (state, extra) => { Object.assign(entry, { state }, extra || {}); this.write(slug, o.app, rec); return { version: n, ...entry }; };
    step('check', 'Check the project');
    const problems = builder.validate(project);
    if (problems.length) return done('failed', { error: 'Fix the project first: ' + problems[0].text });
    try {
      step('build', 'Build the app');
      const out = path.join(this.root, slug, 'fly-' + o.app + '-v' + n);
      fs.mkdirSync(out, { recursive: true });
      for (const [file, text] of Object.entries(builder.build(project, { version: n }))) { const f = path.join(out, ...file.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
      fs.writeFileSync(path.join(out, 'fly.toml'), flyToml(project, o));
      step('account', 'Check flyctl and the token');
      await fly(['version'], { log });
      const apps = await fly(['apps', 'list', '--json'], { log: () => {} }).then((t) => { try { return JSON.parse(t); } catch { return []; } });
      if (!apps.some((a) => a.Name === o.app || a.name === o.app)) {
        step('app', 'Create the app ' + o.app + ' on Fly.io');
        await fly(['apps', 'create', o.app, '--yes'], { log });
      }
      const vols = await fly(['volumes', 'list', '--app', o.app, '--json'], { log: () => {} }).then((t) => { try { return JSON.parse(t); } catch { return []; } });
      const volName = o.app.replace(/-/g, '_') + '_data';
      if (!vols.some((v) => v.Name === volName || v.name === volName)) {
        step('volume', 'Create the 1 GB data volume');
        await fly(['volumes', 'create', volName, '--app', o.app, '--region', o.region, '--size', '1', '--yes'], { log });
      }
      step('deploy', 'Build, push and start version ' + n + ' on Fly.io');
      await fly(['deploy', '--app', o.app, '--config', path.join(out, 'fly.toml'), '--local-only', '--image-label', 'v' + n, '--ha=false', '--yes'], { cwd: out, log });
      step('health', 'Health check');
      const url = 'https://' + o.app + '.fly.dev';
      let status = 0;
      for (let i = 0; i < this.tries; i++) { await this.sleep(i ? 4000 : 2000); status = await this.health(url); log('  GET ' + url + '/healthz → ' + (status || 'no answer') + ' (' + (i + 1) + ' of ' + this.tries + ')'); if (status === 200) break; }
      if (status !== 200) {
        const prev = rec.live;
        // Putting back the version that already ran adds nothing to the bill: same machine, same volume.
        if (prev) { step('restore', 'Start version ' + prev + ' again'); await fly(['deploy', '--app', o.app, '--config', path.join(out, 'fly.toml'), '--image', 'registry.fly.io/' + o.app + ':v' + prev, '--ha=false', '--yes'], { cwd: out, log }).catch((e) => log('  ' + e.message)); }
        return done('failed', { error: 'The health check did not pass' + (status ? ' (it answered ' + status + ')' : '') + '.' + (prev ? ' Version ' + prev + ' was started again.' : ' The machine is still on Fly.io and is billed; use Stop on Fly.io to stop it.') });
      }
      rec.versions.forEach((x) => { if (x.state === 'live') x.state = 'kept'; });
      rec.live = n;
      return done('live', { url, target: 'Fly.io' });
    } catch (e) {
      return done('failed', { error: e.message });
    }
  }

  /** Puts an earlier version back. It needs a fresh confirmation, like any deploy. */
  async rollback(slug, to, o, confirm, cb = {}) {
    checkFly(o);
    this.confirmations.consume(confirm && confirm.id, 'fly', o.app, confirm && confirm.understood);
    const rec = this.record(slug, o.app), v = rec.versions.find((x) => x.n === to);
    if (!v || !['live', 'kept'].includes(v.state)) throw new Error('Version ' + to + ' never ran on Fly.io, so it cannot be restored.');
    const out = path.join(this.root, slug, 'fly-' + o.app + '-v' + to);
    await this.runner(o.token)(['deploy', '--app', o.app, '--config', path.join(out, 'fly.toml'), '--image', 'registry.fly.io/' + o.app + ':v' + to, '--ha=false', '--yes'], { cwd: out, log: cb.log });
    rec.versions.forEach((x) => { if (x.state === 'live') x.state = 'kept'; });
    v.state = 'live'; rec.live = to; this.write(slug, o.app, rec);
    return { live: to };
  }

  /** Stops every machine of the app: the machine bill stops; the volume stays (and is billed) until removed on Fly.io. */
  async stop(slug, o, cb = {}) {
    checkFly(o);
    await this.runner(o.token)(['scale', 'count', '0', '--app', o.app, '--yes'], { log: cb.log });
    const rec = this.record(slug, o.app);
    rec.versions.forEach((x) => { if (x.state === 'live') x.state = 'kept'; });
    rec.live = 0; this.write(slug, o.app, rec);
    return { live: 0 };
  }
}

module.exports = { PAID_TARGETS, estimate, Confirmations, FlyDeployer, flyToml, flyRunner, checkFly, QUOTE_TTL };
