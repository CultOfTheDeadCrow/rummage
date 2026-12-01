// The rules behind the Sets-tab install tip (OFFL-05, D-12 to D-14). Platform-neutral and free of
// the DOM so Jest can run it: the browser reads live in installState.web.ts.

/** A dismissed tip stays away for 7 days (D-13): 604,800,000 ms. */
export const INSTALL_TIP_SNOOZE_MS = 604_800_000;

export type InstallDevice = 'iphone' | 'ipad' | 'other-touch' | 'desktop';
export type InstallBannerVariant = 'iphone' | 'ipad' | 'generic';

/**
 * Which kind of device is this? iPadOS 13 and later reports itself as a Mac, so an iPad is "a
 * Macintosh user agent with more than one touch point"; a Mac without touch is a desktop.
 */
export function detectDevice(userAgent: string, maxTouchPoints: number): InstallDevice {
  if (/\b(iPhone|iPod)\b/.test(userAgent)) return 'iphone';
  if (/\biPad\b/.test(userAgent)) return 'ipad';
  if (/\bMacintosh\b/.test(userAgent) && maxTouchPoints > 1) return 'ipad';
  if (maxTouchPoints > 0 && /\b(Android|Mobile)\b/.test(userAgent)) return 'other-touch';
  return 'desktop';
}

/** The stored dismissal time: a string of digits only, as a number. Anything else is "never". */
export function parseDismissedAt(raw: string | null): number | null {
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

/**
 * Which banner to show, or null for none. Nothing in the installed app or on desktop. Inside the
 * 7-day window after a dismissal nothing; a dismissal time more than 7 days in the future is
 * corrupt and ignored, so a bad value can never hide the tip for good (T-05-09).
 */
export function installBannerVariant(input: {
  device: InstallDevice;
  standalone: boolean;
  dismissedAt: number | null;
  now: number;
}): InstallBannerVariant | null {
  const { device, standalone, dismissedAt, now } = input;
  if (standalone || device === 'desktop') return null;
  if (
    dismissedAt !== null &&
    dismissedAt <= now + INSTALL_TIP_SNOOZE_MS &&
    now - dismissedAt < INSTALL_TIP_SNOOZE_MS
  ) {
    return null;
  }
  if (device === 'iphone') return 'iphone';
  if (device === 'ipad') return 'ipad';
  return 'generic';
}
