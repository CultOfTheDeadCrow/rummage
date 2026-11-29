// A bounded retry for FlatList's onScrollToIndexFailed (IN-04). scrollToIndex fails for a row whose
// height is not known yet; the fix is to jump to the estimated offset and try once more on the next
// frame. Without a limit a row that keeps failing re-enters this every frame, and an index past the
// end of the rows throws. No React in here, so the rules can be tested with fake functions.

export interface ScrollRetryOptions {
  /** How many rows the list has right now. */
  rowCount: () => number;
  scrollToOffset: (offset: number) => void;
  scrollToIndex: (index: number) => void;
  nextFrame: (callback: () => void) => void;
}

export interface ScrollFailure {
  index: number;
  averageItemLength: number;
}

export function createScrollRetry({
  rowCount,
  scrollToOffset,
  scrollToIndex,
  nextFrame,
}: ScrollRetryOptions): { onFailed: (info: ScrollFailure) => void; reset: () => void } {
  let retried = false;

  const clamp = (index: number): number => Math.min(index, rowCount() - 1);

  return {
    onFailed(info) {
      if (rowCount() === 0) return;
      const index = clamp(info.index);
      scrollToOffset(info.averageItemLength * index);
      if (retried) return;
      retried = true;
      nextFrame(() => {
        // The rows may have changed since the failure.
        if (rowCount() === 0) return;
        scrollToIndex(clamp(index));
      });
    },
    reset() {
      retried = false;
    },
  };
}
