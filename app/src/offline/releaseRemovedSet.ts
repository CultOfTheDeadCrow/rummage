import { getOfflineDownloads, type OfflineDownloads } from './offlineDownloads';

/**
 * Frees what a set that another device removed leaves behind (SYNC-06): its running or queued image
 * download is cancelled and awaited first, then the images no live set uses any more are deleted, so
 * a still-running download can never write an image after it was dropped. Never rejects: a failure is
 * logged and the next start's sweep removes any image left behind.
 *
 * The set screen's own removal does the same in the same order (cancel, then drop) but cancels
 * before the removal has happened, because there it can still fail (WR-05).
 */
export async function releaseRemovedSet(
  setNum: string,
  unusedImageUrls: readonly string[],
  downloads: Pick<OfflineDownloads, 'cancel' | 'dropImages'> = getOfflineDownloads(),
): Promise<void> {
  try {
    await downloads.cancel(setNum);
  } catch (e) {
    console.warn(`Could not stop saving images for ${setNum}:`, e);
  }
  try {
    await downloads.dropImages(unusedImageUrls);
  } catch (e) {
    console.warn(`Could not delete the images of ${setNum}:`, e);
  }
}
