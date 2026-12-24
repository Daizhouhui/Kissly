/**
 * YouTube 账号/订阅的小圆形头像：加载失败或无图时回退到首字母。
 * 纯展示组件，不参与任何登录状态。
 */

import { Image } from 'expo-image';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { RADIUS } from '../../tokens';
import { upgradeYoutubeAvatarUrl } from '../youtube-avatar-url';
import { useAppTheme } from '../theme';

export type YoutubeAvatarProps = {
  uri?: string;
  title: string;
  size?: number;
};

export function YoutubeAvatar({ uri, title, size = 42 }: YoutubeAvatarProps) {
  const theme = useAppTheme();
  const [failed, setFailed] = useState(false);
  const src = upgradeYoutubeAvatarUrl(uri);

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
        <Text style={{ color: theme.colors.primary, fontSize: size * 0.36, fontWeight: '800' }}>
          {(title || '?').slice(0, 1).toUpperCase()}
        </Text>
      </View>
    );
  }

  return (
    <Image
      source={{ uri: src }}
      style={{ width: size, height: size, borderRadius: RADIUS.pill }}
      contentFit="cover"
      transition={120}
      onError={() => setFailed(true)}
    />
  );
}