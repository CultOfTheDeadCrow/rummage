import makeQr from 'qrcode-generator';

// The QR code of the sync key (SYNC-02, D-01): the module matrix of the plain 26-character key (no
// dashes), error correction level M, alphanumeric mode (every Crockford symbol is in the QR
// alphanumeric set). Pure and synchronous: the matrix is drawn by QrCode.tsx. Nothing here logs
// the key or puts it anywhere but the matrix.

/**
 * The dark (true) and light (false) modules, row by row. Throws an Error for text the alphanumeric
 * mode cannot hold (lower case letters, for one), which the QR panel shows as its failure line.
 */
export function qrMatrix(key: string): boolean[][] {
  try {
    const code = makeQr(0, 'M');
    code.addData(key, 'Alphanumeric');
    code.make();
    const count = code.getModuleCount();
    const rows: boolean[][] = [];
    for (let row = 0; row < count; row++) {
      const modules: boolean[] = [];
      for (let col = 0; col < count; col++) modules.push(code.isDark(row, col));
      rows.push(modules);
    }
    return rows;
  } catch (e) {
    // The library throws plain strings; callers get one kind of failure, and never the key.
    throw new Error(`Could not build the QR code${e instanceof Error ? `: ${e.name}` : ''}`);
  }
}
