import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  StyleSheet,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { createLogger } from '../core/foundation';
import { parseStartAt } from '../core/learning';
import type { Cue } from '../core/captions';
import {
  STATIC_AMBIENT_SOURCE,
  useAmbientGradient,
  type AmbientSource,
} from '../ui/theme/useAmbientGradient';
import { playerT } from './i18n';
import { createPlayerController, type PlayerController } from './state/controller';
import { decidePlayerBack } from './state/backAction';
import { loadQualityPref } from './state/quality';
import { selectIsFullscreenLayout } from './state/selectors';
import { createPlayerSettingsStore } from './state/settings';
import { createRemoteCaptionLoader } from './platform/captions';
import { createExpoSubtitleFileSystem } from './platform/files';
import { createPlayerPlatform } from './platform/index';
import { readLegacySettings } from './platform/legacy';
import { getPlayerRuntime } from './platform/runtime';
import { resetProbeNetworkCache } from './platform/system';
import { createPlayerTranslationService } from './platform/translation';
import { AmbientBackdrop } from './ui/AmbientBackdrop';
import { BottomActions } from './ui/BottomActions';
import { FullscreenChrome } from './ui/FullscreenChrome';
import { usePlayerSelector } from './ui/hooks';
import { ModeMenu } from './ui/ModeMenu';
import { MorePanel } from './ui/MorePanel';
import { PlayerHeader } from './ui/PlayerHeader';
import { PrecisionCard } from './ui/PrecisionCard';
import { NoticeToast, TextButton } from './ui/primitives';
import { ProgressRail } from './ui/ProgressRail';
import { QualitySheet } from './ui/QualitySheet';
import { RateSheet } from './ui/RateSheet';
import { TranscriptList } from './ui/TranscriptList';
import { usePlayerWordLookup } from './ui/useWordLookup';
import { VideoStage } from './ui/VideoStage';
import { WordPanel } from './ui/WordPanel';
import { createPlayerTheme, PLAYER_FONT_SIZE, PLAYER_SPACING, type PlayerTheme } from './ui/theme';
import { PlayerThemeProvider, usePlayerTheme } from './ui/themeContext';

export type PlayerRouteParams = {
  videoId: string;
  startAt?: string | number;
  title?: string;
  author?: string;
};

export type PlayerScreenProps = {
  routeParams: PlayerRouteParams;
  onBack: () => void;
  themePreference?: 'system' | 'light' | 'dark';
};

type Session = {
  controller: PlayerController;
  reloadTick: number;
  title: string;
  author: string;
  videoId: string;
};

function PlayerSessionView(props: { session: Session; onBack: () => void }) {
  const { controller } = props.session;
  const preference = usePlayerSelector(controller, (state) => state.settings.theme);
  const accent = usePlayerSelector(controller, (state) => state.settings.themeAccent);
  const systemScheme = useColorScheme();
  const mode = preference === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : preference;
  return (
    <PlayerThemeProvider mode={mode} accent={accent}>
      <PlayerSessionBody session={props.session} onBack={props.onBack} />
    </PlayerThemeProvider>
  );
}

