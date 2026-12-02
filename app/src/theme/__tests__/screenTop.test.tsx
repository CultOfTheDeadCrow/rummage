import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { screenTopPadding, systemBandApplies, useScreenTopPadding } from '../screenTop';
import type { ScreenTopKind } from '../screenTop';
import { readSystemStatusBarBand, readTopInset } from '../statusBarBand';
import { topClearance } from '../tokens';

// G-05-3: how far below the top a screen's first row starts. The expected pixel values are spelled
// out as literals so the tests pin the numbers, not just the formula.

jest.mock('../statusBarBand', () => ({
  readSystemStatusBarBand: jest.fn(),
  readTopInset: jest.fn(),
}));

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const MAC_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';

describe('topClearance', () => {
  it('holds the numbers the rule uses', () => {
    expect(topClearance).toEqual({
      tabFloor: 60,
      headerFloor: 54,
      belowInset: 12,
      belowSystemBand: 44,
    });
  });
});

describe('screenTopPadding in a browser tab or a native build (no band)', () => {
  it.each<[string, number, ScreenTopKind, number]>([
    ['tab, inset 0', 0, 'tab', 60],
    ['tab, iPhone 14 inset 47', 47, 'tab', 60],
    ['header, inset 0', 0, 'header', 54],
    ['header, iPhone 14 inset 47', 47, 'header', 59],
    ['tab, iPad inset 24', 24, 'tab', 60],
    ['header, iPad inset 24', 24, 'header', 54],
    ['tab, large inset 62', 62, 'tab', 74],
    ['header, large inset 62', 62, 'header', 74],
  ])('%s gives %d', (_name, inset, kind, expected) => {
    expect(screenTopPadding(inset, kind, false)).toBe(expected);
  });
});

describe('screenTopPadding in an installed iOS app (band)', () => {
  it.each<[string, number, ScreenTopKind, number]>([
    ['tab, iPhone 14 inset 47', 47, 'tab', 91],
    ['header, iPhone 14 inset 47', 47, 'header', 91],
    ['tab, iPad inset 24', 24, 'tab', 68],
    ['header, iPad inset 24', 24, 'header', 68],
    ['tab, landscape iPhone inset 0', 0, 'tab', 60],
    ['header, landscape iPhone inset 0', 0, 'header', 54],
  ])('%s gives %d', (_name, inset, kind, expected) => {
    expect(screenTopPadding(inset, kind, true)).toBe(expected);
  });

  it.each([20, 24, 47, 59, 62])('with inset %d it clears the band by at least 35 px', (inset) => {
    expect(screenTopPadding(inset, 'tab', true)).toBeGreaterThanOrEqual(inset + 35);
    expect(screenTopPadding(inset, 'header', true)).toBeGreaterThanOrEqual(inset + 35);
  });
});

describe('screenTopPadding with an inset that is not a usable number (T-05-16)', () => {
  it.each([Number.NaN, -5, Number.POSITIVE_INFINITY])('treats %p as 0', (inset) => {
    expect(screenTopPadding(inset, 'tab', false)).toBe(60);
    expect(screenTopPadding(inset, 'header', false)).toBe(54);
    expect(screenTopPadding(inset, 'tab', true)).toBe(60);
    expect(screenTopPadding(inset, 'header', true)).toBe(54);
  });
});

describe('systemBandApplies', () => {
  it('is true for an installed iPhone and an installed iPad', () => {
    expect(systemBandApplies({ device: 'iphone', standalone: true })).toBe(true);
    expect(systemBandApplies({ device: 'ipad', standalone: true })).toBe(true);
  });

  it('is false for an iPhone or iPad in a browser tab', () => {
    expect(systemBandApplies({ device: 'iphone', standalone: false })).toBe(false);
    expect(systemBandApplies({ device: 'ipad', standalone: false })).toBe(false);
  });

  it('is false for other touch devices and desktops, even when installed', () => {
    expect(systemBandApplies({ device: 'other-touch', standalone: true })).toBe(false);
    expect(systemBandApplies({ device: 'desktop', standalone: true })).toBe(false);
  });
});

function Probe({ kind }: { kind: ScreenTopKind }) {
  return <Text testID="pad">{String(useScreenTopPadding(kind))}</Text>;
}

async function paddingFor(kind: ScreenTopKind, providerTop: number): Promise<number> {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: providerTop, left: 0, right: 0, bottom: 0 },
      }}
    >
      <Probe kind={kind} />
    </SafeAreaProvider>,
  );
  return Number(screen.getByTestId('pad').props.children);
}

