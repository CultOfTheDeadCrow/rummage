import type { SyncDocument } from '../data/types';
import { checkDocument } from './document';

// The client of the sync service (SYNC-05, SYNC-08). The key goes only in the Authorization header
// of a same-origin request (T-06-13): never in a URL, a body, a console message or an error text,
// and nothing here throws, so no error carries it either.

export const PROGRESS_URL = '/api/v1/progress';

/** A request that has not answered within this many ms counts as offline. */
export const REQUEST_TIMEOUT_MS = 15_000;

/** Largest body sent with `keepalive`: the browser caps keepalive bodies at 64 KiB (Pitfall 4). */
export const KEEPALIVE_MAX_BYTES = 60_000;

export type SyncErrorCode = 'key-rejected' | 'clock-ahead' | 'refused' | 'rate-limited' | 'server';

export type SyncApiResult =
  | { kind: 'ok'; doc: SyncDocument }
  | { kind: 'offline' }
  | { kind: 'unknown-key' }
  | { kind: 'error'; code: SyncErrorCode };

export interface SyncRequestOptions {
  /** Ask for a keepalive request (only honoured for a body of at most KEEPALIVE_MAX_BYTES). */
  keepalive?: boolean;
  /** Tests inject a fake; the app uses the global fetch. */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface SyncApi {
  put(key: string, doc: SyncDocument, options?: { keepalive?: boolean }): Promise<SyncApiResult>;
  get(key: string): Promise<SyncApiResult>;
}

function errorCode(status: number, body: unknown): SyncErrorCode {
  const code =
    typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : undefined;
  if (status === 401) return 'key-rejected';
  if (status === 422) return code === 'clock_ahead' ? 'clock-ahead' : 'refused';
  if (status === 413) return 'refused';
  if (status === 429) return 'rate-limited';
  return 'server';
}

async function request(
  method: 'GET' | 'PUT',
  key: string,
  body: string | undefined,
  options: SyncRequestOptions,
): Promise<SyncApiResult> {
  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? REQUEST_TIMEOUT_MS);
  try {
    const small =
      body !== undefined && new TextEncoder().encode(body).length <= KEEPALIVE_MAX_BYTES;
    const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let response: Response;
    let text: string;
    try {
      response = await doFetch(PROGRESS_URL, {
        method,
        headers,
        body,
        cache: 'no-store',
        keepalive: options.keepalive === true && small,
        signal: controller.signal,
      });
      text = await response.text();
    } catch {
      // A rejected fetch, a timeout or a body cut short: offline, never an error (Pitfall 5).
      return { kind: 'offline' };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
    if (method === 'GET' && response.status === 404) return { kind: 'unknown-key' };
    if (response.status === 200) {
      if (parsed === undefined || checkDocument(parsed) !== null) {
        return { kind: 'error', code: 'server' };
      }
      return { kind: 'ok', doc: parsed as SyncDocument };
    }
    return { kind: 'error', code: errorCode(response.status, parsed) };
  } finally {
    clearTimeout(timer);
  }
}

/** PUTs the full document; the answer is the merged document. */
export function putProgress(
  key: string,
  doc: SyncDocument,
  options: SyncRequestOptions = {},
): Promise<SyncApiResult> {
  return request('PUT', key, JSON.stringify(doc), options);
}

/** GETs the stored document; 404 is `unknown-key`. */
export function getProgress(key: string, options: SyncRequestOptions = {}): Promise<SyncApiResult> {
  return request('GET', key, undefined, options);
}

/** The app's API client, on the global fetch. */
export const syncApi: SyncApi = {
  put: (key, doc, options) => putProgress(key, doc, options),
  get: (key) => getProgress(key),
};
