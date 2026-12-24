/**
 * 播放速度面板。
 *
 * 抽出来的边界很清楚：动画值（透明/位移/缩放）、测量回调、关闭动作都由页面
 * 通过 props 给，组件只负责「长什么样 + 点了哪档」。所以它既不知道播放器在播
 * 什么，也不碰速率状态本身。
 */

import { memo } from 'react';
import { Animated, LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { tr } from '../../core/i18n';
import { styles } from '../playerStyles';
import { RATE_DOTS, RATE_MAX, RATE_MIN, RATE_PRESETS } from '../playerHelpers';
import { Pressable } from '../playerRuntime';
import { useAppTheme } from '../theme';

export type PlayerRateSheetProps = {
  /** 真·横屏全屏态：面板换成居中缩放，而不是底部上滑。 */
  realFs: boolean;
  bottomInset: number;
  opacity: Animated.Value;
  scale: Animated.Value;
  translateY: Animated.Value;
  onLayout: (event: LayoutChangeEvent) => void;
  /** 当前倍速，用于高亮预设与计算滑块位置。 */
  rate: number;
  rateLabel: string;
  onApplyRate: (value: number) => void;
  onClose: () => void;
  /** 滑轨宽度缓存：拖动时用来把 x 坐标换算成倍速。 */
  trackWidthRef: { current: number };
};

function PlayerRateSheetBase({
  realFs,
  bottomInset,
  opacity,
  scale,
  translateY,
  onLayout,
  rate,
  rateLabel,
  onApplyRate,
  onClose,
  trackWidthRef,
}: PlayerRateSheetProps) {
  const theme = useAppTheme();
  const ratePercent = Math.max(
    0,
    Math.min(100, ((rate - RATE_MIN) / (RATE_MAX - RATE_MIN)) * 100)
  );

  const seekTo = (locationX: number) => {
    const width = trackWidthRef.current;
    if (width <= 0) return;
    onApplyRate(RATE_MIN + (locationX / width) * (RATE_MAX - RATE_MIN));
  };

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
          {tr("调节播放速度")}</Text>
        <View style={styles.ratePresetRow}>
          {RATE_PRESETS.map((preset) => {
            const active = Math.abs(rate - preset) < 0.001;
            return (
              <Pressable
                key={preset}
                onPress={() => onApplyRate(preset)}
                tone={active ? 'onColor' : 'surface'}
                style={[
                  styles.ratePreset,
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
                  style={{
                    color: active ? theme.colors.onPrimary : theme.colors.textSecondary,
                    fontSize: 12.5,
                    fontWeight: '800',
                  }}
                >
                  {preset}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.rateSliderRow}>
          <Text style={[styles.rateEndLabel, { color: theme.colors.textSecondary }]}>0.5x</Text>
          <View
            style={styles.rateSliderTrack}
            onLayout={(event) => {
              trackWidthRef.current = event.nativeEvent.layout.width;
            }}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={(event) => seekTo(event.nativeEvent.locationX)}
            onResponderMove={(event) => seekTo(event.nativeEvent.locationX)}
          >
            <View
              pointerEvents="none"
              style={[styles.rateSliderRail, { backgroundColor: theme.colors.surfaceAlt }]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.rateSliderFill,
                { width: `${ratePercent}%`, backgroundColor: theme.colors.primary },
              ]}
            />
            {RATE_DOTS.map((dot) => (
              <View
                key={dot}
                pointerEvents="none"
                style={[
                  styles.rateSliderDot,
                  {
                    left: `${((dot - RATE_MIN) / (RATE_MAX - RATE_MIN)) * 100}%`,
                    backgroundColor: theme.colors.border,
                  },
                ]}
              />
            ))}
            <View
              pointerEvents="none"
              style={[
                styles.rateSliderThumb,
                { left: `${ratePercent}%`, backgroundColor: theme.colors.primary },
              ]}
            />
          </View>
          <Text style={[styles.rateEndLabel, { color: theme.colors.textSecondary }]}>2x</Text>
        </View>
        <Text style={[styles.rateValueLabel, { color: theme.colors.text }]}>{rateLabel}</Text>
      </Animated.View>
    </View>
  );
}

export const PlayerRateSheet = memo(PlayerRateSheetBase);