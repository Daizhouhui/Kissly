import { type ComponentType, useEffect, useMemo } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import { useAppStore } from '../core/store';
import { getAmbientGradient } from '../themePalette';
import AboutScreen from '../../app/settings/about';
import AppearanceScreen from '../../app/settings/appearance';
import CacheScreen from '../../app/settings/cache';
import ExportScreen from '../../app/settings/export';
import LanguageScreen from '../../app/settings/language';
import MoreScreen from '../../app/settings/more';
import PlaybackScreen from '../../app/settings/playback';
import SelfCheckScreen from '../../app/settings/self-check';
import StudyPlanScreen from '../../app/settings/study-plan';
import SubtitleScreen from '../../app/settings/subtitle';
import TranslationScreen from '../../app/settings/translation';
import VoiceScreen from '../../app/settings/voice';
import WebdavScreen from '../../app/settings/webdav';
import {
  SettingsScreenKey,
  settingsBack,
  useSettingsShellStore,
} from './settings-shell-nav';
import { useAppTheme } from './theme';

/**
 * 设置区常驻容器。
 *
 * 挂在 `app/_layout.tsx` 的 Stack 之上，整个 App 只有这一份。子页首次打开时
 * 挂载，之后只切 `display`，所以"设置 → 播放 → 返回 → 字幕"这种来回不再
 * 重建任何页面。
 *
 * 刻意不做内容过渡动画：设置是工具型导航，任何 >100ms 的渐变都会被读成"慢"。
 * 动效集中在按压反馈（AppPressable）与弹层（见 motionSystem.ts）。
 */
const SCREENS: Record<SettingsScreenKey, ComponentType<any>> = {
  language: LanguageScreen,
  translation: TranslationScreen,
  voice: VoiceScreen,
  appearance: AppearanceScreen,
  subtitle: SubtitleScreen,
  playback: PlaybackScreen,
  webdav: WebdavScreen,
  more: MoreScreen,
  cache: CacheScreen,
  export: ExportScreen,
  about: AboutScreen,
  'self-check': SelfCheckScreen,
  'study-plan': StudyPlanScreen,
};

export function SettingsShellHost() {
  const theme = useAppTheme();
  const bgStyle = useAppStore((state) => state.settings.bgStyle);
  const stack = useSettingsShellStore((state) => state.stack);
  const mounted = useSettingsShellStore((state) => state.mounted);
  const visible = stack.length > 0;
  const active = stack[stack.length - 1];

  // 设置区是一层覆盖视图，没有路由历史，实体返回键在这里自己处理。
  useEffect(() => {
    if (!visible) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      settingsBack();
      return true;
    });
    return () => subscription.remove();
  }, [visible]);

  const base = useMemo(
    () => getAmbientGradient(theme.mode, theme.accent, bgStyle).base,
    [theme.mode, theme.accent, bgStyle]
  );

  // 一屏都没挂过时（冷启动、还没进过设置）什么都不渲染。
  if (mounted.length === 0) return null;

  return (
    <View
      style={[styles.host, { backgroundColor: base }, visible ? null : styles.hidden]}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      {mounted.map((key) => {
        const Screen = SCREENS[key];
        const isActive = key === active;
        return (
          <View
            key={key}
            style={[styles.layer, isActive ? null : styles.hidden]}
            pointerEvents={isActive ? 'auto' : 'none'}
          >
            <Screen />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 900 },
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  hidden: { display: 'none' },
});