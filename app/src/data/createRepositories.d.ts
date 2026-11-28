import type { Repositories } from './repositories';

// The one platform-split seam for storage (APP-02): createRepositories.web.ts and
// createRepositories.native.ts implement it. Engine files carry no platform suffix.
export declare function createRepositories(): Promise<Repositories>;
