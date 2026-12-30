import { useMemo, useRef, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import type { Cue } from '../../core/captions';
import { SUBTITLE_OVERLAY_MAX_LINES } from '../../core/settings';
import { A11Y_ROLES } from '../../app/a11y/roles';
import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import {
  selectActiveCueIndex,
  selectPrecisionRevealed,
  selectShowTranslation,
} from '../state/selectors';
import { CueTokens } from './CueTokens';
import { useKaraokeClock, usePlayerSelector, usePlayerT } from './hooks';
import { subtitleTextMetrics } from '../../core/subtitleTypography';
import {
  PLAYER_RADIUS,
  PLAYER_SPACING,
  SUBTITLE_BAR_OFFSET_CLEAN,
  SUBTITLE_BAR_OFFSET_CONTROLS,
  SUBTITLE_BOTTOM_CLAMP,
  SUBTITLE_BOTTOM_SAFE,
  SUBTITLE_COLORS,
  createOnVideoTheme,
  subtitleBlockBackground,
  subtitleEdgeShadow,
  subtitleFamily,
} from './theme';
import { PlayerThemeScope, usePlayerTheme } from './themeContext';

export type OverlaySubtitleProps = {
  controller: PlayerController;
  positionAdjusting?: boolean;
  onPositionChange?: (value: number) => void;
};

export function OverlaySubtitle(props: OverlaySubtitleProps) {
  const { controller, positionAdjusting, onPositionChange } = props;
  const baseTheme = usePlayerTheme();
  const theme = useMemo(() => createOnVideoTheme(baseTheme), [baseTheme]);
  const styles = useMemo(() => createStyles(), []);
  usePlayerT();
  const activeIndex = usePlayerSelector(controller, selectActiveCueIndex);
  const settings = usePlayerSelector(controller, (state) => state.settings.subtitle);
  const karaokeHighlight = usePlayerSelector(
    controller,
    (state) => state.settings.karaokeHighlight,
  );
  const vocabularyHighlight = usePlayerSelector(
    controller,
    (state) => state.settings.vocabularyHighlight,
  );
  const showTranslation = usePlayerSelector(controller, selectShowTranslation);
  const revealed = usePlayerSelector(controller, selectPrecisionRevealed);
  const playing = usePlayerSelector(controller, (state) => state.playing);
  const controlsVisible = usePlayerSelector(controller, (state) => state.controlsVisible);
  const windowHeight = usePlayerSelector(controller, (state) => state.window.height);
  const vocabulary = controller.getVocabulary();
  const vocabularyWords = useSyncExternalStore(
    vocabulary.subscribe,
    vocabulary.get,
    vocabulary.get,
  );
  const liveTime = useKaraokeClock(controller, karaokeHighlight, playing);
  const heightRef = useRef(0);
  const landscapePositionRef = useRef(settings.landscapePosition);
  landscapePositionRef.current = settings.landscapePosition;

  const adjusting = positionAdjusting === true;

  // 位置拖动：位移增量在手势回调内计算，仅把目标位置回传 RN；依赖为稳定标量，避免 responder 重建。
  // 回调内调 onPositionChange / ref，走 JS 线程，避免 Worklets 跨线程同步调用崩溃。
  const positionPan = Gesture.Pan()
    .enabled(adjusting)
    .runOnJS(true)
    .onBegin((event) => {
      landscapePositionRef.current = settings.landscapePosition;
      void event;
    })
    .onUpdate((event) => {
      const height = heightRef.current;
      if (height <= 0) return;
      const next = Math.max(
        0,
        Math.min(1, landscapePositionRef.current + event.translationY / height),
      );
      onPositionChange?.(next);
    });

  const window = controller.readWindow();
  const cue: Cue | null = window ? (window.cues[activeIndex - window.startIndex] ?? null) : null;

  // showOnVideo=false：不渲染任何叠在视频上的字幕（逐句稿/精听文本不在此层）。
  if (!settings.showOnVideo) return null;

  if (!cue) return null;
  const mode = settings.mode;
  const showOriginal = mode !== 'translation' && revealed;
  const showTranslated = mode !== 'original' && showTranslation;
  // 横屏字幕行高沿用字体自然行高（锁定公式：landscape 不给显式行高），
  // 译文缩放走 subtitleTextMetrics（landscape：max(13, base-5)）。
  const originalMetrics = subtitleTextMetrics({
    surface: 'landscape',
    line: 'original',
    mode,
    baseSize: settings.landscapeFontSize,
    weight: settings.originalWeight,
  });
  const translationMetrics = subtitleTextMetrics({
    surface: 'landscape',
    line: 'translation',
    mode,
    baseSize: settings.landscapeFontSize,
    weight: settings.translationWeight,
  });
  const originalColor = SUBTITLE_COLORS[settings.originalColor] ?? theme.onVideo.text;
  const translationColor = SUBTITLE_COLORS[settings.translationColor] ?? theme.onVideo.text;
  const top = Math.max(0, Math.min(0.9, settings.landscapePosition));
  const barOffset = controlsVisible ? SUBTITLE_BAR_OFFSET_CONTROLS : SUBTITLE_BAR_OFFSET_CLEAN;
  const bottom = Math.min(
    Math.max(0, windowHeight - SUBTITLE_BOTTOM_CLAMP),
    Math.max(0, (1 - top) * Math.max(0, windowHeight - SUBTITLE_BOTTOM_SAFE)) + barOffset,
  );
  const subtitleLabel = [cue.text, showTranslated && cue.translation ? cue.translation : null]
    .filter(Boolean)
    .join(' · ');
  const edgeShadow = subtitleEdgeShadow(settings.edgeStyle, theme.onVideo.scrimStrong);
  const blockBackground = subtitleBlockBackground(settings.backgroundOpacity, theme.onVideo.glass);

  return (
    <PlayerThemeScope theme={theme}>
      <GestureDetector gesture={positionPan}>
        <View
          pointerEvents={adjusting ? 'auto' : 'box-none'}
          style={[styles.container, { bottom }]}
          onLayout={(event) => {
            heightRef.current = event.nativeEvent.layout.height;
          }}
          accessibilityRole={adjusting ? A11Y_ROLES.adjustable : undefined}
          accessibilityLabel={adjusting ? playerT('landscape.subtitlePosition') : subtitleLabel}
          testID="overlay-subtitle"
        >
          {showOriginal ? (
            <View
              style={[
                styles.lineBlock,
                blockBackground ? { backgroundColor: blockBackground } : null,
              ]}
              testID="overlay-line-block"
            >
              <CueTokens
                cue={cue}
                currentTime={liveTime}
                karaokeHighlight={karaokeHighlight}
                vocabularyHighlight={vocabularyHighlight}
                vocabularyWords={vocabularyWords}
                fontSize={originalMetrics.fontSize}
                color={originalColor}
                fontFamily={subtitleFamily(settings.originalFont)}
                fontWeight={originalMetrics.fontWeight}
                currentTokenColor={theme.colors.primary}
                style={[styles.original, edgeShadow]}
                numberOfLines={SUBTITLE_OVERLAY_MAX_LINES}
                ellipsizeMode="tail"
                maxFontSizeMultiplier={1.3}
              />
            </View>
          ) : null}
          {showTranslated && cue.translation ? (
            <View
              style={[
                styles.lineBlock,
                blockBackground ? { backgroundColor: blockBackground } : null,
              ]}
              testID="overlay-line-block"
            >
              <CueTokens
                cue={{ ...cue, text: cue.translation, tokens: undefined }}
                currentTime={liveTime}
                karaokeHighlight={false}
                vocabularyHighlight={false}
                vocabularyWords={vocabularyWords}
                fontSize={translationMetrics.fontSize}
                color={translationColor}
                fontFamily={subtitleFamily(settings.translationFont)}
                fontWeight={translationMetrics.fontWeight}
                style={[styles.translation, edgeShadow]}
                numberOfLines={SUBTITLE_OVERLAY_MAX_LINES}
                ellipsizeMode="tail"
                maxFontSizeMultiplier={1.3}
              />
            </View>
          ) : null}
        </View>
      </GestureDetector>
    </PlayerThemeScope>
  );
}

const createStyles = () =>
  StyleSheet.create({
    container: {
      position: 'absolute',
      left: PLAYER_SPACING.lg,
      right: PLAYER_SPACING.lg,
      alignItems: 'center',
      gap: PLAYER_SPACING.xxs,
      zIndex: 6,
    },
    lineBlock: {
      alignSelf: 'center',
      maxWidth: '100%',
      borderRadius: PLAYER_RADIUS.control,
      paddingHorizontal: PLAYER_SPACING.xs,
      paddingVertical: 2,
    },
    original: {
      textAlign: 'center',
    },
    translation: {
      textAlign: 'center',
    },
  });
