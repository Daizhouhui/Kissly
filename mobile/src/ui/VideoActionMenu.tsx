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

const MENU_WIDTH = 152;
const ROW_HEIGHT = 38;
const MENU_PADDING = 6;
const MENU_HEIGHT = MENU_PADDING * 2 + ROW_HEIGHT * 4;
const SCREEN_MARGIN = 12;
const ANCHOR_GAP = 6;
// Keep the popover clear of the floating bottom tab bar.
const BOTTOM_BAR_CLEARANCE = 64;

type IconName = ComponentProps<typeof Ionicons>['name'];

export type VideoMenuAnchor = {
  x: number;
  y: number;
  width?: number;
  height?: number;
};

/**
 * Floating long-press menu for a video card. Like mature feed apps, the menu
 * is anchored to the pressed card rather than the finger: it opens just below
 * the card when there is room, otherwise just above it, and stays inside the
 * safe area.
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
    const cardWidth = anchor.width ?? 0;
    const cardHeight = anchor.height ?? 0;
    const cardCenterX = anchor.x + cardWidth / 2;

    left = Math.max(
      SCREEN_MARGIN,
      Math.min(cardCenterX - MENU_WIDTH / 2, width - MENU_WIDTH - SCREEN_MARGIN)
    );

    const belowTop = anchor.y + cardHeight + ANCHOR_GAP;
    const aboveTop = anchor.y - ANCHOR_GAP - MENU_HEIGHT;
    if (belowTop + MENU_HEIGHT <= safeBottom) {
      top = belowTop;
    } else if (aboveTop >= safeTop) {
      top = aboveTop;
    } else {
      // Tall card / small viewport: stay on the side with more free space.
      const spaceBelow = safeBottom - (anchor.y + cardHeight);
      const spaceAbove = anchor.y - safeTop;
      top = spaceBelow >= spaceAbove ? safeBottom - MENU_HEIGHT : safeTop;
    }
    top = Math.max(safeTop, Math.min(top, Math.max(safeTop, safeBottom - MENU_HEIGHT)));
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
              <Ionicons name={item.icon} size={19} color={theme.colors.text} />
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
    borderRadius: 18,
    ...CONTINUOUS_CORNER,
    paddingVertical: MENU_PADDING,
    paddingHorizontal: 5,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 16,
  },
  row: {
    height: ROW_HEIGHT,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
});