import type { DeviceContext } from './deviceContext';

// Native builds come later (PROJECT constraints). The spike page is a web measurement tool, so on
// native these return empty values.
export async function getDeviceContext(): Promise<DeviceContext> {
  return {
    userAgent: '',
    standalone: false,
    displayModeStandalone: false,
    crossOriginIsolated: false,
    sharedArrayBuffer: false,
    persisted: null,
    usageBytes: null,
    quotaBytes: null,
  };
}

export async function requestPersist(): Promise<boolean> {
  return false;
}

export async function copyText(): Promise<boolean> {
  return false;
}
