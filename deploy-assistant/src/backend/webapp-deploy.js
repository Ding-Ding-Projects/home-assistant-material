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
async function httpHealth(port, address) {
  try { const r = await fetch('http://' + (address || '127.0.0.1') + ':' + port + '/healthz', { signal: AbortSignal.timeout(4000) }); return r.status; } catch { return 0; }
}
const shq = (a) => "'" + String(a).replace(/'/g, "'\\''") + "'";

// Where a version runs. Local: Docker on this computer, reachable only from it. SSH: Docker
// on a host whose key is pinned; the build files are streamed there and it is reachable on
// that host's network.
const LOCAL = { id: 'local', label: 'This computer', bind: '127.0.0.1', address: '127.0.0.1', urlHost: 'localhost', docker: (args, o) => runDocker(args, o), context: async (out) => out };
function sshTarget(host, ssh = require('./ssh')) {
  const label = host.name || host.address;
  const run = (cmd, o = {}) => ssh.withHost({ host }, (c) => ssh.exec(c, cmd, o));
  return {
    id: 'ssh-' + String(host.id || host.address).replace(/[^a-z0-9-]/gi, '-').toLowerCase(), label, bind: '0.0.0.0', address: host.address, urlHost: host.address,
    async docker(args, o = {}) {
      const r = await run('docker ' + args.map(shq).join(' '), { onLine: o.log ? (l) => o.log('  ' + l) : undefined });
      if (r.code !== 0) throw new Error('docker ' + args[0] + ' on ' + label + ' stopped with code ' + r.code + (r.err.trim() ? ': ' + r.err.trim().split('\n').slice(-2).join(' | ') : '') + '.');
      return r.out.trim();
    },
    // Streams each built file to the host, then builds there.
    async context(out, slug, n, log = () => {}) {
      const home = (await run('printf %s "$HOME"')).out.trim();
      if (!home.startsWith('/')) throw new Error('Could not find the home folder on ' + label + '.');
      const dir = home + '/ham-web-apps/' + slug + '/v' + n;
      const files = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else files.push(f); } })(out);
      for (const f of files) {
        const rel = path.relative(out, f).split(path.sep).join('/');
        const r = await run('mkdir -p ' + shq(path.posix.dirname(dir + '/' + rel)) + ' && tee ' + shq(dir + '/' + rel) + ' > /dev/null', { input: fs.createReadStream(f) });
        if (r.code !== 0) throw new Error('Could not copy ' + rel + ' to ' + label + '.');
      }
      log('  Copied ' + files.length + ' files to ' + label + ':' + dir);
      return dir;
    }
  };
}

class WebappDeployer {
  constructor(root, opts = {}) {
    this.root = root;
    this.target = opts.target || LOCAL;
    this.docker = opts.docker || ((args, o) => this.target.docker(args, o));
    this.health = opts.health || ((port) => httpHealth(port, this.target.address));
    this.sleep = opts.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.tries = opts.tries || 3;
  }
  dir(slug) { return path.join(this.root, slug); }
  // Each target keeps its own versions; this computer's keep the original file name.
  recordFile(slug) { return path.join(this.dir(slug), this.target.id === 'local' ? 'versions.json' : 'versions-' + this.target.id + '.json'); }
  record(slug) { try { return JSON.parse(fs.readFileSync(this.recordFile(slug), 'utf8')); } catch { return { live: 0, versions: [] }; } }
  write(slug, r) { fs.mkdirSync(this.dir(slug), { recursive: true }); const f = this.recordFile(slug); fs.writeFileSync(f + '.tmp', JSON.stringify(r, null, 2)); fs.renameSync(f + '.tmp', f); }
  // The project as it was deployed in version n, for comparing with the draft.
  versionProject(slug, n) { const f = path.join(this.dir(slug), 'v' + (+n) + (this.target.id === 'local' ? '' : '-' + this.target.id), slug + '.webapp.json'); if (!fs.existsSync(f)) throw new Error('Version ' + n + ' has no saved project.'); return builder.parse(fs.readFileSync(f, 'utf8')); }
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
    const tag = this.target.id === 'local' ? '' : '-' + this.target.id;
    const name = (v) => slug + '-app-v' + v, image = slug + ':' + n;
    const entry = { n, at: new Date().toISOString(), state: 'building', port: project.deploy.port };
    rec.versions.push(entry); this.write(slug, rec);
    const done = (state, extra) => { Object.assign(entry, { state }, extra || {}); this.write(slug, rec); return { version: n, ...entry }; };

    step('check', 'Check the project');
    const problems = builder.validate(project);
    if (problems.length) return done('failed', { error: 'Fix the project first: ' + problems[0].text });
    step('build', 'Build the app');
    const out = path.join(this.dir(slug), 'v' + n + tag);
    fs.mkdirSync(out, { recursive: true });
    for (const [file, text] of Object.entries(builder.build(project, { version: n }))) { const f = path.join(out, ...file.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
    fs.writeFileSync(path.join(out, slug + '.webapp.json'), JSON.stringify(project, null, 2) + '\n');
    try {
      step('image', 'Build the container image');
      await this.docker(['version', '--format', '{{.Server.Version}}']);
      const ctx = await this.target.context(out, slug, n, log);
      await this.docker(['build', '-t', image, ctx], { log });
      const prev = rec.live;
      if (prev) { step('stop', 'Stop version ' + prev); await this.docker(['stop', name(prev)], { log }).catch(() => {}); }
      step('start', 'Start version ' + n);
      await this.docker(['rm', '-f', name(n)]).catch(() => {});
      await this.docker(['run', '-d', '--name', name(n), '--restart', 'unless-stopped', '-p', this.target.bind + ':' + project.deploy.port + ':' + project.deploy.port, '-v', slug + '-data:/data', image], { log });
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
      return done('live', { url: 'http://' + this.target.urlHost + ':' + project.deploy.port, target: this.target.label });
    } catch (e) {
      const SSH = { host_key_changed: 'The host\'s key is not the one you approved, so nothing was sent to it. Check the host, then approve its key again in SSH hosts.', host_key_approval_required: 'Approve this host\'s key in SSH hosts first.', ssh_connection_failed: 'Could not connect to ' + this.target.label + ' over SSH.', ssh_host_unavailable: this.target.label + ' did not answer.' };
      if (SSH[e.message]) e = new Error(SSH[e.message]);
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
  // Pushes a built version's image to a registry with the computer's own docker login.
  async push(slug, n, repo, o = {}) {
    if (!/^[a-z0-9.-]+(:\d+)?\/[a-z0-9._\/-]+$/.test(repo)) throw new Error('Name the image like ghcr.io/you/' + slug + '.');
    const v = this.record(slug).versions.find((x) => x.n === n);
    if (!v || !['live', 'kept'].includes(v.state)) throw new Error('Version ' + n + ' did not build, so there is no image to push.');
    await this.docker(['tag', slug + ':' + n, repo + ':' + n], o);
    try { await this.docker(['push', repo + ':' + n], o); } catch (e) { throw new Error(/denied|unauthorized|authentication/i.test(e.message) ? 'The registry refused the push. Sign in with docker login for that registry first, then push again.' : e.message); }
    return { image: repo + ':' + n };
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

module.exports = { WebappDeployer, runDocker, sshTarget, LOCAL, shq };
