'use strict';
// Serves quicktype Studio's web build (renderer/quicktype) at ham-studio://studio/.
// Studio runs its engine in a module worker, which a page opened from file://
// may not start, so it needs an origin of its own. Only files inside that
// folder are served; anything else, and a build without Studio, gets a plain
// explanation instead.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const SCHEME = 'ham-studio';
const ROOT = path.join(__dirname, '..', 'renderer', 'quicktype');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png',
  '.wasm': 'application/wasm',
};

/** The file a ham-studio URL names, or null when it would leave the Studio folder. */
function fileFor(url, root = ROOT) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(url).pathname); } catch { return null; }
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  const file = path.resolve(root, '.' + pathname);
  return file === root || file.startsWith(root + path.sep) ? file : null;
}

const missing = () => new Response(
  '<!doctype html><meta charset="utf-8"><title>Types and JSON</title><body style="font:15px system-ui;padding:32px;max-width:640px">' +
  '<h1>quicktype Studio is not in this build</h1><p>The Types and JSON tab runs quicktype Studio, which is added when the app is built ' +
  '(<code>scripts/build-quicktype-studio.sh</code>). This copy was built without it.</p></body>',
  { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });

/** Call before the app is ready. */
function registerScheme(protocol) {
  protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
}

/** Call once the app is ready. */
function serve(protocol, net) {
  protocol.handle(SCHEME, async (request) => {
    const file = fileFor(request.url);
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return missing();
    const response = await net.fetch(pathToFileURL(file).href);
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    return new Response(response.body, { status: 200, headers: {
      'content-type': type,
      // Studio needs no network: nothing it loads may reach another host.
      'content-security-policy': "default-src 'self' blob: data:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; worker-src 'self' blob:; frame-ancestors file: ham-studio:",
    } });
  });
}

module.exports = { SCHEME, ROOT, fileFor, registerScheme, serve };
