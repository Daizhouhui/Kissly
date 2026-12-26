import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, type MutableRefObject } from 'react';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  type LayoutChangeEvent,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { tr } from '@/src/core/i18n';
import {
  formatSleepRemaining,
  sleepTimerLabel,
  type SleepTimerPreset,
} from '@/src/core/sleepTimer';
import { useAppStore } from '@/src/core/store';
import type { SubtitleExportFormat, SubtitleExportMode } from '@/src/core/subtitleExport';
import type { Cue } from '@/src/core/types';
import { RADIUS } from '@/src/tokens';
import { FollowReadRecorder } from '@/src/ui/FollowReadRecorder';
import { SentenceAnalysisSkeleton } from '@/src/ui/PlayerSkeletons';
import {
  FONT_SIZE_PROFILES,
  formatTime,
  playerToast,
  type FontSizeTarget,
} from '@/src/ui/playerHelpers';
import { FontSizeSlider, SheetCheck, SheetRow, SwitchPill } from '@/src/ui/playerSheets';
import { Pressable, radiusStyle } from '@/src/ui/playerRuntime';
import { styles } from '@/src/ui/playerStyles';
import { ORIGINAL_FONT_OPTIONS, TRANSLATION_FONT_OPTIONS } from '@/src/ui/subtitleOptions';
import { useAppTheme } from '@/src/ui/theme';
import type { useCueSearch } from '@/src/ui/useCueSearch';
import type { useSubtitleExport } from '@/src/ui/useSubtitleExport';
import { WeightPicker } from '@/src/ui/weight-picker';

import { PlayerMainSettingsPanel } from './PlayerMainSettingsPanel';

/** 「更多设置」弹层里的面板栈，和页面共用一个联合类型。 */
export type PlayerSheetPanel =
  | 'main'
  | 'scroll'
  | 'sentence'
  | 'font'
  | 'fontSize'
  | 'listening'
  | 'listeningOriginal'
  | 'listeningTranslation'
  | 'listeningRepeat'
  | 'listeningInterval'
  | 'analysis'
  | 'search'
  | 'export'
  | 'sleep'
  | 'record'
  | 'settingsMore';

/** 可从弹层里再往下钻的面板（根面板 / 分析页不在此列）。 */
export type PlayerSubSheetPanel = Exclude<
  PlayerSheetPanel,
  'main' | 'listening' | 'analysis' | 'settingsMore'
>;

export type PlayerMoreSettingsSheetProps = {
  /** 弹层位置与动画由页面持有，这里只负责画。 */
  sheetPanel: PlayerSheetPanel;
  sheetParent: 'main' | 'listening';
  setSheetPanel: (panel: PlayerSheetPanel) => void;
  setSheet: (visible: boolean) => void;
  /**
   * 弹层是否处于"打开"状态。常驻挂载后关闭时这一层还在树上，必须把整层手势关掉，
   * 否则全屏 Pressable 会把播放页的点击全吃掉。
   */
  interactive: boolean;
  sheetOpacity: Animated.Value;
  sheetTranslateY: Animated.Value;
  sheetScale: Animated.Value;
  sheetPanelOffset: Animated.Value;
  sheetPanelOpacity: Animated.Value;
  sheetPanelDirectionRef: MutableRefObject<number>;
  sheetShadeHeight: number;
  /** 影块的位移：按旧高度铺满后整体下移（旧高 - 新高），影子上沿就是收拢中的卡底边。 */
  sheetShadeShift: Animated.Value;
  sheetShadeOpacity: Animated.Value;
  handleSheetCardLayout: (event: LayoutChangeEvent) => void;
  realFs: boolean;
  viewSize: { width: number; height: number };
  viewInsets: { top: number; bottom: number; left: number; right: number };

  /** 主面板回传。 */
  openSheetPanel: (panel: PlayerSubSheetPanel, back: 'main' | 'listening') => void;
  handlePanelOpenSubSheet: (id: string) => void;
  onMainPanelAction: (id: string) => void;
  cueCount: number;
  vocabularyCount: number;
  isFavorite: boolean;
  metaAuthor: string;
  videoHasWordTiming: boolean;
  subtitlePosition: number;

  /** 字体与字号面板。 */
  fontTarget: FontSizeTarget;
  activeFontSize: number;
  activeFontProfile: (typeof FONT_SIZE_PROFILES)[FontSizeTarget];
  fontSizeTargetTitle: (target: FontSizeTarget) => string;
  setFontSizeForTarget: (target: FontSizeTarget, next: number) => void;
  listeningFontLabel: string;
  listeningOriginalLabel: string;
  listeningTranslationLabel: string;
  listeningRepeatCount: number;
  listeningRepeatInterval: number;
  listeningOriginalMode: string;
  listeningTranslationMode: string;

  /** 定时关闭。 */
  sleepPreset: SleepTimerPreset | null;
  sleepDeadlineAt: number | null;
  sleepRemainingMs: number;
  startSleepTimer: (preset: SleepTimerPreset) => void;
  cancelSleepTimer: () => void;

  /** 搜索字幕。 */
  cueSearchQuery: string;
  setCueSearchQuery: (query: string) => void;
  cueSearchMatches: ReturnType<typeof useCueSearch>['matches'];
  jumpToSearchMatch: (index: number) => void;

  /** 导出字幕。 */
  exportMode: SubtitleExportMode;
  setExportMode: (mode: SubtitleExportMode) => void;
  exportFormat: SubtitleExportFormat;
  setExportFormat: (format: SubtitleExportFormat) => void;
  exporting: boolean;
  exportCounts: ReturnType<typeof useSubtitleExport>['exportCounts'];
  exportSubtitleFile: () => void;

  /** AI 对话分析。 */
  analysisLoading: boolean;
  analysisText: string;
  analysisError: string;
  analysisCue: Cue | null;
  activeCue: Cue | null;

  /** 跟读录音面板要直接暂停播放器。 */
  mirrorPlaying: (playing: boolean) => void;
  send: (script: string) => void;
};

