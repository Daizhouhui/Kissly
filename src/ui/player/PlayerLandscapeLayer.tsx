import { ActivityIndicator, Animated, StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';
import type { RefObject } from 'react';

import type { PlaybackClockStore } from '@/src/core/playbackClock';
import { LoadTimeoutNotice } from '@/src/ui/LoadTimeoutNotice';
import { LandscapeSubtitlePositionControl } from '@/src/ui/LandscapeSubtitlePositionControl';
import { PlayerGestureLayer } from '@/src/ui/PlayerGestureLayer';
import type { LandscapeSubtitleOverlayProps } from '@/src/ui/player/LandscapeSubtitleOverlay';
import { LandscapeSubtitleOverlay } from '@/src/ui/player/LandscapeSubtitleOverlay';
import {
  PlayerLandscapeTopBar,
  PlayerLandscapeTransport,
  type LandscapeTopActions,
  type LandscapeTransportActions,
} from '@/src/ui/player/PlayerLandscapeChrome';
import type { SeekRailControlHandle } from '@/src/ui/player/PlayerProgressRail';
import { styles } from '@/src/ui/playerStyles';

type GestureProps = {
  width: number;
  height: number;
  /** 广告或错误页期间关掉手势层，避免吃掉 WebView 里的跳过广告点击。 */
  tappable: boolean;
  gestureEnabled: boolean;
  playing: boolean;
  onTap: (event: any, width: number, height: number) => void;
  onSeek: (side: 'left' | 'right') => void;
  onRateHoldStart: () => void;
  onRateHoldEnd: () => void;
};

type ChromeProps = {
  visible: boolean;
  opacity: Animated.Value;
  topInset: number;
  current: number;
  clock?: PlaybackClockStore;
  duration: number;
  bufferedStart: number;
  bufferedEnd: number;
  adShowing: boolean;
  railBorderColor: string;
  primaryColor: string;
  timeTextColor: string;
  qualityLabel: string;
  rateLabel: string;
  controlRef: RefObject<SeekRailControlHandle | null>;
  ccButtonRef: RefObject<any>;
  actionsRef: RefObject<LandscapeTopActions | null>;
  playing: boolean;
  loading: boolean;
  transportActionsRef: RefObject<LandscapeTransportActions | null>;
};

type SubtitleProps = LandscapeSubtitleOverlayProps & {
  visible: boolean;
};

type CaptionIssue = { title: string; message: string } | null;

type PositionControlProps = {
  open: boolean;
  value: number;
  topInset: number;
  rightInset: number;
  screenHeight: number;
  onChange: (value: number) => void;
  onCommit: (value: number) => void;
  onClose: () => void;
};

export type PlayerLandscapeLayerProps = {
  gesture: GestureProps;
  /** 全屏加载中且控制栏隐藏时才盖一层缓冲指示器。 */
  bufferingVisible: boolean;
  chrome: ChromeProps;
  subtitle: SubtitleProps;
  captionIssue: CaptionIssue;
  onRetryCaptions: () => void;
  positionControl: PositionControlProps;
};

/**
 * 横屏全屏叠层：手势层、顶栏/传输栏、字幕层与字幕位置调节条。
 * 从 app/player.tsx 里整块搬出，页面只负责把状态按分组传进来。
 */
export function PlayerLandscapeLayer({
  gesture,
  bufferingVisible,
  chrome,
  subtitle,
  captionIssue,
  onRetryCaptions,
  positionControl,
}: PlayerLandscapeLayerProps) {
  return (
    <View style={styles.landscapeOverlayRoot} pointerEvents="box-none">
      {bufferingVisible ? (
        <View style={styles.landBuffering} pointerEvents="none">
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
      ) : null}

      <PlayerGestureLayer
        width={gesture.width}
        height={gesture.height}
        // YouTube's ad UI (including Skip Ad) lives in the WebView. Keep the
        // gesture layer out of the way while an ad is playing.
        tappable={gesture.tappable}
        gestureEnabled={gesture.gestureEnabled}
        playing={gesture.playing}
        onTap={gesture.onTap}
        onSeek={gesture.onSeek}
        onRateHoldStart={gesture.onRateHoldStart}
        onRateHoldEnd={gesture.onRateHoldEnd}
        style={{ zIndex: 1 }}
      />

      <Animated.View
        pointerEvents={chrome.visible ? 'box-none' : 'none'}
        style={[
          StyleSheet.absoluteFill,
          {
            zIndex: 10,
            opacity: chrome.opacity,
            transform: [
              {
                translateY: chrome.opacity.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-6, 0],
                }),
              },
            ],
          },
        ]}
      >
        <PlayerLandscapeTopBar
          topInset={chrome.topInset}
          current={chrome.current}
          clock={chrome.clock}
          duration={chrome.duration}
          bufferedStart={chrome.bufferedStart}
          bufferedEnd={chrome.bufferedEnd}
          adShowing={chrome.adShowing}
          railBorderColor={chrome.railBorderColor}
          primaryColor={chrome.primaryColor}
          timeTextColor={chrome.timeTextColor}
          qualityLabel={chrome.qualityLabel}
          rateLabel={chrome.rateLabel}
          controlRef={chrome.controlRef}
          ccButtonRef={chrome.ccButtonRef}
          actionsRef={chrome.actionsRef}
        />
        <PlayerLandscapeTransport
          playing={chrome.playing}
          loading={chrome.loading}
          actionsRef={chrome.transportActionsRef}
        />
      </Animated.View>

      {subtitle.visible ? (
        <LandscapeSubtitleOverlay
          cue={subtitle.cue}
          minTop={subtitle.minTop}
          translateY={subtitle.translateY}
          backgroundAlpha={subtitle.backgroundAlpha}
          showOriginal={subtitle.showOriginal}
          showTranslation={subtitle.showTranslation}
          translationPlaceholder={subtitle.translationPlaceholder}
          originalStyle={subtitle.originalStyle}
          translationStyle={subtitle.translationStyle}
          originalColor={subtitle.originalColor}
          translationColor={subtitle.translationColor}
          originalFont={subtitle.originalFont}
          translationFont={subtitle.translationFont}
          renderOriginal={subtitle.renderOriginal}
          onMeasure={subtitle.onMeasure}
        />
      ) : null}

      {captionIssue ? (
        <View style={styles.landCaptionTimeout} pointerEvents="box-none">
          <LoadTimeoutNotice
            variant="inline"
            title={captionIssue.title}
            message={captionIssue.message}
            onRetry={onRetryCaptions}
          />
        </View>
      ) : null}

      {positionControl.open ? (
        <LandscapeSubtitlePositionControl
          value={positionControl.value}
          topInset={positionControl.topInset}
          rightInset={positionControl.rightInset}
          screenHeight={positionControl.screenHeight}
          onChange={positionControl.onChange}
          onCommit={positionControl.onCommit}
          onClose={positionControl.onClose}
        />
      ) : null}
    </View>
  );
}