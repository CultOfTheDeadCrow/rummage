import { useEffect } from 'react';

import { useRepositories } from '../data/RepositoriesProvider';
import { BOOTSTRAP_DELAY_MS } from './offlineBootstrap';
import { attachImageRepository, startOfflineBootstrap } from './offlineDownloads';
import { requestPersistentStorage } from './persistence';
import { registerServiceWorker } from './serviceWorker';

/**
 * The one place for app start-up work of the offline layer. It renders nothing: it registers the
 * service worker, asks for protected storage and resumes unfinished image downloads.
 */
export function OfflineStartup(): null {
  const repositories = useRepositories();

  useEffect(() => {
    // The downloader remembers a 404 as "no image" as soon as the app is up, also for a set added
    // before the delayed resume below runs.
    attachImageRepository(repositories.images);
    void registerServiceWorker();
    // OFFL-04 (plan 05-05): ask for protected storage on each cold start while it is not granted.
    // Never from Settings. Never rejects, and a refusal is only shown in the Settings Storage row.
    void requestPersistentStorage();
  }, [repositories]);

  // D-02, D-03 (plan 05-06): finish saving the images of every set whose download was cut short or
  // never ran. Delayed so the first screen and an opened set load first; StrictMode's double mount
  // clears the first timer, so it starts once.
  useEffect(() => {
    const timer = setTimeout(() => startOfflineBootstrap(repositories), BOOTSTRAP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [repositories]);

  return null;
}
