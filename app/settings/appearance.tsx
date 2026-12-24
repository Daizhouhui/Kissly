import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAppStore } from '../../src/core/store';
import { LIQUID_GLASS_TAB_BAR_DISABLED, canUseLiquidGlassTabBar } from '../../src/core/tabBarGlass';
import { BackgroundStyle, ThemePreference } from '../../src/core/types';
import { CONTINUOUS_CORNER, RADIUS } from '../../src/tokens';
import { AppPressable } from '../../src/ui/app-pressable';
import { Card, NavHeader, SectionTitle, SettingSwitch } from '../../src/ui/components';
import { useAppTheme } from '../../src/ui/theme';
import { getTheme, THEME_ACCENTS } from '../../src/theme';
import { getAmbientGradient } from '../../src/themePalette';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


const Pressable = AppPressable;

const LIQUID_GLASS_TAB_BAR_AVAILABLE = canUseLiquidGlassTabBar(
  Platform.OS,
  isLiquidGlassAvailable(),
  isGlassEffectAPIAvailable()
);

/** 玻璃底栏当前被全局关闭（切 Tab 闪退），对应开关一并隐藏 */
const SHOW_LIQUID_GLASS_TOGGLE =
  LIQUID_GLASS_TAB_BAR_AVAILABLE && !LIQUID_GLASS_TAB_BAR_DISABLED;

const MODES: Array<{ id: ThemePreference; label: string; icon: any }> = [
  { id: 'system', label: '跟随系统', icon: 'phone-portrait-outline' },
  { id: 'light', label: '浅色', icon: 'sunny-outline' },
  { id: 'dark', label: '深色', icon: 'moon-outline' },
];

const BG_STYLES: Array<{ id: BackgroundStyle; label: string; hint: string }> = [
  { id: 'subtle', label: '更轻柔', hint: '更接近底色' },
  { id: 'soft', label: '柔和', hint: '默认' },
  { id: 'tinted', label: '主题染', hint: '浅主题色' },
];

