import type { ChangeEntry } from '../data/types';

// The wording, the times and the undo rule of the "Recent changes" sheet (D-05 to D-07, UI-SPEC
// Copywriting). Pure, so the copy and the rule are pinned by unit tests.

const MINUS = '−'; // U+2212 MINUS SIGN, not a hyphen
const ARROW = '→'; // U+2192 RIGHTWARDS ARROW

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

const DAY_MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

/** The summary line of a merge from another device (D-15, UI-SPEC Y9). */
export const SYNC_ENTRY_TEXT = 'Synced from another device';

/**
 * "+1 <part> · <colour>", "−1 …", "Filled <a>→<b> …". Anything else is worded by its applied delta
 * (`to − from`), so an undone fill reads "−12 …" and an undo of a −1 reads "+1 …". A sync entry
 * names no part: it reads "Synced from another device".
 */
export function entryText(entry: ChangeEntry): string {
  if (entry.kind === 'sync') return SYNC_ENTRY_TEXT;
  const what = `${entry.partName} · ${entry.colorName}`;
  if (entry.kind === 'fill') return `Filled ${entry.from}${ARROW}${entry.to} ${what}`;
  const delta = entry.to - entry.from;
  return `${delta < 0 ? MINUS : '+'}${Math.abs(delta)} ${what}`;
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** "Just now", "<n> min ago", "<n> h ago", "Yesterday", then "<d> <Mon>" (for example "28 Nov"). */
export function relativeTime(atIso: string, now: Date): string {
  const at = new Date(atIso);
  const age = now.getTime() - at.getTime();
  if (!(age >= MINUTE_MS)) return 'Just now'; // under a minute, in the future, or unreadable
  if (age < HOUR_MS) return `${Math.floor(age / MINUTE_MS)} min ago`;
  const today = startOfDay(now);
  const day = startOfDay(at);
  if (day === today) return `${Math.floor(age / HOUR_MS)} h ago`;
  // Calendar days, not 24 h, so a daylight-saving change cannot turn Yesterday into "2 days".
  const yesterday = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  if (day === yesterday) return 'Yesterday';
  return DAY_MONTH.format(at);
}

/**
 * Undo applies the opposite delta, clamped to 0..required, never an old absolute value (D-07).
 * It is disabled when the clamped result equals the current count. A sync entry has no Undo at all,
 * so it is always disabled and its row shows no button.
 */
export function undoChange(
  entry: ChangeEntry,
  currentFound: number,
  required: number,
): { delta: number; disabled: boolean } {
  if (entry.kind === 'sync') return { delta: 0, disabled: true };
  const delta = entry.from - entry.to;
  const next = Math.max(0, Math.min(required, currentFound + delta));
  return { delta, disabled: next === currentFound };
}
