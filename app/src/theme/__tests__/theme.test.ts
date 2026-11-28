import fs from 'node:fs';
import path from 'node:path';

import { fontFamily } from '../fonts';
import { darkPalette, radius, size, space } from '../tokens';

// docs/design/DESIGN.md is authoritative (APP-05). The tokens must equal it value for value.
const designPath = path.resolve(__dirname, '..', '..', '..', '..', 'docs', 'design', 'DESIGN.md');
const design = fs.readFileSync(designPath, 'utf8');

function colorBlock(): Record<string, string> {
  const match = design.match(/export const color = \{([\s\S]*?)\} as const;/);
  if (!match) throw new Error('color block not found in DESIGN.md');
  const out: Record<string, string> = {};
  for (const [, key, value] of match[1].matchAll(/(\w+):\s*'(#[0-9A-Fa-f]+)'/g)) {
    out[key] = value;
  }
  return out;
}

function numberBlock(name: string): Record<string, number> {
  const match = design.match(new RegExp(`export const ${name} = \\{([^}]*)\\} as const;`));
  if (!match) throw new Error(`${name} block not found in DESIGN.md`);
  const out: Record<string, number> = {};
  for (const [, key, value] of match[1].matchAll(/(\w+):\s*(\d+)/g)) {
    out[key] = Number(value);
  }
  return out;
}

describe('design tokens match DESIGN.md', () => {
  it('has the same colour keys', () => {
    expect(Object.keys(darkPalette).sort()).toEqual(Object.keys(colorBlock()).sort());
  });

  it('has the same colour values', () => {
    expect(darkPalette).toEqual(colorBlock());
  });

  it('has the same radius values', () => {
    expect(radius).toEqual(numberBlock('radius'));
  });

  it('has the same space values', () => {
    expect(space).toEqual(numberBlock('space'));
  });

  it('has the same size values', () => {
    expect(size).toEqual(numberBlock('size'));
  });
});

describe('fontFamily', () => {
  it('maps body weights to the registered Inter names', () => {
    expect(fontFamily('body', 400)).toBe('Inter_400Regular');
    expect(fontFamily('body', 500)).toBe('Inter_500Medium');
    expect(fontFamily('body', 600)).toBe('Inter_600SemiBold');
  });

  it('maps display 700 to Space Grotesk Bold', () => {
    expect(fontFamily('display', 700)).toBe('SpaceGrotesk_700Bold');
  });

  it('throws for a weight that is not loaded and names it', () => {
    expect(() => fontFamily('display', 500)).toThrow(/display 500 is not loaded/);
  });
});
