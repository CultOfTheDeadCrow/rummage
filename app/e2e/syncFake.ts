import type { BrowserContext, Route } from '@playwright/test';

import type { SyncDocument } from '../src/data/types';
import { mergeDocuments } from '../src/sync/merge';

// A Playwright fake of the sync API (SYNC-05) used by every sync spec. It is built on the app's own
// TypeScript merge, which passes the same fixtures as the Rust server, so a spec sees the rules of the
// real service. It lives in a BrowserContext so two pages of one context, or two contexts that share
// one fake server, can act as two devices.

export interface RecordedRequest {
  method: string;
  path: string;
  /** The query string, '' when there is none (the key must never be in it). */
  search: string;
  authorization: string | null;
  /** The X-Invite-Code header, or null. */
  inviteCode: string | null;
  body: string | null;
}

export interface FakeSyncServer {
  /** Every request the fake saw, in order (also the ones it failed or dropped as offline). */
  requests: RecordedRequest[];
  /** Stores a document for a key (the one document when the server is shared). */
  seed(key: string, doc: SyncDocument): void;
  /** The stored document for a key, or undefined. */
  doc(key: string): SyncDocument | undefined;
  /** The next progress request is answered with this status and body instead of being served. */
  failNext(status: number, body: unknown): void;
  /** While true every request is aborted, like a device with no network. */
  setOffline(offline: boolean): void;
  /** The route handler installSyncFake registers. */
  handle(route: Route): Promise<void>;
}

const EMPTY: SyncDocument = { schemaVersion: 1, sets: {} };
const BEARER = /^Bearer ([0-9A-HJKMNP-TV-Z]{26})$/;

/**
 * `shared: true` maps every key to one document, so two devices with different keys still see the
 * same state (the "same key on two devices" case without typing a key into the second one).
 * `inviteCode` makes the fake answer like a server with SYNC_INVITE_CODE set: a PUT for a key with no
 * stored document needs a matching X-Invite-Code header, else 403 invite_required.
 */
export function createFakeSyncServer(
  options: { shared?: boolean; inviteCode?: string } = {},
): FakeSyncServer {
  const docs = new Map<string, SyncDocument>();
  const failures: { status: number; body: unknown }[] = [];
  let offline = false;
  const slot = (key: string) => (options.shared ? 'shared' : key);

  const server: FakeSyncServer = {
    requests: [],
    seed: (key, doc) => void docs.set(slot(key), doc),
    doc: (key) => docs.get(slot(key)),
    failNext: (status, body) => void failures.push({ status, body }),
    setOffline: (value) => {
      offline = value;
    },
    handle: () => Promise.reject(new Error('replaced below')),
  };

  server.handle = async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    server.requests.push({
      method: request.method(),
      path: url.pathname,
      search: url.search,
      authorization: (await request.headerValue('authorization')) ?? null,
      inviteCode: (await request.headerValue('x-invite-code')) ?? null,
      body: request.postData(),
    });
    if (offline) return route.abort('failed');

    const json = (status: number, body: unknown) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: { 'cache-control': 'no-store' },
        body: JSON.stringify(body),
      });

    if (url.pathname === '/api/v1/health') return json(200, { status: 'ok' });
    if (url.pathname !== '/api/v1/progress') return json(404, { error: 'not_found' });

    const queued = failures.shift();
    if (queued) return json(queued.status, queued.body);

    const match = BEARER.exec((await request.headerValue('authorization')) ?? '');
    if (!match) return json(401, { error: 'bad_key' });
    const key = match[1];

    if (request.method() === 'GET') {
      const stored = docs.get(slot(key));
      return stored ? json(200, stored) : json(404, { error: 'unknown_key' });
    }
    if (request.method() === 'PUT') {
      if (
        options.inviteCode !== undefined &&
        !docs.has(slot(key)) &&
        (await request.headerValue('x-invite-code')) !== options.inviteCode
      ) {
        return json(403, { error: 'invite_required' });
      }
      let incoming: SyncDocument;
      try {
        incoming = JSON.parse(request.postData() ?? '') as SyncDocument;
      } catch {
        return json(422, { error: 'invalid_document' });
      }
      const nowIso = new Date().toISOString();
      const merged = mergeDocuments(docs.get(slot(key)) ?? EMPTY, incoming, nowIso);
      if ('error' in merged) return json(422, { error: merged.error, serverTime: nowIso });
      docs.set(slot(key), merged.ok);
      return json(200, merged.ok);
    }
    return json(405, { error: 'method_not_allowed' });
  };

  return server;
}

/** Routes every /api/v1/ request of the context to the fake. */
export async function installSyncFake(
  context: BrowserContext,
  server: FakeSyncServer,
): Promise<void> {
  await context.route('**/api/v1/**', (route) => server.handle(route));
}
