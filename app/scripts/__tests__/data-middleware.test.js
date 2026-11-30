/**
 * @jest-environment node
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');

const dataMiddleware = require('../data-middleware');
const { dataDir } = require('../data-dir');

const META = '{"dataVersion":"2026-11-28"}';

let root;
let handle;

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rummage-data-'));
  fs.writeFileSync(path.join(root, 'meta.json'), META);
  handle = dataMiddleware(root);
});

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

// Drives the middleware with a minimal fake request and a PassThrough response.
function request(method, url) {
  return new Promise((resolve) => {
    const res = new PassThrough();
    res.statusCode = 200;
    res.headers = {};
    res.setHeader = (name, value) => {
      res.headers[name.toLowerCase()] = value;
    };
    const chunks = [];
    res.on('data', (chunk) => chunks.push(chunk));
    res.on('end', () =>
      resolve({
        nextCalled: false,
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      }),
    );
    const next = jest.fn(() => resolve({ nextCalled: true, wrote: res.writableEnded }));
    handle({ method, url }, res, next);
  });
}

describe('data middleware', () => {
  it('serves a file under /data/v1/ as JSON', async () => {
    const r = await request('GET', '/data/v1/meta.json');
    expect(r.status).toBe(200);
    expect(r.body).toBe(META);
    expect(r.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(r.headers['content-length']).toBe(META.length);
  });

  it('ignores a query string', async () => {
    const r = await request('GET', '/data/v1/meta.json?x=1');
    expect(r.status).toBe(200);
    expect(r.body).toBe(META);
  });

  it('answers HEAD without a body', async () => {
    const r = await request('HEAD', '/data/v1/meta.json');
    expect(r.status).toBe(200);
    expect(r.body).toBe('');
    expect(r.headers['content-length']).toBe(META.length);
  });

  it('refuses an encoded ../ traversal with 403', async () => {
    const r = await request('GET', '/data/v1/%2e%2e/%2e%2e/etc/passwd');
    expect(r.status).toBe(403);
    expect(r.body).not.toContain('root:');
  });

  it('returns 404 text, never HTML, for a missing file', async () => {
    const r = await request('GET', '/data/v1/missing.json');
    expect(r.status).toBe(404);
    expect(r.headers['content-type']).toBe('text/plain');
    expect(r.body).toBe('not found');
  });

  it('returns 400 for a bad percent-encoding', async () => {
    const r = await request('GET', '/data/v1/%E0%A4%A');
    expect(r.status).toBe(400);
  });

  it('returns 400 for a NUL byte instead of throwing', async () => {
    const r = await request('GET', '/data/v1/a%00b');
    expect(r.status).toBe(400);
    expect(r.body).toBe('');
  });

  it('passes other URLs on with next() and writes nothing', async () => {
    const r = await request('GET', '/other');
    expect(r.nextCalled).toBe(true);
    expect(r.wrote).toBe(false);
  });

  it('answers 405 for anything but GET and HEAD', async () => {
    const r = await request('POST', '/data/v1/meta.json');
    expect(r.status).toBe(405);
  });
});

describe('dataDir', () => {
  const saved = { data: process.env.RUMMAGE_DATA, dir: process.env.RUMMAGE_DATA_DIR };

  afterEach(() => {
    for (const [key, value] of [
      ['RUMMAGE_DATA', saved.data],
      ['RUMMAGE_DATA_DIR', saved.dir],
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('maps RUMMAGE_DATA=fixture to the golden fixture', () => {
    delete process.env.RUMMAGE_DATA_DIR;
    process.env.RUMMAGE_DATA = 'fixture';
    expect(dataDir().split(path.sep).join('/')).toMatch(
      /server\/pipeline\/tests\/fixtures\/expected$/,
    );
  });

  it('lets RUMMAGE_DATA_DIR win', () => {
    process.env.RUMMAGE_DATA = 'bogus';
    process.env.RUMMAGE_DATA_DIR = root;
    expect(dataDir()).toBe(root);
  });

  it('rejects an unknown RUMMAGE_DATA and names the choices', () => {
    delete process.env.RUMMAGE_DATA_DIR;
    process.env.RUMMAGE_DATA = 'bogus';
    expect(() => dataDir()).toThrow(/must be one of fixture, real \(got "bogus"\)/);
  });

  it('no longer accepts the removed spike choice', () => {
    delete process.env.RUMMAGE_DATA_DIR;
    process.env.RUMMAGE_DATA = 'spike';
    expect(() => dataDir()).toThrow(/must be one of fixture, real \(got "spike"\)/);
  });
});
