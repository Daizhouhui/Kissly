import { useMemo, useRef, useSyncExternalStore } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

import type { Cue } from '../../core/captions';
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
  PLAYER_SPACING,
  SUBTITLE_COLORS,
  createOnVideoTheme,
  subtitleFamily,
  type PlayerTheme,
} from './theme';
import { PlayerThemeScope, usePlayerTheme } from './themeContext';

export type OverlaySubtitleProps = {
  controller: PlayerController;
  positionAdjusting?: boolean;
  onPositionChange?: (value: number) => void;
};

export function OverlaySubtitle(props: OverlaySubtitleProps) {
  const { controller } = props;
  const baseTheme = usePlayerTheme();
  const theme = useMemo(() => createOnVideoTheme(baseTheme), [baseTheme]);
  const styles = useMemo(() => createStyles(theme), [theme]);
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

  const window = controller.readWindow();
  const cue: Cue | null = window ? (window.cues[activeIndex - window.startIndex] ?? null) : null;

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => props.positionAdjusting === true,
        onMoveShouldSetPanResponder: () => props.positionAdjusting === true,
        onPanResponderMove: (_event, gesture) => {
          const height = heightRef.current;
          if (height <= 0) return;
          const next = Math.max(0, Math.min(1, settings.landscapePosition + gesture.dy / height));
          props.onPositionChange?.(next);
        },
      }),
    [props, settings.landscapePosition],
  );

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
  const barOffset = controlsVisible ? 184 : 16;
  const bottom = Math.min(
    Math.max(0, windowHeight - 80),
    Math.max(0, (1 - top) * Math.max(0, windowHeight - 60)) + barOffset,
  );
  const subtitleLabel = [cue.text, showTranslated && cue.translation ? cue.translation : null]
    .filter(Boolean)
    .join(' · ');
  const adjusting = props.positionAdjusting === true;

  return (
    <PlayerThemeScope theme={theme}>
      <View
        pointerEvents={adjusting ? 'auto' : 'box-none'}
        style={[styles.container, { bottom }]}
        onLayout={(event) => {
          heightRef.current = event.nativeEvent.layout.height;
        }}
        accessibilityRole={adjusting ? A11Y_ROLES.adjustable : undefined}
        accessibilityLabel={adjusting ? playerT('landscape.subtitlePosition') : subtitleLabel}
        {...responder.panHandlers}
        testID="overlay-subtitle"
      >
        {showOriginal ? (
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
            style={styles.original}
            maxFontSizeMultiplier={1.3}
          />
        ) : null}
        {showTranslated && cue.translation ? (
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
            style={styles.translation}
            maxFontSizeMultiplier={1.3}
          />
        ) : null}
      </View>
    </PlayerThemeScope>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    container: {
      position: 'absolute',
      left: PLAYER_SPACING.lg,
      right: PLAYER_SPACING.lg,
      alignItems: 'center',
      gap: PLAYER_SPACING.xxs,
      zIndex: 6,
    },
    original: {
      textAlign: 'center',
      textShadowColor: theme.onVideo.scrimStrong,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 6,
    },
    translation: {
      textAlign: 'center',
      textShadowColor: theme.onVideo.scrimStrong,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 6,
    },
  });
