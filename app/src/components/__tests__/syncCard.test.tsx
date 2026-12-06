import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { createMemoryRepositories } from '../../data/memory/MemoryRepositories';
import { RepositoriesProvider } from '../../data/RepositoriesProvider';
import { copyText } from '../../sync/clipboard';
import { formatKey } from '../../sync/key';
import { generateNewKey } from '../../sync/keyFlows';
import { syncStore } from '../../sync/syncStore';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { SyncCard } from '../SyncCard';
import { SyncKeyBox, spokenKey } from '../SyncKeyBox';

// Plan 06-09: the key box (D-03) and Copy key (SYNC-02) inside the Sync & backup card.

jest.mock('../../sync/clipboard', () => ({ copyText: jest.fn() }));
// The card hides the QR code when Settings loses focus; outside a navigator, focus is "always".
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useFocusEffect: (effect: () => void | (() => void)) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('react').useEffect(effect, [effect]);
  },
}));
jest.mock('../../sync/keyFlows', () => ({ generateNewKey: jest.fn() }));
const mockSetInviteCode = jest.fn((_code: string) => Promise.resolve());
jest.mock('../../sync/syncEngine', () => ({
  getSyncEngine: () => ({
    sync: jest.fn(),
    setEnabled: jest.fn(() => Promise.resolve()),
    setInviteCode: (code: string) => mockSetInviteCode(code),
  }),
}));

const KEY = '7K3MQX9P4D2RW8NBT5VH6JCEZA';
const copy = jest.mocked(copyText);
const generate = jest.mocked(generateNewKey);

function renderCard() {
  return render(
    <ThemeProvider>
      <RepositoriesProvider repositories={createMemoryRepositories()}>
        <SyncCard />
      </RepositoriesProvider>
    </ThemeProvider>,
  );
}

