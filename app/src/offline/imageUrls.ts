// The image URLs of a set that are worth saving for offline use (D-04, D-05). Only the app's own
// /img/ proxy is ever requested: a set file is downloaded JSON, so an imgUrl in it must not be able
// to make the app fetch from another host or another path (threat T-05-04).

/** Compares by UTF-16 code unit, so two runs over the same set always agree on the order. */
function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The absolute URL of a stored imgUrl value, or null when it is empty, unparseable, on another
 * origin or outside /img/. The same rule setImageUrls applies to every value.
 */
export function resolveImageUrl(value: string | null, origin: string): string | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin || !url.pathname.startsWith('/img/')) return null;
  return url.href;
}

/**
 * The distinct absolute URLs of the set image and every part image, in plain code-unit order. A
 * value that is null, unparseable, on another origin or outside /img/ is skipped. Several parts
 * that share one image give one URL.
 */
export function setImageUrls(
  setImgUrl: string | null,
  parts: readonly { imgUrl: string | null }[],
  origin: string,
): string[] {
  const urls = new Set<string>();
  const add = (value: string | null) => {
    const href = resolveImageUrl(value, origin);
    if (href) urls.add(href);
  };
  add(setImgUrl);
  for (const part of parts) add(part.imgUrl);
  return [...urls].sort(byCodeUnit);
}

/**
 * The key a "no image" mark is stored under: the imgUrl as the set rows keep it ('/img/...'), so
 * removeSet can forget the marks of the URLs it reports as unused. An absolute URL on another
 * origin is kept as it is.
 */
export function imageKeyOf(href: string, origin: string): string {
  try {
    const url = new URL(href);
    return url.origin === origin ? `${url.pathname}${url.search}` : href;
  } catch {
    return href;
  }
}
