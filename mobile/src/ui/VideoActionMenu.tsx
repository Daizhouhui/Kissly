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

const MENU_WIDTH = 176;
const ROW_HEIGHT = 46;
const MENU_PADDING = 8;
const MENU_HEIGHT = MENU_PADDING * 2 + ROW_HEIGHT * 4;

type IconName = ComponentProps<typeof Ionicons>['name'];

export type VideoMenuAnchor = { x: number; y: number };

/**
 * Floating long-press menu for a video row. Mimics the compact popover from
 * the reference app: four icon+label rows in a rounded card near the finger.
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
  const scale = useRef(new Animated.Value(0.92)).current;

  useEffect(() => {
    if (!anchor) return;
    opacity.setValue(0);
    scale.setValue(0.92);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 130,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.spring(scale, {
        toValue: 1,
        damping: 18,
        stiffness: 260,
        mass: 0.7,
        useNativeDriver: true,
        isInteraction: false,
      }),
    ]).start();
  }, [anchor, opacity, scale]);

  const left = anchor
    ? Math.max(12, Math.min(anchor.x - MENU_WIDTH / 2, width - MENU_WIDTH - 12))
    : 0;
  const top = anchor
    ? Math.max(
        insets.top + 12,
        Math.min(
          anchor.y - ROW_HEIGHT / 2,
          height - insets.bottom - MENU_HEIGHT - 24
        )
      )
    : 0;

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
              <Ionicons name={item.icon} size={22} color={theme.colors.text} />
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
    borderRadius: 22,
    ...CONTINUOUS_CORNER,
    paddingVertical: MENU_PADDING,
    paddingHorizontal: 6,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 16,
  },
  row: {
    height: ROW_HEIGHT,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  label: {
    fontSize: 15.5,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
});