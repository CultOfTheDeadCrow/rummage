import { useEffect } from 'react';

import { registerServiceWorker } from './serviceWorker';

/**
 * The one place for app start-up work of the offline layer. It renders nothing; later plans add
 * storage persistence and the download resume here.
 */
export function OfflineStartup(): null {
  useEffect(() => {
    void registerServiceWorker();
  }, []);
  return null;
}
