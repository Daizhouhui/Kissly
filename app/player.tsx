import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as NavigationBar from 'expo-navigation-bar';
import * as Speech from 'expo-speech';
import { StatusBar, setStatusBarHidden } from 'expo-status-bar';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { openSettings } from '../src/ui/settings-shell-nav';
import { ReactNode, forwardRef, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  Easing,
  FlatList,
  Image,
  PanResponder,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  type HostInstance,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, WebViewMessageEvent } from 'react-native-webview';

import { getSettings, SENTENCE_FAVORITE_LIMIT, useAppStore } from '@/src/core/store';
import { normalizeLandscapePosition } from '@/src/core/settingsNormalize';
import { resolveSubtitleTextColor } from '@/src/core/subtitleTemplates';
import { resolveRequestTimeoutMs } from '@/src/core/requestTimeout';
import { activeOpenAiProfile } from '@/src/core/translate/openaiProfiles';
import { playerBridgeScript } from '@/src/core/playerWebScript';
import {
  isFullscreenLayoutActive,
  shouldFinishFullscreenExit,
  type StageRect,
} from '@/src/core/playerFullscreen';
import { findCueIndexAt } from '@/src/core/cueIndex';
import {
  createTranscriptLayout,
  transcriptItemLayout,
} from '@/src/core/transcriptLayout';
import { resolveSpeechOptions } from '@/src/core/speechOptions';
import {
  captionErrorKind,
  hidesTranslationPlaceholder,
  isCaptionBusy,
  makeCaptionStatus,
  type CaptionStatusCode,
  type CaptionStatusState,
} from '@/src/core/captionStatus';
import { getSecret } from '@/src/core/secrets';
import {
  AiConfig,
  aiAnalyzeSentence,
  deepseekConfig,
  openaiConfig,
  openrouterConfig,
  siliconflowConfig,
} from '@/src/core/translate/ai';
import { getActiveOpenAiKey } from '@/src/core/translate/credentials';
import { providerDisplayName } from '@/src/core/translate';
import { confirmPaidFallback } from '@/src/ui/paid-fallback';
import { consumeProviderFallbackNotice } from '@/src/core/translate/engineHealth';
import { normalizeWord, vocabularyKey } from '@/src/core/vocabulary';
import {
  buildVocabularyWordSet,
  cueHasVocabularyWord,
  cueWordTokens,
  shouldRenderRichOverlay,
  tokenKaraokeState,
} from '@/src/core/srs';
import type {
  SubtitleExportFormat,
  SubtitleExportMode,
} from '@/src/core/subtitleExport';
import {
  formatSleepRemaining,
  shouldPauseForEndOfVideo,
  sleepTimerLabel,
  type SleepTimerPreset,
} from '@/src/core/sleepTimer';
import { WordLookupSheet } from '@/src/ui/WordLookupSheet';
import { FollowReadRecorder } from '@/src/ui/FollowReadRecorder';
import {
  createSubtitleSession,
  type SubtitleTranslationSession,
} from '@/src/core/translate/session';
import { removeKeysByPrefix } from '@/src/core/storage';
import {
  availableQualityOptions,
  isQualityPref,
  loadQualityPref,
  normalizeAvailableLevels,
  prefFromYouTubeLevel,
  qualityLabelForActual,
  type QualityPref,
} from '@/src/core/playerQuality';
import { CaptionTrack, Cue, SubtitleMode } from '@/src/core/types';
import { parseStartAt } from '@/src/core/watchProgress';
import {
  captionQualityScore,
  fetchCaptionCues,
  getVideoMeta,
  pickCaptionTracks,
} from '@/src/core/youtube/innertube';
import { pickPreferredAudioTrack } from '@/src/core/youtube/audioTrackSelection';
import {
  clearCachedCaptions,
  loadCachedCaptions,
  saveCachedCaptions,
} from '@/src/core/youtube/captionCache';
import {
  applyTimeBridgeMessage,
  nextStableQuality,
  parseCaptionPayloadCues,
  parsePlayerBridgeMessage,
} from '@/src/core/playerBridge';
import {
  loadCachedVideoInfo,
  saveVideoInfo,
} from '@/src/core/youtube/videoInfoCache';
import {
  getAiSegmentationPlan,
  type AiSegmentationPlan,
} from '@/src/core/translate/aiSegmentation';
import {
  fontFamilyFor,
  sentenceCues,
  sentenceCuesWithAiPlan,
} from '@/src/ui/subtitleStyle';
import { subtitleTextMetrics } from '@/src/ui/subtitleTypography';
import {
  ORIGINAL_FONT_OPTIONS,
  TRANSLATION_FONT_OPTIONS,
  subtitleFontLabel,
} from '@/src/ui/subtitleOptions';
import { precisionPlaybackRange } from '@/src/ui/precisionRange';
import { WeightPicker } from '@/src/ui/weight-picker';
import { appAlert as Alert } from '@/src/ui/app-alert';
import { toast } from '@/src/ui/app-toast';
import { AppPressable, AppPressableProps } from '@/src/ui/app-pressable';
import { RipplePressable } from '@/src/ui/ripple-pressable';
import { CollapseIcon, LoopIcon, SpeedIcon } from '@/src/ui/player-icons';
import { CONTINUOUS_CORNER, RADIUS } from '@/src/tokens';
import { styles } from '@/src/ui/playerStyles';
import {
  CueFade,
  CueTranslationSkeleton,
  PlayPauseIcon,
  TranscriptSkeleton,
} from '@/src/ui/playerChrome';
import {
  FontSizeSlider,
  SheetCheck,
  SheetRow,
  SwitchPill,
} from '@/src/ui/playerSheets';
import {
  CAPTION_LOAD_TIMEOUT_MS,
  FONT_SIZE_PROFILES,
  LOAD_TIMEOUT_MS,
  PLAYER_TOAST_OFFSET,
  RATE_DOTS,
  RATE_MAX,
  RATE_MIN,
  RATE_PRESETS,
  SUBTITLE_MODE_OPTIONS,
  captionIssueCopy,
  captionStatusToast,
  formatTime,
  isNetworkLikeError,
  playerToast,
  sentenceFavoriteId,
  sentenceModeLabel,
  subtitleModeOption,
  videoIssueCopy,
  type FontSizeTarget,
  type LoadIssueCopy,
  type SubtitleModeOption,
} from '@/src/ui/playerHelpers';
import { useAppTheme } from '@/src/ui/theme';
import { usePlayerBuffering } from '@/src/ui/usePlayerBuffering';
import { PlayerGestureLayer } from '@/src/ui/PlayerGestureLayer';
import { usePlayerControls } from '@/src/ui/usePlayerControls';
import { useCueSearch } from '@/src/ui/useCueSearch';
import { hasWordTiming, useKaraokeClock } from '@/src/ui/useKaraokeClock';
import { useWordLookup } from '@/src/ui/useWordLookup';
import { usePlayerSleepTimer } from '@/src/ui/usePlayerSleepTimer';
import { useSubtitleExport } from '@/src/ui/useSubtitleExport';
import { useSheetPanelTransition } from '@/src/ui/useSheetPanelTransition';
import {
  AnyWebView,
  CONTROLS_HIDE_DELAY_MS,
  PLAYER_GUTTER,
  PLAYER_VIDEO_RADIUS,
  Pressable,
  SEEK_CONFIRM_TIMEOUT_MS,
  SEEK_GRAB_RADIUS,
  TRANSCRIPT_CONTENT_PADDING_TOP,
  WATCH_ALLOWED_HOSTS,
  WATCH_ORIGIN_WHITELIST,
  WATCH_UA,
  allowedWatchHost,
  radiusStyle,
} from '@/src/ui/playerRuntime';
import { usePopoverTransition } from '@/src/ui/use-popover-transition';
import { SHEET_TRANSITIONS, useSheetTransition, useSwitchKnob } from '@/src/ui/motion';
import { PopIcon } from '@/src/ui/PopIcon';
import {
  PlayerHeaderMetaSkeleton,
  SentenceAnalysisSkeleton,
} from '@/src/ui/PlayerSkeletons';
import { LoadTimeoutNotice } from '@/src/ui/LoadTimeoutNotice';
import { VideoStage } from '@/src/ui/VideoStage';
import { LandscapeSubtitlePositionControl } from '@/src/ui/LandscapeSubtitlePositionControl';
import type { TranscriptRowActions } from '@/src/ui/TranscriptCueRow';
import { TranscriptList } from '@/src/ui/TranscriptList';
import {
  diagnoseLoadFailure,
  type LoadFailureKind,
} from '@/src/core/networkDiagnose';
import { tr } from '../src/core/i18n';
import { useI18n } from '../src/ui/use-i18n';

/** 实际画质连续保持这么久，画质角标才更新，避免瞬时切档导致文字来回跳。 */
const QUALITY_CHIP_HOLD_MS = 700;

type SeekRailControlHandle = {
  cancelDrag: () => void;
  clearPreview: () => void;
};

const PlayerProgressRail = memo(function PlayerProgressRail(props: {
  variant: 'portrait' | 'landscape';
  showTimeRow?: boolean;
  current: number;
  duration: number;
  bufferedStart: number;
  bufferedEnd: number;
  pointerEventsNone: boolean;
  railBorderColor: string;
  primaryColor: string;
  timeTextColor: string;
  controlRef: { current: SeekRailControlHandle | null };
  onSeekingChange: (next: boolean) => void;
  onCommitSeek: (value: number) => void;
  onKeepControlsVisible: () => void;
}) {
  const {
    variant,
    showTimeRow = true,
    current,
    duration,
    bufferedStart,
    bufferedEnd,
    pointerEventsNone,
    railBorderColor,
    primaryColor,
    timeTextColor,
    controlRef,
    onSeekingChange,
    onCommitSeek,
    onKeepControlsVisible,
  } = props;
  const isLandscape = variant === 'landscape';
  // 逐像素 touchmove 只更新本组件内部 preview state，不再触发外层 PlayerScreen 重渲染。
  const [preview, setPreview] = useState<number | null>(null);
  const [seekingLocal, setSeekingLocal] = useState(false);
  const [progressWidth, setProgressWidth] = useState(0);
  const previewRef = useRef<number | null>(null);
  const seekDragRef = useRef<{
    mode: 'relative' | 'absolute';
    startPageX: number;
    startValue: number;
    trackLeft: number;
    width: number;
    duration: number;
  } | null>(null);
  const seekGrow = useRef(new Animated.Value(0)).current;
  const lastKeepAliveAtRef = useRef(0);

  useEffect(() => {
    Animated.timing(seekGrow, {
      toValue: seekingLocal ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [seekingLocal, seekGrow]);

  useEffect(
    () => () => {
      seekDragRef.current = null;
      seekGrow.stopAnimation();
    },
    [seekGrow]
  );

  const clearPreview = useCallback(() => {
    previewRef.current = null;
    setPreview(null);
  }, []);

  const cancelDrag = useCallback(() => {
    if (!seekDragRef.current && previewRef.current == null) return;
    seekDragRef.current = null;
    previewRef.current = null;
    setPreview(null);
    setSeekingLocal(false);
    onSeekingChange(false);
  }, [onSeekingChange]);

  useEffect(() => {
    const handle: SeekRailControlHandle = { cancelDrag, clearPreview };
    controlRef.current = handle;
    return () => {
      if (controlRef.current === handle) controlRef.current = null;
    };
  }, [cancelDrag, clearPreview, controlRef]);

  const setSeekPreviewValue = (value: number, limit = duration) => {
    const max = Math.max(0, limit || 0);
    const next = Math.round(Math.max(0, Math.min(max, value)) * 10) / 10;
    previewRef.current = next;
    setPreview(next);
  };

  const beginSeekDrag = (locationX: number, pageX: number) => {
    if (!duration || progressWidth <= 0) return;
    const playhead = Math.max(0, Math.min(duration, current));
    const thumbX = (playhead / duration) * progressWidth;
    // 保持就近抓取圆钮的相对拖动逻辑不变，点轨道空白处仍为点按定位。
    const nearThumb = Math.abs(locationX - thumbX) <= SEEK_GRAB_RADIUS;
    const touchValue =
      (Math.max(0, Math.min(progressWidth, locationX)) / progressWidth) * duration;
    const startValue = nearThumb ? playhead : touchValue;
    seekDragRef.current = {
      mode: nearThumb ? 'relative' : 'absolute',
      startPageX: pageX,
      startValue,
      trackLeft: pageX - locationX,
      width: progressWidth,
      duration,
    };
    setSeekPreviewValue(startValue, duration);
  };

  const moveSeekDrag = (pageX: number) => {
    const drag = seekDragRef.current;
    if (!drag || drag.width <= 0) return;
    const value =
      drag.mode === 'relative'
        ? drag.startValue +
          ((pageX - drag.startPageX) / drag.width) * drag.duration
        : ((pageX - drag.trackLeft) / drag.width) * drag.duration;
    setSeekPreviewValue(value, drag.duration);
  };

  const commitLocalPreviewSeek = () => {
    if (!seekDragRef.current) return;
    const value = previewRef.current;
    seekDragRef.current = null;
    if (value == null) return;
    const target = Math.max(0, Math.min(duration || value, value));
    // 松手后本地预览先停在目标位置，由父层 pendingSeekRef 确认/超时后再 clearPreview。
    previewRef.current = target;
    setPreview(target);
    onCommitSeek(target);
  };

  const bufferStartRatio = duration
    ? Math.max(0, Math.min(1, bufferedStart / duration))
    : 0;
  const bufferEndRatio = duration
    ? Math.max(0, Math.min(1, bufferedEnd / duration))
    : 0;
  const bufferLeft = bufferStartRatio * progressWidth;
  const bufferWidth = Math.max(0, (bufferEndRatio - bufferStartRatio) * progressWidth);
  const progressRailScaleY = seekGrow.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 7 / 3],
  });
  const landProgressRailScaleY = seekGrow.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 2],
  });
  const progressThumbScale = seekGrow.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.7],
  });
  const shownTime = preview ?? current;

  if (isLandscape) {
    return (
      <View
        style={[
          styles.landProgressPill,
          { backgroundColor: 'rgba(18,15,23,0.55)' },
        ]}
      >
        <Text style={styles.landTime}>{formatTime(shownTime)}</Text>
        <View
          pointerEvents={pointerEventsNone ? 'none' : 'auto'}
          style={styles.landProgressTouch}
          hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
          onLayout={(event) => {
            if (seekDragRef.current) return;
            setProgressWidth(event.nativeEvent.layout.width);
          }}
          onStartShouldSetResponderCapture={() => true}
          onMoveShouldSetResponderCapture={() => true}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={(event) => {
            lastKeepAliveAtRef.current = Date.now();
            onKeepControlsVisible();
            setSeekingLocal(true);
            onSeekingChange(true);
            beginSeekDrag(event.nativeEvent.locationX, event.nativeEvent.pageX);
          }}
          onResponderMove={(event) => {
            // 拖动期间仅每 2s 保活一次控制栏，避免每次 move 都 bump controlsActivity 重刷父层。
            const now = Date.now();
            if (now - lastKeepAliveAtRef.current >= 2000) {
              lastKeepAliveAtRef.current = now;
              onKeepControlsVisible();
            }
            moveSeekDrag(event.nativeEvent.pageX);
          }}
          onResponderRelease={() => {
            onKeepControlsVisible();
            commitLocalPreviewSeek();
            setSeekingLocal(false);
            onSeekingChange(false);
          }}
          onResponderTerminate={() => {
            onKeepControlsVisible();
            commitLocalPreviewSeek();
            setSeekingLocal(false);
            onSeekingChange(false);
          }}
          onResponderTerminationRequest={() => false}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              styles.landProgressRail,
              {
                height: 4,
                transform: [{ scaleY: landProgressRailScaleY }],
              },
            ]}
          >
            <View
              style={[
                styles.landProgressBuffer,
                {
                  left: bufferLeft,
                  width: bufferWidth,
                },
              ]}
            />
            <View
              style={[
                styles.landProgressFill,
                {
                  width: duration
                    ? Math.max(
                        0,
                        Math.min(
                          progressWidth,
                          (shownTime / duration) * progressWidth
                        )
                      )
                    : 0,
                },
              ]}
            />
          </Animated.View>
          {seekingLocal ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.landProgressThumb,
                {
                  backgroundColor: primaryColor,
                  transform: [{ scale: progressThumbScale }],
                  left: duration
                    ? Math.max(
                        0,
                        Math.min(
                          progressWidth,
                          (shownTime / duration) * progressWidth
                        )
                      )
                    : 0,
                },
              ]}
            />
          ) : null}
        </View>
        <Text style={styles.landTime}>{formatTime(duration)}</Text>
      </View>
    );
  }

  return (
    <>
      <View
        style={styles.progressTouch}
        hitSlop={{ top: 13, bottom: 13, left: 12, right: 12 }}
        pointerEvents={pointerEventsNone ? 'none' : 'auto'}
        onLayout={(event) => {
          if (seekDragRef.current) return;
          setProgressWidth(event.nativeEvent.layout.width);
        }}
        onStartShouldSetResponderCapture={() => true}
        onMoveShouldSetResponderCapture={() => true}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(event) => {
          setSeekingLocal(true);
          onSeekingChange(true);
          beginSeekDrag(event.nativeEvent.locationX, event.nativeEvent.pageX);
        }}
        onResponderMove={(event) => {
          moveSeekDrag(event.nativeEvent.pageX);
        }}
        onResponderRelease={() => {
          commitLocalPreviewSeek();
          setSeekingLocal(false);
          onSeekingChange(false);
        }}
        onResponderTerminate={() => {
          commitLocalPreviewSeek();
          setSeekingLocal(false);
          onSeekingChange(false);
        }}
        onResponderTerminationRequest={() => false}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.progressRail,
            {
              backgroundColor: railBorderColor,
              height: 3,
              transform: [{ scaleY: progressRailScaleY }],
            },
          ]}
        >
          <View
            style={[
              styles.progressBuffer,
              {
                left: bufferLeft,
                width: bufferWidth,
              },
            ]}
          />
          <View
            style={[
              styles.progressFill,
              {
                backgroundColor: primaryColor,
                width: duration
                  ? Math.max(
                      0,
                      Math.min(
                        progressWidth,
                        (shownTime / duration) * progressWidth
                      )
                    )
                  : 0,
              },
            ]}
          />
        </Animated.View>
        {seekingLocal ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.progressThumb,
              {
                backgroundColor: primaryColor,
                transform: [{ scale: progressThumbScale }],
                left: duration
                  ? Math.max(
                      0,
                      Math.min(
                        progressWidth,
                        (shownTime / duration) * progressWidth
                      )
                    )
                  : 0,
              },
            ]}
          />
        ) : null}
      </View>
      {showTimeRow ? (
        <View style={styles.timeRow}>
          <Text style={[styles.timeText, { color: timeTextColor }]}>
            {formatTime(shownTime)}
          </Text>
          <Text style={[styles.timeText, { color: timeTextColor }]}>
            {formatTime(duration)}
          </Text>
        </View>
      ) : null}
    </>
  );
});

