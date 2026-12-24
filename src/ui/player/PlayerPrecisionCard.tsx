/**
 * 精听卡片：一句原文 + 可选译文 + 「轻点显示」提示，未揭开时用等宽遮罩挡住单词。
 *
 * 抽出来后，精听模式的卡片排版与播放器状态彻底分开：所有值（当前句、样式、
 * 播放轮次）都由页面传进来，组件只决定长什么样。遮罩尺寸、行距这些纯几何
 * 计算也一并搬到这里，页面侧不再散落一堆 precisionMask* 变量。
 */

import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import { tr } from '../../core/i18n';
import { formatTime } from '../playerHelpers';
import { RADIUS } from '../../tokens';
import { styles } from '../playerStyles';
import { Pressable, radiusStyle } from '../playerRuntime';
import { useAppTheme } from '../theme';

export type PrecisionTextStyle = {
  fontSize: number;
  lineHeight?: number;
  fontWeight?: '400' | '500' | '600' | '700' | '800' | '900' | 'normal' | 'bold';
};

export type PlayerPrecisionCardProps = {
  /** 当前句；没有字幕时显示占位文案。 */
  text?: string;
  translation?: string;
  /** 是否已揭开原文（轻点卡片切换）。 */
  revealed: boolean;
  translationVisible: boolean;
  onReveal: () => void;
  /** 本句已练时长（秒）。 */
  elapsed: number;
  pass: number;
  repeatCount: number;
  originalStyle: PrecisionTextStyle;
  translationStyle: PrecisionTextStyle;
  originalColor?: string;
  translationColor?: string;
  originalFont?: string;
  translationFont?: string;
  contentOpacity: Animated.Value;
};

function PlayerPrecisionCardBase({
  text,
  translation,
  revealed,
  translationVisible,
  onReveal,
  elapsed,
  pass,
  repeatCount,
  originalStyle,
  translationStyle,
  originalColor,
  translationColor,
  originalFont,
  translationFont,
  contentOpacity,
}: PlayerPrecisionCardProps) {
  const theme = useAppTheme();

  const words = text ? text.split(/\s+/).filter(Boolean) : [];
  const maskHeight = originalStyle.fontSize;
  const maskRadius = 8;
  const maskColumnGap = Math.max(5, Math.round(originalStyle.fontSize * 0.28));
  const lineHeight =
    originalStyle.lineHeight ?? Math.round(originalStyle.fontSize * 1.4);
  const maskRowGap = Math.max(7, lineHeight - maskHeight);

  return (
    <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 2 }}>
      <Pressable
        onPress={onReveal}
        style={{
          flex: 1,
          backgroundColor: theme.colors.card,
          ...radiusStyle(RADIUS.card),
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: theme.colors.border,
          paddingHorizontal: 20,
          paddingTop: 18,
          paddingBottom: 16,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <Ionicons name="time-outline" size={15} color={theme.colors.textSecondary} />
          <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>
            {formatTime(elapsed)}
          </Text>
          <View style={{ flex: 1 }} />
          <View
            style={{
              backgroundColor: theme.colors.primary,
              ...radiusStyle(RADIUS.pill),
              paddingHorizontal: 11,
              paddingVertical: 4,
            }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>
              {tr("精听")}{pass}/{repeatCount}
            </Text>
          </View>
        </View>

        {text ? (
          <View style={{ flex: 1, marginTop: 22 }}>
            <Animated.View style={{ flex: 1, opacity: contentOpacity }}>
              {revealed ? (
                <Text
                  style={{
                    color: originalColor ?? theme.colors.text,
                    fontSize: originalStyle.fontSize,
                    lineHeight: originalStyle.lineHeight,
                    fontFamily: originalFont,
                    fontWeight: originalStyle.fontWeight,
                  }}
                >
                  {text}
                </Text>
              ) : (
                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    columnGap: maskColumnGap,
                    rowGap: maskRowGap,
                  }}
                >
                  {words.map((word, index) => (
                    <View
                      key={`${word}-${index}`}
                      style={{
                        height: maskHeight,
                        minWidth: maskHeight,
                        justifyContent: 'center',
                        borderRadius: maskRadius,
                        backgroundColor: theme.colors.border,
                      }}
                    >
                      <Text
                        accessible={false}
                        importantForAccessibility="no-hide-descendants"
                        numberOfLines={1}
                        style={{
                          opacity: 0,
                          fontSize: originalStyle.fontSize,
                          lineHeight: originalStyle.lineHeight,
                          fontFamily: originalFont,
                          fontWeight: originalStyle.fontWeight,
                        }}
                      >
                        {word}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {translationVisible && translation ? (
                <Text
                  style={{
                    color: translationColor ?? theme.colors.textSecondary,
                    fontSize: translationStyle.fontSize,
                    lineHeight: translationStyle.lineHeight,
                    marginTop: revealed ? 14 : 24,
                    fontFamily: translationFont,
                    fontWeight: translationStyle.fontWeight,
                  }}
                >
                  {translation}
                </Text>
              ) : null}

              {!revealed || !translationVisible ? (
                <Text style={{ color: theme.colors.textTertiary, fontSize: 12, marginTop: 22 }}>
                  {!revealed
                    ? translationVisible
                      ? tr("轻点显示原文")
                      : tr("轻点显示原文和译文")
                    : tr("轻点显示译文")}
                </Text>
              ) : null}
            </Animated.View>
          </View>
        ) : (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <Text style={{ color: theme.colors.textTertiary, fontSize: 14 }}>
              {tr("播放到有字幕的位置后会自动出现。")}</Text>
          </View>
        )}
      </Pressable>
    </View>
  );
}

export const PlayerPrecisionCard = memo(PlayerPrecisionCardBase);