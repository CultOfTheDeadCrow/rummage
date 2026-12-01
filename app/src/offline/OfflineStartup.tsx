import { useEffect } from 'react';

import { requestPersistentStorage } from './persistence';
import { registerServiceWorker } from './serviceWorker';

/**
 * The one place for app start-up work of the offline layer. It renders nothing; later plans add
 * storage persistence and the download resume here.
 */
export function OfflineStartup(): null {
  useEffect(() => {
    void registerServiceWorker();
    // OFFL-04 (plan 05-05): ask for protected storage on each cold start while it is not granted.
    // Never from Settings. Never rejects, and a refusal is only shown in the Settings Storage row.
    void requestPersistentStorage();
  }, []);
  return null;
}
