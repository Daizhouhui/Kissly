import { Ionicons } from '@expo/vector-icons';
import { ReactNode, useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';

import { SkeletonBlock } from '@/src/ui/Skeleton';
import { tr } from '@/src/core/i18n';
import { styles } from '@/src/ui/playerStyles';

export function CueFade(props: {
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
export function PlayPauseIcon({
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

export function CueTranslationSkeleton({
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

export function TranscriptSkeleton({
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
      accessibilityLabel={tr("正在加载字幕")}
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
