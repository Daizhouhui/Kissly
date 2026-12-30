import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { WATCH_UA_ANDROID, WATCH_UA_IOS } from '../bridge/constants';
import { classifyWatchUrl } from '../bridge/navigation';
import { encodeCommand } from '../bridge/protocol';
import { buildBridgeScript } from '../bridge/script';
import { PlayerWebView, type PlayerWebViewHandle } from '../bridge/webview';
import { A11Y_ROLES } from '../../app/a11y/roles';
import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import {
  selectCanRetryError,
  selectCaptionIssueKey,
  selectErrorKind,
  selectProblemMessageKey,
  selectProblemTitleKey,
  selectShowBufferingSpinner,
  selectShowCaptionIssue,
} from '../state/selectors';
import { GestureLayer } from './GestureLayer';
import { usePlayerSelector, usePlayerT } from './hooks';
import { OverlaySubtitle } from './OverlaySubtitle';
import { TextButton } from './primitives';
import {
  AD_BADGE_FULLSCREEN_TOP,
  DEFAULT_PLAYER_THEME,
  PLAYER_FONT_SIZE,
  PLAYER_RADIUS,
  PLAYER_SPACING,
  STATUS_CARD_MAX_WIDTH,
  STATUS_ICON_SIZE,
  TYPE,
  createOnVideoTheme,
  type PlayerTheme,
} from './theme';
import { PlayerThemeScope, usePlayerTheme } from './themeContext';

