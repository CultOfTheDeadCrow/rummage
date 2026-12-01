import { AccessibilityInfo, findNodeHandle, Platform } from 'react-native';

interface Focusable {
  focus?: () => void;
}

/**
 * Moves keyboard focus (web) or the screen reader's focus (native) to a node. A node that is not
 * mounted, or has nothing to focus, is ignored: focus is a courtesy, never a failure.
 */
export function focusNode(node: unknown): void {
  if (node === null || node === undefined) return;
  if (Platform.OS === 'web') {
    (node as Focusable).focus?.();
    return;
  }
  const tag = findNodeHandle(node as Parameters<typeof findNodeHandle>[0]);
  if (typeof tag === 'number') AccessibilityInfo.setAccessibilityFocus(tag);
}

/**
 * Like focusNode, for a node whose Modal is opening or closing. react-native-web renders a Modal's
 * content hidden for its first commit (a hidden node cannot take focus) and keeps a closing Modal's
 * focus trap alive through its 250 ms fade-out (which pulls focus back in), so on the web this tries
 * again every `intervalMs` until the node holds focus, at most `attempts` times. Returns a function
 * that stops it. Native has no such gap: one call.
 */
export function focusNodeWhenReady(
  getNode: () => unknown,
  attempts = 10,
  intervalMs = 30,
): () => void {
  focusNode(getNode());
  if (Platform.OS !== 'web' || typeof document === 'undefined') return () => undefined;
  let left = attempts;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const retry = () => {
    const node = getNode();
    if (node === null || node === undefined || document.activeElement === node) return;
    if (left-- <= 0) return;
    focusNode(node);
    timer = setTimeout(retry, intervalMs);
  };
  timer = setTimeout(retry, intervalMs);
  return () => clearTimeout(timer);
}
