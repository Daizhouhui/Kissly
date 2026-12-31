import { createContext, useContext, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { AmbientGlow } from '@/src/ui/feed/AmbientGlow';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  STATIC_AMBIENT_SOURCE,
  type AmbientSource,
  type AmbientStrength,
} from '@/src/ui/theme/useAmbientGradient';

export { AMBIENT_CROSSFADE_MS, DEFAULT_AMBIENT_FADE_DISTANCE } from '@/src/ui/feed/AmbientGlow';

/** §7 AmbientConfig: what colour the wash takes + how it fades while scrolling. */
export type AmbientConfig = {
  source: AmbientSource;
  strength?: AmbientStrength;
  /** Scroll offset of the page list; animated natively, drives the fade-out. */
  scrollY?: SharedValue<number>;
  /** Pixels scrolled before the wash is fully transparent. */
  fadeDistance?: number;
};

const STATIC_CONFIG: AmbientConfig = { source: STATIC_AMBIENT_SOURCE, strength: 'soft' };

const AmbientConfigContext = createContext<AmbientConfig | null>(null);

/** Root-level registration hook: wrap the app shell and pass the page's AmbientConfig. */
export function AmbientConfigProvider({
  config,
  children,
}: {
  config: AmbientConfig;
  children: ReactNode;
}) {
  return <AmbientConfigContext.Provider value={config}>{children}</AmbientConfigContext.Provider>;
}

export function useAmbientConfig(): AmbientConfig | null {
  return useContext(AmbientConfigContext);
}

/**
 * 单层根背景宿主（§7）：页面底色 + 顶部动态氛围光，absoluteFill 铺在最底层。
 * 两种挂载方式共用同一实现：
 * - 挂在 RootLayout 的 AmbientConfigProvider 内 → 全 App 唯一根背景；
 * - 页面局部挂载并直接传 config（当前 Feed / Podcast）→ 仅服务该页。
 */
export function RootBackground({ config }: { config?: AmbientConfig }) {
  const contextConfig = useAmbientConfig();
  const theme = useTheme();
  const resolved = config ?? contextConfig ?? STATIC_CONFIG;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.background }]}
    >
      <AmbientGlow
        source={resolved.source}
        strength={resolved.strength}
        scrollY={resolved.scrollY}
        fadeDistance={resolved.fadeDistance}
      />
    </View>
  );
}

/** App-shell host: reads the config registered through AmbientConfigProvider. */
export function RootBackgroundHost() {
  return <RootBackground />;
}
