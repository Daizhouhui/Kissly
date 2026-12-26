import { Ionicons } from '@expo/vector-icons';
import { useCallback, useMemo, useRef } from 'react';
import { FlatList, Text, View } from 'react-native';

import type { Cue } from '@/src/core/types';
import { useAppStore } from '@/src/core/store';
import { tr } from '@/src/core/i18n';
import { LoadTimeoutNotice } from '@/src/ui/LoadTimeoutNotice';
import { TranscriptSkeleton } from '@/src/ui/playerChrome';
import { sentenceFavoriteId } from '@/src/ui/playerHelpers';
import { Pressable } from '@/src/ui/playerRuntime';
import { styles } from '@/src/ui/playerStyles';
import {
  TranscriptCueRow,
  type TranscriptRowActions,
} from '@/src/ui/TranscriptCueRow';

type TranscriptListProps = Record<string, any>;

/** 稳定引用：FlatList 的 style 每次新建对象会让 PureComponent 白等一次 diff。 */
const LIST_STYLE = { flex: 1 };

/**
 * 逐句稿列表壳（perf: transcript-row-memo）。
 *
 * 行渲染已经拆到 `TranscriptCueRow`（独立 memo），这里只负责把父层的
 * props 展开成每行的原始值。父层每秒一次的时间推进、滚动时的可见范围刷新
 * 都会重新执行 renderItem，但行组件按值浅比较后会跳过重渲染。
 *
 * `test-player-transcript-windowing.mjs` 依赖本文件里的 FlatList 窗口参数，
 * 改动窗口策略时必须同步更新该测试的断言。
 */
