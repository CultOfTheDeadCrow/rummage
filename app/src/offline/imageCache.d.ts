// The one platform-split seam for the offline image store (OFFL-03): imageCache.web.ts writes into
// the Cache API cache the service worker also reads, imageCache.native.ts stores nothing yet.
export interface ImageStore {
  /** False where there is no Cache API (native for now): nothing is downloaded. */
  readonly supported: boolean;
  /** The origin image URLs must resolve to; '' when unsupported. */
  readonly origin: string;
  /** The absolute URLs of every response already stored. */
  keys(): Promise<Set<string>>;
  /** Stores one response under its URL. Rejects like the platform does (QuotaExceededError). */
  put(url: string, response: Response): Promise<void>;
  delete(url: string): Promise<void>;
}

export declare function openImageStore(): ImageStore;
