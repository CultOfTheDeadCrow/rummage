import {
  INSTALL_TIP_SNOOZE_MS,
  detectDevice,
  installBannerVariant,
  parseDismissedAt,
  type InstallDevice,
} from '../installBanner';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const IPAD =
  'Mozilla/5.0 (iPad; CPU OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

describe('detectDevice', () => {
  it('knows an iPhone', () => {
    expect(detectDevice(IPHONE, 5)).toBe('iphone');
  });

  it('knows an iPad that says so', () => {
    expect(detectDevice(IPAD, 5)).toBe('ipad');
  });

  it('knows an iPad that reports itself as a Mac (more than one touch point)', () => {
    expect(detectDevice(MAC, 5)).toBe('ipad');
  });

  it('treats a Mac with 0 or 1 touch points as a desktop', () => {
    expect(detectDevice(MAC, 0)).toBe('desktop');
    expect(detectDevice(MAC, 1)).toBe('desktop');
  });

  it('knows another mobile browser with touch', () => {
    expect(detectDevice(ANDROID, 5)).toBe('other-touch');
  });

  it('treats a Windows touch laptop as a desktop', () => {
    expect(detectDevice(WINDOWS, 10)).toBe('desktop');
  });
});

describe('installBannerVariant', () => {
  const now = 1_800_000_000_000;
  const base = { standalone: false, dismissedAt: null, now };

  it('shows nothing in the installed app, whatever the device', () => {
    for (const device of ['iphone', 'ipad', 'other-touch', 'desktop'] as InstallDevice[]) {
      expect(installBannerVariant({ ...base, device, standalone: true })).toBeNull();
    }
  });

  it('shows nothing on desktop', () => {
    expect(installBannerVariant({ ...base, device: 'desktop' })).toBeNull();
  });

  it('picks the iPhone, iPad and generic variants', () => {
    expect(installBannerVariant({ ...base, device: 'iphone' })).toBe('iphone');
    expect(installBannerVariant({ ...base, device: 'ipad' })).toBe('ipad');
    expect(installBannerVariant({ ...base, device: 'other-touch' })).toBe('generic');
  });

  it('stays away for 604,799,999 ms after a dismissal', () => {
    const dismissedAt = now - (INSTALL_TIP_SNOOZE_MS - 1);
    expect(installBannerVariant({ ...base, device: 'iphone', dismissedAt })).toBeNull();
  });

  it('is back at exactly 604,800,000 ms', () => {
    expect(INSTALL_TIP_SNOOZE_MS).toBe(604_800_000);
    const dismissedAt = now - INSTALL_TIP_SNOOZE_MS;
    expect(installBannerVariant({ ...base, device: 'iphone', dismissedAt })).toBe('iphone');
  });

  it('counts a missing dismissal as never dismissed', () => {
    expect(installBannerVariant({ ...base, device: 'ipad', dismissedAt: null })).toBe('ipad');
  });

  it('ignores a dismissal more than 7 days in the future (corrupt value)', () => {
    const dismissedAt = now + INSTALL_TIP_SNOOZE_MS + 1;
    expect(installBannerVariant({ ...base, device: 'iphone', dismissedAt })).toBe('iphone');
  });
});

describe('parseDismissedAt', () => {
  it('reads a string of digits', () => {
    expect(parseDismissedAt('1767225600000')).toBe(1767225600000);
  });

  it('reads anything else as never dismissed', () => {
    for (const raw of [null, '', 'abc', '12.5', '-3', '1e5']) {
      expect(parseDismissedAt(raw)).toBeNull();
    }
  });
});
