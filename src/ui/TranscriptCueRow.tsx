import { memo, useMemo } from 'react';
import { Text, View, type TextStyle } from 'react-native';

import { tr } from '@/src/core/i18n';
import { cueWordTokens, tokenKaraokeState } from '@/src/core/srs';
import {
  ensureTranscriptLayout,
  updateTranscriptFallback,
  setTranscriptRowHeight,
  type TranscriptLayoutState,
} from '@/src/core/transcriptLayout';
import type { Cue } from '@/src/core/types';
import { normalizeWord, vocabularyKey } from '@/src/core/vocabulary';
import { PopIcon } from '@/src/ui/PopIcon';
import { CueFade, CueTranslationSkeleton } from '@/src/ui/playerChrome';
import { formatTime } from '@/src/ui/playerHelpers';
import { Pressable } from '@/src/ui/playerRuntime';
import { styles } from '@/src/ui/playerStyles';
import { hasWordTiming, useKaraokeClock } from '@/src/ui/useKaraokeClock';

/**
 * 逐句稿的单行渲染（perf: transcript-row-memo）。
 *
 * 播放页每秒都会拿到一次新的播放时间，滚动时还会不断刷新可见行范围。
 * 旧实现把整行渲染写在 TranscriptList 的 renderItem 闭包里，任何一次父层
 * 重渲染都会重建整行 JSX，VirtualizedList 会把窗口内 20 多行的逐词 Text
 * 全部 reconcile 一遍。这里把行抽成独立 memo 组件，并只传原始值，
 * 让父层的高频重渲染退化成"每行十几次浅比较"。
 */

/** 行内所需的回调。父层用 ref 桥接，保证 memo 后仍能拿到最新闭包。 */
export type TranscriptRowActions = {
  seekFromTranscript: (cue: Cue, index: number) => void;
  toggleCueFavorite: (cue: Cue) => void;
  handleWordLongPress: (cue: Cue, index: number, word: string) => void;
};

type ProgressLike = { current: { current: number; duration: number } };
type NumberRef = { current: number };
type MapRef<T> = { current: Map<number, T> };

export type TranscriptCueRowProps = {
  cue: Cue;
  index: number;
  totalCues: number;
  active: boolean;
  past: boolean;
  visible: boolean;
  saved: boolean;
  playing: boolean;
  showOriginal: boolean;
  showTranslation: boolean;
  translationPlaceholder: boolean;
  karaokeHighlight: boolean;
  vocabularyHighlight: boolean;
  vocabularyWordSet: Set<string>;
  chineseTarget: boolean;
  originalFont: string;
  originalFontSize: number;
  originalLineHeight: number | undefined;
  originalFontWeight: TextStyle['fontWeight'];
  translationFont: string;
  translationFontSize: number;
  translationLineHeight: number | undefined;
  translationFontWeight: TextStyle['fontWeight'];
  originalColor?: string;
  translationColor?: string;
  skeletonColor: string;
  themePrimary: string;
  themePrimarySoft: string;
  themeText: string;
  themeTextSecondary: string;
  themeWarning: string;
  rowActionsRef: { current: TranscriptRowActions };
  progressRef: ProgressLike;
  rateRef: NumberRef;
  lastTimeReportAtRef: NumberRef;
  cueSourceLinesRef: MapRef<number>;
  cueRowRefsRef: MapRef<any>;
  activeCueRef: { current: any };
  activeCueIndexRef: { current: number };
  cueHeightsRef: MapRef<number>;
  cueHeightStatsRef: { current: { sum: number; count: number } };
  transcriptLayoutRef: { current: TranscriptLayoutState };
};

