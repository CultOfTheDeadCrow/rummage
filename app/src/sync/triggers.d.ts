// The platform-split seam for the moments sync runs at (SYNC-08, D-21): triggers.web.ts listens to
// the page lifecycle, triggers.native.ts does nothing yet (native builds come later). It never throws.

export interface SyncTriggerHandlers {
  /** The app came back to the foreground. */
  onVisible(): void;
  /** The app went to the background. */
  onHidden(): void;
  /** The device came back online. */
  onOnline(): void;
}

/** Subscribes the handlers. Returns the unsubscribe. */
export declare function subscribeSyncTriggers(handlers: SyncTriggerHandlers): () => void;
