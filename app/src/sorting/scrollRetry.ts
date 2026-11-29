// RED stub: the bounded scroll retry is implemented in the GREEN commit.
export interface ScrollRetryOptions {
  rowCount: () => number;
  scrollToOffset: (offset: number) => void;
  scrollToIndex: (index: number) => void;
  nextFrame: (callback: () => void) => void;
}

export interface ScrollFailure {
  index: number;
  averageItemLength: number;
}

export function createScrollRetry(_options: ScrollRetryOptions): {
  onFailed: (info: ScrollFailure) => void;
  reset: () => void;
} {
  return { onFailed: () => undefined, reset: () => undefined };
}
