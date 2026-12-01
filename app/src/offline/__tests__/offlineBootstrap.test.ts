import type { SetPartRecord, SetRecord } from '../../data/types';
import type { ImageStore } from '../imageCache';
import { runOfflineBootstrap, type OfflineBootstrapDeps } from '../offlineBootstrap';

// The start-up resume and sweep with injected fakes: no DOM, no Cache API, no database.

const ORIGIN = 'https://x.test';
const abs = (path: string) => `${ORIGIN}${path}`;

interface FakeSet {
  setNum: string;
  addedAt: string;
  imgUrl: string | null;
  parts: (string | null)[];
}

interface Options {
  sets: FakeSet[];
  cached?: string[];
  gone?: string[];
  online?: boolean;
  supported?: boolean;
  listSetsFails?: boolean;
  loadPartsFails?: string[];
  deleteFails?: string[];
  claimed?: (url: string) => boolean;
}

function harness(options: Options) {
  const log: string[] = [];
  const resumed: { setNum: string; urls: string[]; missing: number; online: boolean }[] = [];
  const deleted: string[] = [];
  const store: ImageStore = {
    supported: options.supported ?? true,
    origin: ORIGIN,
    keys: async () => {
      log.push('keys');
      return new Set(options.cached ?? []);
    },
    put: async () => {},
    delete: async (url) => {
      if (options.deleteFails?.includes(url)) throw new Error('delete failed');
      deleted.push(url);
    },
  };
  const deps: OfflineBootstrapDeps = {
    sets: {
      listSets: async () => {
        log.push('listSets');
        if (options.listSetsFails) throw new Error('list failed');
        return options.sets.map(
          (s) => ({ setNum: s.setNum, addedAt: s.addedAt, imgUrl: s.imgUrl }) as SetRecord,
        );
      },
      loadParts: async (setNum) => {
        log.push(`loadParts ${setNum}`);
        if (options.loadPartsFails?.includes(setNum)) throw new Error('load failed');
        const set = options.sets.find((s) => s.setNum === setNum);
        return (set?.parts ?? []).map((imgUrl) => ({ imgUrl }) as SetPartRecord);
      },
    },
    store,
    gone: {
      listGone: async (urls) => {
        const gone = new Set(options.gone ?? []);
        return urls.filter((u) => gone.has(u));
      },
    },
    online: () => options.online ?? true,
    resume: (setNum, urls, missing, online) => {
      resumed.push({ setNum, urls: [...urls], missing, online });
    },
    claimed: options.claimed,
  };
  return { deps, log, resumed, deleted, run: () => runOfflineBootstrap(deps) };
}

const T = (n: number) => `2026-11-28T10:0${n}:00.000Z`;

