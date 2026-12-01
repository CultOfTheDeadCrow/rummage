import type { ImageStore } from '../imageCache';
import {
  createImageDownloader,
  DOWNLOAD_CONCURRENCY,
  DOWNLOAD_START_GAP_MS,
  RATE_LIMIT_PAUSE_MS,
  RETRY_BACKOFF_MS,
  type SetDownloadStatus,
} from '../imageDownloader';

// The downloader on a virtual clock: sleep() only advances when the test loop fires the earliest
// timer, so the pacing numbers are measured in virtual milliseconds and the tests are instant.

type FetchResult = number | 'reject';

interface Options {
  /** What a fetch of `url` answers; called once per attempt (attempt counts from 1). */
  answer?: (url: string, attempt: number) => FetchResult;
  /** Virtual time a fetch takes. */
  latency?: number;
  stored?: string[];
  putError?: (url: string) => Error | null;
  online?: () => boolean;
  /** Passing this gives the downloader a `gone` dependency that already knows these URLs. */
  gone?: { stored?: string[]; markFails?: boolean };
}

const urlsOf = (n: number, prefix = 'u') =>
  Array.from(
    { length: n },
    (_, i) => `https://x.test/img/${prefix}${String(i).padStart(3, '0')}.jpg`,
  );

function harness(options: Options = {}) {
  let clock = 0;
  const timers: { at: number; fire: () => void }[] = [];
  const sleep = (ms: number, signal: AbortSignal) =>
    new Promise<void>((resolve) => {
      if (signal.aborted) {
        resolve();
        return;
      }
      const timer = {
        at: clock + ms,
        fire: () => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        },
      };
      const onAbort = () => {
        const i = timers.indexOf(timer);
        if (i >= 0) timers.splice(i, 1);
        resolve();
      };
      signal.addEventListener('abort', onAbort);
      timers.push(timer);
    });

  const calls: { url: string; at: number; attempt: number }[] = [];
  const attempts = new Map<string, number>();
  let inFlight = 0;
  let maxInFlight = 0;
  const fetchFn = async (url: string, signal: AbortSignal): Promise<Response> => {
    const attempt = (attempts.get(url) ?? 0) + 1;
    attempts.set(url, attempt);
    calls.push({ url, at: clock, attempt });
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    try {
      if (options.latency) {
        await sleep(options.latency, signal);
        if (signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      }
      const result = options.answer ? options.answer(url, attempt) : 200;
      if (result === 'reject') throw new TypeError('Failed to fetch');
      return { status: result } as Response;
    } finally {
      inFlight -= 1;
    }
  };

  const saved = new Set<string>(options.stored ?? []);
  const putLog: { url: string; at: number }[] = [];
  const store: ImageStore = {
    supported: true,
    origin: 'https://x.test',
    keys: async () => new Set(saved),
    put: async (url) => {
      const error = options.putError?.(url);
      if (error) throw error;
      saved.add(url);
      putLog.push({ url, at: clock });
    },
    delete: async () => {},
  };

  const goneSet = new Set<string>(options.gone?.stored ?? []);
  const marked: string[] = [];
  const gone = options.gone
    ? {
        list: async (urls: readonly string[]) => urls.filter((u) => goneSet.has(u)),
        mark: async (urls: readonly string[]) => {
          if (options.gone?.markFails) throw new Error('mark failed');
          for (const u of urls) {
            goneSet.add(u);
            marked.push(u);
          }
        },
      }
    : undefined;

  const statuses: { setNum: string; status: SetDownloadStatus | null; at: number }[] = [];
  const downloader = createImageDownloader({
    store,
    fetch: fetchFn,
    now: () => clock,
    sleep,
    online: options.online ?? (() => true),
    gone,
    onStatus: (setNum, status) => statuses.push({ setNum, status, at: clock }),
  });

  const flush = async () => {
    for (let i = 0; i < 300; i += 1) await Promise.resolve();
  };
  /** Runs until nothing is waiting: microtasks first, then the earliest timer. */
  const settle = async () => {
    for (;;) {
      await flush();
      if (timers.length === 0) return;
      timers.sort((a, b) => a.at - b.at);
      const next = timers.shift()!;
      clock = Math.max(clock, next.at);
      next.fire();
    }
  };

  return {
    downloader,
    calls,
    statuses,
    saved,
    putLog,
    marked,
    settle,
    flush,
    now: () => clock,
    maxInFlight: () => maxInFlight,
    last: (setNum: string) => [...statuses].reverse().find((s) => s.setNum === setNum)?.status,
    callsFor: (url: string) => calls.filter((c) => c.url === url),
  };
}

