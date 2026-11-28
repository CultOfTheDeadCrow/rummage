import { Tabs } from 'expo-router';

import { useTheme } from '../../theme/ThemeProvider';

export default function TabsLayout() {
  const theme = useTheme();
  const { color, space } = theme;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.accent,
        tabBarInactiveTintColor: color.textMuted,
        tabBarStyle: {
          backgroundColor: color.barBg,
          borderTopColor: color.border,
          borderTopWidth: 1,
          paddingTop: space.s,
          paddingHorizontal: space.l,
        },
        sceneStyle: { backgroundColor: color.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Sets' }} />
      <Tabs.Screen name="shopping" options={{ title: 'Shopping list' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
