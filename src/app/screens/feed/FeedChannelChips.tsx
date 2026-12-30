import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Subscription } from '@/src/core/library';
import { FONT_SIZE, FONT_WEIGHT } from '@/src/core/foundation/tokens';
import { useI18n } from '@/src/app/i18n/useI18n';
import { useTheme } from '@/src/ui/theme/useTheme';
import { pressFeedback } from '@/src/ui/components/pressFeedback';

const AVATAR_SIZE = 56;

type AvatarStripItemProps = {
  label: string;
  accessibilityLabel: string;
  selected: boolean;
  onPress: () => void;
  children: React.ReactNode;
};

function AvatarStripItem({
  label,
  accessibilityLabel,
  selected,
  onPress,
  children,
}: AvatarStripItemProps) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.item, pressFeedback(pressed, 0.96)]}
    >
      <View
        style={[
          styles.avatarRing,
          { borderColor: selected ? theme.colors.primary : 'transparent' },
        ]}
      >
        {children}
      </View>
      <Text
        numberOfLines={1}
        style={[
          styles.nickname,
          { color: selected ? theme.colors.primary : theme.colors.textTertiary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * 订阅频道头像横滑条（Trancy 形态）：56dp 圆头像 + 昵称小字，
 * 头部为「全部频道」入口，尾部为搜索频道「+」方块。点击头像切换频道筛选。
 * 约束：外层 ScrollView 必须保持 flexGrow/flexShrink 为 0——水平 ScrollView
 * 自带 flexGrow: 1，在 flex:1 列父容器里会抢占剩余高度，把整条撑成巨型竖条
 * （波次4 前的线上故障）。
 */
export function FeedChannelChips({
  subscriptions,
  selected,
  onSelect,
  onAdd,
}: {
  subscriptions: Subscription[];
  selected: string | null;
  onSelect: (channelId: string | null) => void;
  onAdd: () => void;
}) {
  const { t } = useI18n();
  const theme = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      maintainVisibleContentPosition={undefined}
      style={styles.scroll}
      contentContainerStyle={styles.row}
    >
      <AvatarStripItem
        label={t('feed.channelFilterAll')}
        accessibilityLabel={t('a11y.channelChipAll')}
        selected={selected === null}
        onPress={() => onSelect(null)}
      >
        <View
          style={[
            styles.allCircle,
            {
              backgroundColor: selected === null ? theme.colors.primary : theme.colors.surface,
              borderColor: selected === null ? theme.colors.primary : theme.colors.chipBorder,
            },
          ]}
        >
          <Ionicons
            name="albums-outline"
            size={22}
            color={selected === null ? theme.colors.onPrimary : theme.colors.textSecondary}
          />
        </View>
      </AvatarStripItem>
      {subscriptions.map((item) => {
        const active = selected === item.channelId;
        return (
          <AvatarStripItem
            key={item.channelId}
            label={item.title}
            accessibilityLabel={t('a11y.channelChip', { title: item.title })}
            selected={active}
            onPress={() => onSelect(active ? null : item.channelId)}
          >
            {item.avatar ? (
              <Image source={{ uri: item.avatar }} style={styles.avatar} contentFit="cover" />
            ) : (
              <View
                style={[
                  styles.avatar,
                  styles.avatarFallback,
                  { backgroundColor: active ? theme.colors.primarySoft : theme.colors.pressed },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.avatarInitial,
                    { color: active ? theme.colors.primary : theme.colors.textSecondary },
                  ]}
                >
                  {item.title.slice(0, 1).toUpperCase()}
                </Text>
              </View>
            )}
          </AvatarStripItem>
        );
      })}
      <Pressable
        onPress={onAdd}
        accessibilityRole="button"
        accessibilityLabel={t('a11y.searchChannel')}
        style={({ pressed }) => [
          styles.addButton,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.chipBorder,
          },
          pressFeedback(pressed, 0.96),
        ]}
      >
        <Ionicons name="add" size={24} color={theme.colors.textSecondary} />
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 0 },
  row: {
    paddingVertical: 10,
    gap: 16,
    alignItems: 'flex-start',
  },
  item: { width: 64, alignItems: 'center', gap: 4 },
  avatarRing: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    borderWidth: 2,
    overflow: 'hidden',
  },
  avatar: { width: AVATAR_SIZE - 4, height: AVATAR_SIZE - 4, borderRadius: (AVATAR_SIZE - 4) / 2 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: FONT_SIZE.headline, fontWeight: FONT_WEIGHT.semibold },
  allCircle: {
    width: AVATAR_SIZE - 4,
    height: AVATAR_SIZE - 4,
    borderRadius: (AVATAR_SIZE - 4) / 2,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nickname: { fontSize: 10.5, lineHeight: 13, maxWidth: 64 },
  addButton: {
    width: 56,
    height: 56,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