export function VideoStage(props: {
  controller: PlayerController;
  fullscreen: boolean;
  reloadTick?: number;
  positionAdjusting?: boolean;
  onPositionChange?: (value: number) => void;
}) {
  const { controller, fullscreen } = props;
  const reloadTick = props.reloadTick ?? 0;
  const baseTheme = usePlayerTheme();
  // 主题未解析（缺 Provider / Scope 传入空主题）时回退既有默认 token，避免 onVideo 取空崩溃。
  const resolvedTheme = baseTheme && baseTheme.onVideo ? baseTheme : DEFAULT_PLAYER_THEME;
  const theme = useMemo(() => createOnVideoTheme(resolvedTheme), [resolvedTheme]);
  const styles = useMemo(() => createStyles(theme), [theme]);
  usePlayerT();
  const webRef = useRef<PlayerWebViewHandle>(null);
  const lifecycle = usePlayerSelector(controller, (state) => state.lifecycle.phase);
  const errorKind = usePlayerSelector(controller, selectErrorKind);
  const canRetryError = usePlayerSelector(controller, selectCanRetryError);
  const adPlaying = usePlayerSelector(controller, (state) => state.adPlaying);
  const ended = usePlayerSelector(controller, (state) => state.lifecycle.phase === 'ended');
  const buffering = usePlayerSelector(controller, selectShowBufferingSpinner);
  const hideVideo = usePlayerSelector(controller, (state) => state.settings.subtitle.hideVideo);
  const gesturesEnabled = usePlayerSelector(controller, (state) => state.settings.playerGestures);
  const captionIssue = usePlayerSelector(controller, (state) => state.captionIssue);
  const showCaptionIssue = usePlayerSelector(controller, selectShowCaptionIssue);
  const uri = controller.getReloadUri();
  // 注入脚本随 WebView 挂载/重载一次性生效；uri 与 reloadTick 驱动重载后重建脚本，
  // controller 生命周期内稳定，避免每次 render 重建大段脚本。
  const injectedJavaScript = useMemo(
    () => buildBridgeScript(controller.getBridgeInit()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [controller, uri, reloadTick],
  );
  const userAgent = Platform.OS === 'ios' ? WATCH_UA_IOS : WATCH_UA_ANDROID;

  useEffect(() => {
    controller.setBridge({
      send(command) {
        webRef.current?.injectJavaScript(encodeCommand(command));
      },
      reload() {
        webRef.current?.reload();
      },
    });
    return () => controller.setBridge(null);
  }, [controller]);

  const handleShouldStart = useCallback(
    (request: { url: string }) => {
      const kind = classifyWatchUrl(request.url);
      if (kind === 'youtube' || kind === 'google-signin') return true;
      if (kind === 'external') controller.act({ kind: 'openExternal', url: request.url });
      return false;
    },
    [controller],
  );

  const handleContentProcessTerminated = useCallback(() => {
    controller.handleWebViewTerminated('content-process');
  }, [controller]);

  const handleRenderProcessGone = useCallback(() => {
    controller.handleWebViewTerminated('render-process');
  }, [controller]);

  return (
    <PlayerThemeScope theme={theme}>
      <View
        style={[
          styles.stage,
          !fullscreen && styles.stagePortraitCard,
          fullscreen && styles.stageFullscreen,
        ]}
        testID="video-stage"
      >
        <View style={[styles.webviewWrap, (hideVideo || errorKind !== null) && styles.hidden]}>
          <PlayerWebView
            key={`${uri}:${reloadTick}`}
            ref={webRef}
            uri={uri}
            userAgent={userAgent}
            injectedJavaScript={injectedJavaScript}
            onMessage={(event) => {
              controller.handleBridgeMessage(event.nativeEvent.data, event.nativeEvent.url);
            }}
            onLoadStart={() => controller.handleLoadStart()}
            onLoadEnd={() => controller.handleLoadEnd()}
            onError={(description) => controller.handleWebViewError(description)}
            onContentProcessDidTerminate={handleContentProcessTerminated}
            onRenderProcessGone={handleRenderProcessGone}
            onShouldStartLoadWithRequest={handleShouldStart}
          />
        </View>
        <GestureLayer controller={controller} enabled={gesturesEnabled} />
        {fullscreen && !adPlaying ? (
          <OverlaySubtitle
            controller={controller}
            positionAdjusting={props.positionAdjusting}
            onPositionChange={props.onPositionChange}
          />
        ) : null}
        {hideVideo && errorKind === null ? (
          <View style={styles.hideVideoOverlay} pointerEvents="box-none">
            <Pressable
              accessibilityRole={A11Y_ROLES.button}
              accessibilityLabel={playerT('video.hideVideoRestore')}
              onPress={() =>
                controller.act({ kind: 'patchSettings', patch: { subtitle: { hideVideo: false } } })
              }
              style={styles.hideVideoPill}
              testID="stage-restore-video"
            >
              <Ionicons name="eye-outline" size={16} color={theme.colors.text} />
              <Text style={styles.hideVideoPillText}>{playerT('video.hideVideoRestore')}</Text>
            </Pressable>
          </View>
        ) : null}
        {lifecycle === 'loading' ? (
          <View style={styles.centerOverlay} testID="stage-loading">
            <View style={styles.statusCard}>
              <ActivityIndicator
                accessibilityRole={A11Y_ROLES.progressbar}
                accessibilityLabel={playerT('video.loading')}
                color={theme.colors.primary}
                size="large"
              />
              <Text style={styles.overlayText}>{playerT('video.loading')}</Text>
            </View>
          </View>
        ) : null}
        {errorKind ? (
          <View style={styles.centerOverlay} testID="stage-error">
            <View style={styles.statusCard}>
              <View accessibilityElementsHidden style={styles.statusIcon}>
                <Ionicons name="cloud-offline-outline" size={26} color={theme.colors.warning} />
              </View>
              <Text accessibilityRole={A11Y_ROLES.header} style={styles.errorTitle}>
                {playerT(selectProblemTitleKey(errorKind))}
              </Text>
              <Text style={styles.overlayText}>{playerT(selectProblemMessageKey(errorKind))}</Text>
              {canRetryError ? (
                <TextButton
                  label={playerT('video.retry')}
                  onPress={() => controller.act({ kind: 'retry' })}
                  active
                  testID="stage-retry"
                />
              ) : null}
            </View>
          </View>
        ) : null}
        {adPlaying ? (
          <View
            style={[styles.adBadge, fullscreen && styles.adBadgeFullscreen]}
            pointerEvents="none"
            testID="stage-ad"
          >
            <Ionicons
              accessibilityElementsHidden
              name="megaphone-outline"
              size={12}
              color={theme.colors.warning}
            />
            <Text style={styles.adText}>{playerT('video.ad')}</Text>
          </View>
        ) : null}
        {buffering && !errorKind && lifecycle !== 'loading' ? (
          <View style={styles.bufferOverlay} pointerEvents="none" testID="stage-buffering">
            <ActivityIndicator
              accessibilityRole={A11Y_ROLES.progressbar}
              accessibilityLabel={playerT('video.buffering')}
              color={theme.colors.text}
            />
          </View>
        ) : null}
        {ended && !adPlaying ? (
          <View style={styles.centerOverlay} pointerEvents="none" testID="stage-ended">
            <View style={styles.statusCard}>
              <Ionicons
                accessibilityElementsHidden
                name="checkmark-circle-outline"
                size={28}
                color={theme.colors.success}
              />
              <Text style={styles.overlayText}>{playerT('video.ended')}</Text>
            </View>
          </View>
        ) : null}
        {showCaptionIssue && captionIssue && !fullscreen ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playerT('captions.retry')}
            onPress={() => controller.act({ kind: 'retryCaptions' })}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.captionIssue}
            testID="stage-caption-issue"
          >
            <Ionicons
              accessibilityElementsHidden
              name="alert-circle-outline"
              size={14}
              color={theme.colors.warning}
            />
            <Text style={styles.captionIssueText}>
              {playerT(selectCaptionIssueKey(captionIssue))}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </PlayerThemeScope>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    stage: {
      width: '100%',
      aspectRatio: 16 / 9,
      backgroundColor: theme.colors.background,
      overflow: 'hidden',
    },
    stageFullscreen: {
      flex: 1,
      width: '100%',
      alignSelf: 'stretch',
      aspectRatio: undefined,
    },
    // 竖屏非全屏：内缩由父容器 stagePortrait 的 paddingHorizontal 提供，
    // 这里不再叠加 marginHorizontal，避免 width 100% + 左右 margin 溢出裁切。
    stagePortraitCard: {
      borderRadius: PLAYER_RADIUS.card,
      boxShadow: theme.shadow.card,
    },
    webviewWrap: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    hidden: {
      opacity: 0,
    },
    centerOverlay: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
      padding: PLAYER_SPACING.lg,
      backgroundColor: theme.colors.scrim,
      zIndex: 7,
    },
    statusCard: {
      alignItems: 'center',
      gap: PLAYER_SPACING.sm,
      paddingHorizontal: PLAYER_SPACING.xl,
      paddingVertical: PLAYER_SPACING.lg,
      borderRadius: PLAYER_RADIUS.card,
      backgroundColor: theme.colors.glassStrong,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
      boxShadow: theme.shadow.card,
      maxWidth: STATUS_CARD_MAX_WIDTH,
    },
    statusIcon: {
      width: STATUS_ICON_SIZE,
      height: STATUS_ICON_SIZE,
      borderRadius: STATUS_ICON_SIZE / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.amberSoft,
    },
    overlayText: {
      color: theme.colors.textSecondary,
      fontSize: PLAYER_FONT_SIZE.body,
      lineHeight: 20,
      textAlign: 'center',
    },
    errorTitle: {
      ...TYPE.title,
      color: theme.colors.text,
      textAlign: 'center',
    },
    adBadge: {
      position: 'absolute',
      top: PLAYER_SPACING.sm,
      left: PLAYER_SPACING.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: PLAYER_SPACING.sm,
      paddingVertical: PLAYER_SPACING.xxs,
      borderRadius: PLAYER_RADIUS.pill,
      backgroundColor: theme.colors.glassStrong,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
      zIndex: 7,
    },
    adBadgeFullscreen: {
      top: AD_BADGE_FULLSCREEN_TOP,
    },
    adText: {
      color: theme.colors.warning,
      fontSize: PLAYER_FONT_SIZE.caption,
      fontWeight: '700',
    },
    bufferOverlay: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 6,
    },
    captionIssue: {
      position: 'absolute',
      left: PLAYER_SPACING.sm,
      bottom: PLAYER_SPACING.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: PLAYER_SPACING.sm,
      paddingVertical: PLAYER_SPACING.xxs,
      borderRadius: PLAYER_RADIUS.pill,
      backgroundColor: theme.colors.glassStrong,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
      zIndex: 7,
    },
    captionIssueText: {
      color: theme.colors.warning,
      fontSize: PLAYER_FONT_SIZE.caption,
      fontWeight: '600',
    },
    hideVideoOverlay: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 7,
    },
    hideVideoPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.sm,
      borderRadius: PLAYER_RADIUS.pill,
      backgroundColor: theme.colors.glassStrong,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.hairline,
    },
    hideVideoPillText: {
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.body,
      fontWeight: '600',
    },
  });
