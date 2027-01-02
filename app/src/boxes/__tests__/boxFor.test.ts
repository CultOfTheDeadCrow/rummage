import { BOX_NAMES, boxFor, type BoxId } from '../boxFor';
import { BOX_SYMBOLS } from '../symbols';

function part(categoryId: number, sizeKey: number | null = null, isTrans = false) {
  return { partNum: 'x', categoryId, sizeKey, isTrans };
}

describe('boxFor', () => {
  it.each<[string, number, BoxId]>([
    ['Technic Axles', 46, 'axles'],
    ['Technic Pins', 53, 'pins'],
    ['Technic Beams', 51, 'beams'],
    ['Technic Connectors', 12, 'connectors'],
    ['Technic Gears', 52, 'gears'],
    ['Wheels and Tyres', 29, 'wheels'],
    ['Minifig Heads', 59, 'figures'],
    ['Plants & Trees', 76, 'windows-plants'],
    ['Technic Panels', 40, 'large'],
  ])('%s go by category', (_name, categoryId, box) => {
    expect(boxFor(part(categoryId))).toBe(box);
  });

  it('puts transparent parts in their own box, before small and category', () => {
    expect(boxFor(part(14, 1, true))).toBe('transparent');
    expect(boxFor(part(16, 4, true))).toBe('transparent');
  });

  it('puts 1 x 1 bricks and plates in the small box, larger ones by category', () => {
    expect(boxFor(part(11, 1))).toBe('small');
    expect(boxFor(part(14, 1))).toBe('small');
    expect(boxFor(part(14, 2))).toBe('plates');
    expect(boxFor(part(11, 8))).toBe('bricks');
    expect(boxFor(part(11, null))).toBe('bricks');
  });

  it('keeps a small pin with the pins', () => {
    expect(boxFor(part(53, 0.5))).toBe('pins');
  });

  it('gives the mixed box to a category without a box, whatever its size', () => {
    expect(boxFor(part(18, 1))).toBe('mixed'); // Hinges
    expect(boxFor(part(9999))).toBe('mixed');
  });

  it('has a different picture and name for every box', () => {
    const ids = Object.keys(BOX_NAMES);
    expect(Object.keys(BOX_SYMBOLS).sort()).toEqual([...ids].sort());
    expect(new Set(Object.values(BOX_SYMBOLS)).size).toBe(ids.length);
    expect(new Set(Object.values(BOX_NAMES)).size).toBe(ids.length);
  });
});
