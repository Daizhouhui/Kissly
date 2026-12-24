/**
 * 首页视频流的「列表头」：频道头像条 + 观看中卡组 + 页签 + 布局切换。
 *
 * 独立成 memo 组件是为了把这块从页面里解耦出来：
 * - 页面每次重渲染（打开操作菜单、历史记录写入、页签切换）不再连带把
 *   这一整棵（含横向 ScrollView 和卡组）重新协调一遍；
 * - 数据从 props 进来，动作从 props 出去，头部不直接读写页面状态。
 */

import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { memo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  GestureResponderEvent,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { FeedFilter } from '../../core/feed/feedSelectors';
import { tr } from '../../core/i18n';
import { useAppStore } from '../../core/store';
import { DiscoverLayout, HistoryItem, Subscription } from '../../core/types';
import { CONTINUOUS_CORNER, RADIUS } from '../../tokens';
import { AppPressable } from '../app-pressable';
import { ContinueWatchingDeck } from '../ContinueWatchingDeck';
import { useAppTheme } from '../theme';
import { upgradeYoutubeAvatarUrl } from '../youtube-avatar-url';
import { usePopoverTransition } from '../use-popover-transition';

// 订阅头像行：Trancy 风格——默认无描边，选中后才显示细主题色圆环。
const SUB_AVATAR_SIZE = 68;
const SUB_AVATAR_RING_WIDTH = 2;
const SUB_AVATAR_GAP = 12;
const SUB_NICKNAME_SPACE = 18;

export const FEED_FILTERS: Array<{ id: FeedFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'watching', label: '观看中' },
];

const LAYOUTS: Array<{ id: DiscoverLayout; label: string }> = [
  { id: 'list', label: '列表' },
  { id: 'grid', label: '网格' },
  { id: 'large', label: '大图' },
];

function LayoutGlyph({
  id,
  size = 20,
  color,
}: {
  id: DiscoverLayout;
  size?: number;
  color: string;
}) {
  if (id === 'grid') {
    return <Ionicons name="grid-outline" size={size} color={color} />;
  }
  if (id === 'list') {
    return <Ionicons name="list-outline" size={size + 2} color={color} />;
  }
  const boxWidth = size * 0.78;
  const boxHeight = size * 0.34;
  const stroke = 1.35;
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          position: 'absolute',
          left: (size - boxWidth) / 2,
          top: size * 0.08,
          width: boxWidth,
          height: boxHeight,
          borderRadius: 2.5,
          borderWidth: stroke,
          borderColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: (size - boxWidth) / 2,
          top: size * 0.58,
          width: boxWidth,
          height: boxHeight,
          borderRadius: 2.5,
          borderWidth: stroke,
          borderColor: color,
        }}
      />
    </View>
  );
}

