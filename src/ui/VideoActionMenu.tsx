import { Ionicons } from '@expo/vector-icons';
import { ComponentProps, useRef } from 'react';
import {
  Animated,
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
import { usePopoverTransition } from './use-popover-transition';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


const MENU_WIDTH = 130;
const MENU_WIDTH_WITH_REMOVE = 196;
const ROW_HEIGHT = 42;
const ROW_GAP = 3;
const MENU_TOP_PADDING = 6;
const MENU_BOTTOM_PADDING = 6;
const SCREEN_MARGIN = 12;
const POINTER_GAP = 22;
// Keep the popover clear of the floating bottom tab bar.
const BOTTOM_BAR_CLEARANCE = 64;

type IconName = ComponentProps<typeof Ionicons>['name'];

export type VideoMenuAnchor = {
  x: number;
  y: number;
};

export type VideoMenuExtraItem = {
  key: string;
  icon: IconName;
  label: string;
  onPress: () => void;
  danger?: boolean;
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
  showPlay = true,
  showMarkWatched = true,
  showChannel = true,
  showFavorite = true,
  showRemoveFromContinue = false,
  onRemoveFromContinue,
  extraItems = [],
}: {
  anchor: VideoMenuAnchor | null;
  favorited: boolean;
  onClose: () => void;
  onPlay: () => void;
  onMarkWatched: () => void;
  onChannel: () => void;
  onFavorite: () => void;
  showPlay?: boolean;
  showMarkWatched?: boolean;
  showChannel?: boolean;
  showFavorite?: boolean;
  /** 继续观看卡片长按菜单额外显示「从继续观看中移除」。 */
  showRemoveFromContinue?: boolean;
  onRemoveFromContinue?: () => void;
  /** 页面自定义的上下文菜单项，例如「从历史记录中删除」。 */
  extraItems?: VideoMenuExtraItem[];
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const lastAnchorRef = useRef<VideoMenuAnchor | null>(anchor);
  const lastShowRemoveRef = useRef(showRemoveFromContinue);
  if (anchor) {
    lastAnchorRef.current = anchor;
    lastShowRemoveRef.current = showRemoveFromContinue;
  }
  // 退场动画期间 anchor 会变为 null，用最后一次锚点保持菜单位置不跳动。
  const shownAnchor = anchor ?? lastAnchorRef.current;
  const shownShowRemove = anchor ? showRemoveFromContinue : lastShowRemoveRef.current;

  const items: Array<{
    key: string;
    icon: IconName;
    label: string;
    onPress: () => void;
    danger?: boolean;
  }> = [];
  if (showPlay) {
    items.push({ key: 'play', icon: 'play-outline', label: tr("立即观看"), onPress: onPlay });
  }
  if (showMarkWatched) {
    items.push({
      key: 'watched',
      icon: 'checkmark-circle-outline',
      label: tr("标为已看"),
      onPress: onMarkWatched,
    });
  }
  if (showChannel) {
    items.push({ key: 'channel', icon: 'person-circle-outline', label: tr("频道详情"), onPress: onChannel });
  }
  if (showFavorite) {
    items.push({
      key: 'favorite',
      icon: favorited ? 'bookmark' : 'bookmark-outline',
      label: favorited ? tr("取消收藏") : tr("收藏"),
      onPress: onFavorite,
    });
  }
  if (shownShowRemove && onRemoveFromContinue) {
    items.push({
      key: 'remove-continue',
      icon: 'close-circle-outline',
      label: tr("从继续观看中移除"),
      onPress: onRemoveFromContinue,
      danger: true,
    });
  }
  items.push(...extraItems);

  const wideMenu = items.some((item) => item.label.length >= 6);
  const menuWidth = wideMenu ? MENU_WIDTH_WITH_REMOVE : MENU_WIDTH;
  const menuHeight =
    MENU_TOP_PADDING +
    MENU_BOTTOM_PADDING +
    items.length * ROW_HEIGHT +
    Math.max(0, items.length - 1) * ROW_GAP;

  let left = 0;
  let top = 0;
  if (shownAnchor) {
    const safeTop = insets.top + SCREEN_MARGIN;
    const safeBottom = height - Math.max(insets.bottom, 12) - BOTTOM_BAR_CLEARANCE - 8;
    const maxLeft = Math.max(SCREEN_MARGIN, width - menuWidth - SCREEN_MARGIN);
    const maxTop = Math.max(safeTop, safeBottom - menuHeight);
    const leftCandidate = shownAnchor.x - POINTER_GAP - menuWidth;
    const rightCandidate = shownAnchor.x + POINTER_GAP;
    const canOpenLeft = leftCandidate >= SCREEN_MARGIN;
    const canOpenRight = rightCandidate <= maxLeft;

    // Pick the corner toward the screen center: left half opens right, right
    // half opens left, so the menu never lands centered on the finger.
    if (shownAnchor.x <= width / 2) {
      left = canOpenRight ? rightCandidate : canOpenLeft ? leftCandidate : shownAnchor.x - menuWidth / 2;
    } else {
      left = canOpenLeft ? leftCandidate : canOpenRight ? rightCandidate : shownAnchor.x - menuWidth / 2;
    }
    left = Math.max(SCREEN_MARGIN, Math.min(left, maxLeft));

    const aboveTop = shownAnchor.y - POINTER_GAP - menuHeight;
    const belowTop = shownAnchor.y + POINTER_GAP;
    const canOpenAbove = aboveTop >= safeTop;
    const canOpenBelow = belowTop <= maxTop;
    // Upper half opens downward, lower half opens upward, forming the four
    // corner positions around the finger instead of sitting beside its middle.
    if (shownAnchor.y <= height / 2) {
      top = canOpenBelow ? belowTop : canOpenAbove ? aboveTop : maxTop;
    } else {
      top = canOpenAbove ? aboveTop : canOpenBelow ? belowTop : safeTop;
    }
    top = Math.max(safeTop, Math.min(top, maxTop));
  }

  const menuBelowAnchor = Boolean(shownAnchor && top > shownAnchor.y);
  const transition = usePopoverTransition(Boolean(anchor), menuBelowAnchor ? 'below' : 'above');

  return (
    <Modal
      visible={transition.mounted}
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
              width: menuWidth,
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
            },
            theme.shadow.floating,
            transition.animatedStyle,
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
              <Ionicons
                name={item.icon}
                size={20}
                color={item.danger ? theme.colors.danger : theme.colors.text}
              />
              <Text
                style={[
                  styles.label,
                  { color: item.danger ? theme.colors.danger : theme.colors.text },
                ]}
              >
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