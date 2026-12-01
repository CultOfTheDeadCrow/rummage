// Native builds sit below an opaque system status bar, so the plain inset rule applies.
export function readSystemStatusBarBand(): boolean {
  return false;
}

// The native SafeAreaProvider measures the inset itself; there is nothing extra to read.
export function readTopInset(): number {
  return 0;
}