/**
 * 播放页「更多设置」弹层。
 *
 * 从 `app/player.tsx` 整体搬出来的一层：设置本身（settings / patchSettings）
 * 和主题在这里自己订阅，页面只需要把弹层位置、动画值和各子面板用到的局部状态
 * 传进来。这样播放页后续才有条件把设置订阅收窄到「页面体真正渲染的字段」，
 * 而不是任何开关一动就整棵页面树重新提交。
 */
export function PlayerMoreSettingsSheet(props: PlayerMoreSettingsSheetProps) {
  const {
    sheetPanel,
    sheetParent,
    setSheetPanel,
    setSheet,
    interactive,
    sheetOpacity,
    sheetTranslateY,
    sheetScale,
    sheetPanelOffset,
    sheetPanelOpacity,
    sheetPanelDirectionRef,
    sheetShadeHeight,
    sheetShadeShift,
    sheetShadeOpacity,
    handleSheetCardLayout,
    realFs,
    viewSize,
    viewInsets,
    openSheetPanel,
    handlePanelOpenSubSheet,
    onMainPanelAction,
    cueCount,
    vocabularyCount,
    isFavorite,
    metaAuthor,
    videoHasWordTiming,
    subtitlePosition,
    fontTarget,
    activeFontSize,
    activeFontProfile,
    fontSizeTargetTitle,
    setFontSizeForTarget,
    listeningFontLabel,
    listeningOriginalLabel,
    listeningTranslationLabel,
    listeningRepeatCount,
    listeningRepeatInterval,
    listeningOriginalMode,
    listeningTranslationMode,
    sleepPreset,
    sleepDeadlineAt,
    sleepRemainingMs,
    startSleepTimer,
    cancelSleepTimer,
    cueSearchQuery,
    setCueSearchQuery,
    cueSearchMatches,
    jumpToSearchMatch,
    exportMode,
    setExportMode,
    exportFormat,
    setExportFormat,
    exporting,
    exportCounts,
    exportSubtitleFile,
    analysisLoading,
    analysisText,
    analysisError,
    analysisCue,
    activeCue,
    mirrorPlaying,
    send,
  } = props;

  const settings = useAppStore((state) => state.settings);
  const patchSettings = useAppStore((state) => state.patchSettings);
  const theme = useAppTheme();
  const showExplainerCopy = settings.showExplainerCopy === true;
  const fontSize = settings.subtitle.fontSize ?? 20;
  // 主面板的分批入场只在本轮弹层的第一次出现时播：从子面板返回时主面板会整块重新挂载，
  // 不拦一下就会重铺骨架、重播一次 220ms 上浮，读起来像"又加载了一遍"。
  // 这里用 ref 而不是 state：判定要在渲染期就定下来，晚一帧就会先闪骨架。
  const mainPanelEnteredRef = useRef(false);
  const mainPanelInstant = sheetPanel === 'main' && mainPanelEnteredRef.current;
  if (sheetPanel === 'main') mainPanelEnteredRef.current = true;

  // 常驻挂载之后，关闭不会再连输入框一起卸载：不主动收键盘，搜索字幕的键盘会一直挂着。
  useEffect(() => {
    if (!interactive) Keyboard.dismiss();
  }, [interactive]);

  const landscapeFontSize = settings.subtitle.landscapeFontSize ?? 24;
  const showTranslation = settings.subtitle.mode !== 'original';
  const hideVideo = settings.subtitle.hideVideo;
  const hideTitle = settings.subtitle.hideTitle ?? true;
  const learningLang = settings.learningLang;
  const titles: Record<typeof sheetPanel, string> = {
    main: tr("更多设置"),
    scroll: tr("字幕滚动"),
    sentence: tr("断句模式"),
    font: tr("字体"),
    fontSize: tr("字体大小"),
    listening: tr("精听设置"),
    listeningOriginal: tr("原文"),
    listeningTranslation: tr("翻译"),
    listeningRepeat: tr("每句播放遍数"),
    listeningInterval: tr("每遍间隔"),
    analysis: tr("AI 对话分析"),
    search: tr("搜索字幕"),
    export: tr("导出字幕"),
    sleep: tr("定时关闭"),
    record: tr("跟读录音"),
    settingsMore: tr("字幕与手势"),
  };
  const listeningSheet =
    sheetParent === 'listening' ||
    sheetPanel === 'listening' ||
    sheetPanel === 'listeningOriginal' ||
    sheetPanel === 'listeningTranslation' ||
    sheetPanel === 'listeningRepeat' ||
    sheetPanel === 'listeningInterval' ||
    sheetPanel === 'analysis';
  const centeredSheet = realFs;
  const rootPanel =
    sheetPanel === 'main' ||
    sheetPanel === 'listening' ||
    sheetPanel === 'analysis' ||
    sheetPanel === 'search' ||
    sheetPanel === 'export' ||
    sheetPanel === 'sleep' ||
    sheetPanel === 'record' ||
    sheetPanel === 'settingsMore';
  return (
    <View
      style={[
        styles.sheetMask,
        centeredSheet && { justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 14 },
      ]}
      pointerEvents={interactive ? 'box-none' : 'none'}
      importantForAccessibility={interactive ? 'auto' : 'no-hide-descendants'}
    >
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.sheetBackdrop, { opacity: sheetOpacity }]}
      />
      <Pressable feedback="none" style={StyleSheet.absoluteFill} onPress={() => setSheet(false)} />
      {/* 收拢影只在弹层打开时画：常驻挂载下关闭后可能补一次面板切换，影子画在屏幕
          坐标系上，卡片已经滑出去了，这时把影子亮出来就是底部凭空闪一块卡片色。 */}
      {interactive && !centeredSheet && sheetShadeHeight > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sheetCollapseShade,
            {
              height: sheetShadeHeight,
              backgroundColor: theme.colors.card,
              opacity: sheetShadeOpacity,
              transform: [{ translateY: sheetShadeShift }],
            },
          ]}
        />
      ) : null}
      <Animated.View
        onLayout={handleSheetCardLayout}
        style={[
          styles.sheetCard,
          { backgroundColor: theme.colors.card },
          centeredSheet
            ? {
                alignSelf: 'center',
                width: Math.min(720, Math.round(viewSize.width * 0.66)),
                height: Math.min(640, Math.round(viewSize.height * 0.88)),
                ...radiusStyle(RADIUS.modal),
                paddingTop: 14,
                paddingBottom: Math.max(14, viewInsets.bottom),
                transform: [{ scale: sheetScale }],
              }
            : {
                maxHeight: listeningSheet ? '80%' : '92%',
                // 「更多设置」主面板内容恒超过 92%，把最小高度也钉住：
                // 分批挂载时卡片不会一边往上滑一边边长，顶边也不会往上蹦。
                minHeight: rootPanel && sheetPanel === 'main' ? '92%' : undefined,
                paddingBottom: Math.max(24, viewInsets.bottom),
                transform: [{ translateY: sheetTranslateY }],
              },
        ]}
      >
        <View style={styles.sheetHeader}>
          <Pressable
            onPress={() => {
              if (rootPanel) setSheet(false);
              else {
                sheetPanelDirectionRef.current = -1;
                setSheetPanel(sheetParent);
              }
            }}
            style={[styles.sheetHeaderButton, { backgroundColor: theme.colors.surfaceAlt }]}
          >
            <Ionicons
              name={rootPanel ? 'close' : 'arrow-back'}
              size={20}
              color={theme.colors.text}
            />
          </Pressable>
          <Animated.Text
            style={[
              styles.sheetHeaderTitle,
              { color: theme.colors.text, opacity: sheetPanelOpacity },
            ]}
          >
            {titles[sheetPanel]}
          </Animated.Text>
          <View style={{ width: 40 }} />
        </View>

        <Animated.ScrollView
          style={{
            flexShrink: 1,
            transform: [{ translateX: sheetPanelOffset }],
            opacity: sheetPanelOpacity,
            // 显式给卡片底色：安卓上 ScrollView 首帧若还没画出子视图，
            // 透明背景会漏出窗口底色（深色主题下就是一下黑底）。
            backgroundColor: theme.colors.card,
          }}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 8 }}
          keyboardShouldPersistTaps="handled"
        >
          {sheetPanel === 'main' ? (
            <PlayerMainSettingsPanel
              realFs={realFs}
              instant={mainPanelInstant}
              interfaceLang={settings.interfaceLang}
              settings={settings}
              fontSize={fontSize}
              landscapeFontSize={landscapeFontSize}
              subtitlePosition={subtitlePosition}
              showTranslation={showTranslation}
              hideVideo={hideVideo}
              hideTitle={hideTitle}
              karaokeHasTokens={videoHasWordTiming}
              cueCount={cueCount}
              sleepLabel={
                sleepPreset == null
                  ? tr("关闭")
                  : sleepDeadlineAt != null
                    ? formatSleepRemaining(sleepRemainingMs)
                    : tr("本集结束")
              }
              vocabularyCount={vocabularyCount}
              isFavorite={isFavorite}
              metaAuthor={metaAuthor}
              openSheetPanel={handlePanelOpenSubSheet}
              onAction={onMainPanelAction}
            />
          ) : null}

          {sheetPanel === 'scroll' ? (
            <View style={styles.optionList}>
              {[
                {
                  id: 'top' as const,
                  title: tr("置顶"),
                  desc: tr("当前句始终固定在最上面，边听边看下一句。"),
                },
                {
                  id: 'page' as const,
                  title: tr("翻页"),
                  desc: tr("字幕按顺序往下播放，当前句接近底部时再翻页。"),
                },
              ].map((option) => {
                const active = settings.subtitle.scrollMode === option.id;
                return (
                  <Pressable
                    key={option.id}
                    onPress={() =>
                      patchSettings({
                        subtitle: { ...settings.subtitle, scrollMode: option.id },
                      })
                    }
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceAlt,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.optionTitle, { color: theme.colors.text }]}>
                        {option.title}
                      </Text>
                      {showExplainerCopy ? (
                        <Text style={[styles.optionDesc, { color: theme.colors.textSecondary }]}>
                          {option.desc}
                        </Text>
                      ) : null}
                    </View>
                    {active ? (
                      <SheetCheck size={22} color={theme.colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {sheetPanel === 'sentence' ? (
            <View style={styles.optionList}>
              {[
                {
                  id: 'smart' as const,
                  title: tr("智能断句"),
                  desc: tr("本地分析语法和从句，优先按意思分段；长句再按词数和时长均衡切分，没有标点的自动字幕会结合停顿识别句子。"),
                },
                {
                  id: 'ai' as const,
                  title: tr("AI 断句"),
                  desc: tr("调用已配置的 AI 引擎按语义分段；未配置引擎或请求失败时自动回退智能断句。"),
                },
                {
                  id: 'whole' as const,
                  title: tr("整句"),
                  desc: tr("一张卡就是一个完整句子，能看清整句的结构和语法，翻译也更准确。"),
                },
              ].map((option) => {
                const active = settings.subtitle.sentenceMode === option.id;
                return (
                  <Pressable
                    key={option.id}
                    onPress={() =>
                      patchSettings({
                        subtitle: { ...settings.subtitle, sentenceMode: option.id },
                      })
                    }
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceAlt,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.optionTitle, { color: theme.colors.text }]}>
                        {option.title}
                      </Text>
                      {showExplainerCopy ? (
                        <Text style={[styles.optionDesc, { color: theme.colors.textSecondary }]}>
                          {option.desc}
                        </Text>
                      ) : null}
                    </View>
                    {active ? (
                      <SheetCheck size={22} color={theme.colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {sheetPanel === 'font' ? (
            <View>
              <Text style={[styles.panelSectionLabel, { color: theme.colors.textSecondary }]}>
                {tr("原文 ·")}{learningLang.toUpperCase()}
              </Text>
              {ORIGINAL_FONT_OPTIONS.map((option) => {
                const active = settings.subtitle.originalFont === option.id;
                return (
                  <Pressable
                    key={`source-${option.id}`}
                    onPress={() =>
                      patchSettings({
                        subtitle: { ...settings.subtitle, originalFont: option.id },
                      })
                    }
                    style={[
                      styles.fontOption,
                      { backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceAlt },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '700' }}>
                        {tr(option.label)}
                      </Text>
                      {showExplainerCopy ? (
                        <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 2 }}>
                          {tr(option.description)}
                        </Text>
                      ) : null}
                    </View>
                    {active ? <SheetCheck size={20} color={theme.colors.primary} /> : null}
                  </Pressable>
                );
              })}
              <Text style={[styles.panelSectionLabel, { color: theme.colors.textSecondary }]}>
                {tr("粗细")}</Text>
              <WeightPicker
                value={settings.subtitle.originalWeight}
                onChange={(weight) =>
                  patchSettings({
                    subtitle: { ...settings.subtitle, originalWeight: weight },
                  })
                }
              />

              <Text style={[styles.panelSectionLabel, { color: theme.colors.textSecondary, marginTop: 24 }]}>
                {tr("翻译 · 中文")}</Text>
              {TRANSLATION_FONT_OPTIONS.map((option) => {
                const active = settings.subtitle.translationFont === option.id;
                return (
                  <Pressable
                    key={`translation-${option.id}`}
                    onPress={() =>
                      patchSettings({
                        subtitle: { ...settings.subtitle, translationFont: option.id },
                      })
                    }
                    style={[
                      styles.fontOption,
                      { backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceAlt },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '700' }}>
                        {tr(option.label)}
                      </Text>
                      {showExplainerCopy ? (
                        <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 2 }}>
                          {tr(option.description)}
                        </Text>
                      ) : null}
                    </View>
                    {active ? <SheetCheck size={20} color={theme.colors.primary} /> : null}
                  </Pressable>
                );
              })}
              <Text style={[styles.panelSectionLabel, { color: theme.colors.textSecondary }]}>
                {tr("粗细")}</Text>
              <WeightPicker
                value={settings.subtitle.translationWeight}
                onChange={(weight) =>
                  patchSettings({
                    subtitle: { ...settings.subtitle, translationWeight: weight },
                  })
                }
              />
            </View>
          ) : null}

          {sheetPanel === 'fontSize' ? (
            <View>
              <View style={{ alignItems: 'center', marginBottom: 14 }}>
                <Text style={{ color: theme.colors.text, fontSize: 17, fontWeight: '800' }}>
                  {fontSizeTargetTitle(fontTarget)}
                </Text>
                <Text
                  style={{
                    color: theme.colors.text,
                    fontSize: 26,
                    fontWeight: '800',
                    marginTop: 3,
                  }}
                >
                  {activeFontSize}
                  <Text style={{ color: theme.colors.textTertiary, fontSize: 12 }}> px</Text>
                </Text>
              </View>

              <Text style={[styles.panelSectionLabel, { color: theme.colors.textSecondary }]}>
                {tr("快速选择")}</Text>
              <View style={styles.fontSizePresetRow}>
                {activeFontProfile.presets.map((size) => {
                  const active = activeFontSize === size;
                  return (
                    <Pressable
                      key={size}
                      onPress={() => setFontSizeForTarget(fontTarget, size)}
                      tone={active ? 'onColor' : 'surface'}
                      style={[
                        styles.fontSizePreset,
                        {
                          backgroundColor: active
                            ? theme.colors.primary
                            : theme.colors.surfaceAlt,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.fontSizePresetText,
                          {
                            color: active ? theme.colors.onPrimary : theme.colors.textSecondary,
                            fontWeight: active ? '800' : '600',
                          },
                        ]}
                      >
                        {size}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <FontSizeSlider
                value={activeFontSize}
                min={activeFontProfile.min}
                max={activeFontProfile.max}
                onChange={(next) => setFontSizeForTarget(fontTarget, next)}
              />
              <View style={styles.fontSizeRangeRow}>
                {[activeFontProfile.min, 20, 24, activeFontProfile.max].map((size) => (
                  <Text key={size} style={[styles.fontSizeRangeText, { color: theme.colors.textTertiary }]}>
                    {size}
                  </Text>
                ))}
              </View>
              {showExplainerCopy ? (
                <Text style={[styles.panelHint, { color: theme.colors.textTertiary, marginTop: 10 }]}>
                  {tr("点击或拖动滑块可逐 px 调节；仅影响")}{fontSizeTargetTitle(fontTarget)}{tr("。三项字号统一调整请到「我的 → 字幕样式」。")}</Text>
              ) : null}
            </View>
          ) : null}

          {sheetPanel === 'search' ? (
            <View>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  backgroundColor: theme.colors.surfaceAlt,
                  borderRadius: RADIUS.control,
                  paddingHorizontal: 12,
                  height: 42,
                  marginBottom: 10,
                }}
              >
                <Ionicons name="search" size={17} color={theme.colors.textTertiary} />
                <TextInput
                  value={cueSearchQuery}
                  onChangeText={setCueSearchQuery}
                  placeholder={tr("输入英文单词或中文译文")}
                  placeholderTextColor={theme.colors.textTertiary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={{ flex: 1, color: theme.colors.text, fontSize: 14, paddingVertical: 0 }}
                />
                {cueSearchQuery ? (
                  <Pressable onPress={() => setCueSearchQuery('')} hitSlop={8} feedback="none">
                    <Ionicons name="close-circle" size={17} color={theme.colors.textTertiary} />
                  </Pressable>
                ) : null}
              </View>
              {cueCount === 0 ? (
                <Text style={[styles.panelHint, { color: theme.colors.textSecondary }]}>
                  {tr("当前视频还没有字幕，加载字幕后即可搜索。")}</Text>
              ) : !cueSearchQuery.trim() ? (
                <Text style={[styles.panelHint, { color: theme.colors.textTertiary }]}>
                  {tr("输入关键词，同时匹配字幕原文和译文。")}</Text>
              ) : cueSearchMatches.length === 0 ? (
                <Text style={[styles.panelHint, { color: theme.colors.textTertiary }]}>
                  {tr("没有找到包含「")}{cueSearchQuery.trim()}{tr("」的字幕。")}</Text>
              ) : (
                <>
                  <Text style={[styles.panelHint, { color: theme.colors.textTertiary, marginBottom: 6 }]}>
                    {tr("找到")}{cueSearchMatches.length} {tr("条 · 点击跳转")}</Text>
                  {cueSearchMatches.map((match) => (
                    <Pressable
                      key={`search-${match.index}`}
                      onPress={() => jumpToSearchMatch(match.index)}
                      feedback="ripple"
                      radius={RADIUS.control}
                      style={{
                        paddingVertical: 10,
                        paddingHorizontal: 10,
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: theme.colors.border,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={{ color: theme.colors.primary, fontSize: 11, fontWeight: '800' }}>
                          {formatTime(match.cue.start)}
                        </Text>
                        <Text style={{ color: theme.colors.textTertiary, fontSize: 10.5 }}>
                          {match.field === 'both' ? tr("原文 + 译文") : match.field === 'original' ? tr("原文") : tr("译文")}
                        </Text>
                      </View>
                      <Text style={{ color: theme.colors.text, fontSize: 13.5, lineHeight: 19, marginTop: 3 }} numberOfLines={2}>
                        {match.snippet}
                      </Text>
                      {match.field === 'original' && match.cue.translation ? (
                        <Text style={{ color: theme.colors.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 2 }} numberOfLines={1}>
                          {match.cue.translation}
                        </Text>
                      ) : match.field !== 'original' && match.cue.text && match.cue.text !== match.snippet ? (
                        <Text style={{ color: theme.colors.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 2 }} numberOfLines={1}>
                          {match.cue.text}
                        </Text>
                      ) : null}
                    </Pressable>
                  ))}
                </>
              )}
            </View>
          ) : null}

          {sheetPanel === 'export' ? (
            <View>
              <Text style={{ color: theme.colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 8 }}>
                {tr("导出内容")}</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                {(
                  [
                    ['bilingual', tr("双语")],
                    ['original', tr("原文")],
                    ['translation', tr("译文")],
                  ] as Array<[SubtitleExportMode, string]>
                ).map(([mode, label]) => {
                  const active = exportMode === mode;
                  return (
                    <Pressable
                      key={mode}
                      onPress={() => setExportMode(mode)}
                      style={{
                        flex: 1,
                        height: 38,
                        borderRadius: RADIUS.control,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: active ? theme.colors.primary : theme.colors.surfaceAlt,
                      }}
                    >
                      <Text style={{ color: active ? theme.colors.onPrimary : theme.colors.textSecondary, fontSize: 13, fontWeight: '800' }}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={{ color: theme.colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 8 }}>
                {tr("文件格式")}</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                {(['srt', 'vtt'] as SubtitleExportFormat[]).map((format) => {
                  const active = exportFormat === format;
                  return (
                    <Pressable
                      key={format}
                      onPress={() => setExportFormat(format)}
                      style={{
                        flex: 1,
                        height: 38,
                        borderRadius: RADIUS.control,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: active ? theme.colors.primary : theme.colors.surfaceAlt,
                      }}
                    >
                      <Text style={{ color: active ? theme.colors.onPrimary : theme.colors.textSecondary, fontSize: 13, fontWeight: '800' }}>
                        {format.toUpperCase()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[styles.panelHint, { color: theme.colors.textTertiary }]}>
                {cueCount
                  ? exportMode === 'translation' && exportCounts.missingTranslation > 0
                    ? tr("可导出 {total} 句；另有 {missing} 句尚未翻译，不会包含在译文中。", {
                        total: exportCounts.total,
                        missing: exportCounts.missingTranslation,
                      })
                    : tr("可导出 {total} 句。只导出字幕文本，不包含视频文件。", {
                        total: exportCounts.total,
                      })
                  : tr("当前没有字幕，加载后才能导出。")}
              </Text>
              <Pressable
                onPress={() => {
                  void exportSubtitleFile();
                }}
                disabled={exporting || cueCount === 0}
                style={{
                  marginTop: 14,
                  height: 44,
                  borderRadius: RADIUS.control,
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexDirection: 'row',
                  gap: 7,
                  backgroundColor: theme.colors.primary,
                  opacity: exporting || cueCount === 0 ? 0.55 : 1,
                }}
              >
                {exporting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="share-outline" size={16} color="#FFFFFF" />
                )}
                <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>
                  {exporting ? tr("正在导出…") : tr("导出并分享")}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {sheetPanel === 'sleep' ? (
            <View>
              <Text style={[styles.panelHint, { color: theme.colors.textSecondary, marginBottom: 10 }]}>
                {sleepDeadlineAt != null
                  ? tr("还有 {time} 自动暂停播放", { time: formatSleepRemaining(sleepRemainingMs) })
                  : sleepPreset === 'end-of-video'
                    ? tr("将在本集视频播放结束后自动暂停")
                    : tr("到点后自动暂停播放，适合睡前听播客")}
              </Text>
              {([5, 10, 15, 30, 'end-of-video'] as SleepTimerPreset[]).map((preset) => {
                const active = sleepPreset === preset;
                return (
                  <Pressable
                    key={String(preset)}
                    onPress={() => startSleepTimer(preset)}
                    feedback="ripple"
                    radius={RADIUS.control}
                    style={{
                      height: 46,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 14,
                      borderRadius: RADIUS.control,
                      marginBottom: 8,
                      backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceAlt,
                    }}
                  >
                    <Text style={{ color: active ? theme.colors.primary : theme.colors.text, fontSize: 14, fontWeight: active ? '800' : '600' }}>
                      {sleepTimerLabel(preset)}
                    </Text>
                    {active ? (
                      <Ionicons name="checkmark-circle" size={19} color={theme.colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
              {sleepPreset != null ? (
                <Pressable
                  onPress={cancelSleepTimer}
                  style={{
                    height: 42,
                    borderRadius: RADIUS.control,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: theme.colors.border,
                    marginTop: 4,
                  }}
                >
                  <Text style={{ color: theme.colors.danger, fontSize: 13.5, fontWeight: '800' }}>{tr("取消睡眠定时")}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {sheetPanel === 'record' ? (
            <View>
              <FollowReadRecorder
                onRecordingStart={() => {
                  send('window.__kiss && window.__kiss.pause(); true;');
                  mirrorPlaying(false);
                }}
                onNotice={(message, tone) => {
                  if (tone === 'error') playerToast.error(message);
                  else if (tone === 'success') playerToast.success(message);
                  else playerToast.info(message);
                }}
              />
              <Text style={[styles.panelHint, { color: theme.colors.textTertiary, marginTop: 10 }]}>
                {tr("需要系统麦克风权限；录音仅保存在本机临时目录，不会上传。")}</Text>
            </View>
          ) : null}

          {sheetPanel === 'listening' ? (
            <View>
              <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
                <SheetRow
                  icon="play-forward-outline"
                  title={tr("自动播放下一句")}
                  subtitle={tr("精听时播完自动进入下一句")}
                  right={
                    <SwitchPill
                      value={settings.subtitle.autoNext}
                      onPress={() =>
                        patchSettings({
                          subtitle: {
                            ...settings.subtitle,
                            autoNext: !settings.subtitle.autoNext,
                          },
                        })
                      }
                    />
                  }
                />
                <SheetRow
                  icon="eye-off-outline"
                  title={tr("隐藏视频")}
                  right={
                    <SwitchPill
                      value={hideVideo}
                      onPress={() =>
                        patchSettings({
                          subtitle: { ...settings.subtitle, hideVideo: !hideVideo },
                        })
                      }
                    />
                  }
                />
              </View>
              <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
                <SheetRow
                  icon="document-text-outline"
                  title={tr("原文")}
                  value={listeningOriginalLabel}
                  onPress={() => openSheetPanel('listeningOriginal', 'listening')}
                />
                <SheetRow
                  icon="language-outline"
                  title={tr("翻译")}
                  value={listeningTranslationLabel}
                  onPress={() => openSheetPanel('listeningTranslation', 'listening')}
                />
                <SheetRow
                  icon="text-outline"
                  title={tr("字体大小")}
                  subtitle={tr("仅精听画面")}
                  value={listeningFontLabel}
                  onPress={() => openSheetPanel('fontSize', 'listening')}
                />
              </View>
              <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
                <SheetRow
                  icon="repeat-outline"
                  title={tr("每句播放遍数")}
                  value={`${listeningRepeatCount}`}
                  onPress={() => openSheetPanel('listeningRepeat', 'listening')}
                />
                <SheetRow
                  icon="hourglass-outline"
                  title={tr("每遍间隔")}
                  value={listeningRepeatInterval === 0 ? tr("不停顿") : tr("{seconds} 秒", { seconds: listeningRepeatInterval })}
                  onPress={() => openSheetPanel('listeningInterval', 'listening')}
                />
              </View>
              {showExplainerCopy ? (
                <Text style={[styles.panelHint, { color: theme.colors.textTertiary }]}>
                  {tr("精听模式会按这里的遍数和间隔重复当前句；最后一遍结束后按原文与翻译设置显示内容。")}</Text>
              ) : null}
            </View>
          ) : null}

          {sheetPanel === 'listeningOriginal' ? (
            <View style={styles.optionList}>
              {[
                {
                  id: 'always' as const,
                  title: tr("一开始就显示"),
                  desc: tr("进入精听和每句开始时，原文直接可见。"),
                },
                {
                  id: 'after' as const,
                  title: tr("听完自动显示"),
                  desc: tr("每句按设置的遍数播放完后，自动显示原文。"),
                },
                {
                  id: 'tap' as const,
                  title: tr("听完轻点显示"),
                  desc: tr("播放结束后仍保持遮挡，轻点卡片才显示原文。"),
                },
              ].map((option) => {
                const active = listeningOriginalMode === option.id;
                return (
                  <Pressable
                    key={option.id}
                    onPress={() =>
                      patchSettings({
                        subtitle: {
                          ...settings.subtitle,
                          listeningOriginalMode: option.id,
                        },
                      })
                    }
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceAlt,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.optionTitle, { color: theme.colors.text }]}>
                        {option.title}
                      </Text>
                      {showExplainerCopy ? (
                        <Text style={[styles.optionDesc, { color: theme.colors.textSecondary }]}>
                          {option.desc}
                        </Text>
                      ) : null}
                    </View>
                    {active ? (
                      <SheetCheck size={22} color={theme.colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {sheetPanel === 'listeningTranslation' ? (
            <View style={styles.optionList}>
              {[
                {
                  id: 'always' as const,
                  title: tr("始终显示"),
                  desc: tr("进入精听和每句开始时默认显示译文。"),
                },
                {
                  id: 'together' as const,
                  title: tr("和原文一起"),
                  desc: tr("原文出现时同步显示译文。"),
                },
                {
                  id: 'tap' as const,
                  title: tr("轻点显示"),
                  desc: tr("默认隐藏译文，轻点卡片时显示。"),
                },
              ].map((option) => {
                const active = listeningTranslationMode === option.id;
                return (
                  <Pressable
                    key={option.id}
                    onPress={() =>
                      patchSettings({
                        subtitle: {
                          ...settings.subtitle,
                          listeningTranslationMode: option.id,
                        },
                      })
                    }
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceAlt,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.optionTitle, { color: theme.colors.text }]}>
                        {option.title}
                      </Text>
                      {showExplainerCopy ? (
                        <Text style={[styles.optionDesc, { color: theme.colors.textSecondary }]}>
                          {option.desc}
                        </Text>
                      ) : null}
                    </View>
                    {active ? (
                      <SheetCheck size={22} color={theme.colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {sheetPanel === 'listeningRepeat' ? (
            <View style={styles.optionList}>
              {[1, 2, 3].map((count) => {
                const active = listeningRepeatCount === count;
                return (
                  <Pressable
                    key={count}
                    onPress={() =>
                      patchSettings({
                        subtitle: { ...settings.subtitle, repeatCount: count },
                      })
                    }
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceAlt,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.optionTitle,
                        { color: theme.colors.text, flex: 1 },
                      ]}
                    >
                      {count}
                    </Text>
                    {active ? (
                      <SheetCheck size={22} color={theme.colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
              {showExplainerCopy ? (
                <Text style={[styles.panelHint, { color: theme.colors.textTertiary }]}>
                  {tr("当前句会按这个遍数重复播放，播放完最后一遍后再显示原文。")}</Text>
              ) : null}
            </View>
          ) : null}

          {sheetPanel === 'listeningInterval' ? (
            <View style={styles.optionList}>
              {[0, 1, 2, 3].map((seconds) => {
                const active = listeningRepeatInterval === seconds;
                return (
                  <Pressable
                    key={seconds}
                    onPress={() =>
                      patchSettings({
                        subtitle: { ...settings.subtitle, repeatInterval: seconds },
                      })
                    }
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceAlt,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.optionTitle,
                        { color: theme.colors.text, flex: 1 },
                      ]}
                    >
                      {seconds === 0 ? tr("不停顿") : tr("{seconds} 秒", { seconds })}
                    </Text>
                    {active ? (
                      <SheetCheck size={22} color={theme.colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
              {showExplainerCopy ? (
                <Text style={[styles.panelHint, { color: theme.colors.textTertiary }]}>
                  {tr("每一遍播放结束后，等待这个时间再开始下一遍。")}</Text>
              ) : null}
            </View>
          ) : null}

          {sheetPanel === 'analysis' ? (
            <View style={{ paddingHorizontal: 4 }}>
              <View
                style={[
                  styles.sheetGroup,
                  { backgroundColor: theme.colors.surfaceAlt, padding: 16 },
                ]}
              >
                <Text style={{ color: theme.colors.textTertiary, fontSize: 11, fontWeight: '700' }}>
                  {tr("原文")}</Text>
                <Text
                  style={{
                    color: theme.colors.text,
                    fontSize: 18,
                    lineHeight: 26,
                    fontWeight: '700',
                    marginTop: 6,
                  }}
                >
                  {analysisCue?.text ?? activeCue?.text ?? ''}
                </Text>
                {analysisCue?.translation || activeCue?.translation ? (
                  <Text
                    style={{
                      color: theme.colors.textSecondary,
                      fontSize: 14,
                      lineHeight: 21,
                      marginTop: 10,
                    }}
                  >
                    {analysisCue?.translation ?? activeCue?.translation}
                  </Text>
                ) : null}
              </View>

              {analysisLoading ? <SentenceAnalysisSkeleton /> : null}

              {analysisError ? (
                <View
                  style={[
                    styles.sheetGroup,
                    { backgroundColor: theme.colors.surfaceAlt, padding: 16, marginTop: 12 },
                  ]}
                >
                  <Text style={{ color: '#C24141', fontSize: 13, lineHeight: 20 }}>
                    {analysisError}
                  </Text>
                  {showExplainerCopy ? (
                    <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 8 }}>
                      {tr("请检查 AI 接口的 API Key、模型名和网络后重试。")}</Text>
                  ) : null}
                </View>
              ) : null}

              {!analysisLoading && !analysisError && analysisText ? (
                <View style={{ marginTop: 16 }}>
                  <Text
                    style={{
                      color: theme.colors.text,
                      fontSize: 13,
                      fontWeight: '800',
                      marginBottom: 8,
                    }}
                  >
                    {tr("整句解析")}</Text>
                  <Text
                    style={{
                      color: theme.colors.textSecondary,
                      fontSize: 14,
                      lineHeight: 22,
                    }}
                  >
                    {analysisText}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </Animated.ScrollView>
      </Animated.View>
    </View>
  );
}

