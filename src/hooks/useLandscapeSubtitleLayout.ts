import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated } from 'react-native';

type Insets = { top: number; bottom: number };
type ViewportSize = { height: number };

type UseLandscapeSubtitleLayoutOptions = {
  /** 已归一化的横屏字幕位置（0=顶部，1=底部）。 */
  subtitlePosition: number;
  insets: Insets;
  viewport: ViewportSize;
  /** 是否处于横屏全屏；退出全屏时自动收起位置调节条。 */
  immersive: boolean;
};

/**
 * 横屏全屏字幕层的布局域。
 *
 * 字幕盒高度、位置换算（top 边界 / 取值范围）、位移动画值、位置调节条开关
 * 都收在这里，页面只负责把持久化写到设置里。
 */
export function useLandscapeSubtitleLayout({
  subtitlePosition,
  insets,
  viewport,
  immersive,
}: UseLandscapeSubtitleLayoutOptions) {
  /** 字幕盒实测高度，参与可用移动范围的换算。 */
  const [boxHeight, setBoxHeight] = useState(96);
  const [adjustOpen, setAdjustOpen] = useState(false);

  const minTop = Math.max(4, insets.top + 4);
  const bottomMargin = Math.max(4, insets.bottom + 4);
  const maxTop = Math.max(minTop, viewport.height - bottomMargin - boxHeight);
  const range = maxTop - minTop;

  const translateY = useRef(new Animated.Value(subtitlePosition * range)).current;
  const rangeRef = useRef(range);
  rangeRef.current = range;

  useEffect(() => {
    translateY.setValue(subtitlePosition * range);
  }, [translateY, range, subtitlePosition]);

  useEffect(() => {
    if (!immersive) setAdjustOpen(false);
  }, [immersive]);

  const openAdjust = useCallback(() => setAdjustOpen(true), []);
  const closeAdjust = useCallback(() => setAdjustOpen(false), []);

  /** 拖动过程中的实时位移，只动动画值不写设置。 */
  const previewPosition = useCallback(
    (next: number) => {
      translateY.setValue(next * rangeRef.current);
    },
    [translateY]
  );

  return {
    boxHeight,
    setBoxHeight,
    adjustOpen,
    openAdjust,
    closeAdjust,
    minTop,
    translateY,
    rangeRef,
    previewPosition,
  };
}