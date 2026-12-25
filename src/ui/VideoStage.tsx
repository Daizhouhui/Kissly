import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import type { WebViewMessageEvent } from 'react-native-webview';

import { tr } from '@/src/core/i18n';
import type { StageRect } from '@/src/core/playerFullscreen';
import { videoThumbnailCandidates } from '@/src/core/videoThumbnails';
import { LoadTimeoutNotice } from '@/src/ui/LoadTimeoutNotice';
import { PlayPauseIcon } from '@/src/ui/playerChrome';
import type { LoadIssueCopy } from '@/src/ui/playerHelpers';
import { PlayerGestureLayer } from '@/src/ui/PlayerGestureLayer';
import { AnyWebView, Pressable, WATCH_ORIGIN_WHITELIST, WATCH_UA } from '@/src/ui/playerRuntime';
import { styles } from '@/src/ui/playerStyles';

type VideoStageProps = {
  videoId: string;
  hideVideo: boolean;
  stageRect: StageRect;
  screenSize: { width: number; height: number };
  /** 当前真实窗口尺寸（横屏全屏时为横屏窗口宽高），用于计算固定画布的等比缩放 */
  windowSize: { width: number; height: number };
  /** 根级全屏态：媒体层直接铺满当前窗口，不再做任何伪旋转/缩放变换 */
  fullscreen: boolean;
  nativeVideo: boolean;
  webRef: React.RefObject<any>;
  webUrl: string;
  injectedJavaScript: string;
  handleMessage: (event: WebViewMessageEvent) => void;
  onLoadStart: () => void;
  onLoadEnd: () => void;
  onError: () => void;
  onShouldStartLoadWithRequest: (request: any) => boolean;
  videoTappable: boolean;
  handleVideoStageTap: (event: any, width: number, height: number) => void;
  gestureEnabled: boolean;
  onGestureSeek: (side: 'left' | 'right') => void;
  onGestureRateHoldStart: () => void;
  onGestureRateHoldEnd: () => void;
  videoLoading: boolean;
  posterVisible: boolean;
  posterUrl?: string;
  posterFailed: boolean;
  setPosterFailed: (failed: boolean) => void;
  controlsVisible: boolean;
  showVideoBuffering: boolean;
  togglePlay: () => void;
  playing: boolean;
  qualityChipLabel: string;
  openQualitySheet: () => void;
  handleFullscreen: () => void;
  videoProblem: string;
  retry: () => void;
  videoIssue: LoadIssueCopy | null;
  blindMode: boolean;
  adShowing: boolean;
  videoLoadIssue: unknown;
  /** 拖动进度条松手后到新位置真正出帧之前为 true。 */
  seekPending: boolean;
};