function LayoutSwitcher({
  onSelect,
}: {
  onSelect?: (id: DiscoverLayout) => void;
}) {
  const theme = useAppTheme();
  const layout = useAppStore((state) => state.settings.discoverLayout);
  const patchSettings = useAppStore((state) => state.patchSettings);
  const [menuOpen, setMenuOpen] = useState(false);
  const [anchor, setAnchor] = useState({ top: 0, right: 16 });
  const transition = usePopoverTransition(menuOpen, 'below');
  const buttonRef = useRef<any>(null);

  const openMenu = () => {
    const button = buttonRef.current;
    if (!button?.measureInWindow) {
      setMenuOpen(true);
      return;
    }
    button.measureInWindow((x: number, y: number, width: number, height: number) => {
      const screenWidth = Dimensions.get('window').width;
      setAnchor({
        top: y + height + 8,
        right: Math.max(12, screenWidth - x - width),
      });
      setMenuOpen(true);
    });
  };

  return (
    <>
      <View ref={buttonRef} collapsable={false}>
        <AppPressable
          onPress={openMenu}
          hitSlop={6}
          feedback="ripple"
          radius={RADIUS.pill}
          accessibilityLabel={tr("切换视频布局")}
          style={{
            width: 36,
            height: 36,
            borderRadius: RADIUS.pill,
            ...CONTINUOUS_CORNER,
            backgroundColor: theme.colors.surfaceAlt,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <LayoutGlyph id={layout} size={18} color={theme.colors.textSecondary} />
        </AppPressable>
      </View>
      <Modal
        visible={transition.mounted}
        transparent
        animationType="none"
        hardwareAccelerated
        statusBarTranslucent
        onRequestClose={() => setMenuOpen(false)}
      >
        <View style={{ flex: 1 }}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} />
          <Animated.View
            style={[
              styles.layoutPopover,
              {
                top: anchor.top,
                right: anchor.right,
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
              },
              transition.animatedStyle,
            ]}
          >
            {LAYOUTS.map((option) => {
              const active = layout === option.id;
              return (
                <AppPressable
                  key={option.id}
                  onPress={() => {
                    setMenuOpen(false);
                    if (active) return;
                    if (onSelect) onSelect(option.id);
                    else patchSettings({ discoverLayout: option.id });
                  }}
                  feedback="ripple"
                  radius={RADIUS.control}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={{
                    height: 42,
                    borderRadius: RADIUS.control,
                    ...CONTINUOUS_CORNER,
                    paddingHorizontal: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    backgroundColor: active ? theme.colors.primarySoft : 'transparent',
                  }}
                >
                  <LayoutGlyph
                    id={option.id}
                    size={18}
                    color={active ? theme.colors.primary : theme.colors.textSecondary}
                  />
                  <Text
                    style={{
                      flex: 1,
                      color: active ? theme.colors.primary : theme.colors.text,
                      fontSize: 13.5,
                      fontWeight: active ? '800' : '600',
                    }}
                  >
                    {tr(option.label)}
                  </Text>
                  {active ? (
                    <Ionicons name="checkmark" size={18} color={theme.colors.primary} />
                  ) : null}
                </AppPressable>
              );
            })}
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

export type FeedHeaderProps = {
  subscriptions: Subscription[];
  watching: HistoryItem[];
  channelFilter: string;
  showChannelNickname: boolean;
  filter: FeedFilter;
  onSubPress: (sub: Subscription, active: boolean) => void;
  onSubLongPress: (sub: Subscription) => void;
  onSubPressOut: () => void;
  onOpenHistory: (entry: HistoryItem) => void;
  onContinueLongPress: (entry: HistoryItem, event: GestureResponderEvent) => void;
  onSelectFilter: (id: FeedFilter) => void;
  onSelectLayout: (id: DiscoverLayout) => void;
  /** 卡组测高：页面用它算氛围背景的渐隐距离。 */
  onDeckMeasured: (y: number, height: number) => void;
};

function FeedHeaderBase({
  subscriptions,
  watching,
  channelFilter,
  showChannelNickname,
  filter,
  onSubPress,
  onSubLongPress,
  onSubPressOut,
  onOpenHistory,
  onContinueLongPress,
  onSelectFilter,
  onSelectLayout,
  onDeckMeasured,
}: FeedHeaderProps) {
  const theme = useAppTheme();
  const stripItemHeight = showChannelNickname
    ? SUB_AVATAR_SIZE + SUB_NICKNAME_SPACE
    : SUB_AVATAR_SIZE;

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -20 }}
        contentContainerStyle={{
          gap: SUB_AVATAR_GAP,
          paddingLeft: 20,
          paddingRight: 20,
          paddingTop: 0,
          paddingBottom: 4,
          alignItems: 'flex-start',
        }}
      >
        {subscriptions.map((sub) => {
          const active = channelFilter === sub.channelId;
          const avatarUri = upgradeYoutubeAvatarUrl(sub.avatar);
          return (
            <View key={sub.channelId} style={{ width: SUB_AVATAR_SIZE, height: stripItemHeight }}>
              <AppPressable
                onPress={() => onSubPress(sub, active)}
                onLongPress={() => onSubLongPress(sub)}
                onPressOut={onSubPressOut}
                delayLongPress={180}
                radius={RADIUS.pill}
                accessibilityLabel={sub.title}
                accessibilityHint={tr("长按查看频道详情")}
                style={{ width: SUB_AVATAR_SIZE, height: SUB_AVATAR_SIZE, borderRadius: RADIUS.pill }}
              >
                <View
                  style={[
                    styles.channelAvatar,
                    {
                      width: SUB_AVATAR_SIZE,
                      height: SUB_AVATAR_SIZE,
                      backgroundColor: avatarUri ? 'transparent' : theme.colors.surfaceAlt,
                    },
                  ]}
                >
                  {avatarUri ? (
                    <Image
                      source={{ uri: avatarUri }}
                      style={{
                        width: SUB_AVATAR_SIZE,
                        height: SUB_AVATAR_SIZE,
                        borderRadius: RADIUS.pill,
                      }}
                      contentFit="cover"
                      transition={140}
                    />
                  ) : (
                    <Text style={{ color: theme.colors.primary, fontSize: 20, fontWeight: '900' }}>
                      {(sub.title || '?').slice(0, 1).toUpperCase()}
                    </Text>
                  )}
                </View>
                <View
                  pointerEvents="none"
                  style={[
                    styles.avatarRing,
                    { borderColor: active ? theme.colors.primary : 'transparent' },
                  ]}
                />
              </AppPressable>
              {showChannelNickname ? (
                <Text
                  style={{
                    position: 'absolute',
                    top: SUB_AVATAR_SIZE + 5,
                    left: -4,
                    right: -4,
                    textAlign: 'center',
                    color: active ? theme.colors.primary : theme.colors.textSecondary,
                    fontSize: 9.5,
                    lineHeight: 13,
                  }}
                  numberOfLines={1}
                >
                  {sub.title}
                </Text>
              ) : null}
            </View>
          );
        })}
        <View style={{ width: SUB_AVATAR_SIZE, height: stripItemHeight }}>
          <Link href="/add-subscription" asChild>
            <AppPressable
              radius={RADIUS.pill}
              accessibilityLabel={tr("添加频道")}
              style={{ width: SUB_AVATAR_SIZE, height: SUB_AVATAR_SIZE, borderRadius: RADIUS.pill }}
            >
              <View
                style={[
                  styles.channelAvatar,
                  {
                    width: SUB_AVATAR_SIZE,
                    height: SUB_AVATAR_SIZE,
                    borderWidth: SUB_AVATAR_RING_WIDTH,
                    borderColor: theme.colors.borderStrong,
                    borderStyle: 'solid',
                    backgroundColor: 'transparent',
                  },
                ]}
              >
                <Ionicons name="add" size={28} color={theme.colors.primary} />
              </View>
            </AppPressable>
          </Link>
          {showChannelNickname ? (
            <Text
              style={{
                position: 'absolute',
                top: SUB_AVATAR_SIZE + 5,
                left: -4,
                right: -4,
                textAlign: 'center',
                color: theme.colors.textSecondary,
                fontSize: 9.5,
                lineHeight: 13,
              }}
              numberOfLines={1}
            >
              {tr("添加")}</Text>
          ) : null}
        </View>
      </ScrollView>

      <View
        onLayout={(event) => {
          const { y, height } = event.nativeEvent.layout;
          onDeckMeasured(y, height);
        }}
      >
        <ContinueWatchingDeck
          items={watching}
          onOpen={onOpenHistory}
          onLongPress={onContinueLongPress}
          marginTop={showChannelNickname ? 14 : 16}
        />
      </View>

      <View style={styles.filterRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {FEED_FILTERS.map((item) => {
            const active = filter === item.id;
            return (
              <AppPressable
                key={item.id}
                onPress={() => onSelectFilter(item.id)}
                radius={RADIUS.pill}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={{
                  paddingHorizontal: 16,
                  height: 35,
                  borderRadius: RADIUS.pill,
                  ...CONTINUOUS_CORNER,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? theme.colors.primary : 'transparent',
                  borderWidth: active ? 0 : StyleSheet.hairlineWidth,
                  borderColor: theme.colors.borderStrong,
                }}
              >
                <Text
                  style={{
                    color: active ? theme.colors.onPrimary : theme.colors.textSecondary,
                    fontSize: 14,
                    fontWeight: active ? '700' : '500',
                  }}
                >
                  {tr(item.label)}
                </Text>
              </AppPressable>
            );
          })}
        </ScrollView>
        <LayoutSwitcher onSelect={onSelectLayout} />
      </View>
    </View>
  );
}

export const FeedHeader = memo(FeedHeaderBase);

const styles = StyleSheet.create({
  channelAvatar: {
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: RADIUS.pill,
    borderWidth: SUB_AVATAR_RING_WIDTH,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 18,
    marginBottom: 17.5,
  },
  layoutPopover: {
    position: 'absolute',
    width: 152,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    padding: 8,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
});