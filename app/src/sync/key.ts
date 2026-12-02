// The sync key (SYNC-01, D-06, D-23): 128 random bits written as 26 Crockford base32 symbols (two
// leading zero bits, so the first symbol is 0-7). It is the only credential: it leaves the device
// only in the Authorization header of /api/v1/progress requests. The format is stored on every
// device and hashed on the server, so it must not change.

/** Crockford base32: 0-9 and A-Z without I, L, O and U. */
export const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** A cleaned key: exactly 26 Crockford symbols. */
export const KEY_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** 16 bytes from the platform's cryptographic random source (never Math.random). */
function secureRandom(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

/**
 * 128 random bits, zero-extended to 130 bits (two leading zero bits) and written as 26 symbols.
 * `random` gives the 16 bytes; tests pass fixed bytes.
 */
export function generateKey(random: (n: number) => Uint8Array = secureRandom): string {
  const bytes = random(16);
  if (bytes.length !== 16) throw new RangeError('generateKey needs exactly 16 random bytes');
  let acc = 0;
  let bits = 2; // the two leading zero bits
  let out = '';
  for (const byte of bytes) {
    acc = (acc << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += CROCKFORD[(acc >> bits) & 31];
    }
    acc &= (1 << bits) - 1;
  }
  return out;
}

/**
 * Crockford-lenient cleaning (D-06): upper-case, spaces and dashes removed, O read as 0, I and L
 * as 1. The result is not checked; see keyProblem.
 */
export function cleanKey(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

/** Groups of 4, the last group of 2, joined by '-': `7K3M-QX9P-4D2R-W8NB-T5VH-6JCE-ZA`. */
export function formatKey(key: string): string {
  return (key.match(/.{1,4}/g) ?? []).join('-');
}

/**
 * What is wrong with a cleaned key: a character outside the alphabet (such as U) is reported before
 * the length; null when it is a valid key.
 */
export function keyProblem(cleaned: string): 'length' | 'character' | null {
  if (!/^[0-9A-HJKMNP-TV-Z]*$/.test(cleaned)) return 'character';
  return cleaned.length === 26 ? null : 'length';
}
