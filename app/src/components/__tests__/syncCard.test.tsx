import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { copyText } from '../../sync/clipboard';
import { formatKey } from '../../sync/key';
import { syncStore } from '../../sync/syncStore';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { SyncCard } from '../SyncCard';
import { SyncKeyBox, spokenKey } from '../SyncKeyBox';

// Plan 06-09: the key box (D-03) and Copy key (SYNC-02) inside the Sync & backup card.

jest.mock('../../sync/clipboard', () => ({ copyText: jest.fn() }));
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

function renderCard() {
  return render(
    <ThemeProvider>
      <SyncCard />
    </ThemeProvider>,
  );
}

beforeEach(async () => {
  copy.mockReset();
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
