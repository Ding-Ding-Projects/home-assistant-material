'use strict';
// Deploys a web app project to Docker on this computer. Every deploy is a numbered version
// with its own image (slug:N) and container (slug-app-vN). The new version replaces the
// live one only after its health check passes; if it fails, the new container is removed
// and the previous version is started again. Earlier versions stay for rollback, and the
// data volume is shared by every version.

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const builder = require('./webapp-builder');

function runDocker(args, o = {}) {
  return new Promise((resolve, reject) => {
    const c = spawn('docker', args, { windowsHide: true });
    let out = '', err = '';
    c.stdout.on('data', (d) => { out += d; if (o.log) String(d).split(/\r?\n/).filter(Boolean).forEach((l) => o.log('  ' + l)); });
    c.stderr.on('data', (d) => { err += d; if (o.log) String(d).split(/\r?\n/).filter(Boolean).forEach((l) => o.log('  ' + l)); });
    c.on('error', (e) => reject(e.code === 'ENOENT' ? new Error('Docker is not installed on this computer.') : e));
    c.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error('docker ' + args[0] + ' stopped with code ' + code + (err.trim() ? ': ' + err.trim().split('\n').slice(-2).join(' | ') : '') + '.'))));
  });
}
async function httpHealth(port) {
  try { const r = await fetch('http://127.0.0.1:' + port + '/healthz', { signal: AbortSignal.timeout(4000) }); return r.status; } catch { return 0; }
}

class WebappDeployer {
  constructor(root, opts = {}) {
    this.root = root;
    this.docker = opts.docker || runDocker;
    this.health = opts.health || httpHealth;
    this.sleep = opts.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.tries = opts.tries || 3;
  }
  dir(slug) { return path.join(this.root, slug); }
  record(slug) { try { return JSON.parse(fs.readFileSync(path.join(this.dir(slug), 'versions.json'), 'utf8')); } catch { return { live: 0, versions: [] }; } }
  write(slug, r) { fs.mkdirSync(this.dir(slug), { recursive: true }); const f = path.join(this.dir(slug), 'versions.json'); fs.writeFileSync(f + '.tmp', JSON.stringify(r, null, 2)); fs.renameSync(f + '.tmp', f); }
  // The project as it was deployed in version n, for comparing with the draft.
  versionProject(slug, n) { const f = path.join(this.dir(slug), 'v' + (+n), slug + '.webapp.json'); if (!fs.existsSync(f)) throw new Error('Version ' + n + ' has no saved project.'); return builder.parse(fs.readFileSync(f, 'utf8')); }
  // Every web app deployed from this computer, newest first.
  apps() {
    if (!fs.existsSync(this.root)) return [];
    return fs.readdirSync(this.root).map((slug) => ({ slug, ...this.record(slug) })).filter((r) => r.versions.length).map((r) => { const last = r.versions[r.versions.length - 1]; return { slug: r.slug, live: r.live, versions: r.versions.length, at: last.at, port: last.port }; }).sort((x, y) => String(y.at).localeCompare(String(x.at)));
  }
  async dockerVersion() { return this.docker(['version', '--format', '{{.Server.Version}}']); }

  async deploy(project, o = {}) {
    const step = o.step || (() => {}), log = o.log || (() => {});
    const slug = project.slug, rec = this.record(slug);
    const n = (rec.versions.reduce((m, v) => Math.max(m, v.n), 0) || 0) + 1;
    const name = (v) => slug + '-app-v' + v, image = slug + ':' + n;
    const entry = { n, at: new Date().toISOString(), state: 'building', port: project.deploy.port };
    rec.versions.push(entry); this.write(slug, rec);
    const done = (state, extra) => { Object.assign(entry, { state }, extra || {}); this.write(slug, rec); return { version: n, ...entry }; };

    step('check', 'Check the project');
    const problems = builder.validate(project);
    if (problems.length) return done('failed', { error: 'Fix the project first: ' + problems[0].text });
    step('build', 'Build the app');
    const out = path.join(this.dir(slug), 'v' + n);
    fs.mkdirSync(out, { recursive: true });
    for (const [file, text] of Object.entries(builder.build(project, { version: n }))) { const f = path.join(out, ...file.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
    fs.writeFileSync(path.join(out, slug + '.webapp.json'), JSON.stringify(project, null, 2) + '\n');
    try {
      step('image', 'Build the container image');
      await this.docker(['version', '--format', '{{.Server.Version}}']);
      await this.docker(['build', '-t', image, out], { log });
      const prev = rec.live;
      if (prev) { step('stop', 'Stop version ' + prev); await this.docker(['stop', name(prev)], { log }).catch(() => {}); }
      step('start', 'Start version ' + n);
      await this.docker(['rm', '-f', name(n)]).catch(() => {});
      await this.docker(['run', '-d', '--name', name(n), '--restart', 'unless-stopped', '-p', '127.0.0.1:' + project.deploy.port + ':' + project.deploy.port, '-v', slug + '-data:/data', image], { log });
      step('health', 'Health check');
      let status = 0;
      for (let i = 0; i < this.tries; i++) { await this.sleep(i ? 2000 : 1000); status = await this.health(project.deploy.port); log('  GET /healthz → ' + (status || 'no answer') + ' (' + (i + 1) + ' of ' + this.tries + ')'); if (status === 200) break; }
      if (status !== 200) {
        const tail = await this.docker(['logs', '--tail', '20', name(n)]).catch(() => '');
        await this.docker(['rm', '-f', name(n)]).catch(() => {});
        if (prev) { step('restore', 'Start version ' + prev + ' again'); await this.docker(['start', name(prev)], { log }).catch(() => {}); }
        return done('failed', { error: 'The health check did not pass' + (status ? ' (it answered ' + status + ')' : '') + '. Version ' + n + ' was removed' + (prev ? '; version ' + prev + ' still serves.' : '.'), logTail: tail });
      }
      rec.versions.forEach((x) => { if (x.state === 'live') x.state = 'kept'; });
      rec.live = n;
      return done('live', { url: 'http://localhost:' + project.deploy.port });
    } catch (e) {
      await this.docker(['rm', '-f', name(n)]).catch(() => {});
      if (rec.live) await this.docker(['start', name(rec.live)]).catch(() => {});
      return done('failed', { error: e.message });
    }
  }

  async rollback(slug, to, o = {}) {
    const rec = this.record(slug), v = rec.versions.find((x) => x.n === to);
    if (!v) throw new Error('There is no version ' + to + '.');
    if (!['live', 'kept'].includes(v.state)) throw new Error('Version ' + to + ' never ran, so it cannot be restored.');
    const name = (n) => slug + '-app-v' + n;
    if (rec.live) await this.docker(['stop', name(rec.live)], o).catch(() => {});
    await this.docker(['start', name(to)], o);
    rec.versions.forEach((x) => { if (x.state === 'live') x.state = 'kept'; });
    v.state = 'live'; rec.live = to; this.write(slug, rec);
    return { live: to };
  }
  async stop(slug) {
    const rec = this.record(slug);
    if (!rec.live) return { live: 0 };
    await this.docker(['stop', slug + '-app-v' + rec.live]);
    rec.versions.forEach((x) => { if (x.state === 'live') x.state = 'kept'; });
    rec.live = 0; this.write(slug, rec);
    return { live: 0 };
  }
}

module.exports = { WebappDeployer, runDocker };
