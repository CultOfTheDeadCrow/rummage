// Fonts are imported by deep path, one weight each, so the bundle carries only these four files
// (RESEARCH Pitfall 4). React Native cannot pick a weight inside a custom family, so every file
// is registered under its own name and fontFamily() maps (family, weight) to that name.
// JetBrains Mono is not loaded yet; the sync key arrives in Phase 6.
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';

export type FontFamilyKey = 'display' | 'body';
export type FontWeight = 400 | 500 | 600 | 700;

const REGISTERED: Record<string, string> = {
  'body 400': 'Inter_400Regular',
  'body 500': 'Inter_500Medium',
  'body 600': 'Inter_600SemiBold',
  'display 700': 'SpaceGrotesk_700Bold',
};

export function fontFamily(family: FontFamilyKey, weight: FontWeight): string {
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
