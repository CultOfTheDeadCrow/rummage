import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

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
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <RootStack />
    </ThemeProvider>
  );
}
