// Static server for the web export in dist/, used by Playwright and for local checks.
// It serves /data/v1/ through the same middleware as the Metro dev server and falls
// back to index.html for unknown paths (single-page app), but never under /data/v1/.
//
//   PORT  port to listen on (default 8100)
//   COI=1 add Cross-Origin-Opener-Policy and Cross-Origin-Embedder-Policy to every response
//   RUMMAGE_DATA / RUMMAGE_DATA_DIR  see data-dir.js
//   DIST_COPY_TO=<dir>  copy dist/ into <dir> at start-up and serve the copy (the update test
//                       edits the copy's sw.js without touching dist/)
//   IMG_STUB=1  answer /img/ like the production proxy: a path containing "missing" is a 404 and
//               any other path is one fixed 1x1 PNG. Without it /img/ is always a plain 404.
//
// Like nginx, /sw.js and /service-worker.js, index.html and the manifest are served no-cache, and
// a missing /sw.js or /img/ file is a plain-text 404, never the HTML document.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const dataMiddleware = require('./data-middleware.js');
const { dataDir } = require('./data-dir.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const exportDir = path.resolve(here, '..', 'dist');
const port = Number(process.env.PORT || 8100);
const coi = process.env.COI === '1';
const imgStub = process.env.IMG_STUB === '1';

if (!fs.existsSync(path.join(exportDir, 'index.html'))) {
  console.error(`${path.join(exportDir, 'index.html')} not found: run npm run export first`);
  process.exit(1);
}

let dist = exportDir;
if (process.env.DIST_COPY_TO) {
  dist = path.resolve(process.env.DIST_COPY_TO);
  fs.rmSync(dist, { recursive: true, force: true });
  fs.cpSync(exportDir, dist, { recursive: true });
}

const dataRoot = dataDir();
const data = dataMiddleware(dataRoot);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

// One fixed 1x1 PNG, the stand-in for every image the stubbed /img/ proxy serves.
const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

function plain404(res) {
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end('not found');
}

function sendFile(req, res, file, cacheControl) {
  const type = TYPES[path.extname(file)] || 'application/octet-stream';
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.statusCode = 404;
      return res.end('not found');
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', type);
    res.setHeader('Content-Length', st.size);
    if (cacheControl) res.setHeader('Cache-Control', cacheControl);
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(file);
    stream.on('error', () => {
      if (!res.headersSent) res.statusCode = 500;
      res.end();
    });
    stream.pipe(res);
  });
}

const server = http.createServer((req, res) => {
  if (coi) {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  }

  // The local server has no sync service. A connection closed with no answer is what the app sees
  // when it cannot reach the network, so specs without the sync fake see the app as offline, never
  // as failing (a 404 or 405 would be read as a server error).
  if ((req.url || '').startsWith('/api/')) {
    req.socket.destroy();
    return;
  }

  data(req, res, () => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      res.setHeader('Allow', 'GET, HEAD');
      return res.end();
    }

    let rel;
    try {
      rel = decodeURIComponent((req.url || '/').split('?')[0]);
    } catch {
      res.statusCode = 400;
      return res.end();
    }

    // A NUL byte makes fs.stat throw synchronously and would kill the server.
    if (rel.includes('\0')) {
      res.statusCode = 400;
      return res.end();
    }

    const file = path.resolve(dist, '.' + rel);
    if (file !== dist && !file.startsWith(dist + path.sep)) {
      res.statusCode = 403;
      return res.end();
    }

    if (rel === '/sw.js' || rel === '/service-worker.js') {
      return fs.stat(file, (err, st) => {
        if (err || !st.isFile()) return plain404(res);
        sendFile(req, res, file, 'no-cache');
      });
    }

    if (rel.startsWith('/img/')) {
      if (!imgStub || rel.includes('missing')) return plain404(res);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Length', PIXEL_PNG.length);
      res.setHeader('Cache-Control', 'public, max-age=2592000');
      return res.end(req.method === 'HEAD' ? undefined : PIXEL_PNG);
    }

    fs.stat(file, (err, st) => {
      if (!err && st.isFile()) {
        const shell = rel === '/index.html' || rel === '/manifest.webmanifest';
        return sendFile(req, res, file, shell ? 'no-cache' : undefined);
      }
      sendFile(req, res, path.join(dist, 'index.html'), 'no-cache');
    });
  });
});

server.listen(port, () => {
  console.log(`serving ${dist} and ${dataRoot} on http://localhost:${port}`);
});
