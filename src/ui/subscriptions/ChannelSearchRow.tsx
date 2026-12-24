/**
 * 「添加订阅」结果里的一行频道：头像 + 标题/认证角标 + 订阅数·视频数·handle + 简介 + 订阅按钮。
 *
 * 页面只负责取数据、决定是否已订阅和点击行为；行的排版、分隔线、头像错峰加载
 * 都在这里，页面不再掺这类细节。
 */

import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { tr } from '../../core/i18n';
import type { ChannelSearchResult } from '../../core/youtube/search';
import { CONTINUOUS_CORNER, RADIUS } from '../../tokens';
import { AppPressable } from '../app-pressable';
import { ChannelAvatar } from '../ChannelAvatar';
import { avatarLoadPriority } from '../image-load-priority';
import { useAppTheme } from '../theme';

export type ChannelSearchRowProps = {
  channel: ChannelSearchResult;
  index: number;
  subscribed: boolean;
  /** 最后一行且没有分页加载时不再画分隔线。 */
  last: boolean;
  onPress: (channel: ChannelSearchResult) => void;
  onSubscribe: (channel: ChannelSearchResult) => void;
};

function ChannelSearchRowBase({
  channel,
  index,
  subscribed,
  last,
  onPress,
  onSubscribe,
}: ChannelSearchRowProps) {
  const theme = useAppTheme();
  const meta =
    [channel.subscriberCount, channel.videoCount, channel.handle]
      .filter(Boolean)
      .join('  ·  ') || tr('YouTube 频道');

  return (
    <AppPressable
      radius={0}
      onPress={() => onPress(channel)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 13,
        paddingHorizontal: 13,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: theme.colors.border,
      }}
    >
      <ChannelAvatar
        uri={channel.avatar}
        title={channel.title}
        size={56}
        index={index}
        priority={avatarLoadPriority(index)}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text
            style={{
              color: theme.colors.text,
              fontSize: 16,
              fontWeight: '800',
              flexShrink: 1,
            }}
            numberOfLines={1}
          >
            {channel.title}
          </Text>
          {channel.verified ? (
            <Ionicons name="checkmark-circle" size={14} color={theme.colors.primary} />
          ) : null}
        </View>
        <Text
          style={{ color: theme.colors.textSecondary, fontSize: 12, marginTop: 3 }}
          numberOfLines={1}
        >
          {meta}
        </Text>
        {channel.description ? (
          <Text
            style={{
              color: theme.colors.textTertiary,
              fontSize: 11.5,
              lineHeight: 16,
              marginTop: 4,
            }}
            numberOfLines={2}
          >
            {channel.description}
          </Text>
        ) : null}
      </View>
      <AppPressable
        onPress={(event) => {
          event.stopPropagation();
          onSubscribe(channel);
        }}
        disabled={subscribed}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={subscribed ? tr('已订阅') : tr('订阅')}
        style={{
          width: 34,
          height: 34,
          borderRadius: RADIUS.pill,
          ...CONTINUOUS_CORNER,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: subscribed
            ? theme.colors.surfaceAlt
            : theme.colors.primarySoft,
        }}
      >
        <Ionicons
          name={subscribed ? 'checkmark' : 'add'}
          size={18}
          color={subscribed ? theme.colors.textTertiary : theme.colors.primary}
        />
      </AppPressable>
    </AppPressable>
  );
}

export const ChannelSearchRow = memo(ChannelSearchRowBase);