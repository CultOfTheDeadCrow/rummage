import { useSyncExternalStore } from 'react';

import { focusNodeWhenReady } from '../components/focusNode';

// The part detail modal's open state (D-19). It lives here, outside React state and outside the grid,
// so opening or closing the modal re-renders no part tile: the tiles keep primitive props and the
// stepper's instant write path is untouched. One store per app is enough: only one set screen is on
// screen at a time.

let openKey: string | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const cb of [...listeners]) cb();
}

export function getPartDetailKey(): string | null {
  return openKey;
}

export function subscribePartDetail(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Opens the detail of one part; another key already open is replaced. */
export function openPartDetail(key: string): void {
  if (openKey === key) return;
  openKey = key;
  emit();
}

// Where focus goes back to on close: the tile's body pressable of that key (it registers while it is
// mounted), or, when that tile has moved or gone, the pile heading.
const tileBodies = new Map<string, unknown>();
let pileHeading: unknown = null;

/** A tile's body pressable registers its node here while mounted; null unregisters it. */
export function registerTileBody(key: string, node: unknown): void {
  if (node === null || node === undefined) tileBodies.delete(key);
  else tileBodies.set(key, node);
}

/** The pile heading registers its node here while mounted; null unregisters it. */
export function registerPileHeading(node: unknown): void {
  pileHeading = node ?? null;
}

/**
 * Closes the detail and returns focus to the tile body of the part that was open (the pile heading
 * when that tile is not mounted). Retried until the modal's fade-out has ended and its focus trap has
 * let go. A close with nothing open does nothing.
 */
export function closePartDetail(): void {
  const key = openKey;
  if (key === null) return;
  openKey = null;
  emit();
  focusNodeWhenReady(() => tileBodies.get(key) ?? pileHeading, 20);
}

/** Closes without moving focus: the screen is going away or the set changed. */
export function resetPartDetail(): void {
  if (openKey === null) return;
  openKey = null;
  emit();
}

export function usePartDetailKey(): string | null {
  return useSyncExternalStore(subscribePartDetail, getPartDetailKey, getPartDetailKey);
}
