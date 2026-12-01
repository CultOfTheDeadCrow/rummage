import { readInstallEnvironment } from '../offline/installState';
import { systemBandApplies } from './screenTop';

// Installed (D-12's standalone check) on an iPhone or iPad. readInstallEnvironment catches its own
// errors, so this cannot throw.
export function readSystemStatusBarBand(): boolean {
  return systemBandApplies(readInstallEnvironment());
}

// expo-router's web SafeAreaProvider hands out zero insets without measuring, so the real top
// inset comes from env(safe-area-inset-top) through a hidden probe element, as the safe-area
// library itself would measure it.
export function readTopInset(): number {
  if (typeof document === 'undefined' || !document.body) return 0;
  try {
    const probe = document.createElement('div');
    probe.style.position = 'fixed';
    probe.style.top = '0';
    probe.style.width = '0';
    probe.style.height = '0';
    probe.style.visibility = 'hidden';
    probe.style.paddingTop = 'env(safe-area-inset-top)';
    document.body.appendChild(probe);
    const inset = Number.parseFloat(window.getComputedStyle(probe).paddingTop);
    probe.remove();
    return Number.isFinite(inset) && inset >= 0 ? inset : 0;
  } catch {
    // A browser that cannot answer has no inset to respect.
    return 0;
  }
}
