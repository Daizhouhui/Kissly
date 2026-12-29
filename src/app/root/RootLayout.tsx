import { useEffect } from 'react';
import { Appearance, Platform } from 'react-native';
import { Stack, usePathname } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { RootProviders } from './RootProviders';
import { useSetting } from '@/src/app/runtime/services';

export function RootLayout() {
  const themePreference = useSetting('theme');
  const pathname = usePathname();

  useEffect(() => {
    if (Platform.OS !== 'web') {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(
        () => undefined,
      );
    }
  }, []);

  useEffect(() => {
    if (Platform.OS === 'ios') {
      Appearance.setColorScheme(themePreference === 'system' ? 'auto' : themePreference);
    }
  }, [themePreference]);

  return (
    <RootProviders resetKey={pathname}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: 'transparent' },
          animation: Platform.OS === 'ios' ? 'default' : 'fade_from_bottom',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
        <Stack.Screen
          name="player"
          options={{ animation: 'fade', animationDuration: 220, gestureEnabled: false }}
        />
        <Stack.Screen name="settings" />
      </Stack>
    </RootProviders>
  );
}
