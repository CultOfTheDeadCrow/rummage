import os from 'node:os';
import path from 'node:path';

// The copy of dist/ that the pwa project's server serves (DIST_COPY_TO in playwright.config.ts).
// It lives outside test-results/, which Playwright clears at the start of a run.
export const PWA_DIST_DIR = path.join(os.tmpdir(), 'rummage-pwa-dist');
