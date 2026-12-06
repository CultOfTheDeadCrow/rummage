import { formatKey } from '../key';
import { qrMatrix } from '../qr';

// Plan 06-13 (D-01, SYNC-02): the QR matrix of the key. It encodes the plain 26-character key, so
// the text in the key box, the copied grouped form and the QR all clean to the same key.

const KEY = '7K3MQX9P4D2RW8NBT5VH6JCEZA';

const asRow = (row: boolean[]) => row.map((dark) => (dark ? '1' : '0')).join('');

describe('qrMatrix', () => {
  it('is a square matrix of at least 21 rows, the same on every call', () => {
    const first = qrMatrix(KEY);
    expect(first.length).toBeGreaterThanOrEqual(21);
    for (const row of first) expect(row).toHaveLength(first.length);
    expect(qrMatrix(KEY)).toEqual(first);
  });

  it('matches the stored first and last rows for the fixed key (version 2, level M)', () => {
    const matrix = qrMatrix(KEY);
    expect(matrix).toHaveLength(25);
    expect(asRow(matrix[0])).toBe('1111111001000001101111111');
    expect(asRow(matrix[24])).toBe('1111111011101001011010101');
  });

  it('has the three finder patterns every QR code needs', () => {
    const matrix = qrMatrix(KEY);
    const n = matrix.length;
    // Top left, top right and bottom left: a 7 module dark rim on the outer row.
    expect(matrix[0].slice(0, 7).every(Boolean)).toBe(true);
    expect(matrix[0].slice(n - 7).every(Boolean)).toBe(true);
    expect(matrix[n - 1].slice(0, 7).every(Boolean)).toBe(true);
  });

  it('encodes the key without dashes: the grouped form gives the same matrix once cleaned', () => {
    expect(qrMatrix(formatKey(KEY).replace(/-/g, ''))).toEqual(qrMatrix(KEY));
  });

  it('a different key gives a different matrix', () => {
    expect(qrMatrix('0A0A0A0A0A0A0A0A0A0A0A0A0A')).not.toEqual(qrMatrix(KEY));
  });

  it('throws an Error for text the alphanumeric mode cannot hold (lower case)', () => {
    expect(() => qrMatrix(KEY.toLowerCase())).toThrow(Error);
  });
});