export function TranscriptList(props: TranscriptListProps) {
  const {
    cues,
    activeIndex,
    activeCueIndexRef,
    visibleCueRange,
    transcriptTranslationStyle,
    transcriptTranslationLineHeight,
    settings,
    cueSourceLinesRef,
    sentenceFavorites,
    videoId,
    activeCueRef,
    cueRowRefsRef,
    cueHeightsRef,
    cueHeightStatsRef,
    playing,
    showOriginal,
    transcriptOriginalStyle,
    originalFont,
    vocabularyWordSet,
    subtitleOriginalColor,
    subtitleTranslationColor,
    theme,
    translationPlaceholder,
    skeletonColor,
    showTranslation,
    translationFont,
    scrollRef,
    getTranscriptItemLayout,
    fontSize,
    subtitleMode,
    transcriptOffsetRef,
    transcriptBounceClampRef,
    pendingScrollRef,
    followingTranscriptRef,
    setFollowingTranscript,
    maybeResumeTranscriptFollow,
    transcriptContentHeightRef,
    transcriptInitializedRef,
    scrollTranscriptToActive,
    transcriptViewportRef,
    onTranscriptViewableItemsChanged,
    transcriptViewabilityConfig,
    captionLoading,
    captionIssue,
    retryCaptions,
    followingTranscript,
    activeCue,
    resumeTranscriptFollow,
    progressRef,
    rateRef,
    lastTimeReportAtRef,
    rowActionsRef,
    transcriptLayoutRef,
    TRANSCRIPT_CONTENT_PADDING_TOP,
  } = props;

  // 播放页每秒都会因为播放时间重渲染。renderItem 一旦每秒换引用，
  // VirtualizedList 会认为每个 cell 都变了，25 行逐句稿被反复重建；
  // 这里把 renderItem 固定成稳定引用并从 ref 读最新 props，
  // 只有 data / extraData 真正变化时 cell 才会刷新。
  const rowCtxRef = useRef<TranscriptListProps>(props);
  rowCtxRef.current = props;
  const actionsRef = rowActionsRef as { current: TranscriptRowActions };

  // 「逐词高亮 / 生词高亮」由逐句稿自己订阅：这两个开关只影响行内着色，
  // 让播放页页面体为它们整棵重提交没有意义（S3 后半段）。
  // 值放进 ref 供稳定的 renderItem 读取，extraData 负责通知 cell 刷新。
  const karaokeHighlight = useAppStore((state) => state.settings.karaokeHighlight);
  const vocabularyHighlight = useAppStore(
    (state) => state.settings.vocabularyHighlight
  );
  const highlightRef = useRef({ karaokeHighlight, vocabularyHighlight });
  highlightRef.current = { karaokeHighlight, vocabularyHighlight };

  const renderItem = useCallback(({ item, index }: { item: Cue; index: number }) => {
    const p = rowCtxRef.current;
    const active = index === p.activeIndex;
    const past = index < p.activeIndex;
    const visible =
      index >= p.visibleCueRange.first && index <= p.visibleCueRange.last;
    const saved = active
      ? p.sentenceFavorites.some(
          (fav: any) => fav.id === sentenceFavoriteId(p.videoId, item.start)
        )
      : false;
    const chineseTarget = Boolean(p.settings.targetLang?.startsWith('zh'));
    const translationLineHeight =
      p.transcriptTranslationLineHeight ?? p.transcriptTranslationStyle.lineHeight;
    return (
      <TranscriptCueRow
        cue={item}
        index={index}
        totalCues={p.cues.length}
        active={active}
        past={past}
        visible={visible}
        saved={saved}
        playing={p.playing}
        showOriginal={p.showOriginal}
        showTranslation={p.showTranslation}
        translationPlaceholder={Boolean(p.translationPlaceholder)}
        karaokeHighlight={Boolean(highlightRef.current.karaokeHighlight)}
        vocabularyHighlight={Boolean(highlightRef.current.vocabularyHighlight)}
        vocabularyWordSet={p.vocabularyWordSet}
        chineseTarget={chineseTarget}
        originalFont={p.originalFont}
        originalFontSize={p.transcriptOriginalStyle.fontSize}
        originalLineHeight={p.transcriptOriginalStyle.lineHeight}
        originalFontWeight={p.transcriptOriginalStyle.fontWeight}
        translationFont={p.translationFont}
        translationFontSize={p.transcriptTranslationStyle.fontSize}
        translationLineHeight={translationLineHeight}
        translationFontWeight={p.transcriptTranslationStyle.fontWeight}
        originalColor={p.subtitleOriginalColor}
        translationColor={p.subtitleTranslationColor}
        skeletonColor={p.skeletonColor}
        themePrimary={p.theme.colors.primary}
        themePrimarySoft={p.theme.colors.primarySoft}
        themeText={p.theme.colors.text}
        themeTextSecondary={p.theme.colors.textSecondary}
        themeWarning={p.theme.colors.warning}
        rowActionsRef={actionsRef}
        progressRef={p.progressRef}
        rateRef={p.rateRef}
        lastTimeReportAtRef={p.lastTimeReportAtRef}
        cueSourceLinesRef={p.cueSourceLinesRef}
        cueRowRefsRef={p.cueRowRefsRef}
        activeCueRef={p.activeCueRef}
        activeCueIndexRef={p.activeCueIndexRef}
        cueHeightsRef={p.cueHeightsRef}
        cueHeightStatsRef={p.cueHeightStatsRef}
        transcriptLayoutRef={p.transcriptLayoutRef}
      />
    );
  }, []);

  const contentContainerStyle = useMemo(
    () => ({
      paddingTop: TRANSCRIPT_CONTENT_PADDING_TOP,
      paddingBottom: 240,
      flexGrow: cues.length === 0 ? 1 : 0,
    }),
    [TRANSCRIPT_CONTENT_PADDING_TOP, cues.length]
  );

  // FlatList 内部是 PureComponent：只有 props 引用全都不变，它才会整块跳过。
  // 下面这几个内联对象/箭头必须钉成稳定引用，否则设置项一改（哪怕跟逐句稿无关），
  // 列表都会把每个 cell 重新 diff 一遍——实测占掉连点卡顿的一半。
  const keyExtractor = useCallback(
    (cue: Cue, index: number) => `${cue.start}-${index}`,
    []
  );
  const handleScroll = useCallback((event: any) => {
    const p = rowCtxRef.current;
    const contentOffset = event.nativeEvent.contentOffset.y;
    p.transcriptOffsetRef.current = Math.max(0, contentOffset);
    if (contentOffset < -0.5 && !p.transcriptBounceClampRef.current) {
      p.transcriptBounceClampRef.current = true;
      p.scrollRef.current?.scrollToOffset({ offset: 0, animated: false });
      setTimeout(() => {
        p.transcriptBounceClampRef.current = false;
      }, 120);
    }
  }, []);
  const handleScrollBeginDrag = useCallback(() => {
    const p = rowCtxRef.current;
    p.pendingScrollRef.current = null;
    p.followingTranscriptRef.current = false;
    p.setFollowingTranscript(false);
  }, []);
  const handleMomentumScrollEnd = useCallback(() => {
    rowCtxRef.current.maybeResumeTranscriptFollow();
  }, []);
  const handleContentSizeChange = useCallback((_: number, height: number) => {
    const p = rowCtxRef.current;
    p.transcriptContentHeightRef.current = height;
    if (!p.followingTranscriptRef.current || p.transcriptInitializedRef.current) return;
    requestAnimationFrame(() => p.scrollTranscriptToActive(false));
  }, []);
  const handleListLayout = useCallback((event: any) => {
    const p = rowCtxRef.current;
    p.transcriptViewportRef.current = event.nativeEvent.layout.height;
    if (!p.followingTranscriptRef.current) return;
    requestAnimationFrame(() => p.scrollTranscriptToActive(false));
  }, []);
  const listEmptyComponent = useMemo(
    () =>
      captionLoading && !captionIssue ? (
        <TranscriptSkeleton
          originalHeight={transcriptOriginalStyle.fontSize}
          translationHeight={transcriptTranslationStyle.fontSize}
          color={skeletonColor}
        />
      ) : undefined,
    [
      captionLoading,
      captionIssue,
      transcriptOriginalStyle.fontSize,
      transcriptTranslationStyle.fontSize,
      skeletonColor,
    ]
  );

  return (
    <View style={styles.transcriptWrap}>
      <FlatList
        ref={scrollRef}
        style={LIST_STYLE}
        data={cues}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        // Keep the viewable range out of extraData: it is derived from this
        // list itself, so feeding it back made VirtualizedList reset its
        // viewability cache on every callback and loop during font changes.
        // 逐词/生词高亮必须在这里，否则 props 全都相等时列表会跳过重渲染，
        // 打开这两个开关要等下一次其它变化才生效。
        extraData={`${activeIndex}|${playing}|${fontSize}|${subtitleMode}|${settings.subtitle.originalWeight}|${settings.subtitle.translationWeight}|${settings.subtitle.originalColor}|${settings.subtitle.translationColor}|${settings.targetLang}|${karaokeHighlight}|${vocabularyHighlight}`}
        getItemLayout={getTranscriptItemLayout}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        updateCellsBatchingPeriod={40}
        windowSize={5}
        removeClippedSubviews={false}
        contentContainerStyle={contentContainerStyle}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        bounces={false}
        overScrollMode="never"
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={handleScrollBeginDrag}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        onContentSizeChange={handleContentSizeChange}
        onLayout={handleListLayout}
        onViewableItemsChanged={onTranscriptViewableItemsChanged}
        viewabilityConfig={transcriptViewabilityConfig}
        ListEmptyComponent={listEmptyComponent}
      />
      {captionIssue ? (
        <View style={styles.captionIssueOverlay} pointerEvents="box-none">
          <LoadTimeoutNotice
            variant="inline"
            title={captionIssue.title}
            message={captionIssue.message}
            onRetry={retryCaptions}
          />
        </View>
      ) : null}
      {!followingTranscript && activeCue ? (
        <Pressable
          onPress={resumeTranscriptFollow}
          style={[
            styles.followCurrentButton,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
            },
          ]}
          accessibilityLabel={tr("回到当前播放句")}
        >
          <Ionicons name="locate-outline" size={15} color={theme.colors.primary} />
          <Text style={[styles.followCurrentText, { color: theme.colors.primary }]}>
            {tr("回到当前")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}