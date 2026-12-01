/**
 * @jest-environment node
 */
// OFFL-01: pins the installability facts that live in static files: the manifest, the icon pixel
// sizes, the Apple meta tags in index.html, and the trademark constraint (no "LEGO" in branding).
import fs from 'node:fs';
import path from 'node:path';

const PUBLIC_DIR = path.resolve(__dirname, '../../../public');
const APP_JSON = path.resolve(__dirname, '../../../app.json');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

type ManifestIcon = { src: string; sizes: string; type: string };
type Manifest = {
  id: string;
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: string;
  icons: ManifestIcon[];
};

// Width and height from the PNG IHDR chunk (bytes 16-23, big-endian), after checking the signature.
function pngSize(file: string): { width: number; height: number } {
  const bytes = fs.readFileSync(file);
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error(`${file} is not a PNG`);
  }
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

const manifest = JSON.parse(
  fs.readFileSync(path.join(PUBLIC_DIR, 'manifest.webmanifest'), 'utf8'),
) as Manifest;
const indexHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
const appJson = JSON.parse(fs.readFileSync(APP_JSON, 'utf8')) as {
  expo: { name: string; web: { name: string; shortName: string } };
};

describe('manifest.webmanifest', () => {
  it('is installable with a stable id, scope and standalone display', () => {
    expect(manifest.id).toBe('/');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
  });

  it('has no trademark in its names', () => {
    expect(manifest.name).not.toMatch(/lego/i);
    expect(manifest.short_name).not.toMatch(/lego/i);
  });

  it.each([
    ['/icon-192.png', '192x192', 192],
    ['/icon-512.png', '512x512', 512],
  ])('lists %s as a %s PNG whose file has exactly that size', (src, sizes, px) => {
    expect(manifest.icons).toEqual(
      expect.arrayContaining([expect.objectContaining({ src, sizes, type: 'image/png' })]),
    );
    const file = path.join(PUBLIC_DIR, src.replace(/^\//, ''));
    expect(fs.existsSync(file)).toBe(true);
    expect(pngSize(file)).toEqual({ width: px, height: px });
  });
});

describe('apple-touch-icon.png', () => {
  it('is 180x180', () => {
    expect(pngSize(path.join(PUBLIC_DIR, 'apple-touch-icon.png'))).toEqual({
      width: 180,
      height: 180,
    });
  });
});

describe('index.html', () => {
  it.each([
    'viewport-fit=cover',
    'name="apple-mobile-web-app-capable" content="yes"',
    'name="apple-mobile-web-app-status-bar-style" content="black-translucent"',
    'name="mobile-web-app-capable" content="yes"',
    'rel="manifest" href="/manifest.webmanifest"',
    'rel="apple-touch-icon" href="/apple-touch-icon.png"',
  ])('contains %s', (fragment) => {
    expect(indexHtml).toContain(fragment);
  });

  it('has no trademark', () => {
    expect(indexHtml).not.toMatch(/lego/i);
  });
});

describe('app.json', () => {
  it('has no trademark in the app or web names', () => {
    expect(appJson.expo.name).not.toMatch(/lego/i);
    expect(appJson.expo.web.name).not.toMatch(/lego/i);
    expect(appJson.expo.web.shortName).not.toMatch(/lego/i);
  });
});