beforeEach(async () => {
  copy.mockReset();
  generate.mockReset();
  mockSetInviteCode.mockClear();
  await act(async () => {
    syncStore.publish({
      loaded: true,
      key: KEY,
      enabled: true,
      running: false,
      lastSyncedAt: null,
      lastError: null,
      inviteCode: null,
      offlineNow: false,
      keyFailed: false,
    });
  });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('spokenKey', () => {
  it('reads each character on its own, groups separated by commas', () => {
    expect(spokenKey(KEY)).toBe(
      'Sync key: 7 K 3 M, Q X 9 P, 4 D 2 R, W 8 N B, T 5 V H, 6 J C E, Z A',
    );
  });
});

describe('SyncKeyBox', () => {
  it('renders one text node per group (4, 4, 4, 4, 4, 4, 2) with the hyphen attached', async () => {
    await render(
      <ThemeProvider>
        <SyncKeyBox keyText={KEY} />
      </ThemeProvider>,
    );
    const groups = screen.getAllByTestId('sync-key-group');
    expect(groups).toHaveLength(7);
    expect(groups.map((g) => g.props.children)).toEqual([
      '7K3M-',
      'QX9P-',
      '4D2R-',
      'W8NB-',
      'T5VH-',
      '6JCE-',
      'ZA',
    ]);
    expect(screen.getByLabelText(spokenKey(KEY))).toBeTruthy();
  });
});

describe('SyncCard key block', () => {
  it('with no key yet says it is creating one and disables Copy key', async () => {
    await act(async () => syncStore.publish({ key: null }));
    await renderCard();
    expect(screen.getByText('Creating your sync key…')).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Copy key' });
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('when no key could be created says sync stays off', async () => {
    await act(async () => syncStore.publish({ key: null, keyFailed: true }));
    await renderCard();
    expect(
      screen.getByText(
        "Couldn't create a sync key on this device. Sync stays off until one exists.",
      ),
    ).toBeTruthy();
  });

  it('shows the keep-safe note', async () => {
    await renderCard();
    expect(
      screen.getByText(
        "Anyone with this key can see and change your progress. Save it in your password manager: without it, your progress can't be restored.",
      ),
    ).toBeTruthy();
  });

  it('Copy key copies the grouped key, reads Copied for 2 s and announces Key copied', async () => {
    jest.useFakeTimers();
    copy.mockResolvedValue(undefined);
    await renderCard();

    await fireEvent.press(screen.getByRole('button', { name: 'Copy key' }));
    expect(copy).toHaveBeenCalledWith(formatKey(KEY));
    expect(await screen.findByText('Copied')).toBeTruthy();
    expect(screen.getByText('Key copied')).toBeTruthy();
    // The accessible name does not change with the label.
    expect(screen.getByRole('button', { name: 'Copy key' })).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(screen.getByText('Copy key')).toBeTruthy();
    expect(screen.queryByText('Copied')).toBeNull();
  });

  it('a failed copy keeps the label and says how to copy by hand', async () => {
    copy.mockRejectedValue(new Error('denied'));
    await renderCard();

    await fireEvent.press(screen.getByRole('button', { name: 'Copy key' }));
    expect(
      await screen.findByText("Couldn't copy the key. Select the text above and copy it by hand."),
    ).toBeTruthy();
    expect(screen.getByText('Copy key')).toBeTruthy();
    expect(screen.queryByText('Copied')).toBeNull();
  });
});

describe('SyncCard invite code', () => {
  const REJECTED = "The server didn't accept this invite code. Check it and save it again.";

  it.each([null, 'capacity-reached'])(
    'shows no Invite code field when lastError is %s',
    async (lastError) => {
      await act(async () => syncStore.publish({ lastError }));
      await renderCard();
      expect(screen.queryByText('Invite code')).toBeNull();
      expect(screen.queryByLabelText('Invite code')).toBeNull();
    },
  );

  it('asks for the code with a label, an explanation and a labelled input', async () => {
    await act(async () => syncStore.publish({ lastError: 'invite-required' }));
    await renderCard();
    expect(screen.getByText('Invite code')).toBeTruthy();
    expect(
      screen.getByText(/only saves new sync keys for people who have its invite code/),
    ).toBeTruthy();
    expect(screen.getByLabelText('Invite code')).toBeTruthy();
    expect(screen.queryByText(REJECTED)).toBeNull();
  });

  it('saves the trimmed code once', async () => {
    await act(async () => syncStore.publish({ lastError: 'invite-required' }));
    await renderCard();
    await fireEvent.changeText(screen.getByLabelText('Invite code'), '  family-code ');
    await fireEvent.press(screen.getByRole('button', { name: 'Save invite code' }));
    expect(mockSetInviteCode).toHaveBeenCalledTimes(1);
    expect(mockSetInviteCode).toHaveBeenCalledWith('family-code');
  });

  it('explains a code with spaces in words and disables Save', async () => {
    await act(async () => syncStore.publish({ lastError: 'invite-required' }));
    await renderCard();
    await fireEvent.changeText(screen.getByLabelText('Invite code'), 'two words');
    expect(
      screen.getByText('Invite codes use letters, numbers and symbols, with no spaces.'),
    ).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Save invite code' });
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(button);
    expect(mockSetInviteCode).not.toHaveBeenCalled();
  });

  it('says in words when a stored code was not accepted', async () => {
    await act(async () =>
      syncStore.publish({ lastError: 'invite-required', inviteCode: 'old-code' }),
    );
    await renderCard();
    expect(screen.getByText(REJECTED)).toBeTruthy();
  });
});

describe('SyncCard key rows (Y4)', () => {
  it('shows both rows enabled while Sync is on, without the hint', async () => {
    await renderCard();
    for (const name of ['Use an existing sync key', 'Generate a new key']) {
      expect(screen.getByRole('button', { name }).props.accessibilityState).toMatchObject({
        disabled: false,
      });
    }
    expect(screen.queryByText('Turn sync on to use or change your key.')).toBeNull();
  });

  it('disables both rows while Sync is off and says why', async () => {
    await act(async () => syncStore.publish({ enabled: false }));
    await renderCard();
    for (const name of ['Use an existing sync key', 'Generate a new key']) {
      const row = screen.getByRole('button', { name });
      expect(row.props.accessibilityState).toMatchObject({ disabled: true });
      await fireEvent.press(row);
    }
    expect(screen.getByText('Turn sync on to use or change your key.')).toBeTruthy();
    expect(screen.queryByText('Generate a new key?')).toBeNull();
  });
});

describe('SyncCard new-key dialog (Y6)', () => {
  async function openDialog() {
    await renderCard();
    await fireEvent.press(screen.getByRole('button', { name: 'Generate a new key' }));
    expect(await screen.findByText('Generate a new key?')).toBeTruthy();
  }

  it('shows the current key one last time with its own Copy key and the reason to keep it', async () => {
    await openDialog();
    expect(
      screen.getByText(
        'This device keeps its sets and counts and saves them under a new key. Your other devices will need the new key.',
      ),
    ).toBeTruthy();
    expect(screen.getByTestId('sync-key-old')).toBeTruthy();
    expect(screen.getByText("You'll need this key to get back to the old progress.")).toBeTruthy();
    // Nothing is generated by opening the dialog.
    expect(generate).not.toHaveBeenCalled();

    copy.mockResolvedValue(undefined);
    // The card's own Copy key comes first in the tree; the dialog's is the second.
    const buttons = screen.getAllByRole('button', { name: 'Copy key' });
    expect(buttons).toHaveLength(2);
    await fireEvent.press(buttons[1]);
    expect(copy).toHaveBeenCalledWith(formatKey(KEY));
  });

  it('Cancel closes it without generating', async () => {
    await openDialog();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Generate a new key?')).toBeNull();
    expect(generate).not.toHaveBeenCalled();
  });

  it('confirming generates the key, closes the dialog and announces it', async () => {
    generate.mockResolvedValue(undefined);
    await openDialog();
    await fireEvent.press(screen.getByRole('button', { name: 'Generate new key' }));
    expect(generate).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('New sync key created.')).toBeTruthy();
    expect(screen.queryByText('Generate a new key?')).toBeNull();
  });

  it('a failed save keeps the dialog open with the failure line and both buttons enabled', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    generate.mockRejectedValue(new Error('disk full'));
    await openDialog();
    await fireEvent.press(screen.getByRole('button', { name: 'Generate new key' }));
    expect(
      await screen.findByText("Couldn't save the new key. Nothing was changed. Try again."),
    ).toBeTruthy();
    expect(screen.getByText('Generate a new key?')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Generate new key' }).props.accessibilityState,
    ).toMatchObject({ disabled: false });
    expect(screen.getByRole('button', { name: 'Cancel' }).props.accessibilityState).toMatchObject({
      disabled: false,
    });
  });
});

describe('SyncCard QR code (Y3)', () => {
  it('is hidden by default and Show QR code toggles it, announcing the state', async () => {
    await renderCard();
    expect(screen.queryByTestId('qr-tile')).toBeNull();
    const show = screen.getByRole('button', { name: 'Show QR code' });
    expect(show.props.accessibilityState).toMatchObject({ expanded: false });

    await fireEvent.press(show);
    expect(screen.getByTestId('qr-tile')).toBeTruthy();
    const hide = screen.getByRole('button', { name: 'Hide QR code' });
    expect(hide.props.accessibilityState).toMatchObject({ expanded: true });
    expect(screen.getByText(/Point your other device's camera at this code/)).toBeTruthy();

    await fireEvent.press(hide);
    expect(screen.queryByTestId('qr-tile')).toBeNull();
  });

  it('the tile label never contains the key', async () => {
    await renderCard();
    await fireEvent.press(screen.getByRole('button', { name: 'Show QR code' }));
    const tile = screen.getByTestId('qr-tile');
    expect(tile.props.accessibilityLabel).toBe(
      'QR code of your sync key. The key is also shown as text above.',
    );
    expect(tile.props.accessibilityLabel).not.toContain(KEY);
    expect(tile.props['aria-label']).not.toContain(KEY);
  });

  it('with no key the QR button is disabled', async () => {
    await act(async () => syncStore.publish({ key: null }));
    await renderCard();
    expect(
      screen.getByRole('button', { name: 'Show QR code' }).props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });

  it('a key that cannot be drawn shows the failure line and keeps the key text and Copy key', async () => {
    // Lower case cannot be held by the alphanumeric mode, so the matrix throws.
    await act(async () => syncStore.publish({ key: KEY.toLowerCase() }));
    await renderCard();
    await fireEvent.press(screen.getByRole('button', { name: 'Show QR code' }));
    expect(screen.getByText("Couldn't draw the QR code. Copy the key text instead.")).toBeTruthy();
    expect(screen.queryByTestId('qr-tile')).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy key' })).toBeTruthy();
    expect(screen.getByTestId('sync-key')).toBeTruthy();
  });
});
