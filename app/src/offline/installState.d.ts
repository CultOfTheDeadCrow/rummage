// The platform-split seam for the install tip (OFFL-05): installState.web.ts reads the browser,
// installState.native.ts reports "already installed" so native builds render nothing.
import type { InstallDevice } from './installBanner';

export interface InstallEnvironment {
  device: InstallDevice;
  /** True when the app runs installed (display-mode standalone or navigator.standalone). */
  standalone: boolean;
}

export declare function readInstallEnvironment(): InstallEnvironment;
/** The stored dismissal time in ms since the epoch, or null (never, unreadable or corrupt). */
export declare function readInstallTipDismissedAt(): number | null;
/** Stores the dismissal time. Never throws. */
export declare function writeInstallTipDismissedAt(at: number): void;
