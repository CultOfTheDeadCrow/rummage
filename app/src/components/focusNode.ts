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