const PlayerMainSettingsPanel = memo(function PlayerMainSettingsPanel(props: {
  realFs: boolean;
  interfaceLang: string;
  settings: ReturnType<typeof useAppStore.getState>['settings'];
  fontSize: number;
  landscapeFontSize: number;
  subtitlePosition: number;
  showTranslation: boolean;
  hideVideo: boolean;
  hideTitle: boolean;
  karaokeHasTokens: boolean;
  cueCount: number;
  sleepLabel: string;
  vocabularyCount: number;
  isFavorite: boolean;
  metaAuthor: string;
  openSheetPanel: (panel: any, back?: any) => void;
  onAction: (id: string) => void;
}) {
  const {
    realFs,
    interfaceLang,
    settings,
    fontSize,
    landscapeFontSize,
    subtitlePosition,
    showTranslation,
    hideVideo,
    hideTitle,
    karaokeHasTokens,
    cueCount,
    sleepLabel,
    vocabularyCount,
    isFavorite,
    metaAuthor,
    openSheetPanel,
    onAction,
  } = props;
  const showExplainerCopy = settings.showExplainerCopy === true;
  // interfaceLang 作为 memo 浅比较键：切换界面语言时强制刷新面板内的 tr() 文案。
  void interfaceLang;
  const theme = useAppTheme();
  const patchSettings = useAppStore((state) => state.patchSettings);

  if (realFs) {
    return (
    <>
      <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
        <SheetRow
          icon="color-wand-outline"
          title={tr("翻译引擎")}
          value={providerDisplayName(settings.provider)}
          onPress={() => onAction('openTranslationSettings')}
        />
      </View>

      <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
        <SheetRow
          icon="cut-outline"
          title={tr("断句模式")}
          value={sentenceModeLabel(settings.subtitle.sentenceMode)}
          onPress={() => openSheetPanel('sentence', 'main')}
        />
        <SheetRow
          icon="text-outline"
          title={tr("字体大小")}
          subtitle={tr("仅横屏全屏字幕")}
          value={`${landscapeFontSize}px`}
          onPress={() => openSheetPanel('fontSize', 'main')}
        />
        <SheetRow
          icon="swap-vertical-outline"
          title={tr("横屏字幕位置")}
          value={`${Math.round(subtitlePosition * 100)}%`}
          onPress={() => onAction('adjustLandSubPosition')}
        />
      </View>

      <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
        <SheetRow
          icon="sunny-outline"
          title={tr("播放时屏幕常亮")}
          subtitle={tr("播放页不会自动变暗或锁屏")}
          right={
            <SwitchPill
              value={settings.keepAwake}
              onPress={() => patchSettings({ keepAwake: !settings.keepAwake })}
            />
          }
        />
      </View>

      <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
        <SheetRow
          icon="share-social-outline"
          title={tr("分享视频")}
          onPress={() => onAction('shareVideo')}
        />
        <SheetRow
          icon="bookmark-outline"
          title={isFavorite ? tr("取消收藏") : tr("收藏视频")}
          hideChevron
          right={
            <Ionicons
              name={isFavorite ? 'bookmark' : 'bookmark-outline'}
              size={19}
              color={theme.colors.textSecondary}
            />
          }
          onPress={() => onAction('saveFavorite')}
        />
      </View>
    </>
    );
  }
  return (
    <>
      <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
        <SheetRow
          icon="language-outline"
          title={tr("显示翻译")}
          right={<SwitchPill value={showTranslation} onPress={() => onAction('toggleTranslation')} />}
        />
        <SheetRow
          icon="color-wand-outline"
          title={tr("翻译引擎")}
          value={providerDisplayName(settings.provider)}
          onPress={() => onAction('openTranslationSettings')}
        />
      </View>

      <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
        <SheetRow
          icon="text-outline"
          title={tr("逐词高亮")}
          subtitle={
            karaokeHasTokens
              ? tr("按词级时间轴着色当前词")
              : tr("无词级时间时整句高亮")
          }
          keepSubtitle
          right={
            <SwitchPill
              value={settings.karaokeHighlight}
              onPress={() =>
                patchSettings({
                  karaokeHighlight: !settings.karaokeHighlight,
                })
              }
            />
          }
        />
        <SheetRow
          icon="book-outline"
          title={tr("生词高亮")}
          subtitle={tr("字幕里标注已收藏的单词")}
          keepSubtitle
          right={
            <SwitchPill
              value={settings.vocabularyHighlight}
              onPress={() =>
                patchSettings({
                  vocabularyHighlight: !settings.vocabularyHighlight,
                })
              }
            />
          }
        />
        <SheetRow
          icon="flash-outline"
          title={tr("播放手势")}
          subtitle={tr("长按 2 倍速 · 双击两侧 ±10 秒")}
          keepSubtitle
          right={
            <SwitchPill
              value={settings.playerGestures}
              onPress={() =>
                patchSettings({
                  playerGestures: !settings.playerGestures,
                })
              }
            />
          }
        />
      </View>

      <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
        <SheetRow
          icon="swap-vertical-outline"
          title={tr("字幕滚动")}
          value={settings.subtitle.scrollMode === 'top' ? tr("置顶") : tr("翻页")}
          onPress={() => openSheetPanel('scroll', 'main')}
        />
        <SheetRow
          icon="cut-outline"
          title={tr("断句模式")}
          value={sentenceModeLabel(settings.subtitle.sentenceMode)}
          onPress={() => openSheetPanel('sentence', 'main')}
        />
        <SheetRow
          icon="text-outline"
          title={tr("字体大小")}
          subtitle={tr("仅竖屏逐句稿")}
          value={`${fontSize}px`}
          onPress={() => openSheetPanel('fontSize', 'main')}
        />
        <SheetRow
          icon="brush-outline"
          title={tr("字体")}
          value={tr(subtitleFontLabel(ORIGINAL_FONT_OPTIONS, settings.subtitle.originalFont))}
          onPress={() => openSheetPanel('font', 'main')}
        />
      </View>

      <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
        <SheetRow
          icon="search-outline"
          title={tr("搜索字幕")}
          subtitle={cueCount ? tr("共 {count} 句，可搜原文和译文", { count: cueCount }) : tr("当前没有字幕")}
          keepSubtitle
          onPress={() => openSheetPanel('search', 'main')}
        />
        <SheetRow
          icon="document-text-outline"
          title={tr("导出字幕")}
          subtitle={tr("SRT / VTT，原文 / 译文 / 双语")}
          keepSubtitle
          onPress={() => openSheetPanel('export', 'main')}
        />
        <SheetRow
          icon="timer-outline"
          title={tr("定时关闭")}
          value={sleepLabel}
          onPress={() => openSheetPanel('sleep', 'main')}
        />
        <SheetRow
          icon="mic-outline"
          title={tr("跟读录音")}
          subtitle={tr("录音回放，对比自己的发音")}
          keepSubtitle
          onPress={() => openSheetPanel('record', 'main')}
        />
        <SheetRow
          icon="book-outline"
          title={tr("生词本")}
          subtitle={tr("{count} 个生词", { count: vocabularyCount })}
          keepSubtitle
          onPress={() => onAction('openVocabulary')}
        />
      </View>

      <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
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
        <SheetRow
          icon="text-outline"
          title={tr("隐藏标题")}
          right={
            <SwitchPill
              value={hideTitle}
              onPress={() =>
                patchSettings({
                  subtitle: { ...settings.subtitle, hideTitle: !hideTitle },
                })
              }
            />
          }
        />
        <SheetRow
          icon="sunny-outline"
          title={tr("播放时屏幕常亮")}
          subtitle={tr("播放页不会自动变暗或锁屏")}
          right={
            <SwitchPill
              value={settings.keepAwake}
              onPress={() => patchSettings({ keepAwake: !settings.keepAwake })}
            />
          }
        />
      </View>

      <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
        <SheetRow
          icon="share-social-outline"
          title={tr("分享视频")}
          onPress={() => onAction('shareVideo')}
        />
        <SheetRow
          icon="bookmark-outline"
          title={isFavorite ? tr("取消收藏") : tr("收藏视频")}
          hideChevron
          right={
            <Ionicons
              name={isFavorite ? 'bookmark' : 'bookmark-outline'}
              size={19}
              color={theme.colors.textSecondary}
            />
          }
          onPress={() => onAction('saveFavorite')}
        />
        <SheetRow
          icon="document-text-outline"
          title={tr("导出字幕 PDF")}
          subtitle={
            cueCount
              ? tr("{count} 句{suffix}", {
                  count: cueCount,
                  suffix: showExplainerCopy ? tr(" · 含双语对照") : '',
                })
              : tr("当前没有字幕")
          }
          keepSubtitle
          onPress={() => onAction('exportPdf')}
        />
        <SheetRow
          icon="albums-outline"
          title={tr("频道详情")}
          value={metaAuthor || 'YouTube'}
          onPress={() => onAction('openChannel')}
        />
        <SheetRow
          icon="person-circle-outline"
          title={tr("登录 YouTube")}
          subtitle={tr("同步订阅与账号播放权限")}
          onPress={() => onAction('openYoutubeAccount')}
        />
      </View>

      <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
        <SheetRow
          icon="refresh-outline"
          title={tr("重新翻译字幕")}
          subtitle={tr("清除本地字幕缓存，重新加载并逐段翻译")}
          onPress={() => onAction('retranslate')}
        />
      </View>
    </>
  );
});
export default function PlayerScreen() {

  useI18n();
  const params = useLocalSearchParams<{
    videoId?: string;
    title?: string;
    author?: string;
    startAt?: string;
    poster?: string;
  }>();
  const videoId = String(params.videoId ?? '');
  const initialTitle = String(params.title ?? '');
  const initialAuthor = String(params.author ?? '');
  const initialPoster = String(params.poster ?? '');
  const initialStartAt = useMemo(
    () => parseStartAt(params.startAt),
    [params.startAt]
  );
  const startAtRef = useRef(initialStartAt);
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const windowSize = useWindowDimensions();
  const rawW = windowSize.width;
  const rawH = windowSize.height;
  // 真全屏：不再在竖屏窗口里用 transform 伪造旋转。
  // 进入时先把媒体层切到根级全屏布局（WebView 占满窗口，视频按 16:9 居中），
  // onLayout 提交后立即请求系统真横屏；系统完成旋转后媒体层和横屏控件都按真实横屏窗口布局，
  // 系统返回手势/导航条因此按横屏工作。退出时保持横屏全屏画面直到系统转回竖屏完成。
  const [fullscreen, setFullscreen] = useState(false);
  const [exitPending, setExitPending] = useState(false);
  const fullscreenRef = useRef(fullscreen);
  fullscreenRef.current = fullscreen;
  const exitPendingRef = useRef(exitPending);
  exitPendingRef.current = exitPending;
  const orientationRequestedRef = useRef(false);
  const enterFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const windowSizeRef = useRef(windowSize);
  windowSizeRef.current = windowSize;
  const realFs = fullscreen && rawW > rawH;
  const windowState = {
    fullscreen,
    exiting: exitPending,
    windowWidth: rawW,
    windowHeight: rawH,
  };
  const fullscreenLayout = isFullscreenLayoutActive(windowState);
  const immersive = fullscreenLayout;
  // 竖屏阅读页的播放区 rect：进入全屏后保留最后一次竖屏测量值，退出转回竖屏时用它还原槽位。
  const portraitDimsRef = useRef({ width: rawW, height: rawH });
  if (!fullscreen) {
    portraitDimsRef.current = { width: rawW, height: rawH };
  }
  const screenW = portraitDimsRef.current.width;
  const screenH = portraitDimsRef.current.height;
  // 全屏隐藏系统栏会让 safe-area top/bottom 变成 0；阅读页布局（头部 padding 与控件底部）
  // 必须继续使用进入全屏前的 insets，否则退出回到竖屏的瞬间视频槽位先上移、状态栏恢复后再下跳。
  const readingInsetsRef = useRef(insets);
  const statusBarStillHidden = insets.top < readingInsetsRef.current.top;
  if (!fullscreen && !exitPending && !statusBarStillHidden) {
    readingInsetsRef.current = insets;
  }
  const readingInsets =
    fullscreen || exitPending || statusBarStillHidden ? readingInsetsRef.current : insets;
  const baseInsets = readingInsets;
  const headerPadTop = Math.max(8, baseInsets.top);
  const viewSize = { width: rawW, height: rawH };
  const viewInsets = insets;
  const [stageRect, setStageRect] = useState<StageRect>(() => {
    const width = Math.max(0, screenW - 40);
    return {
      x: 20,
      y: headerPadTop + 50,
      width,
      height: Math.round((width * 9) / 16),
    };
  });
  const settings = useAppStore((state) => state.settings);
  const showExplainerCopy = settings.showExplainerCopy === true;
  const patchSettings = useAppStore((state) => state.patchSettings);
  const favorites = useAppStore((state) => state.favorites);
  const toggleFavorite = useAppStore((state) => state.toggleFavorite);
  const sentenceFavorites = useAppStore((state) => state.sentenceFavorites);
  const toggleSentenceFavorite = useAppStore((state) => state.toggleSentenceFavorite);
  const vocabulary = useAppStore((state) => state.vocabulary);
  const toggleVocabulary = useAppStore((state) => state.toggleVocabulary);
  const recordHistory = useAppStore((state) => state.recordHistory);
  const webRef = useRef<any>(null);

  useEffect(() => {
    try {
      webRef.current?.injectJavaScript(
        `window.__kissGesturesEnabled=${settings.playerGestures !== false ? 'true' : 'false'};true;`
      );
    } catch {}
  }, [settings.playerGestures]);
  const scrollRef = useRef<any>(null);
  const transcriptBounceClampRef = useRef(false);
  const activeCueRef = useRef<any>(null);
  const cueRowRefsRef = useRef(new Map<number, any>());
  const tapPinRef = useRef<{ index: number; at: number } | null>(null);
  const activeCueIndexRef = useRef(-1);
  const cueScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cueScrollAtRef = useRef(0);
  const cueScrollRequestRef = useRef<{
    index: number;
    animated: boolean;
    viewPosition: number;
    mode: 'top' | 'page';
  } | null>(null);
  const pendingScrollRef = useRef<{
    index: number;
    viewPosition: number;
    mode: 'top' | 'page' | 'seek';
    attempts: number;
    waits: number;
    version: number;
  } | null>(null);
  // FlatList cannot scroll to an index it has not measured, so a long seek
  // lands via scrollToOffset first. These two refs make that estimate converge:
  // content height gives the fraction of the list, the live offset + first
  // visible row give the real height of the rows around the target.
  const transcriptOffsetRef = useRef(0);
  const transcriptContentHeightRef = useRef(0);
  const transcriptViewportRef = useRef(0);
  // Real height of every row the list has rendered so far; unrendered rows use
  // the running average when estimating where a far seek should land.
  const cueHeightsRef = useRef(new Map<number, number>());
  const cueHeightStatsRef = useRef({ sum: 0, count: 0 });
  // cueHeightsRef 的前缀和镜像：getItemLayout 每帧被调用多次，直接累加
  // 612 行会把 JS 线程吃满，这里只在行高变化后做一次增量重建。
  const transcriptLayoutRef = useRef(createTranscriptLayout());
  const cueSourceLinesRef = useRef(new Map<number, number>());
  const visibleVersionRef = useRef(0);
  const progressRef = useRef({
    current: Number.isFinite(initialStartAt) ? Math.max(0, initialStartAt) : 0,
    duration: 0,
    bufferedStart: 0,
    bufferedEnd: 0,
    ad: false,
    lastDuration: 0,
  });
  // A freshly opened player may report t=0 before playback starts; that must
  // not overwrite an existing resume point. Once playback has reached 1s (or
  // started at a resume point), an explicit rewind to 0 is a real seek.
  const hasReachedPlaybackRef = useRef(initialStartAt >= 1);
  /** Lazy translation session; replaced whenever subtitles/settings reload. */
  const sessionRef = useRef<SubtitleTranslationSession | null>(null);
  const persistProgressRef = useRef<() => void>(() => {});
  const webReadyRef = useRef(false);
  const audioTracksAttemptRef = useRef(0);
  const audioTracksRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const webCaptionRequestRef = useRef<{
    videoId: string;
    resolve: (cues: Cue[]) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);

  // A top-level watch page always has a real youtube.com origin. Loading an
  // embed URL directly has no HTTP Referer and YouTube rejects it with Error
  // 153, which was the root cause of the old "video unavailable" screen.
  const [ready, setReady] = useState(false);
  const [videoLoading, setVideoLoading] = useState(true);
  const [videoPosterVisible, setVideoPosterVisible] = useState(true);
  const [posterFailed, setPosterFailed] = useState(false);
  const [webRecovery, setWebRecovery] = useState<{
    target: number;
    nonce: number;
    paused: boolean;
  } | null>(null);
  const seekRecoveryRef = useRef<{ target: number; count: number; at: number }>({
    target: -1,
    count: 0,
    at: 0,
  });
  const suppressPosterOnNextLoadRef = useRef(false);
  const { videoBuffering, applyVideoBuffering, resetVideoBuffering } = usePlayerBuffering();
  const videoLoadingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 断网不用干等 10 秒：加载后 1.2 秒做一次快速探测。
  const videoFastCheckTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [playing, setPlaying] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const mirrorPlaying = (value: boolean) => {
    setPlaying(value);
  };
  const [adShowing, setAdShowing] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedStart, setBufferedStart] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [quality, setQuality] = useState('');
  const qualityPendingRef = useRef<{ value: string; since: number }>({ value: '', since: 0 });
  const [qualityPref, setQualityPref] = useState<QualityPref>('auto');
  const qualityPrefRef = useRef<QualityPref>('auto');
  const [qualitySheet, setQualitySheet] = useState(false);
  const [availableQualities, setAvailableQualities] = useState<string[]>([]);
  const [videoProblem, setVideoProblem] = useState('');
  const [videoLoadIssue, setVideoLoadIssue] = useState<LoadFailureKind | null>(
    null
  );
  const videoLoadTokenRef = useRef(0);
  // 一旦确定加载失败/超时，就不再让后续 onLoadEnd 重置计时和提示，避免文案来回跳。
  const videoLoadFailedRef = useRef(false);
  const [captionLoadIssue, setCaptionLoadIssue] =
    useState<LoadFailureKind | null>(null);
  // 有原文字幕但本机没有网络时：只显示原文，不显示翻译骨架。
  const [translationOffline, setTranslationOffline] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [sheetPanel, setSheetPanel] = useState<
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
    | 'settingsMore'
  >('main');
  const [sheetParent, setSheetParent] = useState<'main' | 'listening'>('main');
  // 「更多设置」弹层：退场动画结束前保持挂载，避免关闭时瞬间消失。
  const {
    mounted: sheetMounted,
    opacity: sheetOpacity,
    translateY: sheetTranslateY,
    scale: sheetScale,
    onLayout: handleSheetLayout,
  } = useSheetTransition(sheet, {
    landscape: immersive,
    fallbackDistance: Math.max(immersive ? viewSize.height : screenH, 320),
    measureHeight: true,
    ...SHEET_TRANSITIONS.player,
  });
  const { sheetPanelOffset, sheetPanelOpacity, sheetPanelAnimRef, sheetPanelDirectionRef } =
    useSheetPanelTransition(sheet, sheetPanel, sheetMounted);
  const [sourceCues, setSourceCues] = useState<Cue[]>([]);
  const sourceVideoIdRef = useRef('');
  const [translatedCues, setTranslatedCues] = useState<Cue[] | null>(null);
  const [aiSegmentationPlan, setAiSegmentationPlan] =
    useState<AiSegmentationPlan | null>(null);
  const [translationPending, setTranslationPending] = useState(false);
  const [captionReloadToken, setCaptionReloadToken] = useState(0);
  const [captionForceReload, setCaptionForceReload] = useState(false);
  const [metaTitle, setMetaTitle] = useState(initialTitle);
  const [metaAuthor, setMetaAuthor] = useState(initialAuthor);
  const [metaChannelId, setMetaChannelId] = useState('');
  const [metaSettled, setMetaSettled] = useState(false);
  const [captionStatus, setCaptionStatus] = useState<CaptionStatusState>(() =>
    makeCaptionStatus('loading', tr("正在读取字幕…"))
  );
  const setStatus = useCallback((code: CaptionStatusCode, text = '') => {
    setCaptionStatus((prev) =>
      prev.code === code && prev.text === text
        ? prev
        : makeCaptionStatus(code, text)
    );
  }, []);
  const captionErrorToastRef = useRef('');
  const seekRailControlRef = useRef<{ cancelDrag: () => void; clearPreview: () => void } | null>(null);
  const [seeking, setSeeking] = useState(false);
  const playbackStateRef = useRef({
    playing,
    foreground: appActive,
    ad: adShowing,
    seeking,
  });
  playbackStateRef.current = {
    playing,
    foreground: appActive,
    ad: adShowing,
    seeking,
  };
  const pendingSeekRef = useRef<number | null>(null);
  const pendingSeekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (pendingSeekTimerRef.current) {
        clearTimeout(pendingSeekTimerRef.current);
        pendingSeekTimerRef.current = null;
      }
    },
    []
  );

  const [trackKey, setTrackKey] = useState('');
  const [rate, setRate] = useState(1);
  const [rateSheet, setRateSheet] = useState(false);
  // 播放速度面板：同样等挂载完成后再播原生动画，退场结束后再卸载。
  const {
    mounted: rateSheetMounted,
    opacity: rateSheetOpacity,
    translateY: rateSheetTranslateY,
    scale: rateSheetScale,
    onLayout: handleRateSheetLayout,
  } = useSheetTransition(rateSheet, {
    landscape: immersive,
    fallbackDistance: Math.max(immersive ? viewSize.height : screenH, 320),
    measureHeight: true,
    ...SHEET_TRANSITIONS.rate,
  });
  const {
    mounted: qualitySheetMounted,
    opacity: qualitySheetOpacity,
    translateY: qualitySheetTranslateY,
    scale: qualitySheetScale,
    onLayout: handleQualitySheetLayout,
  } = useSheetTransition(qualitySheet, {
    landscape: immersive,
    fallbackDistance: Math.max(immersive ? viewSize.height : screenH, 320),
    measureHeight: true,
    ...SHEET_TRANSITIONS.rate,
  });
  const [loopSentence, setLoopSentence] = useState(false);
  const [blindMode, setBlindMode] = useState(false);
  const [blindReveal, setBlindReveal] = useState(false);
  const [precisionTranslationVisible, setPrecisionTranslationVisible] = useState(true);
  const [precisionPass, setPrecisionPass] = useState(1);
  const [precisionElapsed, setPrecisionElapsed] = useState(0);
  const [precisionCueIndex, setPrecisionCueIndex] = useState(-1);
  const precisionStartedAtRef = useRef<number | null>(null);
  const precisionContentOpacity = useRef(new Animated.Value(1)).current;
    const precisionContentFadeRef = useRef<any>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisText, setAnalysisText] = useState('');
  const [analysisError, setAnalysisError] = useState('');
  const [analysisCue, setAnalysisCue] = useState<Cue | null>(null);
  const lastTimeReportAtRef = useRef(0);
  const rateRef = useRef(1);
  const [modeMenu, setModeMenu] = useState(false);
  const [modeAnchor, setModeAnchor] = useState<{
    left: number;
    top?: number;
    bottom?: number;
  }>({ left: 16, bottom: 100 });
  const modeMenuTransition = usePopoverTransition(
    modeMenu,
    modeAnchor.top !== undefined ? 'below' : 'above'
  );
  const subtitleButtonRef = useRef<any>(null);
  const landscapeCcButtonRef = useRef<any>(null);
  const [providerLabel, setProviderLabel] = useState('');
  const [repeatPass, setRepeatPass] = useState(0);
  const loopGuardRef = useRef(0);
  const blindGuardRef = useRef('');
  const repeatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const precisionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repeatBusyRef = useRef(false);
  const followingTranscriptRef = useRef(true);
  const transcriptInitializedRef = useRef(false);
  const [followingTranscript, setFollowingTranscript] = useState(true);
  const [visibleCueRange, setVisibleCueRange] = useState({ first: -1, last: -1 });
  const visibleCueRangeRef = useRef({ first: -1, last: -1 });
  const rateTrackWidthRef = useRef(0);
  const orientationResumeTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [landSubBoxHeight, setLandSubBoxHeight] = useState(96);
  const [landSubAdjustOpen, setLandSubAdjustOpen] = useState(false);

  const isFavorite = favorites.some((item) => item.videoId === videoId);
  const subtitleMode = settings.subtitle.mode;
  const showTranslation = subtitleMode !== 'original';
  const showOriginal = subtitleMode !== 'translation';
  const fontSize = settings.subtitle.fontSize ?? 20;
  const listeningFontSize = settings.subtitle.listeningFontSize ?? 20;
  const landscapeFontSize = settings.subtitle.landscapeFontSize ?? 24;
  const fontTarget: FontSizeTarget =
    sheetParent === 'listening' ? 'listening' : immersive ? 'landscape' : 'portrait';
  const fontSizeTargetValue = (target: FontSizeTarget) =>
    target === 'landscape'
      ? landscapeFontSize
      : target === 'listening'
        ? listeningFontSize
        : fontSize;
  const fontSizeTargetTitle = (target: FontSizeTarget) =>
    target === 'landscape' ? tr("横屏全屏字幕") : target === 'listening' ? tr("精听") : tr("竖屏逐句稿");
  const activeFontSize = fontSizeTargetValue(fontTarget);
  const activeFontProfile = FONT_SIZE_PROFILES[fontTarget];
  const hideVideo = settings.subtitle.hideVideo;
  const hideTitle = settings.subtitle.hideTitle ?? true;
  const scrollMode = settings.subtitle.scrollMode;
  const showOnVideo = settings.subtitle.showOnVideo ?? true;
  const transcriptVisible = settings.subtitle.transcript ?? true;
  const subtitlePosition = normalizeLandscapePosition(
    settings.subtitle.landscapePosition
  );
  const landSubMinTop = Math.max(4, viewInsets.top + 4);
  const landSubBottomMargin = Math.max(4, viewInsets.bottom + 4);
  const landSubMaxTop = Math.max(
    landSubMinTop,
    viewSize.height - landSubBottomMargin - landSubBoxHeight
  );
  const landSubRange = landSubMaxTop - landSubMinTop;
  const landSubTranslateY = useRef(
    new Animated.Value(subtitlePosition * landSubRange)
  ).current;
  const landSubRangeRef = useRef(landSubRange);
  landSubRangeRef.current = landSubRange;
  useEffect(() => {
    landSubTranslateY.setValue(subtitlePosition * landSubRange);
  }, [landSubTranslateY, landSubRange, subtitlePosition]);
  useEffect(() => {
    if (!immersive) setLandSubAdjustOpen(false);
  }, [immersive]);
  const subtitleBackground = settings.subtitle.backgroundOpacity ?? 0.55;
  const subtitleOriginalColor = resolveSubtitleTextColor(
    settings.subtitle.originalColor,
    { surface: 'portrait', dark: theme.dark }
  );
  const subtitleTranslationColor = resolveSubtitleTextColor(
    settings.subtitle.translationColor,
    { surface: 'portrait', dark: theme.dark }
  );
  const overlayOriginalColor =
    resolveSubtitleTextColor(settings.subtitle.originalColor, {
      surface: 'overlay',
    }) ?? '#FFFFFF';
  const overlayTranslationColor =
    resolveSubtitleTextColor(settings.subtitle.translationColor, {
      surface: 'overlay',
    }) ?? '#FFFFFF';
  const learningLang = settings.learningLang;
  const requestAudioTracks = (attempt = 0) => {
    if (!webReadyRef.current || !webRef.current) return;
    audioTracksAttemptRef.current = attempt;
    try {
      webRef.current.injectJavaScript(
        'window.__kiss && typeof window.__kiss.audioTracks === "function" && window.__kiss.audioTracks(); true;'
      );
    } catch {
      // The WebView may still be swapping documents; the next attempt retries.
    }
  };
  useEffect(() => {
    if (!ready) return;
    audioTracksAttemptRef.current = 0;
    const timer = setTimeout(() => requestAudioTracks(0), 320);
    return () => clearTimeout(timer);
  }, [ready, settings.learningLang, settings.speechAccent]);
  useEffect(
    () => () => {
      if (audioTracksRetryRef.current) {
        clearTimeout(audioTracksRetryRef.current);
        audioTracksRetryRef.current = null;
      }
    },
    []
  );
  const originalFont = fontFamilyFor(settings.subtitle.originalFont, 'source');
  const translationFont = fontFamilyFor(settings.subtitle.translationFont, 'translation');
  const transcriptOriginalStyle = subtitleTextMetrics({
    surface: 'portrait',
    line: 'original',
    mode: subtitleMode,
    baseSize: fontSize,
    weight: settings.subtitle.originalWeight,
  });
  const transcriptTranslationStyle = subtitleTextMetrics({
    surface: 'portrait',
    line: 'translation',
    mode: subtitleMode,
    baseSize: fontSize,
    weight: settings.subtitle.translationWeight,
  });
  const transcriptTranslationLineHeight =
    transcriptTranslationStyle.lineHeight ??
    Math.round(transcriptTranslationStyle.fontSize * 1.48);
  const listeningOriginalStyle = subtitleTextMetrics({
    surface: 'listening',
    line: 'original',
    mode: subtitleMode,
    baseSize: listeningFontSize,
    weight: settings.subtitle.originalWeight,
  });
  const listeningTranslationStyle = subtitleTextMetrics({
    surface: 'listening',
    line: 'translation',
    mode: subtitleMode,
    baseSize: listeningFontSize,
    weight: settings.subtitle.translationWeight,
  });
  const landscapeOriginalStyle = subtitleTextMetrics({
    surface: 'landscape',
    line: 'original',
    mode: subtitleMode,
    baseSize: landscapeFontSize,
    weight: settings.subtitle.originalWeight,
  });
  const landscapeTranslationStyle = subtitleTextMetrics({
    surface: 'landscape',
    line: 'translation',
    mode: subtitleMode,
    baseSize: landscapeFontSize,
    weight: settings.subtitle.translationWeight,
  });
  const sentenceMode = settings.subtitle.sentenceMode;
  const cues = useMemo(() => {
    const raw = translatedCues ?? sourceCues;
    if (sentenceMode === 'ai') {
      // While the AI plan is loading or when no AI engine is configured,
      // local smart segmentation is shown immediately as a safe fallback.
      return aiSegmentationPlan
        ? sentenceCuesWithAiPlan(raw, aiSegmentationPlan)
        : sentenceCues(raw, 'smart');
    }
    return sentenceCues(raw, sentenceMode);
  }, [
    sentenceMode,
    aiSegmentationPlan,
    sourceCues,
    translatedCues,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (
      sentenceMode !== 'ai' ||
      !videoId ||
      !trackKey ||
      !sourceCues.length
    ) {
      setAiSegmentationPlan(null);
      return;
    }
    setAiSegmentationPlan(null);
    void getAiSegmentationPlan(
      videoId,
      trackKey,
      sourceCues,
      initialTitle
    )
      .then((plan) => {
        if (!cancelled && plan) setAiSegmentationPlan(plan);
      })
      .catch(() => {
        // Keep the local smart fallback already on screen.
      });
    return () => {
      cancelled = true;
    };
  }, [videoId, trackKey, sentenceMode, sourceCues, initialTitle]);

  const captionLoading = cues.length === 0 && isCaptionBusy(captionStatus.code);
  const skeletonColor = theme.dark
    ? 'rgba(255,255,255,0.18)'
    : 'rgba(0,0,0,0.10)';
  const captionErrorKindValue = captionErrorKind(captionStatus.code);
  const captionErrorLabel =
    captionLoadIssue
      ? tr("加载超时")
      : translationOffline
        ? tr("离线")
        : captionErrorKindValue === 'noCaption'
          ? tr("无字幕")
          : captionErrorKindValue === 'failed'
            ? tr("翻译失败")
            : '';
  const translationPlaceholder =
    translationPending &&
    !translationOffline &&
    !hidesTranslationPlaceholder(captionStatus.code);

  // 原文字幕超过 5 秒还没加载出来：显示超时提示 + 重试，再探测具体原因。
  useEffect(() => {
    if (!captionLoading) {
      setCaptionLoadIssue(null);
      return;
    }
    let cancelled = false;
    setCaptionLoadIssue(null);
    const timer = setTimeout(() => {
      if (cancelled) return;
      // 先探测出唯一结论再显示，骨架保持到结论出来，避免文案跳变。
      void diagnoseLoadFailure().then((kind) => {
        if (cancelled) return;
        setCaptionLoadIssue(kind);
        if (kind === 'offline') setTranslationOffline(true);
      });
    }, CAPTION_LOAD_TIMEOUT_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [captionLoading, captionReloadToken]);

  // 有原文字幕、正在翻译但还没出译文：探测一次是不是设备断网。
  useEffect(() => {
    if (!cues.length || !showTranslation) return;
    if (!translationPending || translationOffline) return;
    let cancelled = false;
    void diagnoseLoadFailure(1800).then((kind) => {
      if (cancelled) return;
      setTranslationOffline(kind === 'offline');
    });
    return () => {
      cancelled = true;
    };
  }, [cues.length, showTranslation, translationPending, translationOffline]);

  // 断网后只显示原文字幕；每隔几秒探测一次，网络恢复后自动继续翻译。
  useEffect(() => {
    if (!translationOffline || !cues.length) return;
    let cancelled = false;
    const timer = setInterval(() => {
      void diagnoseLoadFailure(1500).then((kind) => {
        if (cancelled || kind === 'offline') return;
        setTranslationOffline(false);
        setCaptionReloadToken((value) => value + 1);
      });
    }, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [translationOffline, cues.length]);
  
  useEffect(() => {
    setPosterFailed(false);
    captionErrorToastRef.current = '';
    setTranslationOffline(false);
  }, [videoId]);

  useEffect(() => {
    const feedback = captionStatusToast(captionStatus.code);
    if (!feedback) return;
    if (translationOffline && feedback.tone === 'error') return;
    if (captionErrorToastRef.current === feedback.message) return;
    captionErrorToastRef.current = feedback.message;
    if (feedback.tone === 'error') playerToast.error(feedback.message);
    else playerToast.info(feedback.message);
  }, [captionStatus.code, translationOffline]);

  const activeIndex = useMemo(() => {
    const found = findCueIndexAt(cues, current, 0.12);
    if (found >= 0) return found;
    // Before the first caption actually starts, the first sentence is still
    // the one the reader should see highlighted. YouTube tracks often begin
    // well after 0:00, and leaving it at -1 made the whole transcript look dim.
    if (cues.length && current < cues[0].start) return 0;
    return found;
  }, [cues, current]);
  const transcriptViewabilityConfig = useRef({
    minimumViewTime: 80,
    // Even a thin sliver counts: a previous line peeking in above the pinned
    // row must be treated as visible so the pin correction can remove it.
    itemVisiblePercentThreshold: 1,
  }).current;
  const onTranscriptViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<{ index?: number | null }> }) => {
      const indices = viewableItems
        .map((item) => (typeof item.index === 'number' ? item.index : -1))
        .filter((index) => index >= 0);
      const first = indices.length ? Math.min(...indices) : -1;
      const last = indices.length ? Math.max(...indices) : -1;
      visibleVersionRef.current += 1;
      const currentRange = visibleCueRangeRef.current;
      if (currentRange.first === first && currentRange.last === last) return;
      visibleCueRangeRef.current = { first, last };
      setVisibleCueRange({ first, last });
    }
  ).current;

  const activeCue = activeIndex >= 0 ? cues[activeIndex] : null;

  const precisionCue =
    (precisionCueIndex >= 0 ? cues[precisionCueIndex] : null) ?? activeCue;
  const precisionTargetIndex =
    precisionCueIndex >= 0 ? precisionCueIndex : activeIndex;
  const precisionRange = precisionPlaybackRange(
    cues,
    precisionCue ? precisionTargetIndex : -1,
    duration
  );
  const precisionPosition = cues.length
    ? Math.min(
        cues.length,
        Math.max(
          1,
          (precisionCueIndex >= 0 ? precisionCueIndex : Math.max(0, activeIndex)) + 1
        )
      )
    : 0;
  const precisionCueSaved = precisionCue
    ? sentenceFavorites.some((fav) => fav.id === sentenceFavoriteId(videoId, precisionCue.start))
    : false;
  const listeningRepeatCount = Math.max(
    1,
    Math.min(3, Math.round(settings.subtitle.repeatCount || 2))
  );
  const listeningRepeatInterval = Math.max(
    0,
    Math.min(3, Number(settings.subtitle.repeatInterval) || 0)
  );
  const listeningOriginalMode = settings.subtitle.listeningOriginalMode ?? 'after';
  const rawListeningTranslationMode =
    settings.subtitle.listeningTranslationMode as string;
  const listeningTranslationMode =
    rawListeningTranslationMode === 'always'
      ? 'always'
      : rawListeningTranslationMode === 'tap' ||
          rawListeningTranslationMode === 'hidden' ||
          rawListeningTranslationMode === 'after'
        ? 'tap'
        : 'together';

  const vocabularyWordSet = useMemo(
    () => buildVocabularyWordSet(vocabulary),
    [vocabulary]
  );
  const {
    query: cueSearchQuery,
    setQuery: setCueSearchQuery,
    matches: cueSearchMatches,
  } = useCueSearch(cues, videoId);
  const {
    exportFormat,
    setExportFormat,
    exportMode,
    setExportMode,
    exporting,
    exportCounts,
    exportSubtitlePdf,
    exportSubtitleFile,
  } = useSubtitleExport({
    cues,
    metaTitle,
    metaAuthor,
    initialTitle,
    videoId,
    showOriginal,
    showTranslation,
    targetLang: settings.targetLang,
    ensureAllTranslated: async () => {
      const session = sessionRef.current;
      if (!session) return cues;
      setStatus('loading', tr("正在补全全文字幕…"));
      try {
        await session.translateAll();
        const progress = session.getProgress();
        setTranslatedCues(progress.cues);
        setTranslationPending(progress.pending);
        return progress.cues;
      } finally {
        setStatus('idle');
      }
    },
  });
  const activeCueTokens = useMemo(
    () => (activeCue ? cueWordTokens(activeCue) : []),
    [activeCue]
  );
  // 逐词高亮时钟只在「横屏全屏 + 逐词高亮 + 当前句真的有词级时间戳」时才需要。
  // 之前没有词级时间戳的视频在横屏下也会每 100ms setState 一次，
  // 每秒 10 次整页重渲染纯属空转，这里按 token 能力直接关掉。
  const karaokeTokensReady = useMemo(
    () => hasWordTiming(activeCueTokens),
    [activeCueTokens]
  );
  const liveTime = useKaraokeClock({
    enabled: immersive && settings.karaokeHighlight && karaokeTokensReady,
    playing,
    current,
    progressRef,
    rateRef,
    lastReportAtRef: lastTimeReportAtRef,
  });
  const activeKaraokeStates = useMemo(() => {
    if (!immersive || !settings.karaokeHighlight || !activeCue) return [];
    if (!hasWordTiming(activeCueTokens)) return [];
    if (liveTime < activeCue.start - 0.2 || liveTime > activeCue.end + 0.6) {
      return [];
    }
    return tokenKaraokeState(activeCueTokens, liveTime, false);
  }, [
    immersive,
    settings.karaokeHighlight,
    activeCue,
    activeCueTokens,
    liveTime,
  ]);
  const overlayHasVocabularyHit = useMemo(() => {
    if (!activeCue || !settings.vocabularyHighlight) return false;
    return cueHasVocabularyWord(activeCue, vocabularyWordSet);
  }, [activeCue, settings.vocabularyHighlight, vocabularyWordSet]);
  // 逐词高亮与生词高亮相互独立（K3）：任一命中都要走 token 渲染。
  const overlayUsesRichTokens = shouldRenderRichOverlay({
    karaokeHighlight: settings.karaokeHighlight,
    hasKaraokeStates: activeKaraokeStates.length > 0,
    vocabularyHighlight: settings.vocabularyHighlight,
    hasVocabularyHit: overlayHasVocabularyHit,
  });

  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);

  useEffect(() => {
    return () => {
      try {
        Speech.stop();
      } catch {}
    };
  }, []);

  useEffect(() => {
    // 切换视频时清理仅属于当前视频的临时学习工具状态。
    setWordCard(null);
    wordLookupSeqRef.current += 1;
    try {
      Speech.stop();
    } catch {}
  }, [videoId]);

  const openMainSettings = () => {
    setRateSheet(false);
    setSheetParent('main');
    sheetPanelDirectionRef.current = -1;
    setSheetPanel('main');
    setSheet(true);
  };

  const openListeningSettings = () => {
    setRateSheet(false);
    setSheetParent('listening');
    sheetPanelDirectionRef.current = -1;
    setSheetPanel('listening');
    setSheet(true);
  };

  const openSheetPanel = (
    panel:
      | 'scroll'
      | 'sentence'
      | 'font'
      | 'fontSize'
      | 'listeningOriginal'
      | 'listeningTranslation'
      | 'listeningRepeat'
      | 'listeningInterval'
      | 'search'
      | 'export'
      | 'sleep'
      | 'record',
    parent: 'main' | 'listening'
  ) => {
    sheetPanelDirectionRef.current = 1;
    setSheetParent(parent);
    setSheetPanel(panel);
  };

  useEffect(() => {
    if (!settings.keepAwake) {
      void deactivateKeepAwake();
      return;
    }
    activateKeepAwakeAsync('kissly-player').catch(() => {});
    return () => {
      void deactivateKeepAwake();
    };
  }, [settings.keepAwake]);

  const controlsOverlayOpen = rateSheet || qualitySheet || modeMenu || sheet;
  const {
    controlsVisible,
    setControlsVisible,
    controlsAnim,
    controlsActivity,
    keepControlsVisible,
  } = usePlayerControls({
    hideVideo,
    blindMode,
    adShowing,
    videoProblem,
    playing,
    videoLoading,
    videoBuffering,
    controlsOverlayOpen,
  });

  useEffect(() => {
    setRepeatPass(0);
    repeatBusyRef.current = false;
    if (repeatTimerRef.current) clearTimeout(repeatTimerRef.current);
  }, [activeIndex]);

  useEffect(() => {
    setPrecisionPass(1);
    blindGuardRef.current = '';
    if (precisionTimerRef.current) clearTimeout(precisionTimerRef.current);
    const alwaysShowOriginal = listeningOriginalMode === 'always';
    setBlindReveal(alwaysShowOriginal);
    setPrecisionTranslationVisible(
      listeningTranslationMode === 'always' ||
        (listeningTranslationMode === 'together' && alwaysShowOriginal)
    );
  }, [precisionCueIndex]);

  useEffect(() => {
    if (!blindMode) return;
    if (listeningOriginalMode === 'always') setBlindReveal(true);
    if (listeningTranslationMode === 'always') setPrecisionTranslationVisible(true);
    else if (listeningTranslationMode === 'tap') setPrecisionTranslationVisible(false);
    else
      setPrecisionTranslationVisible(
        listeningOriginalMode === 'always' || blindReveal
      );
  }, [blindMode, listeningOriginalMode, listeningTranslationMode]);

  useEffect(() => {
    return () => {
      if (repeatTimerRef.current) clearTimeout(repeatTimerRef.current);
      if (precisionTimerRef.current) clearTimeout(precisionTimerRef.current);
    };
  }, []);

  const clearWebCaptionRequest = (error?: Error) => {
    const pending = webCaptionRequestRef.current;
    if (!pending) return;
    clearTimeout(pending.timer);
    webCaptionRequestRef.current = null;
    if (error) pending.reject(error);
  };

  const requestWebCaptions = (
    videoId: string,
    languageCode: string,
    tracks: CaptionTrack[]
  ): Promise<Cue[]> => {
    if (Platform.OS === 'web') {
      return Promise.reject(new Error(tr("浏览器环境不支持播放器字幕回读")));
    }
    clearWebCaptionRequest(new Error(tr("字幕请求被新的视频替换")));
    return new Promise((resolve, reject) => {
      const pending = {
        videoId,
        resolve,
        reject,
        timer: null as unknown as ReturnType<typeof setTimeout>,
      };
      pending.timer = setTimeout(() => {
        if (webCaptionRequestRef.current !== pending) return;
        webCaptionRequestRef.current = null;
        reject(new Error(tr("播放器字幕读取超时")));
      }, 40000);
      webCaptionRequestRef.current = pending;
      let attempts = 0;
      const invoke = () => {
        if (webCaptionRequestRef.current !== pending) return;
        if (!webReadyRef.current || !webRef.current) {
          attempts += 1;
          if (attempts >= 80) {
            clearWebCaptionRequest(new Error(tr("播放器尚未就绪")));
            return;
          }
          setTimeout(invoke, 250);
          return;
        }
        const trackPayload = tracks.map((track) => ({
          baseUrl: track.baseUrl,
          languageCode: track.languageCode,
        }));
        const script = `window.__kiss && window.__kiss.captions(${JSON.stringify(
          languageCode
        )}, ${JSON.stringify(trackPayload)}, ${JSON.stringify(videoId)}); true;`;
        try {
          webRef.current.injectJavaScript(script);
        } catch (error) {
          clearWebCaptionRequest(
            error instanceof Error ? error : new Error(String(error))
          );
        }
      };
      invoke();
    });
  };

  useEffect(() => {
    if (!blindMode) {
      precisionStartedAtRef.current = null;
      setPrecisionElapsed(0);
      return;
    }
    const startedAt = precisionStartedAtRef.current ?? Date.now();
    precisionStartedAtRef.current = startedAt;
    setPrecisionElapsed(Math.floor((Date.now() - startedAt) / 1000));
    const timer = setInterval(() => {
      setPrecisionElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [blindMode]);

  // 进入播放页之上的设置页（如 /settings/translation）时路由只失焦、不卸载本页。
  // 此时立即重建会话会在后台反复停掉并重启翻译；把翻译相关设置合成内容键，
  // 仅在页面处于焦点时才同步到 appliedSubtitleSettingsKey，回到播放页后最多只重建一次会话。
  const isPlayerFocused = useIsFocused();
  const rawSubtitleSettingsKey = JSON.stringify([
    settings.provider,
    settings.sourceLang,
    settings.targetLang,
    settings.autoFallbackDeepSeek,
    settings.deepseekModel,
    settings.siliconflowModel,
    settings.openrouterModel,
    settings.openaiProfiles,
    settings.openaiProfileId,
    settings.autoFreeOrder,
    settings.autoPaidOrder,
    settings.requestTimeoutMs,
    settings.deepseekThinking,
  ]);
  const [appliedSubtitleSettingsKey, setAppliedSubtitleSettingsKey] =
    useState(rawSubtitleSettingsKey);
  useEffect(() => {
    if (isPlayerFocused && appliedSubtitleSettingsKey !== rawSubtitleSettingsKey) {
      setAppliedSubtitleSettingsKey(rawSubtitleSettingsKey);
    }
  }, [isPlayerFocused, appliedSubtitleSettingsKey, rawSubtitleSettingsKey]);
  useEffect(() => {
    if (!videoId) return;
    let cancelled = false;
    if (sourceVideoIdRef.current !== videoId) {
      sourceVideoIdRef.current = videoId;
      setSourceCues([]);
      setTrackKey('');
      setAiSegmentationPlan(null);
      setMetaTitle(initialTitle);
      setMetaAuthor(initialAuthor);
      setMetaSettled(false);
    }
    setTranslatedCues(null);
    setTranslationPending(false);
    setProviderLabel('');
    setStatus('loading', tr("正在读取字幕…"));

    const translate = async (
      cues: Cue[],
      key: string,
      contextTitle: string,
      from: string,
      ignoreCache: boolean
    ) => {
      // Replacing subtitles or changing engine/model: the old session must stop
      // first so its in-flight batches cannot merge into the new cue list.
      sessionRef.current?.stop();
      sessionRef.current = null;

      setTranslationPending(true);
      setStatus('translating', tr("正在翻译当前字幕…"));
      const session = createSubtitleSession({
        videoId,
        cues,
        trackKey: key,
        contextTitle,
        from,
        ignoreCache,
        initialAnchorTime: progressRef.current.current || startAtRef.current,
        durationSeconds: progressRef.current.duration || undefined,
        confirmPaidFallback: (provider) =>
          confirmPaidFallback(providerDisplayName(provider)),
        onProgress: (progress) => {
          if (cancelled) return;
          setTranslatedCues(progress.cues);
          setProviderLabel(providerDisplayName(progress.provider));
          if (progress.translated > 0) {
            const fallback = consumeProviderFallbackNotice();
            if (fallback) {
              playerToast.info(
                tr("{from} {reason}，已自动切到 {to}", {
                  from: providerDisplayName(fallback.from),
                  reason: fallback.reason === 'cooling' ? tr("冷却中") : tr("不可用"),
                  to: providerDisplayName(fallback.to),
                })
              );
            }
          }
          setTranslationPending(progress.pending);
          if (progress.pending) {
            setStatus('translating', tr("正在翻译当前字幕…"));
          } else if (progress.phase === 'auto-fill') {
            setStatus('loading', tr("正在补全全文字幕… {done}/{total}", { done: progress.translated, total: progress.total }));
          } else if (progress.translated > 0 || progress.total === 0) {
            setStatus('idle');
          }
        },
        onError: (_error, scope) => {
          if (cancelled) return;
          if (scope === 'window') {
            setStatus('partialFailed', tr("部分字幕翻译失败，稍后会自动重试"));
          }
        },
      });
      sessionRef.current = session;
      session.setPlaybackState(playbackStateRef.current);
      session.start();
    };

    const load = async () => {
      // Source captions survive across app launches. Show the original
      // transcript and start translating before any network caption lookup.
      const cached = captionForceReload
        ? null
        : await loadCachedCaptions(videoId, learningLang);
      if (cancelled) return;
      if (cached) {
        setTrackKey(cached.trackKey);
        setSourceCues(cached.cues);
        setMetaTitle(initialTitle);
        setMetaAuthor(initialAuthor);
        if (initialTitle || initialAuthor) setMetaSettled(true);
        void (async () => {
          const info = await loadCachedVideoInfo(videoId);
          if (cancelled) return;
          if (info) {
            setMetaTitle(info.title || initialTitle);
            setMetaAuthor(info.author || initialAuthor);
            setMetaChannelId(info.channelId ?? '');
            setMetaSettled(true);
            if (info.channelId) return;
          }
          try {
            const meta = await getVideoMeta(videoId);
            if (cancelled) return;
            setMetaTitle(meta.title || initialTitle);
            setMetaAuthor(meta.author || initialAuthor);
            setMetaChannelId(meta.channelId ?? '');
            setMetaSettled(true);
            void saveVideoInfo(videoId, meta);
          } catch {
            if (!cancelled) setMetaSettled(true);
          }
        })();
        await translate(
          cached.cues,
          cached.trackKey,
          initialTitle,
          cached.trackKey.split(':')[0],
          false
        );
        return;
      }

      try {
        const meta = await getVideoMeta(videoId);
        if (cancelled) return;
        setMetaTitle(meta.title || initialTitle);
        setMetaAuthor(meta.author || initialAuthor);
        setMetaChannelId(meta.channelId ?? '');
        setMetaSettled(true);
        void saveVideoInfo(videoId, meta);
        const tracks = pickCaptionTracks(
          meta.captionTracks,
          learningLang.startsWith('en') ? 'en' : learningLang
        );
        if (!tracks.length) {
          setSourceCues([]);
          setStatus('noCaption', tr("这个视频没有可用英文字幕"));
          return;
        }
        let bestTrack: CaptionTrack | null = null;
        let fetched: Cue[] = [];
        let bestScore = -1;
        let trackError: unknown = null;
        for (const track of tracks) {
          try {
            const candidate = await fetchCaptionCues(
              track,
              meta.lengthSeconds,
              meta.visitorData
            );
            if (cancelled) return;
            const score = captionQualityScore(candidate, meta.lengthSeconds);
            if (!bestTrack || score > bestScore) {
              bestTrack = track;
              fetched = candidate;
              bestScore = score;
            }
            // A complete manual track is good enough; otherwise continue to
            // the ASR track and keep whichever covers more of the video.
            const lastEnd = candidate.reduce(
              (max, cue) => Math.max(max, cue.end),
              0
            );
            const covered = candidate.reduce(
              (sum, cue) => sum + Math.max(0, cue.end - cue.start),
              0
            );
            let gapSeconds = 0;
            for (let index = 1; index < candidate.length; index += 1) {
              const gap = candidate[index].start - candidate[index - 1].end;
              if (gap > 2.5) gapSeconds += gap;
            }
            const fullEnough =
              meta.lengthSeconds > 0
                ? covered / meta.lengthSeconds >= 0.85 &&
                  lastEnd / meta.lengthSeconds >= 0.95 &&
                  gapSeconds <= 5
                : score >= 100;
            if (fullEnough) break;
          } catch (error) {
            trackError = trackError ?? error;
            // Try the next caption track.
          }
        }
        if (!bestTrack || !fetched.length) {
          setStatus('loading', tr("正在从播放器读取字幕…"));
          try {
            const webCues = await requestWebCaptions(
              videoId,
              tracks[0]?.languageCode || 'en',
              tracks
            );
            if (cancelled) return;
            if (webCues.length) {
              bestTrack = tracks[0] ?? null;
              fetched = webCues;
              bestScore = captionQualityScore(webCues, meta.lengthSeconds);
            }
          } catch {
            if (cancelled) return;
          }
        }
        // 无网络时，如果是"已经有原文字幕、只差翻译"，就只显示原文；这里判断字幕轨拉取失败是否属于网络问题。
        if (!bestTrack || !fetched.length) {
          setSourceCues([]);
          // 字幕轨道存在但一条都没拉到：先探测网络。断网 / 连不上 YouTube
          // 给出和超时一致的提示与重试，网络正常才判为“没有可用字幕”。
          if (trackError) {
            const kind = await diagnoseLoadFailure();
            if (cancelled) return;
            if (kind !== 'slow' || isNetworkLikeError(trackError)) {
              setCaptionLoadIssue(kind);
              setStatus('loading', tr("正在读取字幕…"));
              if (kind === 'offline') setTranslationOffline(true);
              return;
            }
          }
          setStatus('noCaption', tr("这个视频没有可用字幕，换一个视频试试。"));
          return;
        }
        const key = `${bestTrack.languageCode}:${bestTrack.kind ?? 'manual'}`;
        setTrackKey(key);
        setSourceCues(fetched);
        void saveCachedCaptions(videoId, learningLang, fetched, key);
        await translate(
          fetched,
          key,
          meta.title,
          bestTrack.languageCode,
          captionForceReload
        );
      } catch (error) {
        if (cancelled) return;
        setMetaSettled(true);
        // 读取视频信息失败时，错误文案可能是“无法读取该视频的信息”，
        // 不一定带网络字样；统一探测一次，断网 / 连不上 YouTube 就按网络提示处理。
        const kind = await diagnoseLoadFailure();
        if (cancelled) return;
        if (kind === 'offline' || kind === 'blocked' || isNetworkLikeError(error)) {
          setCaptionLoadIssue(kind);
          setStatus('loading', tr("正在读取字幕…"));
          if (kind === 'offline') setTranslationOffline(true);
          return;
        }
        setStatus('readFailed', tr("字幕读取失败：{message}", { message: error instanceof Error ? error.message : String(error) }));
      }
    };
    load()
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setCaptionForceReload(false);
      });
    return () => {
      cancelled = true;
      clearWebCaptionRequest(new Error(tr("字幕请求已取消")));
      sessionRef.current?.stop();
      sessionRef.current = null;
    };
  }, [
    videoId,
    initialAuthor,
    initialTitle,
    learningLang,
    captionReloadToken,
    // The player opens settings on top of itself. When the user changes the
    // engine, model or target language and comes back, retranslate instead of
    // leaving the old provider's subtitles on screen.
    appliedSubtitleSettingsKey,

  ]);

  useEffect(() => {
    if (!videoId) return;
    const persist = () => {
      const state = progressRef.current;
      if (!state.duration || state.ad) return;
      // Do not create/reset an entry before playback actually moved. This is
      // what used to wipe the previous resume point on a quick peek, while a
      // real rewind to 0 after playback still records resumeAt = 0.
      if (state.current < 1 && !hasReachedPlaybackRef.current) return;
      const durationChanged =
        state.lastDuration > 0 &&
        Math.abs(state.duration - state.lastDuration) / state.duration > 0.2;
      if (durationChanged) {
        // Ads and quality switches temporarily change the element duration.
        // Skip one sample instead of recording a bogus fraction.
        state.lastDuration = state.duration;
        return;
      }
      state.lastDuration = state.duration;
      recordHistory({
        videoId,
        title: metaTitle || initialTitle || videoId,
        author: metaAuthor || initialAuthor,
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        progress: Math.max(0, Math.min(1, state.current / state.duration)),
        resumeAt: state.current,
        duration: state.duration,
        lastWatchedAt: Date.now(),
      });
    };
    persistProgressRef.current = persist;
    const timer = setInterval(persist, 15000);
    return () => {
      clearInterval(timer);
      persist();
    };
  }, [videoId, metaTitle, metaAuthor, initialAuthor, initialTitle, recordHistory]);

  useEffect(() => {
    if (!playing) persistProgressRef.current();
  }, [playing]);

  // Safety net for builds where setting currentTime before the first frame is
  // ignored: after ready, if playback still sits near 0, seek once.
  useEffect(() => {
    if (!ready || !initialStartAt) return;
    const timer = setTimeout(() => {
      const state = progressRef.current;
      if (state.ad) return;
      if (state.current >= initialStartAt - 2) return;
      webRef.current?.injectJavaScript(
        `window.__kiss && window.__kiss.seek(${initialStartAt}); true;`
      );
    }, 1500);
    return () => clearTimeout(timer);
  }, [ready, initialStartAt]);

  useEffect(() => {
    followingTranscriptRef.current = true;
    setFollowingTranscript(true);
    transcriptInitializedRef.current = false;
    cueScrollRequestRef.current = null;
    if (cueScrollTimerRef.current) {
      clearTimeout(cueScrollTimerRef.current);
      cueScrollTimerRef.current = null;
    }
  }, [videoId, trackKey]);

  const measureCueTopOffset = (
    index: number,
    callback: (offset: number | null) => void
  ) => {
    const row = activeCueRef.current;
    const scroll = scrollRef.current?.getNativeScrollRef?.();
    if (!row || activeCueIndexRef.current !== index || !scroll) {
      callback(null);
      return;
    }
    let done = false;
    const finish = (value: number | null) => {
      if (done) return;
      done = true;
      callback(value);
    };
    const timer = setTimeout(() => finish(null), 250);
    row.measureInWindow(
      (_x: number, rowY: number) => {
        scroll.measureInWindow(
          (_sx: number, scrollY: number) => {
            clearTimeout(timer);
            finish(Math.max(0, rowY - scrollY + transcriptOffsetRef.current));
          },
          () => {
            clearTimeout(timer);
            finish(null);
          }
        );
      },
      () => {
        clearTimeout(timer);
        finish(null);
      }
    );
  };

  const animateTranscriptTo = (targetOffset: number) => {
    const from = transcriptOffsetRef.current;
    const to = Math.max(0, targetOffset);
    if (Math.abs(to - from) < 1) {
      scrollRef.current?.scrollToOffset({ offset: to, animated: false });
      return;
    }
    // O-5: 交给平台原生滚动动画（Android OverScroller / iOS setContentOffset），
    // 不再用 JS requestAnimationFrame 每帧跨桥 scrollToOffset，中低端机更顺滑。
    scrollRef.current?.scrollToOffset({ offset: to, animated: true });
  };

  const pinCueAtTop = (index: number) => {
    const fallback = () => {
      animateTranscriptTo(
        Math.max(
          0,
          getTranscriptItemLayout(cues, index).offset +
            TRANSCRIPT_CONTENT_PADDING_TOP
        )
      );
    };
    const row = cueRowRefsRef.current.get(index);
    const scroll = scrollRef.current?.getNativeScrollRef?.();
    if (!row || !scroll) {
      fallback();
      return;
    }
    let done = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (rowOffset: number | null) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      const offset =
        rowOffset ??
        getTranscriptItemLayout(cues, index).offset +
          TRANSCRIPT_CONTENT_PADDING_TOP;
      animateTranscriptTo(Math.max(0, offset));
    };
    timer = setTimeout(() => finish(null), 200);
    row.measureInWindow(
      (_x: number, rowY: number) => {
        scroll.measureInWindow(
          (_sx: number, scrollY: number) => {
            finish(rowY - scrollY + transcriptOffsetRef.current);
          },
          () => finish(null)
        );
      },
      () => finish(null)
    );
  };

  const runCueScroll = (
    index: number,
    animated: boolean,
    viewPosition: number,
    mode: 'top' | 'page' | 'seek'
  ) => {
    if (index < 0 || index >= cues.length) return;
    if (!followingTranscriptRef.current) return;
    cueScrollAtRef.current = Date.now();
    const current = pendingScrollRef.current;
    if (current && current.index === index && current.mode === mode) return;
    const pending = {
      index,
      viewPosition,
      mode,
      attempts: 0,
      waits: 0,
      version: visibleVersionRef.current,
    };
    pendingScrollRef.current = pending;

    const fallback = () => {
      if (mode === 'top') {
        // scrollToIndex only guarantees the row is visible; when the row is
        // already on screen it can stop with the previous cue still clipped
        // above. Pin by its measured offset instead.
        scrollRef.current?.scrollToOffset({
          offset: getTranscriptItemLayout(cues, index).offset,
          // A far jump after dragging the progress bar should snap once
          // instead of animating past the target and being pulled back.
          animated: false,
        });
      } else if (mode === 'page') {
        scrollRef.current?.scrollToIndex({ index, animated: false, viewPosition });
      } else {
        scrollRef.current?.scrollToIndex({ index, animated, viewPosition });
      }
      setTimeout(() => verifyTranscriptTarget(pending), animated ? 420 : 150);
    };

    if (mode === 'top' || mode === 'page') {
      measureCueTopOffset(index, (rowOffset) => {
        if (rowOffset == null) {
          fallback();
          return;
        }
        const viewportHeight = transcriptViewportRef.current;
        const offset =
          mode === 'top'
            ? rowOffset
            : Math.max(0, rowOffset - viewportHeight * 0.08);
        scrollRef.current?.scrollToOffset({ offset, animated });
        setTimeout(() => verifyTranscriptTarget(pending), animated ? 420 : 160);
      });
      return;
    }
    fallback();
  };

  const scrollToCueIndex = (
    index: number,
    animated = true,
    viewPosition = 0.38,
    mode: 'top' | 'page' | 'seek' = 'seek'
  ) => {
    if (index < 0 || index >= cues.length) return;
    if (mode === 'seek') {
      runCueScroll(index, animated, viewPosition, mode);
      return;
    }

    // While the progress bar is being dragged the active cue changes many
    // times in a row. Starting an animated jump each time makes the list rush
    // past the row and then get corrected back. Keep only the latest request
    // and wait until the previous jump has settled before measuring.
    cueScrollRequestRef.current = { index, animated, viewPosition, mode };
    pendingScrollRef.current = null;
    if (cueScrollTimerRef.current) clearTimeout(cueScrollTimerRef.current);
    const wait = Math.max(70, 360 - (Date.now() - cueScrollAtRef.current));
    cueScrollTimerRef.current = setTimeout(() => {
      cueScrollTimerRef.current = null;
      const request = cueScrollRequestRef.current;
      if (!request || !followingTranscriptRef.current) return;
      cueScrollRequestRef.current = null;
      runCueScroll(
        request.index,
        request.animated,
        request.viewPosition,
        request.mode
      );
    }, wait);
  };

  /**
   * FlatList needs a layout for rows that were never rendered, otherwise
   * scrollToIndex throws. Heights come from the rows already laid out, so the
   * estimate is local and keeps improving as the user watches.
   */
  const transcriptCueCountRef = useRef(0);
  transcriptCueCountRef.current = cues.length;
  const getTranscriptItemLayout = useCallback((_data: any, index: number) => {
    const layout = transcriptItemLayout(
      transcriptLayoutRef.current,
      index,
      transcriptCueCountRef.current
    );
    return { length: layout.length, offset: layout.offset, index: layout.index };
  }, []);

  /** Pull the target into view with corrections measured on the spot. */
  const verifyTranscriptTarget = (
    pending: {
      index: number;
      viewPosition: number;
      mode: 'top' | 'page' | 'seek';
      attempts: number;
      waits: number;
      version: number;
    },
    skipMeasure = false
  ) => {
    if (pendingScrollRef.current !== pending) return;
    if (!followingTranscriptRef.current) return;
    const view = visibleCueRangeRef.current;
    const offset = transcriptOffsetRef.current;

    if (
      !skipMeasure &&
      (pending.mode === 'top' || pending.mode === 'page') &&
      activeCueIndexRef.current === pending.index
    ) {
      measureCueTopOffset(pending.index, (rowOffset) => {
        if (pendingScrollRef.current !== pending) return;
        if (rowOffset == null) {
          verifyTranscriptTarget(pending, true);
          return;
        }
        const desired =
          pending.mode === 'top'
            ? rowOffset
            : Math.max(
                0,
                rowOffset - transcriptViewportRef.current * 0.08
              );
        if (Math.abs(transcriptOffsetRef.current - desired) <= 4) {
          pendingScrollRef.current = null;
          return;
        }
        pending.attempts += 1;
        if (pending.attempts <= 4) {
          scrollRef.current?.scrollToOffset({ offset: desired, animated: false });
          setTimeout(() => verifyTranscriptTarget(pending), 220);
        } else {
          pendingScrollRef.current = null;
        }
      });
      return;
    }

    if (pending.mode === 'top' && view.first >= 0) {
      // In pin mode "visible" is not enough: the active row has to be the
      // first visible row. If a previous line is still peeking in, shift by
      // the rows we are off instead of accepting the position.
      if (view.first === pending.index) {
        pendingScrollRef.current = null;
        return;
      }
      const fromFirst = pending.index - view.first;
      let shift = 0;
      if (fromFirst > 0) {
        for (let i = view.first; i < pending.index; i += 1) {
          shift += cueHeightsRef.current.get(i) ?? 140;
        }
      } else if (fromFirst < 0) {
        for (let i = pending.index; i < view.first; i += 1) {
          shift -= cueHeightsRef.current.get(i) ?? 140;
        }
      }
      scrollRef.current?.scrollToOffset({
        offset: Math.max(0, offset + shift),
        animated: false,
      });
      pending.version = visibleVersionRef.current;
      pending.waits = 0;
      pending.attempts += 1;
      if (pending.attempts <= 4) {
        setTimeout(() => verifyTranscriptTarget(pending), 200);
      } else {
        pendingScrollRef.current = null;
      }
      return;
    }

    const visible =
      view.first >= 0 &&
      pending.index >= view.first &&
      pending.index <= view.last;
    if (visible) {
      const rows = view.last - view.first;
      const fromTop = pending.index - view.first;
      if (pending.mode === 'page' && rows >= 2 && fromTop > 1) {
        // The page jump landed but left the active row near the bottom.
        // Move it up to the page's top zone instead of accepting "visible".
        let shift = 0;
        for (let i = view.first; i < pending.index - 1; i += 1) {
          shift += cueHeightsRef.current.get(i) ?? 140;
        }
        if (shift > 0) {
          scrollRef.current?.scrollToOffset({
            offset: Math.max(0, offset + shift),
            animated: false,
          });
          pending.version = visibleVersionRef.current;
          pending.waits = 0;
          pending.attempts += 1;
          if (pending.attempts <= 4) {
            setTimeout(() => verifyTranscriptTarget(pending), 200);
            return;
          }
        }
      }
      pendingScrollRef.current = null;
      return;
    }
    // Viewability is reported a frame or two after the jump; an empty range
    // means the rows are still being laid out, so wait instead of guessing.
    if (
      (view.first < 0 || visibleVersionRef.current === pending.version) &&
      pending.waits < 3
    ) {
      pending.waits += 1;
      setTimeout(() => verifyTranscriptTarget(pending), 200);
      return;
    }
    pending.attempts += 1;
    if (pending.attempts > 6) {
      pendingScrollRef.current = null;
      return;
    }
    const first = view.first >= 0 ? view.first : 0;
    const last = view.last >= 0 ? view.last : 0;
    // The visible rows tell us the real offset-per-row at this spot; shift by
    // exactly the rows in between instead of re-estimating the whole list.
    const rowApprox =
      first > 0 && offset > 0
        ? offset / first
        : last > 0
          ? transcriptContentHeightRef.current / (last + 1)
          : 140;
    const deltaRows =
      pending.index < first ? pending.index - first : pending.index - last;
    const targetOffset = Math.max(0, offset + deltaRows * rowApprox);
    scrollRef.current?.scrollToOffset({ offset: targetOffset, animated: false });
    pending.version = visibleVersionRef.current;
    pending.waits = 0;
    setTimeout(() => verifyTranscriptTarget(pending), 240);
  };

  const scrollTranscriptToActive = (animated = true) => {
    if (activeIndex < 0 || activeIndex >= cues.length) return false;
    if (!followingTranscriptRef.current) return false;
    const view = visibleCueRangeRef.current;
    const activeVisible =
      view.first >= 0 &&
      activeIndex >= view.first &&
      activeIndex <= view.last;
    if (scrollMode === 'page' && activeVisible) {
      // Page only when the current line is already in the bottom page-turn
      // zone. Waiting until it leaves the viewport made a half-covered line
      // stay put and only jump after it was fully hidden.
      const rows = view.last - view.first;
      const pageBoundary = view.last - (rows >= 2 ? 1 : 0);
      if (activeIndex < pageBoundary) {
        transcriptInitializedRef.current = true;
        return false;
      }
    }
    scrollToCueIndex(
      activeIndex,
      animated,
      scrollMode === 'page' ? 0.08 : 0,
      scrollMode === 'page' ? 'page' : 'top'
    );
    return true;
  };

  const maybeResumeTranscriptFollow = () => {
    if (followingTranscriptRef.current) return;
    const view = visibleCueRangeRef.current;
    if (
      activeIndex < 0 ||
      view.first < 0 ||
      activeIndex < view.first ||
      activeIndex > view.last
    ) {
      return;
    }
    followingTranscriptRef.current = true;
    setFollowingTranscript(true);
  };

  const resumeTranscriptFollow = () => {
    followingTranscriptRef.current = true;
    setFollowingTranscript(true);
    transcriptInitializedRef.current = true;
    requestAnimationFrame(() => scrollTranscriptToActive(true));
    setTimeout(() => scrollTranscriptToActive(true), 100);
  };

  useEffect(() => {
    if (activeIndex < 0 || !followingTranscriptRef.current) return;
    const tapPin = tapPinRef.current;
    if (tapPin && tapPin.index === activeIndex) {
      // The tap path already measured and pinned this exact row; let it land
      // instead of scheduling another top correction on top of it.
      tapPinRef.current = null;
      transcriptInitializedRef.current = true;
      return;
    }
    const first = !transcriptInitializedRef.current;
    const delays = first ? [0, 120, 320] : [80];
    const timers = delays.map((delay) =>
      setTimeout(() => {
        if (!followingTranscriptRef.current) return;
        if (scrollTranscriptToActive(!first)) {
          transcriptInitializedRef.current = true;
        }
      }, delay)
    );
    return () => timers.forEach((timer) => clearTimeout(timer));
  }, [activeIndex, scrollMode, trackKey]);

  useEffect(() => {
    return () => {
      orientationResumeTimers.current.forEach((timer) => clearTimeout(timer));
      orientationResumeTimers.current = [];
      if (enterFallbackTimerRef.current) {
        clearTimeout(enterFallbackTimerRef.current);
        enterFallbackTimerRef.current = null;
      }
      if (exitFallbackTimerRef.current) {
        clearTimeout(exitFallbackTimerRef.current);
        exitFallbackTimerRef.current = null;
      }
      // P2-3：Android 主页不保留横屏能力。双端离开播放页都显式锁回竖屏，
      // 避免全屏退出后主页跟随系统旋转（iOS 的 unlockAsync 也会跟随物理方向）。
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => sub.remove();
  }, []);

  // Translation scheduling follows the real playback state: pause keeps the
  // window finishing, backgrounding stops new requests, ads and seek drags
  // pause the queue until the content position is known again.
  useEffect(() => {
    sessionRef.current?.setPlaybackState({
      playing,
      foreground: appActive,
      ad: adShowing,
      seeking,
    });
  }, [playing, adShowing, seeking, appActive]);

  // 进入全屏流程立即隐藏系统状态栏和导航栏（含底部手势条），退出流程回到竖屏后恢复。
  // 系统栏在请求旋转前隐藏，横屏落地时控件不会因为 insets 突然变化而跳动。
  useEffect(() => {
    if (!fullscreenLayout) return;
    try {
      if (Platform.OS === 'android') {
        NavigationBar.setVisibilityAsync('hidden').catch(() => {});
      }
      setStatusBarHidden(true, 'none');
    } catch {}
    return () => {
      try {
        if (Platform.OS === 'android') {
          NavigationBar.setVisibilityAsync('visible').catch(() => {});
        }
        setStatusBarHidden(false, 'fade');
      } catch {}
    };
  }, [fullscreenLayout]);

  const requestRealLandscape = useCallback(() => {
    if (!fullscreenRef.current || exitPendingRef.current) return;
    if (orientationRequestedRef.current) return;
    orientationRequestedRef.current = true;
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {
      orientationRequestedRef.current = false;
    });
  }, []);

  const exitFullscreen = useCallback(() => {
    if (!fullscreenRef.current || exitPendingRef.current) return;
    setControlsVisible(true);
    exitPendingRef.current = true;
    setExitPending(true);
    // 保持横屏全屏布局直到系统真正转回竖屏：系统旋转快照是干净的横屏全屏画面，
    // 窗口尺寸变回竖屏的那一帧再切回竖屏阅读页（见下方 shouldFinishFullscreenExit）。
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    if (exitFallbackTimerRef.current) clearTimeout(exitFallbackTimerRef.current);
    exitFallbackTimerRef.current = setTimeout(() => {
      exitFallbackTimerRef.current = null;
      if (!fullscreenRef.current || !exitPendingRef.current) return;
      exitPendingRef.current = false;
      setExitPending(false);
      setFullscreen(false);
    }, 700);
  }, [setControlsVisible]);

  // 系统已转回竖屏：清掉退出标记，正式结束全屏状态。
  useEffect(() => {
    if (!shouldFinishFullscreenExit(windowState)) return;
    if (exitFallbackTimerRef.current) {
      clearTimeout(exitFallbackTimerRef.current);
      exitFallbackTimerRef.current = null;
    }
    exitPendingRef.current = false;
    setExitPending(false);
    setFullscreen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreen, exitPending, rawW, rawH]);

  const handleFullscreen = useCallback(() => {
    setControlsVisible(true);
    if (fullscreenRef.current) {
      exitFullscreen();
      return;
    }
    if (enterFallbackTimerRef.current) clearTimeout(enterFallbackTimerRef.current);
    if (exitFallbackTimerRef.current) {
      clearTimeout(exitFallbackTimerRef.current);
      exitFallbackTimerRef.current = null;
    }
    orientationRequestedRef.current = false;
    exitPendingRef.current = false;
    setExitPending(false);
    // 系统栏与屏幕旋转必须在同一帧内发起：先瞬时隐藏系统栏，再立刻请求系统横屏，
    // 不给旋转快照留下状态栏/导航条，也不等待 React 布局回调，避免黑底居中帧停留。
    try {
      if (Platform.OS === 'android') {
        NavigationBar.setVisibilityAsync('hidden').catch(() => {});
      }
      setStatusBarHidden(true, 'none');
    } catch {}
    fullscreenRef.current = true;
    setFullscreen(true);
    requestRealLandscape();
    // 兜底：若系统拒绝/未执行横屏（极少数设备），窗口仍在竖屏超过 900ms 就收回全屏，避免停在黑底全屏。
    if (enterFallbackTimerRef.current) clearTimeout(enterFallbackTimerRef.current);
    enterFallbackTimerRef.current = setTimeout(() => {
      enterFallbackTimerRef.current = null;
      if (!fullscreenRef.current || exitPendingRef.current) return;
      const { width, height } = windowSizeRef.current;
      if (width > height) return;
      orientationRequestedRef.current = false;
      fullscreenRef.current = false;
      setFullscreen(false);
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    }, 900);
  }, [exitFullscreen, requestRealLandscape, setControlsVisible]);

  // 全屏期间若视频被隐藏/出错，直接收回全屏，避免横屏层停在黑屏上。
  useEffect(() => {
    if (!fullscreen) return;
    if (!hideVideo && !videoProblem && !videoLoadIssue) return;
    exitFullscreen();
  }, [fullscreen, exitFullscreen, hideVideo, videoLoadIssue, videoProblem]);

  // 返回上一页：离开前先请求系统转回竖屏并收掉全屏状态，
  // 不会让主页在转场中以横屏布局渲染（卸载清理里也有一层竖屏兜底）。
  const leavePlayer = () => {
    if (fullscreenRef.current) {
      if (enterFallbackTimerRef.current) {
        clearTimeout(enterFallbackTimerRef.current);
        enterFallbackTimerRef.current = null;
      }
      if (exitFallbackTimerRef.current) {
        clearTimeout(exitFallbackTimerRef.current);
        exitFallbackTimerRef.current = null;
      }
      exitPendingRef.current = true;
      setExitPending(true);
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)
        .catch(() => {})
        .finally(() => {
          exitPendingRef.current = false;
          setExitPending(false);
          setFullscreen(false);
          router.back();
        });
      return;
    }
    router.back();
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (rateSheet) {
        setRateSheet(false);
        return true;
      }
      if (qualitySheet) {
        setQualitySheet(false);
        return true;
      }
      if (modeMenu) {
        setModeMenu(false);
        return true;
      }
      if (sheet) {
        setSheet(false);
        return true;
      }
      if (blindMode) {
        setBlindMode(false);
        setBlindReveal(false);
        setPrecisionTranslationVisible(true);
        setPrecisionPass(1);
        setPrecisionCueIndex(-1);
        blindGuardRef.current = '';
        if (precisionTimerRef.current) {
          clearTimeout(precisionTimerRef.current);
          precisionTimerRef.current = null;
        }
        webRef.current?.injectJavaScript(
          'window.__kiss && window.__kiss.pauseAt(-1); true;'
        );
        return true;
      }
      if (fullscreen) {
        exitFullscreen();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [blindMode, exitFullscreen, fullscreen, modeMenu, qualitySheet, rateSheet, sheet]);

  const clearVideoLoadingTimer = () => {
    if (videoLoadingTimer.current) clearTimeout(videoLoadingTimer.current);
    videoLoadingTimer.current = null;
    if (videoFastCheckTimer.current) clearTimeout(videoFastCheckTimer.current);
    videoFastCheckTimer.current = null;
  };

  const clearVideoLoadIssue = () => {
    videoLoadFailedRef.current = false;
    videoLoadTokenRef.current += 1;
    clearVideoLoadingTimer();
    setVideoLoadIssue(null);
  };

  // 先探测网络原因，拿到唯一结论后再显示提示，不再先显示“网络较慢”再改口。
  const failVideoLoad = (token: number) => {
    void diagnoseLoadFailure().then((kind) => {
      if (token !== videoLoadTokenRef.current || webReadyRef.current) return;
      setVideoLoading(false);
      setVideoPosterVisible(false);
      setVideoLoadIssue(kind);
      if (kind === 'offline') setTranslationOffline(true);
    });
  };

  const armVideoLoadingFallback = () => {
    if (videoLoadFailedRef.current) return;
    clearVideoLoadingTimer();
    const token = ++videoLoadTokenRef.current;
    // 断网时不必干等 10 秒：加载 0.8 秒后快速探测一次，确认没网就立刻提示。
    videoFastCheckTimer.current = setTimeout(() => {
      videoFastCheckTimer.current = null;
      if (webReadyRef.current || token !== videoLoadTokenRef.current) return;
      void diagnoseLoadFailure(1200, { fresh: true }).then((kind) => {
        if (kind !== 'offline') return;
        if (
          webReadyRef.current ||
          token !== videoLoadTokenRef.current ||
          videoLoadFailedRef.current
        ) {
          return;
        }
        videoLoadFailedRef.current = true;
        clearVideoLoadingTimer();
        setVideoLoading(false);
        setVideoPosterVisible(false);
        setVideoLoadIssue('offline');
        setTranslationOffline(true);
      });
    }, 800);
    videoLoadingTimer.current = setTimeout(() => {
      // 10 秒还没加载好：先探测原因，再一次性给出超时提示 + 重试按钮。
      videoLoadingTimer.current = null;
      if (webReadyRef.current || token !== videoLoadTokenRef.current) return;
      videoLoadFailedRef.current = true;
      clearVideoLoadingTimer();
      failVideoLoad(token);
    }, LOAD_TIMEOUT_MS);
  };

  useEffect(() => {
    return () => clearVideoLoadingTimer();
  }, []);

  const send = (script: string) => {
    webRef.current?.injectJavaScript(script);
  };

  const {
    sleepPreset,
    sleepPresetRef,
    sleepDeadlineAt,
    sleepRemainingMs,
    setSleepPreset,
    setSleepDeadlineAt,
    startSleepTimer: armSleepTimer,
    cancelSleepTimer,
  } = usePlayerSleepTimer({ videoId, send, mirrorPlaying });
  const startSleepTimer = (preset: SleepTimerPreset) => {
    armSleepTimer(preset);
    setSheet(false);
  };

  const togglePlay = () => {
    // Let the WebView decide from the real <video> state. The React `playing`
    // flag can lag behind after an orientation change and would otherwise send
    // a second pause when the user taps play.
    send('window.__kiss && window.__kiss.toggle(); true;');
    setBlocked(false);
  };

  const handleVideoStageTap = (
    event: any,
    width: number,
    height: number
  ) => {
    const x = Number(event?.nativeEvent?.locationX ?? 0);
    const y = Number(event?.nativeEvent?.locationY ?? 0);
    const stageWidth = width || viewSize.width;
    const stageHeight = height || viewSize.height;
    const centerHit = Math.max(64, Math.min(96, stageWidth * 0.25));
    const inCenter =
      Math.abs(x - stageWidth / 2) <= centerHit / 2 &&
      Math.abs(y - stageHeight / 2) <= centerHit / 2;
    if (inCenter) {
      togglePlay();
      return;
    }
    setControlsVisible((value) => !value);
  };

  const armPrecisionPause = (cueIndex: number) => {
    const range = precisionPlaybackRange(cues, cueIndex, duration);
    if (!range) return;
    // The bridge watches currentTime every 16 ms and pauses at the exact
    // speech boundary (plus the short trailing pause), capped before the next
    // sentence so its first words cannot leak into this clip.
    send(`window.__kiss && window.__kiss.pauseAt(${range.end}); true;`);
  };

  const clearPrecisionPause = () => {
    send('window.__kiss && window.__kiss.pauseAt(-1); true;');
  };

  useEffect(() => {
    // Re-arm after an orientation reload or a fresh WebView bridge. Without
    // this, the first bridge injection pauses correctly but the replacement
    // bridge loses the scheduled boundary.
    if (!ready || !blindMode || !playing || !precisionCue) return;
    armPrecisionPause(precisionTargetIndex);
  }, [
    blindMode,
    duration,
    playing,
    precisionCue?.start,
    precisionCue?.end,
    precisionRange?.end,
    precisionTargetIndex,
    ready,
  ]);

  const togglePrecisionPlay = () => {
    if (precisionTimerRef.current) {
      clearTimeout(precisionTimerRef.current);
      precisionTimerRef.current = null;
    }
    if (playing) {
      send('window.__kiss && window.__kiss.pause(); true;');
      mirrorPlaying(false);
      setBlocked(false);
      return;
    }
    if (!precisionCue || !precisionRange) return;
    if (current >= precisionRange.end - 0.12) {
      seekTo(precisionRange.start + 0.01);
      setPrecisionPass(1);
      blindGuardRef.current = '';
      setBlindReveal(listeningOriginalMode === 'always');
      setPrecisionTranslationVisible(
        listeningTranslationMode === 'always' ||
          (listeningTranslationMode === 'together' &&
            listeningOriginalMode === 'always')
      );
    }
    send('window.__kiss && window.__kiss.play(); true;');
    armPrecisionPause(precisionTargetIndex);
    mirrorPlaying(true);
    setBlocked(false);
  };

  const seekTo = (seconds: number) => {
    const next = Math.max(0, Math.min(duration || seconds, seconds));
    setCurrent(next);
    send(`window.__kiss && window.__kiss.seek(${next}); true;`);
  };

  const {
    wordCard,
    setWordCard,
    wordLookupSeqRef,
    wordPressGuardRef,
    handleWordLongPress,
    toggleWordSave,
    requestAiWordDetail,
    replayWordCardCue,
  } = useWordLookup({
    videoId,
    videoTitle: metaTitle || initialTitle,
    targetLang: settings.targetLang,
    cues,
    vocabulary,
    toggleVocabulary,
    seekTo,
    send,
    mirrorPlaying,
  });

  const seekFromTranscript = (cue: Cue, index: number) => {
    if (Date.now() - wordPressGuardRef.current < 600) return;
    followingTranscriptRef.current = true;
    setFollowingTranscript(true);
    transcriptInitializedRef.current = true;
    if (scrollMode === 'top') {
      // Tap is a one-shot pinned scroll. Measure the tapped row once and
      // animate straight to its final top offset; the active-cue effect skips
      // the same index so it cannot start a second correction on top.
      tapPinRef.current = { index, at: Date.now() };
      cueScrollRequestRef.current = null;
      pendingScrollRef.current = null;
      if (cueScrollTimerRef.current) {
        clearTimeout(cueScrollTimerRef.current);
        cueScrollTimerRef.current = null;
      }
      seekTo(cue.start);
      setTimeout(() => pinCueAtTop(index), 80);
      setTimeout(() => {
        if (tapPinRef.current?.index === index) tapPinRef.current = null;
      }, 900);
      return;
    }
    seekTo(cue.start);
    setTimeout(() => scrollToCueIndex(index, true, 0.22), 80);
  };

  const clearPendingSeek = () => {
    if (pendingSeekTimerRef.current) {
      clearTimeout(pendingSeekTimerRef.current);
      pendingSeekTimerRef.current = null;
    }
    pendingSeekRef.current = null;
  };

  // 松手后的提交与防滑回弹护栏保留在父层（pendingSeekRef 由 WebView 桥确认消息清理）；
  // 拖动预览值与逐像素 move 状态全部下沉到 PlayerProgressRail 内部。
  const commitSeekValue = (value: number) => {
    const target = Math.max(0, Math.min(duration || value, value));
    pendingSeekRef.current = target;
    if (pendingSeekTimerRef.current) {
      clearTimeout(pendingSeekTimerRef.current);
      pendingSeekTimerRef.current = null;
    }
    pendingSeekTimerRef.current = setTimeout(() => {
      if (pendingSeekRef.current === target) {
        pendingSeekRef.current = null;
        seekRailControlRef.current?.clearPreview();
      }
    }, SEEK_CONFIRM_TIMEOUT_MS);
    seekTo(target);
  };
  const seekRailBridgeRef = useRef({
    commitSeek: commitSeekValue,
    keepControlsVisible: () => keepControlsVisible(),
  });
  seekRailBridgeRef.current = {
    commitSeek: commitSeekValue,
    keepControlsVisible: () => keepControlsVisible(),
  };
  const handleRailSeekingChange = useCallback((next: boolean) => {
    setSeeking(next);
  }, []);
  const handleRailCommitSeek = useCallback((value: number) => {
    seekRailBridgeRef.current.commitSeek(value);
  }, []);
  const handleRailKeepControlsVisible = useCallback(() => {
    seekRailBridgeRef.current.keepControlsVisible();
  }, []);
  const jumpCue = (direction: -1 | 1) => {
    if (!cues.length) return;
    let index = activeIndex;
    if (index < 0) {
      const next = cues.findIndex((cue) => cue.start > current + 0.05);
      index = next < 0 ? cues.length - 1 : next;
    }
    index = Math.max(0, Math.min(cues.length - 1, index + direction));
    const target = cues[index];
    seekTo(target.start + 0.02);
    loopGuardRef.current = 0;
  };

  const jumpPrecisionCue = (direction: -1 | 1) => {
    if (!cues.length) return;
    const base = precisionCueIndex >= 0 ? precisionCueIndex : activeIndex;
    const index = (base < 0 ? 0 : base) + direction;
    if (index < 0 || index >= cues.length) return;
    const target = cues[index];
    const targetRange = precisionPlaybackRange(cues, index, duration);
    if (precisionTimerRef.current) {
      clearTimeout(precisionTimerRef.current);
      precisionTimerRef.current = null;
    }
    setPrecisionCueIndex(index);
    setPrecisionPass(1);
    blindGuardRef.current = '';
    setBlindReveal(listeningOriginalMode === 'always');
    setPrecisionTranslationVisible(
      listeningTranslationMode === 'always' ||
        (listeningTranslationMode === 'together' &&
          listeningOriginalMode === 'always')
    );
    seekTo((targetRange?.start ?? target.start) + 0.01);
    send('window.__kiss && window.__kiss.play(); true;');
    armPrecisionPause(index);
    mirrorPlaying(true);
  };

  const applyRate = (value: number) => {
    const next = Math.min(
      RATE_MAX,
      Math.max(RATE_MIN, Math.round(value * 10) / 10)
    );
    if (Math.abs(next - rate) < 0.001) return;
    setRate(next);
    send(`window.__kiss && window.__kiss.rate(${next}); true;`);
  };

  const openRateSheet = () => {
    setModeMenu(false);
    setRateSheet(true);
  };

  const applyQualityPref = (pref: QualityPref) => {
    if (!isQualityPref(pref)) return;
    qualityPrefRef.current = pref;
    setQualityPref(pref);
    setQualitySheet(false);
    // 播放页弹层只是当前这次播放的手动覆盖，等价于在 YouTube 原生菜单点一次档位；
    // 全局默认画质统一在「我的 → 播放设置」里维护。
    send(`window.__kiss && window.__kiss.quality(${JSON.stringify(pref)}); true;`);
  };

  const openQualitySheet = () => {
    setModeMenu(false);
    setRateSheet(false);
    send('window.__kiss && window.__kiss.qualities && window.__kiss.qualities(); true;');
    setQualitySheet(true);
  };

  const pushQualityToWeb = () => {
    const pref = qualityPrefRef.current || 'auto';
    send(
      `window.__kiss && window.__kiss.qualitySettings && window.__kiss.qualitySettings(${JSON.stringify(pref)}); true;`
    );
  };

  useEffect(() => {
    let mounted = true;
    loadQualityPref().then((savedPref) => {
      if (!mounted) return;
      qualityPrefRef.current = savedPref;
      setQualityPref(savedPref);
      pushQualityToWeb();
    });
    return () => {
      mounted = false;
    };
  }, []);

  const setSubtitleMode = (mode: SubtitleMode) => {
    patchSettings({ subtitle: { ...settings.subtitle, mode } });
    setModeMenu(false);
  };

  useEffect(() => {
    if (!loopSentence || !activeCue || !playing || blindMode) return;
    if (current <= activeCue.end + 0.08) return;
    if (repeatBusyRef.current) return;
    const repeatCount = Math.max(1, settings.subtitle.repeatCount || 1);
    const pauseMs = Math.max(0, settings.subtitle.repeatInterval || 0) * 1000;
    repeatBusyRef.current = true;
    if (repeatPass + 1 < repeatCount) {
      send('window.__kiss && window.__kiss.pause(); true;');
      repeatTimerRef.current = setTimeout(() => {
        seekTo(activeCue.start + 0.01);
        send('window.__kiss && window.__kiss.play(); true;');
        mirrorPlaying(true);
        setRepeatPass((value) => value + 1);
        repeatBusyRef.current = false;
      }, pauseMs);
      return;
    }
    setRepeatPass(0);
    repeatBusyRef.current = false;
    if (settings.subtitle.autoNext) {
      jumpCue(1);
    } else {
      send('window.__kiss && window.__kiss.pause(); true;');
      mirrorPlaying(false);
    }
  }, [activeCue, blindMode, current, loopSentence, playing, repeatPass, settings.subtitle.autoNext, settings.subtitle.repeatCount, settings.subtitle.repeatInterval]);

  const runPrecisionBoundary = (alreadyPaused = false) => {
    const cue = precisionCue;
    const range = precisionRange;
    if (!blindMode || !cue) return;
    const guardKey = `${cue.start.toFixed(2)}-${precisionPass}`;
    if (blindGuardRef.current === guardKey) return;
    blindGuardRef.current = guardKey;

    if (!alreadyPaused) send('window.__kiss && window.__kiss.pause(); true;');
    mirrorPlaying(false);

    if (precisionPass < listeningRepeatCount) {
      precisionTimerRef.current = setTimeout(() => {
        seekTo((range?.start ?? cue.start) + 0.01);
        setPrecisionPass((value) => value + 1);
        send('window.__kiss && window.__kiss.play(); true;');
        armPrecisionPause(precisionTargetIndex);
        mirrorPlaying(true);
      }, listeningRepeatInterval * 1000);
      return;
    }

    if (listeningOriginalMode === 'after') {
      setBlindReveal(true);
      if (listeningTranslationMode !== 'tap') {
        setPrecisionTranslationVisible(true);
      }
    }

    if (settings.subtitle.autoNext) {
      precisionTimerRef.current = setTimeout(() => {
        jumpPrecisionCue(1);
      }, Math.max(1200, listeningRepeatInterval * 1000));
    }
  };

  useEffect(() => {
    // Fallback for a delayed/missing boundary event. The WebView normally
    // sends cue-ended explicitly; this path preserves older cached pages.
    if (!blindMode || !precisionCue || !precisionRange || !playing) return;
    if (current <= precisionRange.end + 0.08) return;
    runPrecisionBoundary();
  }, [
    blindMode,
    current,
    listeningOriginalMode,
    listeningRepeatCount,
    listeningRepeatInterval,
    listeningTranslationMode,
    playing,
    precisionCue,
    precisionPass,
    precisionRange?.end,
    settings.subtitle.autoNext,
  ]);

  const handleMessage = (event: WebViewMessageEvent) => {

    // 解析与字段校验在纯函数里完成（OPT-A1），便于单测。
    const message = parsePlayerBridgeMessage(event.nativeEvent.data);
    if (!message) return;
    // 只接受来自观看页白名单主机的 bridge 消息，防止页面被跳到第三方后伪造
    // ready / caption-payload / cue-ended 等事件。
    const sourceHost = allowedWatchHost(String(event.nativeEvent?.url || ''));
    if (!sourceHost) return;
    if (message.type === 'cue-ended') {
      if (typeof message.current === 'number') {
        if (message.current >= 1) hasReachedPlaybackRef.current = true;
        progressRef.current.current = message.current;
        setCurrent(message.current);
      }
      runPrecisionBoundary(true);
      return;
    }
    if (message.type === 'seek-stalled') {
      const rawTarget = Number(message.current);
      if (!Number.isFinite(rawTarget) || rawTarget <= 0) return;
      const target = Math.floor(rawTarget);
      const now = Date.now();
      const prev = seekRecoveryRef.current;
      const count = prev.target === target && now - prev.at < 15000 ? prev.count : 0;
      if (count >= 2) return;
      seekRecoveryRef.current = { target, count: count + 1, at: now };
      // 恢复重载期间保持海报隐藏，避免跳转加载时又闪回视频封面。
      suppressPosterOnNextLoadRef.current = true;
      clearPendingSeek();
      seekRailControlRef.current?.clearPreview();
      startAtRef.current = target;
      progressRef.current.current = target;
      setCurrent(target);
      setWebRecovery({
        target,
        nonce: now,
        paused: message.paused === true,
      });
      return;
    }
    if (message.type === 'ready') {
      webReadyRef.current = true;
      clearVideoLoadIssue();
      setReady(true);
      resetVideoBuffering();
      setVideoLoading(false);
      setVideoProblem('');
      pushQualityToWeb();
      return;
    }
    if (message.type === 'audio-tracks') {
      const availableTracks = Array.isArray(message.tracks) ? message.tracks : [];
      if (!availableTracks.length) {
        const attempt = audioTracksAttemptRef.current + 1;
        if (attempt > 3) return;
        if (audioTracksRetryRef.current) clearTimeout(audioTracksRetryRef.current);
        audioTracksRetryRef.current = setTimeout(() => {
          audioTracksRetryRef.current = null;
          requestAudioTracks(attempt);
        }, 800);
        return;
      }
      if (audioTracksRetryRef.current) {
        clearTimeout(audioTracksRetryRef.current);
        audioTracksRetryRef.current = null;
      }
      audioTracksAttemptRef.current = 0;
      const picked = pickPreferredAudioTrack(
        availableTracks,
        learningLang,
        settings.speechAccent
      );
      if (!picked?.id || picked.id === message.currentId) return;
      try {
        webRef.current?.injectJavaScript(
          `window.__kiss && window.__kiss.audioTrack(${JSON.stringify(picked.id)}); true;`
        );
      } catch {
        // The player may still be rebuilding after an internal navigation.
      }
      return;
    }
    if (message.type === 'caption-payload') {
      const pending = webCaptionRequestRef.current;
      if (!pending) return;
      if (
        pending.videoId &&
        typeof message.videoId === 'string' &&
        message.videoId &&
        message.videoId !== pending.videoId
      ) {
        return;
      }
      const cues: Cue[] = parseCaptionPayloadCues(message);
      if (!cues.length) {
        clearWebCaptionRequest(new Error(tr("播放器没有返回可用字幕")));
        return;
      }
      clearTimeout(pending.timer);
      webCaptionRequestRef.current = null;
      pending.resolve(cues);
      return;
    }
    if (message.type === 'caption-error') {
      const pending = webCaptionRequestRef.current;
      if (pending) {
        if (
          typeof message.videoId === 'string' &&
          pending.videoId &&
          message.videoId !== pending.videoId
        ) {
          return;
        }
        clearTimeout(pending.timer);
        webCaptionRequestRef.current = null;
        pending.reject(
          new Error(String(message.reason || tr("播放器没有返回字幕数据")))
        );
      }
      return;
    }
    if (message.type === 'blocked') {
      setBlocked(true);
      return;
    }
    if (message.type === 'qualities') {
      const next = normalizeAvailableLevels(message.available);
      if (next.length) {
        setAvailableQualities((prev) =>
          prev.length === next.length && prev.every((item, index) => item === next[index])
            ? prev
            : next
        );
      }
      return;
    }
    if (message.type === 'time') {
      // 进度合并与变化检测由纯函数完成（OPT-A1）。
      const { next, changed, adStarted, isAd } = applyTimeBridgeMessage(
        progressRef.current,
        message
      );
      progressRef.current.ad = next.ad;
      if (changed.ad) setAdShowing(next.ad);
      if (adStarted) {
        seekRailControlRef.current?.cancelDrag();
        clearPendingSeek();
        resetVideoBuffering();
      }
      if (isAd) resetVideoBuffering();
      progressRef.current.current = next.current;
      progressRef.current.duration = next.duration;
      progressRef.current.bufferedStart = next.bufferedStart;
      progressRef.current.bufferedEnd = next.bufferedEnd;
      lastTimeReportAtRef.current = Date.now();
      if (!isAd) {
        // F-12：播完当前视频时触发睡眠暂停。
        if (
          message.ended === true &&
          shouldPauseForEndOfVideo(sleepPresetRef.current, true)
        ) {
          sleepPresetRef.current = null;
          setSleepPreset(null);
          setSleepDeadlineAt(null);
          send('window.__kiss && window.__kiss.pause(); true;');
          mirrorPlaying(false);
          playerToast.info(tr("本集播完，已按睡眠定时暂停"));
        }
        if (typeof message.current === 'number' && message.current >= 1) {
          hasReachedPlaybackRef.current = true;
        }
        if (changed.current) {
          setCurrent(next.current);
          sessionRef.current?.setAnchor(next.current);
        }
        if (changed.duration) setDuration(next.duration);
        if (changed.bufferedStart) setBufferedStart(next.bufferedStart);
        if (changed.bufferedEnd) setBufferedEnd(next.bufferedEnd);
        if (typeof message.buffering === 'boolean') {
          applyVideoBuffering(message.buffering);
        } else if (message.ready === false) {
          applyVideoBuffering(!videoLoading);
        }
        const pending = pendingSeekRef.current;
        if (
          pending != null &&
          typeof message.current === 'number' &&
          Math.abs(message.current - pending) <= 1
        ) {
          pendingSeekRef.current = null;
          if (pendingSeekTimerRef.current) {
            clearTimeout(pendingSeekTimerRef.current);
            pendingSeekTimerRef.current = null;
          }
          seekRailControlRef.current?.clearPreview();
        }
      }
      if (typeof message.playing === 'boolean' && message.playing !== playing) {
        setPlaying(message.playing);
      }
      if (message.quality) {
        const nextQuality = String(message.quality);
        if (message.qualitySwitching) {
          // 用户/设置刚切换画质：桥接检测到实际变化后会立即强制上报，角标直接同步。
          qualityPendingRef.current = { value: '', since: 0 };
          if (nextQuality !== quality) setQuality(nextQuality);
        } else if (nextQuality !== quality) {
          const stable = nextStableQuality(
            quality,
            qualityPendingRef.current,
            nextQuality,
            Date.now(),
            QUALITY_CHIP_HOLD_MS
          );
          qualityPendingRef.current = stable.state;
          if (stable.commit) setQuality(stable.commit);
        } else if (qualityPendingRef.current.value) {
          qualityPendingRef.current = { value: '', since: 0 };
        }
      }
      if (message.ready || message.playing) {
        setReady(true);
        webReadyRef.current = true;
        // 视频已经能播了，说明网络没问题：收起任何加载提示（包括提前探测
        // 万一误判的“未连接”），保证不会出现“实际能播却一直提示没网”。
        clearVideoLoadIssue();
        const stillBuffering =
          typeof message.buffering === 'boolean'
            ? message.buffering
            : message.ready === false
              ? !videoLoading
              : false;
        setVideoLoading(false);
        // 海报遮罩只在首次播放真正出帧前保留；一旦出帧，后续切画质/卡顿缓冲不再出现。
        if (!stillBuffering && message.ready !== false) {
          setVideoPosterVisible(false);
        }
        setTranslationOffline(false);
      }
      return;
    }
    if (message.type === 'problem') {
      clearVideoLoadIssue();
      setPlaying(false);
      setReady(false);
      setAdShowing(false);
      resetVideoBuffering();
      const reason = String(message.reason || '');
      const unavailableText = reason === 'unavailable-text';
      // 页面明确写着“视频不可用 / Error 101/150/153”时才直接判为限制播放；
      // 其余（找不到 <video>、播放器报错、连接被重置成错误页）可能是断网或
      // VPN 不通，先探测网络，拿到结论后再显示，避免误报“限制了站内播放”。
      if (unavailableText) {
        setVideoLoading(false);
        setVideoPosterVisible(false);
        setVideoProblem(
          tr("这个视频限制了站内播放，可能需要登录、年龄验证或作者关闭了外站播放。")
        );
        return;
      }
      const token = ++videoLoadTokenRef.current;
      videoLoadFailedRef.current = true;
      void diagnoseLoadFailure().then((kind) => {
        if (token !== videoLoadTokenRef.current) return;
        setVideoLoading(false);
        setVideoPosterVisible(false);
        if (kind === 'slow') {
          // YouTube 能连上，说明是视频本身不可播放。
          setVideoProblem(
            tr("这个视频限制了站内播放，可能需要登录、年龄验证或作者关闭了外站播放。")
          );
          return;
        }
        setVideoLoadIssue(kind);
        if (kind === 'offline') setTranslationOffline(true);
      });
    }
  };

  const retry = () => {
    setVideoProblem('');
    clearVideoLoadIssue();
    setReady(false);
    setAdShowing(false);
    resetVideoBuffering();
    setPlaying(false);
    setCurrent(0);
    startAtRef.current = Math.max(0, progressRef.current.current);
    setVideoLoading(true);
    setVideoPosterVisible(true);
    if (captionLoadIssue) retryCaptions();
    armVideoLoadingFallback();
    webRef.current?.reload();
  };

  const shareVideo = async () => {
    try {
      await Share.share({
        title: metaTitle,
        message: `https://www.youtube.com/watch?v=${videoId}`,
        url: `https://www.youtube.com/watch?v=${videoId}`,
      });
    } catch {}
  };

  const saveFavorite = () => {
    const added = toggleFavorite({
      videoId,
      title: metaTitle || videoId,
      author: metaAuthor,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      savedAt: Date.now(),
    });
    if (added) playerToast.success(tr("已收藏视频"));
    else playerToast.info(tr("已取消视频收藏"));
  };

  const toggleCueFavorite = (cue: Cue) => {
    const result = toggleSentenceFavorite({
      id: sentenceFavoriteId(videoId, cue.start),
      videoId,
      videoTitle: metaTitle || initialTitle || videoId,
      videoAuthor: metaAuthor || initialAuthor,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      start: cue.start,
      end: cue.end,
      text: cue.text,
      translation: cue.translation,
      savedAt: Date.now(),
    });
    if (result === 'limit') {
      playerToast.error(tr("句子收藏已满 {limit} 条，请先清理", { limit: SENTENCE_FAVORITE_LIMIT }));
      return;
    }
    if (result === 'added') playerToast.success(tr("已收藏这句"));
    else playerToast.info(tr("已取消句子收藏"));
  };

  const exitPrecision = () => {
    precisionContentFadeRef.current?.stop();
    precisionContentOpacity.setValue(1);
    setBlindMode(false);
    setBlindReveal(false);
    setPrecisionTranslationVisible(true);
    setPrecisionPass(1);
    setPrecisionCueIndex(-1);
    blindGuardRef.current = '';
    clearPrecisionPause();
    if (precisionTimerRef.current) {
      clearTimeout(precisionTimerRef.current);
      precisionTimerRef.current = null;
    }
  };

  const enterPrecision = () => {
    precisionContentFadeRef.current?.stop();
    precisionContentOpacity.setValue(1);
    const targetIndex = activeCue
      ? activeIndex
      : cues.length
        ? 0
        : -1;
    const target = targetIndex >= 0 ? cues[targetIndex] : null;
    setPrecisionCueIndex(targetIndex);
    precisionStartedAtRef.current = Date.now();
    setPrecisionElapsed(0);
    setPrecisionPass(1);
    blindGuardRef.current = '';
    setBlindReveal(listeningOriginalMode === 'always');
    setPrecisionTranslationVisible(
      listeningTranslationMode === 'always' ||
        (listeningTranslationMode === 'together' &&
          listeningOriginalMode === 'always')
    );
    setBlindMode(true);
    if (!target) return;
    const targetRange = precisionPlaybackRange(cues, targetIndex, duration);
    seekTo((targetRange?.start ?? target.start) + 0.01);
    if (!playing) {
      send('window.__kiss && window.__kiss.play(); true;');
      mirrorPlaying(true);
    }
    armPrecisionPause(targetIndex);
  };

  const togglePrecision = () => {
    if (blindMode) exitPrecision();
    else enterPrecision();
  };

  const animatePrecisionContent = (apply: () => void) => {
    precisionContentFadeRef.current?.stop();
    const fadeOut = Animated.timing(precisionContentOpacity, {
      toValue: 0,
      duration: 90,
      useNativeDriver: true,
    });
    precisionContentFadeRef.current = fadeOut;
    fadeOut.start(({ finished }) => {
      if (!finished) return;
      apply();
      requestAnimationFrame(() => {
        const fadeIn = Animated.timing(precisionContentOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        });
        precisionContentFadeRef.current = fadeIn;
        fadeIn.start();
      });
    });
  };

  const togglePrecisionOriginal = () => {
    if (blindReveal) {
      animatePrecisionContent(() => setBlindReveal(false));
      return;
    }
    animatePrecisionContent(() => {
      setBlindReveal(true);
      setPrecisionTranslationVisible(true);
    });
  };

  const revealPrecisionText = () => {
    if (!blindReveal || !precisionTranslationVisible) {
      animatePrecisionContent(() => {
        setBlindReveal(true);
        setPrecisionTranslationVisible(true);
      });
    }
  };

  const togglePrecisionTranslation = () => {
    setPrecisionTranslationVisible((value) => !value);
  };

  const getConfiguredAiConfig = async (): Promise<AiConfig | null> => {
    const currentSettings = getSettings();
    const timeout = resolveRequestTimeoutMs(currentSettings);
    const activeOpenAi = activeOpenAiProfile(currentSettings);
    const [deepseekKey, siliconflowKey, openrouterKey, openaiKey] =
      await Promise.all([
        getSecret('deepseek'),
        getSecret('siliconflow'),
        getSecret('openrouter'),
        getActiveOpenAiKey(currentSettings),
      ]);
    const candidates: Array<AiConfig | null> = [
      currentSettings.provider === 'deepseek' && deepseekKey
        ? deepseekConfig(
            deepseekKey,
            currentSettings.deepseekModel,
            timeout,
            currentSettings.deepseekThinking
          )
        : null,
      currentSettings.provider === 'siliconflow' && siliconflowKey
        ? siliconflowConfig(
            siliconflowKey,
            currentSettings.siliconflowModel,
            timeout
          )
        : null,
      currentSettings.provider === 'openrouter' && openrouterKey
        ? openrouterConfig(
            openrouterKey,
            currentSettings.openrouterModel,
            timeout
          )
        : null,
      currentSettings.provider === 'openai' && openaiKey
        ? openaiConfig(
            openaiKey,
            activeOpenAi.baseUrl,
            activeOpenAi.model,
            timeout
          )
        : null,
    ];
    const preferred = candidates.find(Boolean);
    if (preferred) return preferred;
    if (deepseekKey) {
      return deepseekConfig(
        deepseekKey,
        currentSettings.deepseekModel,
        currentSettings.requestTimeoutMs,
        currentSettings.deepseekThinking
      );
    }
    if (siliconflowKey) {
      return siliconflowConfig(
        siliconflowKey,
        currentSettings.siliconflowModel,
        currentSettings.requestTimeoutMs
      );
    }
    if (openrouterKey) {
      return openrouterConfig(
        openrouterKey,
        currentSettings.openrouterModel,
        currentSettings.requestTimeoutMs
      );
    }
    if (openaiKey) {
      return openaiConfig(
        openaiKey,
        activeOpenAi.baseUrl,
        activeOpenAi.model,
        currentSettings.requestTimeoutMs
      );
    }
    return null;
  };

  const analyzeCue = async (cue: Cue | null) => {
    if (analysisLoading) return;
    if (!cue) {
      playerToast.info(tr("当前还没有可分析的对话"));
      return;
    }
    const config = await getConfiguredAiConfig();
    if (!config) {
      Alert.alert(
        tr("未配置 AI API"),
        tr("请先在翻译设置中填写 DeepSeek、SiliconFlow 或 OpenAI 的 API Key。"),
        [
          { text: tr("知道了"), style: 'cancel' },
          {
            text: tr("去配置"),
            onPress: () => openSettings('translation'),
          },
        ]
      );
      return;
    }
    setAnalysisCue(cue);
    setAnalysisText('');
    setAnalysisError('');
    setAnalysisLoading(true);
    setSheetParent('listening');
    sheetPanelDirectionRef.current = 1;
    setSheetPanel('analysis');
    setSheet(true);
    try {
      const result = await aiAnalyzeSentence(
        config,
        cue.text,
        cue.translation ?? '',
        metaTitle
      );
      setAnalysisText(result);
    } catch (error) {
      setAnalysisError(
        error instanceof Error ? error.message : tr("AI 分析失败，请稍后重试")
      );
    } finally {
      setAnalysisLoading(false);
    }
  };

  const analyzeCurrentCue = () => analyzeCue(precisionCue ?? activeCue);

  const speakWord = (word: string) => {
    try {
      Speech.stop();
      Speech.speak(word, resolveSpeechOptions(settings));
    } catch {
      playerToast.info(tr("当前设备不支持朗读"));
    }
  };

  const placeModeMenuNear = (button: any) => {
    if (!button || typeof button.measureInWindow !== 'function') {
      setModeMenu(true);
      return;
    }
    button.measureInWindow((x: number, y: number, width: number, height: number) => {
      const menuWidth = 168;
      const menuHeight = 152;
      const gap = 6;
      const centerX = x + width / 2;
      const anchorTopY = y;
      const anchorBottomY = y + height;
      const maxWidth = viewSize.width;
      const maxHeight = viewSize.height;
      const left = Math.max(
        10,
        Math.min(maxWidth - menuWidth - 10, centerX - menuWidth / 2)
      );
      const top = anchorBottomY + gap;
      if (top + menuHeight <= maxHeight - 10) {
        setModeAnchor({ left, top });
      } else {
        setModeAnchor({
          left,
          bottom: Math.max(10, maxHeight - (anchorTopY - gap)),
        });
      }
      setModeMenu(true);
    });
  };

  const openSubtitleModeMenu = () => placeModeMenuNear(subtitleButtonRef.current);
  const openLandscapeModeMenu = () => placeModeMenuNear(landscapeCcButtonRef.current);

  const jumpToSearchMatch = (index: number) => {
    const cue = cues[index];
    if (!cue) return;
    setSheet(false);
    followingTranscriptRef.current = true;
    setFollowingTranscript(true);
    seekTo(cue.start);
    setTimeout(() => scrollToCueIndex(index, true, 0.22), 80);
  };

  const toggleTranslation = () => {
    patchSettings({
      subtitle: {
        ...settings.subtitle,
        mode: showTranslation ? 'original' : 'bilingual',
      },
    });
  };

  const displayTitle = metaTitle || initialTitle || 'YouTube';
  const displayAuthor = metaAuthor || initialAuthor;
  const showMetaSkeleton = !metaTitle && !initialTitle && !metaSettled;
  const translationHeaderLabel =
    captionErrorLabel ||
    providerLabel ||
    (translationPending ? tr("加载中") : translatedCues ? tr("机器翻译") : tr("加载中"));
  const showTranslationHeader =
    settings.showTranslationBadge === true &&
    showTranslation &&
    translationHeaderLabel !== tr("加载中");
  const rateLabel = Number.isInteger(rate) ? `${rate}x` : `${rate.toFixed(1)}x`;
  // 播放页角标只显示 YouTube 当前实际播放画质；弹层只提供当前视频的原生档位手选，
  // 「自动」统一在「我的 → 播放设置」里控制。
  const qualityChipLabel = qualityLabelForActual(quality);
  const qualitySheetOptions: { value: QualityPref; label: string }[] =
    availableQualityOptions(availableQualities);
  const qualityActualPref = prefFromYouTubeLevel(quality);
  const qualitySelectedValue: QualityPref =
    qualityPref !== 'auto' && qualitySheetOptions.some((option) => option.value === qualityPref)
      ? qualityPref
      : qualityActualPref &&
          qualitySheetOptions.some((option) => option.value === qualityActualPref)
        ? (qualityActualPref as QualityPref)
        : qualityPref;
  const defaultRate = Math.abs(rate - 1) < 0.001;
  const nativeVideo = Platform.OS !== 'web';
  const videoIssue = videoLoadIssue ? videoIssueCopy(videoLoadIssue) : null;
  const captionIssue = captionLoadIssue
    ? captionIssueCopy(captionLoadIssue)
    : null;
  const videoTappable =
    nativeVideo &&
    ready &&
    !videoLoading &&
    !videoProblem &&
    !videoLoadIssue &&
    !adShowing &&
    !blindMode &&
    !hideVideo;
  const showVideoBuffering =
    videoBuffering && !adShowing && !videoProblem && !videoLoadIssue;
  // 首次加载与中途缓冲共用同一个白色转圈，横屏始终只显示其中一个。
  const showUnifiedSpinner =
    (videoLoading || showVideoBuffering) &&
    !hideVideo &&
    nativeVideo &&
    !adShowing &&
    !videoProblem &&
    !videoLoadIssue;
  const gestureBaseRateRef = useRef(1);
  const gestureHoldActiveRef = useRef(false);
  const handleGestureSeek = (side: 'left' | 'right') => {
    const delta = side === 'right' ? 10 : -10;
    const base = progressRef.current.current || current || 0;
    const total = progressRef.current.duration || duration || 0;
    const next =
      total > 0
        ? Math.max(0, Math.min(total, base + delta))
        : Math.max(0, base + delta);
    seekTo(next);
    playerToast.info(
      side === 'right'
        ? tr("快进 10 秒")
        : tr("快退 10 秒")
    );
  };
  const handleGestureRateHoldStart = () => {
    if (!videoTappable || !playing || gestureHoldActiveRef.current) return;
    gestureHoldActiveRef.current = true;
    gestureBaseRateRef.current = rateRef.current || rate || 1;
    if (Math.abs(rateRef.current - 2) > 0.01) applyRate(2);
    playerToast.info(tr("长按 2× 倍速播放"));
  };
  const handleGestureRateHoldEnd = () => {
    if (!gestureHoldActiveRef.current) return;
    gestureHoldActiveRef.current = false;
    applyRate(gestureBaseRateRef.current);
  };
  // 直接加载手机版 YouTube 观看页（m.youtube.com）：页面是轻量播放器，拖动进度条
  // 使用移动网页原生分段流，比桌面观看页大 DOM 和嵌入播放器 SABR seekTo 都更快。
  // 页面其余头部/推荐/评论等区域由桥接注入的 WATCH_CSS 隐藏。
  const baseWebUrl = `https://m.youtube.com/watch?v=${videoId}&hl=zh-CN&autoplay=0`;
  // 极少数情况下原生 seekTo 超过等待阈值仍未出帧时，用带 t 起点的观看页重建流会话。
  const webUrl = webRecovery
    ? `https://m.youtube.com/watch?v=${videoId}&hl=zh-CN&autoplay=0&t=${Math.max(0, Math.floor(webRecovery.target))}s&kiss_seek=${webRecovery.nonce}`
    : baseWebUrl;
  // 恢复重载的起点已经由观看页的 t= 参数交给 YouTube 原生定位，
  // 桥接标记为已预设起点，不再直接写 video.currentTime，否则会打断 SABR 首段拉取。
  const webBridgeStartPreset = webRecovery != null;
  const handleWebViewLoadStart = () => {
    const suppressPoster = suppressPosterOnNextLoadRef.current;
    webReadyRef.current = false;
    setReady(false);
    setVideoProblem('');
    setVideoLoading(true);
    setVideoPosterVisible(!suppressPoster);
    resetVideoBuffering();
    setAvailableQualities([]);
    qualityPendingRef.current = { value: '', since: 0 };
    // 新的一次加载：清掉上一次的超时提示并重新计时。
    clearVideoLoadIssue();
    setBufferedStart(0);
    setBufferedEnd(0);
    progressRef.current.bufferedStart = 0;
    progressRef.current.bufferedEnd = 0;
    armVideoLoadingFallback();
  };
  const handleWebViewLoadEnd = () => {
    send(
      playerBridgeScript(
        startAtRef.current,
        qualityPrefRef.current,
        settings.playerGestures !== false,
        webRecovery?.paused === true,
        webBridgeStartPreset
      )
    );
    suppressPosterOnNextLoadRef.current = false;
    armVideoLoadingFallback();
  };
  const handleWebViewError = () => {
    webReadyRef.current = false;
    clearVideoLoadingTimer();
    const token = ++videoLoadTokenRef.current;
    videoLoadFailedRef.current = true;
    setReady(false);
    setVideoProblem('');
    setVideoPosterVisible(false);
    failVideoLoad(token);
  };
  const handleShouldStartLoadWithRequest = (request: any) => {
    const url = String(request.url || '');
    if (url.startsWith('about:')) return true;
    const adRedirect =
      /googlesyndication\.com|doubleclick\.net|googleadservices\.com|\/pagead\/|\/aclk|google\.com\/url\?|youtube\.com\/redirect\?/i.test(
        url
      );
    if (adRedirect) return false;
    // 与 originWhitelist / handleMessage 共用同一份白名单主机。
    if (allowedWatchHost(url)) return true;
    // Never hand off ad redirects (googlesyndication.com,
    // doubleclick.net, googleadservices.com, custom schemes, etc.)
    // to the system browser. Returning false drops the navigation.
    return false;
  };

  if (!videoId) {
    return (
      <View style={[styles.center, { backgroundColor: '#08060D' }]}>
        <Text style={styles.errorTitle}>{tr("缺少视频参数")}</Text>
      </View>
    );
  }

  const mainPanelActionsRef = useRef<Record<string, () => void>>({});
  mainPanelActionsRef.current = {
    toggleTranslation: () => toggleTranslation(),
    openTranslationSettings: () => {
      setSheet(false);
      openSettings('translation');
    },
    openVocabulary: () => {
      setSheet(false);
      router.push('/vocabulary' as any);
    },
    shareVideo: () => {
      shareVideo();
      setSheet(false);
    },
    saveFavorite: () => {
      saveFavorite();
      setSheet(false);
    },
    exportPdf: () => {
      setSheet(false);
      exportSubtitlePdf();
    },
    openChannel: () => {
      setSheet(false);
      router.push({
        pathname: '/channel',
        params: {
          channelId: metaChannelId,
          title: metaAuthor || 'YouTube',
        },
      } as any);
    },
    openYoutubeAccount: () => {
      setSheet(false);
      router.push('/youtube-account' as any);
    },
    retranslate: () => {
      setSheet(false);
      retranslate();
    },
    adjustLandSubPosition: () => {
      setSheet(false);
      setLandSubAdjustOpen(true);
    },
  };
  const onMainPanelAction = useCallback((id: string) => {
    mainPanelActionsRef.current[id]?.();
  }, []);
  const openSheetPanelBridgeRef = useRef(openSheetPanel);
  openSheetPanelBridgeRef.current = openSheetPanel;
  const handlePanelOpenSubSheet = useCallback(
    (panel: any, back?: any) => {
      openSheetPanelBridgeRef.current(panel, back);
    },
    []
  );
  const transport = (
    <View style={styles.transport}>
      <View style={styles.speedButtonWrap}>
        <Pressable
          onPress={openRateSheet}
          hitSlop={8}
          style={styles.speedButton}
          accessibilityLabel={tr("播放速度 {rate}", { rate: rateLabel })}
        >
          <SpeedIcon color={theme.colors.text} size={27} />
        </Pressable>
        {!defaultRate ? (
          <View
            pointerEvents="none"
            style={[
              styles.speedBadge,
              { backgroundColor: theme.colors.primary },
            ]}
          >
            <Text style={styles.speedBadgeText}>{rateLabel}</Text>
          </View>
        ) : null}
      </View>
      <RipplePressable
        onPress={() => (blindMode ? jumpPrecisionCue(-1) : jumpCue(-1))}
        hitSlop={10}
        haptic="tiny"
        style={styles.transportSmall}
      >
        <Ionicons name="play-skip-back" size={22} color={theme.colors.text} />
      </RipplePressable>
      <RipplePressable
        onPress={blindMode ? togglePrecisionPlay : togglePlay}
        haptic="tiny"
        tone="onColor"
        style={[styles.playButton, { backgroundColor: theme.colors.primary }]}
      >
        <PlayPauseIcon playing={playing} size={24} />
      </RipplePressable>
      <RipplePressable
        onPress={() => (blindMode ? jumpPrecisionCue(1) : jumpCue(1))}
        hitSlop={10}
        haptic="tiny"
        style={styles.transportSmall}
      >
        <Ionicons name="play-skip-forward" size={22} color={theme.colors.text} />
      </RipplePressable>
      {blindMode ? (
        <Pressable
          onPress={togglePrecisionOriginal}
          hitSlop={8}
          accessibilityLabel={blindReveal ? tr("隐藏原文") : tr("显示原文和译文")}
          style={[
            styles.loopButton,
            blindReveal && { backgroundColor: theme.colors.primarySoft },
          ]}
        >
          <Ionicons
            name={blindReveal ? 'eye' : 'eye-off-outline'}
            size={21}
            color={blindReveal ? theme.colors.primary : theme.colors.textTertiary}
          />
        </Pressable>
      ) : (
        <Pressable
          onPress={() => setLoopSentence((value) => !value)}
          hitSlop={8}
          accessibilityLabel={loopSentence ? tr("关闭单句循环") : tr("开启单句循环")}
          style={styles.loopButton}
        >
          <LoopIcon
            color={loopSentence ? theme.colors.primary : theme.colors.text}
            barColor={theme.colors.text}
            size={24}
          />
        </Pressable>
      )}
    </View>
  );

  // 行组件被 memo 后不会随父层每秒重渲染，回调必须经 ref 取最新闭包，
  // 否则命中的仍是旧 render 里的 activeIndex / 收藏列表等状态。
  const transcriptRowActionsRef = useRef<TranscriptRowActions>({
    seekFromTranscript: () => {},
    toggleCueFavorite: () => {},
    handleWordLongPress: () => {},
  });
  transcriptRowActionsRef.current = {
    seekFromTranscript,
    toggleCueFavorite,
    handleWordLongPress,
  };

  const controls = (
    <View
      style={[
        styles.controls,
        {
          backgroundColor: theme.colors.playerBg,
          borderTopColor: theme.colors.playerBg,
          paddingBottom: Math.max(16, baseInsets.bottom),
        },
      ]}
    >
      {!blindMode ? (
        <PlayerProgressRail
          variant="portrait"
          current={current}
          duration={duration}
          bufferedStart={bufferedStart}
          bufferedEnd={bufferedEnd}
          pointerEventsNone={blindMode || adShowing}
          railBorderColor={theme.colors.borderStrong}
          primaryColor={theme.colors.primary}
          timeTextColor={theme.colors.textTertiary}
          controlRef={seekRailControlRef}
          onSeekingChange={handleRailSeekingChange}
          onCommitSeek={handleRailCommitSeek}
          onKeepControlsVisible={handleRailKeepControlsVisible}
        />
      ) : null}
      {transport}
      {blindMode ? (
        <View style={styles.bottomActions}>
          <Pressable
            style={styles.action}
            onPress={analyzeCurrentCue}
            accessibilityLabel={tr("AI 对话分析")}
          >
            <Ionicons name="sparkles-outline" size={24} color={theme.colors.textSecondary} />
          </Pressable>
          <Pressable
            style={styles.action}
            onPress={togglePrecisionTranslation}
            accessibilityLabel={tr("显示或隐藏译文")}
          >
            <Ionicons
              name="language"
              size={24}
              color={
                precisionTranslationVisible
                  ? theme.colors.primary
                  : theme.colors.textSecondary
              }
            />
          </Pressable>
          <Pressable
            style={styles.action}
            onPress={exitPrecision}
            accessibilityLabel={tr("退出精听")}
          >
            <View
              pointerEvents="none"
              style={[
                styles.precisionActiveBadge,
                { backgroundColor: theme.colors.primarySoft },
              ]}
            />
            <Ionicons name="headset" size={24} color={theme.colors.primary} />
          </Pressable>
          <Pressable
            style={styles.action}
            onPress={() => precisionCue && toggleCueFavorite(precisionCue)}
            accessibilityLabel={tr("收藏当前句")}
          >
            <PopIcon
              active={precisionCueSaved}
              iconOn="heart"
              iconOff="heart-outline"
              size={24}
              colorOn={theme.colors.primary}
              colorOff={theme.colors.textSecondary}
            />
          </Pressable>
        </View>
      ) : (
        <View style={styles.bottomActions}>
          <Pressable
            pressableRef={subtitleButtonRef}
            collapsable={false}
            style={styles.action}
            onPress={openSubtitleModeMenu}
            accessibilityLabel={tr("字幕设置")}
          >
            <Ionicons
              name={subtitleModeOption(subtitleMode).icon}
              size={24}
              color={theme.colors.text}
            />
          </Pressable>
          <Pressable
            style={styles.action}
            onPress={saveFavorite}
            accessibilityLabel={isFavorite ? tr("取消收藏") : tr("收藏")}
          >
            <PopIcon
              active={isFavorite}
              iconOn="bookmark"
              iconOff="bookmark-outline"
              size={24}
              colorOn={theme.colors.primary}
              colorOff={theme.colors.text}
            />
          </Pressable>
          <Pressable
            style={styles.action}
            onPress={togglePrecision}
            accessibilityLabel={tr("进入精听")}
          >
            <Ionicons
              name="headset-outline"
              size={24}
              color={theme.colors.text}
            />
          </Pressable>
          <Pressable
            style={styles.action}
            onPress={handleFullscreen}
            accessibilityLabel={tr("全屏")}
          >
            <Ionicons name="resize-outline" size={24} color={theme.colors.text} />
          </Pressable>
        </View>
      )}
    </View>
  );

  const landscapeOverlay = realFs ? (
    <View style={styles.landscapeOverlayRoot} pointerEvents="box-none">
      {showUnifiedSpinner && !controlsVisible ? (
        <View style={styles.landBuffering} pointerEvents="none">
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
      ) : null}
      <PlayerGestureLayer
        width={viewSize.width}
        height={viewSize.height}
        // YouTube's ad UI (including Skip Ad) lives in the WebView. Keep the
        // gesture layer out of the way while an ad is playing.
        tappable={!adShowing && !videoLoadIssue}
        gestureEnabled={videoTappable && settings.playerGestures !== false}
        playing={playing}
        onTap={handleVideoStageTap}
        onSeek={handleGestureSeek}
        onRateHoldStart={handleGestureRateHoldStart}
        onRateHoldEnd={handleGestureRateHoldEnd}
        style={{ zIndex: 1 }}
      />
      <Animated.View
        pointerEvents={controlsVisible && !videoLoadIssue ? 'box-none' : 'none'}
        style={[
          StyleSheet.absoluteFill,
          {
            zIndex: 10,
            opacity: controlsAnim,
            transform: [
              {
                translateY: controlsAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-6, 0],
                }),
              },
            ],
          },
        ]}
      >
        <>
          <View style={[styles.landTop, { paddingTop: Math.max(8, viewInsets.top) }]}>
            <PlayerProgressRail
              variant="landscape"
              current={current}
              duration={duration}
              bufferedStart={bufferedStart}
              bufferedEnd={bufferedEnd}
              pointerEventsNone={adShowing}
              railBorderColor={theme.colors.borderStrong}
              primaryColor={theme.colors.primary}
              timeTextColor={theme.colors.textTertiary}
              controlRef={seekRailControlRef}
              onSeekingChange={handleRailSeekingChange}
              onCommitSeek={handleRailCommitSeek}
              onKeepControlsVisible={handleRailKeepControlsVisible}
            />
            <RipplePressable
              pressableRef={landscapeCcButtonRef}
              collapsable={false}
              haptic={false}
              tone="onColor"
              onPress={() => {
                keepControlsVisible();
                openLandscapeModeMenu();
              }}
              style={styles.landIconButton}
            >
              <MaterialCommunityIcons
                name="closed-caption-outline"
                size={22}
                color="#FFFFFF"
              />
            </RipplePressable>
            <RipplePressable
              haptic={false}
              tone="onColor"
              onPress={() => {
                keepControlsVisible();
                openQualitySheet();
              }}
              style={[styles.landTopRatePill, styles.landTopQualityPill]}
              accessibilityLabel={tr("画质 {quality}", { quality: qualityChipLabel })}
            >
              <Text style={styles.landRateText} numberOfLines={1}>
                {qualityChipLabel}
              </Text>
            </RipplePressable>
            <RipplePressable
              haptic={false}
              tone="onColor"
              onPress={() => {
                keepControlsVisible();
                openRateSheet();
              }}
              style={styles.landTopRatePill}
            >
              <Text style={styles.landRateText}>{rateLabel}</Text>
            </RipplePressable>
            <RipplePressable
              haptic={false}
              tone="onColor"
              onPress={exitFullscreen}
              accessibilityLabel={tr("退出全屏")}
              style={styles.landIconButton}
            >
              <CollapseIcon color="#FFFFFF" size={20} />
            </RipplePressable>
            <RipplePressable
              haptic={false}
              tone="onColor"
              onPress={() => {
                keepControlsVisible();
                if (blindMode) openListeningSettings();
                else openMainSettings();
              }}
              style={styles.landIconButton}
            >
              <Ionicons name="ellipsis-horizontal" size={19} color="#FFFFFF" />
            </RipplePressable>
          </View>

          <View style={styles.landCenter}>
            <Pressable
              tone="onColor"
              onPress={() => {
                keepControlsVisible();
                jumpCue(-1);
              }}
              haptic="tiny"
              style={styles.landTransportButton}
            >
              <Ionicons name="play-skip-back" size={18} color="#FFFFFF" />
            </Pressable>
            <Pressable
              tone="onColor"
              onPress={() => {
                keepControlsVisible();
                togglePlay();
              }}
              haptic="tiny"
              style={styles.landPlay}
            >
              {showUnifiedSpinner && controlsVisible ? (
                <ActivityIndicator size="large" color="#FFFFFF" />
              ) : (
                <PlayPauseIcon playing={playing} size={30} />
              )}
            </Pressable>
            <Pressable
              tone="onColor"
              onPress={() => {
                keepControlsVisible();
                jumpCue(1);
              }}
              haptic="tiny"
              style={styles.landTransportButton}
            >
              <Ionicons name="play-skip-forward" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
        </>
      </Animated.View>

      {showOnVideo && activeCue ? (
        <Animated.View
          style={[
            styles.landSubWrap,
            {
              top: landSubMinTop,
              transform: [{ translateY: landSubTranslateY }],
            },
          ]}
          pointerEvents="none"
        >
          <View
            onLayout={(event) => {
              const nextHeight = Math.round(event.nativeEvent.layout.height);
              if (nextHeight <= 0) return;
              setLandSubBoxHeight((current) =>
                Math.abs(current - nextHeight) > 1 ? nextHeight : current
              );
            }}
            style={[
              styles.landSubBox,
              {
                backgroundColor:
                  subtitleBackground > 0
                    ? `rgba(16,13,24,${subtitleBackground})`
                    : 'transparent',
              },
            ]}
          >
            {showOriginal ? (
              <Text
                style={[
                  styles.landSubOriginal,
                  {
                    color: overlayOriginalColor,
                    fontSize: landscapeOriginalStyle.fontSize,
                    fontFamily: originalFont,
                    fontWeight: landscapeOriginalStyle.fontWeight,
                  },
                ]}
                numberOfLines={3}
              >
                {overlayUsesRichTokens
                  ? renderOverlayOriginalTokens(activeCue)
                  : activeCue.text}
              </Text>
            ) : null}
            {showTranslation && activeCue.translation ? (
              <Text
                style={[
                  styles.landSubTranslation,
                  {
                    color: overlayTranslationColor,
                    fontSize: landscapeTranslationStyle.fontSize,
                    fontFamily: translationFont,
                    fontWeight: landscapeTranslationStyle.fontWeight,
                  },
                ]}
                numberOfLines={3}
              >
                {activeCue.translation}
              </Text>
            ) : null}
            {showTranslation && !activeCue.translation && translationPlaceholder ? (
              <View
                style={{
                  marginTop: 8,
                  alignItems: 'center',
                  gap: 5,
                  opacity: 0.5,
                }}
              >
                <View
                  style={{
                    width: Math.min(
                      320,
                      Math.max(80, 60 + activeCue.text.length * 2.4)
                    ),
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: '#FFFFFF',
                  }}
                />
                {activeCue.text.length > 45 ? (
                  <View
                    style={{
                      width: Math.min(
                        260,
                        Math.max(60, 40 + activeCue.text.length * 1.6)
                      ),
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
      ) : null}

      {captionIssue && !activeCue ? (
        <View style={styles.landCaptionTimeout} pointerEvents="box-none">
          <LoadTimeoutNotice
            variant="inline"
            title={captionIssue.title}
            message={captionIssue.message}
            onRetry={retryCaptions}
          />
        </View>
      ) : null}

      {landSubAdjustOpen ? (
        <LandscapeSubtitlePositionControl
          value={subtitlePosition}
          topInset={viewInsets.top}
          rightInset={viewInsets.right}
          screenHeight={viewSize.height}
          onChange={(next) => {
            landSubTranslateY.setValue(next * landSubRangeRef.current);
          }}
          onCommit={(next) => {
            landSubTranslateY.setValue(next * landSubRangeRef.current);
            patchSettings({
              subtitle: { ...settings.subtitle, landscapePosition: next },
            });
          }}
          onClose={() => setLandSubAdjustOpen(false)}
        />
      ) : null}
    </View>
  ) : null;

  function renderOverlayOriginalTokens(cue: Cue) {
    const tokens = cueWordTokens(cue);
    const states =
      settings.karaokeHighlight && activeKaraokeStates.length === tokens.length
        ? activeKaraokeStates
        : [];
    const hasTimed = states.length > 0;
    return tokens.map((token, index) => {
      const normalized = token.isWord ? normalizeWord(token.text) : '';
      const inVocabulary =
        token.isWord &&
        settings.vocabularyHighlight &&
        Boolean(normalized) &&
        vocabularyWordSet.has(vocabularyKey(normalized));
      const state = hasTimed ? states[index] : undefined;
      return (
        <Text
          key={`overlay-token-${index}`}
          style={{
            color: overlayOriginalColor,
            ...(state === 'current'
              ? {
                  backgroundColor: 'rgba(255,255,255,0.24)',
                  borderRadius: 5,
                  paddingHorizontal: 2,
                  overflow: 'hidden' as const,
                }
              : null),
            ...(inVocabulary
              ? { textDecorationLine: 'underline' as const }
              : null),
          }}
        >
          {token.text}
        </Text>
      );
    });
  }

  const transcript = (
    <TranscriptList
      cues={cues}
      activeIndex={activeIndex}
      activeCueIndexRef={activeCueIndexRef}
      visibleCueRange={visibleCueRange}
      transcriptTranslationStyle={transcriptTranslationStyle}
      transcriptTranslationLineHeight={transcriptTranslationLineHeight}
      settings={settings}
      cueSourceLinesRef={cueSourceLinesRef}
      sentenceFavorites={sentenceFavorites}
      videoId={videoId}
      activeCueRef={activeCueRef}
      cueRowRefsRef={cueRowRefsRef}
      cueHeightsRef={cueHeightsRef}
      cueHeightStatsRef={cueHeightStatsRef}
      playing={playing}
      showOriginal={showOriginal}
      transcriptOriginalStyle={transcriptOriginalStyle}
      originalFont={originalFont}
      vocabularyWordSet={vocabularyWordSet}
      subtitleOriginalColor={subtitleOriginalColor}
      subtitleTranslationColor={subtitleTranslationColor}
      theme={theme}
      translationPlaceholder={translationPlaceholder}
      skeletonColor={skeletonColor}
      showTranslation={showTranslation}
      translationFont={translationFont}
      scrollRef={scrollRef}
      getTranscriptItemLayout={getTranscriptItemLayout}
      fontSize={fontSize}
      subtitleMode={subtitleMode}
      transcriptOffsetRef={transcriptOffsetRef}
      transcriptBounceClampRef={transcriptBounceClampRef}
      pendingScrollRef={pendingScrollRef}
      followingTranscriptRef={followingTranscriptRef}
      setFollowingTranscript={setFollowingTranscript}
      maybeResumeTranscriptFollow={maybeResumeTranscriptFollow}
      transcriptContentHeightRef={transcriptContentHeightRef}
      transcriptInitializedRef={transcriptInitializedRef}
      scrollTranscriptToActive={scrollTranscriptToActive}
      transcriptViewportRef={transcriptViewportRef}
      onTranscriptViewableItemsChanged={onTranscriptViewableItemsChanged}
      transcriptViewabilityConfig={transcriptViewabilityConfig}
      captionLoading={captionLoading}
      captionIssue={captionIssue}
      retryCaptions={retryCaptions}
      followingTranscript={followingTranscript}
      activeCue={activeCue}
      resumeTranscriptFollow={resumeTranscriptFollow}
      progressRef={progressRef}
      rateRef={rateRef}
      lastTimeReportAtRef={lastTimeReportAtRef}
      rowActionsRef={transcriptRowActionsRef}
      transcriptLayoutRef={transcriptLayoutRef}
      TRANSCRIPT_CONTENT_PADDING_TOP={TRANSCRIPT_CONTENT_PADDING_TOP}
    />
  );


  const listeningOriginalLabel =
    listeningOriginalMode === 'always'
      ? tr("一开始就显示")
      : listeningOriginalMode === 'after'
        ? tr("听完自动显示")
        : tr("听完轻点显示");
  const listeningTranslationLabel =
    listeningTranslationMode === 'always'
      ? tr("始终显示")
      : listeningTranslationMode === 'together'
        ? tr("和原文一起")
        : tr("轻点显示");
  const listeningFontLabel = `${listeningFontSize}px`;
  const precisionWords = precisionCue
    ? precisionCue.text.split(/\s+/).filter(Boolean)
    : [];
  const precisionTextSize = listeningOriginalStyle.fontSize;
  const precisionTextLineHeight =
    listeningOriginalStyle.lineHeight ?? Math.round(precisionTextSize * 1.4);
  const precisionMaskHeight = precisionTextSize;
  const precisionMaskRadius = 8;
  const precisionMaskColumnGap = Math.max(5, Math.round(precisionTextSize * 0.28));
  const precisionMaskRowGap = Math.max(
    7,
    precisionTextLineHeight - precisionMaskHeight
  );

  const blindCard = (
    <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 2 }}>
      <Pressable
        onPress={revealPrecisionText}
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
            {formatTime(precisionElapsed)}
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
              {tr("精听")}{precisionPass}/{listeningRepeatCount}
            </Text>
          </View>
        </View>

        {precisionCue ? (
          <View style={{ flex: 1, marginTop: 22 }}>
            <Animated.View style={{ flex: 1, opacity: precisionContentOpacity }}>
            {blindReveal ? (
              <Text
                style={{
                  color: subtitleOriginalColor ?? theme.colors.text,
                  fontSize: listeningOriginalStyle.fontSize,
                  lineHeight: listeningOriginalStyle.lineHeight,
                  fontFamily: originalFont,
                  fontWeight: listeningOriginalStyle.fontWeight,
                }}
              >
                {precisionCue.text}
              </Text>
            ) : (
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  columnGap: precisionMaskColumnGap,
                  rowGap: precisionMaskRowGap,
                }}
              >
                {precisionWords.map((word, index) => (
                  <View
                    key={`${word}-${index}`}
                    style={{
                      height: precisionMaskHeight,
                      minWidth: precisionMaskHeight,
                      justifyContent: 'center',
                      borderRadius: precisionMaskRadius,
                      backgroundColor: theme.colors.border,
                    }}
                  >
                    <Text
                      accessible={false}
                      importantForAccessibility="no-hide-descendants"
                      numberOfLines={1}
                      style={{
                        opacity: 0,
                        fontSize: listeningOriginalStyle.fontSize,
                        lineHeight: listeningOriginalStyle.lineHeight,
                        fontFamily: originalFont,
                        fontWeight: listeningOriginalStyle.fontWeight,
                      }}
                    >
                      {word}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {precisionTranslationVisible && precisionCue.translation ? (
              <Text
                style={{
                  color:
                    subtitleTranslationColor ?? theme.colors.textSecondary,
                  fontSize: listeningTranslationStyle.fontSize,
                  lineHeight: listeningTranslationStyle.lineHeight,
                  marginTop: blindReveal ? 14 : 24,
                  fontFamily: translationFont,
                  fontWeight: listeningTranslationStyle.fontWeight,
                }}
              >
                {precisionCue.translation}
              </Text>
            ) : null}

            {!blindReveal || !precisionTranslationVisible ? (
              <Text
                style={{
                  color: theme.colors.textTertiary,
                  fontSize: 12,
                  marginTop: 22,
                }}
              >
                {!blindReveal
                  ? precisionTranslationVisible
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

  const ratePercent = Math.max(
    0,
    Math.min(100, ((rate - RATE_MIN) / (RATE_MAX - RATE_MIN)) * 100)
  );

  const rateSheetOverlay = () => (
    <View style={[styles.rateSheetMask, realFs && styles.rateSheetMaskLandscape]}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.rateSheetBackdrop, { opacity: rateSheetOpacity }]}
      />
      <Pressable feedback="none" style={StyleSheet.absoluteFill} onPress={() => setRateSheet(false)} />
      <Animated.View
        onLayout={handleRateSheetLayout}
        style={[
          styles.rateSheetCard,
          realFs && styles.rateSheetCardLandscape,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            paddingBottom: Math.max(18, viewInsets.bottom + 10),
            transform: realFs
              ? [{ scale: rateSheetScale }]
              : [{ translateY: rateSheetTranslateY }],
          },
        ]}
      >
        <View style={[styles.sheetHandle, { backgroundColor: theme.colors.border }]} />
        <Text style={[styles.rateSheetTitle, { color: theme.colors.text }]}>{tr("调节播放速度")}</Text>
        <View style={styles.ratePresetRow}>
          {RATE_PRESETS.map((preset) => {
            const active = Math.abs(rate - preset) < 0.001;
            return (
              <Pressable
                key={preset}
                onPress={() => applyRate(preset)}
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
              rateTrackWidthRef.current = event.nativeEvent.layout.width;
            }}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={(event) => {
              const width = rateTrackWidthRef.current;
              if (width <= 0) return;
              applyRate(
                RATE_MIN +
                  (event.nativeEvent.locationX / width) * (RATE_MAX - RATE_MIN)
              );
            }}
            onResponderMove={(event) => {
              const width = rateTrackWidthRef.current;
              if (width <= 0) return;
              applyRate(
                RATE_MIN +
                  (event.nativeEvent.locationX / width) * (RATE_MAX - RATE_MIN)
              );
            }}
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
                {
                  left: `${ratePercent}%`,
                  backgroundColor: theme.colors.primary,
                },
              ]}
            />
          </View>
          <Text style={[styles.rateEndLabel, { color: theme.colors.textSecondary }]}>2x</Text>
        </View>
        <Text style={[styles.rateValueLabel, { color: theme.colors.text }]}>{rateLabel}</Text>
      </Animated.View>
    </View>
  );

  const qualitySheetOverlay = () => (
    <View style={[styles.rateSheetMask, realFs && styles.rateSheetMaskLandscape]}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.rateSheetBackdrop, { opacity: qualitySheetOpacity }]}
      />
      <Pressable feedback="none" style={StyleSheet.absoluteFill} onPress={() => setQualitySheet(false)} />
      <Animated.View
        onLayout={handleQualitySheetLayout}
        style={[
          styles.rateSheetCard,
          realFs && styles.rateSheetCardLandscape,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            paddingBottom: Math.max(18, viewInsets.bottom + 10),
            transform: realFs
              ? [{ scale: qualitySheetScale }]
              : [{ translateY: qualitySheetTranslateY }],
          },
        ]}
      >
        <View style={[styles.sheetHandle, { backgroundColor: theme.colors.border }]} />
        <Text style={[styles.rateSheetTitle, { color: theme.colors.text }]}>{tr("当前视频画质")}</Text>
        <View style={styles.qualityOptionRow}>
          {qualitySheetOptions.map((option) => {
            const active = qualitySelectedValue === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => applyQualityPref(option.value)}
                tone={active ? 'onColor' : 'surface'}
                style={[
                  styles.qualityPreset,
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
                  numberOfLines={1}
                  allowFontScaling={false}
                  style={{
                    color: active ? theme.colors.onPrimary : theme.colors.textSecondary,
                    fontSize: 12.5,
                    fontWeight: '800',
                  }}
                >
                  {tr(option.label)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.rateValueLabel, { color: theme.colors.textSecondary, fontSize: 12 }]}>
          {availableQualities.length
            ? tr("当前播放：{quality}", { quality: qualityChipLabel })
            : tr("当前播放：{quality} · 正在获取可用画质…", { quality: qualityChipLabel })}
        </Text>
        <Text style={[styles.qualityHintText, { color: theme.colors.textTertiary }]}>
          {tr("这里只影响当前视频；自动选择或所有视频固定画质，请到「我的 → 播放设置」设置。视频不支持所选档位时会自动选择最接近的可用画质。")}</Text>
      </Animated.View>
    </View>
  );

  const videoBlock = (
    <VideoStage
      videoId={videoId}
      hideVideo={hideVideo}
      stageRect={stageRect}
      screenSize={{ width: screenW, height: screenH }}
      windowSize={viewSize}
      fullscreen={fullscreenLayout}
      nativeVideo={nativeVideo}
      webRef={webRef}
      webUrl={webUrl}
      injectedJavaScript={playerBridgeScript(
        startAtRef.current,
        qualityPrefRef.current,
        settings.playerGestures !== false,
        webRecovery?.paused === true,
        webBridgeStartPreset
      )}
      handleMessage={handleMessage}
      onLoadStart={handleWebViewLoadStart}
      onLoadEnd={handleWebViewLoadEnd}
      onError={handleWebViewError}
      onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
      videoTappable={videoTappable}
      handleVideoStageTap={handleVideoStageTap}
      gestureEnabled={settings.playerGestures !== false}
      onGestureSeek={handleGestureSeek}
      onGestureRateHoldStart={handleGestureRateHoldStart}
      onGestureRateHoldEnd={handleGestureRateHoldEnd}
      videoLoading={videoLoading}
      posterVisible={videoPosterVisible}
      posterUrl={initialPoster}
      posterFailed={posterFailed}
      setPosterFailed={setPosterFailed}
      controlsVisible={controlsVisible}
      showVideoBuffering={showVideoBuffering}
      togglePlay={togglePlay}
      playing={playing}
      qualityChipLabel={qualityChipLabel}
      openQualitySheet={openQualitySheet}
      handleFullscreen={handleFullscreen}
      videoProblem={videoProblem}
      retry={retry}
      videoIssue={videoIssue}
      blindMode={blindMode}
      adShowing={adShowing}
      videoLoadIssue={videoLoadIssue}
    />
  );

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: fullscreenLayout ? '#000000' : theme.colors.playerBg },
      ]}
    >
      <StatusBar hidden={immersive} style={immersive || theme.dark ? 'light' : 'dark'} />

      <View
        style={[
          styles.portraitLayer,
          { backgroundColor: theme.colors.playerBg, opacity: fullscreenLayout ? 0 : 1 },
        ]}
        pointerEvents={fullscreenLayout ? 'none' : 'auto'}
      >
      <View
        style={[
          styles.header,
          { paddingTop: headerPadTop },
        ]}
      >
        {blindMode ? (
          <>
            <Pressable
              style={[styles.headerPlain, { width: 76, flexDirection: 'row', gap: 3 }]}
              onPress={exitPrecision}
              hitSlop={10}
            >
              <Ionicons name="arrow-back" size={23} color={theme.colors.text} />
              <Text style={{ color: theme.colors.text, fontSize: 14, fontWeight: '600' }}>
                {tr("退出")}</Text>
            </Pressable>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <View
                style={{
                  backgroundColor: theme.colors.surfaceAlt,
                  ...radiusStyle(RADIUS.pill),
                  paddingHorizontal: 16,
                  paddingVertical: 7,
                }}
              >
                <Text style={{ color: theme.colors.text, fontSize: 13, fontWeight: '700' }}>
                  {precisionPosition} / {cues.length}
                </Text>
              </View>
            </View>
            <Pressable
              style={styles.headerPlain}
              onPress={openListeningSettings}
              hitSlop={10}
            >
              <Ionicons name="ellipsis-vertical" size={22} color={theme.colors.text} />
            </Pressable>
          </>
        ) : (
          <>
            <Pressable style={styles.headerPlain} onPress={leavePlayer} hitSlop={10}>
              <Ionicons name="arrow-back" size={23} color={theme.colors.text} />
            </Pressable>
            <View style={{ flex: 1, minWidth: 0, alignItems: 'center', paddingHorizontal: 6 }}>
              {!hideTitle ? (
                showMetaSkeleton ? (
                  <PlayerHeaderMetaSkeleton />
                ) : (
                  <>
                  <Text
                    style={[styles.headerTitle, { color: theme.colors.text }]}
                    numberOfLines={1}
                  >
                    {displayTitle}
                  </Text>
                  {displayAuthor || showTranslationHeader ? (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        maxWidth: '100%',
                        marginTop: 2,
                      }}
                    >
                      {displayAuthor ? (
                        <Text
                          style={[
                            styles.headerSubtitle,
                            { color: theme.colors.textTertiary, marginTop: 0, flexShrink: 1 },
                          ]}
                          numberOfLines={1}
                        >
                          {displayAuthor}
                        </Text>
                      ) : null}
                      {showTranslationHeader ? (
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.headerProvider,
                            { color: theme.colors.textTertiary, flexShrink: 1 },
                            displayAuthor ? { marginLeft: 5 } : null,
                          ]}
                        >
                          {displayAuthor ? '· ' : ''}{tr("译 ·")}{translationHeaderLabel}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                  </>
                )
              ) : showTranslationHeader ? (
                <Text
                  numberOfLines={1}
                  style={[styles.headerProvider, { color: theme.colors.textTertiary }]}
                >
                  {tr("译 ·")}{translationHeaderLabel}
                </Text>
              ) : null}
            </View>
            <Pressable
              style={styles.headerPlain}
              onPress={openMainSettings}
              hitSlop={10}
            >
              <Ionicons name="ellipsis-vertical" size={22} color={theme.colors.text} />
            </Pressable>
          </>
        )}
      </View>

      <View
        style={[
          styles.videoFrame,
          hideVideo ? styles.videoFrameHidden : { aspectRatio: 16 / 9 },
        ]}
        onLayout={(event) => {
          if (fullscreenLayout) return;
          const { x: layoutX, y: layoutY, width, height } = event.nativeEvent.layout;
          if (width <= 0 || height <= 0) return;
          setStageRect((current) =>
            Math.abs(current.x - layoutX) < 0.5 &&
            Math.abs(current.y - layoutY) < 0.5 &&
            Math.abs(current.width - width) < 0.5 &&
            Math.abs(current.height - height) < 0.5
              ? current
              : { x: layoutX, y: layoutY, width, height }
          );
        }}
      />

      {!hideVideo ? (
        <View
          pointerEvents="none"
          style={[
            styles.videoBottomGap,
            blindMode && styles.precisionVideoGap,
            { backgroundColor: theme.colors.playerBg },
          ]}
        />
      ) : null}

      <View style={{ flex: 1 }}>
        {blindMode ? (
          <View
            style={{
              paddingHorizontal: PLAYER_GUTTER,
              // The progress rail is 3dp high inside a 22dp touch area.
              // With the precision-only 6.5dp video gap and the 4dp card
              // padding, 2.5dp bottom padding leaves 16dp above and below
              // the rail. The remaining height goes to the precision card.
              paddingBottom: 2.5,
            }}
          >
            <PlayerProgressRail
              variant="portrait"
              showTimeRow={false}
              current={current}
              duration={duration}
              bufferedStart={bufferedStart}
              bufferedEnd={bufferedEnd}
              pointerEventsNone={blindMode || adShowing}
              railBorderColor={theme.colors.borderStrong}
              primaryColor={theme.colors.primary}
              timeTextColor={theme.colors.textTertiary}
              controlRef={seekRailControlRef}
              onSeekingChange={handleRailSeekingChange}
              onCommitSeek={handleRailCommitSeek}
              onKeepControlsVisible={handleRailKeepControlsVisible}
            />
          </View>
        ) : null}
        {blindMode ? (
          blindCard
        ) : (
          <>
            {transcriptVisible ? transcript : null}
          </>
        )}
        {controls}
      </View>
      </View>

      {videoBlock}
      {landscapeOverlay}

      {realFs ? (
        <View
          pointerEvents="box-none"
          style={[StyleSheet.absoluteFill, { zIndex: 70 }]}
        >
          {rateSheetMounted ? rateSheetOverlay() : null}
          {qualitySheetMounted ? qualitySheetOverlay() : null}
          {modeMenuTransition.mounted ? modeMenuOverlay() : null}
          {sheetMounted ? sheetOverlay() : null}
        </View>
      ) : (
        <>
          {rateSheetMounted ? rateSheetOverlay() : null}
          {qualitySheetMounted ? qualitySheetOverlay() : null}
          {modeMenuTransition.mounted ? modeMenuOverlay() : null}
          {sheetMounted ? sheetOverlay() : null}
        </>
      )}
      <WordLookupSheet
        visible={Boolean(wordCard)}
        word={wordCard?.word ?? ''}
        phoneticUs={wordCard?.phoneticUs}
        phoneticUk={wordCard?.phoneticUk}
        meaning={wordCard?.meaning}
        loading={wordCard?.loading}
        error={wordCard?.error}
        sentence={wordCard?.sentence}
        isSaved={
          wordCard
            ? vocabulary.some(
                (entry) =>
                  vocabularyKey(entry.word) === vocabularyKey(wordCard.word)
              )
            : false
        }
        aiDetail={wordCard?.aiDetail}
        aiLoading={wordCard?.aiLoading}
        aiError={wordCard?.aiError}
        onClose={() => {
          wordLookupSeqRef.current += 1;
          setWordCard(null);
          try {
            Speech.stop();
          } catch {}
        }}
        onSpeak={() => {
          if (wordCard) speakWord(wordCard.word);
        }}
        onReplay={replayWordCardCue}
        onToggleSave={toggleWordSave}
        onAnalyze={() => {
          const targetCue = wordCard ? cues[wordCard.cueIndex] ?? null : null;
          setWordCard(null);
          void analyzeCue(targetCue);
        }}
        onAiDetail={() => {
          void requestAiWordDetail();
        }}
        onRetry={() => {
          const targetCue = wordCard ? cues[wordCard.cueIndex] : null;
          if (wordCard && targetCue) {
            void handleWordLongPress(targetCue, wordCard.cueIndex, wordCard.word);
          }
        }}
      />
    </View>
  );

  function modeMenuOverlay() {
    const menuWidth = 168;
    return (
      <View style={styles.modeMask}>
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.modeBackdrop, { opacity: modeMenuTransition.opacity }]}
        />
        <Pressable feedback="none" style={StyleSheet.absoluteFill} onPress={() => setModeMenu(false)} />
        <Animated.View
          style={[
            styles.modePopover,
            {
              left: modeAnchor.left,
              width: menuWidth,
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
            },
            modeAnchor.top !== undefined
              ? { top: modeAnchor.top }
              : { bottom: modeAnchor.bottom ?? 100 },
            modeMenuTransition.animatedStyle,
          ]}
        >
          {SUBTITLE_MODE_OPTIONS.map((option) => {
            const active = subtitleMode === option.id;
            return (
              <Pressable
                key={option.id}
                onPress={() => setSubtitleMode(option.id)}
                style={[
                  styles.modeRow,
                  active && { backgroundColor: theme.colors.primarySoft },
                ]}
              >
                <Ionicons
                  name={option.icon}
                  size={19}
                  color={active ? theme.colors.primary : theme.colors.textSecondary}
                />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.modeRowLabel,
                    {
                      color: active ? theme.colors.primary : theme.colors.text,
                      fontWeight: active ? '800' : '600',
                    },
                  ]}
                >
                  {tr(option.label)}
                </Text>
                {active ? (
                  <SheetCheck size={17} color={theme.colors.primary} />
                ) : null}
              </Pressable>
            );
          })}
        </Animated.View>
      </View>
    );
  }

  function sheetOverlay() {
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
        pointerEvents="box-none"
      >
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.sheetBackdrop, { opacity: sheetOpacity }]}
        />
        <Pressable feedback="none" style={StyleSheet.absoluteFill} onPress={() => setSheet(false)} />
        <Animated.View
          onLayout={handleSheetLayout}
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
            }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 8 }}
            keyboardShouldPersistTaps="handled"
          >
            {sheetPanel === 'main' ? (
              <PlayerMainSettingsPanel
                realFs={realFs}
                interfaceLang={settings.interfaceLang}
                settings={settings}
                fontSize={fontSize}
                landscapeFontSize={landscapeFontSize}
                subtitlePosition={subtitlePosition}
                showTranslation={showTranslation}
                hideVideo={hideVideo}
                hideTitle={hideTitle}
                karaokeHasTokens={Boolean(activeCue?.tokens?.length)}
                cueCount={cues.length}
                sleepLabel={
                  sleepPreset == null
                    ? tr("关闭")
                    : sleepDeadlineAt != null
                      ? formatSleepRemaining(sleepRemainingMs)
                      : tr("本集结束")
                }
                vocabularyCount={vocabulary.length}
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
                {!cues.length ? (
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
                  {cues.length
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
                  disabled={exporting || !cues.length}
                  style={{
                    marginTop: 14,
                    height: 44,
                    borderRadius: RADIUS.control,
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexDirection: 'row',
                    gap: 7,
                    backgroundColor: theme.colors.primary,
                    opacity: exporting || !cues.length ? 0.55 : 1,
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


  function setFontSizeForTarget(target: FontSizeTarget, next: number) {
    const profile = FONT_SIZE_PROFILES[target];
    const size = Math.min(profile.max, Math.max(profile.min, Math.round(next)));
    patchSettings({
      subtitle: {
        ...settings.subtitle,
        ...(target === 'landscape'
          ? { landscapeFontSize: size }
          : target === 'listening'
            ? { listeningFontSize: size }
            : { fontSize: size }),
      },
    });
  }

  // 字幕加载超时后的“重试”：跳过缓存重新拉一次字幕，不删除已有缓存。
  function retryCaptions() {
    setCaptionLoadIssue(null);
    setStatus('loading', tr("正在读取字幕…"));
    setCaptionForceReload(true);
    setCaptionReloadToken((value) => value + 1);
  }

  async function retranslate() {
    if (!videoId) {
      playerToast.info(tr("没有可重新翻译的字幕"));
      return;
    }
    setStatus('loading', tr("正在重新加载字幕…"));
    try {
      // "Retranslate" means a genuinely fresh run: drop both the cached
      // source captions and every saved batch for this video, then reload.
      await clearCachedCaptions(videoId, learningLang);
      await removeKeysByPrefix(`cues:v3:${videoId}:`);
      await removeKeysByPrefix(`cues:v4:${videoId}:`);
      setSourceCues([]);
      setTranslatedCues(null);
      setTrackKey('');
      setProviderLabel('');
      setCaptionForceReload(true);
      setCaptionReloadToken((value) => value + 1);
    } catch (error) {
      setStatus('reloadFailed', tr("重新加载失败：{message}", { message: error instanceof Error ? error.message : String(error) }));
    }
  }
}