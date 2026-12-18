import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Speech from 'expo-speech';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import { ReactNode, forwardRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import Reanimated, {
  Easing as ReanimatedEasing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { WebView, WebViewMessageEvent } from 'react-native-webview';

import { getSettings, SENTENCE_FAVORITE_LIMIT, useAppStore } from '@/src/core/store';
import { findCueIndexAt } from '@/src/core/cueIndex';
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
import { providerDisplayName, translateCueList } from '@/src/core/translate';
import { consumeProviderFallbackNotice } from '@/src/core/translate/engineHealth';
import { lookupWord } from '@/src/core/wordLookup';
import { explainWordWithAi } from '@/src/core/wordDetail';
import {
  createWordEntry,
  normalizeWord,
  vocabularyKey,
} from '@/src/core/vocabulary';
import {
  buildVocabularyWordSet,
  cueWordTokens,
  tokenKaraokeState,
} from '@/src/core/srs';
import { searchCues } from '@/src/core/cueSearch';
import {
  buildSubtitleExport,
  countExportableCues,
  subtitleExportFilename,
  type SubtitleExportFormat,
  type SubtitleExportMode,
} from '@/src/core/subtitleExport';
import {
  formatAbRange,
  normalizeAbRange,
  shouldLoopBack,
} from '@/src/core/abLoop';
import {
  formatSleepRemaining,
  shouldPauseForEndOfVideo,
  sleepDeadline,
  sleepTimerLabel,
  type SleepTimerPreset,
} from '@/src/core/sleepTimer';
import { buildCloze, clozeAnswerStatus } from '@/src/core/cloze';
import { WordLookupSheet } from '@/src/ui/WordLookupSheet';
import { FollowReadRecorder } from '@/src/ui/FollowReadRecorder';
import { LAZY_TRANSLATION_ENABLED } from '@/src/core/translate/config';
import {
  createSubtitleSession,
  type SubtitleTranslationSession,
} from '@/src/core/translate/session';
import { removeKeysByPrefix } from '@/src/core/storage';
import {
  DEFAULT_QUALITY_OPTIONS,
  availableQualityOptions,
  isQualityPref,
  loadQualityOptions,
  loadQualityPref,
  normalizeAvailableLevels,
  normalizeQualityOptions,
  prefFromYouTubeLevel,
  qualityLabelForActual,
  type QualityOptions,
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
import { ORIGINAL_FONT_OPTIONS, TRANSLATION_FONT_OPTIONS } from '@/src/ui/subtitleOptions';
import { precisionPlaybackRange } from '@/src/ui/precisionRange';
import { WeightPicker } from '@/src/ui/weight-picker';
import { appAlert as Alert } from '@/src/ui/app-alert';
import { toast } from '@/src/ui/app-toast';
import { AppPressable, AppPressableProps } from '@/src/ui/app-pressable';
import { RipplePressable } from '@/src/ui/ripple-pressable';
import { CollapseIcon, LoopIcon, SpeedIcon } from '@/src/ui/player-icons';
import { CONTINUOUS_CORNER, RADIUS } from '@/src/tokens';
import { useAppTheme } from '@/src/ui/theme';
import { usePopoverTransition } from '@/src/ui/use-popover-transition';
import { SHEET_TRANSITIONS, useSheetTransition, useSwitchKnob } from '@/src/ui/motion';
import { PopIcon } from '@/src/ui/PopIcon';
import { SkeletonBlock } from '@/src/ui/Skeleton';
import { LoadTimeoutNotice } from '@/src/ui/LoadTimeoutNotice';
import {
  diagnoseLoadFailure,
  type LoadFailureKind,
} from '@/src/core/networkDiagnose';

// 视频超过这个时间还没加载好就给出超时提示和重试按钮。
const LOAD_TIMEOUT_MS = 10000;
// 原文字幕没有缓存时，5 秒还没读出来就提示并给重试按钮。
const CAPTION_LOAD_TIMEOUT_MS = 5000;


function isNetworkLikeError(error: unknown): boolean {
  const err = error as { name?: string; message?: string } | null;
  const message = String(err?.message ?? error ?? '');
  return (
    err?.name === 'TypeError' ||
    err?.name === 'HttpTimeoutError' ||
    /network request failed|failed to fetch|load failed|timed out|timeout|超时|abort/i.test(
      message
    )
  );
}

type LoadIssueCopy = {
  icon: 'wifi-off' | 'timer-outline';
  title: string;
  message: string;
};

function videoIssueCopy(kind: LoadFailureKind): LoadIssueCopy {
  if (kind === 'offline') {
    return {
      icon: 'wifi-off',
      title: '网络未连接',
      message: '请检查 Wi-Fi 或移动数据后重试。',
    };
  }
  if (kind === 'blocked') {
    return {
      icon: 'wifi-off',
      title: '视频加载超时',
      message: '连不上 YouTube，请检查网络或 VPN 后重试。',
    };
  }
  return {
    icon: 'timer-outline',
    title: '视频加载超时',
    message: '网络较慢，视频还没加载出来，请稍后重试。',
  };
}

function captionIssueCopy(kind: LoadFailureKind): LoadIssueCopy {
  if (kind === 'offline') {
    return {
      icon: 'wifi-off',
      title: '字幕加载失败',
      message: '网络未连接',
    };
  }
  if (kind === 'blocked') {
    return {
      icon: 'wifi-off',
      title: '字幕加载失败',
      message: '连不上 YouTube，请检查网络或 VPN',
    };
  }
  return {
    icon: 'timer-outline',
    title: '字幕加载失败',
    message: '网络较慢，请稍后重试',
  };
}

const PlayerPressable = forwardRef<any, AppPressableProps>((props, ref) => (
  <AppPressable {...props} pressableRef={ref} tone={props.tone ?? 'surface'} />
));
PlayerPressable.displayName = 'PlayerPressable';
const Pressable = PlayerPressable;

// Keep player feedback above the control bar instead of covering it.
const PLAYER_TOAST_OFFSET = { bottomOffset: 120 };
const playerToast = {
  success: (message: string) => toast.success(message, PLAYER_TOAST_OFFSET),
  info: (message: string) => toast.info(message, PLAYER_TOAST_OFFSET),
  error: (message: string) => toast.error(message, PLAYER_TOAST_OFFSET),
};

type CaptionStatusToast = { tone: 'info' | 'error'; message: string };

function captionStatusToast(status: string): CaptionStatusToast | null {
  if (/没有可用/.test(status)) {
    return { tone: 'info', message: '这个视频没有字幕' };
  }
  if (/^(字幕读取失败|重新加载失败)/.test(status)) {
    return { tone: 'error', message: '字幕读取失败，请稍后重试' };
  }
  if (/^部分字幕翻译失败/.test(status)) {
    return { tone: 'error', message: '部分字幕翻译失败，稍后会自动重试' };
  }
  if (/^翻译失败/.test(status)) {
    return { tone: 'error', message: '字幕翻译失败，请稍后重试' };
  }
  return null;
}

function sentenceModeLabel(mode: 'smart' | 'whole' | 'ai'): string {
  if (mode === 'ai') return 'AI 断句';
  if (mode === 'whole') return '整句';
  return '智能断句';
}

const radiusStyle = (radius: number) => ({
  borderRadius: radius,
  ...CONTINUOUS_CORNER,
});

// Portrait player gutter: keeps the back arrow, video, timestamps,
// transcript text and progress bar on one left edge.
const PLAYER_GUTTER = 20;
// The player surface sits inside its own dark stage; 16 keeps the video
// visibly rounded without making the picture feel like a small card.
const PLAYER_VIDEO_RADIUS = 14;
const TRANSCRIPT_CONTENT_PADDING_TOP = 0;
const CONTROLS_HIDE_DELAY_MS = 3000;
const SEEK_GRAB_RADIUS = 22;
const SEEK_CONFIRM_TIMEOUT_MS = 900;

function CueFade(props: {
  active: boolean;
  paused: boolean;
  visible: boolean;
  past: boolean;
  children: ReactNode;
}) {
  if (!props.visible) {
    return (
      <View style={{ opacity: 0.7 }}>
        {props.children}
      </View>
    );
  }
  return <CueFadeAnimated {...props} />;
}

/**
 * The play triangle needs only a very slight optical nudge: its glyph bounds
 * are already close to the center, and 1/6 of the icon size overshoots to the
 * right. 1/12 keeps its visual mass a touch right of the dead center while the
 * pause glyph stays perfectly symmetric.
 */
function PlayPauseIcon({
  playing,
  size,
  color = '#FFFFFF',
}: {
  playing: boolean;
  size: number;
  color?: string;
}) {
  if (playing) {
    return <Ionicons name="pause" size={size} color={color} />;
  }
  return (
    <Ionicons
      name="play"
      size={size}
      color={color}
      style={{ transform: [{ translateX: size / 12 }] }}
    />
  );
}


function CueFadeAnimated({
  active,
  paused,
  visible,
  past,
  children,
}: {
  active: boolean;
  paused: boolean;
  visible: boolean;
  past: boolean;
  children: ReactNode;
}) {
  const opacity = useRef(
    new Animated.Value(active ? 1 : 0.7)
  ).current;
  useEffect(() => {
    const dim = 0.7;
    if (active) {
      // The incoming sentence must be fully readable as soon as it becomes
      // current. Animating it while the transcript is scrolling made it look
      // like it was still fading out after it had already reached the top.
      opacity.stopAnimation();
      opacity.setValue(1);
      return;
    }
    if (!visible) {
      // Off-screen rows snap back to the default grey, so a later fast scroll
      // always starts from grey and then fades in after they become visible.
      opacity.setValue(dim);
      return;
    }
    const target = paused ? 0.9 : dim;
    Animated.timing(opacity, {
      toValue: target,
      duration: paused ? 650 : 500,
      useNativeDriver: true,
    }).start();
  }, [active, opacity, past, paused, visible]);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

function CueTranslationSkeleton({
  text,
  color,
  height,
  lineHeight,
  marginTop,
  opacity,
  lines = 1,
}: {
  text: string;
  color: string;
  height: number;
  lineHeight: number;
  marginTop: number;
  opacity: number;
  lines?: number;
}) {
  const width = Math.max(70, Math.min(280, 30 + text.length * 3.4));
  const ratios = [1, 0.72, 0.55];
  return (
    <View
      style={{ marginTop, height: lines * lineHeight, opacity }}
      pointerEvents="none"
    >
      {Array.from({ length: lines }, (_value, index) => (
        <SkeletonBlock
          key={`bar-${index}`}
          baseColor={color}
          style={{
            width: Math.max(46, Math.round(width * ratios[index % ratios.length])),
            height,
            borderRadius: height / 2,
            marginTop: index === 0 ? 0 : lineHeight - height,
          }}
        />
      ))}
    </View>
  );
}

function TranscriptSkeleton({
  originalHeight,
  translationHeight,
  color,
}: {
  originalHeight: number;
  translationHeight: number;
  color: string;
}) {
  const translationGap = 8;
  const pairGap = 22;
  const rows = [
    { width: '86%' as const, height: originalHeight, marginTop: 0, opacity: 1 },
    {
      width: '58%' as const,
      height: translationHeight,
      marginTop: translationGap,
      opacity: 0.62,
    },
    { width: '72%' as const, height: originalHeight, marginTop: pairGap, opacity: 1 },
    {
      width: '44%' as const,
      height: translationHeight,
      marginTop: translationGap,
      opacity: 0.62,
    },
  ];
  return (
    <View
      style={styles.transcriptSkeleton}
      pointerEvents="none"
      accessibilityLabel="正在加载字幕"
    >
      {rows.map((row, index) => (
        <SkeletonBlock
          key={`transcript-skeleton-${index}`}
          baseColor={color}
          style={{
            width: row.width,
            height: Math.max(8, Math.round(row.height)),
            marginTop: row.marginTop,
            borderRadius: Math.max(8, Math.round(row.height)) / 2,
            opacity: row.opacity,
          }}
        />
      ))}
    </View>
  );
}

const AnyWebView: any = WebView;

const WATCH_UA =
  Platform.OS === 'ios'
    ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
    : 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

// 观看页 WebView 只允许停留在 YouTube 播放/登录相关域名，避免被广告或跳转带离。
const WATCH_ALLOWED_HOSTS = [
  'www.youtube.com',
  'youtube.com',
  'm.youtube.com',
  'consent.youtube.com',
  'accounts.youtube.com',
  'accounts.google.com',
  'www.google.com',
  'google.com',
  'consent.google.com',
];
const WATCH_ALLOWED_HOST_SET: ReadonlySet<string> = new Set(WATCH_ALLOWED_HOSTS);
const WATCH_ORIGIN_WHITELIST = WATCH_ALLOWED_HOSTS.map((host) => `https://${host}`);

// 取白名单内的 https 主机名（小写、去端口）；非 https、非法地址或不在白名单返回空串。
function allowedWatchHost(url: string): string {
  const match = /^https:\/\/([^/?#]+)/i.exec(String(url || ''));
  if (!match) return '';
  const host = match[1].toLowerCase().replace(/:\d+$/, '');
  return WATCH_ALLOWED_HOST_SET.has(host) ? host : '';
}


const WATCH_CSS = `
html,body,ytm-app,ytm-app-root,#page-container,#content{background:#000!important;margin:0!important;padding:0!important;overflow:hidden!important;height:100%!important;width:100%!important;}
ytm-header,ytm-header-bar,ytm-app-header,ytm-mobile-topbar-renderer,ytm-nav-bar,ytm-menu,#header,#masthead-container,
#watch7-content,.watch-main-col,
ytm-single-column-watch-next-results-renderer,ytm-watch-metadata,ytm-comments,ytm-comments-entry-point-header-renderer,
ytm-item-section-renderer,#comments,#secondary,#below,#related,#chat,#chat-container,#meta,#info,#owner,#actions,#description,
ytm-clarification-renderer,ytm-merch-shelf-renderer,ytm-donation-shelf-renderer,#ticker,ytm-miniplayer,
#player-control-container,#player-endscreen-container,#player-shorts-container,#player-thumbnail-overlay,#player-cinematics-container,
.app-promo,ytm-app-promo,#app-promo,.ytp-chrome-bottom,.ytp-gradient-bottom,.ytp-caption-window-container,
.ytp-pause-overlay,.ytp-ce-element,.ytp-ad-overlay-container,.ytp-paid-content-overlay,.ytp-share-button,
.ytp-watch-later-button,.ytp-title,.ytp-watermark,.ytp-large-play-button,.ytm-player-controls,.player-controls,
ytm-pivot-bar-renderer,ytm-pivot-bar,ytm-topbar,[class*="pivot-bar"],[class*="topbar"],[id*="watch-next"],[class*="watch-next"]{display:none!important;}
#player-base,#player-container,#player-container-id,#player-container-outer,#player-container-inner,#player,
ytm-player,.html5-video-player{position:fixed!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important;
max-width:none!important;max-height:none!important;min-height:0!important;padding:0!important;margin:0!important;z-index:2!important;}
.html5-video-container,video{width:100%!important;height:100%!important;left:0!important;top:0!important;}
video{object-fit:contain!important;background:#000!important;}
`;

function playerBridgeScript(
  startAt = 0,
  initialQuality = 'auto',
  initialQualityOptions: QualityOptions = DEFAULT_QUALITY_OPTIONS,
  gesturesEnabled = true
) {
  return `
(function(){
  try {
    var requestedStart = ${JSON.stringify(Math.max(0, Number(startAt) || 0))};
    window.__kissGesturesEnabled = ${gesturesEnabled ? 'true' : 'false'};
    var initialQuality = ${JSON.stringify(
      isQualityPref(initialQuality) ? initialQuality : 'auto'
    )};
    var initialQualityOptions = ${JSON.stringify(normalizeQualityOptions(initialQualityOptions))};
    var previous = window.__kissBridge;
    if (previous) {
      previous.alive = false;
      if (previous.timer) clearInterval(previous.timer);
      if (previous.cssTimer) clearInterval(previous.cssTimer);
      if (previous.startTimer) clearTimeout(previous.startTimer);
    }
    // Re-injections into the same document (orientation changes / Fast Refresh)
    // must keep one shared bridge object. Event listeners from the previous
    // injection still call report() and would otherwise update a detached
    // object, producing contradictory buffering states.
    var bridge = previous || {};
    window.__kissBridge = bridge;
    bridge.mode = 'mobile-watch';
    bridge.alive = true;
    bridge.wantPlay = previous ? previous.wantPlay : true;
    bridge.userPaused = previous ? previous.userPaused : false;
    bridge.frameReady = previous ? !!previous.frameReady : false;
    bridge.buffering = previous ? !!previous.buffering : false;
    bridge.timer = null;
    bridge.cssTimer = null;
    bridge.startTimer = null;
    bridge.videoRef = previous ? previous.videoRef : null;
    bridge.captionCache = previous ? previous.captionCache : null;
    bridge.startAt = requestedStart;
    bridge.startApplied =
      requestedStart <= 0 ||
      (previous &&
        previous.startAt === requestedStart &&
        !!previous.startApplied);
    bridge.pauseAtTimer = previous ? previous.pauseAtTimer : null;
    bridge.pauseAtTarget = previous ? previous.pauseAtTarget : -1;
    bridge.pauseAtSawBeforeEnd = previous
      ? !!previous.pauseAtSawBeforeEnd
      : false;
    bridge.problemCheckTimer = previous ? previous.problemCheckTimer || null : null;
    bridge.problemCheckCount = previous ? previous.problemCheckCount || 0 : 0;
    bridge.problemReported = previous ? !!previous.problemReported : false;
    bridge.problemCheckUrl = previous ? previous.problemCheckUrl || '' : '';
    bridge.qualityPref = previous && previous.qualityPref ? previous.qualityPref : initialQuality;
    bridge.qualityOptions = initialQualityOptions;
    bridge.qualityApplied = previous ? previous.qualityApplied || '' : '';
    bridge.qualityWasFixed = previous ? !!previous.qualityWasFixed : false;
    bridge.lastQualityApplyAt = 0;
    bridge.qualityChangedOnceForVideo = false;
    bridge.availableQualities = previous && Array.isArray(previous.availableQualities) ? previous.availableQualities : [];
    bridge.lastAvailableCheckAt = 0;
    bridge.lastReportAt = previous && previous.lastReportAt ? previous.lastReportAt : 0;
    function injectCss(){
      try {
        var old = document.getElementById('kiss-watch-css');
        if (old) return;
        var style = document.createElement('style');
        style.id = 'kiss-watch-css';
        style.textContent = ${JSON.stringify(WATCH_CSS)};
        (document.head || document.documentElement).appendChild(style);
      } catch(e) {}
    }
    injectCss();
    bridge.cssTimer = setInterval(injectCss, 3000);
    function send(payload){
      try { window.ReactNativeWebView.postMessage(JSON.stringify(payload)); } catch(e) {}
    }
    function getPlayer(){
      return document.getElementById('movie_player') || document.querySelector('.html5-video-player');
    }
    function getVideo(){
      // Scope to the real watch player and prefer YouTube's main video element.
      // The page can keep preview/ad/mini-player <video> elements around; using
      // the first document-level video makes pause/play target the wrong one.
      try {
        var p = getPlayer();
        if (p && p.querySelector) {
          var main = p.querySelector('video.html5-main-video');
          if (main) return main;
          var videos = p.querySelectorAll('video');
          var best = null;
          var bestArea = 0;
          for (var i = 0; i < videos.length; i++) {
            var candidate = videos[i];
            var rect = candidate.getBoundingClientRect
              ? candidate.getBoundingClientRect()
              : { width: 0, height: 0 };
            var area = Math.max(0, rect.width) * Math.max(0, rect.height);
            if (area > bestArea) {
              bestArea = area;
              best = candidate;
            }
          }
          if (best) return best;
        }
      } catch(e) {}
      return document.querySelector('#movie_player video') || document.querySelector('video');
    }
    function pageText(){
      try {
        return String((document.body && document.body.innerText) || '').toLowerCase();
      } catch(e) {
        return '';
      }
    }
    function hasUnavailableText(text){
      return text.indexOf('video unavailable') >= 0 ||
        text.indexOf('playback on other websites has been disabled') >= 0 ||
        text.indexOf('this video is unavailable') >= 0 ||
        text.indexOf('error 101') >= 0 ||
        text.indexOf('error 150') >= 0 ||
        text.indexOf('error 153') >= 0 ||
        text.indexOf('此视频不可用') >= 0 ||
        text.indexOf('视频不可用') >= 0 ||
        text.indexOf('无法播放此视频') >= 0 ||
        text.indexOf('该视频无法播放') >= 0 ||
        text.indexOf('视频无法播放') >= 0;
    }
    function reportVideoProblem(reason){
      if (bridge.problemReported || !bridge.alive) return;
      bridge.problemReported = true;
      if (bridge.problemCheckTimer) {
        clearTimeout(bridge.problemCheckTimer);
        bridge.problemCheckTimer = null;
      }
      var v = getVideo();
      var p = getPlayer();
      var state = -1;
      try { state = p && p.getPlayerState ? p.getPlayerState() : -1; } catch(e) {}
      var text = pageText();
      send({
        type: 'problem',
        reason: reason || 'unavailable',
        state: state,
        code: v && v.error ? v.error.code : 0,
        text: text.slice(0, 160)
      });
    }
    function confirmVideoProblem(){
      if (bridge.problemReported || !bridge.alive) return;
      if (hasUnavailableText(pageText())) {
        reportVideoProblem('unavailable-text');
        return;
      }
      var current = getVideo();
      // The page may swap the <video> element while loading (ads, previews or
      // a format retry). Only report once the same failure survives checks.
      if (current && !current.error) return;
      bridge.problemCheckCount += 1;
      if (bridge.problemCheckCount > 2) {
        reportVideoProblem(current ? 'video-error' : 'missing-video');
        return;
      }
      if (bridge.problemCheckTimer) clearTimeout(bridge.problemCheckTimer);
      bridge.problemCheckTimer = setTimeout(function(){
        bridge.problemCheckTimer = null;
        confirmVideoProblem();
      }, 1800);
    }
    function scheduleInitialProblemCheck(){
      var href = '';
      try { href = String(location.href); } catch(e) {}
      if (bridge.problemCheckUrl === href) return;
      bridge.problemCheckUrl = href;
      setTimeout(function(){
        if (bridge.problemReported || !bridge.alive) return;
        if (hasUnavailableText(pageText())) {
          reportVideoProblem('unavailable-text');
          return;
        }
        var current = getVideo();
        // A cued player (state 5) or a still-loading page is not an error.
        if (current && !current.error) return;
        bridge.problemCheckCount = 2;
        if (bridge.problemCheckTimer) clearTimeout(bridge.problemCheckTimer);
        bridge.problemCheckTimer = setTimeout(function(){
          bridge.problemCheckTimer = null;
          confirmVideoProblem();
        }, 1800);
      }, 6500);
    }
    function isAdShowing(){
      try {
        var p = getPlayer();
        if (p && p.classList && p.classList.contains('ad-showing')) return true;
        if (p && p.querySelector) {
          var skip = p.querySelector('.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button');
          if (skip) {
            var rect = skip.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) return true;
          }
        }
      } catch(e) {}
      return false;
    }
    var audioFixTimer = null;
    function unmuteOverlay(){
      try {
        var selectors = [
          '.ytp-unmute',
          '.ytp-unmute-button',
          'button[aria-label="取消静音"]',
          'button[aria-label="Unmute"]',
          'button[aria-label*="取消静音"]',
          'button[aria-label*="Unmute"]'
        ];
        for (var i = 0; i < selectors.length; i++) {
          var el = document.querySelector(selectors[i]);
          if (el && el.getClientRects().length) {
            el.click();
            return true;
          }
        }
      } catch(e) {}
      return false;
    }
    function ensureAudio(){
      var v = getVideo();
      var p = getPlayer();
      if (!v) return false;
      try { if (v.muted) v.muted = false; } catch(e) {}
      try { if (v.volume < 0.99) v.volume = 1; } catch(e) {}
      try { if (p && p.unMute) p.unMute(); } catch(e) {}
      try { if (p && p.setVolume) p.setVolume(100); } catch(e) {}
      return unmuteOverlay();
    }
    function availableAudioTracks(){
      var p = getPlayer();
      try {
        if (p && typeof p.getAvailableAudioTracks === 'function') {
          return p.getAvailableAudioTracks() || [];
        }
        if (p && typeof p.getAudioTracks === 'function') {
          return p.getAudioTracks() || [];
        }
        if (p && typeof p.getOptions === 'function') {
          return p.getOptions('audio', 'tracklist') || [];
        }
      } catch(e) {}
      return [];
    }
    function audioTrackInfo(track){
      var info = {};
      try {
        info = track && track.getLanguageInfo
          ? track.getLanguageInfo()
          : (track && track.Yb) || {};
      } catch(e) { info = {}; }
      var name = String((info && info.name) || (track && track.name) || '');
      var id = String(
        (info && info.id) ||
        (track && track.id) ||
        (track && track.Yb && track.Yb.id) ||
        ''
      );
      var isOriginal = false;
      try {
        if (track && track.K === true) isOriginal = true;
      } catch(e) {}
      if (/原始|原声|原聲|original/i.test(name)) isOriginal = true;
      var autoDubbed = false;
      try {
        autoDubbed = !!(track && track.isAutoDubbed && track.isAutoDubbed());
      } catch(e) {}
      return {
        id: id,
        name: name,
        isDefault: !!(info && info.isDefault),
        isOriginal: isOriginal,
        isAutoDubbed: autoDubbed
      };
    }
    function currentAudioTrackId(){
      var p = getPlayer();
      try {
        var current = p && p.getAudioTrack ? p.getAudioTrack() : null;
        return current ? audioTrackInfo(current).id : '';
      } catch(e) { return ''; }
    }
    function sendAudioTracks(){
      if (!bridge.alive) return false;
      var list = availableAudioTracks();
      var tracks = [];
      for (var i = 0; i < list.length; i += 1) {
        var info = audioTrackInfo(list[i]);
        if (info.id || info.name) tracks.push(info);
      }
      send({
        type: 'audio-tracks',
        available: tracks.length > 0,
        currentId: currentAudioTrackId(),
        tracks: tracks
      });
      return tracks.length > 0;
    }
    function setAudioTrackById(id){
      if (!bridge.alive) return false;
      var wanted = String(id || '');
      if (!wanted) return false;
      var list = availableAudioTracks();
      var target = null;
      for (var i = 0; i < list.length; i += 1) {
        var info = audioTrackInfo(list[i]);
        if (String(info.id) === wanted) {
          target = list[i];
          break;
        }
      }
      if (!target) {
        send({ type: 'audio-track-result', ok: false, id: wanted, reason: 'not-found' });
        return false;
      }
      if (currentAudioTrackId() === wanted) {
        send({ type: 'audio-track-result', ok: true, id: wanted, name: audioTrackInfo(target).name });
        return true;
      }
      var p = getPlayer();
      var changed = false;
      try {
        if (p && p.setAudioTrack) {
          p.setAudioTrack(target);
          changed = true;
        }
      } catch(e) {}
      if (!changed) {
        try {
          if (p && p.setOption) {
            p.setOption('audio', 'track', target);
            changed = true;
          }
        } catch(e) {}
      }
      if (!changed) {
        send({ type: 'audio-track-result', ok: false, id: wanted, reason: 'unsupported' });
        return false;
      }
      send({ type: 'audio-track-result', ok: true, id: wanted, name: audioTrackInfo(target).name });
      return true;
    }
    function scheduleAudio(delay){
      if (audioFixTimer) clearTimeout(audioFixTimer);
      audioFixTimer = setTimeout(function(){ ensureAudio(); }, delay || 250);
    }
    function isFrameReady(v){
      return !!(v && v.readyState >= 2 && v.videoWidth > 0);
    }
    function applyStart(v){
      if (bridge.startApplied) return;
      if (!v || v.readyState < 1) return;
      var duration = Number(v.duration) || 0;
      var target = Math.max(0, Number(bridge.startAt) || 0);
      if (duration > 0) target = Math.min(target, Math.max(0, duration - 1));
      try {
        if (Math.abs((Number(v.currentTime) || 0) - target) > 0.5) {
          v.currentTime = target;
        }
        bridge.startApplied = true;
        report(true);
      } catch(e) {}
    }
    function bufferedRange(v){
      var current = Number(v && v.currentTime) || 0;
      try {
        var ranges = v.buffered;
        if (!ranges || !ranges.length) return { start: current, end: current };
        var start = current;
        var end = current;
        for (var i = 0; i < ranges.length; i += 1) {
          var rangeStart = Number(ranges.start(i));
          var rangeEnd = Number(ranges.end(i));
          if (!isFinite(rangeStart) || !isFinite(rangeEnd)) continue;
          if (rangeStart <= current + 0.5 && rangeEnd >= current - 0.5) {
            if (rangeEnd > end) end = rangeEnd;
            if (rangeStart < start || start === current) start = rangeStart;
          }
        }
        return { start: start, end: end };
      } catch(e) {
        return { start: current, end: current };
      }
    }
    function clearPauseAt(){
      if (bridge.pauseAtTimer) {
        clearInterval(bridge.pauseAtTimer);
        bridge.pauseAtTimer = null;
      }
      bridge.pauseAtTarget = -1;
      bridge.pauseAtSawBeforeEnd = false;
    }
    function announceReady(v){
      if (!isFrameReady(v) || bridge.frameReady) return;
      bridge.frameReady = true;
      send({ type: 'ready' });
    }
    function maybeStart(v){
      // Never let YouTube autoplay before the first video frame is available.
      // Audio and subtitles must not run ahead of the visible picture.
      if (!bridge.alive || !v || bridge.userPaused || !bridge.wantPlay) return;
      announceReady(v);
      if (!isFrameReady(v)) {
        // If a slow network never reaches loadeddata, avoid a permanently
        // stuck play button. This is a fallback only; normal playback waits
        // for the first frame.
        if (!bridge.startTimer) {
          bridge.startTimer = setTimeout(function(){
            bridge.startTimer = null;
            var current = getVideo();
            if (
              current &&
              !bridge.userPaused &&
              bridge.wantPlay &&
              (current.paused || current.ended)
            ) {
              try {
                var fallback = current.play();
                if (fallback && fallback.catch) fallback.catch(function(){});
              } catch(e) {}
            }
          }, 4500);
        }
        return;
      }
      if (bridge.startTimer) {
        clearTimeout(bridge.startTimer);
        bridge.startTimer = null;
      }
      applyStart(v);
      if (v.paused || v.ended) {
        try {
          var result = v.play();
          if (result && result.catch) result.catch(function(){});
        } catch(e) {}
      }
      scheduleAudio(250);
    }
    function installPauseGuard(v){
      if (!v || v.__kissPauseGuarded) return;
      v.__kissPauseGuarded = true;
      var rawPause = v.pause.bind(v);
      v.pause = function(){
        var active = window.__kissBridge;
        var wantsPlay =
          active && active.alive && active.wantPlay && !active.userPaused;
        var visible = true;
        try { visible = document.visibilityState !== 'hidden'; } catch(e) {}
        if (wantsPlay && visible && !v.ended) {
          // YouTube pauses itself on some internal buffering/visibility
          // transitions (notably right after leaving fullscreen). This also
          // happens to ad playback. This app owns playback intent, so ignore
          // those pauses while the user still wants to play. A real pause sets
          // userPaused first.
          return;
        }
        return rawPause.apply(v, arguments);
      };
    }
    function report(force){
      var v = getVideo();
      var p = getPlayer();
      if (!v) return;
      var nowReport = Date.now();
      // O-1: timeupdate 约 4Hz，非强制调用最多约 1Hz 发送一次；
      // seeking/seeked/play/pause/ended 等关键事件传 force=true 立即上报。
      if (!force && bridge.lastReportAt && nowReport - bridge.lastReportAt < 850) return;
      bridge.lastReportAt = nowReport;
      installPauseGuard(v);
      var quality = '';
      try { quality = p && p.getPlaybackQuality ? p.getPlaybackQuality() : ''; } catch(e) {}
      var buffer = bufferedRange(v);
      send({
        type: 'time',
        current: Number(v.currentTime) || 0,
        duration: Number(v.duration) || 0,
        bufferedStart: buffer.start,
        bufferedEnd: buffer.end,
        playing: !v.paused && !v.ended,
        ended: !!v.ended,
        ready: isFrameReady(v),
        buffering: !!(!v.paused && !v.ended && (bridge.buffering || v.seeking || v.readyState < 3)),
        rate: v.playbackRate,
        quality: quality,
        ad: isAdShowing()
      });
      try {
        var nowAvail = Date.now();
        if (!bridge.lastAvailableCheckAt || nowAvail - bridge.lastAvailableCheckAt > 1000) {
          var ppAvail = getPlayer();
          if (ppAvail && ppAvail.getAvailableQualityLevels) {
            var lv = ppAvail.getAvailableQualityLevels();
            if (lv && lv.length) {
              bridge.availableQualities = lv;
              bridge.lastAvailableCheckAt = nowAvail;
              send({ type: 'qualities', available: lv });
            }
          }
        }
      } catch (e) {}
      enforceQualityIfNeeded();
    }
    var bindTries = 0;
    function installGestures(v){
      if (!v || window.__kissGesturesInstalled) return;
      window.__kissGesturesInstalled = true;
      var longTimer = null;
      var prevRate = null;
      var lastTapAt = 0;
      var lastTapSide = '';
      function clearLong(){
        if (longTimer) { clearTimeout(longTimer); longTimer = null; }
      }
      function endLong(){
        clearLong();
        if (prevRate != null && bridge.alive) {
          var cur = getVideo();
          try { if (cur) cur.playbackRate = prevRate; } catch(e) {}
          prevRate = null;
        }
      }
      function ignoreTarget(target){
        try {
          return !!(target && target.closest && target.closest('button,a,input,[role="button"],[role="slider"],.ytp-chrome-bottom'));
        } catch(e) { return false; }
      }
      document.addEventListener('touchstart', function(e){
        if (window.__kissGesturesEnabled === false) return;
        if (!e.touches || e.touches.length !== 1 || ignoreTarget(e.target)) return;
        var t = e.touches[0];
        var startX = t.clientX, startY = t.clientY;
        clearLong();
        longTimer = setTimeout(function(){
          longTimer = null;
          var cur = getVideo();
          if (!cur || cur.paused || cur.ended || isAdShowing()) return;
          prevRate = cur.playbackRate || 1;
          try { cur.playbackRate = 2; } catch(err) {}
        }, 520);
        function onMove(move){
          if (!move.touches || !move.touches.length) return;
          var m = move.touches[0];
          if (Math.abs(m.clientX - startX) > 14 || Math.abs(m.clientY - startY) > 14) {
            clearLong();
          }
        }
        function onEnd(){
          document.removeEventListener('touchmove', onMove, true);
          document.removeEventListener('touchend', onEnd, true);
          document.removeEventListener('touchcancel', onEnd, true);
          var wasLong = prevRate != null;
          endLong();
          if (wasLong) return;
          var cur = getVideo();
          if (!cur || isAdShowing()) return;
          var now = Date.now();
          var side = startX < window.innerWidth / 3 ? 'left' : startX > window.innerWidth * 2 / 3 ? 'right' : 'center';
          if (side !== 'center' && now - lastTapAt < 300 && side === lastTapSide) {
            try {
              var next = cur.currentTime + (side === 'right' ? 10 : -10);
              cur.currentTime = Math.max(0, Math.min(cur.duration || next, next));
              if (typeof send === 'function') send({ type: 'gesture-seek', side: side, current: cur.currentTime });
            } catch(err2) {}
            lastTapAt = 0;
            lastTapSide = '';
          } else {
            lastTapAt = now;
            lastTapSide = side;
          }
        }
        document.addEventListener('touchmove', onMove, true);
        document.addEventListener('touchend', onEnd, true);
        document.addEventListener('touchcancel', onEnd, true);
      }, { passive: true });
    }
    function bind(){
      if (!bridge.alive) return;
      var v = getVideo();
      if (!v) {
        bindTries++;
        if (bindTries < 14) setTimeout(bind, 700);
        return;
      }
      installPauseGuard(v);
      installGestures(v);
      if (bridge.videoRef !== v) {
        bridge.videoRef = v;
        bridge.frameReady = false;
        if (bridge.startTimer) {
          clearTimeout(bridge.startTimer);
          bridge.startTimer = null;
        }
      }
      applyStart(v);
      applyQuality(true);
      if (!v.__kissBound) {
        v.__kissBound = true;
        ['timeupdate','play','playing','pause','ended','durationchange','loadedmetadata','seeking','seeked','ratechange'].forEach(function(name){
          v.addEventListener(name, function(){
            if (name === 'seeking') bridge.buffering = true;
            if (name === 'playing' || name === 'pause' || name === 'ended' || name === 'seeked') {
              bridge.buffering = false;
            }
            report(name !== 'timeupdate');
          });
        });
        v.addEventListener('waiting', function(){
          bridge.buffering = true;
          report(true);
        });
        v.addEventListener('stalled', function(){
          bridge.buffering = true;
          report(true);
        });
        v.addEventListener('canplay', function(){
          bridge.buffering = false;
          report(true);
        });
        v.addEventListener('playing', function(){
          bridge.buffering = false;
          scheduleAudio(180);
          setTimeout(ensureAudio, 900);
        });
        v.addEventListener('loadedmetadata', function(){
          scheduleAudio(180);
        });
        var audioStrikes = 0;
        v.addEventListener('volumechange', function(){
          if (v.muted && audioStrikes < 6) {
            audioStrikes++;
            scheduleAudio(120);
          } else if (!v.muted) {
            audioStrikes = 0;
          }
        });
        v.addEventListener('error', function(){
          bridge.problemCheckCount = 0;
          confirmVideoProblem();
        });
        try { v.playsInline = true; } catch(e) {}
        try { v.preload = 'auto'; } catch(e) {}
        report(true);
      }
      bridge.userPaused = bridge.userPaused || !!v.__kissUserPaused;
      if (v.__kissReadyBridge !== bridge) {
        v.__kissReadyBridge = bridge;
        var markReady = function(){
          if (v.__kissReadyBridge !== bridge) return;
          announceReady(v);
          maybeStart(v);
        };
        v.addEventListener('loadeddata', markReady);
        v.addEventListener('canplay', markReady);
      }
      if (isFrameReady(v)) {
        announceReady(v);
        maybeStart(v);
      }
      if (!bridge.timer) {
        // 周期心跳同样走节流（约 1Hz），与 timeupdate 共用 lastReportAt。
        bridge.timer = setInterval(function(){ report(false); }, 900);
      }
    }
    function isCaptionUrl(url){
      var value = String(url || '');
      return value.indexOf('/api/timedtext') >= 0 ||
        value.indexOf('/youtubei/v1/get_transcript') >= 0;
    }

    function findDeepKey(value, key, depth){
      if (!value || typeof value !== 'object' || depth > 8) return null;
      if (value[key]) return value[key];
      for (var name in value) {
        if (!Object.prototype.hasOwnProperty.call(value, name)) continue;
        var found = findDeepKey(value[name], key, depth + 1);
        if (found) return found;
      }
      return null;
    }

    function captionSegmentText(segment){
      if (!segment) return '';
      var snippet = segment.snippet;
      if (snippet) {
        if (typeof snippet.simpleText === 'string') return snippet.simpleText;
        if (snippet.runs && snippet.runs.length) {
          var parts = [];
          for (var i = 0; i < snippet.runs.length; i += 1) {
            parts.push(snippet.runs[i] && snippet.runs[i].text ? snippet.runs[i].text : '');
          }
          return parts.join('');
        }
      }
      return typeof segment.text === 'string' ? segment.text : '';
    }

    function transcriptCuesFromResponse(payload){
      var segments = null;
      try { segments = findDeepKey(payload, 'initialSegments', 0); } catch(e) {}
      if (!segments || !segments.length) {
        try {
          var panel = payload && payload.actions && payload.actions[0] &&
            payload.actions[0].updateEngagementPanelAction;
          var transcript = panel && panel.content && panel.content.transcriptRenderer;
          var search = transcript && transcript.content &&
            transcript.content.transcriptSearchPanelRenderer;
          segments = search && search.body &&
            search.body.transcriptSegmentListRenderer &&
            search.body.transcriptSegmentListRenderer.initialSegments;
        } catch(e) {}
      }
      if (!segments || !segments.length) return [];
      var cues = [];
      for (var i = 0; i < segments.length; i += 1) {
        var segment = segments[i] || {};
        var startMs = Number(
          segment.startMs != null ? segment.startMs : segment.start_time
        );
        var endMs = Number(
          segment.endMs != null ? segment.endMs : segment.end_time
        );
        if (!isFinite(endMs) || endMs <= startMs) {
          var durationMs = Number(
            segment.durationMs != null ? segment.durationMs : segment.duration
          );
          endMs = startMs + (isFinite(durationMs) && durationMs > 0 ? durationMs : 0);
        }
        var text = captionSegmentText(segment).replace(/\s+/g, ' ').trim();
        if (isFinite(startMs) && isFinite(endMs) && endMs > startMs && text) {
          cues.push({ start: startMs / 1000, end: endMs / 1000, text: text });
        }
      }
      return cues;
    }

    function normalizeCaptionPayload(url, text, status){
      if (!text) return null;
      var content = String(text);
      if (!content.trim() || !looksLikeCaptionText(content)) return null;
      var payload = {
        type: 'caption-payload',
        source: 'webview-player',
        url: String(url || ''),
        status: Number(status) || 0,
        text: content.slice(0, 6000000)
      };
      if (String(url || '').indexOf('/get_transcript') >= 0) {
        try {
          var cues = transcriptCuesFromResponse(JSON.parse(content));
          if (cues.length) {
            payload.cues = cues;
            delete payload.text;
            return payload;
          }
        } catch(e) {}
        return null;
      }
      return payload;
    }

    function videoIdFromUrl(value){
      try {
        var match = String(value || '').match(/[?&]v=([^&]+)/);
        if (!match) return '';
        try { return decodeURIComponent(match[1]); } catch(e) { return match[1]; }
      } catch(e) {
        return '';
      }
    }
    function pageVideoId(){
      try {
        return videoIdFromUrl(location.href);
      } catch(e) {
        return '';
      }
    }
    bridge.captionDeliver = function(payload){
      if (!payload) return;
      var videoId = bridge.captionVideoId || pageVideoId() || videoIdFromUrl(payload.url);
      if (payload.url && videoId && String(payload.url).indexOf(videoId) < 0) {
        return;
      }
      if (videoId) payload.videoId = videoId;
      if (typeof bridge.captionFinish === 'function') {
        bridge.captionFinish(payload);
        return;
      }
      // The player often fetches its own caption track before React asks for
      // it (or while the request is still being prepared). Keep the latest
      // payload so a cold start does not lose it and time out.
      bridge.captionCache = payload;
    };

    function installCaptionInterceptors(){
      if (window.__kissCaptionHook) {
        window.__kissCaptionHook.deliver = bridge.captionDeliver;
        return;
      }
      var hook = window.__kissCaptionHook = {
        deliver: bridge.captionDeliver,
        seen: {}
      };
      function remember(url, text, status){
        var payload = normalizeCaptionPayload(url, text, status);
        if (!payload) return;
        var key = String(url) + '|' + (payload.text ? payload.text.length : (payload.cues ? payload.cues.length : 0));
        if (hook.seen[key]) return;
        hook.seen[key] = true;
        hook.deliver(payload);
      }
      var rawFetch = window.fetch;
      if (typeof rawFetch === 'function') {
        window.fetch = function(input, init){
          var url = typeof input === 'string'
            ? input
            : (input && input.url ? input.url : String(input || ''));
          var result = rawFetch.apply(this, arguments);
          if (isCaptionUrl(url)) {
            try {
              result.then(function(response){
                try {
                  response.clone().text().then(function(text){
                    remember(url, text, response.status);
                  }).catch(function(){});
                } catch(e) {}
              }).catch(function(){});
            } catch(e) {}
          }
          return result;
        };
      }
      var rawOpen = XMLHttpRequest.prototype.open;
      var rawSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function(method, url){
        this.__kissCaptionUrl = String(url || '');
        return rawOpen.apply(this, arguments);
      };
      XMLHttpRequest.prototype.send = function(){
        var xhr = this;
        var url = xhr.__kissCaptionUrl || '';
        if (isCaptionUrl(url)) {
          xhr.addEventListener('load', function(){
            try {
              var text = xhr.responseType === 'json'
                ? JSON.stringify(xhr.response)
                : xhr.responseText;
              remember(url, text, xhr.status);
            } catch(e) {}
          });
        }
        return rawSend.apply(this, arguments);
      };
    }

    function captionUrlWithFormat(baseUrl, format, android){
      var url = String(baseUrl || '').replace(/&amp;/g, '&');
      if (!url) return '';
      if (/[?&]fmt=/.test(url)) {
        url = url.replace(/([?&])fmt=[^&]*/, '$1fmt=' + format);
      } else {
        url += (url.indexOf('?') >= 0 ? '&' : '?') + 'fmt=' + format;
      }
      if (android) {
        if (/[?&]c=/.test(url)) {
          url = url.replace(/([?&])c=[^&]*/, '$1c=ANDROID');
        } else {
          url += '&c=ANDROID';
        }
      }
      return url;
    }

    function looksLikeCaptionText(text){
      var value = String(text || '').trim();
      if (!value) return false;
      return value.indexOf('WEBVTT') === 0 ||
        value.indexOf('"events"') >= 0 ||
        value.indexOf('"initialSegments"') >= 0 ||
        value.indexOf('<transcript') >= 0 ||
        value.indexOf('<tt') >= 0 ||
        value.indexOf('<?xml') === 0;
    }

    function captionTrackUrls(track){
      var base = track && track.baseUrl ? String(track.baseUrl) : '';
      if (!base) return [];
      var formats = ['json3', 'vtt', 'srv3'];
      var urls = [base];
      for (var i = 0; i < formats.length; i += 1) {
        urls.push(captionUrlWithFormat(base, formats[i], true));
        urls.push(captionUrlWithFormat(base, formats[i], false));
      }
      return urls;
    }

    async function fetchCaptionTextFromTracks(tracks){
      var list = Array.isArray(tracks) ? tracks : [];
      for (var i = 0; i < list.length; i += 1) {
        var urls = captionTrackUrls(list[i]);
        for (var j = 0; j < urls.length; j += 1) {
          try {
            var response = await fetch(urls[j], {
              credentials: 'include',
              headers: { Accept: '*/*' }
            });
            var text = await response.text();
            if (response.status === 200 && text && text.trim() && looksLikeCaptionText(text)) {
              return { text: text, url: urls[j], status: response.status };
            }
          } catch(e) {}
        }
      }
      return null;
    }

    function recentTimedtextUrls(videoId, lang){
      var preferred = [];
      var others = [];
      try {
        var entries = performance.getEntriesByType('resource') || [];
        var baseLang = String(lang || '').split('-')[0];
        for (var i = 0; i < entries.length; i += 1) {
          var name = entries[i] && entries[i].name ? entries[i].name : '';
          if (name.indexOf('/api/timedtext') < 0) continue;
          if (videoId && name.indexOf(String(videoId)) < 0) continue;
          if (baseLang && name.indexOf('lang=' + baseLang) >= 0) preferred.push(name);
          else others.push(name);
        }
      } catch(e) {}
      return preferred.concat(others).slice(-6).reverse();
    }

    function getClientVersion(){
      try {
        if (window.ytcfg && window.ytcfg.get) {
          return window.ytcfg.get('INNERTUBE_CLIENT_VERSION') || '';
        }
      } catch(e) {}
      return '';
    }

    function getVisitorData(){
      try {
        if (window.ytcfg && window.ytcfg.get) {
          var value = window.ytcfg.get('VISITOR_DATA');
          if (value) return value;
        }
      } catch(e) {}
      try {
        var match = String(document.documentElement.innerHTML || '')
          .match(/"VISITOR_DATA":"([^"]+)"/);
        return match ? decodeURIComponent(match[1]) : '';
      } catch(e) {}
      return '';
    }

    function getInnertubeContext(){
      var context = null;
      try {
        if (window.ytcfg && window.ytcfg.get) {
          context = window.ytcfg.get('INNERTUBE_CONTEXT');
        }
      } catch(e) {}
      if (!context || typeof context !== 'object') {
        context = {
          client: {
            clientName: 'WEB',
            clientVersion: getClientVersion() || '2.20260101.00.00',
            hl: 'en',
            gl: 'US'
          }
        };
      }
      if (context.client && !context.client.visitorData) {
        context.client.visitorData = getVisitorData();
      }
      return context;
    }

    function findTranscriptParams(){
      try {
        var endpoint = findDeepKey(window.ytInitialData, 'getTranscriptEndpoint', 0);
        if (endpoint && endpoint.params) return endpoint.params;
      } catch(e) {}
      try {
        var playerEndpoint = findDeepKey(window.ytInitialPlayerResponse, 'getTranscriptEndpoint', 0);
        if (playerEndpoint && playerEndpoint.params) return playerEndpoint.params;
      } catch(e) {}
      try {
        var match = String(document.documentElement.innerHTML || '')
          .match(/"getTranscriptEndpoint":\{"params":"([^"]+)"/);
        return match ? match[1] : '';
      } catch(e) {}
      return '';
    }

    async function fetchTranscriptFromPage(videoId, lang){
      var params = findTranscriptParams();
      if (!params) return [];
      try { params = decodeURIComponent(params); } catch(e) {}
      var key = '';
      try {
        if (window.ytcfg && window.ytcfg.get) {
          key = window.ytcfg.get('INNERTUBE_API_KEY') || '';
        }
      } catch(e) {}
      var url = '/youtubei/v1/get_transcript?prettyPrint=false' +
        (key ? '&key=' + encodeURIComponent(key) : '');
      var clientVersion = getClientVersion() || '2.20260101.00.00';
      var clientName = '1';
      try {
        if (window.ytcfg && window.ytcfg.get) {
          clientName = String(window.ytcfg.get('INNERTUBE_CONTEXT_CLIENT_NAME') || '1');
        }
      } catch(e) {}
      var response = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Youtube-Client-Name': clientName,
          'X-Youtube-Client-Version': clientVersion,
          'X-Goog-Visitor-Id': getVisitorData()
        },
        body: JSON.stringify({
          context: getInnertubeContext(),
          params: params
        })
      });
      if (!response.ok) return [];
      var json = await response.json();
      return transcriptCuesFromResponse(json);
    }

    function captionTrackMatches(track, lang){
      var code = String(track && track.languageCode ? track.languageCode : '');
      var target = String(lang || '');
      if (!target || !code) return true;
      return code === target ||
        code.indexOf(target + '-') === 0 ||
        target.indexOf(code + '-') === 0;
    }

    function setCaptionTrack(player, track, attempts){
      try {
        if (player && player.setOption) {
          player.setOption('captions', 'track', track);
        }
      } catch(e) {
        if (attempts > 0) {
          setTimeout(function(){
            setCaptionTrack(player, track, attempts - 1);
          }, 250);
        }
      }
    }

    function activateCaptions(lang){
      var player = getPlayer();
      var activated = false;
      var selected = null;
      if (player) {
        try {
          if (player.loadModule) player.loadModule('captions');
        } catch(e) {}
        var list = null;
        try {
          list = player.getOption('captions', 'tracklist', { includeAsr: true });
        } catch(e) {}
        if (list && list.tracks && list.tracks.length) list = list.tracks;
        if (!list || !list.length) {
          try { list = player.getOption('captions', 'tracklist'); } catch(e) {}
        }
        if (list && list.tracks && list.tracks.length) list = list.tracks;
        if (list && list.length) {
          for (var i = 0; i < list.length; i += 1) {
            if (captionTrackMatches(list[i], lang)) {
              selected = list[i];
              break;
            }
          }
          if (!selected) selected = list[0];
          try { player.setOption('captions', 'track', {}); } catch(e) {}
          setTimeout(function(){
            setCaptionTrack(player, selected, 3);
          }, 300);
          activated = true;
        }
        try {
          var current = player.getOption('captions', 'track');
          if (current && current.languageCode) activated = true;
        } catch(e) {}
      }
      if (activated) return true;
      var selectors = [
        '.ytmClosedCaptioningButtonButton',
        'ytm-closed-captioning-button',
        '.ytmClosedCaptioningButtonHost',
        'yt-closed-captions-toggle-button',
        '.ytp-caption-button',
        '.ytp-subtitles-button',
        'button[aria-label*="字幕"]',
        'button[aria-label*="Captions"]',
        'button[aria-label*="Subtitles"]',
        'button[aria-label*="captions"]',
        'button[aria-label*="subtitles"]'
      ];
      for (var k = 0; k < selectors.length; k += 1) {
        try {
          var button = document.querySelector(selectors[k]);
          if (button) {
            button.click();
            return true;
          }
        } catch(e) {}
      }
      return false;
    }

    installCaptionInterceptors();

    // ---- 画质控制 ----
    var QUALITY_HEIGHTS = {
      highres: 4320,
      hd2880: 2880,
      hd2160: 2160,
      hd1440: 1440,
      hd1080: 1080,
      hd720: 720,
      large: 480,
      medium: 360,
      small: 240,
      tiny: 144
    };
    function qualityHeight(level) {
      if (!level) return 0;
      if (level === 'highres') return 4320;
      return QUALITY_HEIGHTS[level] || 0;
    }
    // 固定画质候选顺序：目标档位优先，其次是不高于目标档位的可用档位（从高到低），
    // 最后才考虑高于目标档位的可用档位（从低到高）。某一档实际无法生效时，
    // 会继续尝试下一个最高可用档位。
    function buildQualityCandidates(pref, available, opts) {
      var target = QUALITY_HEIGHTS[pref];
      if (!target || !available || !available.length) return [];
      var ordered = [];
      var seen = {};
      function push(level) {
        if (!level || seen[level] || !QUALITY_HEIGHTS[level]) return;
        seen[level] = true;
        ordered.push(level);
      }
      if (available.indexOf(pref) >= 0) push(pref);
      // 关闭「首选质量不可用，选择下一个最高质量」时：只接受首选档位本身。
      if (opts && opts.fallbackNextBest === false) return ordered;
      var below = [];
      var above = [];
      for (var i = 0; i < available.length; i++) {
        var level = available[i];
        var h = QUALITY_HEIGHTS[level];
        if (!h) continue;
        if (h <= target) below.push({ level: level, height: h });
        else above.push({ level: level, height: h });
      }
      below.sort(function(a, b) { return b.height - a.height; });
      above.sort(function(a, b) { return a.height - b.height; });
      for (var j = 0; j < below.length; j++) push(below[j].level);
      for (var k = 0; k < above.length; k++) push(above[k].level);
      return ordered;
    }
    function resetQualityState() {
      bridge.qualityCandidates = [];
      bridge.qualityCandidateIndex = 0;
      bridge.qualityCandidateKey = '';
      bridge.qualityAttemptAt = 0;
      bridge.qualityApplied = '';
      bridge.qualityLastTried = '';
      bridge.qualitySuccess = '';
      bridge.qualityVideoId = '';
      bridge.qualityChangedOnceForVideo = false;
    }
    function getQualityOpts() {
      var o = bridge.qualityOptions || {};
      return {
        keepIfAlreadyHigh: o.keepIfAlreadyHigh === true,
        changeOnce: o.changeOnce === true,
        allowHigherQuality: o.allowHigherQuality === true,
        fallbackNextBest: o.fallbackNextBest !== false,
        allowHighFps: o.allowHighFps !== false
      };
    }
    // ---- 自动画质（自适应）----
    // YouTube 移动网页版自带的 auto 在小窗 WebView 里长期停在 360P 不回升；
    // 「自动」档由桥接按缓冲/网络状况自适应：720P 之内可用的最高档起步，
    // 播放稳定且缓冲充足时逐档升到屏幕可承载的上限；出现缓冲/卡顿立即降一档。
    var AUTO_QUALITY_ORDER = ['tiny','small','medium','large','hd720','hd1080','hd1440','hd2160','hd2880','highres'];
    var AUTO_QUALITY_START_HEIGHT = 720;
    var AUTO_QUALITY_FALLBACK_CAP = 1080;
    function resetAutoQualityState() {
      bridge.autoQualityLevel = '';
      bridge.autoQualityAt = 0;
      bridge.autoQualityVideoId = '';
      bridge.autoQualityStableSince = 0;
      bridge.autoQualityStarvingSince = 0;
      bridge.autoQualityBlockedUntil = 0;
    }
    function applyAutoQualityLevel(p, level, now) {
      bridge.autoQualityLevel = level;
      bridge.autoQualityAt = now;
      bridge.autoQualityStableSince = 0;
      bridge.autoQualityStarvingSince = 0;
      bridge.qualityWasFixed = true;
      bridge.qualityApplied = level;
      bridge.qualityLastTried = level;
      try { if (p.setPlaybackQualityRange) p.setPlaybackQualityRange(level, level); } catch (e) {}
      try { if (p.setPlaybackQuality) p.setPlaybackQuality(level); } catch (e) {}
    }
    function enforceAutoQuality(force) {
      var p = getPlayer();
      var v = getVideo();
      if (!p || !v) return;
      var available = [];
      try { available = p.getAvailableQualityLevels ? p.getAvailableQualityLevels() : []; } catch (e) {}
      available = available || [];
      var levels = [];
      for (var i = 0; i < AUTO_QUALITY_ORDER.length; i++) {
        if (available.indexOf(AUTO_QUALITY_ORDER[i]) >= 0) levels.push(AUTO_QUALITY_ORDER[i]);
      }
      if (!levels.length) return;
      var videoIdNow = '';
      try {
        videoIdNow = p.getVideoData && p.getVideoData().video_id ? p.getVideoData().video_id : '';
      } catch (e) {}
      if (videoIdNow && bridge.autoQualityVideoId && videoIdNow !== bridge.autoQualityVideoId) {
        resetAutoQualityState();
      }
      if (videoIdNow) bridge.autoQualityVideoId = videoIdNow;
      // 自动档上限参考设备屏幕物理分辨率，不盲目追求高于屏幕的档位。
      var screenCap = 0;
      try {
        var sw = Math.max(window.screen ? window.screen.width || 0 : 0, window.innerWidth || 0);
        var sh = Math.max(window.screen ? window.screen.height || 0 : 0, window.innerHeight || 0);
        screenCap = Math.round(Math.max(sw, sh) * (window.devicePixelRatio || 1));
      } catch (e) {}
      var capHeight = screenCap > 0 ? screenCap : AUTO_QUALITY_FALLBACK_CAP;
      var maxIndex = levels.length - 1;
      while (maxIndex > 0 && qualityHeight(levels[maxIndex]) > capHeight) maxIndex--;
      var maxHeight = qualityHeight(levels[maxIndex]);
      var now = Date.now();
      if (!bridge.autoQualityLevel || levels.indexOf(bridge.autoQualityLevel) < 0) {
        // 起始档：720P 以内最高可用档，没有则取最低可用档；若当前实际画质更高且不超过上限，沿用当前档位。
        var startIndex = 0;
        for (var s = 0; s <= maxIndex; s++) {
          if (qualityHeight(levels[s]) <= AUTO_QUALITY_START_HEIGHT) startIndex = s;
        }
        var actualHeight = Number(v.videoHeight) || 0;
        for (var c = 0; c <= maxIndex; c++) {
          if (actualHeight > 0 && qualityHeight(levels[c]) === actualHeight && c > startIndex) {
            startIndex = c;
            break;
          }
        }
        applyAutoQualityLevel(p, levels[startIndex], now);
        return;
      }
      var currentLevel = bridge.autoQualityLevel;
      var currentHeight = qualityHeight(currentLevel);
      var currentIndex = levels.indexOf(currentLevel);
      if (force) {
        if (now - (bridge.autoQualityAt || 0) > 1500) applyAutoQualityLevel(p, currentLevel, now);
        return;
      }
      if (v.paused || v.ended) return;
      // 刚切换档位后给播放器留出重新取流的时间，避免自我震荡。
      if (now - (bridge.autoQualityAt || 0) < 2500) return;
      var bufferAhead = 0;
      try {
        var b = v.buffered;
        if (b && b.length) bufferAhead = b.end(b.length - 1) - v.currentTime;
      } catch (e) {}
      var starving = !!bridge.buffering || bufferAhead < 1.2;
      if (starving) {
        if (!bridge.autoQualityStarvingSince) bridge.autoQualityStarvingSince = now;
        if (now - bridge.autoQualityStarvingSince < 2000) return;
        bridge.autoQualityStarvingSince = 0;
        if (currentIndex > 0) {
          applyAutoQualityLevel(p, levels[currentIndex - 1], now);
          bridge.autoQualityBlockedUntil = now + 15000;
        }
        return;
      }
      bridge.autoQualityStarvingSince = 0;
      if (currentHeight >= maxHeight || currentIndex >= maxIndex) return;
      if (now < (bridge.autoQualityBlockedUntil || 0)) return;
      if (bufferAhead < 8) {
        bridge.autoQualityStableSince = 0;
        return;
      }
      if (!bridge.autoQualityStableSince) {
        bridge.autoQualityStableSince = now;
        return;
      }
      if (now - bridge.autoQualityStableSince < 8000) return;
      applyAutoQualityLevel(p, levels[currentIndex + 1], now);
    }
    function applyQuality(force) {
      var pref = bridge.qualityPref || 'auto';
      var opts = getQualityOpts();
      var p = getPlayer();
      if (!p) return;
      if (pref === 'auto') {
        resetQualityState();
        enforceAutoQuality(!!force);
        return;
      }
      resetAutoQualityState();
      var now = Date.now();
      var available = [];
      try {
        available = p.getAvailableQualityLevels ? p.getAvailableQualityLevels() : [];
      } catch (e) {}
      available = available || [];
      if (!available.length) return;
      var videoIdNow = '';
      try {
        videoIdNow = p.getVideoData && p.getVideoData().video_id ? p.getVideoData().video_id : '';
      } catch (e) {}
      if (videoIdNow && bridge.qualityVideoId && videoIdNow !== bridge.qualityVideoId) {
        resetQualityState();
        force = true;
      }
      if (videoIdNow) bridge.qualityVideoId = videoIdNow;
      var key = pref + '|' + available.slice().sort().join(',') + '|' +
        (opts.fallbackNextBest ? '1' : '0') + (opts.allowHigherQuality ? '1' : '0');
      if (force || key !== bridge.qualityCandidateKey) {
        bridge.qualityCandidateKey = key;
        bridge.qualityCandidates = buildQualityCandidates(pref, available, opts);
        bridge.qualityCandidateIndex = 0;
        bridge.qualityAttemptAt = 0;
        bridge.qualityApplied = '';
        bridge.qualityLastTried = '';
        bridge.qualitySuccess = '';
        if (force) bridge.qualityChangedOnceForVideo = false;
      }
      var candidates = bridge.qualityCandidates || [];
      if (!candidates.length) return;
      // 仅更改播放机质量一次：每个视频成功应用过一次后就不再反复覆盖。
      if (!force && opts.changeOnce && bridge.qualityChangedOnceForVideo) return;
      if (bridge.qualityCandidateIndex >= candidates.length) bridge.qualityCandidateIndex = candidates.length - 1;
      var current = '';
      try { current = p.getPlaybackQuality ? p.getPlaybackQuality() : ''; } catch (e) {}
      var currentHeight = qualityHeight(current);
      var targetHeight = qualityHeight(pref);
      // 如果当前已经是高清(≥720P)且首选也是高清，则保持现值不改动。
      if (opts.keepIfAlreadyHigh && currentHeight >= 720 && targetHeight >= 720) {
        bridge.qualitySuccess = candidates[0];
        bridge.qualityChangedOnceForVideo = true;
        return;
      }
      var candidate = candidates[bridge.qualityCandidateIndex];
      var candidateHeight = qualityHeight(candidate);
      // 已经播放到候选档位或更高，说明生效了，不再重复设置。
      if (!force && currentHeight >= candidateHeight && bridge.qualityLastTried === candidate) {
        bridge.qualitySuccess = candidate;
        bridge.qualityChangedOnceForVideo = true;
        return;
      }
      if (!force) {
        // 等上一次尝试生效；超过 3 秒仍未达到该档位，就回落到下一个最高可用档位。
        if (bridge.qualityAttemptAt && now - bridge.qualityAttemptAt < 3000) return;
        if (bridge.qualityAttemptAt && now - bridge.qualityAttemptAt >= 3000 && currentHeight < candidateHeight) {
          if (bridge.qualitySuccess === candidate) {
            // 之前已经达到该档位，只是被 YouTube 自适应降了下来：重新拉回同一档。
            bridge.qualitySuccess = '';
          } else if (bridge.qualityCandidateIndex < candidates.length - 1) {
            bridge.qualityCandidateIndex++;
            candidate = candidates[bridge.qualityCandidateIndex];
            candidateHeight = qualityHeight(candidate);
          }
        }
      }
      bridge.qualityWasFixed = true;
      bridge.qualityAttemptAt = now;
      bridge.qualityLastTried = candidate;
      if (!force && current === candidate && bridge.qualityApplied === candidate) return;
      // 固定档位并锁定范围；开启「允许提升到更高画质」时上限放开到最高清晰度。
      // 开启「允许高于 30FPS」时不做帧率限制，YouTube 会优先选择可用的 60fps 流。
      var upper = opts.allowHigherQuality ? 'highres' : candidate;
      try { if (p.setPlaybackQualityRange) p.setPlaybackQualityRange(candidate, upper); } catch (e) {}
      try { if (p.setPlaybackQuality) p.setPlaybackQuality(candidate); } catch (e) {}
      bridge.qualityApplied = candidate;
    }
    // 广告结束、切集、YouTube 自适应篡改画质后，定时把固定画质拉回来；自动档按缓冲状况自适应升降。
    function enforceQualityIfNeeded() {
      if (!bridge.alive) return;
      if (!bridge.qualityPref || bridge.qualityPref === 'auto') {
        enforceAutoQuality(false);
        return;
      }
      applyQuality(false);
    }

    window.__kiss = {
      play: function(){
        clearPauseAt();
        bridge.userPaused = false;
        bridge.wantPlay = true;
        var v = getVideo();
        if (v) v.__kissUserPaused = false;
        maybeStart(v);
        scheduleAudio(260);
        setTimeout(ensureAudio, 1000);
        return true;
      },
      pause: function(){
        clearPauseAt();
        bridge.userPaused = true;
        bridge.wantPlay = false;
        if (bridge.startTimer) {
          clearTimeout(bridge.startTimer);
          bridge.startTimer = null;
        }
        var v = getVideo();
        if (v) {
          v.__kissUserPaused = true;
          try { v.pause(); } catch(e) {}
        }
        return true;
      },
      resume: function(){
        if (bridge.userPaused) return true;
        bridge.wantPlay = true;
        var v = getVideo();
        if (!v) return true;
        maybeStart(v);
        scheduleAudio(180);
        setTimeout(function(){ report(true); }, 80);
        return true;
      },
      toggle: function(){
        var v = getVideo();
        if (!v) return true;
        if (v.paused || v.ended) {
          window.__kiss.play();
        } else {
          window.__kiss.pause();
        }
        setTimeout(function(){ report(true); }, 80);
        return true;
      },
      seek: function(seconds){
        clearPauseAt();
        var v=getVideo();
        try{ if(v){ v.currentTime=Math.max(0, Number(seconds)||0); } }catch(e){}
        return true;
      },
      pauseAt: function(seconds){
        var target = Number(seconds);
        if (!isFinite(target) || target < 0) {
          clearPauseAt();
          return true;
        }
        clearPauseAt();
        bridge.pauseAtTarget = target;
        bridge.pauseAtTimer = setInterval(function(){
          if (!bridge.alive || bridge.userPaused || !bridge.wantPlay) {
            clearPauseAt();
            return;
          }
          var v = getVideo();
          if (!v) return;
          if (v.ended) {
            clearPauseAt();
            report(true);
            return;
          }
          var now = Number(v.currentTime) || 0;
          if (!bridge.pauseAtSawBeforeEnd) {
            // A seek may not have landed yet. If currentTime is still past the
            // target, wait for it to drop back before considering a pause.
            if (now > target) return;
            bridge.pauseAtSawBeforeEnd = true;
          }
          if (now < target) return;
          clearPauseAt();
          window.__kiss.pause();
          send({ type: 'cue-ended', current: now, cueEnd: target });
        }, 16);
        return true;
      },
      rate: function(rate){ var v=getVideo(); try{ if(v)v.playbackRate=Number(rate)||1; }catch(e){}; return true; },
      quality: function(pref){
        bridge.qualityPref = String(pref || 'auto');
        bridge.lastQualityApplyAt = 0;
        applyQuality(true);
        setTimeout(function(){ report(true); }, 150);
        return true;
      },
      qualityOptions: function(opts){
        var o = opts || {};
        bridge.qualityOptions = {
          keepIfAlreadyHigh: o.keepIfAlreadyHigh === true,
          changeOnce: o.changeOnce === true,
          allowHigherQuality: o.allowHigherQuality === true,
          fallbackNextBest: o.fallbackNextBest !== false,
          allowHighFps: o.allowHighFps !== false
        };
        bridge.qualityCandidateKey = '';
        bridge.lastQualityApplyAt = 0;
        applyQuality(true);
        setTimeout(function(){ report(true); }, 150);
        return true;
      },
      mute: function(muted){ var v=getVideo(); try{ if(v)v.muted=!!muted; }catch(e){}; return true; },
      audio: function(){ ensureAudio(); return true; },
      audioTracks: function(){ sendAudioTracks(); return true; },
      audioTrack: function(id){ return setAudioTrackById(id); },
      captions: function(lang, tracks, videoId){
        var requestedId = String(videoId || '');
        if (bridge.captionCache) {
          var cachedId = String(
            bridge.captionCache.videoId || videoIdFromUrl(bridge.captionCache.url) || ''
          );
          var cachedUrl = String(bridge.captionCache.url || '');
          if (
            requestedId &&
            cachedId !== requestedId &&
            cachedUrl.indexOf(requestedId) < 0
          ) {
            bridge.captionCache = null;
          }
        }
        if (bridge.captionCache) {
          var cached = bridge.captionCache;
          bridge.captionCache = null;
          // The WebView may have fetched this caption before React asked for
          // it (pageVideoId was briefly empty / SPA URL lagged). Stamp the
          // requested id now so the new cross-video guard can accept it.
          if (requestedId) cached.videoId = requestedId;
          send(cached);
          return true;
        }
        if (bridge.captionBusy) return true;
        bridge.captionBusy = true;
        bridge.captionVideoId = requestedId;
        var finished = false;
        // The player's own caption download is the only path YouTube still
        // serves without a proof-of-origin token. Give a cold start enough
        // time to reach it instead of failing at 15 seconds.
        var timer = setTimeout(function(){
          if (!finished) fail('timeout');
        }, 25000);
        function finish(payload){
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          bridge.captionBusy = false;
          bridge.captionFinish = null;
          bridge.captionVideoId = '';
          if (payload && requestedId) payload.videoId = requestedId;
          send(payload);
        }
        function fail(reason){
          finish({ type: 'caption-error', reason: String(reason || 'captions-unavailable') });
        }
        bridge.captionFinish = function(payload){
          if (payload) finish(payload);
        };
        // Turn on the player's captions immediately. That makes YouTube
        // request its own (servable) timedtext URL while we try the direct
        // metadata URLs in parallel.
        var activatedEarly = false;
        try { activatedEarly = activateCaptions(lang); } catch(e) {}
        (async function(){
          try {
            var direct = await fetchCaptionTextFromTracks(tracks || []);
            if (finished) return;
            if (direct) {
              var payload = normalizeCaptionPayload(direct.url, direct.text, direct.status);
              if (payload) {
                finish(payload);
                return;
              }
            }
          } catch(e) {}
          var recent = recentTimedtextUrls(videoId, lang);
          for (var i = 0; i < recent.length; i += 1) {
            if (finished) return;
            try {
              var response = await fetch(recent[i], {
                credentials: 'include',
                headers: { Accept: '*/*' }
              });
              var text = await response.text();
              if (response.status === 200 && text && text.trim() && looksLikeCaptionText(text)) {
                var payload = normalizeCaptionPayload(recent[i], text, response.status);
                if (payload) {
                  finish(payload);
                  return;
                }
              }
            } catch(e) {}
          }
          if (finished) return;
          try {
            var cues = await fetchTranscriptFromPage(videoId, lang);
            if (!finished && cues && cues.length) {
              finish({
                type: 'caption-payload',
                source: 'webview-transcript',
                url: 'youtubei/get_transcript',
                cues: cues
              });
              return;
            }
          } catch(e) {}
          if (finished) return;
          var activated = activatedEarly || activateCaptions(lang);
          if (!activated) {
            var tries = 0;
            var tryAgain = function(){
              if (finished) return;
              tries += 1;
              if (activateCaptions(lang)) return;
              if (tries < 4) {
                setTimeout(tryAgain, 500);
                return;
              }
              fail('no-player-captions');
            };
            setTimeout(tryAgain, 500);
          }
        })();
        return true;
      }
    };
    bind();
    var lastHref = location.href;
    document.addEventListener('yt-navigate-finish', function(){
      if (!bridge.alive) return;
      if (location.href !== lastHref) {
        lastHref = location.href;
        bridge.userPaused = false;
        bridge.wantPlay = true;
        bridge.frameReady = false;
        bridge.videoRef = null;
        bridge.captionBusy = false;
        bridge.captionFinish = null;
        bridge.captionVideoId = '';
        if (bridge.problemCheckTimer) {
          clearTimeout(bridge.problemCheckTimer);
          bridge.problemCheckTimer = null;
        }
        bridge.problemCheckCount = 0;
        bridge.problemReported = false;
        var nextVideo = getVideo();
        if (nextVideo) {
          nextVideo.__kissUserPaused = false;
        }
      }
      bindTries = 0;
      scheduleInitialProblemCheck();
      setTimeout(bind, 400);
    }, true);
    scheduleInitialProblemCheck();
  } catch (error) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify({type:'problem', reason:'bridge', text:String(error)})); } catch(e) {}
  }
})();
true;
`;
}

function formatTime(value: number) {
  if (!isFinite(value) || value < 0) value = 0;
  const total = Math.floor(value);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const FONT_SIZE_PROFILES = {
  portrait: { min: 16, max: 28, presets: [18, 20, 22, 24, 26] },
  listening: { min: 16, max: 28, presets: [18, 20, 22, 24, 26] },
  landscape: { min: 14, max: 32, presets: [16, 20, 24, 26, 28] },
} as const;
type FontSizeTarget = keyof typeof FONT_SIZE_PROFILES;
const RATE_PRESETS = [0.6, 0.7, 0.8, 0.9, 1, 1.2, 1.5];
const RATE_MIN = 0.5;
const RATE_MAX = 2;
const RATE_DOTS = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2];

type SubtitleModeOption = {
  id: SubtitleMode;
  label: string;
  desc: string;
  icon: keyof typeof Ionicons.glyphMap;
};

const SUBTITLE_MODE_OPTIONS: SubtitleModeOption[] = [
  { id: 'original', label: '原文字幕', desc: '只显示视频原语言', icon: 'document-text-outline' },
  { id: 'translation', label: '翻译字幕', desc: '只显示中文翻译', icon: 'language-outline' },
  { id: 'bilingual', label: '双语字幕', desc: '原文 + 翻译', icon: 'chatbubbles-outline' },
];

function subtitleModeOption(mode: SubtitleMode) {
  return SUBTITLE_MODE_OPTIONS.find((option) => option.id === mode) ?? SUBTITLE_MODE_OPTIONS[2];
}

function sentenceFavoriteId(videoId: string, start: number) {
  return `${videoId}:${start.toFixed(2)}`;
}

export default function PlayerScreen() {
  const params = useLocalSearchParams<{
    videoId?: string;
    title?: string;
    author?: string;
    startAt?: string;
  }>();
  const videoId = String(params.videoId ?? '');
  const initialTitle = String(params.title ?? '');
  const initialAuthor = String(params.author ?? '');
  const initialStartAt = useMemo(
    () => parseStartAt(params.startAt),
    [params.startAt]
  );
  const startAtRef = useRef(initialStartAt);
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const windowSize = useWindowDimensions();
  const landscape = windowSize.width > windowSize.height;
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
  const [posterFailed, setPosterFailed] = useState(false);
  const [videoBuffering, setVideoBuffering] = useState(false);
  const videoBufferingRef = useRef(false);
  const videoBufferingShowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const videoBufferingHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const applyVideoBuffering = (next: boolean) => {
    if (next) {
      if (videoBufferingHideTimerRef.current) {
        clearTimeout(videoBufferingHideTimerRef.current);
        videoBufferingHideTimerRef.current = null;
      }
      if (videoBufferingRef.current || videoBufferingShowTimerRef.current) return;
      videoBufferingShowTimerRef.current = setTimeout(() => {
        videoBufferingShowTimerRef.current = null;
        videoBufferingRef.current = true;
        setVideoBuffering(true);
      }, 120);
      return;
    }
    if (videoBufferingShowTimerRef.current) {
      clearTimeout(videoBufferingShowTimerRef.current);
      videoBufferingShowTimerRef.current = null;
    }
    if (!videoBufferingRef.current || videoBufferingHideTimerRef.current) return;
    videoBufferingHideTimerRef.current = setTimeout(() => {
      videoBufferingHideTimerRef.current = null;
      videoBufferingRef.current = false;
      setVideoBuffering(false);
    }, 250);
  };
  const resetVideoBuffering = () => {
    if (videoBufferingShowTimerRef.current) {
      clearTimeout(videoBufferingShowTimerRef.current);
      videoBufferingShowTimerRef.current = null;
    }
    if (videoBufferingHideTimerRef.current) {
      clearTimeout(videoBufferingHideTimerRef.current);
      videoBufferingHideTimerRef.current = null;
    }
    videoBufferingRef.current = false;
    setVideoBuffering(false);
  };
  useEffect(
    () => () => {
      if (videoBufferingShowTimerRef.current) {
        clearTimeout(videoBufferingShowTimerRef.current);
      }
      if (videoBufferingHideTimerRef.current) {
        clearTimeout(videoBufferingHideTimerRef.current);
      }
    },
    []
  );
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
  const [qualityPref, setQualityPref] = useState<QualityPref>('auto');
  const qualityPrefRef = useRef<QualityPref>('auto');
  const [, setQualityOptions] = useState<QualityOptions>(DEFAULT_QUALITY_OPTIONS);
  const qualityOptionsRef = useRef<QualityOptions>(DEFAULT_QUALITY_OPTIONS);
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
  const [fullscreen, setFullscreen] = useState(false);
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
    | 'abLoop'
    | 'cloze'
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
    landscape,
    fallbackDistance: Math.max(windowSize.height, 320),
    measureHeight: true,
    ...SHEET_TRANSITIONS.player,
  });
  const sheetPanelOffset = useRef(new Animated.Value(0)).current;
  const sheetPanelOpacity = useRef(new Animated.Value(1)).current;
  const sheetPanelAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const sheetPanelDirectionRef = useRef<1 | -1>(1);
  const sheetPanelPrevRef = useRef<typeof sheetPanel>('main');

  // 打开弹层时复位二级面板的过渡状态。
  useEffect(() => {
    if (!sheet) return;
    sheetPanelPrevRef.current = sheetPanel;
    sheetPanelAnimRef.current?.stop();
    sheetPanelOffset.setValue(0);
    sheetPanelOpacity.setValue(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);

  // 弹层内二级面板切换：按进入/返回方向做一次横向轻移 + 淡入，避免内容瞬间硬切。
  useEffect(() => {
    if (!sheetMounted || !sheet) return;
    if (sheetPanelPrevRef.current === sheetPanel) return;
    sheetPanelPrevRef.current = sheetPanel;
    sheetPanelAnimRef.current?.stop();
    const direction = sheetPanelDirectionRef.current;
    sheetPanelOffset.setValue(direction * 14);
    sheetPanelOpacity.setValue(0.72);
    const anim = Animated.parallel([
      Animated.timing(sheetPanelOffset, {
        toValue: 0,
        duration: 170,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(sheetPanelOpacity, {
        toValue: 1,
        duration: 150,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]);
    sheetPanelAnimRef.current = anim;
    anim.start();
    return () => anim.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetPanel, sheet, sheetMounted]);

  const [controlsVisible, setControlsVisible] = useState(true);
  const controlsAnim = useRef(new Animated.Value(1)).current;

  // 横屏控制层显隐：淡入淡出并带轻微位移，避免瞬间出现/消失。
  useEffect(() => {
    const anim = Animated.timing(controlsAnim, {
      toValue: controlsVisible ? 1 : 0,
      duration: controlsVisible ? 170 : 200,
      easing: controlsVisible ? Easing.out(Easing.cubic) : Easing.in(Easing.quad),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [controlsVisible, controlsAnim]);
  const [controlsActivity, setControlsActivity] = useState(0);
  const [videoStageSize, setVideoStageSize] = useState({ width: 0, height: 0 });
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
  const [status, setStatus] = useState('正在读取字幕…');
  const captionErrorToastRef = useRef('');
  const [progressWidth, setProgressWidth] = useState(0);
  const [seekPreview, setSeekPreview] = useState<number | null>(null);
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
  const seekPreviewRef = useRef<number | null>(null);
  const seekDragRef = useRef<{
    mode: 'relative' | 'absolute';
    startPageX: number;
    startValue: number;
    trackLeft: number;
    width: number;
    duration: number;
  } | null>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const pendingSeekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekGrow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(seekGrow, {
      toValue: seeking ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [seeking, seekGrow]);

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
    landscape,
    fallbackDistance: Math.max(windowSize.height, 320),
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
    landscape,
    fallbackDistance: Math.max(windowSize.height, 320),
    measureHeight: true,
    ...SHEET_TRANSITIONS.rate,
  });
  const [loopSentence, setLoopSentence] = useState(false);
  const [blindMode, setBlindMode] = useState(false);
  const [blindReveal, setBlindReveal] = useState(false);
  const [precisionClozeMode, setPrecisionClozeMode] = useState(false);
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
  // F-01/F-13：长按取词卡片状态。
  const [wordCard, setWordCard] = useState<{
    cueIndex: number;
    word: string;
    sentence: string;
    lemma?: string;
    phoneticUs?: string;
    phoneticUk?: string;
    meaning?: string;
    loading: boolean;
    error?: string;
    saving?: boolean;
    aiDetail?: string;
    aiLoading?: boolean;
    aiError?: string;
  } | null>(null);
  const wordLookupSeqRef = useRef(0);
  const wordPressGuardRef = useRef(0);
  const [liveTime, setLiveTime] = useState(0);
  const lastTimeReportAtRef = useRef(0);
  const rateRef = useRef(1);
  // F-10：A-B 片段循环。
  const [abRange, setAbRange] = useState<{ a: number; b: number } | null>(null);
  const [abStartPoint, setAbStartPoint] = useState<number | null>(null);
  const abRangeRef = useRef<{ a: number; b: number } | null>(null);
  // F-12：睡眠定时。
  const [sleepPreset, setSleepPreset] = useState<SleepTimerPreset | null>(null);
  const sleepPresetRef = useRef<SleepTimerPreset | null>(null);
  const [sleepDeadlineAt, setSleepDeadlineAt] = useState<number | null>(null);
  const [sleepNow, setSleepNow] = useState(Date.now());
  // F-03：字幕导出。
  const [exportFormat, setExportFormat] = useState<SubtitleExportFormat>('srt');
  const [exportMode, setExportMode] = useState<SubtitleExportMode>('bilingual');
  const [exporting, setExporting] = useState(false);
  // F-06：字幕搜索。
  const [cueSearchQuery, setCueSearchQuery] = useState('');
  // F-17：精听挖空听写。
  const [clozeAnswers, setClozeAnswers] = useState<Record<string, Record<number, string>>>({});
  const [clozeReveal, setClozeReveal] = useState<Record<string, boolean>>({});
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

  const isFavorite = favorites.some((item) => item.videoId === videoId);
  const subtitleMode = settings.subtitle.mode;
  const showTranslation = subtitleMode !== 'original';
  const showOriginal = subtitleMode !== 'translation';
  const fontSize = settings.subtitle.fontSize ?? 20;
  const listeningFontSize = settings.subtitle.listeningFontSize ?? 20;
  const landscapeFontSize = settings.subtitle.landscapeFontSize ?? 24;
  const fontTarget: FontSizeTarget =
    sheetParent === 'listening' ? 'listening' : landscape ? 'landscape' : 'portrait';
  const fontSizeTargetValue = (target: FontSizeTarget) =>
    target === 'landscape'
      ? landscapeFontSize
      : target === 'listening'
        ? listeningFontSize
        : fontSize;
  const fontSizeTargetTitle = (target: FontSizeTarget) =>
    target === 'landscape' ? '横屏全屏字幕' : target === 'listening' ? '精听' : '竖屏逐句稿';
  const activeFontSize = fontSizeTargetValue(fontTarget);
  const activeFontProfile = FONT_SIZE_PROFILES[fontTarget];
  const hideVideo = settings.subtitle.hideVideo;
  const hideTitle = settings.subtitle.hideTitle ?? true;
  const scrollMode = settings.subtitle.scrollMode;
  const showOnVideo = settings.subtitle.showOnVideo ?? true;
  const transcriptVisible = settings.subtitle.transcript ?? true;
  const subtitlePosition = settings.subtitle.position ?? 'bottom';
  const subtitleBackground = settings.subtitle.backgroundOpacity ?? 0.55;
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

  const captionLoading = cues.length === 0 && /^正在/.test(status);
  const skeletonColor = theme.dark
    ? 'rgba(255,255,255,0.18)'
    : 'rgba(0,0,0,0.10)';
  const captionErrorLabel =
    captionLoadIssue
      ? '加载超时'
      : translationOffline
        ? '离线'
      : /没有可用/.test(status)
        ? '无字幕'
        : /^(翻译失败|字幕读取失败|重新加载失败|部分字幕翻译失败)/.test(status)
          ? '翻译失败'
          : '';
  const translationPlaceholder =
    translationPending && !translationOffline && !/翻译失败/.test(status);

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
    const feedback = captionStatusToast(status);
    if (!feedback) return;
    if (translationOffline && feedback.tone === 'error') return;
    if (captionErrorToastRef.current === feedback.message) return;
    captionErrorToastRef.current = feedback.message;
    if (feedback.tone === 'error') playerToast.error(feedback.message);
    else playerToast.info(feedback.message);
  }, [status, translationOffline]);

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

  // F-18：当前字幕句切换时做一次轻量淡入 + 上移（worklet 在 UI 线程运行）。
  const subEnterOpacity = useSharedValue(1);
  const subEnterShift = useSharedValue(0);
  const activeCueStart = activeCue?.start ?? -1;
  useEffect(() => {
    if (activeCueStart < 0) return;
    subEnterOpacity.value = 0;
    subEnterShift.value = 6;
    subEnterOpacity.value = withTiming(1, {
      duration: 180,
      easing: ReanimatedEasing.out(ReanimatedEasing.quad),
    });
    subEnterShift.value = withTiming(0, {
      duration: 180,
      easing: ReanimatedEasing.out(ReanimatedEasing.quad),
    });
  }, [activeCueStart, subEnterOpacity, subEnterShift]);
  const subtitleEnterStyle = useAnimatedStyle(() => ({
    opacity: subEnterOpacity.value,
    transform: [{ translateY: subEnterShift.value }],
  }));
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
  const cueSearchMatches = useMemo(
    () => searchCues(cues, cueSearchQuery),
    [cues, cueSearchQuery]
  );
  const exportCounts = useMemo(
    () => countExportableCues(cues, exportMode),
    [cues, exportMode]
  );
  const activeCueTokens = useMemo(
    () => (activeCue ? cueWordTokens(activeCue) : []),
    [activeCue]
  );
  const activeKaraokeStates = useMemo(() => {
    if (!settings.karaokeHighlight || !activeCue) return [];
    if (liveTime < activeCue.start - 0.2 || liveTime > activeCue.end + 0.6) {
      return [];
    }
    return tokenKaraokeState(activeCueTokens, liveTime, true);
  }, [settings.karaokeHighlight, activeCue, activeCueTokens, liveTime]);
  const sleepRemainingMs =
    sleepDeadlineAt == null ? 0 : Math.max(0, sleepDeadlineAt - sleepNow);

  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);
  useEffect(() => {
    abRangeRef.current = abRange;
  }, [abRange]);
  useEffect(() => {
    sleepPresetRef.current = sleepPreset;
  }, [sleepPreset]);

  useEffect(() => {
    if (!playing || !settings.karaokeHighlight) return;
    const timer = setInterval(() => {
      const base = progressRef.current.current;
      const elapsed = Math.max(
        0,
        (Date.now() - lastTimeReportAtRef.current) / 1000
      );
      const drift = Math.min(1.5, elapsed * (rateRef.current || 1));
      const durationCap = progressRef.current.duration || Number.MAX_SAFE_INTEGER;
      setLiveTime(Math.min(durationCap, base + drift));
    }, 100);
    return () => clearInterval(timer);
  }, [playing, settings.karaokeHighlight]);

  useEffect(() => {
    if (!playing) setLiveTime(current);
  }, [playing, current]);

  useEffect(() => {
    if (sleepDeadlineAt == null) return;
    const timer = setInterval(() => setSleepNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [sleepDeadlineAt]);

  useEffect(() => {
    if (sleepDeadlineAt == null || sleepNow < sleepDeadlineAt) return;
    setSleepDeadlineAt(null);
    setSleepPreset(null);
    sleepPresetRef.current = null;
    send('window.__kiss && window.__kiss.pause(); true;');
    mirrorPlaying(false);
    playerToast.info('睡眠定时已到，已暂停播放');
  }, [sleepNow, sleepDeadlineAt]);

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
    setAbRange(null);
    abRangeRef.current = null;
    setSleepPreset(null);
    sleepPresetRef.current = null;
    setSleepDeadlineAt(null);
    setCueSearchQuery('');
    setClozeAnswers({});
    setClozeReveal({});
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
      | 'abLoop'
      | 'cloze'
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

  const keepControlsVisible = () => {
    setControlsVisible(true);
    setControlsActivity((value) => value + 1);
  };

  useEffect(() => {
    if (
      Platform.OS === 'web' ||
      hideVideo ||
      blindMode ||
      adShowing ||
      videoProblem
    ) {
      setControlsVisible(true);
      return;
    }
    if (
      !controlsVisible ||
      !playing ||
      videoLoading ||
      videoBuffering ||
      controlsOverlayOpen
    ) {
      return;
    }
    const timer = setTimeout(
      () => setControlsVisible(false),
      CONTROLS_HIDE_DELAY_MS
    );
    return () => clearTimeout(timer);
  }, [
    playing,
    adShowing,
    blindMode,
    controlsVisible,
    controlsActivity,
    controlsOverlayOpen,
    hideVideo,
    videoLoading,
    videoBuffering,
    videoProblem,
  ]);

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
      return Promise.reject(new Error('浏览器环境不支持播放器字幕回读'));
    }
    clearWebCaptionRequest(new Error('字幕请求被新的视频替换'));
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
        reject(new Error('播放器字幕读取超时'));
      }, 40000);
      webCaptionRequestRef.current = pending;
      let attempts = 0;
      const invoke = () => {
        if (webCaptionRequestRef.current !== pending) return;
        if (!webReadyRef.current || !webRef.current) {
          attempts += 1;
          if (attempts >= 80) {
            clearWebCaptionRequest(new Error('播放器尚未就绪'));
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

  useEffect(() => {
    if (!videoId) return;
    let cancelled = false;
    if (sourceVideoIdRef.current !== videoId) {
      sourceVideoIdRef.current = videoId;
      setSourceCues([]);
      setTrackKey('');
      setAiSegmentationPlan(null);
    }
    setTranslatedCues(null);
    setTranslationPending(false);
    setProviderLabel('');
    setStatus('正在读取字幕…');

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

      if (!LAZY_TRANSLATION_ENABLED) {
        setTranslationPending(true);
        setStatus(`正在翻译字幕… 0/${cues.length}`);
        try {
          const translated = await translateCueList(
            videoId,
            cues,
            key,
            {
              contextTitle,
              from,
              shouldStop: () => cancelled,
              ignoreCache,
              anchorTime: startAtRef.current,
              getAnchorTime: () => progressRef.current.current,
            },
            (partial, provider) => {
              if (cancelled) return;
              setTranslatedCues(partial);
              setProviderLabel(providerDisplayName(provider));
              const done = partial.reduce(
                (count, cue) => count + (cue.translation ? 1 : 0),
                0
              );
              setStatus(`正在翻译字幕… ${done}/${cues.length}`);
            }
          );
          if (cancelled) return;
          setTranslatedCues(translated.cues);
          setProviderLabel(providerDisplayName(translated.provider));
          const fallback = consumeProviderFallbackNotice();
          if (fallback) {
            playerToast.info(
              `${providerDisplayName(fallback.from)} ${
                fallback.reason === 'cooling' ? '冷却中' : '不可用'
              }，已自动切到 ${providerDisplayName(fallback.to)}`
            );
          }
          setStatus('');
        } catch (error) {
          if (!cancelled) {
            setStatus(`翻译失败：${error instanceof Error ? error.message : String(error)}`);
          }
        } finally {
          if (!cancelled) setTranslationPending(false);
        }
        return;
      }

      setTranslationPending(true);
      setStatus('正在翻译当前字幕…');
      const session = createSubtitleSession({
        videoId,
        cues,
        trackKey: key,
        contextTitle,
        from,
        ignoreCache,
        initialAnchorTime: progressRef.current.current || startAtRef.current,
        durationSeconds: progressRef.current.duration || undefined,
        onProgress: (progress) => {
          if (cancelled) return;
          setTranslatedCues(progress.cues);
          setProviderLabel(providerDisplayName(progress.provider));
          if (progress.translated > 0) {
            const fallback = consumeProviderFallbackNotice();
            if (fallback) {
              playerToast.info(
                `${providerDisplayName(fallback.from)} ${
                  fallback.reason === 'cooling' ? '冷却中' : '不可用'
                }，已自动切到 ${providerDisplayName(fallback.to)}`
              );
            }
          }
          setTranslationPending(progress.pending);
          if (progress.pending) {
            setStatus('正在翻译当前字幕…');
          } else if (progress.phase === 'auto-fill') {
            setStatus(`正在补全全文字幕… ${progress.translated}/${progress.total}`);
          } else if (progress.translated > 0 || progress.total === 0) {
            setStatus('');
          }
        },
        onError: (_error, scope) => {
          if (cancelled) return;
          if (scope === 'window') {
            setStatus('部分字幕翻译失败，稍后会自动重试');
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
        void (async () => {
          const info = await loadCachedVideoInfo(videoId);
          if (cancelled) return;
          if (info) {
            setMetaTitle(info.title || initialTitle);
            setMetaAuthor(info.author || initialAuthor);
            setMetaChannelId(info.channelId ?? '');
            if (info.channelId) return;
          }
          try {
            const meta = await getVideoMeta(videoId);
            if (cancelled) return;
            setMetaTitle(meta.title || initialTitle);
            setMetaAuthor(meta.author || initialAuthor);
            setMetaChannelId(meta.channelId ?? '');
            void saveVideoInfo(videoId, meta);
          } catch {}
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
        void saveVideoInfo(videoId, meta);
        const tracks = pickCaptionTracks(
          meta.captionTracks,
          learningLang.startsWith('en') ? 'en' : learningLang
        );
        if (!tracks.length) {
          setSourceCues([]);
          setStatus('这个视频没有可用英文字幕');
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
          setStatus('正在从播放器读取字幕…');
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
              setStatus('正在读取字幕…');
              if (kind === 'offline') setTranslationOffline(true);
              return;
            }
          }
          setStatus('这个视频没有可用字幕，换一个视频试试。');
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
        // 读取视频信息失败时，错误文案可能是“无法读取该视频的信息”，
        // 不一定带网络字样；统一探测一次，断网 / 连不上 YouTube 就按网络提示处理。
        const kind = await diagnoseLoadFailure();
        if (cancelled) return;
        if (kind === 'offline' || kind === 'blocked' || isNetworkLikeError(error)) {
          setCaptionLoadIssue(kind);
          setStatus('正在读取字幕…');
          if (kind === 'offline') setTranslationOffline(true);
          return;
        }
        setStatus(`字幕读取失败：${error instanceof Error ? error.message : String(error)}`);
      }
    };
    load()
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setCaptionForceReload(false);
      });
    return () => {
      cancelled = true;
      clearWebCaptionRequest(new Error('字幕请求已取消'));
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
    settings.provider,
    settings.sourceLang,
    settings.targetLang,
    settings.autoFallbackDeepSeek,
    settings.deepseekModel,
    settings.siliconflowModel,
    settings.openrouterModel,
    settings.openaiBaseUrl,
    settings.openaiModel,
    settings.autoFreeOrder,
    settings.autoPaidOrder,
    settings.requestTimeoutMs,
    settings.deepseekThinking,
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
  const getTranscriptItemLayout = (_data: any, index: number) => {
    const heights = cueHeightsRef.current;
    const stats = cueHeightStatsRef.current;
    const fallback = stats.count > 0 ? stats.sum / stats.count : 140;
    let offset = 0;
    for (let i = 0; i < index; i += 1) {
      offset += heights.get(i) ?? fallback;
    }
    return {
      length: heights.get(index) ?? fallback,
      offset,
      index,
    };
  };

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
      if (Platform.OS === 'ios') {
        // iOS 上 unlockAsync 会让页面跟随设备物理方向；横屏退出播放页后
        // 主页会以横屏渲染。Kissly 除播放页全屏外均为竖屏，离开时必须显式锁回竖屏。
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      } else {
        ScreenOrientation.unlockAsync().catch(() => {});
      }
    };
  }, []);

  const clearOrientationResume = () => {
    orientationResumeTimers.current.forEach((timer) => clearTimeout(timer));
    orientationResumeTimers.current = [];
  };
  const scheduleOrientationResume = () => {
    clearOrientationResume();
    // Android WebView can lose its playing state while the activity rotates
    // or the window briefly loses focus. Re-check the real <video> element a
    // few times after the new layout settles instead of trusting stale React
    // state.
    [450, 1200, 2400].forEach((delay) => {
      orientationResumeTimers.current.push(
        setTimeout(() => {
          webRef.current?.injectJavaScript(
            'window.__kiss && window.__kiss.resume(); window.__kiss && window.__kiss.audio(); true;'
          );
        }, delay)
      );
    });
  };

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
      if (state === 'active') scheduleOrientationResume();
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

  const exitFullscreen = async () => {
    const wasPlaying = playing;
    try {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    } catch {}
    setFullscreen(false);
    setControlsVisible(true);
    if (wasPlaying) scheduleOrientationResume();
  };

  const handleFullscreen = async () => {
    setControlsVisible(true);
    const wasPlaying = playing;
    try {
      if (landscape || fullscreen) {
        await exitFullscreen();
      } else {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
        setFullscreen(true);
        if (wasPlaying) scheduleOrientationResume();
      }
    } catch {}
  };

  // 返回上一页：iOS 在横屏/全屏态直接离开时先把方向锁回竖屏再 pop，
  // 避免主页在转场中以横屏布局渲染（卸载清理里也有一层竖屏兜底）。
  const leavePlayer = () => {
    if (Platform.OS === 'ios' && (fullscreen || landscape)) {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)
        .catch(() => {})
        .finally(() => {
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
      if (fullscreen || landscape) {
        exitFullscreen();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [blindMode, fullscreen, landscape, modeMenu, qualitySheet, rateSheet, sheet]);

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
    const stageWidth = width || windowSize.width;
    const stageHeight = height || windowSize.height;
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

  const setSeekPreviewValue = (value: number, limit = duration) => {
    const max = Math.max(0, limit || 0);
    const next = Math.round(Math.max(0, Math.min(max, value)) * 10) / 10;
    seekPreviewRef.current = next;
    setSeekPreview(next);
  };

  const cancelSeekDrag = () => {
    seekDragRef.current = null;
    seekPreviewRef.current = null;
    clearPendingSeek();
    setSeekPreview(null);
    setSeeking(false);
  };

  const beginSeekDrag = (locationX: number, pageX: number) => {
    if (!duration || progressWidth <= 0) return;
    clearPendingSeek();
    const playhead = Math.max(0, Math.min(duration, current));
    const thumbX = (playhead / duration) * progressWidth;
    // Touching the knob should grab it, not teleport it to the finger. Touching
    // the rest of the rail keeps the familiar tap-to-seek behaviour.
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

  const commitPreviewSeek = () => {
    if (!seekDragRef.current) return;
    const value = seekPreviewRef.current;
    seekDragRef.current = null;
    if (value == null) return;
    const target = Math.max(0, Math.min(duration || value, value));
    seekPreviewRef.current = target;
    setSeekPreview(target);
    pendingSeekRef.current = target;
    if (pendingSeekTimerRef.current) {
      clearTimeout(pendingSeekTimerRef.current);
      pendingSeekTimerRef.current = null;
    }
    // Keep the preview on the target until the WebView confirms the seek, so
    // stale `current` frames cannot snap the thumb back for a moment.
    pendingSeekTimerRef.current = setTimeout(() => {
      if (pendingSeekRef.current === target) {
        pendingSeekRef.current = null;
        seekPreviewRef.current = null;
        setSeekPreview(null);
      }
    }, SEEK_CONFIRM_TIMEOUT_MS);
    seekTo(target);
  };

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
    // 播放页里的切换只作用于当前这次播放；全局固定画质在「我的 → 视频画质」里设置。
    send(`window.__kiss && window.__kiss.quality(${JSON.stringify(pref)}); true;`);
  };

  const openQualitySheet = () => {
    setModeMenu(false);
    setRateSheet(false);
    setQualitySheet(true);
  };

  const pushQualityToWeb = () => {
    const pref = qualityPrefRef.current || 'auto';
    const opts = normalizeQualityOptions(qualityOptionsRef.current);
    send(
      `window.__kiss && window.__kiss.qualityOptions && window.__kiss.qualityOptions(${JSON.stringify(opts)}); window.__kiss && window.__kiss.quality(${JSON.stringify(pref)}); true;`
    );
  };

  useEffect(() => {
    let mounted = true;
    Promise.all([loadQualityPref(), loadQualityOptions()]).then(([savedPref, savedOpts]) => {
      if (!mounted) return;
      qualityPrefRef.current = savedPref;
      setQualityPref(savedPref);
      qualityOptionsRef.current = savedOpts;
      setQualityOptions(savedOpts);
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
        clearWebCaptionRequest(new Error('播放器没有返回可用字幕'));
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
          new Error(String(message.reason || '播放器没有返回字幕数据'))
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
        cancelSeekDrag();
        resetVideoBuffering();
      }
      if (isAd) resetVideoBuffering();
      progressRef.current.current = next.current;
      progressRef.current.duration = next.duration;
      progressRef.current.bufferedStart = next.bufferedStart;
      progressRef.current.bufferedEnd = next.bufferedEnd;
      lastTimeReportAtRef.current = Date.now();
      if (!isAd) {
        // F-10：A-B 片段循环到 B 点自动回跳 A 点。
        if (message.playing !== false && abRangeRef.current) {
          const loopTarget = shouldLoopBack(next.current, abRangeRef.current);
          if (loopTarget != null) {
            seekTo(loopTarget);
          }
        }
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
          playerToast.info('本集播完，已按睡眠定时暂停');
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
          seekPreviewRef.current = null;
          setSeekPreview(null);
        }
      }
      if (typeof message.playing === 'boolean' && message.playing !== playing) {
        setPlaying(message.playing);
      }
      if (message.quality) {
        const nextQuality = String(message.quality);
        if (nextQuality !== quality) setQuality(nextQuality);
      }
      if (message.ready || message.playing) {
        setReady(true);
        webReadyRef.current = true;
        // 视频已经能播了，说明网络没问题：收起任何加载提示（包括提前探测
        // 万一误判的“未连接”），保证不会出现“实际能播却一直提示没网”。
        clearVideoLoadIssue();
        setVideoLoading(false);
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
        setVideoProblem(
          '这个视频限制了站内播放，可能需要登录、年龄验证或作者关闭了外站播放。'
        );
        return;
      }
      const token = ++videoLoadTokenRef.current;
      videoLoadFailedRef.current = true;
      void diagnoseLoadFailure().then((kind) => {
        if (token !== videoLoadTokenRef.current) return;
        setVideoLoading(false);
        if (kind === 'slow') {
          // YouTube 能连上，说明是视频本身不可播放。
          setVideoProblem(
            '这个视频限制了站内播放，可能需要登录、年龄验证或作者关闭了外站播放。'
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
    if (added) playerToast.success('已收藏视频');
    else playerToast.info('已取消视频收藏');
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
      playerToast.error(`句子收藏已满 ${SENTENCE_FAVORITE_LIMIT} 条，请先清理`);
      return;
    }
    if (result === 'added') playerToast.success('已收藏这句');
    else playerToast.info('已取消句子收藏');
  };

  const exitPrecision = () => {
    precisionContentFadeRef.current?.stop();
    precisionContentOpacity.setValue(1);
    setBlindMode(false);
    setBlindReveal(false);
    setPrecisionClozeMode(false);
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
    setPrecisionClozeMode(false);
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
            currentSettings.requestTimeoutMs,
            currentSettings.deepseekThinking
          )
        : null,
      currentSettings.provider === 'siliconflow' && siliconflowKey
        ? siliconflowConfig(
            siliconflowKey,
            currentSettings.siliconflowModel,
            currentSettings.requestTimeoutMs
          )
        : null,
      currentSettings.provider === 'openrouter' && openrouterKey
        ? openrouterConfig(
            openrouterKey,
            currentSettings.openrouterModel,
            currentSettings.requestTimeoutMs
          )
        : null,
      currentSettings.provider === 'openai' && openaiKey
        ? openaiConfig(
            openaiKey,
            currentSettings.openaiBaseUrl,
            currentSettings.openaiModel,
            currentSettings.requestTimeoutMs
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
        currentSettings.openaiBaseUrl,
        currentSettings.openaiModel,
        currentSettings.requestTimeoutMs
      );
    }
    return null;
  };

  const analyzeCue = async (cue: Cue | null) => {
    if (analysisLoading) return;
    if (!cue) {
      playerToast.info('当前还没有可分析的对话');
      return;
    }
    const config = await getConfiguredAiConfig();
    if (!config) {
      Alert.alert(
        '未配置 AI API',
        '请先在翻译设置中填写 DeepSeek、SiliconFlow 或 OpenAI 的 API Key。',
        [
          { text: '知道了', style: 'cancel' },
          {
            text: '去配置',
            onPress: () => router.push('/settings/translation' as any),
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
        error instanceof Error ? error.message : 'AI 分析失败，请稍后重试'
      );
    } finally {
      setAnalysisLoading(false);
    }
  };

  const analyzeCurrentCue = () => analyzeCue(precisionCue ?? activeCue);

  const speakWord = (word: string) => {
    try {
      Speech.stop();
      Speech.speak(word, {
        language: settings.speechAccent,
        rate: settings.speechRate,
        pitch: settings.speechPitch,
      });
    } catch {
      playerToast.info('当前设备不支持朗读');
    }
  };

  const handleWordLongPress = async (cue: Cue, cueIndex: number, rawWord: string) => {
    const word = normalizeWord(rawWord);
    if (!word) return;
    wordPressGuardRef.current = Date.now();
    const seq = ++wordLookupSeqRef.current;
    setWordCard({
      cueIndex,
      word: rawWord.replace(/[^A-Za-z'’-]/g, ''),
      sentence: cue.text,
      loading: true,
    });
    try {
      const result = await lookupWord(rawWord, cue.text, {
        targetLang: settings.targetLang,
      });
      if (seq !== wordLookupSeqRef.current) return;
      setWordCard((prev) =>
        prev && prev.word === rawWord.replace(/[^A-Za-z'’-]/g, '')
          ? {
              ...prev,
              lemma: result.lemma,
              phoneticUs: result.phoneticUs,
              phoneticUk: result.phoneticUk,
              meaning: result.meaning,
              loading: false,
              error: undefined,
            }
          : prev
      );
    } catch (error) {
      if (seq !== wordLookupSeqRef.current) return;
      setWordCard((prev) =>
        prev
          ? {
              ...prev,
              loading: false,
              error: error instanceof Error ? error.message : '查询失败，请稍后重试',
            }
          : prev
      );
    }
  };

  const toggleWordSave = () => {
    if (!wordCard || wordCard.loading || wordCard.error) return;
    const existing = vocabulary.find(
      (entry) => vocabularyKey(entry.word) === vocabularyKey(wordCard.word)
    );
    if (existing) {
      const result = toggleVocabulary(existing);
      if (result === 'removed') playerToast.info('已移出生词本');
      setWordCard((prev) => (prev ? { ...prev } : prev));
      return;
    }
    const entry = createWordEntry({
      word: wordCard.word,
      phoneticUs: wordCard.phoneticUs,
      phoneticUk: wordCard.phoneticUk,
      meaning: wordCard.meaning ?? '',
      sentence: wordCard.sentence,
      videoId,
      videoTitle: metaTitle || initialTitle,
      now: Date.now(),
    });
    const result = toggleVocabulary(entry);
    if (result === 'limit') {
      playerToast.error('生词本已满 2000 词，请先清理部分生词');
      return;
    }
    if (result === 'added') playerToast.success('已收藏到生词本');
  };

  const requestAiWordDetail = async () => {
    if (!wordCard || wordCard.aiLoading) return;
    const target = wordCard;
    setWordCard({ ...target, aiLoading: true, aiError: undefined });
    try {
      const result = await explainWordWithAi(
        target.word,
        target.sentence,
        target.meaning ?? '',
        { targetLang: settings.targetLang }
      );
      setWordCard((prev) =>
        prev && prev.word === target.word
          ? { ...prev, aiLoading: false, aiDetail: result.detail, aiError: undefined }
          : prev
      );
    } catch (error) {
      setWordCard((prev) =>
        prev && prev.word === target.word
          ? {
              ...prev,
              aiLoading: false,
              aiError: error instanceof Error ? error.message : 'AI 详解失败',
            }
          : prev
      );
    }
  };

  const replayWordCardCue = () => {
    if (!wordCard) return;
    const cue = cues[wordCard.cueIndex];
    if (!cue) return;
    seekTo(cue.start);
    send('window.__kiss && window.__kiss.play(); true;');
    mirrorPlaying(true);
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
      const left = Math.max(
        10,
        Math.min(windowSize.width - menuWidth - 10, x + width / 2 - menuWidth / 2)
      );
      const top = y + height + gap;
      if (top + menuHeight <= windowSize.height - 10) {
        setModeAnchor({ left, top });
      } else {
        setModeAnchor({
          left,
          bottom: Math.max(10, windowSize.height - (y - gap)),
        });
      }
      setModeMenu(true);
    });
  };

  const openSubtitleModeMenu = () => placeModeMenuNear(subtitleButtonRef.current);
  const openLandscapeModeMenu = () => placeModeMenuNear(landscapeCcButtonRef.current);

  const exportSubtitlePdf = async () => {
    if (!cues.length) {
      playerToast.info('还没有可导出的字幕');
      return;
    }
    try {
      const escapeHtml = (value: string) =>
        value
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      const rows = cues
        .map(
          (cue) => `<section>
            <time>${formatTime(cue.start)} – ${formatTime(cue.end)}</time>
            ${showOriginal ? `<p class="original">${escapeHtml(cue.text)}</p>` : ''}
            ${showTranslation && cue.translation ? `<p class="translation">${escapeHtml(cue.translation)}</p>` : ''}
          </section>`
        )
        .join('');
      const html = `<!doctype html><html><head><meta charset="utf-8"/>
        <style>
          body{font-family:-apple-system,BlinkMacSystemFont,"Noto Sans SC",sans-serif;color:#27251f;margin:34px 40px;line-height:1.55;}
          h1{font-size:22px;margin:0 0 4px;} .meta{color:#7a766a;font-size:12px;margin-bottom:24px;}
          section{page-break-inside:avoid;border-bottom:1px solid #e8e3d8;padding:10px 0;}
          time{display:block;color:#9b968a;font-size:10px;margin-bottom:5px;}
          .original{font-size:15px;font-weight:600;margin:0;} .translation{font-size:13px;color:#4d6658;margin:4px 0 0;}
        </style></head><body>
        <h1>${escapeHtml(metaTitle || 'YouTube 字幕')}</h1>
        <div class="meta">${escapeHtml(metaAuthor || 'YouTube')} · https://youtu.be/${videoId}</div>
        ${rows}
        </body></html>`;
      const result = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(result.uri, {
          mimeType: 'application/pdf',
          dialogTitle: '导出字幕 PDF',
          UTI: 'com.adobe.pdf',
        });
      } else {
        playerToast.error('文件已生成，但当前设备不支持分享');
      }
    } catch (error) {
      playerToast.error(
        `导出失败：${error instanceof Error ? error.message : String(error)}`
      );
    }
  };

  const exportSubtitleFile = async () => {
    if (!cues.length) {
      playerToast.info('当前没有可导出的字幕');
      return;
    }
    if (exporting) return;
    setExporting(true);
    try {
      const content = buildSubtitleExport(cues, exportFormat, exportMode);
      if (!content.trim() || exportCounts.total === 0) {
        playerToast.info('所选模式下暂无可导出的内容');
        return;
      }
      if (exportMode !== 'original' && exportCounts.missingTranslation > 0) {
        playerToast.info(
          `部分字幕尚未翻译，已仅导出已翻译内容（${exportCounts.total} 句）`
        );
      }
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        playerToast.error('当前设备不支持系统分享');
        return;
      }
      const filename = subtitleExportFilename(
        metaTitle || initialTitle || 'kissly-subtitle',
        settings.targetLang,
        exportFormat,
        exportMode
      );
      const path = `${FileSystem.cacheDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(path, content);
      await Sharing.shareAsync(path, {
        mimeType: exportFormat === 'srt' ? 'text/plain' : 'text/vtt',
        dialogTitle: '导出字幕',
        UTI: 'public.plain-text',
      });
    } catch (error) {
      playerToast.error(
        `导出失败：${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      setExporting(false);
    }
  };

  const jumpToSearchMatch = (index: number) => {
    const cue = cues[index];
    if (!cue) return;
    setSheet(false);
    followingTranscriptRef.current = true;
    setFollowingTranscript(true);
    seekTo(cue.start);
    setTimeout(() => scrollToCueIndex(index, true, 0.22), 80);
  };

  const startSleepTimer = (preset: SleepTimerPreset) => {
    const deadline = sleepDeadline(preset, Date.now());
    sleepPresetRef.current = preset;
    setSleepPreset(preset);
    setSleepDeadlineAt(deadline);
    setSleepNow(Date.now());
    if (preset === 'end-of-video') {
      playerToast.success('将在本集播完后自动暂停');
    } else {
      playerToast.success(`已设置 ${sleepTimerLabel(preset)} 后暂停`);
    }
    setSheet(false);
  };

  const cancelSleepTimer = () => {
    sleepPresetRef.current = null;
    setSleepPreset(null);
    setSleepDeadlineAt(null);
    playerToast.info('已取消睡眠定时');
  };

  const markAbStart = () => {
    setAbStartPoint(current);
    playerToast.info(`已设置 A 点 ${formatTime(current)}`);
  };

  const markAbEnd = () => {
    if (abStartPoint == null) {
      playerToast.info('请先设置 A 点');
      return;
    }
    const range = normalizeAbRange(abStartPoint, current, duration || 0);
    if (!range) {
      playerToast.error('B 点必须晚于 A 点至少 0.2 秒');
      return;
    }
    abRangeRef.current = range;
    setAbRange(range);
    playerToast.success(`A-B 循环已开启：${formatAbRange(range)}`);
    setSheet(false);
  };

  const clearAbLoop = () => {
    abRangeRef.current = null;
    setAbRange(null);
    setAbStartPoint(null);
    playerToast.info('已关闭 A-B 循环');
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
  const translationHeaderLabel =
    captionErrorLabel ||
    providerLabel ||
    (translationPending ? '加载中' : translatedCues ? '机器翻译' : '加载中');
  const showTranslationHeader =
    settings.showTranslationBadge === true &&
    showTranslation &&
    translationHeaderLabel !== '加载中';
  const rateLabel = Number.isInteger(rate) ? `${rate}x` : `${rate.toFixed(1)}x`;
  // 播放页按钮只显示当前实际播放画质；切换也只展示当前视频可用画质 + 自动。
  const qualityChipLabel = qualityLabelForActual(quality);
  const qualitySheetOptions: { value: QualityPref; label: string }[] = [
    { value: 'auto', label: '自动' },
    ...availableQualityOptions(availableQualities),
  ];
  const qualityActualPref = prefFromYouTubeLevel(quality);
  const qualitySelectedValue: QualityPref =
    qualityPref === 'auto'
      ? 'auto'
      : qualitySheetOptions.some((option) => option.value === qualityActualPref)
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
  const webUrl = `https://m.youtube.com/watch?v=${videoId}&hl=zh-CN&autoplay=0`;

  if (!videoId) {
    return (
      <View style={[styles.center, { backgroundColor: '#08060D' }]}>
        <Text style={styles.errorTitle}>缺少视频参数</Text>
      </View>
    );
  }

  const videoBlock = (
    <View
      key="video-stage"
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setVideoStageSize((current) =>
          current.width === width && current.height === height
            ? current
            : { width, height }
        );
      }}
      style={
        landscape
          ? styles.landscapeVideo
          : hideVideo
            ? styles.videoFrameHidden
            : [styles.videoFrame, { aspectRatio: 16 / 9 }]
      }
    >
      {nativeVideo ? (
          <AnyWebView
            key="watch"
            ref={webRef}
            source={{ uri: webUrl }}
            style={
              hideVideo && !landscape
                ? [
                    styles.hiddenWebview,
                    {
                      width: windowSize.width,
                      height: Math.round(windowSize.width * 9 / 16),
                    },
                  ]
                : styles.webview
            }
            originWhitelist={WATCH_ORIGIN_WHITELIST}
            javaScriptEnabled
            domStorageEnabled
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo={false}
          setSupportMultipleWindows={false}
          cacheEnabled
          javaScriptCanOpenWindowsAutomatically={false}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          userAgent={WATCH_UA}
          injectedJavaScript={playerBridgeScript(
            startAtRef.current,
            qualityPrefRef.current,
            qualityOptionsRef.current,
            settings.playerGestures !== false
          )}
          injectedJavaScriptForMainFrameOnly
          onMessage={handleMessage}
          onLoadStart={() => {
            webReadyRef.current = false;
            setReady(false);
            setVideoProblem('');
            setVideoLoading(true);
            setAvailableQualities([]);
            // 新的一次加载：清掉上一次的超时提示并重新计时。
            clearVideoLoadIssue();
            setBufferedStart(0);
            setBufferedEnd(0);
            progressRef.current.bufferedStart = 0;
            progressRef.current.bufferedEnd = 0;
            armVideoLoadingFallback();
          }}
          onLoadEnd={() => {
            send(
              playerBridgeScript(
                startAtRef.current,
                qualityPrefRef.current,
                qualityOptionsRef.current
              )
            );
            armVideoLoadingFallback();
          }}
          onError={() => {
            webReadyRef.current = false;
            clearVideoLoadingTimer();
            const token = ++videoLoadTokenRef.current;
            videoLoadFailedRef.current = true;
            setReady(false);
            setVideoProblem('');
            failVideoLoad(token);
          }}
          onOpenWindow={() => {
            // Ads frequently call window.open() for their landing page.
            // Keep all navigation inside the watch WebView.
          }}
          onShouldStartLoadWithRequest={(request: any) => {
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
          }}
        />
      ) : (
        <View style={styles.webVideoFallback}>
          <View style={styles.webVideoFallbackIcon}>
            <Ionicons name="videocam-off-outline" size={25} color="#D8CFEA" />
          </View>
          <Text style={styles.webVideoFallbackTitle}>网页预览不支持 YouTube 视频</Text>
          <Text style={styles.webVideoFallbackText}>请在 Kissly 手机 App 内播放</Text>
        </View>
      )}
      {!landscape && videoTappable ? (
        <Pressable
          feedback="none"
          style={[StyleSheet.absoluteFill, { zIndex: 2 }]}
          onPress={(event) =>
            handleVideoStageTap(event, videoStageSize.width, videoStageSize.height)
          }
        />
      ) : null}
      {videoLoading && !hideVideo && nativeVideo ? (
        <View style={styles.videoLoading} pointerEvents="none">
          {!posterFailed ? (
            <View style={styles.videoLoadingPoster}>
              <Image
                source={{ uri: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` }}
                style={styles.videoLoadingPosterImage}
                resizeMode="cover"
                fadeDuration={160}
                onError={() => setPosterFailed(true)}
              />
            </View>
          ) : null}
          <View style={styles.videoLoadingScrim} />
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      ) : null}
      {!landscape && videoTappable && (controlsVisible || showVideoBuffering) ? (
        <Pressable
          style={styles.centerPlay}
          tone="onColor"
          onPress={togglePlay}
          accessibilityRole="button"
          accessibilityLabel={showVideoBuffering ? '正在缓冲' : playing ? '暂停' : '播放'}
        >
          {showVideoBuffering ? (
            <ActivityIndicator size="large" color="#FFFFFF" />
          ) : (
            <PlayPauseIcon playing={playing} size={34} />
          )}
        </Pressable>
      ) : null}
      {!landscape && !hideVideo && !blindMode && !adShowing && nativeVideo ? (
        <Pressable
          onPress={openQualitySheet}
          hitSlop={8}
          style={({ pressed }) => [styles.qualityChip, pressed && { opacity: 0.75 }]}
          accessibilityRole="button"
          accessibilityLabel={`画质 ${qualityChipLabel}`}
        >
          <Text style={styles.qualityChipText}>{qualityChipLabel.toUpperCase()}</Text>
        </Pressable>
      ) : null}
      {!landscape &&
      !hideVideo &&
      !blindMode &&
      !adShowing &&
      !videoProblem &&
      !videoLoadIssue &&
      nativeVideo &&
      controlsVisible ? (
        <Pressable
          onPress={handleFullscreen}
          hitSlop={10}
          style={styles.videoFullscreen}
          tone="onColor"
        >
          <Ionicons name="resize-outline" size={20} color="#FFFFFF" />
        </Pressable>
      ) : null}
      {videoProblem && !hideVideo && nativeVideo ? (
        <View style={styles.problemOverlay}>
          <Ionicons name="alert-circle-outline" size={30} color="#FCA5A5" />
          <Text style={styles.problemTitle}>YouTube 未能播放这个视频</Text>
          <Text style={styles.problemText}>{videoProblem}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <Pressable style={styles.problemButton} tone="onColor" onPress={retry}>
              <Text style={styles.problemButtonText}>重试</Text>
            </Pressable>
            <Pressable
              style={[styles.problemButton, styles.problemButtonGhost]}
              tone="onColor"
              onPress={() => router.push('/youtube-account' as any)}
            >
              <Text style={styles.problemButtonText}>登录 YouTube</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {videoIssue && !hideVideo && nativeVideo ? (
        <LoadTimeoutNotice
          variant="video"
          icon={videoIssue.icon}
          title={videoIssue.title}
          message={videoIssue.message}
          onRetry={retry}
        />
      ) : null}
    </View>
  );

  const bufferStartRatio = duration
    ? Math.max(0, Math.min(1, bufferedStart / duration))
    : 0;
  const bufferEndRatio = duration
    ? Math.max(0, Math.min(1, bufferedEnd / duration))
    : 0;
  const bufferLeft = bufferStartRatio * progressWidth;
  const bufferWidth = Math.max(0, (bufferEndRatio - bufferStartRatio) * progressWidth);
  const progressRailHeight = seekGrow.interpolate({
    inputRange: [0, 1],
    outputRange: [3, 7],
  });
  const progressThumbScale = seekGrow.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.7],
  });
  const landProgressRailHeight = seekGrow.interpolate({
    inputRange: [0, 1],
    outputRange: [4, 8],
  });

  const progress = (
    <View
      style={styles.progressTouch}
      hitSlop={{ top: 13, bottom: 13, left: 12, right: 12 }}
      pointerEvents={blindMode || adShowing ? 'none' : 'auto'}
      onLayout={(event) => {
        if (seekDragRef.current) return;
        setProgressWidth(event.nativeEvent.layout.width);
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(event) => {
        setSeeking(true);
        beginSeekDrag(event.nativeEvent.locationX, event.nativeEvent.pageX);
      }}
      onResponderMove={(event) => {
        moveSeekDrag(event.nativeEvent.pageX);
      }}
      onResponderRelease={() => {
        commitPreviewSeek();
        setSeeking(false);
      }}
      onResponderTerminate={() => {
        commitPreviewSeek();
        setSeeking(false);
      }}
      onResponderTerminationRequest={() => false}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.progressRail,
          { backgroundColor: theme.colors.borderStrong, height: progressRailHeight },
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
              backgroundColor: theme.colors.primary,
              width: duration
                ? Math.max(
                    0,
                    Math.min(
                      progressWidth,
                      ((seekPreview ?? current) / duration) * progressWidth
                    )
                  )
                : 0,
            },
          ]}
        />
      </Animated.View>
      {seeking ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.progressThumb,
            {
              backgroundColor: theme.colors.primary,
              transform: [{ scale: progressThumbScale }],
              left: duration
                ? Math.max(
                    0,
                    Math.min(
                      progressWidth,
                      ((seekPreview ?? current) / duration) * progressWidth
                    )
                  )
                : 0,
            },
          ]}
        />
      ) : null}
    </View>
  );

  const timeRow = (
    <View style={styles.timeRow}>
      <Text style={[styles.timeText, { color: theme.colors.textTertiary }]}>
        {formatTime(seekPreview ?? current)}
      </Text>
      <Text style={[styles.timeText, { color: theme.colors.textTertiary }]}>
        {formatTime(duration)}
      </Text>
    </View>
  );

  const transport = (
    <View style={styles.transport}>
      <Pressable
        onPress={openRateSheet}
        hitSlop={8}
        style={styles.speedButton}
        accessibilityLabel={`播放速度 ${rateLabel}`}
      >
        <SpeedIcon color={theme.colors.text} size={27} />
        {!defaultRate ? (
          <View
            style={[
              styles.speedBadge,
              { backgroundColor: theme.colors.primary },
            ]}
          >
            <Text style={styles.speedBadgeText}>{rateLabel}</Text>
          </View>
        ) : null}
      </Pressable>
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
          accessibilityLabel={blindReveal ? '隐藏原文' : '显示原文和译文'}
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
          accessibilityLabel={loopSentence ? '关闭单句循环' : '开启单句循环'}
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

  const controls = !landscape ? (
    <View
      style={[
        styles.controls,
        {
          backgroundColor: theme.colors.playerBg,
          borderTopColor: theme.colors.playerBg,
          paddingBottom: Math.max(16, insets.bottom),
        },
      ]}
    >
      {!blindMode ? progress : null}
      {!blindMode ? timeRow : null}
      {transport}
      {blindMode ? (
        <View style={styles.bottomActions}>
          <Pressable
            style={styles.action}
            onPress={analyzeCurrentCue}
            accessibilityLabel="AI 对话分析"
          >
            <Ionicons name="sparkles-outline" size={24} color={theme.colors.textSecondary} />
          </Pressable>
          <Pressable
            style={styles.action}
            onPress={togglePrecisionTranslation}
            accessibilityLabel="显示或隐藏译文"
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
            onPress={() => {
              setPrecisionClozeMode((value) => !value);
              setBlindReveal(false);
            }}
            accessibilityLabel={precisionClozeMode ? '关闭挖空听写' : '开启挖空听写'}
          >
            <Ionicons
              name="create-outline"
              size={24}
              color={precisionClozeMode ? theme.colors.primary : theme.colors.textSecondary}
            />
          </Pressable>
          <Pressable
            style={styles.action}
            onPress={exitPrecision}
            accessibilityLabel="退出精听"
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
            accessibilityLabel="收藏当前句"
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
            accessibilityLabel="字幕设置"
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
            accessibilityLabel={isFavorite ? '取消收藏' : '收藏'}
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
            accessibilityLabel="进入精听"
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
            accessibilityLabel="全屏"
          >
            <Ionicons name="resize-outline" size={24} color={theme.colors.text} />
          </Pressable>
        </View>
      )}
    </View>
  ) : null;

  const landscapeOverlay = landscape ? (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {showVideoBuffering && !controlsVisible ? (
        <View style={styles.landBuffering} pointerEvents="none">
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
      ) : null}
      <Pressable
        feedback="none"
        // YouTube's ad UI (including Skip Ad) lives in the WebView. Keep the
        // full-screen tap catcher out of the way while an ad is playing.
        pointerEvents={adShowing || videoLoadIssue ? 'none' : 'auto'}
        style={StyleSheet.absoluteFill}
        onPress={(event) =>
          handleVideoStageTap(event, windowSize.width, windowSize.height)
        }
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
          <View style={[styles.landTop, { paddingTop: Math.max(8, insets.top) }]}>
            <View
              style={[
                styles.landProgressPill,
                { backgroundColor: 'rgba(18,15,23,0.55)' },
              ]}
            >
              <Text style={styles.landTime}>{formatTime(seekPreview ?? current)}</Text>
              <View
                pointerEvents={adShowing ? 'none' : 'auto'}
                style={styles.landProgressTouch}
                hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
                onLayout={(event) => {
                  if (seekDragRef.current) return;
                  setProgressWidth(event.nativeEvent.layout.width);
                }}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={(event) => {
                  keepControlsVisible();
                  setSeeking(true);
                  beginSeekDrag(event.nativeEvent.locationX, event.nativeEvent.pageX);
                }}
                onResponderMove={(event) => {
                  keepControlsVisible();
                  moveSeekDrag(event.nativeEvent.pageX);
                }}
                onResponderRelease={() => {
                  keepControlsVisible();
                  commitPreviewSeek();
                  setSeeking(false);
                }}
                onResponderTerminate={() => {
                  keepControlsVisible();
                  commitPreviewSeek();
                  setSeeking(false);
                }}
                onResponderTerminationRequest={() => false}
              >
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.landProgressRail,
                    { height: landProgressRailHeight },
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
                                ((seekPreview ?? current) / duration) * progressWidth
                              )
                            )
                          : 0,
                      },
                    ]}
                  />
                </Animated.View>
                {seeking ? (
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.landProgressThumb,
                      {
                        backgroundColor: theme.colors.primary,
                        transform: [{ scale: progressThumbScale }],
                        left: duration
                          ? Math.max(
                              0,
                              Math.min(
                                progressWidth,
                                ((seekPreview ?? current) / duration) * progressWidth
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
              accessibilityLabel={`画质 ${qualityChipLabel}`}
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
              accessibilityLabel="退出全屏"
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
              {showVideoBuffering ? (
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
        <View
          style={[
            styles.landSubWrap,
            subtitlePosition === 'top'
              ? {
                  top: controlsVisible
                    ? Math.max(56, insets.top + 44)
                    : Math.max(18, insets.top + 12),
                }
              : {
                  bottom: controlsVisible
                    ? Math.max(28, insets.bottom + 18)
                    : Math.max(20, insets.bottom + 12),
                },
          ]}
          pointerEvents="none"
        >
          <Reanimated.View
            style={[
              styles.landSubBox,
              {
                backgroundColor:
                  subtitleBackground > 0
                    ? `rgba(16,13,24,${subtitleBackground})`
                    : 'transparent',
              },
              subtitleEnterStyle,
            ]}
          >
            {showOriginal ? (
              <Text
                style={[
                  styles.landSubOriginal,
                  {
                    fontSize: landscapeOriginalStyle.fontSize,
                    fontFamily: originalFont,
                    fontWeight: landscapeOriginalStyle.fontWeight,
                  },
                ]}
                numberOfLines={3}
              >
                {settings.karaokeHighlight && activeKaraokeStates.length > 0
                  ? renderOverlayOriginalTokens(activeCue)
                  : activeCue.text}
              </Text>
            ) : null}
            {showTranslation && activeCue.translation ? (
              <Text
                style={[
                  styles.landSubTranslation,
                  {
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
          </Reanimated.View>
        </View>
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
    </View>
  ) : null;

  function tokenColorForKaraoke(
    state: 'past' | 'current' | 'future' | undefined
  ) {
    if (state === 'past') return theme.colors.primary;
    if (state === 'current') return theme.colors.primary;
    return theme.colors.text;
  }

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
            ...(hasTimed ? { color: tokenColorForKaraoke(state) } : null),
            ...(state === 'current'
              ? { backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 3 }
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

  function renderTranscriptOriginalTokens(cue: Cue, cueIndex: number) {
    const tokens = cueWordTokens(cue);
    const active = cueIndex === activeIndex;
    const states =
      active &&
      settings.karaokeHighlight &&
      activeKaraokeStates.length === tokens.length
        ? activeKaraokeStates
        : [];
    const hasTimed = states.length > 0;
    return tokens.map((token, index) => {
      if (!token.isWord) {
        return (
          <Text key={`cue-token-${index}`}>{token.text}</Text>
        );
      }
      const normalized = normalizeWord(token.text);
      const inVocabulary =
        settings.vocabularyHighlight &&
        Boolean(normalized) &&
        vocabularyWordSet.has(vocabularyKey(normalized));
      const state = hasTimed ? states[index] : undefined;
      return (
        <Text
          key={`cue-token-${index}`}
          suppressHighlighting
          onLongPress={(event) => {
            event?.stopPropagation?.();
            void handleWordLongPress(cue, cueIndex, token.text);
          }}
          style={{
            ...(hasTimed ? { color: tokenColorForKaraoke(state) } : null),
            ...(state === 'current'
              ? {
                  color: theme.colors.primary,
                  backgroundColor: theme.colors.primarySoft,
                  borderRadius: 3,
                }
              : null),
            ...(inVocabulary
              ? {
                  color: theme.colors.warning,
                  fontWeight: '800' as const,
                  textDecorationLine: 'underline' as const,
                }
              : null),
          }}
        >
          {token.text}
        </Text>
      );
    });
  }

  function renderTranscriptCue(cue: Cue, index: number) {
    const active = index === activeIndex;
    const past = index < activeIndex;
    if (active) activeCueIndexRef.current = index;
    const visible =
      index >= visibleCueRange.first && index <= visibleCueRange.last;
    const translationFontSize = transcriptTranslationStyle.fontSize;
    const chineseTarget = settings.targetLang.startsWith('zh');
    // Chinese packs more meaning per line than the English source, so one
    // translated line covers a one-line source and two lines cover longer ones.
    // Reserving that space up front keeps the row height identical when the
    // translation arrives, which is what stops the list from jumping.
    const measuredSourceLines = cueSourceLinesRef.current.get(index);
    const sourceLines =
      measuredSourceLines ??
      Math.min(3, Math.max(1, Math.ceil(cue.text.length / 36)));
    const translationReserveLines = chineseTarget
      ? sourceLines >= 2
        ? 2
        : 1
      : 1;
    const saved = active
      ? sentenceFavorites.some(
          (fav) => fav.id === sentenceFavoriteId(videoId, cue.start)
        )
      : false;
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
        }}
      >
        <Pressable
          onPress={() => seekFromTranscript(cue, index)}
          feedback="ripple"
          radius={0}
          style={styles.cue}
          accessibilityLabel={`跳到 ${formatTime(cue.start)}`}
        >
          <View style={styles.cueHeader}>
            {active ? (
              <>
                <Text style={[styles.cueTime, { color: theme.colors.textSecondary }]}>
                  {formatTime(cue.start)}
                </Text>
                <Pressable
                  onPress={(event) => {
                    event.stopPropagation();
                    toggleCueFavorite(cue);
                  }}
                  hitSlop={8}
                  accessibilityLabel={saved ? '取消收藏这句' : '收藏这句'}
                  style={styles.cueHeart}
                >
                  <PopIcon
                    active={saved}
                    iconOn="heart"
                    iconOff="heart-outline"
                    size={19}
                    colorOn={theme.colors.primary}
                    colorOff={theme.colors.textSecondary}
                  />
                </Pressable>
              </>
            ) : null}
          </View>
          <CueFade
            active={active}
            paused={!playing}
            visible={visible}
            past={past}
          >
            {showOriginal ? (
              <Text
                onTextLayout={(event) => {
                  cueSourceLinesRef.current.set(
                    index,
                    Math.max(1, event.nativeEvent.lines.length)
                  );
                }}
                style={[
                  styles.cueOriginal,
                  {
                    color: active
                      ? activeKaraokeStates.length > 0
                        ? theme.colors.text
                        : theme.colors.primary
                      : theme.colors.text,
                    fontSize: transcriptOriginalStyle.fontSize,
                    lineHeight: transcriptOriginalStyle.lineHeight,
                    fontFamily: originalFont,
                    fontWeight: transcriptOriginalStyle.fontWeight,
                  },
                ]}
              >
                {renderTranscriptOriginalTokens(cue, index)}
              </Text>
            ) : null}
            {showTranslation && (cue.translation || translationPlaceholder) ? (
              <View
                style={{
                  marginTop: showOriginal ? 10 : 0,
                  minHeight: chineseTarget
                    ? transcriptTranslationLineHeight * translationReserveLines
                    : undefined,
                }}
              >
                {cue.translation ? (
                  <Text
                    style={[
                      styles.cueTranslation,
                      {
                        color: theme.colors.textSecondary,
                        fontSize: translationFontSize,
                        lineHeight: transcriptTranslationStyle.lineHeight,
                        fontFamily: translationFont,
                        fontWeight: transcriptTranslationStyle.fontWeight,
                      },
                      active && {
                        color: showOriginal
                          ? theme.colors.text
                          : theme.colors.primary,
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
                    lineHeight={transcriptTranslationLineHeight}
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
  };

  const transcript = (
    <View style={styles.transcriptWrap}>
      <FlatList
        ref={scrollRef}
        style={{ flex: 1 }}
        data={cues}
        keyExtractor={(cue, index) => `${cue.start}-${index}`}
        renderItem={({ item, index }) => renderTranscriptCue(item, index)}
        // Keep the viewable range out of extraData: it is derived from this
        // list itself, so feeding it back made VirtualizedList reset its
        // viewability cache on every callback and loop during font changes.
        extraData={`${activeIndex}|${playing}|${fontSize}|${subtitleMode}|${settings.subtitle.originalWeight}|${settings.subtitle.translationWeight}|${settings.targetLang}`}
        getItemLayout={getTranscriptItemLayout}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        updateCellsBatchingPeriod={40}
        windowSize={5}
        removeClippedSubviews={false}
        contentContainerStyle={{
          paddingTop: TRANSCRIPT_CONTENT_PADDING_TOP,
          paddingBottom: 240,
          flexGrow: cues.length === 0 ? 1 : 0,
        }}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        bounces={false}
        overScrollMode="never"
        onScroll={(event) => {
          const contentOffset = event.nativeEvent.contentOffset.y;
          transcriptOffsetRef.current = Math.max(0, contentOffset);
          if (contentOffset < -0.5 && !transcriptBounceClampRef.current) {
            transcriptBounceClampRef.current = true;
            scrollRef.current?.scrollToOffset({ offset: 0, animated: false });
            setTimeout(() => {
              transcriptBounceClampRef.current = false;
            }, 120);
          }
        }}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => {
          pendingScrollRef.current = null;
          followingTranscriptRef.current = false;
          setFollowingTranscript(false);
        }}
        onMomentumScrollEnd={() => {
          maybeResumeTranscriptFollow();
        }}
        onContentSizeChange={(_, height) => {
          transcriptContentHeightRef.current = height;
          if (!followingTranscriptRef.current || transcriptInitializedRef.current) return;
          requestAnimationFrame(() => scrollTranscriptToActive(false));
        }}
        onLayout={(event) => {
          transcriptViewportRef.current = event.nativeEvent.layout.height;
          if (!followingTranscriptRef.current) return;
          requestAnimationFrame(() => scrollTranscriptToActive(false));
        }}
        onViewableItemsChanged={onTranscriptViewableItemsChanged}
        viewabilityConfig={transcriptViewabilityConfig}
        ListEmptyComponent={
          captionLoading && !captionIssue ? (
            <TranscriptSkeleton
              originalHeight={transcriptOriginalStyle.fontSize}
              translationHeight={transcriptTranslationStyle.fontSize}
              color={skeletonColor}
            />
          ) : undefined
        }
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
          accessibilityLabel="回到当前播放句"
        >
          <Ionicons name="locate-outline" size={15} color={theme.colors.primary} />
          <Text style={[styles.followCurrentText, { color: theme.colors.primary }]}>
            回到当前
          </Text>
        </Pressable>
      ) : null}
    </View>
  );

  const listeningOriginalLabel =
    listeningOriginalMode === 'always'
      ? '一开始就显示'
      : listeningOriginalMode === 'after'
        ? '听完自动显示'
        : '听完轻点显示';
  const listeningTranslationLabel =
    listeningTranslationMode === 'always'
      ? '始终显示'
      : listeningTranslationMode === 'together'
        ? '和原文一起'
        : '轻点显示';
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
              精听 {precisionPass}/{listeningRepeatCount}
            </Text>
          </View>
        </View>

        {precisionCue ? (
          <View style={{ flex: 1, marginTop: 22 }}>
            <Animated.View style={{ flex: 1, opacity: precisionContentOpacity }}>
            {blindReveal ? (
              <Text
                style={{
                  color: theme.colors.text,
                  fontSize: listeningOriginalStyle.fontSize,
                  lineHeight: listeningOriginalStyle.lineHeight,
                  fontFamily: originalFont,
                  fontWeight: listeningOriginalStyle.fontWeight,
                }}
              >
                {precisionCue.text}
              </Text>
            ) : precisionClozeMode ? (
              (() => {
                const clueKey = `blind:${precisionCue.start}`;
                const built = buildCloze(precisionCue.text);
                const answers = clozeAnswers[clueKey] ?? {};
                if (!built.blanks.length) {
                  return (
                    <Text style={{ color: theme.colors.textTertiary, fontSize: 13 }}>
                      这句没有适合挖空的实词，直接盲听吧。
                    </Text>
                  );
                }
                return (
                  <View>
                    <Text
                      style={{
                        color: theme.colors.text,
                        fontSize: listeningOriginalStyle.fontSize,
                        lineHeight: listeningOriginalStyle.lineHeight,
                        fontFamily: originalFont,
                        fontWeight: listeningOriginalStyle.fontWeight,
                      }}
                    >
                      {built.segments.map((segment, index) =>
                        segment.blank ? (
                          <Text key={`b-${index}`} style={{ color: theme.colors.primary, fontWeight: '800' }}>
                            {` ____${(segment.blankIndex ?? 0) + 1}____ `}
                          </Text>
                        ) : (
                          <Text key={`s-${index}`}>{segment.text}</Text>
                        )
                      )}
                    </Text>
                    <View style={{ marginTop: 16, gap: 8 }}>
                      {built.blanks.map((blank, index) => {
                        const value = answers[index] ?? '';
                        const status = clozeAnswerStatus(value, blank);
                        const borderColor =
                          status === 'correct'
                            ? theme.colors.success
                            : status === 'wrong'
                              ? theme.colors.danger
                              : theme.colors.border;
                        return (
                          <View key={`cb-${index}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={{ color: theme.colors.textTertiary, fontSize: 12, width: 22 }}>
                              {index + 1}.
                            </Text>
                            <TextInput
                              value={value}
                              onChangeText={(text) =>
                                setClozeAnswers((prev) => ({
                                  ...prev,
                                  [clueKey]: { ...(prev[clueKey] ?? {}), [index]: text },
                                }))
                              }
                              autoCapitalize="none"
                              autoCorrect={false}
                              placeholder="听写挖空的单词"
                              placeholderTextColor={theme.colors.textTertiary}
                              style={{
                                flex: 1,
                                height: 40,
                                borderRadius: RADIUS.control,
                                borderWidth: 1,
                                borderColor,
                                paddingHorizontal: 12,
                                color: theme.colors.text,
                                fontSize: 14,
                                backgroundColor: theme.colors.surfaceAlt,
                              }}
                            />
                            {status === 'correct' ? (
                              <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />
                            ) : status === 'wrong' ? (
                              <Ionicons name="close-circle" size={20} color={theme.colors.danger} />
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  </View>
                );
              })()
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
                  color: theme.colors.textSecondary,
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
                    ? '轻点显示原文'
                    : '轻点显示原文和译文'
                  : '轻点显示译文'}
              </Text>
            ) : null}
            </Animated.View>
          </View>
        ) : (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <Text style={{ color: theme.colors.textTertiary, fontSize: 14 }}>
              播放到有字幕的位置后会自动出现。
            </Text>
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
    <View style={[styles.rateSheetMask, landscape && styles.rateSheetMaskLandscape]}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.rateSheetBackdrop, { opacity: rateSheetOpacity }]}
      />
      <Pressable feedback="none" style={StyleSheet.absoluteFill} onPress={() => setRateSheet(false)} />
      <Animated.View
        onLayout={handleRateSheetLayout}
        style={[
          styles.rateSheetCard,
          landscape && styles.rateSheetCardLandscape,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            paddingBottom: Math.max(18, insets.bottom + 10),
            transform: landscape
              ? [{ scale: rateSheetScale }]
              : [{ translateY: rateSheetTranslateY }],
          },
        ]}
      >
        <View style={[styles.sheetHandle, { backgroundColor: theme.colors.border }]} />
        <Text style={[styles.rateSheetTitle, { color: theme.colors.text }]}>调节播放速度</Text>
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
                    color: active ? '#FFFFFF' : theme.colors.textSecondary,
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
    <View style={[styles.rateSheetMask, landscape && styles.rateSheetMaskLandscape]}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.rateSheetBackdrop, { opacity: qualitySheetOpacity }]}
      />
      <Pressable feedback="none" style={StyleSheet.absoluteFill} onPress={() => setQualitySheet(false)} />
      <Animated.View
        onLayout={handleQualitySheetLayout}
        style={[
          styles.rateSheetCard,
          landscape && styles.rateSheetCardLandscape,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            paddingBottom: Math.max(18, insets.bottom + 10),
            transform: landscape
              ? [{ scale: qualitySheetScale }]
              : [{ translateY: qualitySheetTranslateY }],
          },
        ]}
      >
        <View style={[styles.sheetHandle, { backgroundColor: theme.colors.border }]} />
        <Text style={[styles.rateSheetTitle, { color: theme.colors.text }]}>当前视频画质</Text>
        <View style={styles.qualityOptionRow}>
          {qualitySheetOptions.map((option) => {
            const active = qualitySelectedValue === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => applyQualityPref(option.value)}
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
                    color: active ? '#FFFFFF' : theme.colors.textSecondary,
                    fontSize: 12.5,
                    fontWeight: '800',
                  }}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.rateValueLabel, { color: theme.colors.textSecondary, fontSize: 12 }]}>
          {availableQualities.length
            ? `当前播放：${qualityChipLabel}`
            : `当前播放：${qualityChipLabel} · 正在获取可用画质…`}
        </Text>
        <Text style={[styles.qualityHintText, { color: theme.colors.textTertiary }]}>
          这里只影响当前视频；如需所有视频固定画质，请到「我的 → 视频画质」设置，视频不支持时会自动回落到最高可用画质。
        </Text>
      </Animated.View>
    </View>
  );

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: landscape ? '#000000' : theme.colors.playerBg },
      ]}
    >
      <StatusBar hidden={landscape} style={landscape || theme.dark ? 'light' : 'dark'} />

      <View
        style={[
          styles.header,
          { paddingTop: Math.max(8, insets.top) },
          landscape && { display: 'none' },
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
                退出
              </Text>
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
                          {displayAuthor ? '· ' : ''}译 · {translationHeaderLabel}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </>
              ) : showTranslationHeader ? (
                <Text
                  numberOfLines={1}
                  style={[styles.headerProvider, { color: theme.colors.textTertiary }]}
                >
                  译 · {translationHeaderLabel}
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

      {videoBlock}

      {!landscape && !hideVideo ? (
        <View
          pointerEvents="none"
          style={[
            styles.videoBottomGap,
            blindMode && styles.precisionVideoGap,
            { backgroundColor: theme.colors.playerBg },
          ]}
        />
      ) : null}

      {!landscape ? (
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
              {progress}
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
      ) : (
        <>
          {landscapeOverlay}
        </>
      )}

      {rateSheetMounted ? rateSheetOverlay() : null}
      {qualitySheetMounted ? qualitySheetOverlay() : null}

      {modeMenuTransition.mounted ? modeMenuOverlay() : null}
      {sheetMounted ? sheetOverlay() : null}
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
                  {option.label}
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
      main: '更多设置',
      scroll: '字幕滚动',
      sentence: '断句模式',
      font: '字体',
      fontSize: '字体大小',
      listening: '精听设置',
      listeningOriginal: '原文',
      listeningTranslation: '翻译',
      listeningRepeat: '每句播放遍数',
      listeningInterval: '每遍间隔',
      analysis: 'AI 对话分析',
      search: '搜索字幕',
      export: '导出字幕',
      sleep: '睡眠定时',
      abLoop: 'A-B 片段循环',
      cloze: '挖空听写',
      record: '跟读录音',
      settingsMore: '字幕与手势',
    };
    const listeningSheet =
      sheetParent === 'listening' ||
      sheetPanel === 'listening' ||
      sheetPanel === 'listeningOriginal' ||
      sheetPanel === 'listeningTranslation' ||
      sheetPanel === 'listeningRepeat' ||
      sheetPanel === 'listeningInterval' ||
      sheetPanel === 'analysis';
    const centeredSheet = landscape;
    const rootPanel =
      sheetPanel === 'main' ||
      sheetPanel === 'listening' ||
      sheetPanel === 'analysis' ||
      sheetPanel === 'search' ||
      sheetPanel === 'export' ||
      sheetPanel === 'sleep' ||
      sheetPanel === 'abLoop' ||
      sheetPanel === 'cloze' ||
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
                  width: Math.min(720, Math.round(windowSize.width * 0.66)),
                  height: Math.min(640, Math.round(windowSize.height * 0.88)),
                  ...radiusStyle(RADIUS.modal),
                  paddingTop: 14,
                  paddingBottom: Math.max(14, insets.bottom),
                  transform: [{ scale: sheetScale }],
                }
              : {
                  maxHeight: listeningSheet ? '80%' : '92%',
                  paddingBottom: Math.max(24, insets.bottom),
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
            {sheetPanel === 'main' && !landscape ? (
              <>
                <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
                  <SheetRow
                    icon="language-outline"
                    title="显示翻译"
                    right={<SwitchPill value={showTranslation} onPress={toggleTranslation} />}
                  />
                  <SheetRow
                    icon="color-wand-outline"
                    title="翻译引擎"
                    value={providerDisplayName(settings.provider)}
                    onPress={() => {
                      setSheet(false);
                      router.push('/settings/translation' as any);
                    }}
                  />
                </View>

                <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
                  <SheetRow
                    icon="text-outline"
                    title="逐词高亮"
                    subtitle={
                      activeCue?.tokens?.length
                        ? '按词级时间轴着色当前词'
                        : '无词级时间时整句高亮'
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
                    title="生词高亮"
                    subtitle="字幕里标注已收藏的单词"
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
                    title="播放手势"
                    subtitle="长按 2 倍速 · 双击两侧 ±10 秒"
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
                    title="字幕滚动"
                    value={settings.subtitle.scrollMode === 'top' ? '置顶' : '翻页'}
                    onPress={() => openSheetPanel('scroll', 'main')}
                  />
                  <SheetRow
                    icon="cut-outline"
                    title="断句模式"
                    value={sentenceModeLabel(settings.subtitle.sentenceMode)}
                    onPress={() => openSheetPanel('sentence', 'main')}
                  />
                  <SheetRow
                    icon="text-outline"
                    title="字体大小"
                    subtitle="仅竖屏逐句稿"
                    value={`${fontSize}px`}
                    onPress={() => openSheetPanel('fontSize', 'main')}
                  />
                  <SheetRow
                    icon="brush-outline"
                    title="字体"
                    value="默认"
                    onPress={() => openSheetPanel('font', 'main')}
                  />
                </View>

                <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
                  <SheetRow
                    icon="search-outline"
                    title="搜索字幕"
                    subtitle={cues.length ? `共 ${cues.length} 句，可搜原文和译文` : '当前没有字幕'}
                    keepSubtitle
                    onPress={() => openSheetPanel('search', 'main')}
                  />
                  <SheetRow
                    icon="document-text-outline"
                    title="导出字幕"
                    subtitle="SRT / VTT，原文 / 译文 / 双语"
                    keepSubtitle
                    onPress={() => openSheetPanel('export', 'main')}
                  />
                  <SheetRow
                    icon="git-compare-outline"
                    title="A-B 片段循环"
                    value={formatAbRange(abRange)}
                    onPress={() => openSheetPanel('abLoop', 'main')}
                  />
                  <SheetRow
                    icon="moon-outline"
                    title="睡眠定时"
                    value={
                      sleepPreset == null
                        ? '关闭'
                        : sleepDeadlineAt != null
                          ? formatSleepRemaining(sleepRemainingMs)
                          : '本集结束'
                    }
                    onPress={() => openSheetPanel('sleep', 'main')}
                  />
                  <SheetRow
                    icon="create-outline"
                    title="挖空听写"
                    subtitle="把当前句关键词挖空，边听边写"
                    keepSubtitle
                    onPress={() => openSheetPanel('cloze', 'main')}
                  />
                  <SheetRow
                    icon="mic-outline"
                    title="跟读录音"
                    subtitle="录音回放，对比自己的发音"
                    keepSubtitle
                    onPress={() => openSheetPanel('record', 'main')}
                  />
                  <SheetRow
                    icon="book-outline"
                    title="生词本"
                    subtitle={`${vocabulary.length} 个生词`}
                    keepSubtitle
                    onPress={() => {
                      setSheet(false);
                      router.push('/vocabulary' as any);
                    }}
                  />
                </View>

                <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
                  <SheetRow
                    icon="eye-off-outline"
                    title="隐藏视频"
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
                    title="隐藏标题"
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
                    title="播放时屏幕常亮"
                    subtitle="播放页不会自动变暗或锁屏"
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
                    title="分享视频"
                    onPress={() => {
                      shareVideo();
                      setSheet(false);
                    }}
                  />
                  <SheetRow
                    icon="bookmark-outline"
                    title={isFavorite ? '取消收藏' : '收藏视频'}
                    hideChevron
                    right={
                      <Ionicons
                        name={isFavorite ? 'bookmark' : 'bookmark-outline'}
                        size={19}
                        color={theme.colors.textSecondary}
                      />
                    }
                    onPress={() => {
                      saveFavorite();
                      setSheet(false);
                    }}
                  />
                  <SheetRow
                    icon="document-text-outline"
                    title="导出字幕 PDF"
                    subtitle={
                      cues.length
                        ? `${cues.length} 句${showExplainerCopy ? ' · 含双语对照' : ''}`
                        : '当前没有字幕'
                    }
                    keepSubtitle
                    onPress={() => {
                      setSheet(false);
                      exportSubtitlePdf();
                    }}
                  />
                  <SheetRow
                    icon="albums-outline"
                    title="频道详情"
                    value={metaAuthor || 'YouTube'}
                    onPress={() => {
                      setSheet(false);
                      router.push({
                        pathname: '/channel',
                        params: {
                          channelId: metaChannelId,
                          title: metaAuthor || 'YouTube',
                        },
                      } as any);
                    }}
                  />
                  <SheetRow
                    icon="person-circle-outline"
                    title="登录 YouTube"
                    subtitle="同步订阅与账号播放权限"
                    onPress={() => {
                      setSheet(false);
                      router.push('/youtube-account' as any);
                    }}
                  />
                </View>

                <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
                  <SheetRow
                    icon="refresh-outline"
                    title="重新翻译字幕"
                    subtitle="清除本地字幕缓存，重新加载并逐段翻译"
                    onPress={() => {
                      setSheet(false);
                      retranslate();
                    }}
                  />
                </View>
              </>
            ) : null}

            {sheetPanel === 'main' && landscape ? (
              <>
                <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
                  <SheetRow
                    icon="color-wand-outline"
                    title="翻译引擎"
                    value={providerDisplayName(settings.provider)}
                    onPress={() => {
                      setSheet(false);
                      router.push('/settings/translation' as any);
                    }}
                  />
                </View>

                <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
                  <SheetRow
                    icon="cut-outline"
                    title="断句模式"
                    value={sentenceModeLabel(settings.subtitle.sentenceMode)}
                    onPress={() => openSheetPanel('sentence', 'main')}
                  />
                  <SheetRow
                    icon="text-outline"
                    title="字体大小"
                    subtitle="仅横屏全屏字幕"
                    value={`${landscapeFontSize}px`}
                    onPress={() => openSheetPanel('fontSize', 'main')}
                  />
                </View>

                <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
                  <SheetRow
                    icon="sunny-outline"
                    title="播放时屏幕常亮"
                    subtitle="播放页不会自动变暗或锁屏"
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
                    title="分享视频"
                    onPress={() => {
                      shareVideo();
                      setSheet(false);
                    }}
                  />
                  <SheetRow
                    icon="bookmark-outline"
                    title={isFavorite ? '取消收藏' : '收藏视频'}
                    hideChevron
                    right={
                      <Ionicons
                        name={isFavorite ? 'bookmark' : 'bookmark-outline'}
                        size={19}
                        color={theme.colors.textSecondary}
                      />
                    }
                    onPress={() => {
                      saveFavorite();
                      setSheet(false);
                    }}
                  />
                </View>
              </>
            ) : null}

            {sheetPanel === 'scroll' ? (
              <View style={styles.optionList}>
                {[
                  {
                    id: 'top' as const,
                    title: '置顶',
                    desc: '当前句始终固定在最上面，边听边看下一句。',
                  },
                  {
                    id: 'page' as const,
                    title: '翻页',
                    desc: '字幕按顺序往下播放，当前句接近底部时再翻页。',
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
                    title: '智能断句',
                    desc: '本地分析语法和从句，优先按意思分段；长句再按词数和时长均衡切分，没有标点的自动字幕会结合停顿识别句子。',
                  },
                  {
                    id: 'ai' as const,
                    title: 'AI 断句',
                    desc: '调用已配置的 AI 引擎按语义分段；未配置引擎或请求失败时自动回退智能断句。',
                  },
                  {
                    id: 'whole' as const,
                    title: '整句',
                    desc: '一张卡就是一个完整句子，能看清整句的结构和语法，翻译也更准确。',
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
                  原文 · {learningLang.toUpperCase()}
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
                          {option.label}
                        </Text>
                        {showExplainerCopy ? (
                          <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 2 }}>
                            {option.description}
                          </Text>
                        ) : null}
                      </View>
                      {active ? <SheetCheck size={20} color={theme.colors.primary} /> : null}
                    </Pressable>
                  );
                })}
                <Text style={[styles.panelSectionLabel, { color: theme.colors.textSecondary }]}>
                  粗细
                </Text>
                <WeightPicker
                  value={settings.subtitle.originalWeight}
                  onChange={(weight) =>
                    patchSettings({
                      subtitle: { ...settings.subtitle, originalWeight: weight },
                    })
                  }
                />

                <Text style={[styles.panelSectionLabel, { color: theme.colors.textSecondary, marginTop: 24 }]}>
                  翻译 · 中文
                </Text>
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
                          {option.label}
                        </Text>
                        {showExplainerCopy ? (
                          <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 2 }}>
                            {option.description}
                          </Text>
                        ) : null}
                      </View>
                      {active ? <SheetCheck size={20} color={theme.colors.primary} /> : null}
                    </Pressable>
                  );
                })}
                <Text style={[styles.panelSectionLabel, { color: theme.colors.textSecondary }]}>
                  粗细
                </Text>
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
                  快速选择
                </Text>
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
                              color: active ? '#FFFFFF' : theme.colors.textSecondary,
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
                    点击或拖动滑块可逐 px 调节；仅影响{fontSizeTargetTitle(fontTarget)}。三项字号统一调整请到「我的 → 字幕样式」。
                  </Text>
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
                    placeholder="输入英文单词或中文译文"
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
                    当前视频还没有字幕，加载字幕后即可搜索。
                  </Text>
                ) : !cueSearchQuery.trim() ? (
                  <Text style={[styles.panelHint, { color: theme.colors.textTertiary }]}>
                    输入关键词，同时匹配字幕原文和译文。
                  </Text>
                ) : cueSearchMatches.length === 0 ? (
                  <Text style={[styles.panelHint, { color: theme.colors.textTertiary }]}>
                    没有找到包含「{cueSearchQuery.trim()}」的字幕。
                  </Text>
                ) : (
                  <>
                    <Text style={[styles.panelHint, { color: theme.colors.textTertiary, marginBottom: 6 }]}>
                      找到 {cueSearchMatches.length} 条 · 点击跳转
                    </Text>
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
                            {match.field === 'both' ? '原文 + 译文' : match.field === 'original' ? '原文' : '译文'}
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
                  导出内容
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                  {(
                    [
                      ['bilingual', '双语'],
                      ['original', '原文'],
                      ['translation', '译文'],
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
                        <Text style={{ color: active ? '#FFFFFF' : theme.colors.textSecondary, fontSize: 13, fontWeight: '800' }}>
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={{ color: theme.colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 8 }}>
                  文件格式
                </Text>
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
                        <Text style={{ color: active ? '#FFFFFF' : theme.colors.textSecondary, fontSize: 13, fontWeight: '800' }}>
                          {format.toUpperCase()}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={[styles.panelHint, { color: theme.colors.textTertiary }]}>
                  {cues.length
                    ? exportMode === 'translation' && exportCounts.missingTranslation > 0
                      ? `可导出 ${exportCounts.total} 句；另有 ${exportCounts.missingTranslation} 句尚未翻译，不会包含在译文中。`
                      : `可导出 ${exportCounts.total} 句。只导出字幕文本，不包含视频文件。`
                    : '当前没有字幕，加载后才能导出。'}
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
                    {exporting ? '正在导出…' : '导出并分享'}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {sheetPanel === 'sleep' ? (
              <View>
                <Text style={[styles.panelHint, { color: theme.colors.textSecondary, marginBottom: 10 }]}>
                  {sleepDeadlineAt != null
                    ? `还有 ${formatSleepRemaining(sleepRemainingMs)} 自动暂停播放`
                    : sleepPreset === 'end-of-video'
                      ? '将在本集视频播放结束后自动暂停'
                      : '到点后自动暂停播放，适合睡前听播客'}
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
                    <Text style={{ color: theme.colors.danger, fontSize: 13.5, fontWeight: '800' }}>取消睡眠定时</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {sheetPanel === 'abLoop' ? (
              <View>
                <View
                  style={{
                    backgroundColor: theme.colors.surfaceAlt,
                    borderRadius: RADIUS.control,
                    padding: 14,
                    marginBottom: 12,
                  }}
                >
                  <Text style={{ color: theme.colors.text, fontSize: 13.5, fontWeight: '700' }}>
                    当前 {formatTime(current)} / {formatTime(duration)}
                  </Text>
                  <Text style={{ color: theme.colors.textSecondary, fontSize: 12.5, marginTop: 5 }}>
                    A 点：{abStartPoint == null ? '未设置' : formatTime(abStartPoint)} · 循环区间：{formatAbRange(abRange)}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    onPress={markAbStart}
                    style={{
                      flex: 1,
                      height: 44,
                      borderRadius: RADIUS.control,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.colors.surfaceAlt,
                    }}
                  >
                    <Text style={{ color: theme.colors.text, fontSize: 13.5, fontWeight: '800' }}>设 A 点为当前</Text>
                  </Pressable>
                  <Pressable
                    onPress={markAbEnd}
                    style={{
                      flex: 1,
                      height: 44,
                      borderRadius: RADIUS.control,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.colors.primary,
                      opacity: abStartPoint == null ? 0.5 : 1,
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' }}>设 B 点为当前</Text>
                  </Pressable>
                </View>
                {abRange ? (
                  <Pressable
                    onPress={clearAbLoop}
                    style={{
                      height: 42,
                      borderRadius: RADIUS.control,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: theme.colors.border,
                      marginTop: 10,
                    }}
                  >
                    <Text style={{ color: theme.colors.danger, fontSize: 13.5, fontWeight: '800' }}>关闭 A-B 循环</Text>
                  </Pressable>
                ) : null}
                <Text style={[styles.panelHint, { color: theme.colors.textTertiary, marginTop: 10 }]}>
                  播放到 B 点会自动跳回 A 点，适合反复精听一个片段；切换视频后自动清除。
                </Text>
              </View>
            ) : null}

            {sheetPanel === 'cloze' ? (
              (() => {
                const clozeCue = precisionCue ?? activeCue;
                if (!clozeCue) {
                  return (
                    <Text style={[styles.panelHint, { color: theme.colors.textSecondary }]}>
                      当前还没有可听写的字幕句。
                    </Text>
                  );
                }
                const key = `${clozeCue.start}`;
                const built = buildCloze(clozeCue.text);
                const answers = clozeAnswers[key] ?? {};
                const allCorrect =
                  built.blanks.length > 0 &&
                  built.blanks.every((blank, index) =>
                    clozeAnswerStatus(answers[index], blank) === 'correct'
                  );
                const revealed = clozeReveal[key] === true;
                return (
                  <View>
                    <Text style={{ color: theme.colors.text, fontSize: 15, lineHeight: 23 }}>
                      {built.segments.map((segment, index) =>
                        segment.blank ? (
                          <Text
                            key={`seg-${index}`}
                            style={{ color: theme.colors.primary, fontWeight: '800' }}
                          >
                            {revealed || clozeAnswerStatus(answers[segment.blankIndex ?? 0], segment.answer ?? '') === 'correct'
                              ? ` ${segment.answer} `
                              : ` ____${(segment.blankIndex ?? 0) + 1}____ `}
                          </Text>
                        ) : (
                          <Text key={`seg-${index}`}>{segment.text}</Text>
                        )
                      )}
                    </Text>
                    {clozeCue.translation && showTranslation ? (
                      <Text style={{ color: theme.colors.textSecondary, fontSize: 12.5, lineHeight: 18, marginTop: 8 }}>
                        {clozeCue.translation}
                      </Text>
                    ) : null}
                    <View style={{ marginTop: 14, gap: 8 }}>
                      {built.blanks.map((blank, index) => {
                        const value = answers[index] ?? '';
                        const status = revealed
                          ? 'correct'
                          : clozeAnswerStatus(value, blank);
                        const borderColor =
                          status === 'correct'
                            ? theme.colors.success
                            : status === 'wrong'
                              ? theme.colors.danger
                              : theme.colors.border;
                        return (
                          <View key={`blank-${index}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={{ color: theme.colors.textTertiary, fontSize: 12, width: 26 }}>
                              {index + 1}.
                            </Text>
                            <TextInput
                              value={value}
                              onChangeText={(text) =>
                                setClozeAnswers((prev) => ({
                                  ...prev,
                                  [key]: { ...(prev[key] ?? {}), [index]: text },
                                }))
                              }
                              autoCapitalize="none"
                              autoCorrect={false}
                              placeholder="输入听到的单词"
                              placeholderTextColor={theme.colors.textTertiary}
                              style={{
                                flex: 1,
                                height: 40,
                                borderRadius: RADIUS.control,
                                borderWidth: 1,
                                borderColor,
                                paddingHorizontal: 12,
                                color: theme.colors.text,
                                fontSize: 14,
                                backgroundColor: theme.colors.surfaceAlt,
                              }}
                            />
                            {status === 'correct' ? (
                              <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />
                            ) : status === 'wrong' ? (
                              <Ionicons name="close-circle" size={20} color={theme.colors.danger} />
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                      <Pressable
                        onPress={() => {
                          seekTo(clozeCue.start);
                          send('window.__kiss && window.__kiss.play(); true;');
                          mirrorPlaying(true);
                        }}
                        style={{
                          flex: 1,
                          height: 40,
                          borderRadius: RADIUS.control,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: theme.colors.primarySoft,
                        }}
                      >
                        <Text style={{ color: theme.colors.primary, fontSize: 13, fontWeight: '800' }}>重听这句</Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          setClozeReveal((prev) => ({ ...prev, [key]: !prev[key] }))
                        }
                        style={{
                          flex: 1,
                          height: 40,
                          borderRadius: RADIUS.control,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: theme.colors.surfaceAlt,
                        }}
                      >
                        <Text style={{ color: theme.colors.text, fontSize: 13, fontWeight: '800' }}>
                          {revealed ? '隐藏答案' : '显示答案'}
                        </Text>
                      </Pressable>
                    </View>
                    {allCorrect ? (
                      <Text style={{ color: theme.colors.success, fontSize: 12.5, fontWeight: '800', marginTop: 10 }}>
                        全部答对，可以继续下一句了。
                      </Text>
                    ) : null}
                    <Text style={[styles.panelHint, { color: theme.colors.textTertiary, marginTop: 10 }]}>
                      听写会跟随当前播放句；配合「精听模式」逐句暂停效果更好。
                    </Text>
                  </View>
                );
              })()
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
                  需要系统麦克风权限；录音仅保存在本机临时目录，不会上传。
                </Text>
              </View>
            ) : null}

            {sheetPanel === 'listening' ? (
              <View>
                <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
                  <SheetRow
                    icon="play-forward-outline"
                    title="自动播放下一句"
                    subtitle="精听时播完自动进入下一句"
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
                    title="隐藏视频"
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
                    title="原文"
                    value={listeningOriginalLabel}
                    onPress={() => openSheetPanel('listeningOriginal', 'listening')}
                  />
                  <SheetRow
                    icon="language-outline"
                    title="翻译"
                    value={listeningTranslationLabel}
                    onPress={() => openSheetPanel('listeningTranslation', 'listening')}
                  />
                  <SheetRow
                    icon="text-outline"
                    title="字体大小"
                    subtitle="仅精听画面"
                    value={listeningFontLabel}
                    onPress={() => openSheetPanel('fontSize', 'listening')}
                  />
                </View>
                <View style={[styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }]}>
                  <SheetRow
                    icon="repeat-outline"
                    title="每句播放遍数"
                    value={`${listeningRepeatCount}`}
                    onPress={() => openSheetPanel('listeningRepeat', 'listening')}
                  />
                  <SheetRow
                    icon="hourglass-outline"
                    title="每遍间隔"
                    value={listeningRepeatInterval === 0 ? '不停顿' : `${listeningRepeatInterval} 秒`}
                    onPress={() => openSheetPanel('listeningInterval', 'listening')}
                  />
                </View>
                {showExplainerCopy ? (
                  <Text style={[styles.panelHint, { color: theme.colors.textTertiary }]}>
                    精听模式会按这里的遍数和间隔重复当前句；最后一遍结束后按原文与翻译设置显示内容。
                  </Text>
                ) : null}
              </View>
            ) : null}

            {sheetPanel === 'listeningOriginal' ? (
              <View style={styles.optionList}>
                {[
                  {
                    id: 'always' as const,
                    title: '一开始就显示',
                    desc: '进入精听和每句开始时，原文直接可见。',
                  },
                  {
                    id: 'after' as const,
                    title: '听完自动显示',
                    desc: '每句按设置的遍数播放完后，自动显示原文。',
                  },
                  {
                    id: 'tap' as const,
                    title: '听完轻点显示',
                    desc: '播放结束后仍保持遮挡，轻点卡片才显示原文。',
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
                    title: '始终显示',
                    desc: '进入精听和每句开始时默认显示译文。',
                  },
                  {
                    id: 'together' as const,
                    title: '和原文一起',
                    desc: '原文出现时同步显示译文。',
                  },
                  {
                    id: 'tap' as const,
                    title: '轻点显示',
                    desc: '默认隐藏译文，轻点卡片时显示。',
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
                    当前句会按这个遍数重复播放，播放完最后一遍后再显示原文。
                  </Text>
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
                        {seconds === 0 ? '不停顿' : `${seconds} 秒`}
                      </Text>
                      {active ? (
                        <SheetCheck size={22} color={theme.colors.primary} />
                      ) : null}
                    </Pressable>
                  );
                })}
                {showExplainerCopy ? (
                  <Text style={[styles.panelHint, { color: theme.colors.textTertiary }]}>
                    每一遍播放结束后，等待这个时间再开始下一遍。
                  </Text>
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
                    原文
                  </Text>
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

                {analysisLoading ? (
                  <View style={{ paddingVertical: 42, alignItems: 'center', gap: 10 }}>
                    <ActivityIndicator color={theme.colors.primary} />
                    <Text style={{ color: theme.colors.textTertiary, fontSize: 12 }}>
                      正在分析句子结构…
                    </Text>
                  </View>
                ) : null}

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
                        请检查 AI 接口的 API Key、模型名和网络后重试。
                      </Text>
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
                      整句解析
                    </Text>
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

  function Stepper({
    value,
    min,
    max,
    suffix,
    onChange,
  }: {
    value: number;
    min: number;
    max: number;
    suffix?: string;
    onChange: (value: number) => void;
  }) {
    return (
      <View style={[styles.fontStepper, { backgroundColor: theme.colors.surface }]}>
        <Pressable
          onPress={() => onChange(Math.max(min, value - 1))}
          style={styles.stepButton}
          disabled={value <= min}
        >
          <Ionicons name="remove" size={17} color={value <= min ? theme.colors.textTertiary : theme.colors.text} />
        </Pressable>
        <Text style={[styles.fontStepValue, { color: theme.colors.textSecondary }]}>
          {value}
          {suffix ?? ''}
        </Text>
        <Pressable
          onPress={() => onChange(Math.min(max, value + 1))}
          style={styles.stepButton}
          disabled={value >= max}
        >
          <Ionicons name="add" size={17} color={value >= max ? theme.colors.textTertiary : theme.colors.text} />
        </Pressable>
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
    setStatus('正在读取字幕…');
    setCaptionForceReload(true);
    setCaptionReloadToken((value) => value + 1);
  }

  async function retranslate() {
    if (!videoId) {
      playerToast.info('没有可重新翻译的字幕');
      return;
    }
    setStatus('正在重新加载字幕…');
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
      setStatus(`重新加载失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

function FontSizeSlider({
  value,
  min,
  max,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const theme = useAppTheme();
  const [active, setActive] = useState(false);
  const trackAreaRef = useRef<HostInstance | null>(null);
  const trackRectRef = useRef({ x: 0, width: 0 });
  const grow = useRef(new Animated.Value(0)).current;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const lastEmittedRef = useRef(value);
  useEffect(() => {
    lastEmittedRef.current = value;
  }, [value]);
  const emitChange = useCallback((next: number) => {
    if (next === lastEmittedRef.current) return;
    lastEmittedRef.current = next;
    onChangeRef.current(next);
  }, []);

  const measureTrack = useCallback(() => {
    trackAreaRef.current?.measureInWindow((x, _y, width) => {
      trackRectRef.current = { x, width };
    });
  }, []);

  useEffect(() => {
    const animation = Animated.timing(grow, {
      toValue: active ? 1 : 0,
      duration: active ? 180 : 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [active, grow]);

  const applyFromPageX = useCallback(
    (pageX: number) => {
      const { x, width } = trackRectRef.current;
      if (!width) return;
      const ratio = Math.max(0, Math.min(1, (pageX - x) / width));
      const next = Math.round(min + ratio * (max - min));
      emitChange(Math.min(max, Math.max(min, next)));
    },
    [emitChange, max, min]
  );

  // Claim the whole expanded hit box on touch-down. Once claimed, the parent
  // sheet's ScrollView is not allowed to steal the gesture, so dragging keeps
  // working even after the finger leaves the visual track.
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          setActive(true);
          measureTrack();
          applyFromPageX(event.nativeEvent.pageX);
        },
        onPanResponderMove: (event, gestureState) => {
          // Use screen coordinates, not locationX. locationX is relative to the
          // child that receives the touch and can reset while the finger crosses
          // the track/thumb, which made the value jump to unrelated sizes.
          const pageX = gestureState.moveX || event.nativeEvent.pageX;
          applyFromPageX(pageX);
        },
        onPanResponderRelease: () => setActive(false),
        onPanResponderTerminate: () => setActive(false),
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
      }),
    [applyFromPageX, measureTrack]
  );

  const ratio =
    max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
  const percent = ratio * 100;
  const trackHeight = grow.interpolate({
    inputRange: [0, 1],
    outputRange: [10, 14],
  });
  const thumbScale = grow.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.25],
  });

  return (
    <View style={styles.fontSizeSliderHit} {...panResponder.panHandlers}>
      <View
        ref={trackAreaRef}
        collapsable={false}
        pointerEvents="none"
        style={styles.fontSizeSliderTrackArea}
        onLayout={() => measureTrack()}
      >
        <Animated.View
          style={[
            styles.fontSizeSliderTrack,
            { height: trackHeight, backgroundColor: theme.colors.surfaceAlt },
          ]}
        >
          <Animated.View
            style={[
              styles.fontSizeSliderFill,
              {
                height: trackHeight,
                width: `${percent}%` as any,
                backgroundColor: theme.colors.primary,
              },
            ]}
          />
        </Animated.View>
        <Animated.View
          style={[
            styles.fontSizeSliderThumb,
            {
              width: 24,
              height: 24,
              borderRadius: 12,
              left: `${percent}%` as any,
              marginLeft: -12,
              top: 4,
              backgroundColor: theme.colors.primary,
              borderColor: theme.colors.surface,
              transform: [{ scale: thumbScale }],
            },
          ]}
        />
      </View>
    </View>
  );
}

function SheetRow({
  icon,
  title,
  subtitle,
  value,
  right,
  onPress,
  disabled,
  hideChevron,
  keepSubtitle,
}: {
  icon: any;
  title: string;
  subtitle?: string;
  value?: string;
  right?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  hideChevron?: boolean;
  keepSubtitle?: boolean;
}) {
  const theme = useAppTheme();
  const showExplainerCopy = useAppStore(
    (state) => state.settings.showExplainerCopy === true
  );
  const content = (
    <View
      style={[
        styles.sheetRow,
        { borderBottomColor: theme.colors.border },
        disabled && { opacity: 0.38 },
      ]}
    >
      <View style={[styles.sheetIcon, { backgroundColor: theme.colors.primarySoft }]}>
        <Ionicons name={icon} size={18} color={theme.colors.primary} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.sheetRowTitle, { color: theme.colors.text }]}>{title}</Text>
        {subtitle && (showExplainerCopy || keepSubtitle) ? (
          <Text style={[styles.sheetRowSubtitle, { color: theme.colors.textTertiary }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text style={[styles.sheetRowValue, { color: theme.colors.textSecondary }]}>{value}</Text>
      ) : null}
      {right}
      {onPress && !disabled && !hideChevron ? (
        <Ionicons
          name="chevron-forward"
          size={16}
          color={theme.colors.textTertiary}
          style={{ marginLeft: 6 }}
        />
      ) : null}
    </View>
  );
  if (!onPress || disabled) return content;
  return <Pressable onPress={onPress}>{content}</Pressable>;
}

function SheetCheck({ size, color }: { size: number; color: string }) {
  const progress = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    Animated.spring(progress, {
      toValue: 1,
      damping: 12,
      stiffness: 300,
      mass: 0.6,
      useNativeDriver: true,
    }).start();
  }, [progress]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        opacity: progress.interpolate({ inputRange: [0.45, 1], outputRange: [0, 1] }),
        transform: [
          { scale: progress.interpolate({ inputRange: [0.45, 1], outputRange: [0.6, 1] }) },
        ],
      }}
    >
      <Ionicons name="checkmark" size={size} color={color} />
    </Animated.View>
  );
}

function SwitchPill({ value, onPress }: { value: boolean; onPress: () => void }) {
  const theme = useAppTheme();
  const knob = useSwitchKnob(value);
  return (
    <Pressable
      onPress={onPress}
      feedback="ripple"
      tone={value ? 'onColor' : 'surface'}
      style={[
        styles.switchPill,
        { backgroundColor: value ? theme.colors.primary : theme.colors.surfaceAlt },
      ]}
    >
      <Animated.View
        style={[
          styles.switchKnob,
          {
            transform: [
              {
                translateX: knob.interpolate({ inputRange: [0, 1], outputRange: [0, 19] }),
              },
            ],
          },
        ]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B0812' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 10,
    gap: 4,
  },
  headerPlain: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#F5F2FF', fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  headerSubtitle: { color: '#8D849D', fontSize: 11, marginTop: 2 },
  headerProvider: { color: '#8D849D', fontSize: 10.5, fontWeight: '600' },
  videoFrame: {
    marginHorizontal: PLAYER_GUTTER,
    backgroundColor: '#000000',
    overflow: 'hidden',
    ...radiusStyle(PLAYER_VIDEO_RADIUS),
  },
  videoFrameHidden: {
    height: 0,
    marginHorizontal: 0,
    overflow: 'hidden',
    opacity: 0,
    backgroundColor: 'transparent',
  },
  hiddenWebview: {
    position: 'absolute',
    left: 0,
    top: 0,
    opacity: 0,
  },
  webVideoFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    backgroundColor: '#100D17',
  },
  webVideoFallbackIcon: {
    width: 44,
    height: 44,
    ...radiusStyle(RADIUS.pill),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 9,
    backgroundColor: 'rgba(143,113,255,0.16)',
  },
  webVideoFallbackTitle: { color: '#EEE9FA', fontSize: 13, fontWeight: '800' },
  webVideoFallbackText: { color: '#8D849D', fontSize: 11, marginTop: 4 },
  landscapeVideo: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    backgroundColor: '#000000',
    ...radiusStyle(PLAYER_VIDEO_RADIUS),
  },
  webview: { flex: 1, backgroundColor: '#000000' },
  videoLoading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#050309',
  },
  videoLoadingPoster: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  videoLoadingPosterImage: { flex: 1 },
  videoLoadingScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(5,3,9,0.38)',
  },
  centerPlay: {
    position: 'absolute',
    alignSelf: 'center',
    top: '50%',
    marginTop: -34,
    width: 68,
    height: 68,
    ...radiusStyle(RADIUS.pill),
    backgroundColor: 'rgba(10,8,16,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    zIndex: 6,
  },
  qualityChip: {
    position: 'absolute',
    left: 10,
    top: 10,
    backgroundColor: 'rgba(12,9,18,0.68)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    zIndex: 12,
    elevation: 12,
    ...radiusStyle(RADIUS.badge),
  },
  qualityChipText: { color: '#CFE2D7', fontSize: 10, fontWeight: '700' },
  qualityOptionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
  },
  qualityHintText: {
    fontSize: 11.5,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 6,
    paddingHorizontal: 8,
  },
  videoFullscreen: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 34,
    height: 34,
    ...radiusStyle(RADIUS.pill),
    backgroundColor: 'rgba(10,8,16,0.7)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 8,
  },
  problemOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(8,5,13,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  problemTitle: { color: '#F5F2FF', fontSize: 15, fontWeight: '800', marginTop: 8 },
  problemText: { color: '#9A90AB', fontSize: 12, textAlign: 'center', lineHeight: 18, marginTop: 6 },
  problemButton: {
    backgroundColor: '#446B5B',
    ...radiusStyle(RADIUS.control),
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  problemButtonGhost: { backgroundColor: 'rgba(255,255,255,0.1)' },
  problemButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  activeTranslation: { color: '#E7E1F5', fontSize: 16, lineHeight: 23, marginTop: 5 },
  cue: {
    paddingTop: 2,
    paddingBottom: 4,
    paddingHorizontal: PLAYER_GUTTER,
    borderRadius: 0,
  },
  transcriptWrap: { flex: 1 },
  captionIssueOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  landCaptionTimeout: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 11,
  },
  transcriptSkeleton: {
    width: '100%',
    paddingTop: 18,
    paddingHorizontal: PLAYER_GUTTER,
  },
  videoBottomGap: { height: 15 },
  precisionVideoGap: { height: 6.5 },
  followCurrentButton: {
    position: 'absolute',
    right: 18,
    bottom: 12,
    height: 30,
    paddingHorizontal: 10,
    ...radiusStyle(RADIUS.pill),
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    elevation: 3,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  followCurrentText: { fontSize: 11.5, fontWeight: '700' },
  cueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 28,
    marginTop: -2,
    marginBottom: 2,
  },
  cueTime: {
    fontSize: 12.5,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.2,
  },
  cueHeart: {
    width: 32,
    height: 32,
    ...radiusStyle(RADIUS.pill),
    alignItems: 'center',
    justifyContent: 'center',
  },
  cueOriginal: { color: '#A79EB9', lineHeight: 30, fontWeight: '600' },
  cueTranslation: { color: '#746B85', lineHeight: 24, marginTop: 0 },
  controls: { paddingHorizontal: PLAYER_GUTTER, paddingTop: 13 },
  progressTouch: { height: 22, justifyContent: 'center' },
  progressRail: { height: 4, ...radiusStyle(RADIUS.pill), backgroundColor: '#2B2340', overflow: 'hidden' },
  progressBuffer: { position: 'absolute', top: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.22)' },
  progressFill: { height: '100%', ...radiusStyle(RADIUS.pill), backgroundColor: '#446B5B' },
  progressThumb: {
    position: 'absolute',
    top: 5,
    width: 12,
    height: 12,
    ...radiusStyle(RADIUS.pill),
    backgroundColor: '#C4B5FD',
    marginLeft: -6,
  },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  timeText: { color: '#8A8099', fontSize: 11, fontVariant: ['tabular-nums'] },
  transport: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  transportSmall: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedButton: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedBadge: {
    position: 'absolute',
    right: -3,
    top: -5,
    minWidth: 25,
    height: 15,
    paddingHorizontal: 4,
    ...radiusStyle(RADIUS.badge),
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedBadgeText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  loopButton: {
    width: 44,
    height: 44,
    ...radiusStyle(RADIUS.pill),
    alignItems: 'center',
    justifyContent: 'center',
  },
  playButton: {
    width: 56,
    height: 56,
    ...radiusStyle(RADIUS.pill),
    backgroundColor: '#446B5B',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#446B5B',
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
  },
  // Both the normal and precision rows use the same 52dp row with 46dp
  // touch targets. That keeps every icon on one horizontal line and prevents
  // the action rows from changing height when entering/leaving precision mode.
  bottomActions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    height: 52,
  },
  action: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 48,
    height: 48,
    borderRadius: RADIUS.pill,
    position: 'relative',
  },
  precisionActiveBadge: {
    position: 'absolute',
    left: 1,
    top: 1,
    width: 46,
    height: 46,
    ...radiusStyle(RADIUS.pill),
  },
  landscapeRoot: { flex: 1, backgroundColor: '#000000' },
  landscapeBack: {
    position: 'absolute',
    left: 16,
    width: 42,
    height: 42,
    ...radiusStyle(RADIUS.pill),
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  landscapeTitle: {
    position: 'absolute',
    left: 70,
    right: 70,
    alignItems: 'center',
  },
  landscapeTitleText: { color: '#F5F2FF', fontSize: 15, fontWeight: '800' },
  landscapeAuthor: { color: '#A9A0BC', fontSize: 11, marginTop: 2 },
  landscapeMore: {
    position: 'absolute',
    right: 16,
    width: 42,
    height: 42,
    ...radiusStyle(RADIUS.pill),
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  landscapeSubOriginal: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', textAlign: 'center', textShadowColor: '#000', textShadowRadius: 6 },
  landscapeSubTranslation: { color: '#FFFFFF', fontSize: 14, textAlign: 'center', marginTop: 3, textShadowColor: '#000', textShadowRadius: 6 },
  landTop: {
    position: 'absolute',
    left: 16,
    right: 14,
    top: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    zIndex: 10,
  },
  landTime: {
    width: 50,
    textAlign: 'center',
    color: '#EDE9F7',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    textShadowColor: '#000',
    textShadowRadius: 4,
  },
  landProgressPill: {
    flex: 1,
    height: 40,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 11,
    ...radiusStyle(RADIUS.pill),
  },
  landProgressTouch: { flex: 1, height: 28, justifyContent: 'center', minWidth: 80 },
  landProgressRail: { height: 4, ...radiusStyle(RADIUS.pill), backgroundColor: 'rgba(255,255,255,0.28)', overflow: 'hidden' },
  landProgressThumb: {
    position: 'absolute',
    top: 8,
    width: 12,
    height: 12,
    ...radiusStyle(RADIUS.pill),
    marginLeft: -6,
    shadowColor: '#000000',
    shadowOpacity: 0.28,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 1 },
  },
  landProgressBuffer: { position: 'absolute', top: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.42)' },
  landProgressFill: { height: '100%', backgroundColor: '#FFFFFF' },
  landIconButton: {
    width: 40,
    height: 40,
    ...radiusStyle(RADIUS.pill),
    backgroundColor: 'rgba(18,15,23,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  landTopRatePill: {
    width: 40,
    height: 40,
    ...radiusStyle(RADIUS.pill),
    backgroundColor: 'rgba(18,15,23,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  landTopQualityPill: {
    width: 'auto',
    minWidth: 40,
    paddingHorizontal: 12,
  },
  landCenter: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '43%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 26,
    zIndex: 9,
  },
  landTransportButton: {
    width: 46,
    height: 46,
    ...radiusStyle(RADIUS.pill),
    backgroundColor: 'rgba(18,15,23,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  landBuffering: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 62,
    height: 62,
    marginLeft: -31,
    marginTop: -31,
    ...radiusStyle(RADIUS.pill),
    backgroundColor: 'rgba(18,15,23,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 7,
  },
  landPlay: {
    width: 62,
    height: 62,
    ...radiusStyle(RADIUS.pill),
    backgroundColor: 'rgba(18,15,23,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  landRatePill: {
    minWidth: 46,
    height: 30,
    paddingHorizontal: 8,
    ...radiusStyle(RADIUS.pill),
    backgroundColor: 'rgba(0,0,0,0.48)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  landRateText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  landSubWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 32,
    zIndex: 8,
  },
  landSubBox: {
    maxWidth: '88%',
    paddingHorizontal: 18,
    paddingVertical: 10,
    ...radiusStyle(RADIUS.control),
    overflow: 'hidden',
  },
  landSubOriginal: {
    color: '#FFFFFF',
    fontWeight: '800',
    textAlign: 'center',
    textShadowColor: '#000',
    textShadowRadius: 6,
  },
  landSubTranslation: {
    color: '#FFFFFF',
    textAlign: 'center',
    marginTop: 2,
    textShadowColor: '#000',
    textShadowRadius: 6,
  },
  modeMask: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 90,
  },
  modeBackdrop: {
    backgroundColor: 'rgba(10,8,16,0.14)',
  },
  modePopover: {
    position: 'absolute',
    ...radiusStyle(RADIUS.card),
    borderWidth: StyleSheet.hairlineWidth,
    padding: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 18,
  },
  modeRow: {
    height: 44,
    ...radiusStyle(RADIUS.control),
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  modeRowLabel: { flex: 1, fontSize: 13.5 },
  sheetMask: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    zIndex: 100,
  },
  sheetBackdrop: {
    backgroundColor: 'rgba(4,2,8,0.6)',
  },
  sheetCard: {
    borderTopLeftRadius: RADIUS.modal,
    borderTopRightRadius: RADIUS.modal,
    ...CONTINUOUS_CORNER,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  rateSheetMask: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    zIndex: 90,
  },
  rateSheetBackdrop: {
    backgroundColor: 'rgba(5,3,9,0.30)',
  },
  rateSheetMaskLandscape: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  rateSheetCard: {
    borderTopLeftRadius: RADIUS.modal,
    borderTopRightRadius: RADIUS.modal,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  rateSheetCardLandscape: {
    width: '72%',
    maxWidth: 620,
    ...radiusStyle(RADIUS.modal),
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rateSheetTitle: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.3,
    marginTop: 4,
    marginBottom: 18,
  },
  ratePresetRow: {
    flexDirection: 'row',
    gap: 6,
  },
  ratePreset: {
    flex: 1,
    height: 40,
    ...radiusStyle(RADIUS.control),
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rateSliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 24,
  },
  rateEndLabel: {
    width: 34,
    fontSize: 12,
    fontWeight: '600',
  },
  rateSliderTrack: {
    flex: 1,
    height: 34,
    justifyContent: 'center',
  },
  rateSliderRail: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 13,
    height: 8,
    ...radiusStyle(RADIUS.pill),
  },
  rateSliderFill: {
    position: 'absolute',
    left: 0,
    top: 13,
    height: 8,
    ...radiusStyle(RADIUS.pill),
  },
  rateSliderDot: {
    position: 'absolute',
    top: 15,
    width: 4,
    height: 4,
    marginLeft: -2,
    ...radiusStyle(RADIUS.pill),
  },
  rateSliderThumb: {
    position: 'absolute',
    top: 7,
    width: 2.5,
    height: 20,
    marginLeft: -1.25,
    ...radiusStyle(RADIUS.pill),
  },
  rateValueLabel: {
    alignSelf: 'center',
    marginTop: 16,
    fontSize: 16,
    fontWeight: '800',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sheetHeaderButton: {
    width: 40,
    height: 40,
    ...radiusStyle(RADIUS.pill),
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetHeaderTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  optionList: { gap: 10, paddingBottom: 8 },
  optionCard: {
    ...radiusStyle(RADIUS.card),
    paddingHorizontal: 16,
    paddingVertical: 15,
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  optionTitle: { fontSize: 16, fontWeight: '800' },
  optionDesc: { fontSize: 12, lineHeight: 19, marginTop: 5 },
  panelSectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
    marginTop: 2,
  },
  fontOption: {
    minHeight: 58,
    ...radiusStyle(RADIUS.control),
    paddingHorizontal: 15,
    paddingVertical: 10,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  fontSizePresetRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
  },
  fontSizePreset: {
    flex: 1,
    height: 38,
    ...radiusStyle(RADIUS.control),
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontSizePresetText: {
    fontSize: 13,
    letterSpacing: 0.2,
  },
  fontSizeSliderHit: {
    height: 48,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  fontSizeSliderTrackArea: {
    height: 32,
    justifyContent: 'center',
  },
  fontSizeSliderTrack: {
    width: '100%',
    ...radiusStyle(RADIUS.pill),
    overflow: 'hidden',
  },
  fontSizeSliderFill: {
    ...radiusStyle(RADIUS.pill),
  },
  fontSizeSliderThumb: {
    position: 'absolute',
    borderWidth: 3,
    zIndex: 2,
    elevation: 2,
  },
  fontSizeRangeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
    paddingHorizontal: 16,
  },
  fontSizeRangeText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  panelHint: { fontSize: 11, lineHeight: 18, marginTop: 2, paddingHorizontal: 4 },
  sheetHandle: { alignSelf: 'center', width: 42, height: 4, ...radiusStyle(RADIUS.pill), backgroundColor: '#4A4058', marginBottom: 12 },
  sheetTitle: { color: '#F5F2FF', fontSize: 18, fontWeight: '800', marginBottom: 12 },
  sheetGroup: {
    backgroundColor: '#1C1628',
    ...radiusStyle(RADIUS.card),
    marginBottom: 12,
    overflow: 'hidden',
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    gap: 10,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#2A2138',
    paddingVertical: 6,
  },
  sheetIcon: { width: 30, height: 30, ...radiusStyle(RADIUS.control), backgroundColor: '#271E3A', alignItems: 'center', justifyContent: 'center' },
  sheetRowTitle: { color: '#EFE9FA', fontSize: 14.5, fontWeight: '600' },
  sheetRowSubtitle: { color: '#817791', fontSize: 11, marginTop: 2 },
  sheetRowValue: { color: '#A99FBA', fontSize: 12 },
  switchPill: { width: 46, height: 27, ...radiusStyle(RADIUS.pill), backgroundColor: '#332A44', padding: 3 },
  switchPillOn: { backgroundColor: '#446B5B' },
  switchKnob: { width: 21, height: 21, ...radiusStyle(RADIUS.pill), backgroundColor: '#FFFFFF' },
  switchKnobOn: { alignSelf: 'flex-end' },
  fontStepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#2A2238', ...radiusStyle(RADIUS.control), height: 32 },
  stepButton: { width: 32, height: 32, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
  fontStepValue: { color: '#D9D0EB', fontSize: 11, width: 36, textAlign: 'center' },
  errorTitle: { color: '#fff', fontSize: 18, fontWeight: '700' },
});
