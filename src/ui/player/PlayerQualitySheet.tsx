/**
 * 当前视频画质面板。
 *
 * 与速度面板同构：动画值、测量、关闭都由页面注入，组件只管选项排版与点击。
 * 画质候选来自页面（依赖当前视频实际可用档位），组件不做任何推断。
 */

import { memo } from 'react';
import { Animated, LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { tr } from '../../core/i18n';
import { QualityPref } from '../../core/playerQuality';
import { styles } from '../playerStyles';
import { Pressable } from '../playerRuntime';
import { useAppTheme } from '../theme';

export type PlayerQualitySheetProps = {
  realFs: boolean;
  bottomInset: number;
  opacity: Animated.Value;
  scale: Animated.Value;
  translateY: Animated.Value;
  onLayout: (event: LayoutChangeEvent) => void;
  options: { value: QualityPref; label: string }[];
  selectedValue: QualityPref;
  onSelect: (value: QualityPref) => void;
  onClose: () => void;
  /** 当前实际画质文案，例如 1080P。 */
  chipLabel: string;
  /** 是否已拿到可用档位列表。 */
  hasAvailableQualities: boolean;
};

function PlayerQualitySheetBase({
  realFs,
  bottomInset,
  opacity,
  scale,
  translateY,
  onLayout,
  options,
  selectedValue,
  onSelect,
  onClose,
  chipLabel,
  hasAvailableQualities,
}: PlayerQualitySheetProps) {
  const theme = useAppTheme();

  return (
    <View style={[styles.rateSheetMask, realFs && styles.rateSheetMaskLandscape]}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.rateSheetBackdrop, { opacity }]}
      />
      <Pressable feedback="none" style={StyleSheet.absoluteFill} onPress={onClose} />
      <Animated.View
        onLayout={onLayout}
        style={[
          styles.rateSheetCard,
          realFs && styles.rateSheetCardLandscape,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            paddingBottom: Math.max(18, bottomInset + 10),
            transform: realFs ? [{ scale }] : [{ translateY }],
          },
        ]}
      >
        <View style={[styles.sheetHandle, { backgroundColor: theme.colors.border }]} />
        <Text style={[styles.rateSheetTitle, { color: theme.colors.text }]}>
          {tr("当前视频画质")}</Text>
        <View style={styles.qualityOptionRow}>
          {options.map((option) => {
            const active = selectedValue === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => onSelect(option.value)}
                tone={active ? 'onColor' : 'surface'}
                style={[
                  styles.qualityPreset,
                  {
                    backgroundColor: theme.colors.surfaceAlt,
                    borderColor: theme.colors.border,
                  },
                  active && {
                    backgroundColor: theme.colors.primary,
                    borderColor: theme.colors.primary,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  allowFontScaling={false}
                  style={{
                    color: active ? theme.colors.onPrimary : theme.colors.textSecondary,
                    fontSize: 12.5,
                    fontWeight: '800',
                  }}
                >
                  {tr(option.label)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.rateValueLabel, { color: theme.colors.textSecondary, fontSize: 12 }]}>
          {hasAvailableQualities
            ? tr("当前播放：{quality}", { quality: chipLabel })
            : tr("当前播放：{quality} · 正在获取可用画质…", { quality: chipLabel })}
        </Text>
        <Text style={[styles.qualityHintText, { color: theme.colors.textTertiary }]}>
          {tr("这里只影响当前视频；自动选择或所有视频固定画质，请到「我的 → 播放设置」设置。视频不支持所选档位时会自动选择最接近的可用画质。")}</Text>
      </Animated.View>
    </View>
  );
}

export const PlayerQualitySheet = memo(PlayerQualitySheetBase);