function OriginalTokens({
  cue,
  cueIndex,
  active,
  originalFont,
  originalFontSize,
  originalLineHeight,
  originalFontWeight,
  originalColor,
  karaokeHighlight,
  vocabularyHighlight,
  vocabularyWordSet,
  themePrimary,
  themePrimarySoft,
  themeText,
  themeWarning,
  playing,
  progressRef,
  rateRef,
  lastTimeReportAtRef,
  cueSourceLinesRef,
  rowActionsRef,
}: Pick<
  TranscriptCueRowProps,
  | 'cue'
  | 'active'
  | 'originalFont'
  | 'originalFontSize'
  | 'originalLineHeight'
  | 'originalFontWeight'
  | 'originalColor'
  | 'karaokeHighlight'
  | 'vocabularyHighlight'
  | 'vocabularyWordSet'
  | 'themePrimary'
  | 'themePrimarySoft'
  | 'themeText'
  | 'themeWarning'
  | 'playing'
  | 'progressRef'
  | 'rateRef'
  | 'lastTimeReportAtRef'
  | 'cueSourceLinesRef'
  | 'rowActionsRef'
> & { cueIndex: number }) {
  const cueText = cue.text;
  const cueTokens = cue.tokens;
  const tokens = useMemo(
    () => cueWordTokens({ text: cueText, tokens: cueTokens }),
    [cueText, cueTokens]
  );
  const karaokeEnabled =
    active && Boolean(karaokeHighlight) && hasWordTiming(tokens);
  const liveTime = useKaraokeClock({
    enabled: karaokeEnabled,
    playing,
    current: 0,
    progressRef,
    rateRef,
    lastReportAtRef: lastTimeReportAtRef,
  });
  const states = useMemo(() => {
    if (!karaokeEnabled) return [];
    if (liveTime < cue.start - 0.2 || liveTime > cue.end + 0.6) {
      return [];
    }
    return tokenKaraokeState(tokens, liveTime, false);
  }, [karaokeEnabled, cue.start, cue.end, tokens, liveTime]);
  const hasTimed = states.length > 0;
  const explicitOriginalColor = originalColor;
  const highlightColor = explicitOriginalColor ?? themePrimary;
  const activeUntimedColor =
    explicitOriginalColor ?? (active && !hasTimed ? themePrimary : themeText);
  const inactiveColor = explicitOriginalColor ?? themeText;
  const baseTextStyle = {
    fontSize: originalFontSize,
    lineHeight: originalLineHeight,
    fontFamily: originalFont,
    fontWeight: originalFontWeight,
  };
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
      }}
      onLayout={(event) => {
        const lineHeight = Math.max(1, originalLineHeight || 1);
        const lines = Math.max(
          1,
          Math.round(event.nativeEvent.layout.height / lineHeight)
        );
        cueSourceLinesRef.current.set(cueIndex, lines);
      }}
    >
      {tokens.map((token: any, index: number) => {
        const state = hasTimed ? states[index] : undefined;
        if (!token.isWord) {
          return (
            <Text
              key={`cue-token-${index}`}
              style={[baseTextStyle, { color: hasTimed ? inactiveColor : activeUntimedColor }]}
            >
              {token.text}
            </Text>
          );
        }
        const normalized = normalizeWord(token.text);
        const inVocabulary =
          vocabularyHighlight &&
          Boolean(normalized) &&
          vocabularyWordSet.has(vocabularyKey(normalized));
        return (
          <Text
            key={`cue-token-${index}`}
            suppressHighlighting
            onLongPress={(event) => {
              event?.stopPropagation?.();
              void rowActionsRef.current.handleWordLongPress(
                cue,
                cueIndex,
                token.text
              );
            }}
            style={[
              baseTextStyle,
              {
                color: hasTimed
                  ? state === 'past' || state === 'current'
                    ? highlightColor
                    : inactiveColor
                  : activeUntimedColor,
              },
              state === 'current' && {
                color: highlightColor,
                backgroundColor: themePrimarySoft,
                borderRadius: 5,
                paddingHorizontal: 3,
                overflow: 'hidden' as const,
              },
              inVocabulary && {
                color: themeWarning,
                fontWeight: '800' as const,
                textDecorationLine: 'underline' as const,
              },
            ]}
          >
            {token.text}
          </Text>
        );
      })}
    </View>
  );
}

