import { createScrollRetry } from '../scrollRetry';

// IN-04: a failed scrollToIndex is retried once per anchor restore, with an index inside the rows.

function harness(initialRows: number) {
  let rows = initialRows;
  let frame: (() => void) | null = null;
  const scrollToOffset = jest.fn();
  const scrollToIndex = jest.fn();
  const nextFrame = jest.fn((cb: () => void) => {
    frame = cb;
  });
  const retry = createScrollRetry({
    rowCount: () => rows,
    scrollToOffset,
    scrollToIndex,
    nextFrame,
  });
  return {
    retry,
    scrollToOffset,
    scrollToIndex,
    nextFrame,
    setRows(n: number) {
      rows = n;
    },
    runFrame() {
      const cb = frame;
      frame = null;
      cb?.();
    },
  };
}

describe('createScrollRetry', () => {
  it('scrolls to the estimated offset of the clamped index and retries once on the next frame', () => {
    const h = harness(3);
    h.retry.onFailed({ index: 99, averageItemLength: 100 });
    expect(h.scrollToOffset).toHaveBeenCalledWith(200);
    expect(h.nextFrame).toHaveBeenCalledTimes(1);
    expect(h.scrollToIndex).not.toHaveBeenCalled();
    h.runFrame();
    expect(h.scrollToIndex).toHaveBeenCalledTimes(1);
    expect(h.scrollToIndex).toHaveBeenCalledWith(2);
  });

  it('keeps an index that is inside the rows', () => {
    const h = harness(10);
    h.retry.onFailed({ index: 4, averageItemLength: 50 });
    expect(h.scrollToOffset).toHaveBeenCalledWith(200);
    h.runFrame();
    expect(h.scrollToIndex).toHaveBeenCalledWith(4);
  });

  it('schedules no second frame when it fails again before reset()', () => {
    const h = harness(3);
    h.retry.onFailed({ index: 99, averageItemLength: 100 });
    h.runFrame();
    h.retry.onFailed({ index: 99, averageItemLength: 100 });
    expect(h.scrollToOffset).toHaveBeenCalledTimes(2);
    expect(h.nextFrame).toHaveBeenCalledTimes(1);
    h.runFrame();
    expect(h.scrollToIndex).toHaveBeenCalledTimes(1);
  });

  it('retries once more after reset()', () => {
    const h = harness(3);
    h.retry.onFailed({ index: 1, averageItemLength: 100 });
    h.runFrame();
    h.retry.reset();
    h.retry.onFailed({ index: 1, averageItemLength: 100 });
    expect(h.nextFrame).toHaveBeenCalledTimes(2);
    h.runFrame();
    expect(h.scrollToIndex).toHaveBeenCalledTimes(2);
  });

  it('clamps again against the rows at frame time when they shrank', () => {
    const h = harness(3);
    h.retry.onFailed({ index: 2, averageItemLength: 100 });
    h.setRows(1);
    h.runFrame();
    expect(h.scrollToIndex).toHaveBeenCalledWith(0);
  });

  it('calls nothing at frame time when the rows are gone', () => {
    const h = harness(3);
    h.retry.onFailed({ index: 2, averageItemLength: 100 });
    h.setRows(0);
    h.runFrame();
    expect(h.scrollToIndex).not.toHaveBeenCalled();
  });

  it('scrolls nothing and schedules no frame when there are no rows', () => {
    const h = harness(0);
    h.retry.onFailed({ index: 5, averageItemLength: 100 });
    expect(h.scrollToOffset).not.toHaveBeenCalled();
    expect(h.nextFrame).not.toHaveBeenCalled();
  });
});