function ModeChip({
  active,
  label,
  icon,
  onPress,
}: {
  active: boolean;
  label: string;
  icon: any;
  onPress: () => void;
}) {
  const theme = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      tone={active ? 'onColor' : 'surface'}
      style={[
        styles.modeChip,
        {
          backgroundColor: active ? theme.colors.primary : theme.colors.surface,
          borderColor: active ? theme.colors.primary : theme.colors.border,
        },
      ]}
    >
      <Ionicons
        name={icon}
        size={16}
        color={active ? theme.colors.onPrimary : theme.colors.textSecondary}
      />
      <Text
        style={{
          color: active ? theme.colors.onPrimary : theme.colors.text,
          fontSize: 12,
          fontWeight: active ? '800' : '600',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function AppearanceSettingsScreen() {
  useI18n();
  const theme = useAppTheme();
  const settings = useAppStore((state) => state.settings);
  const patchSettings = useAppStore((state) => state.patchSettings);
  const showExplainerCopy = settings.showExplainerCopy === true;

  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
      <NavHeader title={tr("外观与主题")} subtitle={tr("浅色、深色与主题色")} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <SectionTitle title={tr("显示模式")} />
        <View style={styles.modeRow}>
          {MODES.map((mode) => (
            <ModeChip
              key={mode.id}
              active={settings.theme === mode.id}
              label={tr(mode.label)}
              icon={mode.icon}
              onPress={() => patchSettings({ theme: mode.id })}
            />
          ))}
        </View>
        {showExplainerCopy ? (
          <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, lineHeight: 18, marginTop: 8 }}>
            {tr("跟随系统会随手机的浅色/深色设置自动切换；主题设置只保存在本机，不通过 WebDAV 同步。")}</Text>
        ) : null}

        <SectionTitle title={tr("主题色")} />
        <View style={styles.accentGrid}>
          {THEME_ACCENTS.map((accent) => {
            const active = settings.themeAccent === accent.id;
            const preview = getTheme(theme.mode, accent.id, settings.bgStyle);
            return (
              <Pressable
                key={accent.id}
                radius={RADIUS.card}
                onPress={() => patchSettings({ themeAccent: accent.id })}
                style={[
                  styles.accentCard,
                  {
                    backgroundColor: theme.colors.card,
                    borderColor: active ? preview.colors.primary : theme.colors.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.accentDot,
                    { backgroundColor: preview.colors.primary },
                  ]}
                >
                  {active ? <Ionicons name="checkmark" size={16} color={preview.colors.onPrimary} /> : null}
                </View>
                <Text style={{ color: theme.colors.text, fontSize: 13, fontWeight: '700' }}>
                  {tr(accent.label)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <SectionTitle title={tr("背景风格")} />
        <View style={styles.bgStyleRow}>
          {BG_STYLES.map((item) => {
            const active = settings.bgStyle === item.id;
            const preview = getTheme(theme.mode, settings.themeAccent, item.id);
            const ambient = getAmbientGradient(theme.mode, settings.themeAccent, item.id);
            return (
              <Pressable
                key={item.id}
                radius={RADIUS.card}
                onPress={() => patchSettings({ bgStyle: item.id })}
                style={[
                  styles.bgStyleCard,
                  {
                    backgroundColor: theme.colors.card,
                    borderColor: active ? theme.colors.primary : theme.colors.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.bgPreview,
                    {
                      backgroundColor: preview.colors.bg,
                      borderColor: preview.colors.border,
                    },
                  ]}
                >
                  <LinearGradient
                    pointerEvents="none"
                    colors={[ambient.top, ambient.mid, ambient.base]}
                    locations={[0, 0.58, 1]}
                    style={StyleSheet.absoluteFill}
                  />
                  <View
                    style={[
                      styles.bgPreviewSurface,
                      {
                        backgroundColor: preview.colors.card,
                        borderColor: preview.colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.bgPreviewDot,
                        { backgroundColor: preview.colors.primary },
                      ]}
                    />
                    <View
                      style={[
                        styles.bgPreviewBar,
                        { backgroundColor: preview.colors.textTertiary },
                      ]}
                    />
                  </View>
                </View>
                <Text
                  style={{
                    color: active ? theme.colors.primary : theme.colors.text,
                    fontSize: 12.5,
                    fontWeight: '700',
                  }}
                >
                  {tr(item.label)}
                </Text>
                {showExplainerCopy ? (
                    <Text style={{ color: theme.colors.textTertiary, fontSize: 10, marginTop: 1 }}>
                      {tr(item.hint)}
                    </Text>
                  ) : null}
              </Pressable>
            );
          })}
        </View>
        {showExplainerCopy ? (
          <Text
            style={{
              color: theme.colors.textTertiary,
              fontSize: 11.5,
              lineHeight: 18,
              marginTop: 8,
            }}
          >
            {tr("根背景统一承载所有页面：背景风格只影响首页顶部的氛围光强度，向上滑动时氛围光平滑退回纯底色；学习与我的页面保持统一底色。")}</Text>
        ) : null}

        <SectionTitle title={tr("界面显示")} />
        <Card style={{ paddingVertical: 4 }}>
          <ToggleRow
            title={tr("显示冗余说明文案")}
            desc={tr("把一眼能懂或界面已表达的内容再解释一遍")}
            value={settings.showExplainerCopy === true}
            onChange={(value) => patchSettings({ showExplainerCopy: value })}
          />
          <ToggleRow
            title={tr("显示首页订阅昵称")}
            desc={tr("视频首页订阅头像下方显示频道名")}
            value={settings.showChannelNickname === true}
            onChange={(value) => patchSettings({ showChannelNickname: value })}
          />
          <ToggleRow
            title={tr("显示播放页翻译说明")}
            desc={tr("播放页顶部显示“译 · 微软翻译”等来源")}
            value={settings.showTranslationBadge === true}
            onChange={(value) => patchSettings({ showTranslationBadge: value })}
            last={!SHOW_LIQUID_GLASS_TOGGLE}
          />
          {SHOW_LIQUID_GLASS_TOGGLE ? (
            <ToggleRow
              title={tr("液态玻璃底栏")}
              desc={tr("iOS 26 悬浮液态玻璃胶囊，支持横向拖动切换；关闭后使用普通底栏")}
              value={settings.tabBarLiquidGlass !== false}
              onChange={(value) => patchSettings({ tabBarLiquidGlass: value })}
              last
            />
          ) : null}
        </Card>
      </ScrollView>
    </View>
  );
}

function ToggleRow({
  title,
  desc,
  value,
  onChange,
  last,
}: {
  title: string;
  desc: string;
  value: boolean;
  onChange: (value: boolean) => void;
  last?: boolean;
}) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 13,
        gap: 12,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: theme.colors.border,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.colors.text, fontSize: 14, fontWeight: '600' }}>{title}</Text>
        <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, marginTop: 3 }}>{desc}</Text>
      </View>
      <SettingSwitch value={value} onValueChange={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  modeRow: { flexDirection: 'row', gap: 8 },
  modeChip: {
    flex: 1,
    height: 44,
    borderRadius: RADIUS.control,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  accentGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  accentCard: {
    width: '31%',
    minWidth: 92,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: 1,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 5,
  },
  accentDot: {
    width: 30,
    height: 30,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bgStyleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  bgStyleCard: {
    flex: 1,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  bgPreview: {
    width: '100%',
    height: 58,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 7,
    justifyContent: 'flex-end',
    marginBottom: 8,
    overflow: 'hidden',
  },
  bgPreviewSurface: {
    height: 24,
    borderRadius: 7,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  bgPreviewDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  bgPreviewBar: {
    width: '45%',
    height: 5,
    borderRadius: 3,
    opacity: 0.55,
  },
});