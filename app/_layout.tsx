import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef } from 'react';
import { AppState, Appearance, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useAppStore } from '../src/core/store';
import { installNotificationHandler, syncDailyReminder } from '../src/core/notifications';
import { pruneExpiredCaches } from '../src/core/storage';
import { scheduleDeferredStartupTask } from '../src/core/startupTasks';
import {
  flushProgressNow,
  markProgressDirty,
  maybeAutoSync,
} from '../src/core/sync';
import { flushTitleCacheSave } from '../src/core/translate';
import { clearUpdateCache } from '../src/core/updateCache';
import {
  CHANNEL_FIRST_CACHE_PREFIX,
  FEED_STORE_TTL,
  HOME_POOL_CACHE_KEY,
} from '../src/core/youtube/constants';
import { AppAlertHost } from '../src/ui/app-alert';
import { AppToastHost } from '../src/ui/app-toast';
import { ErrorBoundary } from '../src/ui/error-boundary';
import { RootBackgroundProvider } from '../src/ui/root-background';
import { SettingsShellHost, warmSettingsArea } from '../src/ui/settings-shell';
import { useAppTheme } from '../src/ui/theme';
import { YoutubeLoginProbe } from '../src/ui/youtube-login-probe';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const theme = useAppTheme();
  const themePreference = useAppStore((state) => state.settings.theme);
  const hydrated = useAppStore((state) => state.hydrated);
  const bootstrapped = useRef(false);
  const navigationTheme = useMemo(
    () => ({
      ...DefaultTheme,
      dark: theme.dark,
      colors: {
        ...DefaultTheme.colors,
        background: 'transparent',
        card: 'transparent',
      },
    }),
    [theme.dark]
  );

  useEffect(() => {
    // P2-3：除播放页全屏外全局竖屏，冷启动/主页不跟随设备横屏；
    // 播放页全屏时由 player.tsx 显式 lockAsync(LANDSCAPE) 临时覆盖。
    if (Platform.OS !== 'web') {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    }
  }, []);

  useEffect(() => {
    // iOS 原生控件（液态玻璃底栏、系统弹层、上下文菜单）只认 UIKit 的界面风格，
    // 而 App 的主题是 JS 侧独立设置（可以深色 App 跑在浅色系统上）。
    // 两者不同步时底栏会停在系统那套配色：浅色毛玻璃压着深色内容，
    // 玻璃发白、标签发暗，叠在缩略图上基本看不清。
    // 这里把原生界面风格锁到 App 当前主题，跟随系统时交还系统。
    if (Platform.OS !== 'ios') return;
    Appearance.setColorScheme(themePreference === 'system' ? 'auto' : themePreference);
  }, [themePreference]);

  useEffect(() => {
    // Update APKs are kept through the installer handoff and then swept on the
    // next cold start, so a canceled install cannot leave a stale package.
    clearUpdateCache().catch(() => {});
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    SplashScreen.hideAsync().catch(() => {});
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    const day = 24 * 60 * 60 * 1000;
    // O-4: 过期缓存清理不在首帧同步启动——先等 2.5s 让首屏/路由过渡完成，
    // 再在交互空闲时批量 multiGet/删键，避免冷启动后 IO 与内存尖峰。
    scheduleDeferredStartupTask(
      2500,
      () => {
        pruneExpiredCaches([
          { prefix: 'captions:v2:', ttlMs: 30 * day },
          { prefix: 'captions:v3:', ttlMs: 30 * day },
          { prefix: 'cues:v3:', ttlMs: 30 * day },
          { prefix: 'cues:v4:', ttlMs: 30 * day },
          { prefix: 'ai-seg:v1:', ttlMs: 30 * day },
          {
            prefix: 'feed:',
            ttlMs: FEED_STORE_TTL,
            excludePrefixes: [HOME_POOL_CACHE_KEY],
          },
          { prefix: HOME_POOL_CACHE_KEY, ttlMs: FEED_STORE_TTL },
          { prefix: CHANNEL_FIRST_CACHE_PREFIX, ttlMs: FEED_STORE_TTL },
          { prefix: 'video-meta:', ttlMs: 7 * day },
          { prefix: 'words:v1:', ttlMs: 30 * day },
          { prefix: 'word-ai:v1:', ttlMs: 30 * day },
        ]).catch(() => {});
      },
      {
        setTimeout: (callback, delay) => setTimeout(callback, delay),
        clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
        runWhenIdle: (callback) => {
          // RN 0.88 已移除旧交互调度器，官方建议改用 requestIdleCallback；
          // 老引擎没有该全局时退回下一轮宏任务。
          const idle = (
            globalThis as {
              requestIdleCallback?: (
                cb: () => void,
                options?: { timeout?: number }
              ) => unknown;
            }
          ).requestIdleCallback;
          if (typeof idle === 'function') {
            idle(callback, { timeout: 2000 });
          } else {
            setTimeout(callback, 0);
          }
        },
      }
    );
    maybeAutoSync().catch(() => {});
    // 冷启动 4s 后在空闲里预挂载设置区首页：之后从"我的"点进设置不再有
    // 首帧挂载成本，只是把一层已渲染好的视图显示出来。
    setTimeout(() => warmSettingsArea(), 4000);
    // F-21：启动时安装通知处理器，并按当前设置重排每日提醒（安装/升级后也能恢复）。
    installNotificationHandler();
    const reminderState = useAppStore.getState().settings;
    void syncDailyReminder(
      reminderState.dailyReminderEnabled,
      reminderState.dailyReminderTime,
      reminderState.interfaceLang
    ).catch(() => {});
  }, [hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    // Resume points are uploaded on a session boundary, not on every playback
    // tick. The store subscription only marks the state dirty; the sync layer
    // owns the throttle.
    const unsubscribe = useAppStore.subscribe((state, previous) => {
      if (state.history === previous.history) return;
      // A sync replaces the history list itself; treating that as a user edit
      // would schedule a pointless upload right after every sync.
      if (state.syncState === 'syncing') return;
      markProgressDirty();
    });
    const appState = AppState.addEventListener('change', (next) => {
      // A pending timer may never fire once iOS suspends the app.
      if (next === 'background') {
        flushTitleCacheSave();
        flushProgressNow().catch(() => {});
      }
    });
    return () => {
      unsubscribe();
      appState.remove();
    };
  }, [hydrated]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <View style={{ flex: 1 }}>
          <ThemeProvider value={navigationTheme}>
            <RootBackgroundProvider>
              <ErrorBoundary>
                <StatusBar style={theme.dark ? 'light' : 'dark'} />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: 'transparent' },
                  // 转场交回平台约定：iOS 原生右滑推入、Android 自下而上淡入。
                  // 之前统一写死 animation:'fade' + 180ms，页面是"啪"地整块换掉，
                  // 又短又没有方向感，这是"生硬"的来源。
                  animation: Platform.OS === 'ios' ? 'default' : 'fade_from_bottom',
                }}
              >
                <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
                <Stack.Screen
                  name="player"
                  options={{ animation: 'fade', animationDuration: 220, gestureEnabled: false }}
                />
                <Stack.Screen name="subscriptions" />
                <Stack.Screen name="favorites" />
                <Stack.Screen name="add-subscription" />
                <Stack.Screen name="channel" />
                <Stack.Screen name="settings/translation" />
                <Stack.Screen name="settings/language" />
                <Stack.Screen name="settings/appearance" />
                <Stack.Screen name="settings/webdav" />
                <Stack.Screen name="settings/subtitle" />
                <Stack.Screen name="settings/voice" />
                <Stack.Screen name="settings/export" />
                <Stack.Screen name="settings/more" />
                <Stack.Screen name="settings/study-plan" />
                <Stack.Screen name="settings/cache" />
                <Stack.Screen name="vocabulary" />
                <Stack.Screen name="learning-stats" />
                <Stack.Screen name="settings/about" />
                <Stack.Screen name="settings/self-check" />
              </Stack>
              <YoutubeLoginProbe enabled={hydrated} />
              {/* 设置区常驻容器：挂在 Stack 之上，进出设置不再走路由 push/pop。 */}
              <SettingsShellHost />
            </ErrorBoundary>
            <AppAlertHost />
            <AppToastHost />
          </RootBackgroundProvider>
          </ThemeProvider>
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
