import { Tabs } from 'expo-router';
import { BottomTabBar, type BottomTabBarProps } from 'expo-router/tabs';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '../../components/Icon';
import { UpdateBanner } from '../../components/UpdateBanner';
import { fontFamily } from '../../theme/fonts';
import { useTheme } from '../../theme/ThemeProvider';
import { layout } from '../../theme/tokens';

const TAB_ICONS: Record<string, IconName> = {
  index: 'sets',
  shopping: 'shopping',
  settings: 'settings',
};

// Tab bar per DESIGN.md "TabBar": icon 24 plus a 12 px label, active in accent (600),
// inactive in textMuted (500), barBg with a border line on top.
export default function TabsLayout() {
  const { color, space, type, size } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      // The update banner (OFFL-02, D-10) is a strip directly above the tab bar, inside the 640 px
      // column; it renders nothing while no new version waits. The Add set modal covers it.
      tabBar={(props: BottomTabBarProps) => (
        <View>
          <UpdateBanner
            style={{
              alignSelf: 'center',
              width: '100%',
              maxWidth: layout.contentMax,
              paddingHorizontal: space.screenX,
              paddingBottom: space.s,
            }}
          />
          <BottomTabBar {...props} />
        </View>
      )}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: color.accent,
        tabBarInactiveTintColor: color.textMuted,
        tabBarStyle: {
          backgroundColor: color.barBg,
          borderTopColor: color.border,
          borderTopWidth: 1,
          paddingTop: space.s,
          paddingHorizontal: space.l,
          // react-navigation sizes the bar for its own padding; make room for the 8 px on top
          // and the bottom safe-area inset (DESIGN.md TabBar).
          height: space.s + size.buttonPrimary + insets.bottom,
          paddingBottom: insets.bottom,
        },
        sceneStyle: { backgroundColor: color.bg },
        tabBarIcon: ({ focused }) => (
          <Icon
            name={TAB_ICONS[route.name] ?? 'sets'}
            size={24}
            color={focused ? 'accent' : 'textMuted'}
          />
        ),
        tabBarLabel: ({ focused, color: tint, children }) => (
          <Text
            style={{
              color: tint,
              fontFamily: fontFamily('body', focused ? 600 : 500),
              fontSize: type.caption.size,
            }}
          >
            {children}
          </Text>
        ),
      })}
    >
      <Tabs.Screen name="index" options={{ title: 'Sets' }} />
      <Tabs.Screen name="shopping" options={{ title: 'Shopping list' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