function PlayerSessionBody(props: { session: Session; onBack: () => void }) {
  const { session, onBack } = props;
  const { controller, reloadTick, title, author, videoId } = session;
  const theme = usePlayerTheme();
  const ambientSource: AmbientSource = videoId
    ? {
        kind: 'cover',
        coverUri: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        cacheKey: `video:${videoId}`,
      }
    : STATIC_AMBIENT_SOURCE;
  const ambientGradient = useAmbientGradient(theme.mode, 'soft', ambientSource);
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const [positionAdjusting, setPositionAdjusting] = useState(false);
  const fullscreen = usePlayerSelector(controller, selectIsFullscreenLayout);
  const favorite = usePlayerSelector(controller, (state) => state.favorite);
  const hideTitle = usePlayerSelector(controller, (state) => state.settings.subtitle.hideTitle);
  const showTranscriptSetting = usePlayerSelector(
    controller,
    (state) => state.settings.subtitle.transcript,
  );
  const notice = usePlayerSelector(controller, (state) => state.notice);
  const wordLookup = usePlayerWordLookup(controller);
  const openWordLookup = wordLookup.open;
  const handleWordLongPress = useCallback(
    (word: string, cue: Cue) => {
      openWordLookup(word, cue.text);
    },
    [openWordLookup],
  );

  useEffect(() => {
    if (!fullscreen) setPositionAdjusting(false);
  }, [fullscreen]);

  const handleBack = useCallback(() => {
    controller.act({ kind: 'leave' });
    onBack();
  }, [controller, onBack]);

  useEffect(() => {
    const closeWordLookup = wordLookup.close;
    const wordLookupOpen = wordLookup.card !== null;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      const action = decidePlayerBack(controller.getState(), wordLookupOpen);
      if (action.kind === 'closeWordLookup') {
        closeWordLookup();
        return true;
      }
      if (action.kind === 'openMorePanel') {
        controller.act(action);
        return true;
      }
      if (action.kind === 'closeSheet') {
        controller.act(action);
        return true;
      }
      if (action.kind === 'toggleFullscreen') {
        controller.act({ kind: 'toggleFullscreen' });
        return true;
      }
      handleBack();
      return true;
    });
    return () => subscription.remove();
  }, [controller, handleBack, wordLookup.card, wordLookup.close]);

  return (
    <View
      style={[
        styles.root,
        { paddingTop: fullscreen ? 0 : insets.top, paddingBottom: fullscreen ? 0 : insets.bottom },
      ]}
      testID="player-screen"
    >
      {fullscreen ? null : (
        <AmbientBackdrop videoId={videoId} theme={theme} gradient={ambientGradient} />
      )}
      {fullscreen ? null : (
        <PlayerHeader
          title={title}
          author={author}
          favorite={favorite}
          hideTitle={hideTitle}
          onBack={handleBack}
          onToggleFavorite={() => controller.act({ kind: 'toggleFavorite' })}
          onOpenMore={() => controller.act({ kind: 'openSheet', sheet: 'more' })}
        />
      )}
      <View style={fullscreen ? styles.stageFullscreen : styles.stagePortrait}>
        <VideoStage
          controller={controller}
          fullscreen={fullscreen}
          reloadTick={reloadTick}
          positionAdjusting={positionAdjusting}
          onPositionChange={(value) => controller.act({ kind: 'setSubtitlePosition', value })}
        />
      </View>
      {fullscreen ? (
        <FullscreenChrome
          controller={controller}
          onBack={handleBack}
          positionAdjusting={positionAdjusting}
          onTogglePositionAdjusting={() => setPositionAdjusting((value) => !value)}
        />
      ) : (
        <PortraitBody
          controller={controller}
          onWordLongPress={handleWordLongPress}
          showTranscriptSetting={showTranscriptSetting}
        />
      )}
      <MorePanel controller={controller} />
      <RateSheet controller={controller} />
      <QualitySheet controller={controller} />
      <ModeMenu controller={controller} />
      <WordPanel
        card={wordLookup.card}
        onClose={wordLookup.close}
        onToggleSave={wordLookup.toggleSave}
        onRetry={wordLookup.retry}
        onSpeak={wordLookup.speak}
      />
      {notice ? (
        <NoticeToast
          tone={notice.tone}
          messageKey={notice.key}
          vars={notice.vars}
          onDismiss={() => controller.act({ kind: 'dismissNotice', id: notice.id })}
          style={{ bottom: insets.bottom + PLAYER_SPACING.xl }}
        />
      ) : null}
    </View>
  );
}

/**
 * 竖屏主体：中间可滚动区（精听卡 + 逐句稿）占满剩余高度，进度条与主控制行固定在底部。
 */
export function PortraitBody(props: {
  controller: PlayerController;
  onWordLongPress: (word: string, cue: Cue) => void;
  showTranscriptSetting: boolean;
}) {
  const { controller, onWordLongPress, showTranscriptSetting } = props;
  const theme = usePlayerTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.portraitBody}>
      <View style={styles.middleArea} testID="player-middle">
        <PrecisionCard controller={controller} />
        {showTranscriptSetting ? (
          <TranscriptList controller={controller} onWordLongPress={onWordLongPress} />
        ) : (
          <View style={styles.spacer} />
        )}
      </View>
      <View style={styles.bottomChrome} testID="player-bottom-chrome">
        <ProgressRail controller={controller} />
        <BottomActions controller={controller} />
      </View>
    </View>
  );
}

