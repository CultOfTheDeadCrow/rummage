const KEY = 'rummage.boxSymbols';

export function readBoxSymbols(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function writeBoxSymbols(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch (error) {
    // The switch still works for this session.
    console.warn('Could not store the box symbols switch:', error);
  }
}
