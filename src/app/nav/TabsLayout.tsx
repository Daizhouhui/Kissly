import { useEffect, useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs, router } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/src/app/i18n/useI18n';
import { useSetting, useSettingsHydrated } from '@/src/app/runtime/services';
import { useTheme } from '@/src/ui/theme/useTheme';
import { TAB_ITEMS, type TabItem } from './tabConfig';
import { defaultTabRoute } from './defaultTab';
import { requestScrollToTop } from './tabScrollToTop';

const IOS_TAB_ICONS = {
  index: {
    default: require('../../../assets/images/tab-native/videos.png'),
    selected: require('../../../assets/images/tab-native/videos-active.png'),
  },
  podcast: {
    default: require('../../../assets/images/tab-native/podcast.png'),
    selected: require('../../../assets/images/tab-native/podcast.png'),
  },
  learning: {
    default: require('../../../assets/images/tab-native/learning.png'),
    selected: require('../../../assets/images/tab-native/learning-active.png'),
  },
  me: {
    default: require('../../../assets/images/tab-native/me.png'),
    selected: require('../../../assets/images/tab-native/me-active.png'),
  },
} as const;

type AppTabBarProps = {
  state: { index: number; routes: Array<{ key: string; name: string }> };
  navigateToTab: (routeKey: string) => void;
};

function AppTabBar({ state, navigateToTab }: AppTabBarProps) {
  const { t } = useI18n();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const activeName = state.routes[state.index]?.name ?? 'index';

  const onPress = (item: TabItem) => {
    if (item.name === activeName) {
      requestScrollToTop(item.name);
      return;
    }
    const route = state.routes.find((candidate) => candidate.name === item.name);
    if (route) navigateToTab(route.key);
  };

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={t('tab.barLabel')}
      style={[
        styles.bar,
        {
          backgroundColor: theme.colors.tabBar,
          borderTopColor: theme.colors.border,
          paddingBottom: Math.max(insets.bottom, 8),
        },
      ]}
    >
      {TAB_ITEMS.map((item) => {
        const selected = item.name === activeName;
        const label = t(item.labelKey);
        return (
          <Pressable
            key={item.name}
            onPress={() => onPress(item)}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            style={({ pressed }) => [
              styles.tab,
              { opacity: pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] },
            ]}
          >
            <View style={styles.iconWrap}>
              {selected ? (
                <View
                  pointerEvents="none"
                  style={[styles.iconPill, { backgroundColor: theme.colors.primarySoft }]}
                />
              ) : null}
              <Ionicons
                name={selected ? item.iconFocused : item.icon}
                size={22}
                color={selected ? theme.colors.primary : theme.colors.textSecondary}
              />
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                { color: selected ? theme.colors.primary : theme.colors.textSecondary },
              ]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function TabsLayout() {
  const { t } = useI18n();
  const theme = useTheme();
  const hydrated = useSettingsHydrated();
  const defaultTab = useSetting('defaultTab');
  const routedRef = useRef(false);

  useEffect(() => {
    if (!hydrated || routedRef.current) return;
    routedRef.current = true;
    const target = defaultTabRoute(defaultTab);
    if (!target) return;
    const timer = setTimeout(() => {
      router.replace(target as '/podcast' | '/learning');
    }, 30);
    return () => clearTimeout(timer);
  }, [defaultTab, hydrated]);

  if (Platform.OS === 'ios') {
    return (
      <NativeTabs
        tintColor={theme.colors.primary}
        iconColor={{ default: theme.colors.textSecondary, selected: theme.colors.primary }}
        unstable_nativeProps={{ nativeContainerStyle: { backgroundColor: 'transparent' } }}
      >
        {TAB_ITEMS.map((item) => (
          <NativeTabs.Trigger
            key={item.name}
            name={item.name}
            disableAutomaticContentInsets={item.name === 'index'}
          >
            <NativeTabs.Trigger.Icon src={IOS_TAB_ICONS[item.name]} renderingMode="template" />
            <NativeTabs.Trigger.Label>{t(item.labelKey)}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        ))}
      </NativeTabs>
    );
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: 'transparent' },
        animation: 'fade',
      }}
      tabBar={(props) => <AppTabBar {...(props as unknown as AppTabBarProps)} />}
    >
      {TAB_ITEMS.map((item) => (
        <Tabs.Screen key={item.name} name={item.name} options={{ title: t(item.labelKey) }} />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 54,
    gap: 3,
  },
  iconWrap: {
    width: 56,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 16,
  },
  label: { fontSize: 11.5, fontWeight: '700' },
});
