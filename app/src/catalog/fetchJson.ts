export type CatalogErrorKind = 'offline' | 'http' | 'bad-data';

// One error type for every way a catalog download can go wrong, so screens map `kind` to a message.
export class CatalogError extends Error {
  readonly kind: CatalogErrorKind;
  readonly status?: number;
  readonly url: string;

  constructor(kind: CatalogErrorKind, url: string, message: string, status?: number) {
    super(message);
    this.name = 'CatalogError';
    this.kind = kind;
    this.url = url;
    this.status = status;
  }
}

export type FetchJsonOptions = {
  /**
   * A deadline over the whole download, response and body. Past it the request is aborted and the
   * call rejects with an 'offline' CatalogError. Left out, the download has no deadline.
   */
  timeoutMs?: number;
};

// A rejected fetch is 'offline', a non-2xx answer is 'http', and a body that is not JSON (a
// captive-portal page, a truncated download) is 'bad-data'. Nothing here trusts the body's shape.
// With a deadline, a request that never answers (stalled Wi-Fi, a captive portal) is 'offline' too.
export async function fetchJson(url: string, options?: FetchJsonOptions): Promise<unknown> {
  const timeoutMs = options?.timeoutMs;
  if (timeoutMs === undefined) return download(url);

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new CatalogError('offline', url, `${url} did not answer within ${timeoutMs} ms`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([download(url, controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

async function download(url: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = signal ? await fetch(url, { signal }) : await fetch(url);
  } catch (e) {
    throw new CatalogError('offline', url, `Could not reach ${url}: ${String(e)}`);
  }
  if (!response.ok) {
    throw new CatalogError('http', url, `${url} answered ${response.status}`, response.status);
  }
  let text: string;
  try {
    text = await response.text();
  } catch (e) {
    throw new CatalogError('offline', url, `Could not read ${url}: ${String(e)}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new CatalogError('bad-data', url, `${url} is not valid JSON`);
  }
}
