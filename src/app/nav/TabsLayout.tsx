import { useCallback, useEffect, useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs, router, usePathname } from 'expo-router';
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

/**
 * Trancy Tab 规格（KISA-21 §1.3）：图标 24dp 装在 ≈56×34dp pill（激活浅蓝/深色 #2F363B），
 * 标签 11dp 在下；两端均为单色图标/标签（激活近主文字、非激活次文字），激活态以 pill+填充图标区分。
 */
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
              { opacity: pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] },
            ]}
          >
            <View style={styles.iconWrap}>
              {selected ? (
                <View
                  pointerEvents="none"
                  style={[styles.iconPill, { backgroundColor: theme.colors.tabActivePill }]}
                />
              ) : null}
              <Ionicons
                name={selected ? item.iconFocused : item.icon}
                size={24}
                color={selected ? theme.colors.text : theme.colors.textSecondary}
              />
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                { color: selected ? theme.colors.text : theme.colors.textSecondary },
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
  const pathname = usePathname();
  const routedRef = useRef(false);

  const handleNativeTabPress = useCallback(
    (item: TabItem) => {
      if (pathname === item.route) requestScrollToTop(item.name);
    },
    [pathname],
  );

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
        tintColor={theme.colors.text}
        iconColor={{ default: theme.colors.textSecondary, selected: theme.colors.text }}
        labelStyle={{
          default: { fontSize: 11, fontWeight: '500', color: theme.colors.textSecondary },
          selected: { color: theme.colors.text },
        }}
        unstable_nativeProps={{ nativeContainerStyle: { backgroundColor: 'transparent' } }}
      >
        {TAB_ITEMS.map((item) => (
          <NativeTabs.Trigger
            key={item.name}
            name={item.name}
            disableAutomaticContentInsets={item.name === 'index'}
            listeners={{ tabPress: () => handleNativeTabPress(item) }}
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

export { AppTabBar };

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
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 17,
  },
  label: { fontSize: 11, fontWeight: '500' },
});
