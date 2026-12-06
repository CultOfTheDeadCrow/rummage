import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { WebGlobalStyles } from '../components/WebGlobalStyles';
import { RepositoriesProvider } from '../data/RepositoriesProvider';
import { OfflineStartup } from '../offline/OfflineStartup';
import { SyncStartup } from '../sync/SyncStartup';
import { useAppFonts } from '../theme/fonts';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';

function RootStack() {
  const theme = useTheme();
  const [fontsLoaded, fontError] = useAppFonts();

  useEffect(() => {
    if (fontError) {
      console.warn('Fonts failed to load, continuing with the system font:', fontError);
    }
  }, [fontError]);

  // Until the fonts load or fail, show only the background so nothing flashes in a fallback font.
  if (!fontsLoaded && !fontError) {
    return <View style={{ flex: 1, backgroundColor: theme.color.bg }} />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.color.bg },
      }}
    >
      <Stack.Screen name="(tabs)" />
      {/* D-11. fullScreenModal covers the tab bar on web (verified in e2e, RESEARCH A2). */}
      <Stack.Screen name="add" options={{ presentation: 'fullScreenModal' }} />
      {/* D-04: the only way to enter a sync key (never a link), same presentation as add. */}
      <Stack.Screen name="sync-key" options={{ presentation: 'fullScreenModal' }} />
      {/* D-13: the set screen a card opens; Phase 3 replaces it. */}
      <Stack.Screen name="set/[setNum]" />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <WebGlobalStyles />
      <RepositoriesProvider>
        <OfflineStartup />
        <SyncStartup />
        <RootStack />
      </RepositoriesProvider>
    </ThemeProvider>
  );
}
