import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform } from 'react-native';

import { CONTROLS_HIDE_DELAY_MS } from '@/src/ui/playerRuntime';

type ControlsVisibilityOptions = {
  hideVideo: boolean;
  blindMode: boolean;
  adShowing: boolean;
  videoProblem: string;
  playing: boolean;
  videoLoading: boolean;
  videoBuffering: boolean;
  controlsOverlayOpen: boolean;
};

/**
 * Player control-bar visibility: animated show/hide plus auto-hide while
 * playback is healthy and no overlay is open.
 */
export function usePlayerControls(options: ControlsVisibilityOptions) {
  const {
    hideVideo,
    blindMode,
    adShowing,
    videoProblem,
    playing,
    videoLoading,
    videoBuffering,
    controlsOverlayOpen,
  } = options;
  const [controlsVisible, setControlsVisible] = useState(true);
  const controlsAnim = useRef(new Animated.Value(1)).current;
  const [controlsActivity, setControlsActivity] = useState(0);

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

  return {
    controlsVisible,
    setControlsVisible,
    controlsAnim,
    controlsActivity,
    keepControlsVisible,
  };
}