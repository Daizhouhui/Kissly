/**
 * 频道头像：带延迟加载（按列表序号错峰）、加载失败回退首字母、加载中占位块。
 *
 * 之前这段逻辑写在「添加订阅」页内部，其他需要频道头像的地方只能再抄一份。
 * 抽成公共组件后，延迟策略、失败回退和 YouTube 头像 URL 升级只有一处实现。
 */

import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { RADIUS } from '../tokens';
import { avatarLoadDelayMs, type ImageLoadPriority } from './image-load-priority';
import { useAppTheme } from './theme';
import { upgradeYoutubeAvatarUrl } from './youtube-avatar-url';

export type ChannelAvatarProps = {
  uri?: string;
  /** 无头像时用作占位首字母。 */
  title: string;
  size?: number;
  /** 列表序号，用于错峰加载。 */
  index?: number;
  priority?: ImageLoadPriority;
};

function normalizeAvatarUri(uri?: string): string | undefined {
  if (!uri) return uri;
  return (
    upgradeYoutubeAvatarUrl(uri) ||
    (uri.startsWith('//') ? `https:${uri}` : uri.replace(/^http:\/\//i, 'https://'))
  );
}

export function ChannelAvatar({
  uri,
  title,
  size = 56,
  index = 0,
  priority = 'normal',
}: ChannelAvatarProps) {
  const theme = useAppTheme();
  const [failed, setFailed] = useState(false);
  const [loadStarted, setLoadStarted] = useState(false);
  const src = normalizeAvatarUri(uri);

  useEffect(() => {
    setFailed(false);
    setLoadStarted(false);
    const delay = avatarLoadDelayMs(index);
    if (delay <= 0) {
      setLoadStarted(true);
      return;
    }
    const timer = setTimeout(() => setLoadStarted(true), delay);
    return () => clearTimeout(timer);
  }, [src, index]);

  if (!src || failed) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: RADIUS.pill,
          backgroundColor: theme.colors.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: theme.colors.primary, fontSize: size * 0.38, fontWeight: '900' }}>
          {(title || '?').slice(0, 1).toUpperCase()}
        </Text>
      </View>
    );
  }

  if (!loadStarted) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: RADIUS.pill,
          backgroundColor: theme.colors.primarySoft,
        }}
      />
    );
  }

  return (
    <Image
      source={{ uri: src }}
      style={{ width: size, height: size, borderRadius: RADIUS.pill }}
      contentFit="cover"
      cachePolicy="memory-disk"
      priority={priority}
      transition={140}
      onError={() => setFailed(true)}
    />
  );
}