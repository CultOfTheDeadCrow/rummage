import { darkPalette, swatchEdge } from './tokens';

// Colour swatches for the colour families. They live in the theme folder so every hex literal and
// colour fallback stays here (hex literals are allowed only in src/theme).

/**
 * A family's swatch colour as a CSS colour. The catalog gives six hex digits without '#'; anything
 * else (a missing or damaged value) gives the palette border colour, never an unchecked string.
 */
export function swatchColor(hex: string | null | undefined): string {
  return typeof hex === 'string' && /^[0-9A-Fa-f]{6}$/.test(hex) ? `#${hex}` : darkPalette.border;
}

/** The edge colour of a family's swatch circle: its own edge, or the default dark edge. */
export function swatchEdgeColor(familyId: string): string {
  if (familyId === 'blacks') return swatchEdge.blacks;
  if (familyId === 'transparent') return swatchEdge.transparent;
  return swatchEdge.default;
}
