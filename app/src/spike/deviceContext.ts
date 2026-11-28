// What the spike page records about the device it runs on (RESEARCH Pattern 5, D-08). Plain data,
// shared by the platform files (browser.web.ts, browser.native.ts), the page and the report.
export interface DeviceContext {
  userAgent: string;
  /** Home-screen launch in iOS Safari (the old, non-standard flag). */
  standalone: boolean;
  /** matchMedia('(display-mode: standalone)'). */
  displayModeStandalone: boolean;
  crossOriginIsolated: boolean;
  sharedArrayBuffer: boolean;
  /** Persistent storage granted; null when the browser cannot say. */
  persisted: boolean | null;
  usageBytes: number | null;
  quotaBytes: number | null;
}
