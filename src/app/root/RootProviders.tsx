import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { NavigationBar } from 'expo-navigation-bar';
import { ErrorBoundary } from '@/src/ui/error-boundary/ErrorBoundary';
import { AppToastHost } from '@/src/ui/toast/AppToastHost';
import { AppAlertHost } from '@/src/ui/alert/AppAlertHost';
import { useTheme } from '@/src/ui/theme/useTheme';
import { logger, useSettingsHydrated } from '@/src/app/runtime/services';
import { NotificationNavigationBridge } from '@/src/app/notifications/NotificationNavigationBridge';
import { RootErrorFallback } from './RootErrorFallback';
import { installAppStateTasks, runStartupTasks } from './StartupTasks';

function RootBootstrap({ children }: { children: ReactNode }) {
  const hydrated = useSettingsHydrated();
  const theme = useTheme();

  useEffect(() => {
    void runStartupTasks().finally(() => {
      SplashScreen.hideAsync().catch((error) =>
        logger.warn('splash hide failed', undefined, error),
      );
    });
    return installAppStateTasks();
  }, []);

  if (!hydrated) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator color={theme.colors.primary} />
      </View>
    );
  }

  return (
    <>
      {children}
      <NotificationNavigationBridge />
      <AppToastHost />
      <AppAlertHost />
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <NavigationBar style={theme.dark ? 'light' : 'dark'} />
    </>
  );
}

export function RootProviders({ children, resetKey }: { children: ReactNode; resetKey?: unknown }) {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ErrorBoundary
          resetKey={resetKey}
          onError={(error, info) => {
            logger.error('ui.root', { componentStack: info.componentStack ?? '' }, error);
          }}
          fallback={(_error, reset) => <RootErrorFallback reset={reset} />}
        >
          <RootBootstrap>{children}</RootBootstrap>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
