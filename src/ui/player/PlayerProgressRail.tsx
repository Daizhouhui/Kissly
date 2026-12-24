import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';

import type { PlaybackClockStore } from '@/src/core/playbackClock';
import { RADIUS } from '@/src/tokens';
import { formatTime } from '@/src/ui/playerHelpers';
import { usePlaybackClockValue } from '@/src/ui/usePlaybackClockValue';
import { SEEK_GRAB_RADIUS } from '@/src/ui/playerRuntime';
import { styles } from '@/src/ui/playerStyles';

export type SeekRailControlHandle = {
  cancelDrag: () => void;
  clearPreview: () => void;
};

export const PlayerProgressRail = memo(function PlayerProgressRail(props: {
  variant: 'portrait' | 'landscape';
  showTimeRow?: boolean;
  current: number;
  /** 传入后进度条自行订阅秒级时钟，父组件不必因时间推进而重渲染。 */
  clock?: PlaybackClockStore;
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
    clock,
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
  const clockCurrent = usePlaybackClockValue(clock, current);
  const liveCurrent = clock ? clockCurrent : current;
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
    const playhead = Math.max(0, Math.min(duration, liveCurrent));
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
  const shownTime = preview ?? liveCurrent;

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
