// Fonts are imported by deep path, one weight each, so the bundle carries only these four files
// (RESEARCH Pitfall 4). React Native cannot pick a weight inside a custom family, so every file
// is registered under its own name and fontFamily() maps (family, weight) to that name.
// The sync key uses the platform monospace stack, so no font file is loaded for it (the user declined
// the extra font dependency, Phase 6 UI-SPEC Registry Safety).
import { useFonts } from 'expo-font';
import { Platform } from 'react-native';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';

export type FontFamilyKey = 'display' | 'body' | 'mono';
export type FontWeight = 400 | 500 | 600 | 700;

const REGISTERED: Record<string, string> = {
  'body 400': 'Inter_400Regular',
  'body 500': 'Inter_500Medium',
  'body 600': 'Inter_600SemiBold',
  'display 700': 'SpaceGrotesk_700Bold',
};

// Whichever face the device picks, the key must fit and wrap between groups (UI-SPEC Y2).
const MONO = Platform.select({
  web: 'ui-monospace, Menlo, "SF Mono", Courier, monospace',
  ios: 'Menlo',
  default: 'monospace',
});

export function fontFamily(family: FontFamilyKey, weight: FontWeight): string {
  if (family === 'mono') return MONO;
  const name = REGISTERED[`${family} ${weight}`];
  if (!name) {
    throw new Error(`${family} ${weight} is not loaded; add it in src/theme/fonts.ts`);
  }
  return name;
}

// Returns [loaded, error], like expo-font's useFonts.
export function useAppFonts() {
  return useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    SpaceGrotesk_700Bold,
  });
}
