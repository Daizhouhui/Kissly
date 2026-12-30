import MaskedViewNative from '@react-native-masked-view/masked-view';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  FlatList,
  Pressable,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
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
import { subtitleColorInTranscript, subtitleFamily, PLAYER_TOUCH_TARGET } from './theme';
import { createTranscriptListStyles } from './transcript-list.styles';
import { usePlayerStyles } from './themeContext';

// 包内声明沿用旧 React JSX 类型，与 React 19 的类型不兼容，这里按实际 props 做兼容收窄。
type MaskedViewProps = {
  style?: StyleProp<ViewStyle>;
  maskElement: ReactElement;
  children?: ReactNode;
};
const MaskedView = MaskedViewNative as unknown as ComponentType<MaskedViewProps>;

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
  const { theme, styles } = usePlayerStyles(createTranscriptListStyles);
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
              currentTokenColor={theme.colors.ai}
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
// top 跟随定位距列表顶部预留的余量比例：活跃句需越过顶部 16dp alpha 遮罩区，
// 首行保持完整清晰，不被边缘柔化吃掉。
const TOP_VIEW_POSITION = 0.12;
// page 模式定位比例：活跃句离开可视区后翻页，保持既有口径。
const PAGE_VIEW_POSITION = 0.35;
// scrollToIndex 失败、改用估算 offset 兜底时预留的顶部余量（dp）。
const FALLBACK_TOP_MARGIN_DP = 16;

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
  const { theme, styles } = usePlayerStyles(createTranscriptListStyles);
  const { segment, active } = props;
  const rowStyle = active ? props.originalStyle : props.mutedStyle;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[formatTime(segment.start), segment.text, segment.translation]
        .filter(Boolean)
        .join(' · ')}
      accessibilityState={{ selected: active }}
      onPress={() => props.onPress(segment)}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      testID={`transcript-row-${segment.startIndex}`}
    >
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
                color: props.translationStyle.color ?? theme.colors.textSecondary,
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
  const { theme, styles } = usePlayerStyles(createTranscriptListStyles);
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
  const activeSegment = activeRow >= 0 && activeRow < segments.length ? segments[activeRow] : null;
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
      scrollToRow(activeRow, PAGE_VIEW_POSITION);
      return;
    }
    scrollToRow(activeRow, TOP_VIEW_POSITION);
  }, [activeRow, following, segments.length, windowVersion, subtitle.scrollMode, scrollToRow]);
  useEffect(() => {
    if (pinnedRow < 0 || pinnedRow >= segments.length) return;
    scrollToRow(pinnedRow, PAGE_VIEW_POSITION);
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
        offset: Math.max(0, estimate * info.index - FALLBACK_TOP_MARGIN_DP),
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
  // Trancy 形态：当前句=次强调紫 700；非激活句按 S8 口径用主题文字色（未强制灰）。
  // auto 色才走该映射，用户自定义字幕色时保持用户色值。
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
          ? theme.colors.text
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
        {activeSegment ? (
          <Text
            testID="transcript-header-time"
            style={styles.headerTime}
            maxFontSizeMultiplier={1.4}
          >
            {formatTime(activeSegment.start)}
          </Text>
        ) : (
          <View />
        )}
        <View style={styles.headerRight}>
          {following ? (
            <View style={styles.followingChip}>
              <View style={styles.followingDot} />
              <Text style={styles.following} maxFontSizeMultiplier={1.4}>
                {playerT('transcript.following')}
              </Text>
            </View>
          ) : null}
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
      <View style={styles.listWrap}>
        <MaskedView
          style={styles.list}
          maskElement={
            <View style={styles.fadeMask}>
              <LinearGradient style={styles.fadeTop} colors={['transparent', '#000']} />
              <View style={styles.fadeMaskSolid} />
              <LinearGradient style={styles.fadeBottom} colors={['#000', 'transparent']} />
            </View>
          }
        >
          <FlatList
            ref={listRef}
            data={segments}
            testID="transcript-scroll-list"
            style={styles.list}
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
        </MaskedView>
      </View>
      {!following ? (
        <IconButton
          size={PLAYER_TOUCH_TARGET.minimum}
          icon="arrow-up"
          label={playerT('transcript.backToCurrent')}
          onPress={() => controller.act({ kind: 'followTranscript' })}
          color={theme.colors.primary}
          style={styles.followFab}
          testID="transcript-follow"
        />
      ) : null}
    </View>
  );
}