describe('image downloader', () => {
  it('fetches and stores each URL once and ends quietly', async () => {
    const h = harness();
    const urls = urlsOf(5);
    h.downloader.enqueue('A', urls);
    await h.settle();
    expect(h.calls.map((c) => c.url)).toEqual(urls);
    expect([...h.saved].sort()).toEqual(urls);
    expect(h.last('A')).toBeNull();
    expect(h.statuses[0].status).toEqual({ kind: 'downloading', done: 0, total: 5 });
    const counts = h.statuses.flatMap((s) =>
      s.status?.kind === 'downloading' ? [s.status.done] : [],
    );
    expect(Math.max(...counts)).toBe(5);
  });

  it('fetches a URL once even when it is listed twice', async () => {
    const h = harness();
    const [a] = urlsOf(1);
    h.downloader.enqueue('A', [a, a, a]);
    await h.settle();
    expect(h.calls).toHaveLength(1);
  });

  it('reports null and fetches nothing for an empty list', async () => {
    const h = harness();
    h.downloader.enqueue('A', []);
    await h.settle();
    expect(h.calls).toHaveLength(0);
    expect(h.statuses).toEqual([{ setNum: 'A', status: null, at: 0 }]);
    expect(h.downloader.has('A')).toBe(false);
  });

  it('never has more than 6 requests in flight', async () => {
    const h = harness({ latency: 1000 });
    h.downloader.enqueue('A', urlsOf(30));
    await h.settle();
    expect(DOWNLOAD_CONCURRENCY).toBe(6);
    expect(h.maxInFlight()).toBe(6);
    expect(h.calls).toHaveLength(30);
  });

  it('starts requests at least 80 ms apart, at most 13 in any 1000 ms', async () => {
    const h = harness();
    h.downloader.enqueue('A', urlsOf(30));
    await h.settle();
    const starts = h.calls.map((c) => c.at);
    for (let i = 1; i < starts.length; i += 1) {
      expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(DOWNLOAD_START_GAP_MS);
    }
    for (let i = 0; i + 13 < starts.length; i += 1) {
      expect(starts[i + 13] - starts[i]).toBeGreaterThanOrEqual(1000);
    }
  });

  it('does not fetch URLs that are already stored and counts them as done', async () => {
    const urls = urlsOf(5);
    const h = harness({ stored: urls.slice(0, 3) });
    h.downloader.enqueue('A', urls);
    await h.settle();
    expect(h.calls.map((c) => c.url)).toEqual(urls.slice(3));
    expect(
      h.statuses.find((s) => s.status?.kind === 'downloading' && s.status.done === 3),
    ).toBeTruthy();
    expect(h.last('A')).toBeNull();
  });

  it('reports null at once when everything is stored already', async () => {
    const urls = urlsOf(3);
    const h = harness({ stored: urls });
    h.downloader.enqueue('A', urls);
    await h.settle();
    expect(h.calls).toHaveLength(0);
    expect(h.last('A')).toBeNull();
  });

  it('counts a 404 as no image: done, not missing, not stored', async () => {
    const urls = urlsOf(3);
    const h = harness({ answer: (url) => (url === urls[1] ? 404 : 200) });
    h.downloader.enqueue('A', urls);
    await h.settle();
    expect(h.callsFor(urls[1])).toHaveLength(1);
    expect(h.saved.has(urls[1])).toBe(false);
    expect(h.saved.size).toBe(2);
    expect(h.last('A')).toBeNull();
  });

  it('pauses the whole pool for 2 s after a 429, then retries the URL', async () => {
    const urls = urlsOf(10);
    const h = harness({ answer: (url, attempt) => (url === urls[2] && attempt === 1 ? 429 : 200) });
    h.downloader.enqueue('A', urls);
    await h.settle();
    const limited = h.callsFor(urls[2])[0];
    const after = h.calls.filter((c) => c !== limited && c.at > limited.at);
    expect(after.length).toBeGreaterThan(0);
    expect(Math.min(...after.map((c) => c.at)) - limited.at).toBeGreaterThanOrEqual(
      RATE_LIMIT_PAUSE_MS,
    );
    expect(h.callsFor(urls[2])).toHaveLength(2);
    expect(h.saved.has(urls[2])).toBe(true);
    expect(h.last('A')).toBeNull();
  });

  it.each([
    ['a 500', (): FetchResult => 500],
    ['a network error', (): FetchResult => 'reject'],
    ['a 206', (): FetchResult => 206],
    ['a status 0 (opaque)', (): FetchResult => 0],
  ])(
    'retries %s three times with 1 s then 2 s backoff, then counts it missing',
    async (_n, answer) => {
      const urls = urlsOf(1);
      const h = harness({ answer });
      h.downloader.enqueue('A', urls);
      await h.settle();
      const calls = h.callsFor(urls[0]);
      expect(calls).toHaveLength(3);
      expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(RETRY_BACKOFF_MS[0]);
      expect(calls[2].at - calls[1].at).toBeGreaterThanOrEqual(RETRY_BACKOFF_MS[1]);
      expect(h.putLog).toHaveLength(0);
      expect(h.last('A')).toEqual({ kind: 'missing', missing: 1, problem: null });
    },
  );

  it('stores an image that succeeds on the second attempt', async () => {
    const urls = urlsOf(1);
    const h = harness({ answer: (_u, attempt) => (attempt === 1 ? 503 : 200) });
    h.downloader.enqueue('A', urls);
    await h.settle();
    expect(h.saved.has(urls[0])).toBe(true);
    expect(h.last('A')).toBeNull();
  });

  it('counts only the failed images as missing', async () => {
    const urls = urlsOf(4);
    const h = harness({ answer: (url) => (url === urls[0] || url === urls[3] ? 500 : 200) });
    h.downloader.enqueue('A', urls);
    await h.settle();
    expect(h.last('A')).toEqual({ kind: 'missing', missing: 2, problem: null });
  });

  it('counts a put that fails for another reason as missing', async () => {
    const urls = urlsOf(2);
    const h = harness({ putError: (url) => (url === urls[0] ? new Error('boom') : null) });
    h.downloader.enqueue('A', urls);
    await h.settle();
    expect(h.last('A')).toEqual({ kind: 'missing', missing: 1, problem: null });
  });

  it('stops the run on QuotaExceededError: storage-full, no further fetch starts', async () => {
    const urls = urlsOf(10);
    const quota = Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    const h = harness({ putError: () => quota });
    h.downloader.enqueue('A', urls);
    await h.settle();
    expect(h.calls).toHaveLength(1);
    expect(h.last('A')).toEqual({ kind: 'missing', missing: 10, problem: 'storage-full' });
    expect(h.downloader.has('A')).toBe(false);
  });

  it('ends with problem offline when the failures happened offline, without backoff', async () => {
    const urls = urlsOf(3);
    const h = harness({ answer: () => 'reject', online: () => false });
    h.downloader.enqueue('A', urls);
    await h.settle();
    expect(h.last('A')).toEqual({ kind: 'missing', missing: 3, problem: 'offline' });
    expect(h.now()).toBeLessThan(RETRY_BACKOFF_MS[0]);
  });

  it('cancel stops the run: no fetch or put afterwards, status null, never missing', async () => {
    const h = harness({ latency: 1000 });
    h.downloader.enqueue('A', urlsOf(20));
    await h.flush();
    expect(h.calls.length).toBeGreaterThan(0);
    const cancelled = h.downloader.cancel('A');
    const callsAtCancel = h.calls.length;
    const putsAtCancel = h.putLog.length;
    await cancelled;
    await h.settle();
    expect(h.calls).toHaveLength(callsAtCancel);
    expect(h.putLog).toHaveLength(putsAtCancel);
    expect(h.last('A')).toBeNull();
    expect(h.statuses.some((s) => s.status?.kind === 'missing')).toBe(false);
    expect(h.downloader.has('A')).toBe(false);
  });

  it('cancel starts the next queued set', async () => {
    const h = harness({ latency: 1000 });
    h.downloader.enqueue('A', urlsOf(20, 'a'));
    h.downloader.enqueue('B', urlsOf(2, 'b'));
    await h.flush();
    await h.downloader.cancel('A');
    await h.settle();
    expect(h.calls.filter((c) => c.url.includes('/b')).length).toBe(2);
    expect(h.last('B')).toBeNull();
  });

  it('cancel removes a queued set without ever fetching it', async () => {
    const h = harness({ latency: 1000 });
    h.downloader.enqueue('A', urlsOf(2, 'a'));
    h.downloader.enqueue('B', urlsOf(2, 'b'));
    await h.downloader.cancel('B');
    await h.settle();
    expect(h.calls.some((c) => c.url.includes('/b'))).toBe(false);
    expect(h.last('B')).toBeNull();
    expect(h.last('A')).toBeNull();
  });

  it('downloads one set at a time and reports waiting for the second', async () => {
    const h = harness({ latency: 100 });
    h.downloader.enqueue('A', urlsOf(3, 'a'));
    h.downloader.enqueue('B', urlsOf(3, 'b'));
    expect(h.statuses.find((s) => s.setNum === 'B')?.status).toEqual({ kind: 'waiting' });
    await h.settle();
    const lastA = Math.max(...h.calls.filter((c) => c.url.includes('/a')).map((c) => c.at));
    const firstB = Math.min(...h.calls.filter((c) => c.url.includes('/b')).map((c) => c.at));
    expect(firstB).toBeGreaterThanOrEqual(lastA);
    const bKinds = h.statuses.filter((s) => s.setNum === 'B').map((s) => s.status?.kind ?? null);
    expect(bKinds[0]).toBe('waiting');
    expect(bKinds).toContain('downloading');
    expect(h.last('B')).toBeNull();
  });

  it('leaves a set that is already queued or running alone', async () => {
    const h = harness({ latency: 100 });
    const urls = urlsOf(3);
    h.downloader.enqueue('A', urls);
    h.downloader.enqueue('A', urls);
    expect(h.downloader.has('A')).toBe(true);
    await h.settle();
    expect(h.calls).toHaveLength(3);
  });

  describe('with a gone dependency (D-02 no image)', () => {
    it('marks a 404 once and counts it done', async () => {
      const urls = urlsOf(3);
      const h = harness({ answer: (url) => (url === urls[1] ? 404 : 200), gone: {} });
      h.downloader.enqueue('A', urls);
      await h.settle();
      expect(h.marked).toEqual([urls[1]]);
      expect(h.callsFor(urls[1])).toHaveLength(1);
      expect(h.last('A')).toBeNull();
    });

    it('never fetches a URL reported gone and counts it done', async () => {
      const urls = urlsOf(4);
      const h = harness({ gone: { stored: [urls[0], urls[2]] } });
      h.downloader.enqueue('A', urls);
      await h.settle();
      expect(h.calls.map((c) => c.url)).toEqual([urls[1], urls[3]]);
      expect(h.statuses.some((s) => s.status?.kind === 'downloading' && s.status.done === 2)).toBe(
        true,
      );
      expect(h.last('A')).toBeNull();
    });

    it('logs a mark that rejects and still counts the URL done', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const urls = urlsOf(2);
        const h = harness({
          answer: (url) => (url === urls[0] ? 404 : 200),
          gone: { markFails: true },
        });
        h.downloader.enqueue('A', urls);
        await h.settle();
        expect(warn).toHaveBeenCalled();
        expect(h.last('A')).toBeNull();
      } finally {
        warn.mockRestore();
      }
    });

    it('keeps the 05-03 behaviour without a gone dependency', async () => {
      const urls = urlsOf(2);
      const h = harness({ answer: (url) => (url === urls[0] ? 404 : 200) });
      h.downloader.enqueue('A', urls);
      await h.settle();
      expect(h.last('A')).toBeNull();
      expect(h.marked).toEqual([]);
    });
  });
});
