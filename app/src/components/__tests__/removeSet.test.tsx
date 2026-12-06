import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Text } from 'react-native';

import { ThemeProvider } from '../../theme/ThemeProvider';
import { ConfirmDialog, type ConfirmDialogProps } from '../ConfirmDialog';
import { OverflowMenu } from '../OverflowMenu';

// Plan 05-02: the states of the remove-set confirm dialog (UI-SPEC P4) and the "…" menu (P3).

const TITLE = 'Remove 1403-1 Racing Leopard?';
const BODY = "Your found counts (1 of 3) will be deleted from this device. This can't be undone.";
const ERROR = "Couldn't remove this set. Nothing was changed. Try again.";

async function renderThemed(ui: ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

async function dialog(overrides: Partial<ConfirmDialogProps> = {}) {
  const onCancel = jest.fn();
  const onConfirm = jest.fn();
  await renderThemed(
    <ConfirmDialog
      visible
      title={TITLE}
      body={BODY}
      confirmLabel="Remove set"
      busyLabel="Removing…"
      busy={false}
      error={null}
      onCancel={onCancel}
      onConfirm={onConfirm}
      {...overrides}
    />,
  );
  return { onCancel, onConfirm };
}

describe('ConfirmDialog', () => {
  it('renders the title and body; Cancel calls onCancel and Remove set calls onConfirm', async () => {
    const { onCancel, onConfirm } = await dialog();
    expect(screen.getByText(TITLE)).toBeTruthy();
    expect(screen.getByText(BODY)).toBeTruthy();
    expect(screen.getByTestId('confirm-dialog').props.role).toBe('alertdialog');

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Remove set' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('while busy shows Removing…, disables both buttons and the scrim does not cancel', async () => {
    const { onCancel, onConfirm } = await dialog({ busy: true });
    expect(screen.getByText('Removing…')).toBeTruthy();
    expect(screen.queryByText('Remove set')).toBeNull();

    const cancel = screen.getByRole('button', { name: 'Cancel' });
    const remove = screen.getByRole('button', { name: 'Removing…' });
    expect(cancel.props.accessibilityState).toMatchObject({ disabled: true });
    expect(remove.props.accessibilityState).toMatchObject({ disabled: true });

    await fireEvent.press(cancel);
    await fireEvent.press(remove);
    await fireEvent.press(
      screen.getByTestId('confirm-dialog-scrim', { includeHiddenElements: true }),
    );
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('with an error shows the failure line and leaves both buttons enabled', async () => {
    await dialog({ error: ERROR });
    expect(screen.getByText(ERROR)).toBeTruthy();
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    const remove = screen.getByRole('button', { name: 'Remove set' });
    expect(cancel.props.accessibilityState).toMatchObject({ disabled: false });
    expect(remove.props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('the scrim cancels when nothing is running', async () => {
    const { onCancel } = await dialog();
    await fireEvent.press(
      screen.getByTestId('confirm-dialog-scrim', { includeHiddenElements: true }),
    );
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('renders children between the body and the failure line, and confirmVariant is optional', async () => {
    await dialog({ children: <Text>Extra content</Text>, error: ERROR });
    expect(screen.getByText('Extra content')).toBeTruthy();
    expect(screen.getByText(ERROR)).toBeTruthy();
    // The default confirm button still reads and acts as before.
    expect(screen.getByRole('button', { name: 'Remove set' })).toBeTruthy();
  });

  it('confirmVariant primary still renders a working confirm button', async () => {
    const { onConfirm } = await dialog({ confirmVariant: 'primary' });
    await fireEvent.press(screen.getByRole('button', { name: 'Remove set' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('shows nothing while not visible', async () => {
    await dialog({ visible: false });
    expect(screen.queryByText(TITLE)).toBeNull();
  });
});

describe('OverflowMenu', () => {
  it('opens a menu with one item that calls onSelect once and closes the menu', async () => {
    const onSelect = jest.fn();
    await renderThemed(
      <OverflowMenu
        label="More actions"
        items={[{ key: 'remove', label: 'Remove set', icon: 'trash', danger: true, onSelect }]}
      />,
    );
    expect(screen.queryByTestId('overflow-menu')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByTestId('overflow-menu').props.role).toBe('menu');
    expect(screen.getAllByRole('menuitem')).toHaveLength(1);

    await fireEvent.press(screen.getByRole('menuitem', { name: 'Remove set' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('overflow-menu')).toBeNull();
  });

  it('an outside press closes the menu without selecting', async () => {
    const onSelect = jest.fn();
    await renderThemed(
      <OverflowMenu
        label="More actions"
        items={[{ key: 'remove', label: 'Remove set', icon: 'trash', onSelect }]}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'More actions' }));
    await fireEvent.press(screen.getByTestId('overflow-menu-scrim'));
    expect(screen.queryByTestId('overflow-menu')).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });
});
