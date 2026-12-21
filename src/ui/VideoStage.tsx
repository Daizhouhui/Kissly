import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import type { WebViewMessageEvent } from 'react-native-webview';

import { stageWebViewLayout, type StageRect } from '@/src/core/playerFullscreen';
import { tr } from '@/src/core/i18n';
import { LoadTimeoutNotice } from '@/src/ui/LoadTimeoutNotice';
import { PlayPauseIcon } from '@/src/ui/playerChrome';
import type { LoadIssueCopy } from '@/src/ui/playerHelpers';
import { PlayerGestureLayer } from '@/src/ui/PlayerGestureLayer';
import { AnyWebView, Pressable, WATCH_ORIGIN_WHITELIST, WATCH_UA } from '@/src/ui/playerRuntime';
import { styles } from '@/src/ui/playerStyles';

type VideoStageProps = {
  videoId: string;
  /** 物理横屏（系统窗口已经旋转） */
  landscape: boolean;
  /** 竖屏下通过变换进入的伪横屏全屏 */
  fakeFullscreen: boolean;
  hideVideo: boolean;
  windowSize: { width: number; height: number };
  stageRect: StageRect;
  setStageRect: React.Dispatch<React.SetStateAction<StageRect>>;
  stageAnimatedStyle?: any;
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
};

export function VideoStage({
  videoId,
  landscape,
  fakeFullscreen,
  hideVideo,
  windowSize,
  stageRect,
  setStageRect,
  stageAnimatedStyle,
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
}: VideoStageProps) {
  const immersive = landscape || fakeFullscreen;
  const stageW = stageRect.width || windowSize.width;
  const fallbackStageH = Math.round(stageW * 9 / 16);
  const stageH = stageRect.height || fallbackStageH;
  const landscapeW = Math.max(windowSize.width, windowSize.height);
  const landscapeH = Math.min(windowSize.width, windowSize.height);
  const webLayout = stageWebViewLayout(
    stageW,
    hideVideo && !immersive ? fallbackStageH : stageH,
    landscapeW,
    landscapeH
  );
  const showCenterSpinner =
    !immersive && !hideVideo && nativeVideo && (videoLoading || showVideoBuffering);

  return (
    <Animated.View
      key="video-stage"
      onLayout={(event) => {
        // 伪全屏/退出动画期间保持竖屏测量结果，避免布局位移导致退出动画走偏。
        if (fakeFullscreen) return;
        const { x, y, width, height } = event.nativeEvent.layout;
        setStageRect((current) =>
          current.x === x &&
          current.y === y &&
          current.width === width &&
          current.height === height
            ? current
            : { x, y, width, height }
        );
      }}
      style={[
        landscape
          ? styles.landscapeVideo
          : hideVideo
            ? styles.videoFrameHidden
            : [styles.videoFrame, { aspectRatio: 16 / 9 }],
        fakeFullscreen && !landscape ? styles.fakeFsStage : null,
        !landscape && !hideVideo ? stageAnimatedStyle : null,
      ]}
    >
      {nativeVideo ? (
        <AnyWebView
          key="watch"
          ref={webRef}
          source={{
            uri: webUrl,
            headers: { Referer: 'https://kissly.app/' },
          }}
          style={{
            position: 'absolute',
            width: webLayout.width,
            height: webLayout.height,
            left: webLayout.left,
            top: webLayout.top,
            transform: [{ scale: webLayout.scale }],
            backgroundColor: '#000000',
            opacity: hideVideo && !immersive ? 0 : 1,
          }}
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
      ) : (
        <View style={styles.webVideoFallback}>
          <View style={styles.webVideoFallbackIcon}>
            <Ionicons name="videocam-off-outline" size={25} color="#D8CFEA" />
          </View>
          <Text style={styles.webVideoFallbackTitle}>{tr("网页预览不支持 YouTube 视频")}</Text>
          <Text style={styles.webVideoFallbackText}>{tr("请在 Kissly 手机 App 内播放")}</Text>
        </View>
      )}
      {!fakeFullscreen ? (
        <>
          {!landscape ? (
            <PlayerGestureLayer
              width={stageW}
              height={hideVideo ? fallbackStageH : stageH}
              tappable={videoTappable}
              gestureEnabled={gestureEnabled}
              playing={playing}
              onTap={handleVideoStageTap}
              onSeek={onGestureSeek}
              onRateHoldStart={onGestureRateHoldStart}
              onRateHoldEnd={onGestureRateHoldEnd}
              style={{ zIndex: 2 }}
            />
          ) : null}
          {posterVisible && !hideVideo && nativeVideo && !adShowing && !videoProblem && !videoLoadIssue ? (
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
            </View>
          ) : null}
          {showCenterSpinner || (!landscape && videoTappable && controlsVisible) ? (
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
          {!landscape && !hideVideo && !blindMode && !adShowing && nativeVideo ? (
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
    </Animated.View>
  );
}