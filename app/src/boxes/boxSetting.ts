import { useSyncExternalStore } from 'react';

import { readBoxSymbols, writeBoxSymbols } from './boxStorage';

// The "Show box symbols" switch: one setting for all sets, because the boxes at home are the same for
// every set. A display preference of this device, so it is never synced and never touches a count.
// Read from storage once; the tiles then read a plain boolean.
let current: boolean | null = null;
const listeners = new Set<() => void>();

function get(): boolean {
  current ??= readBoxSymbols();
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setBoxSymbols(on: boolean): void {
  if (on === get()) return;
  current = on;
  writeBoxSymbols(on);
  listeners.forEach((listener) => listener());
}

export function useBoxSymbols(): boolean {
  return useSyncExternalStore(subscribe, get);
}
