import type { ImageStore } from './imageCache';

// Saves the images of the sets the user adds into the offline image store (OFFL-03, D-01, D-05).
// Platform-neutral and free of DOM and Jest globals: the store, fetch, clock and sleep are injected,
// so the pacing and the failure rules are tested with a fake clock. Sets are processed one at a
// time in the order they were added.

/** Requests in flight at once. */
export const DOWNLOAD_CONCURRENCY = 6;
/** Minimum time between two request starts: about 12 a second, under the proxy's 20 r/s limit. */
export const DOWNLOAD_START_GAP_MS = 80;
/** Tries per image before it counts as missing. */
export const DOWNLOAD_ATTEMPTS = 3;
/** The wait before the second and the third try. */
export const RETRY_BACKOFF_MS = [1000, 2000] as const;
/** After a 429 no request starts for this long, whichever worker made it. */
export const RATE_LIMIT_PAUSE_MS = 2000;

/** What a set's card shows. `null` (reported through onStatus) means nothing: all saved or none. */
export type SetDownloadStatus =
  | { kind: 'waiting' }
  | { kind: 'downloading'; done: number; total: number }
  | { kind: 'missing'; missing: number; problem: 'offline' | 'storage-full' | null };

export interface ImageDownloaderDeps {
  store: ImageStore;
  fetch(url: string, signal: AbortSignal): Promise<Response>;
  now(): number;
  /** Resolves after `ms`, or at once when the signal aborts. */
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  online(): boolean;
  onStatus(setNum: string, status: SetDownloadStatus | null): void;
  /**
   * The persisted "no image" marks (D-02): a URL the proxy answered 404 for is remembered, so no
   * later run asks for it again. Without it a 404 only counts done for the current run.
   */
  gone?: {
    list(urls: readonly string[]): Promise<string[]>;
    mark(urls: readonly string[]): Promise<void>;
  };
}

export interface ImageDownloader {
  /** Queues a set's URLs. A set that is already queued or running is left alone. */
  enqueue(setNum: string, urls: readonly string[]): void;
  /** Stops the set's run (or removes it from the queue); resolves once nothing of it is in flight. */
  cancel(setNum: string): Promise<void>;
  has(setNum: string): boolean;
}

interface Job {
  setNum: string;
  urls: string[];
  controller: AbortController;
  cancelled: boolean;
  /** Set when a failure makes every further request pointless (storage full, offline). */
  stopped: boolean;
  problem: 'offline' | 'storage-full' | null;
  /** Resolves when the run has ended (or at once for a job that never started). */
  finished: Promise<void>;
  finish: () => void;
}

type Outcome = 'stored' | 'no-image' | 'failed' | 'aborted' | 'stopped';

/** Spaces out request starts and holds the pool after a 429; one per run. */
interface Pacer {
  start(): Promise<void>;
  pause(): void;
}

// A put that fails because the device is out of room: retrying cannot help (CONTEXT discretion).
function isQuotaError(e: unknown): boolean {
  return (
    typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'QuotaExceededError'
  );
}

