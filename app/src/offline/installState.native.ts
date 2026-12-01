import type { InstallEnvironment } from './installState';

// Native builds are installed apps already: report "installed" so the banner renders nothing.
export function readInstallEnvironment(): InstallEnvironment {
  return { device: 'desktop', standalone: true };
}

export function readInstallTipDismissedAt(): number | null {
  return null;
}

export function writeInstallTipDismissedAt(): void {}
