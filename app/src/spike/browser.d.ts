import type { DeviceContext } from './deviceContext';

// Browser-only APIs behind the platform split (spec Part 2): browser.web.ts reads the real
// browser, browser.native.ts returns empty values. The spike page never touches them directly.
export declare function getDeviceContext(): Promise<DeviceContext>;

/** Asks the browser to keep this origin's storage; false when refused or unsupported. */
export declare function requestPersist(): Promise<boolean>;

/** Puts text on the clipboard; false when the browser refuses (call it from a tap handler). */
export declare function copyText(text: string): Promise<boolean>;
