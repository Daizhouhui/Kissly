import { Ionicons } from '@expo/vector-icons';
import { ComponentProps, useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import { AppPressable } from './app-pressable';
import { useAppTheme } from './theme';

const MENU_WIDTH = 130;
const ROW_HEIGHT = 42;
const ROW_GAP = 3;
const MENU_TOP_PADDING = 6;
const MENU_BOTTOM_PADDING = 6;
const MENU_HEIGHT =
  MENU_TOP_PADDING + MENU_BOTTOM_PADDING + ROW_HEIGHT * 4 + ROW_GAP * 3;
const SCREEN_MARGIN = 12;
const POINTER_GAP = 22;
// Keep the popover clear of the floating bottom tab bar.
const BOTTOM_BAR_CLEARANCE = 64;

type IconName = ComponentProps<typeof Ionicons>['name'];

export type VideoMenuAnchor = {
  x: number;
  y: number;
};

/**
 * Floating long-press menu for a video card. It opens diagonally in one of
 * the four corners around the finger (top-left/top-right/bottom-left/
 * bottom-right, toward the screen center) with a comfortable gap, and stays
 * inside the safe area, clear of the bottom tab bar.
 */
export function VideoActionMenu({
  anchor,
  favorited,
  onClose,
  onPlay,
  onMarkWatched,
  onChannel,
  onFavorite,
}: {
  anchor: VideoMenuAnchor | null;
  favorited: boolean;
  onClose: () => void;
  onPlay: () => void;
  onMarkWatched: () => void;
  onChannel: () => void;
  onFavorite: () => void;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.94)).current;

  useEffect(() => {
    if (!anchor) return;
    opacity.setValue(0);
    scale.setValue(0.94);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 80,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: 100,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false,
      }),
    ]).start();
  }, [anchor, opacity, scale]);

  let left = 0;
  let top = 0;
  if (anchor) {
    const safeTop = insets.top + SCREEN_MARGIN;
    const safeBottom = height - Math.max(insets.bottom, 12) - BOTTOM_BAR_CLEARANCE - 8;
    const maxLeft = Math.max(SCREEN_MARGIN, width - MENU_WIDTH - SCREEN_MARGIN);
    const maxTop = Math.max(safeTop, safeBottom - MENU_HEIGHT);
    const leftCandidate = anchor.x - POINTER_GAP - MENU_WIDTH;
    const rightCandidate = anchor.x + POINTER_GAP;
    const canOpenLeft = leftCandidate >= SCREEN_MARGIN;
    const canOpenRight = rightCandidate <= maxLeft;

    // Pick the corner toward the screen center: left half opens right, right
    // half opens left, so the menu never lands centered on the finger.
    if (anchor.x <= width / 2) {
      left = canOpenRight ? rightCandidate : canOpenLeft ? leftCandidate : anchor.x - MENU_WIDTH / 2;
    } else {
      left = canOpenLeft ? leftCandidate : canOpenRight ? rightCandidate : anchor.x - MENU_WIDTH / 2;
    }
    left = Math.max(SCREEN_MARGIN, Math.min(left, maxLeft));

    const aboveTop = anchor.y - POINTER_GAP - MENU_HEIGHT;
    const belowTop = anchor.y + POINTER_GAP;
    const canOpenAbove = aboveTop >= safeTop;
    const canOpenBelow = belowTop <= maxTop;
    // Upper half opens downward, lower half opens upward, forming the four
    // corner positions around the finger instead of sitting beside its middle.
    if (anchor.y <= height / 2) {
      top = canOpenBelow ? belowTop : canOpenAbove ? aboveTop : maxTop;
    } else {
      top = canOpenAbove ? aboveTop : canOpenBelow ? belowTop : safeTop;
    }
    top = Math.max(safeTop, Math.min(top, maxTop));
  }

  const items: Array<{
    key: string;
    icon: IconName;
    label: string;
    onPress: () => void;
  }> = [
    { key: 'play', icon: 'play-outline', label: '立即观看', onPress: onPlay },
    {
      key: 'watched',
      icon: 'checkmark-circle-outline',
      label: '标为已看',
      onPress: onMarkWatched,
    },
    { key: 'channel', icon: 'person-circle-outline', label: '频道详情', onPress: onChannel },
    {
      key: 'favorite',
      icon: favorited ? 'bookmark' : 'bookmark-outline',
      label: favorited ? '取消收藏' : '收藏',
      onPress: onFavorite,
    },
  ];

  return (
    <Modal
      visible={Boolean(anchor)}
      transparent
      animationType="none"
      hardwareAccelerated
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={{ flex: 1 }}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <Animated.View
          style={[
            styles.menu,
            {
              left,
              top,
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              opacity,
              transform: [{ scale }],
            },
            theme.shadow.floating,
          ]}
        >
          {items.map((item) => (
            <AppPressable
              key={item.key}
              onPress={item.onPress}
              feedback="ripple"
              radius={RADIUS.control}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              style={styles.row}
            >
              <Ionicons name={item.icon} size={20} color={theme.colors.text} />
              <Text style={[styles.label, { color: theme.colors.text }]}>
                {item.label}
              </Text>
            </AppPressable>
          ))}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    width: MENU_WIDTH,
    borderRadius: 19,
    ...CONTINUOUS_CORNER,
    paddingTop: MENU_TOP_PADDING,
    paddingBottom: MENU_BOTTOM_PADDING,
    paddingHorizontal: 5,
    rowGap: ROW_GAP,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 16,
  },
  row: {
    height: ROW_HEIGHT,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  label: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
});