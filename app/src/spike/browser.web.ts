import type { DeviceContext } from './deviceContext';

// iOS Safari hides the device model, so the page also asks for it by hand; everything the browser
// does report is recorded here (RESEARCH Pattern 5 context fields).
export async function getDeviceContext(): Promise<DeviceContext> {
  const nav = navigator as Navigator & { standalone?: boolean };
  let persisted: boolean | null = null;
  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  try {
    if (nav.storage?.persisted) persisted = await nav.storage.persisted();
    if (nav.storage?.estimate) {
      const estimate = await nav.storage.estimate();
      usageBytes = estimate.usage ?? null;
      quotaBytes = estimate.quota ?? null;
    }
  } catch {
    // Leave the unknowns as null; the page prints "unknown".
  }
  return {
    userAgent: nav.userAgent,
    standalone: nav.standalone === true,
    displayModeStandalone:
      typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches,
    crossOriginIsolated: typeof crossOriginIsolated === 'boolean' && crossOriginIsolated,
    sharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
    persisted,
    usageBytes,
    quotaBytes,
  };
}

export async function requestPersist(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) === true;
  } catch {
    return false;
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