export function createImageDownloader(deps: ImageDownloaderDeps): ImageDownloader {
  const queue: Job[] = [];
  let current: Job | null = null;

  function report(job: Job, status: SetDownloadStatus | null): void {
    if (job.cancelled) return;
    try {
      deps.onStatus(job.setNum, status);
    } catch (e) {
      console.warn('Could not report offline status:', e);
    }
  }

  function createPacer(signal: AbortSignal): Pacer {
    let lastStart = Number.NEGATIVE_INFINITY;
    let pausedUntil = Number.NEGATIVE_INFINITY;
    // Starts are serialised through one chain, so the gap holds across all workers.
    let gate: Promise<void> = Promise.resolve();
    return {
      start() {
        const turn = gate.then(async () => {
          for (;;) {
            if (signal.aborted) return;
            const wait = Math.max(
              lastStart + DOWNLOAD_START_GAP_MS - deps.now(),
              pausedUntil - deps.now(),
            );
            if (wait <= 0) break;
            await deps.sleep(wait, signal);
          }
          lastStart = deps.now();
        });
        gate = turn;
        return turn;
      },
      pause() {
        pausedUntil = Math.max(pausedUntil, deps.now() + RATE_LIMIT_PAUSE_MS);
      },
    };
  }

  // One image, up to DOWNLOAD_ATTEMPTS tries. Only a status-200 response is stored (T-05-05); a 404
  // is "no image" (D-02); a 429 holds the whole pool; everything else is retried with a backoff.
  async function download(job: Job, url: string, pacer: Pacer): Promise<Outcome> {
    const { signal } = job.controller;
    for (let attempt = 1; ; attempt += 1) {
      await pacer.start();
      if (signal.aborted) return 'aborted';
      if (job.stopped) return 'stopped';

      let status: number | null = null;
      let response: Response | null = null;
      try {
        response = await deps.fetch(url, signal);
        status = response.status;
      } catch (e) {
        if (signal.aborted) return 'aborted';
        console.warn(`Could not fetch ${url}:`, e);
      }
      if (signal.aborted) return 'aborted';

      if (response && status === 200) {
        try {
          await deps.store.put(url, response);
          return 'stored';
        } catch (e) {
          if (isQuotaError(e)) {
            job.stopped = true;
            job.problem = 'storage-full';
            return 'stopped';
          }
          console.warn(`Could not store ${url}:`, e);
          return 'failed';
        }
      }
      if (status === 404) {
        try {
          await deps.gone?.mark([url]);
        } catch (e) {
          console.warn(`Could not remember that ${url} has no image:`, e);
        }
        return 'no-image';
      }
      if (status === 429) pacer.pause();

      // Offline, every other request would fail the same way: end the run now and say why.
      if (!deps.online()) {
        job.stopped = true;
        job.problem ??= 'offline';
        return 'failed';
      }
      if (attempt >= DOWNLOAD_ATTEMPTS) return 'failed';
      // A 429 already waits out the pool pause at the next start.
      if (status !== 429) await deps.sleep(RETRY_BACKOFF_MS[attempt - 1], signal);
    }
  }

  async function run(job: Job): Promise<void> {
    const { signal } = job.controller;
    const total = job.urls.length;
    let done = 0;

    report(job, { kind: 'downloading', done, total });
    let have = new Set<string>();
    try {
      have = await deps.store.keys();
    } catch (e) {
      console.warn('Could not list the saved images:', e);
    }
    let todo = job.urls.filter((url) => !have.has(url));
    // URLs the proxy is known not to have count as done and are never asked for again (D-02).
    if (deps.gone && todo.length > 0) {
      try {
        const gone = new Set(await deps.gone.list(todo));
        todo = todo.filter((url) => !gone.has(url));
      } catch (e) {
        console.warn('Could not read the images marked as missing:', e);
      }
    }
    done = total - todo.length;
    report(job, { kind: 'downloading', done, total });

    const pacer = createPacer(signal);
    let next = 0;
    const worker = async (): Promise<void> => {
      while (!signal.aborted && !job.stopped) {
        const index = next++;
        if (index >= todo.length) return;
        const outcome = await download(job, todo[index], pacer);
        if (outcome === 'aborted' || outcome === 'stopped') return;
        if (outcome !== 'failed') done += 1;
        report(job, { kind: 'downloading', done, total });
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(DOWNLOAD_CONCURRENCY, todo.length) }, () => worker()),
    );

    if (job.cancelled) {
      deps.onStatus(job.setNum, null);
      return;
    }
    // Everything that is neither saved nor "no image" is missing, including what a stopped run
    // never got to.
    const missing = total - done;
    report(job, missing === 0 ? null : { kind: 'missing', missing, problem: job.problem });
  }

  function pump(): void {
    if (current) return;
    const job = queue.shift();
    if (!job) return;
    current = job;
    run(job)
      .catch((e: unknown) => console.warn(`Saving images for ${job.setNum} failed:`, e))
      .finally(() => {
        current = null;
        job.finish();
        pump();
      });
  }

  function has(setNum: string): boolean {
    return current?.setNum === setNum || queue.some((job) => job.setNum === setNum);
  }

  return {
    enqueue(setNum, urls) {
      if (has(setNum)) return;
      const distinct = [...new Set(urls)];
      if (distinct.length === 0) {
        deps.onStatus(setNum, null);
        return;
      }
      let finish = () => {};
      const finished = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const job: Job = {
        setNum,
        urls: distinct,
        controller: new AbortController(),
        cancelled: false,
        stopped: false,
        problem: null,
        finished,
        finish,
      };
      queue.push(job);
      if (current) deps.onStatus(setNum, { kind: 'waiting' });
      pump();
    },

    async cancel(setNum) {
      const queued = queue.findIndex((job) => job.setNum === setNum);
      if (queued >= 0) {
        const [job] = queue.splice(queued, 1);
        job.cancelled = true;
        job.finish();
        deps.onStatus(setNum, null);
        return;
      }
      if (current && current.setNum === setNum) {
        const job = current;
        job.cancelled = true;
        job.controller.abort();
        await job.finished;
        return;
      }
      deps.onStatus(setNum, null);
    },

    has,
  };
}