describe('useScreenTopPadding', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(readSystemStatusBarBand).mockReturnValue(false);
    jest.mocked(readTopInset).mockReturnValue(0);
  });

  it.each<ScreenTopKind>(['tab', 'header'])(
    'installed, with a provider inset of 47: %s starts at 91',
    async (kind) => {
      jest.mocked(readSystemStatusBarBand).mockReturnValue(true);
      expect(await paddingFor(kind, 47)).toBe(91);
    },
  );

  it.each<ScreenTopKind>(['tab', 'header'])(
    'installed on the web, where the provider says 0 and env() says 47: %s starts at 91',
    async (kind) => {
      jest.mocked(readSystemStatusBarBand).mockReturnValue(true);
      jest.mocked(readTopInset).mockReturnValue(47);
      expect(await paddingFor(kind, 0)).toBe(91);
    },
  );

  it('in a browser tab or a native build a tab starts at 60 and a header at 59', async () => {
    expect(await paddingFor('tab', 47)).toBe(60);
    expect(await paddingFor('header', 47)).toBe(59);
  });

  it('in a browser tab the env() inset is not read, so the layout does not change', async () => {
    jest.mocked(readTopInset).mockReturnValue(47);
    expect(await paddingFor('tab', 0)).toBe(60);
    expect(await paddingFor('header', 0)).toBe(54);
    expect(readTopInset).not.toHaveBeenCalled();
  });
});

describe('statusBarBand.native', () => {
  const native =
    jest.requireActual<typeof import('../statusBarBand.native')>('../statusBarBand.native');

  it('reports no band and no extra inset', () => {
    expect(native.readSystemStatusBarBand()).toBe(false);
    expect(native.readTopInset()).toBe(0);
  });
});

describe('statusBarBand.web', () => {
  type Web = typeof import('../statusBarBand.web');

  function loadWeb(): Web {
    let web!: Web;
    jest.isolateModules(() => {
      jest.doMock('../../offline/installState', () =>
        jest.requireActual('../../offline/installState.web'),
      );
      web = jest.requireActual<Web>('../statusBarBand.web');
    });
    return web;
  }

  function stubNavigator(userAgent: string, maxTouchPoints: number, standalone: boolean | null) {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: userAgent });
    Object.defineProperty(navigator, 'maxTouchPoints', {
      configurable: true,
      value: maxTouchPoints,
    });
    if (standalone !== null) {
      Object.defineProperty(navigator, 'standalone', { configurable: true, value: standalone });
    }
  }

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'userAgent');
    Reflect.deleteProperty(navigator, 'maxTouchPoints');
    Reflect.deleteProperty(navigator, 'standalone');
    jest.dontMock('../../offline/installState');
  });

  it('an iPhone user agent that is installed has the band', () => {
    stubNavigator(IPHONE_UA, 5, true);
    expect(loadWeb().readSystemStatusBarBand()).toBe(true);
  });

  it('the same iPhone in a browser tab has no band', () => {
    stubNavigator(IPHONE_UA, 5, null);
    expect(loadWeb().readSystemStatusBarBand()).toBe(false);
  });

  it('an installed Mac without touch has no band', () => {
    stubNavigator(MAC_UA, 0, true);
    expect(loadWeb().readSystemStatusBarBand()).toBe(false);
  });

  describe('readTopInset', () => {
    const probe = { style: {} as Record<string, string>, remove: jest.fn() };
    const body = { appendChild: jest.fn() };
    const getComputedStyle = jest.fn();
    const originalGetComputedStyle = (window as { getComputedStyle?: unknown }).getComputedStyle;

    beforeEach(() => {
      probe.style = {};
      probe.remove.mockClear();
      body.appendChild.mockClear();
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: { body, createElement: () => probe },
      });
      (window as { getComputedStyle?: unknown }).getComputedStyle = getComputedStyle;
    });

    afterEach(() => {
      Reflect.deleteProperty(globalThis, 'document');
      (window as { getComputedStyle?: unknown }).getComputedStyle = originalGetComputedStyle;
      getComputedStyle.mockReset();
    });

    it('reads env(safe-area-inset-top) through a probe element and removes it again', () => {
      getComputedStyle.mockReturnValue({ paddingTop: '47px' });
      expect(loadWeb().readTopInset()).toBe(47);
      expect(probe.style.paddingTop).toBe('env(safe-area-inset-top)');
      expect(body.appendChild).toHaveBeenCalledWith(probe);
      expect(probe.remove).toHaveBeenCalled();
    });

    it.each(['', 'auto', '-3px', 'NaNpx'])('an unusable answer %p counts as 0', (answer) => {
      getComputedStyle.mockReturnValue({ paddingTop: answer });
      expect(loadWeb().readTopInset()).toBe(0);
    });

    it('a browser that throws counts as 0', () => {
      getComputedStyle.mockImplementation(() => {
        throw new Error('no');
      });
      expect(loadWeb().readTopInset()).toBe(0);
    });

    it('without a document it is 0', () => {
      Reflect.deleteProperty(globalThis, 'document');
      expect(loadWeb().readTopInset()).toBe(0);
    });
  });
});