export function VideoStage({
  videoId,
  hideVideo,
  stageRect,
  screenSize,
  windowSize,
  fullscreen,
  nativeVideo,
  webRef,
  webUrl,
  injectedJavaScript,
  handleMessage,
  onLoadStart,
  onLoadEnd,
  onError,
  onShouldStartLoadWithRequest,
  videoTappable,
  handleVideoStageTap,
  gestureEnabled,
  onGestureSeek,
  onGestureRateHoldStart,
  onGestureRateHoldEnd,
  videoLoading,
  posterVisible,
  posterUrl,
  posterFailed,
  setPosterFailed,
  controlsVisible,
  showVideoBuffering,
  togglePlay,
  playing,
  qualityChipLabel,
  openQualitySheet,
  handleFullscreen,
  videoProblem,
  retry,
  videoIssue,
  blindMode,
  adShowing,
  videoLoadIssue,
  seekPending,
}: VideoStageProps) {
  const fallbackStageW = Math.max(0, screenSize.width - 40);
  const stageW = stageRect.width > 0 ? stageRect.width : fallbackStageW;
  const stageH =
    stageRect.height > 0 ? stageRect.height : Math.round(stageW * 9 / 16);
  const stageX = stageRect.width > 0 ? stageRect.x : 20;
  const stageY = stageRect.height > 0 ? stageRect.y : 0;
  // WebView 使用固定横屏画布尺寸渲染，不随横竖屏切换改变自身布局尺寸：
  // 竖屏时用 transform 等比缩放并裁剪到 16:9 视频槽位，横屏全屏时铺满窗口。
  // 这样 YouTube 播放器内部视口在旋转/退出全屏时完全不 resize，不会闪黑或重建画面。
  const surfaceW = Math.max(screenSize.width, screenSize.height);
  const surfaceH = Math.min(screenSize.width, screenSize.height);
  const slotScale = Math.max(stageW / surfaceW, stageH / surfaceH);
  // 全屏媒体层始终按横屏目标画布 1:1 显示：系统旋转期间 JS windowSize 仍是旧竖屏值，
  // 若按旧窗口反推会先显示黑底居中缩小的预览画面，旋转结束后才突然放大跳满。
  // 参考 300e0d4：旧阅读页快照旋转时，新窗口直接以全尺寸横屏画面交叉淡入。
  const fullscreenScale = 1;
  const surfaceScale = fullscreen ? fullscreenScale : slotScale;
  const showCenterSpinner =
    !fullscreen && !hideVideo && nativeVideo && (videoLoading || showVideoBuffering);
  // 加载海报与首页大图使用同一套高清封面候选；失败时依次回退，避免停在
  // 480x360 的 hqdefault 放大后被用户看到明显模糊。
  const posterCandidates = useMemo(
    () => videoThumbnailCandidates(videoId, posterUrl),
    [posterUrl, videoId]
  );
  const [posterCandidateIndex, setPosterCandidateIndex] = useState(0);
  useEffect(() => {
    setPosterCandidateIndex(0);
  }, [posterCandidates]);
  const posterUri = posterCandidates[posterCandidateIndex] ?? '';
  const handlePosterError = () => {
    if (posterCandidateIndex + 1 < posterCandidates.length) {
      setPosterCandidateIndex(posterCandidateIndex + 1);
      return;
    }
    setPosterFailed(true);
  };

  return (
    <View
      key="video-stage"
      pointerEvents={fullscreen ? 'box-none' : hideVideo ? 'none' : 'auto'}
      style={[
        styles.mediaStage,
        fullscreen
          ? styles.mediaStageFullscreen
          : { left: stageX, top: stageY, width: stageW, height: stageH },
        hideVideo && !fullscreen ? { opacity: 0 } : null,
      ]}
    >
      {nativeVideo ? (
        <View style={styles.videoSurfaceWrap} pointerEvents="box-none">
          <View
            style={[
              styles.videoSurface,
              {
                width: surfaceW,
                height: surfaceH,
                transform: [{ scale: surfaceScale }],
              },
            ]}
          >
            <AnyWebView
              key="watch"
              ref={webRef}
              source={{
                uri: webUrl,
                headers: { Referer: 'https://kissly.app/' },
              }}
              style={styles.webview}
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
              injectedJavaScript={injectedJavaScript}
              injectedJavaScriptForMainFrameOnly
              onMessage={handleMessage}
              onLoadStart={onLoadStart}
              onLoadEnd={onLoadEnd}
              onError={onError}
              onOpenWindow={() => {
                // Ads frequently call window.open() for their landing page.
                // Keep all navigation inside the watch WebView.
              }}
              onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
            />
          </View>
        </View>
      ) : (
        <View style={styles.webVideoFallback}>
          <View style={styles.webVideoFallbackIcon}>
            <Ionicons name="videocam-off-outline" size={25} color="#D8CFEA" />
          </View>
          <Text style={styles.webVideoFallbackTitle}>{tr("网页预览不支持 YouTube 视频")}</Text>
          <Text style={styles.webVideoFallbackText}>{tr("请在 Kissly 手机 App 内播放")}</Text>
        </View>
      )}

      {posterVisible && !hideVideo && nativeVideo && !fullscreen && !adShowing && !videoProblem && !videoLoadIssue ? (
        <View style={styles.videoLoading} pointerEvents="none">
          {!posterFailed && posterUri ? (
            <View style={styles.videoLoadingPoster}>
              <Image
                source={{ uri: posterUri }}
                style={{ flex: 1 }}
                contentFit="cover"
                transition={160}
                cachePolicy="memory-disk"
                onError={handlePosterError}
              />
            </View>
          ) : null}
          <View style={styles.videoLoadingScrim} />
        </View>
      ) : null}
      {!hideVideo && !posterVisible && videoLoading && nativeVideo && !adShowing && !videoProblem && !videoLoadIssue ? (
        <View style={styles.videoLoading} pointerEvents="none" />
      ) : null}

      {/**
       * 拖进度条松手后，YouTube 要重新拉分段（实测 1.3–1.5s）。这段时间画面停在
       * 旧帧、底部控件还开着，大转圈又被控件挡住，看起来就像"松手后没反应"。
       * 这里在视频底部补一条明确的定位提示，把这段等待变成"正在进行"。
       */}
      {seekPending &&
      !fullscreen &&
      !hideVideo &&
      nativeVideo &&
      !adShowing &&
      !videoProblem &&
      !videoLoadIssue &&
      // 与中心大转圈互斥：同一时刻只允许一个转圈，避免两层提示叠在一起。
      !showCenterSpinner ? (
        <View style={styles.seekPendingPill} pointerEvents="none">
          <ActivityIndicator size="small" color="#FFFFFF" />
          <Text style={styles.seekPendingText} allowFontScaling={false}>
            {tr("正在缓冲")}
          </Text>
        </View>
      ) : null}

      {!fullscreen ? (
        <>
          <PlayerGestureLayer
            width={stageW}
            height={stageH}
            tappable={videoTappable}
            gestureEnabled={gestureEnabled}
            playing={playing}
            onTap={handleVideoStageTap}
            onSeek={onGestureSeek}
            onRateHoldStart={onGestureRateHoldStart}
            onRateHoldEnd={onGestureRateHoldEnd}
            style={{ zIndex: 2 }}
          />
          {showCenterSpinner || (videoTappable && controlsVisible) ? (
            <Pressable
              style={styles.centerPlay}
              tone="onColor"
              disabled={!videoTappable || videoLoading}
              onPress={togglePlay}
              accessibilityRole="button"
              accessibilityLabel={
                showCenterSpinner ? tr("正在缓冲") : playing ? tr("暂停") : tr("播放")
              }
            >
              {showCenterSpinner ? (
                <ActivityIndicator size="large" color="#FFFFFF" />
              ) : (
                <PlayPauseIcon playing={playing} size={34} />
              )}
            </Pressable>
          ) : null}
          {!hideVideo && !blindMode && !adShowing && nativeVideo ? (
            <Pressable
              onPress={openQualitySheet}
              hitSlop={8}
              style={({ pressed }) => [styles.qualityChip, pressed && { opacity: 0.75 }]}
              accessibilityRole="button"
              accessibilityLabel={tr("画质 {quality}", { quality: qualityChipLabel })}
            >
              <Text
                style={styles.qualityChipText}
                numberOfLines={1}
                allowFontScaling={false}
              >
                {qualityChipLabel.toUpperCase()}
              </Text>
            </Pressable>
          ) : null}
          {!hideVideo &&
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
              <Text style={styles.problemTitle}>{tr("YouTube 未能播放这个视频")}</Text>
              <Text style={styles.problemText}>{videoProblem}</Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                <Pressable style={styles.problemButton} tone="onColor" onPress={retry}>
                  <Text style={styles.problemButtonText}>{tr("重试")}</Text>
                </Pressable>
                <Pressable
                  style={[styles.problemButton, styles.problemButtonGhost]}
                  tone="onColor"
                  onPress={() => router.push('/youtube-account' as any)}
                >
                  <Text style={styles.problemButtonText}>{tr("登录 YouTube")}</Text>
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
        </>
      ) : null}
    </View>
  );
}