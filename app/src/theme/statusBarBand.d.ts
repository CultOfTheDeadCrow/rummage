// The platform-split seam for the status-bar band (G-05-3): statusBarBand.web.ts reads the
// browser, statusBarBand.native.ts reports no band. Same pattern as offline/installState.

/** True when iOS draws its status-bar band over the page (an installed Home Screen web app on iPhone or iPad). */
export declare function readSystemStatusBarBand(): boolean;

/**
 * The live top safe-area inset in CSS px, read from env(safe-area-inset-top). On web the router's
 * SafeAreaProvider reports zero insets always (it does not measure), so the screens read the real
 * value here. Never throws; 0 when it cannot be read. Native builds answer 0: their provider
 * measures.
 */
export declare function readTopInset(): number;