export function PlayerScreen(props: PlayerScreenProps) {
  const { routeParams, onBack, themePreference } = props;
  const videoId = String(routeParams.videoId ?? '').trim();
  const title = String(routeParams.title ?? '').trim();
  const author = String(routeParams.author ?? '').trim();
  const startAt = parseStartAt(routeParams.startAt);
  const windowSize = useWindowDimensions();
  const systemScheme = useColorScheme();
  const bootTheme = useMemo(() => {
    const mode =
      themePreference === 'light' || themePreference === 'dark'
        ? themePreference
        : systemScheme === 'light'
          ? 'light'
          : 'dark';
    return createPlayerTheme(mode, 'blue');
  }, [systemScheme, themePreference]);
  const bootStyles = useMemo(() => createStyles(bootTheme), [bootTheme]);
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    if (!videoId) return;
    let cancelled = false;
    let controller: PlayerController | null = null;
    let claimed = false;
    const logger = createLogger({ scope: 'player' });
    const runtime = getPlayerRuntime();
    const settingsStore = createPlayerSettingsStore({
      kv: runtime.kv,
      logger,
      loadLegacy: readLegacySettings,
    });
    const files = createExpoSubtitleFileSystem();
    const translation = createPlayerTranslationService({
      http: runtime.http,
      kv: runtime.kv,
      secrets: runtime.secrets,
      getSettings: () => settingsStore.get(),
      logger,
    });
    const platform = createPlayerPlatform({
      videoId,
      title,
      author,
      runtime,
      settingsStore,
      translation,
      logger,
    });
    const loadRemote = createRemoteCaptionLoader({
      videoId,
      http: runtime.http,
      getSettings: () => settingsStore.get(),
      logger,
    });
    void (async () => {
      const settings = await settingsStore.load();
      const qualityPref = await loadQualityPref(runtime.kv, settings);
      if (cancelled) return;
      controller = createPlayerController({
        videoId,
        title,
        author,
        startAt,
        window: { width: windowSize.width, height: windowSize.height },
        qualityPref,
        settingsStore,
        kv: runtime.kv,
        files,
        translation,
        platform,
        loadRemote,
        logger,
        initialSettings: settings,
      });
      controller.setOnReload(() => {
        setSession((current) =>
          current ? { ...current, reloadTick: current.reloadTick + 1 } : current,
        );
      });
      if (cancelled) {
        controller.dispose();
        return;
      }
      claimed = true;
      setSession({ controller, reloadTick: 0, title, author, videoId });
      void controller.start();
    })();
    return () => {
      cancelled = true;
      if (!claimed) controller?.dispose();
    };
    // The controller is created once per video; window size changes are
    // forwarded through handleWindowResized instead of recreating it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId, title, author, startAt]);

  const controller = session?.controller ?? null;

  useEffect(() => {
    if (!controller) return;
    controller.handleWindowResized(windowSize.width, windowSize.height);
  }, [controller, windowSize.width, windowSize.height]);

  useEffect(() => {
    if (!controller) return;
    const subscription = AppState.addEventListener('change', (state) => {
      controller.handleAppStateChanged(state === 'active');
    });
    return () => subscription.remove();
  }, [controller]);

  useEffect(() => {
    if (!controller) return;
    return () => {
      controller.leave();
      // 会话退出后清掉跨会话残留的网络探针缓存与在途 Promise。
      resetProbeNetworkCache();
    };
  }, [controller]);

  if (!videoId) {
    return (
      <View
        style={[bootStyles.missingRoot, { backgroundColor: bootTheme.colors.background }]}
        testID="player-missing-video"
      >
        <Text style={[bootStyles.missingTitle, { color: bootTheme.colors.text }]}>
          {playerT('player.missingVideo')}
        </Text>
        <Text style={[bootStyles.missingHint, { color: bootTheme.colors.textMuted }]}>
          {playerT('player.missingVideoHint')}
        </Text>
        <TextButton
          label={playerT('player.goBack')}
          onPress={onBack}
          testID="player-missing-back"
        />
      </View>
    );
  }
  if (!session) {
    return (
      <View
        style={[bootStyles.boot, { backgroundColor: bootTheme.colors.background }]}
        testID="player-boot"
      >
        <ActivityIndicator color={bootTheme.colors.primary} />
        <Text style={[bootStyles.bootText, { color: bootTheme.colors.textMuted }]}>
          {playerT('common.loading')}
        </Text>
      </View>
    );
  }
  return <PlayerSessionView session={session} onBack={onBack} />;
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    stagePortrait: {
      width: '100%',
      paddingHorizontal: PLAYER_SPACING.md,
    },
    stageFullscreen: {
      flex: 1,
    },
    portraitBody: {
      flex: 1,
      flexDirection: 'column',
    },
    middleArea: {
      flex: 1,
      flexDirection: 'column',
    },
    bottomChrome: {
      flexShrink: 0,
      flexDirection: 'column',
    },
    spacer: {
      flex: 1,
    },
    boot: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: PLAYER_SPACING.sm,
    },
    bootText: {
      fontSize: PLAYER_FONT_SIZE.body,
    },
    missingRoot: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: PLAYER_SPACING.xxl,
      gap: PLAYER_SPACING.sm,
    },
    missingTitle: {
      fontSize: PLAYER_FONT_SIZE.headline,
      fontWeight: '700',
      textAlign: 'center',
    },
    missingHint: {
      fontSize: PLAYER_FONT_SIZE.body,
      lineHeight: 20,
      textAlign: 'center',
    },
  });
