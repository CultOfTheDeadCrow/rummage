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

// A rejected fetch is 'offline', a non-2xx answer is 'http', and a body that is not JSON (a
// captive-portal page, a truncated download) is 'bad-data'. Nothing here trusts the body's shape.
export async function fetchJson(url: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url);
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
