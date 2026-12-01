import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { createUpdateState, type UpdateState } from '../../offline/updateState';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { UpdateBanner } from '../UpdateBanner';

// Plan 05-04: the states of the update banner (UI-SPEC P2): ready, saving, save-failed, dismissed.

const READY = 'A new version is ready. Reload.';
const SAVING = 'Saving your counts…';
const FAILED = "Couldn't save your counts. Retry saving, then reload.";
const DISMISS = 'Dismiss update notice';

async function renderThemed(ui: ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

function waiting(): UpdateState {
  const state = createUpdateState();
  state.setWaiting(true);
  return state;
}

describe('UpdateBanner', () => {
  it("phase 'ready': one button named for the update, and a press calls onApply once", async () => {
    const onApply = jest.fn();
    await renderThemed(<UpdateBanner state={waiting()} onApply={onApply} />);

    await fireEvent.press(screen.getByRole('button', { name: READY }));

    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it("phase 'saving': reads 'Saving your counts…' and its button is disabled", async () => {
    const state = waiting();
    state.setPhase('saving');
    const onApply = jest.fn();
    await renderThemed(<UpdateBanner state={state} onApply={onApply} />);

    const button = screen.getByRole('button', { name: SAVING });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onApply).not.toHaveBeenCalled();
  });

  it("phase 'save-failed': says the save failed, is enabled and a press calls onApply", async () => {
    const state = waiting();
    state.setPhase('save-failed');
    const onApply = jest.fn();
    await renderThemed(<UpdateBanner state={state} onApply={onApply} />);

    const button = screen.getByRole('button', { name: FAILED });
    expect(button).toBeEnabled();
    await fireEvent.press(button);
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('follows the state: ready, then saving, then failed', async () => {
    const state = waiting();
    await renderThemed(<UpdateBanner state={state} onApply={jest.fn()} />);
    expect(screen.getByRole('button', { name: READY })).toBeTruthy();

    await act(() => state.setPhase('saving'));
    expect(screen.getByRole('button', { name: SAVING })).toBeTruthy();

    await act(() => state.setPhase('save-failed'));
    expect(screen.getByRole('button', { name: FAILED })).toBeTruthy();
  });

  it("'Dismiss update notice' hides the banner; a new state shows it again", async () => {
    const state = waiting();
    await renderThemed(<UpdateBanner state={state} onApply={jest.fn()} />);

    await fireEvent.press(screen.getByRole('button', { name: DISMISS }));
    expect(screen.queryByRole('button', { name: READY })).toBeNull();
    expect(screen.queryByRole('button', { name: DISMISS })).toBeNull();

    // A later page load starts from a new state: still waiting, not dismissed.
    await renderThemed(<UpdateBanner state={waiting()} onApply={jest.fn()} />);
    expect(screen.getByRole('button', { name: READY })).toBeTruthy();
  });

  it('keeps the dismiss control in every phase', async () => {
    const state = waiting();
    await renderThemed(<UpdateBanner state={state} onApply={jest.fn()} />);
    expect(screen.getByRole('button', { name: DISMISS })).toBeTruthy();
    await act(() => state.setPhase('saving'));
    expect(screen.getByRole('button', { name: DISMISS })).toBeTruthy();
    await act(() => state.setPhase('save-failed'));
    expect(screen.getByRole('button', { name: DISMISS })).toBeTruthy();
  });

  it('renders nothing while no worker waits', async () => {
    const state = createUpdateState();
    await renderThemed(<UpdateBanner state={state} onApply={jest.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();

    await act(() => state.setWaiting(true));
    expect(screen.getByRole('button', { name: READY })).toBeTruthy();

    await act(() => state.setWaiting(false));
    expect(screen.queryByRole('button')).toBeNull();
  });
});
