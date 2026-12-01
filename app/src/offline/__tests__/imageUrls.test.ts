import { setImageUrls } from '../imageUrls';

const ORIGIN = 'https://rummage.example';

describe('setImageUrls', () => {
  it('returns [] for a set with no image URLs', () => {
    expect(setImageUrls(null, [{ imgUrl: null }, { imgUrl: null }], ORIGIN)).toEqual([]);
    expect(setImageUrls(null, [], ORIGIN)).toEqual([]);
  });

  it('resolves relative /img/ paths against the origin', () => {
    expect(setImageUrls('/img/sets/1-1.jpg', [{ imgUrl: '/img/parts/a.jpg' }], ORIGIN)).toEqual([
      `${ORIGIN}/img/parts/a.jpg`,
      `${ORIGIN}/img/sets/1-1.jpg`,
    ]);
  });

  it('collapses duplicates, including a part image equal to the set image', () => {
    const urls = setImageUrls(
      '/img/sets/1-1.jpg',
      [
        { imgUrl: '/img/parts/a.jpg' },
        { imgUrl: '/img/parts/a.jpg' },
        { imgUrl: '/img/sets/1-1.jpg' },
        { imgUrl: `${ORIGIN}/img/parts/a.jpg` },
      ],
      ORIGIN,
    );
    expect(urls).toEqual([`${ORIGIN}/img/parts/a.jpg`, `${ORIGIN}/img/sets/1-1.jpg`]);
  });

  it('skips null, off-origin, non-/img/ and unparseable values (T-05-04)', () => {
    const urls = setImageUrls(
      'https://cdn.example.com/x.jpg',
      [
        { imgUrl: null },
        { imgUrl: 'https://cdn.example.com/x.jpg' },
        { imgUrl: '//cdn.example.com/img/x.jpg' },
        { imgUrl: '/data/v1/x.jpg' },
        { imgUrl: '/imgx/a.jpg' },
        { imgUrl: 'http://[bad' },
        { imgUrl: '/img/parts/ok.jpg' },
      ],
      ORIGIN,
    );
    expect(urls).toEqual([`${ORIGIN}/img/parts/ok.jpg`]);
  });

  it('orders by plain code unit, not by locale', () => {
    const urls = setImageUrls(
      null,
      [{ imgUrl: '/img/b.jpg' }, { imgUrl: '/img/B.jpg' }, { imgUrl: '/img/a.jpg' }],
      ORIGIN,
    );
    expect(urls.map((u) => u.slice(ORIGIN.length))).toEqual([
      '/img/B.jpg',
      '/img/a.jpg',
      '/img/b.jpg',
    ]);
  });

  it('gives the same order for the same set every time', () => {
    const parts = [{ imgUrl: '/img/z.jpg' }, { imgUrl: '/img/m.jpg' }, { imgUrl: '/img/a.jpg' }];
    expect(setImageUrls(null, parts, ORIGIN)).toEqual(
      setImageUrls(null, [...parts].reverse(), ORIGIN),
    );
  });
});
