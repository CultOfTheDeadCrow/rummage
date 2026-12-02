// Copying on the web (SYNC-02). `navigator.clipboard.writeText` first; where it is missing or
// refuses (iOS Safari can, outside a secure context or a fresh gesture), a hidden read-only textarea
// is selected and copied with `execCommand('copy')`. Call this straight from the press handler so the
// fallback still runs inside the user's gesture. The textarea is removed right after the copy
// (T-06-24), and nothing is copied except on a press.

function copyWithSelection(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  const area = document.createElement('textarea');
  area.value = text;
  area.readOnly = true;
  area.setAttribute('aria-hidden', 'true');
  area.setAttribute('tabindex', '-1');
  // Off screen but selectable; 16 px so iOS does not zoom the page.
  Object.assign(area.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '1px',
    height: '1px',
    opacity: '0',
    fontSize: '16px',
    pointerEvents: 'none',
  });
  document.body.appendChild(area);
  try {
    area.focus({ preventScroll: true });
    area.select();
    area.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

export function copyText(text: string): Promise<void> {
  const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
  if (clipboard && typeof clipboard.writeText === 'function') {
    return clipboard.writeText(text).catch(() => {
      if (!copyWithSelection(text)) throw new Error('Copying was refused');
    });
  }
  return copyWithSelection(text)
    ? Promise.resolve()
    : Promise.reject(new Error('Copying is not available here'));
}
