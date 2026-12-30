import { Ionicons } from '@expo/vector-icons';
import { memo, useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, type TextStyle } from 'react-native';
import type { Cue } from '../../core/captions';
import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import {
  segmentCues,
  segmentIndexForCue,
  segmentSeparator,
  type SentenceSegment,
} from '../state/segmentation';
import { selectActiveCueIndex, selectShowTranslation } from '../state/selectors';
import { subtitleTextMetrics } from '../../core/subtitleTypography';
import { subtitleFontWeight } from '../../core/settings';
import { CueTokens } from './CueTokens';
import { formatTime } from './format';
import { useKaraokeClock, usePlayerSelector, usePlayerT } from './hooks';
import { IconButton, TextButton } from './primitives';
import {
  PLAYER_FONT_SIZE,
  PLAYER_RADIUS,
  PLAYER_SPACING,
  TYPE,
  subtitleColorInTranscript,
  subtitleFamily,
  type PlayerTheme,
} from './theme';
import { usePlayerStyles } from './themeContext';
type RowStyle = {
  fontSize: number;
  lineHeight?: number;
  color?: string;
  fontFamily?: string;
  fontWeight: TextStyle['fontWeight'];
};
function SegmentTokens(props: {
  segment: SentenceSegment;
  currentTime: number;
  karaokeHighlight: boolean;
  vocabularyHighlight: boolean;
  vocabularyWords: ReadonlySet<string>;
  style: RowStyle;
  onWordLongPress?: (word: string, cue: Cue) => void;
}) {
  const { styles } = usePlayerStyles(createStyles);
  const { segment, style } = props;
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      style={[
        styles.original,
        {
          fontSize: style.fontSize,
          lineHeight: style.lineHeight,
          color: style.color,
          fontFamily: style.fontFamily,
          fontWeight: style.fontWeight,
        },
      ]}
    >
      {segment.cues.map((item, index) => {
        const previous = index > 0 ? segment.cues[index - 1].cue.text : '';
        const separator = index > 0 ? segmentSeparator(previous, item.cue.text) : '';
        return (
          <Text key={item.index}>
            {separator ? <Text>{separator}</Text> : null}
            <CueTokens
              cue={item.cue}
              currentTime={props.currentTime}
              karaokeHighlight={props.karaokeHighlight}
              vocabularyHighlight={props.vocabularyHighlight}
              vocabularyWords={props.vocabularyWords}
              fontSize={style.fontSize}
              color={style.color}
              fontFamily={style.fontFamily}
              fontWeight={style.fontWeight}
              onWordLongPress={props.onWordLongPress}
            />
          </Text>
        );
      })}
    </Text>
  );
}
function ActiveSentenceText(props: {
  controller: PlayerController;
  segment: SentenceSegment;
  playing: boolean;
  karaokeHighlight: boolean;
  vocabularyHighlight: boolean;
  vocabularyWords: ReadonlySet<string>;
  style: RowStyle;
  onWordLongPress?: (word: string, cue: Cue) => void;
}) {
  const liveTime = useKaraokeClock(props.controller, props.karaokeHighlight, props.playing);
  return (
    <SegmentTokens
      segment={props.segment}
      currentTime={liveTime}
      karaokeHighlight={props.karaokeHighlight}
      vocabularyHighlight={props.vocabularyHighlight}
      vocabularyWords={props.vocabularyWords}
      style={props.style}
      onWordLongPress={props.onWordLongPress}
    />
  );
}
const TranscriptRow = memo(function TranscriptRow(props: {
  controller: PlayerController;
  segment: SentenceSegment;
  active: boolean;
  playing: boolean;
  showTranslation: boolean;
  karaokeHighlight: boolean;
  vocabularyHighlight: boolean;
  vocabularyWords: ReadonlySet<string>;
  originalStyle: RowStyle;
  mutedStyle: RowStyle;
  translationStyle: RowStyle;
  onPress: (segment: SentenceSegment) => void;
  onWordLongPress?: (word: string, cue: Cue) => void;
}) {
  const { theme, styles } = usePlayerStyles(createStyles);
  const { segment, active } = props;
  const rowStyle = active ? props.originalStyle : props.mutedStyle;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${formatTime(segment.start)} ${segment.text}`}
      accessibilityState={{ selected: active }}
      onPress={() => props.onPress(segment)}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      testID={`transcript-row-${segment.startIndex}`}
    >
      {active ? (
        <Text style={styles.metaTime} maxFontSizeMultiplier={1.4}>
          {formatTime(segment.start)}
        </Text>
      ) : null}
      <View style={styles.rowText}>
        {active ? (
          <ActiveSentenceText
            controller={props.controller}
            segment={segment}
            playing={props.playing}
            karaokeHighlight={props.karaokeHighlight}
            vocabularyHighlight={props.vocabularyHighlight}
            vocabularyWords={props.vocabularyWords}
            style={rowStyle}
            onWordLongPress={props.onWordLongPress}
          />
        ) : (
          <SegmentTokens
            segment={segment}
            currentTime={0}
            karaokeHighlight={false}
            vocabularyHighlight={props.vocabularyHighlight}
            vocabularyWords={props.vocabularyWords}
            style={rowStyle}
            onWordLongPress={props.onWordLongPress}
          />
        )}
        {props.showTranslation && segment.translation ? (
          <Text
            maxFontSizeMultiplier={1.6}
            style={[
              styles.translation,
              {
                fontSize: props.translationStyle.fontSize,
                lineHeight: props.translationStyle.lineHeight,
                color:
                  props.translationStyle.color ??
                  (active ? theme.colors.text : theme.colors.textMuted),
                fontFamily: props.translationStyle.fontFamily,
                fontWeight: props.translationStyle.fontWeight,
              },
            ]}
          >
            {segment.translation}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
});
export function TranscriptList(props: {
  controller: PlayerController;
  onWordLongPress?: (word: string, cue: Cue) => void;
}) {
  const { controller, onWordLongPress } = props;
  const { theme, styles } = usePlayerStyles(createStyles);
  usePlayerT();
  const windowVersion = usePlayerSelector(controller, (state) => state.captionWindowVersion);
  const activeIndex = usePlayerSelector(controller, selectActiveCueIndex);
  const following = usePlayerSelector(controller, (state) => state.followingTranscript);
  const pinnedCueIndex = usePlayerSelector(controller, (state) => state.pinnedCueIndex);
  const showTranslation = usePlayerSelector(controller, selectShowTranslation);
  const cueCount = usePlayerSelector(controller, (state) => state.cueCount);
  const captionsPhase = usePlayerSelector(controller, (state) => state.captions.phase);
  const captionIssue = usePlayerSelector(controller, (state) => state.captionIssue);
  const subtitle = usePlayerSelector(controller, (state) => state.settings.subtitle);
  const karaokeHighlight = usePlayerSelector(
    controller,
    (state) => state.settings.karaokeHighlight,
  );
  const vocabularyHighlight = usePlayerSelector(
    controller,
    (state) => state.settings.vocabularyHighlight,
  );
  const playing = usePlayerSelector(controller, (state) => state.playing);
  const cueFavorite = usePlayerSelector(controller, (state) => state.cueFavorite);
  const hasCue = usePlayerSelector(controller, (state) => state.cueCount > 0);
  const vocabulary = controller.getVocabulary();
  const vocabularyWords = useSyncExternalStore(
    vocabulary.subscribe,
    vocabulary.get,
    vocabulary.get,
  );
  const listRef = useRef<FlatList<SentenceSegment>>(null);
  const userTouchingRef = useRef(false);
  const visibleRangeRef = useRef({ first: 0, last: 0 });
  const pendingScrollRef = useRef<{ index: number; viewPosition: number } | null>(null);
  const scrollRetryRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const window = controller.readWindow();
  const segments = useMemo(
    () => (window ? segmentCues(window, subtitle.sentenceMode) : []),
    [window, subtitle.sentenceMode],
  );
  const activeRow = segmentIndexForCue(segments, activeIndex);
  const pinnedRow = pinnedCueIndex != null ? segmentIndexForCue(segments, pinnedCueIndex) : -1;
  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) clearTimeout(retryTimerRef.current);
    retryTimerRef.current = null;
  }, []);
  const scrollToRow = useCallback(
    (index: number, viewPosition: number) => {
      clearRetryTimer();
      pendingScrollRef.current = { index, viewPosition };
      scrollRetryRef.current = 0;
      listRef.current?.scrollToIndex({ index, animated: true, viewPosition });
    },
    [clearRetryTimer],
  );
  useEffect(() => {
    if (!following || activeRow < 0 || activeRow >= segments.length) return;
    if (subtitle.scrollMode === 'page') {
      const { first, last } = visibleRangeRef.current;
      if (activeRow >= first && activeRow <= last) return;
      scrollToRow(activeRow, 0.35);
      return;
    }
    scrollToRow(activeRow, 0);
  }, [activeRow, following, segments.length, windowVersion, subtitle.scrollMode, scrollToRow]);
  useEffect(() => {
    if (pinnedRow < 0 || pinnedRow >= segments.length) return;
    scrollToRow(pinnedRow, 0.35);
  }, [pinnedRow, segments.length, windowVersion, scrollToRow]);
  useEffect(() => {
    clearRetryTimer();
  }, [windowVersion, clearRetryTimer]);
  const handleScrollToIndexFailed = useCallback(
    (info: { index: number; averageItemLength: number }) => {
      if (scrollRetryRef.current >= 3) return;
      scrollRetryRef.current += 1;
      const viewPosition = pendingScrollRef.current?.viewPosition ?? 0;
      const estimate = info.averageItemLength > 0 ? info.averageItemLength : 110;
      listRef.current?.scrollToOffset({
        offset: Math.max(0, estimate * info.index),
        animated: false,
      });
      clearRetryTimer();
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        listRef.current?.scrollToIndex({ index: info.index, animated: true, viewPosition });
      }, 120 * scrollRetryRef.current);
    },
    [clearRetryTimer],
  );
  useEffect(() => () => clearRetryTimer(), [clearRetryTimer]);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
      const indices = viewableItems
        .map((item) => item.index)
        .filter((index): index is number => typeof index === 'number' && index >= 0);
      if (!indices.length) return;
      visibleRangeRef.current = { first: Math.min(...indices), last: Math.max(...indices) };
    },
  ).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 10 }).current;

  const wordPressAtRef = useRef(0);
  const handlePress = useCallback(
    (segment: SentenceSegment) => {
      if (Date.now() - wordPressAtRef.current < 500) return;
      controller.act({ kind: 'tapCue', index: segment.startIndex, startSec: segment.start });
    },
    [controller],
  );
  const handleWordLongPress = useCallback(
    (word: string, cue: Cue) => {
      wordPressAtRef.current = Date.now();
      onWordLongPress?.(word, cue);
    },
    [onWordLongPress],
  );

  // 字幕字号呈现统一走 subtitleTextMetrics（锁定公式，行高随用户字号缩放）；
  // Trancy 分层（当前句紫 700 / 邻句灰 500）只覆盖颜色与字重，不动字号体系。
  const originalMetrics = useMemo(
    () =>
      subtitleTextMetrics({
        surface: 'portrait',
        line: 'original',
        mode: 'bilingual',
        baseSize: subtitle.fontSize,
        weight: subtitle.originalWeight,
      }),
    [subtitle.fontSize, subtitle.originalWeight],
  );
  const translationMetrics = useMemo(
    () =>
      subtitleTextMetrics({
        surface: 'portrait',
        line: 'translation',
        mode: 'bilingual',
        baseSize: subtitle.fontSize,
        weight: subtitle.translationWeight,
      }),
    [subtitle.fontSize, subtitle.translationWeight],
  );
  const originalStyle: RowStyle = useMemo(
    () => ({
      fontSize: originalMetrics.fontSize,
      lineHeight: originalMetrics.lineHeight,
      color:
        subtitle.originalColor === 'auto'
          ? theme.colors.text
          : subtitleColorInTranscript(subtitle.originalColor, theme.colors),
      fontFamily: subtitleFamily(subtitle.originalFont),
      fontWeight: subtitleFontWeight(subtitle.originalWeight),
    }),
    [
      originalMetrics,
      subtitle.originalColor,
      subtitle.originalFont,
      subtitle.originalWeight,
      theme.colors,
    ],
  );
  // Trancy 形态：当前句=次强调紫 700，邻句=弱化灰。auto 色才走该映射，
  // 用户自定义字幕色时保持用户色值。
  const activeOriginalStyle: RowStyle = useMemo(
    () => ({
      ...originalStyle,
      color:
        subtitle.originalColor === 'auto'
          ? theme.colors.ai
          : subtitleColorInTranscript(subtitle.originalColor, theme.colors),
      fontWeight: '700',
    }),
    [originalStyle, subtitle.originalColor, theme.colors],
  );
  const mutedStyle: RowStyle = useMemo(
    () => ({
      ...originalStyle,
      color:
        subtitle.originalColor === 'auto'
          ? theme.colors.textTertiary
          : subtitleColorInTranscript(subtitle.originalColor, theme.colors),
      fontWeight: '500',
    }),
    [originalStyle, subtitle.originalColor, theme.colors],
  );
  const translationStyle: RowStyle = useMemo(
    () => ({
      fontSize: translationMetrics.fontSize,
      lineHeight: translationMetrics.lineHeight,
      color:
        subtitle.translationColor === 'auto'
          ? undefined
          : subtitleColorInTranscript(subtitle.translationColor, theme.colors),
      fontFamily: subtitleFamily(subtitle.translationFont),
      fontWeight: subtitleFontWeight(subtitle.translationWeight),
    }),
    [
      translationMetrics,
      subtitle.translationColor,
      subtitle.translationFont,
      subtitle.translationWeight,
      theme.colors,
    ],
  );

  if (captionsPhase === 'loading' || captionsPhase === 'idle') {
    return (
      <View style={styles.empty} testID="transcript-loading">
        <Ionicons name="document-text-outline" size={24} color={theme.colors.textMuted} />
        <Text style={styles.emptyText}>{playerT('transcript.loading')}</Text>
      </View>
    );
  }
  if (captionsPhase === 'error' && !segments.length) {
    return (
      <View style={styles.empty} testID="transcript-error">
        <View style={styles.emptyIcon}>
          <Ionicons name="alert-circle-outline" size={24} color={theme.colors.warning} />
        </View>
        <Text style={styles.emptyText}>
          {playerT(captionIssue ? 'transcript.error' : 'captions.noCaption')}
        </Text>
        <TextButton
          label={playerT('transcript.retry')}
          onPress={() => controller.act({ kind: 'retryCaptions' })}
          testID="transcript-retry"
        />
      </View>
    );
  }
  if (!segments.length) {
    return (
      <View style={styles.empty} testID="transcript-empty">
        <Ionicons name="document-text-outline" size={24} color={theme.colors.textMuted} />
        <Text style={styles.emptyText}>
          {playerT(cueCount > 0 ? 'transcript.empty' : 'captions.noCaption')}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container} testID="transcript-list">
      <View style={styles.header}>
        <View style={styles.headerRight}>
          {following ? (
            <View style={styles.followingChip}>
              <View style={styles.followingDot} />
              <Text style={styles.following} maxFontSizeMultiplier={1.4}>
                {playerT('transcript.following')}
              </Text>
            </View>
          ) : (
            <TextButton
              label={playerT('transcript.backToCurrent')}
              onPress={() => controller.act({ kind: 'followTranscript' })}
              testID="transcript-follow"
            />
          )}
          <IconButton
            size={32}
            icon={cueFavorite ? 'bookmark' : 'bookmark-outline'}
            label={playerT('actions.favoriteCue')}
            onPress={() => controller.act({ kind: 'toggleCueFavorite' })}
            active={cueFavorite}
            disabled={!hasCue}
            testID="action-cue-favorite"
          />
        </View>
      </View>
      <FlatList
        ref={listRef}
        data={segments}
        keyExtractor={(segment) => `${segment.startIndex}-${segment.endIndex}`}
        renderItem={({ item, index }) => (
          <TranscriptRow
            controller={controller}
            segment={item}
            active={index === activeRow}
            playing={playing}
            showTranslation={showTranslation}
            karaokeHighlight={karaokeHighlight}
            vocabularyHighlight={vocabularyHighlight}
            vocabularyWords={vocabularyWords}
            originalStyle={activeOriginalStyle}
            mutedStyle={mutedStyle}
            translationStyle={translationStyle}
            onPress={handlePress}
            onWordLongPress={handleWordLongPress}
          />
        )}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        onTouchStart={() => {
          userTouchingRef.current = true;
        }}
        onTouchEnd={() => {
          userTouchingRef.current = false;
        }}
        onTouchCancel={() => {
          userTouchingRef.current = false;
        }}
        onScrollBeginDrag={() => {
          clearRetryTimer();
          if (!following || !userTouchingRef.current) return;
          controller.act({ kind: 'manualScroll' });
        }}
        onScrollToIndexFailed={handleScrollToIndexFailed}
        initialNumToRender={16}
        maxToRenderPerBatch={16}
        windowSize={7}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      />
    </View>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      width: '100%',
      maxWidth: 720,
      alignSelf: 'center',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      paddingHorizontal: PLAYER_SPACING.lg,
      paddingTop: PLAYER_SPACING.sm,
      paddingBottom: PLAYER_SPACING.xs,
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xxs,
    },
    followingChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: PLAYER_SPACING.xs,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: theme.colors.accentSoft,
    },
    followingDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: theme.colors.primary,
    },
    following: {
      color: theme.colors.primary,
      fontSize: PLAYER_FONT_SIZE.caption,
      fontWeight: '700',
    },
    content: {
      paddingHorizontal: PLAYER_SPACING.md,
      paddingBottom: PLAYER_SPACING.xxl,
    },
    row: {
      alignItems: 'stretch',
      paddingVertical: 6,
      borderRadius: PLAYER_RADIUS.control,
    },
    rowPressed: {
      opacity: 0.82,
    },
    metaTime: {
      ...TYPE.caption,
      fontSize: PLAYER_FONT_SIZE.body,
      color: theme.colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    rowText: {
      gap: 4,
    },
    original: {
      color: theme.colors.textSecondary,
    },
    translation: {
      color: theme.colors.textMuted,
    },
    empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: PLAYER_SPACING.sm,
      padding: PLAYER_SPACING.xl,
    },
    emptyIcon: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.amberSoft,
    },
    emptyText: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.body,
      lineHeight: 20,
      textAlign: 'center',
    },
  });
