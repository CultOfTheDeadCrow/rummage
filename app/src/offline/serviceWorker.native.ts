// Native builds have no service worker; the web file is the only implementation.
export async function registerServiceWorker(): Promise<void> {}

export async function activateWaitingWorker(): Promise<boolean> {
  return false;
}
