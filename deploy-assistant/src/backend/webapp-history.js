'use strict';
// History for web app projects: every save is also a commit in a git repository kept in
// this app's own data folder (one per project), never in the folder the project file is
// in. History lists the commits; restoring one returns that version of the project.

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

function git(args, cwd) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, windowsHide: true, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1' } }, (err, out, errOut) => {
      if (err) return reject(err.code === 'ENOENT' ? new Error('Git is not installed on this computer, so saves are not kept as history.') : new Error('git ' + args[0] + ': ' + String(errOut || err.message).trim()));
      resolve(String(out));
    });
  });
}

class WebappHistory {
  constructor(root, opts = {}) { this.root = root; this.git = opts.git || git; }
  dir(slug) { if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(slug)) throw new Error('That project has no valid short name.'); return path.join(this.root, slug, 'history'); }
  async ensure(slug) {
    const d = this.dir(slug);
    if (fs.existsSync(path.join(d, '.git'))) return d;
    fs.mkdirSync(d, { recursive: true });
    await this.git(['init', '-q'], d);
    await this.git(['config', 'user.name', 'Web app builder'], d);
    await this.git(['config', 'user.email', 'web-app-builder@localhost'], d);
    await this.git(['config', 'commit.gpgsign', 'false'], d);
    return d;
  }
  // Commits the project as it is now. Nothing is committed when it has not changed.
  async record(project, message) {
    const d = await this.ensure(project.slug);
    fs.writeFileSync(path.join(d, 'project.webapp.json'), JSON.stringify(project, null, 2) + '\n');
    await this.git(['add', 'project.webapp.json'], d);
    const changed = (await this.git(['status', '--porcelain'], d)).trim();
    if (!changed) return { committed: false };
    const msg = String(message || 'Saved').replace(/[\r\n]+/g, ' ').slice(0, 200);
    await this.git(['commit', '-q', '-m', msg], d);
    return { committed: true, id: (await this.git(['rev-parse', 'HEAD'], d)).trim() };
  }
  async list(slug, limit = 100) {
    const d = this.dir(slug);
    if (!fs.existsSync(path.join(d, '.git'))) return [];
    const out = await this.git(['log', '-n', String(limit), '--format=%H%x1f%cI%x1f%s'], d);
    return out.split('\n').filter(Boolean).map((l) => { const [id, at, message] = l.split('\x1f'); return { id, at, message }; });
  }
  async get(slug, id) {
    if (!/^[0-9a-f]{40}$/.test(id)) throw new Error('That is not a saved version.');
    return JSON.parse(await this.git(['show', id + ':project.webapp.json'], this.dir(slug)));
  }
}

module.exports = { WebappHistory, git };
