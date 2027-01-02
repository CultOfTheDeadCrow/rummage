import type { SetPartRecord } from '../data/types';

// Which storage box a part belongs in. The family keeps its loose parts in boxes sorted by kind of
// part; this table is that arrangement. To move a category to another box, change CATEGORY_BOX; to
// move one part, add it to PART_BOX.

export type BoxId =
  | 'axles'
  | 'pins'
  | 'beams'
  | 'connectors'
  | 'gears'
  | 'wheels'
  | 'figures'
  | 'windows-plants'
  | 'transparent'
  | 'small'
  | 'large'
  | 'bricks'
  | 'plates'
  | 'mixed';

/** The box names exactly as printed on the stickers, so they are German in the English app. */
export const BOX_NAMES: Record<BoxId, string> = {
  axles: 'Achsen',
  pins: 'Pins',
  beams: 'Lochbalken',
  connectors: 'Verbinder',
  gears: 'Zahnräder',
  wheels: 'Räder',
  figures: 'Figuren',
  'windows-plants': 'Fenster und Pflanzen',
  transparent: 'Durchsichtige Teile',
  small: 'Kleinteile',
  large: 'Große Teile',
  bricks: 'Steine',
  plates: 'Platten',
  mixed: 'Gemischtes',
};

/** Single parts that lie in another box than the rules say, by part number. */
const PART_BOX: ReadonlyMap<string, BoxId> = new Map<string, BoxId>([]);

/** Rebrickable part category ids (categories.json) per box. Any other category is 'mixed'. */
const CATEGORY_BOX: ReadonlyMap<number, BoxId> = new Map<number, BoxId>([
  [46, 'axles'], // Technic Axles
  [53, 'pins'], // Technic Pins
  [8, 'beams'], // Technic Bricks
  [51, 'beams'], // Technic Beams
  [55, 'beams'], // Technic Beams Special
  [12, 'connectors'], // Technic Connectors
  [54, 'connectors'], // Technic Bushes
  [52, 'gears'], // Technic Gears
  [29, 'wheels'], // Wheels and Tyres
  [13, 'figures'], // Minifigs
  [27, 'figures'], // Minifig Accessories
  [59, 'figures'], // Minifig Heads
  [60, 'figures'], // Minifig Upper Body
  [61, 'figures'], // Minifig Lower Body
  [62, 'figures'], // Minidoll Heads
  [63, 'figures'], // Minidoll Upper Body
  [64, 'figures'], // Minidoll Lower Body
  [65, 'figures'], // Minifig Headwear
  [70, 'figures'], // Minifig Hipwear
  [71, 'figures'], // Minifig Neckwear
  [72, 'figures'], // Minifig Headwear Accessories
  [73, 'figures'], // Minifig Shields, Weapons, & Tools
  [16, 'windows-plants'], // Windows and Doors
  [28, 'windows-plants'], // Animals / Creatures
  [74, 'windows-plants'], // Animal / Creature Accessories
  [75, 'windows-plants'], // Animal / Creature Body Parts
  [76, 'windows-plants'], // Plants & Trees
  [23, 'large'], // Panels
  [40, 'large'], // Technic Panels
  [47, 'large'], // Windscreens and Fuselage
  [3, 'bricks'], // Bricks Sloped
  [5, 'bricks'], // Bricks Special
  [6, 'bricks'], // Bricks Wedged
  [11, 'bricks'], // Bricks
  [20, 'bricks'], // Bricks Round and Cones
  [37, 'bricks'], // Bricks Curved
  [9, 'plates'], // Plates Special
  [14, 'plates'], // Plates
  [15, 'plates'], // Tiles Special
  [19, 'plates'], // Tiles
  [21, 'plates'], // Plates Round Curved and Dishes
  [49, 'plates'], // Plates Wedged
  [67, 'plates'], // Tiles Round and Curved
]);

/** A brick, plate or tile of at most this many studs (sizeKey, so 1 x 1) is a small part. */
const SMALL_MAX = 1;

/**
 * The box of a part. The first rule that matches wins: a single-part exception, transparent, a small
 * brick or plate, the part's category, and the mixed box for everything else. Small applies to
 * bricks and plates only, so a short pin or axle stays with its own kind.
 */
export function boxFor(
  part: Pick<SetPartRecord, 'partNum' | 'categoryId' | 'isTrans' | 'sizeKey'>,
): BoxId {
  const exception = PART_BOX.get(part.partNum);
  if (exception) return exception;
  if (part.isTrans) return 'transparent';
  const box = CATEGORY_BOX.get(part.categoryId) ?? 'mixed';
  if (
    (box === 'bricks' || box === 'plates') &&
    part.sizeKey !== null &&
    part.sizeKey <= SMALL_MAX
  ) {
    return 'small';
  }
  return box;
}
