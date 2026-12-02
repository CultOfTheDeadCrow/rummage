import { cleanKey, formatKey, generateKey, KEY_RE, keyProblem } from '../key';

describe('generateKey', () => {
  it('gives 26 zeros for sixteen zero bytes', () => {
    expect(generateKey(() => new Uint8Array(16))).toBe('0'.repeat(26));
  });

  it('gives 7 and 25 Z for sixteen 0xFF bytes: two leading zero bits, then 128 ones', () => {
    expect(generateKey(() => new Uint8Array(16).fill(0xff))).toBe(`7${'Z'.repeat(25)}`);
  });

  it('encodes the bits in order', () => {
    const bytes = new Uint8Array(16);
    bytes[15] = 1; // the last bit set: the last symbol is 1
    expect(generateKey(() => bytes)).toBe(`${'0'.repeat(25)}1`);
  });

  it('refuses a source that does not give 16 bytes', () => {
    expect(() => generateKey(() => new Uint8Array(15))).toThrow(RangeError);
  });

  it('with the real source matches KEY_RE and starts with 0-7', () => {
    for (let i = 0; i < 50; i++) {
      const key = generateKey();
      expect(key).toMatch(KEY_RE);
      expect(Number.parseInt(key[0], 8)).toBeLessThanOrEqual(7);
      expect('01234567').toContain(key[0]);
    }
  });

  it('gives different keys each time', () => {
    expect(new Set(Array.from({ length: 20 }, () => generateKey())).size).toBe(20);
  });
});

describe('cleanKey', () => {
  it('upper-cases and strips spaces and dashes', () => {
    expect(cleanKey('7k3m qx9p-4d2r-w8nb-t5vh-6jce-za')).toBe('7K3MQX9P4D2RW8NBT5VH6JCEZA');
  });

  it('reads O as 0 and I and L as 1', () => {
    expect(cleanKey('O')).toBe('0');
    expect(cleanKey('I')).toBe('1');
    expect(cleanKey('L')).toBe('1');
    expect(cleanKey('o i l')).toBe('011');
  });
});

describe('formatKey', () => {
  it('groups by 4 with a last group of 2', () => {
    expect(formatKey('7K3MQX9P4D2RW8NBT5VH6JCEZA')).toBe('7K3M-QX9P-4D2R-W8NB-T5VH-6JCE-ZA');
  });
});

describe('keyProblem', () => {
  const good = '7K3MQX9P4D2RW8NBT5VH6JCEZA';

  it('accepts a valid key', () => {
    expect(keyProblem(good)).toBeNull();
  });

  it('reports the length for 25 or 27 characters', () => {
    expect(keyProblem(good.slice(1))).toBe('length');
    expect(keyProblem(`${good}0`)).toBe('length');
    expect(keyProblem('')).toBe('length');
  });

  it('reports a character outside the alphabet, such as U', () => {
    expect(keyProblem(`U${good.slice(1)}`)).toBe('character');
    expect(keyProblem(`${good.slice(0, 25)}!`)).toBe('character');
  });
});
