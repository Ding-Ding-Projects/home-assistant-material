'use strict';
// Tokens the person pastes for remote builds and paid deploy targets. The page can give a
// token, ask whether one is held, and forget it; it can never read one back. A token is
// kept in memory for this session, and on disk only when the person asks, encrypted with
// the system's own store (Windows Credential Manager's key, the macOS keychain or the
// desktop's secret service) through Electron's safeStorage.

const fs = require('node:fs');
const path = require('node:path');

const KINDS = { github: 'GitHub token', fly: 'Fly.io token' };

class Credentials {
  constructor(file, { enc, dec, canEncrypt = () => true } = {}) {
    this.file = file; this.enc = enc; this.dec = dec; this.canEncrypt = canEncrypt;
    this.mem = new Map();
    try { const saved = JSON.parse(fs.readFileSync(file, 'utf8')); for (const k of Object.keys(KINDS)) if (saved[k]) this.mem.set(k, { value: dec(saved[k]), remembered: true }); } catch { /* none saved yet */ }
  }
  check(kind) { if (!KINDS[kind]) throw new Error('Unknown kind of token.'); return kind; }
  set(kind, token, remember) {
    this.check(kind);
    const t = String(token || '').trim();
    if (t.length < 20 || t.length > 4096 || /\s/.test(t)) throw new Error('That does not look like a ' + KINDS[kind] + '.');
    if (remember && !this.canEncrypt()) throw new Error('This computer offers no encrypted store, so the token is kept for this session only.');
    this.mem.set(kind, { value: t, remembered: !!remember });
    this.persist();
    return this.status();
  }
  get(kind) { this.check(kind); const e = this.mem.get(kind); if (!e) throw new Error('Paste a ' + KINDS[kind] + ' first.'); return e.value; }
  forget(kind) { this.check(kind); this.mem.delete(kind); this.persist(); return this.status(); }
  status() { const out = {}; for (const k of Object.keys(KINDS)) { const e = this.mem.get(k); out[k] = e ? { held: true, remembered: e.remembered } : { held: false, remembered: false }; } return out; }
  persist() {
    const keep = {};
    for (const [k, e] of this.mem) if (e.remembered) keep[k] = this.enc(e.value);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    if (!Object.keys(keep).length) { fs.rmSync(this.file, { force: true }); return; }
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(keep), { mode: 0o600 });
    fs.renameSync(this.file + '.tmp', this.file);
  }
}

module.exports = { Credentials, KINDS };
