import { detectDevice, parseDismissedAt } from './installBanner';
import type { InstallEnvironment } from './installState';

const DISMISSED_KEY = 'rummage.installTipDismissedAt';

let warned = false;

export function readInstallEnvironment(): InstallEnvironment {
  if (typeof navigator === 'undefined') return { device: 'desktop', standalone: false };
  let standalone = false;
  try {
    standalone =
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(display-mode: standalone)').matches === true) ||
      (navigator as { standalone?: boolean }).standalone === true;
  } catch {
    // A browser that cannot answer counts as "not installed".
  }
  return { device: detectDevice(navigator.userAgent, navigator.maxTouchPoints ?? 0), standalone };
}

export function readInstallTipDismissedAt(): number | null {
  try {
    return parseDismissedAt(localStorage.getItem(DISMISSED_KEY));
  } catch {
    // Unreadable storage counts as never dismissed.
    return null;
  }
}

export function writeInstallTipDismissedAt(at: number): void {
  try {
    localStorage.setItem(DISMISSED_KEY, String(at));
  } catch (error) {
    // The banner still hides for this session; nothing is surfaced.
    if (!warned) {
      warned = true;
      console.warn('Could not store the install tip dismissal:', error);
    }
  }
}
