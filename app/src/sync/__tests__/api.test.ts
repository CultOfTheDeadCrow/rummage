import type { SyncDocument } from '../../data/types';
import { KEEPALIVE_MAX_BYTES, getProgress, putProgress } from '../api';

const KEY = '7K3MQX9P4D2RW8NBT5VH6JCEZA';
const DOC: SyncDocument = { schemaVersion: 1, sets: {} };

function reply(status: number, body: unknown): typeof fetch {
  return jest.fn(
    async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
  );
}

describe('putProgress request', () => {
  it('sends PUT /api/v1/progress with the key only in the Authorization header', async () => {
    const fetchImpl = reply(200, DOC);
    await putProgress(KEY, DOC, { fetchImpl });
    const [url, init] = (fetchImpl as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/progress');
    expect(init.method).toBe('PUT');
    expect(init.headers).toEqual({
      Authorization: `Bearer ${KEY}`,
      'Content-Type': 'application/json',
    });
    expect(init.cache).toBe('no-store');
    expect(url).not.toContain(KEY);
    expect(String(init.body)).not.toContain(KEY);
  });

  it('GET carries no body and no Content-Type', async () => {
    const fetchImpl = reply(200, DOC);
    await getProgress(KEY, { fetchImpl });
    const init = (fetchImpl as jest.Mock).mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect(init.headers).toEqual({ Authorization: `Bearer ${KEY}` });
  });
});

describe('answers', () => {
  const put = (fetchImpl: typeof fetch) => putProgress(KEY, DOC, { fetchImpl });

  it('200 with a valid body is ok', async () => {
    expect(await put(reply(200, DOC))).toEqual({ kind: 'ok', doc: DOC });
  });

  it('maps the status codes', async () => {
    expect(await put(reply(401, { error: 'bad_key' }))).toEqual({
      kind: 'error',
      code: 'key-rejected',
    });
    expect(await put(reply(422, { error: 'clock_ahead', serverTime: 'x' }))).toEqual({
      kind: 'error',
      code: 'clock-ahead',
    });
    expect(await put(reply(422, { error: 'invalid_document' }))).toEqual({
      kind: 'error',
      code: 'refused',
    });
    expect(await put(reply(413, { error: 'payload_too_large' }))).toEqual({
      kind: 'error',
      code: 'refused',
    });
    expect(await put(reply(429, { error: 'rate_limited' }))).toEqual({
      kind: 'error',
      code: 'rate-limited',
    });
    expect(await put(reply(500, 'oops'))).toEqual({ kind: 'error', code: 'server' });
  });

  it('a 200 with an invalid or unparsable body is a server error', async () => {
    expect(await put(reply(200, { schemaVersion: 1 }))).toEqual({ kind: 'error', code: 'server' });
    expect(await put(reply(200, '<html>captive portal</html>'))).toEqual({
      kind: 'error',
      code: 'server',
    });
  });

  it('a rejected fetch and an abort are offline', async () => {
    expect(
      await put(jest.fn(async () => Promise.reject(new TypeError('Failed to fetch')))),
    ).toEqual({
      kind: 'offline',
    });
    const hung = jest.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    ) as unknown as typeof fetch;
    expect(await putProgress(KEY, DOC, { fetchImpl: hung, timeoutMs: 10 })).toEqual({
      kind: 'offline',
    });
  });

  it('a GET 404 is unknown-key', async () => {
    expect(await getProgress(KEY, { fetchImpl: reply(404, { error: 'unknown_key' }) })).toEqual({
      kind: 'unknown-key',
    });
  });

  it('never puts the key in a result', async () => {
    const results = [
      await put(reply(401, { error: 'bad_key' })),
      await put(jest.fn(async () => Promise.reject(new Error(`boom ${KEY}`)))),
    ];
    expect(JSON.stringify(results)).not.toContain(KEY);
  });
});

describe('keepalive', () => {
  const flag = (fetchImpl: typeof fetch) =>
    ((fetchImpl as jest.Mock).mock.calls[0][1] as RequestInit).keepalive;

  it('is true only when asked and the body is small', async () => {
    const a = reply(200, DOC);
    await putProgress(KEY, DOC, { fetchImpl: a, keepalive: true });
    expect(flag(a)).toBe(true);

    const b = reply(200, DOC);
    await putProgress(KEY, DOC, { fetchImpl: b });
    expect(flag(b)).toBe(false);
  });

  it('is false for a body over 60,000 bytes even when asked', async () => {
    const big: SyncDocument = {
      schemaVersion: 1,
      sets: {
        '1-1': {
          updatedAt: '2026-12-01T10:00:00.000Z',
          deletedAt: null,
          dataVersion: '2026-11-28',
          onShoppingList: false,
          currentPile: null,
          found: Array.from({ length: 6000 }, (_, i): [string, number, number] => [`p${i}`, 1, 1]),
        },
      },
    };
    expect(new TextEncoder().encode(JSON.stringify(big)).length).toBeGreaterThan(
      KEEPALIVE_MAX_BYTES,
    );
    const fetchImpl = reply(200, DOC);
    await putProgress(KEY, big, { fetchImpl, keepalive: true });
    expect(flag(fetchImpl)).toBe(false);
  });
});
