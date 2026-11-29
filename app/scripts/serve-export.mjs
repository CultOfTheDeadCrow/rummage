// Static server for the web export in dist/, used by Playwright and for local checks.
// It serves /data/v1/ through the same middleware as the Metro dev server and falls
// back to index.html for unknown paths (single-page app), but never under /data/v1/.
//
//   PORT  port to listen on (default 8100)
//   COI=1 add Cross-Origin-Opener-Policy and Cross-Origin-Embedder-Policy to every response
//   RUMMAGE_DATA / RUMMAGE_DATA_DIR  see data-dir.js
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const dataMiddleware = require('./data-middleware.js');
const { dataDir } = require('./data-dir.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '..', 'dist');
const port = Number(process.env.PORT || 8100);
const coi = process.env.COI === '1';

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error(`${path.join(dist, 'index.html')} not found: run npm run export first`);
  process.exit(1);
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

function sendFile(req, res, file) {
  const type = TYPES[path.extname(file)] || 'application/octet-stream';
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.statusCode = 404;
      return res.end('not found');
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', type);
    res.setHeader('Content-Length', st.size);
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

    fs.stat(file, (err, st) => {
      if (!err && st.isFile()) return sendFile(req, res, file);
      sendFile(req, res, path.join(dist, 'index.html'));
    });
  });
});

server.listen(port, () => {
  console.log(`serving ${dist} and ${dataRoot} on http://localhost:${port}`);
});
