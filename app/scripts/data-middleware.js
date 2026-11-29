// Serves a directory at /data/v1/ for the Metro dev server and the test server.
// It only ever reads inside the data root (T-02-01) and never falls back to HTML (T-02-02).
const fs = require('node:fs');
const path = require('node:path');

const PREFIX = '/data/v1/';

module.exports = function dataMiddleware(dataDir) {
  const root = path.resolve(dataDir);

  return function handle(req, res, next) {
    if (!req.url || !req.url.startsWith(PREFIX)) {
      return next();
    }

    let rel;
    try {
      rel = decodeURIComponent(req.url.slice(PREFIX.length).split('?')[0]);
    } catch {
      res.statusCode = 400;
      return res.end();
    }

    // A NUL byte makes fs.stat throw synchronously, which would crash a bare http server.
    if (rel.includes('\0')) {
      res.statusCode = 400;
      return res.end();
    }

    const file = path.resolve(root, rel);
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.statusCode = 403;
      return res.end();
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      res.setHeader('Allow', 'GET, HEAD');
      return res.end();
    }

    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain');
        return res.end(req.method === 'HEAD' ? undefined : 'not found');
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Length', st.size);
      if (req.method === 'HEAD') {
        return res.end();
      }
      const stream = fs.createReadStream(file);
      stream.on('error', () => {
        if (!res.headersSent) res.statusCode = 500;
        res.end();
      });
      stream.pipe(res);
    });
  };
};
