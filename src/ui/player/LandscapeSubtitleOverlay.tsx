/**
 * 横屏（真全屏）字幕层。
 *
 * 只负责横屏字幕这一块的排版与动画：位置偏移、背景透明度、原文/译文样式和
 * 译文占位骨架。逐词高亮属于播放器状态，页面把它渲染成节点通过
 * `renderOriginal` 传进来，组件不碰 karaoke / 词库这些业务。
 */

import { memo, type ReactNode } from 'react';
import { Animated, Text, View } from 'react-native';

import type { SubtitleTextMetrics } from '../../core/subtitleTypography';
import { styles } from '../playerStyles';

export type LandscapeSubtitleCue = { text: string; translation?: string };

export type LandscapeSubtitleOverlayProps = {
  cue: LandscapeSubtitleCue;
  /** 字幕整体相对安全区的顶部落点（dp）。 */
  minTop: number;
  translateY: Animated.Value;
  /** 0 = 无底色，>0 时按 alpha 叠一层深色。 */
  backgroundAlpha: number;
  showOriginal: boolean;
  showTranslation: boolean;
  /** 译文还没回来时是否显示占位骨架。 */
  translationPlaceholder: boolean;
  originalStyle: SubtitleTextMetrics;
  translationStyle: SubtitleTextMetrics;
  originalColor: string;
  translationColor: string;
  originalFont?: string;
  translationFont?: string;
  /** 逐词高亮后的原文节点；不传就用纯文本。 */
  renderOriginal?: () => ReactNode;
  /** 字幕盒测高，页面用它算可拖动范围。 */
  onMeasure: (height: number) => void;
};

function LandscapeSubtitleOverlayBase({
  cue,
  minTop,
  translateY,
  backgroundAlpha,
  showOriginal,
  showTranslation,
  translationPlaceholder,
  originalStyle,
  translationStyle,
  originalColor,
  translationColor,
  originalFont,
  translationFont,
  renderOriginal,
  onMeasure,
}: LandscapeSubtitleOverlayProps) {
  return (
    <Animated.View
      style={[
        styles.landSubWrap,
        { top: minTop, transform: [{ translateY }] },
      ]}
      pointerEvents="none"
    >
      <View
        onLayout={(event) => {
          const nextHeight = Math.round(event.nativeEvent.layout.height);
          if (nextHeight <= 0) return;
          onMeasure(nextHeight);
        }}
        style={[
          styles.landSubBox,
          {
            backgroundColor:
              backgroundAlpha > 0 ? `rgba(16,13,24,${backgroundAlpha})` : 'transparent',
          },
        ]}
      >
        {showOriginal ? (
          <Text
            style={[
              styles.landSubOriginal,
              {
                color: originalColor,
                fontSize: originalStyle.fontSize,
                fontFamily: originalFont,
                fontWeight: originalStyle.fontWeight,
              },
            ]}
            numberOfLines={3}
          >
            {renderOriginal ? renderOriginal() : cue.text}
          </Text>
        ) : null}
        {showTranslation && cue.translation ? (
          <Text
            style={[
              styles.landSubTranslation,
              {
                color: translationColor,
                fontSize: translationStyle.fontSize,
                fontFamily: translationFont,
                fontWeight: translationStyle.fontWeight,
              },
            ]}
            numberOfLines={3}
          >
            {cue.translation}
          </Text>
        ) : null}
        {showTranslation && !cue.translation && translationPlaceholder ? (
          <View style={{ marginTop: 8, alignItems: 'center', gap: 5, opacity: 0.5 }}>
            <View
              style={{
                width: Math.min(320, Math.max(80, 60 + cue.text.length * 2.4)),
                height: 10,
                borderRadius: 5,
                backgroundColor: '#FFFFFF',
              }}
            />
            {cue.text.length > 45 ? (
              <View
                style={{
                  width: Math.min(260, Math.max(60, 40 + cue.text.length * 1.6)),
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: '#FFFFFF',
                }}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

export const LandscapeSubtitleOverlay = memo(LandscapeSubtitleOverlayBase);