import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { memo, useCallback, type RefObject } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { tr } from '@/src/core/i18n';
import type { PlaybackClockStore } from '@/src/core/playbackClock';
import { CollapseIcon } from '@/src/ui/player-icons';
import { PlayPauseIcon } from '@/src/ui/playerChrome';
import { Pressable } from '@/src/ui/playerRuntime';
import { styles } from '@/src/ui/playerStyles';
import { RipplePressable } from '@/src/ui/ripple-pressable';

import {
  PlayerProgressRail,
  type SeekRailControlHandle,
} from './PlayerProgressRail';

/**
 * 横屏顶栏 / 中央传输控件只接收「纯值 + actions ref」。
 * 页面把回调塞进 ref，组件本身不会被回调身份变化牵着重渲染。
 */
export type LandscapeTopActions = {
  onSeekingChange: (next: boolean) => void;
  onCommitSeek: (value: number) => void;
  onKeepControlsVisible: () => void;
  onPressMode: () => void;
  onPressQuality: () => void;
  onPressRate: () => void;
  onPressExit: () => void;
  onPressMore: () => void;
};

export type LandscapeTransportActions = {
  onKeepControlsVisible: () => void;
  onJumpPrev: () => void;
  onTogglePlay: () => void;
  onJumpNext: () => void;
};

export const PlayerLandscapeTopBar = memo(function PlayerLandscapeTopBar(props: {
  topInset: number;
  current: number;
  /** 传入后进度条自行订阅秒级时钟。 */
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
}) {
  const {
    topInset,
    current,
    clock,
    duration,
    bufferedStart,
    bufferedEnd,
    adShowing,
    railBorderColor,
    primaryColor,
    timeTextColor,
    qualityLabel,
    rateLabel,
    controlRef,
    ccButtonRef,
    actionsRef,
  } = props;

  const handleSeekingChange = useCallback(
    (next: boolean) => {
      actionsRef.current?.onSeekingChange(next);
    },
    [actionsRef]
  );
  const handleCommitSeek = useCallback(
    (value: number) => {
      actionsRef.current?.onCommitSeek(value);
    },
    [actionsRef]
  );
  const handleKeepControlsVisible = useCallback(() => {
    actionsRef.current?.onKeepControlsVisible();
  }, [actionsRef]);

  return (
    <View style={[styles.landTop, { paddingTop: Math.max(8, topInset) }]}>
      <PlayerProgressRail
        variant="landscape"
        current={current}
        clock={clock}
        duration={duration}
        bufferedStart={bufferedStart}
        bufferedEnd={bufferedEnd}
        pointerEventsNone={adShowing}
        railBorderColor={railBorderColor}
        primaryColor={primaryColor}
        timeTextColor={timeTextColor}
        controlRef={controlRef}
        onSeekingChange={handleSeekingChange}
        onCommitSeek={handleCommitSeek}
        onKeepControlsVisible={handleKeepControlsVisible}
      />
      <RipplePressable
        pressableRef={ccButtonRef}
        collapsable={false}
        haptic={false}
        tone="onColor"
        onPress={() => {
          const actions = actionsRef.current;
          if (!actions) return;
          actions.onKeepControlsVisible();
          actions.onPressMode();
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
          const actions = actionsRef.current;
          if (!actions) return;
          actions.onKeepControlsVisible();
          actions.onPressQuality();
        }}
        style={[styles.landTopRatePill, styles.landTopQualityPill]}
        accessibilityLabel={tr('画质 {quality}', { quality: qualityLabel })}
      >
        <Text style={styles.landRateText} numberOfLines={1}>
          {qualityLabel}
        </Text>
      </RipplePressable>
      <RipplePressable
        haptic={false}
        tone="onColor"
        onPress={() => {
          const actions = actionsRef.current;
          if (!actions) return;
          actions.onKeepControlsVisible();
          actions.onPressRate();
        }}
        style={styles.landTopRatePill}
      >
        <Text style={styles.landRateText}>{rateLabel}</Text>
      </RipplePressable>
      <RipplePressable
        haptic={false}
        tone="onColor"
        onPress={() => {
          actionsRef.current?.onPressExit();
        }}
        accessibilityLabel={tr('退出全屏')}
        style={styles.landIconButton}
      >
        <CollapseIcon color="#FFFFFF" size={20} />
      </RipplePressable>
      <RipplePressable
        haptic={false}
        tone="onColor"
        onPress={() => {
          const actions = actionsRef.current;
          if (!actions) return;
          actions.onKeepControlsVisible();
          actions.onPressMore();
        }}
        style={styles.landIconButton}
      >
        <Ionicons name="ellipsis-horizontal" size={19} color="#FFFFFF" />
      </RipplePressable>
    </View>
  );
});

export const PlayerLandscapeTransport = memo(function PlayerLandscapeTransport(
  props: {
    playing: boolean;
    loading: boolean;
    actionsRef: RefObject<LandscapeTransportActions | null>;
  }
) {
  const { playing, loading, actionsRef } = props;

  const handlePrev = useCallback(() => {
    const actions = actionsRef.current;
    if (!actions) return;
    actions.onKeepControlsVisible();
    actions.onJumpPrev();
  }, [actionsRef]);
  const handlePlay = useCallback(() => {
    const actions = actionsRef.current;
    if (!actions) return;
    actions.onKeepControlsVisible();
    actions.onTogglePlay();
  }, [actionsRef]);
  const handleNext = useCallback(() => {
    const actions = actionsRef.current;
    if (!actions) return;
    actions.onKeepControlsVisible();
    actions.onJumpNext();
  }, [actionsRef]);

  return (
    <View style={styles.landCenter}>
      <Pressable
        tone="onColor"
        onPress={handlePrev}
        haptic="tiny"
        style={styles.landTransportButton}
      >
        <Ionicons name="play-skip-back" size={18} color="#FFFFFF" />
      </Pressable>
      <Pressable
        tone="onColor"
        onPress={handlePlay}
        haptic="tiny"
        style={styles.landPlay}
      >
        {loading ? (
          <ActivityIndicator size="large" color="#FFFFFF" />
        ) : (
          <PlayPauseIcon playing={playing} size={30} />
        )}
      </Pressable>
      <Pressable
        tone="onColor"
        onPress={handleNext}
        haptic="tiny"
        style={styles.landTransportButton}
      >
        <Ionicons name="play-skip-forward" size={18} color="#FFFFFF" />
      </Pressable>
    </View>
  );
});