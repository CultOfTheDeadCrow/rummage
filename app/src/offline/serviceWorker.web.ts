// Registers /sw.js (written by scripts/build-sw.mjs after every export) in production builds only.
// A new worker waits until the user chooses to update (D-10): no skipWaiting in the worker, and the
// only reload in this file follows activateWaitingWorker(), which only the update banner's tap calls.
import { drainAll } from '../sorting/queueRegistry';
import { updateState } from './updateState';

let registration: Promise<void> | null = null;
// Set by activateWaitingWorker(), which is also the only place that listens for controllerchange.
// Without it a controllerchange (the first install's clientsClaim fires one, Pitfall 4) must never
// reload the page.
let reloadRequested = false;
let reloading = false;

// The new worker has taken over. Count writes are frozen by now (applyUpdate), but a write handed to
// storage just before the freeze, or a tracked write such as the current pile, may still be running:
// an unload aborts an IndexedDB transaction that has not committed, so drain once more and only then
// reload (CR-01). The drain never rejects; the reload happens whatever it says, because the page now
// runs under the new worker.
function onControllerChange(): void {
  if (!reloadRequested || reloading) return;
  reloading = true;
  void drainAll()
    .catch(() => false)
    .then(() => location.reload());
}

async function register(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  // Never under `expo start --web`: a dev server must not be cached.
  if (process.env.NODE_ENV !== 'production') return;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
    // A waiting worker next to a controller is an update; on a first install there is no controller
    // yet and the worker is simply installing, so the banner stays hidden.
    const check = () =>
      updateState.setWaiting(Boolean(reg.waiting) && navigator.serviceWorker.controller !== null);
    reg.addEventListener('updatefound', () => {
      reg.installing?.addEventListener('statechange', check);
      check();
    });
    check();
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

/** Posts SKIP_WAITING to the waiting worker; the controllerchange that follows reloads the page once. */
export async function activateWaitingWorker(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.getRegistration();
    const waiting = reg?.waiting;
    if (!waiting) return false;
    if (!reloadRequested) {
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    }
    reloadRequested = true;
    waiting.postMessage({ type: 'SKIP_WAITING' });
    return true;
  } catch (error) {
    console.warn('Could not activate the new version:', error);
    return false;
  }
}
