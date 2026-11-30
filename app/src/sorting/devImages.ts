import { swatchColor } from '../theme/swatch';

// Dev-only sample images (D-17, RESEARCH Pitfall 11). Production tiles load each part's own
// same-origin `/img/...` URL (served by the web image's caching proxy since Phase 4; the app never
// asks the Rebrickable CDN directly). With EXPO_PUBLIC_DEV_IMAGES=1 at build time, about one part in
// three gets an inline SVG brick in its own colour instead, so the loaded and sizing paths can be
// seen offline; the other parts keep their real `/img/...` URL, which a local dev server does not
// serve, so they exercise the load-error fallback (D-18).
// The flag is inlined at build time, so a normal export folds everything below the first check away.

/** True only in a build made with EXPO_PUBLIC_DEV_IMAGES=1. */
export function devImagesEnabled(): boolean {
  return process.env.EXPO_PUBLIC_DEV_IMAGES === '1';
}

/** A data URI for the part's sample image, or null (flag off, or a part without a sample). */
export function devImageUri(partNum: string, colorHex: string): string | null {
  if (process.env.EXPO_PUBLIC_DEV_IMAGES !== '1') return null;

  // A deterministic rule on the part number's character codes: the same part always answers alike.
  let sum = 0;
  for (let i = 0; i < partNum.length; i++) sum += partNum.charCodeAt(i);
  if (sum % 3 !== 0) return null;

  const fill = swatchColor(colorHex);
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 44">' +
    '<title>rummage-dev-sample</title>' +
    `<rect x="6" y="16" width="52" height="24" rx="3" fill="${fill}"/>` +
    `<rect x="12" y="8" width="10" height="8" rx="2" fill="${fill}"/>` +
    `<rect x="27" y="8" width="10" height="8" rx="2" fill="${fill}"/>` +
    `<rect x="42" y="8" width="10" height="8" rx="2" fill="${fill}"/>` +
    '<rect x="6" y="16" width="52" height="24" rx="3" fill="none" stroke="rgba(0,0,0,0.35)"/>' +
    '</svg>';
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
