// Registers /sw.js (written by scripts/build-sw.mjs after every export) in production builds only.
// A new worker waits until the user chooses to update: no skipWaiting, no controllerchange handler
// and no reload anywhere in this file (D-10; the update banner is a later plan).
let registration: Promise<void> | null = null;

async function register(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  // Never under `expo start --web`: a dev server must not be cached.
  if (process.env.NODE_ENV !== 'production') return;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
    // An installed iOS app resumes without navigating, so check for a new worker on every resume.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        reg.update().catch(() => {});
      }
    });
  } catch (error) {
    // Blocked workers (Playwright, some private modes) must never reach the UI.
    console.warn('Service worker registration failed, continuing online only:', error);
  }
}

/** Registers the service worker once per page load (StrictMode runs effects twice). */
export function registerServiceWorker(): Promise<void> {
  if (!registration) registration = register();
  return registration;
}
