import type { OfflineDownloads } from './offlineDownloads';

// STUB (plan 06-10 Task 2 RED): the real body arrives with the GREEN commit.
export async function releaseRemovedSet(
  _setNum: string,
  _unusedImageUrls: readonly string[],
  _downloads?: Pick<OfflineDownloads, 'cancel' | 'dropImages'>,
): Promise<void> {}