describe('runOfflineBootstrap resume', () => {
  it('resumes a set with a missing image, passing the full list and the missing count', async () => {
    const h = harness({
      sets: [
        { setNum: 'A-1', addedAt: T(1), imgUrl: '/img/s.jpg', parts: ['/img/a.jpg', '/img/b.jpg'] },
      ],
      cached: [abs('/img/s.jpg'), abs('/img/a.jpg')],
    });
    await h.run();
    expect(h.resumed).toEqual([
      {
        setNum: 'A-1',
        urls: [abs('/img/a.jpg'), abs('/img/b.jpg'), abs('/img/s.jpg')],
        missing: 1,
        online: true,
      },
    ]);
  });

  it('starts nothing for a set whose images are all cached', async () => {
    const h = harness({
      sets: [{ setNum: 'A-1', addedAt: T(1), imgUrl: '/img/s.jpg', parts: ['/img/a.jpg'] }],
      cached: [abs('/img/s.jpg'), abs('/img/a.jpg')],
    });
    await h.run();
    expect(h.resumed).toEqual([]);
  });

  it('does not count URLs listed as gone as missing', async () => {
    const h = harness({
      sets: [{ setNum: 'A-1', addedAt: T(1), imgUrl: '/img/s.jpg', parts: ['/img/a.jpg'] }],
      cached: [abs('/img/s.jpg')],
      gone: [abs('/img/a.jpg')],
    });
    await h.run();
    expect(h.resumed).toEqual([]);
  });

  it('calls resume with online false and the missing count when offline', async () => {
    const h = harness({
      sets: [{ setNum: 'A-1', addedAt: T(1), imgUrl: '/img/s.jpg', parts: ['/img/a.jpg'] }],
      online: false,
    });
    await h.run();
    expect(h.resumed).toHaveLength(1);
    expect(h.resumed[0]).toMatchObject({ setNum: 'A-1', missing: 2, online: false });
  });

  it('calls nothing when the store is unsupported', async () => {
    const h = harness({
      sets: [{ setNum: 'A-1', addedAt: T(1), imgUrl: '/img/s.jpg', parts: [] }],
      supported: false,
    });
    await h.run();
    expect(h.resumed).toEqual([]);
    expect(h.log).toEqual([]);
    expect(h.deleted).toEqual([]);
  });

  it('resumes oldest added first, ties by set number in code-unit order', async () => {
    const h = harness({
      sets: [
        { setNum: 'b-1', addedAt: T(2), imgUrl: '/img/b.jpg', parts: [] },
        { setNum: 'B-2', addedAt: T(1), imgUrl: '/img/b2.jpg', parts: [] },
        { setNum: 'a-1', addedAt: T(1), imgUrl: '/img/a.jpg', parts: [] },
        { setNum: 'C-3', addedAt: T(3), imgUrl: '/img/c.jpg', parts: [] },
      ],
    });
    await h.run();
    // 'B-2' < 'a-1' in code units (uppercase first), both added at T(1).
    expect(h.resumed.map((r) => r.setNum)).toEqual(['B-2', 'a-1', 'b-1', 'C-3']);
  });

  it('skips a set whose parts cannot be read and carries on', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const h = harness({
        sets: [
          { setNum: 'A-1', addedAt: T(1), imgUrl: '/img/a.jpg', parts: [] },
          { setNum: 'B-1', addedAt: T(2), imgUrl: '/img/b.jpg', parts: [] },
        ],
        loadPartsFails: ['A-1'],
      });
      await h.run();
      expect(h.resumed.map((r) => r.setNum)).toEqual(['B-1']);
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('never resumes a URL outside /img/ or on another origin', async () => {
    const h = harness({
      sets: [
        {
          setNum: 'A-1',
          addedAt: T(1),
          imgUrl: 'https://evil.test/img/s.jpg',
          parts: ['/other/a.jpg'],
        },
      ],
    });
    await h.run();
    expect(h.resumed).toEqual([]);
  });
});

describe('runOfflineBootstrap sweep', () => {
  const live: FakeSet = {
    setNum: 'A-1',
    addedAt: T(1),
    imgUrl: '/img/s.jpg',
    parts: ['/img/a1.jpg'],
  };

  it('deletes a cached image no live set uses and keeps the ones a set uses', async () => {
    const h = harness({
      sets: [live],
      cached: [abs('/img/a1.jpg'), abs('/img/s.jpg'), abs('/img/x.jpg')],
    });
    await h.run();
    expect(h.deleted).toEqual([abs('/img/x.jpg')]);
  });

  it('reads the cache keys before the sets', async () => {
    const h = harness({ sets: [live], cached: [abs('/img/x.jpg')] });
    await h.run();
    expect(h.log.indexOf('keys')).toBeGreaterThanOrEqual(0);
    expect(h.log.indexOf('keys')).toBeLessThan(h.log.indexOf('listSets'));
  });

  it('deletes nothing when listSets rejects', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const h = harness({ sets: [live], cached: [abs('/img/x.jpg')], listSetsFails: true });
      await h.run();
      expect(h.deleted).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });

  it('deletes nothing when loadParts rejects for any set', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const h = harness({
        sets: [live, { setNum: 'B-1', addedAt: T(2), imgUrl: '/img/b.jpg', parts: [] }],
        cached: [abs('/img/x.jpg')],
        loadPartsFails: ['B-1'],
      });
      await h.run();
      expect(h.deleted).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });

  it('logs a delete that rejects and still runs the remaining deletes', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const h = harness({
        sets: [live],
        cached: [abs('/img/x1.jpg'), abs('/img/x2.jpg'), abs('/img/x3.jpg')],
        deleteFails: [abs('/img/x1.jpg')],
      });
      await h.run();
      expect(h.deleted).toEqual([abs('/img/x2.jpg'), abs('/img/x3.jpg')]);
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('never deletes a key outside /img/', async () => {
    const h = harness({
      sets: [live],
      cached: [abs('/other/x.jpg'), abs('/index.html'), 'not a url', abs('/img/x.jpg')],
    });
    await h.run();
    expect(h.deleted).toEqual([abs('/img/x.jpg')]);
  });

  it('keeps an image another live set uses while a removed set is gone from the list', async () => {
    const h = harness({
      sets: [
        live,
        { setNum: 'B-1', addedAt: T(2), imgUrl: null, parts: ['/img/a1.jpg', '/img/b.jpg'] },
      ],
      cached: [abs('/img/a1.jpg'), abs('/img/b.jpg'), abs('/img/removed-only.jpg')],
    });
    await h.run();
    expect(h.deleted).toEqual([abs('/img/removed-only.jpg')]);
  });

  it('keeps an image a set added during the run claims (WR-04)', async () => {
    // B-1 was added (or re-added) while the bootstrap ran: not in the listed sets, but its
    // downloader may already count /img/b.jpg as saved.
    let addedDuringRun = false;
    const h = harness({
      sets: [live],
      cached: [abs('/img/b.jpg'), abs('/img/x.jpg')],
      claimed: (url) => addedDuringRun && url === abs('/img/b.jpg'),
    });
    const loadParts = h.deps.sets.loadParts;
    h.deps.sets.loadParts = async (setNum) => {
      addedDuringRun = true;
      return loadParts(setNum);
    };
    await h.run();
    expect(h.deleted).toEqual([abs('/img/x.jpg')]);
  });
});