function TranscriptCueRowInner(props: TranscriptCueRowProps) {
  const {
    cue,
    index,
    totalCues,
    active,
    past,
    visible,
    saved,
    playing,
    showOriginal,
    showTranslation,
    translationPlaceholder,
    chineseTarget,
    translationFont,
    translationFontSize,
    translationLineHeight,
    translationFontWeight,
    translationColor,
    skeletonColor,
    themePrimary,
    themeText,
    themeTextSecondary,
    cueSourceLinesRef,
    cueRowRefsRef,
    activeCueRef,
    activeCueIndexRef,
    cueHeightsRef,
    cueHeightStatsRef,
    transcriptLayoutRef,
    rowActionsRef,
  } = props;

  if (active) activeCueIndexRef.current = index;

  const measuredSourceLines = cueSourceLinesRef.current.get(index);
  const sourceLines =
    measuredSourceLines ??
    Math.min(3, Math.max(1, Math.ceil(cue.text.length / 36)));
  const translationReserveLines = chineseTarget
    ? sourceLines >= 2
      ? 2
      : 1
    : 1;

  return (
    <View
      ref={(node: any) => {
        if (active) activeCueRef.current = node;
        if (node) {
          cueRowRefsRef.current.set(index, node);
        } else {
          cueRowRefsRef.current.delete(index);
          if (active) activeCueRef.current = null;
        }
      }}
      style={{ marginBottom: 1 }}
      onLayout={(event) => {
        const height = event.nativeEvent.layout.height;
        if (height <= 0) return;
        const heights = cueHeightsRef.current;
        const stats = cueHeightStatsRef.current;
        const previous = heights.get(index);
        if (previous === undefined) {
          stats.count += 1;
          stats.sum += height;
        } else if (Math.abs(previous - height) > 0.5) {
          stats.sum += height - previous;
        } else {
          return;
        }
        heights.set(index, height);
        const layout = transcriptLayoutRef.current;
        ensureTranscriptLayout(layout, totalCues);
        setTranscriptRowHeight(layout, index, height);
        updateTranscriptFallback(layout, stats.sum, stats.count);
      }}
    >
      <Pressable
        onPress={() => rowActionsRef.current.seekFromTranscript(cue, index)}
        feedback="ripple"
        radius={0}
        style={styles.cue}
        accessibilityLabel={tr("跳到 {time}", { time: formatTime(cue.start) })}
      >
        <View style={styles.cueHeader}>
          {active ? (
            <>
              <Text style={[styles.cueTime, { color: themeTextSecondary }]}>
                {formatTime(cue.start)}
              </Text>
              <Pressable
                onPress={(event) => {
                  event.stopPropagation();
                  rowActionsRef.current.toggleCueFavorite(cue);
                }}
                hitSlop={8}
                accessibilityLabel={saved ? tr("取消收藏这句") : tr("收藏这句")}
                style={styles.cueHeart}
              >
                <PopIcon
                  active={saved}
                  iconOn="heart"
                  iconOff="heart-outline"
                  size={19}
                  colorOn={themePrimary}
                  colorOff={themeTextSecondary}
                />
              </Pressable>
            </>
          ) : null}
        </View>
        <CueFade active={active} paused={!playing} visible={visible} past={past}>
          {showOriginal ? (
            <OriginalTokens
              cue={cue}
              cueIndex={index}
              active={active}
              originalFont={props.originalFont}
              originalFontSize={props.originalFontSize}
              originalLineHeight={props.originalLineHeight}
              originalFontWeight={props.originalFontWeight}
              originalColor={props.originalColor}
              karaokeHighlight={props.karaokeHighlight}
              vocabularyHighlight={props.vocabularyHighlight}
              vocabularyWordSet={props.vocabularyWordSet}
              themePrimary={themePrimary}
              themePrimarySoft={props.themePrimarySoft}
              themeText={themeText}
              themeWarning={props.themeWarning}
              playing={playing}
              progressRef={props.progressRef}
              rateRef={props.rateRef}
              lastTimeReportAtRef={props.lastTimeReportAtRef}
              cueSourceLinesRef={cueSourceLinesRef}
              rowActionsRef={rowActionsRef}
            />
          ) : null}
          {showTranslation && (cue.translation || translationPlaceholder) ? (
            <View
              style={{
                marginTop: showOriginal ? 10 : 0,
                minHeight: chineseTarget
                  ? (translationLineHeight ?? 0) * translationReserveLines
                  : undefined,
              }}
            >
              {cue.translation ? (
                <Text
                  style={[
                    styles.cueTranslation,
                    {
                      color: translationColor ?? themeTextSecondary,
                      fontSize: translationFontSize,
                      lineHeight: translationLineHeight,
                      fontFamily: translationFont,
                      fontWeight: translationFontWeight,
                    },
                    active &&
                      !translationColor && {
                        color: showOriginal ? themeText : themePrimary,
                      },
                  ]}
                >
                  {cue.translation}
                </Text>
              ) : (
                <CueTranslationSkeleton
                  text={cue.text}
                  color={skeletonColor}
                  height={translationFontSize}
                  lineHeight={translationLineHeight ?? translationFontSize}
                  lines={chineseTarget ? translationReserveLines : 1}
                  marginTop={0}
                  opacity={active ? 1 : past ? 0.85 : 0.7}
                />
              )}
            </View>
          ) : null}
        </CueFade>
      </Pressable>
    </View>
  );
}

/**
 * 逐项比较渲染相关的原始值，忽略每次父层 render 都会新建的回调与样式对象。
 * 这些回调统一从 rowActionsRef 取最新闭包，所以跳过比较不会用到旧状态。
 */
function areRowPropsEqual(
  prev: TranscriptCueRowProps,
  next: TranscriptCueRowProps
): boolean {
  return (
    prev.cue === next.cue &&
    prev.index === next.index &&
    prev.totalCues === next.totalCues &&
    prev.active === next.active &&
    prev.past === next.past &&
    prev.visible === next.visible &&
    prev.saved === next.saved &&
    prev.playing === next.playing &&
    prev.showOriginal === next.showOriginal &&
    prev.showTranslation === next.showTranslation &&
    prev.translationPlaceholder === next.translationPlaceholder &&
    prev.karaokeHighlight === next.karaokeHighlight &&
    prev.vocabularyHighlight === next.vocabularyHighlight &&
    prev.vocabularyWordSet === next.vocabularyWordSet &&
    prev.chineseTarget === next.chineseTarget &&
    prev.originalFont === next.originalFont &&
    prev.originalFontSize === next.originalFontSize &&
    prev.originalLineHeight === next.originalLineHeight &&
    prev.originalFontWeight === next.originalFontWeight &&
    prev.translationFont === next.translationFont &&
    prev.translationFontSize === next.translationFontSize &&
    prev.translationLineHeight === next.translationLineHeight &&
    prev.translationFontWeight === next.translationFontWeight &&
    prev.originalColor === next.originalColor &&
    prev.translationColor === next.translationColor &&
    prev.skeletonColor === next.skeletonColor &&
    prev.themePrimary === next.themePrimary &&
    prev.themePrimarySoft === next.themePrimarySoft &&
    prev.themeText === next.themeText &&
    prev.themeTextSecondary === next.themeTextSecondary &&
    prev.themeWarning === next.themeWarning
  );
}

export const TranscriptCueRow = memo(TranscriptCueRowInner, areRowPropsEqual);