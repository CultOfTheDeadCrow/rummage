import type { ImageDownloader } from '../imageDownloader';
import type { ImageStore } from '../imageCache';
import { createOfflineDownloads } from '../offlineDownloads';

// The session bookkeeping around the downloader (remembered lists, removed sets) with a fake
// downloader and store: no Cache API, no fetch.

const ORIGIN = 'https://x.test';

function harness() {
  const enqueued: { setNum: string; urls: string[] }[] = [];
  const cancelled: string[] = [];
  const downloader: ImageDownloader = {
    enqueue: (setNum, urls) => {
      enqueued.push({ setNum, urls: [...urls] });
    },
    cancel: async (setNum) => {
      cancelled.push(setNum);
    },
    has: () => false,
  };
  const store: ImageStore = {
    supported: true,
    origin: ORIGIN,
    keys: async () => new Set<string>(),
    put: async () => {},
    delete: async () => {},
  };
  const downloads = createOfflineDownloads({ store, downloader });
  return { downloads, enqueued, cancelled };
}

const URLS = [`${ORIGIN}/img/a.jpg`, `${ORIGIN}/img/b.jpg`];

describe('offline downloads of a removed set (WR-03)', () => {
  it('a start-up resume that arrives after the cancel downloads nothing', async () => {
    const h = harness();

    await h.downloads.cancel('A-1');
    h.downloads.resume('A-1', URLS, 2, true);
    h.downloads.retry('A-1');

    expect(h.cancelled).toEqual(['A-1']);
    expect(h.enqueued).toEqual([]);
  });

  it('adding the set again lifts the block', async () => {
    const h = harness();
    await h.downloads.cancel('A-1');

    h.downloads.enqueueSet({ setNum: 'A-1', imgUrl: '/img/s.jpg' }, [{ imgUrl: '/img/a.jpg' }]);
    h.downloads.resume('A-1', URLS, 2, true);

    expect(h.enqueued.map((e) => e.setNum)).toEqual(['A-1', 'A-1']);
  });

  it('other sets still resume', async () => {
    const h = harness();
    await h.downloads.cancel('A-1');

    h.downloads.resume('B-2', URLS, 2, true);

    expect(h.enqueued).toEqual([{ setNum: 'B-2', urls: URLS }]);
  });
});

describe('images claimed by a set added this session (WR-04)', () => {
  it('claims every image URL of a set added this session, and nothing else', () => {
    const h = harness();
    expect(h.downloads.claimed(`${ORIGIN}/img/a.jpg`)).toBe(false);

    h.downloads.enqueueSet({ setNum: 'A-1', imgUrl: '/img/s.jpg' }, [{ imgUrl: '/img/a.jpg' }]);

    expect(h.downloads.claimed(`${ORIGIN}/img/a.jpg`)).toBe(true);
    expect(h.downloads.claimed(`${ORIGIN}/img/s.jpg`)).toBe(true);
    expect(h.downloads.claimed(`${ORIGIN}/img/x.jpg`)).toBe(false);
  });
});

describe('a removal that failed (WR-05)', () => {
  it('queues the download again from the list the set had', async () => {
    const h = harness();
    h.downloads.resume('A-1', URLS, 2, true);
    await h.downloads.cancel('A-1');

    h.downloads.restore('A-1');

    expect(h.enqueued).toEqual([
      { setNum: 'A-1', urls: URLS },
      { setNum: 'A-1', urls: URLS },
    ]);
    // Retry works again.
    h.downloads.retry('A-1');
    expect(h.enqueued).toHaveLength(3);
  });

  it('restarts with a start-up resume that arrived while the removal ran', async () => {
    const h = harness();
    await h.downloads.cancel('A-1');
    h.downloads.resume('A-1', URLS, 2, true);
    expect(h.enqueued).toEqual([]);

    h.downloads.restore('A-1');

    expect(h.enqueued).toEqual([{ setNum: 'A-1', urls: URLS }]);
  });

  it('starts nothing for a set that had no download, or was never cancelled', async () => {
    const h = harness();
    await h.downloads.cancel('A-1');
    h.downloads.restore('A-1');
    h.downloads.restore('B-2');
    expect(h.enqueued).toEqual([]);
  });
});
