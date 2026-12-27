import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import type { PlayerTheme } from './theme';

/**
 * 播放页的动态氛围背景：以当前视频封面为光源的大面积柔化铺底，
 * 向下淡出回 playerBg。封面加载失败时只剩主题中性底色（静态兜底），
 * 不影响任何内容排布（pointerEvents 关闭）。只在 videoId/主题变化时重渲染。
 */
export function AmbientBackdrop(props: { videoId: string; theme: PlayerTheme }) {
  const { videoId, theme } = props;
  if (!videoId) return null;
  return (
    <View style={styles.root} pointerEvents="none" testID="ambient-backdrop">
      <Image
        source={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`}
        style={styles.image}
        contentFit="cover"
        blurRadius={32}
        recyclingKey={`ambient-${videoId}`}
        transition={220}
        accessibilityLabel=""
      />
      <LinearGradient
        style={styles.fade}
        colors={[
          `${theme.colors.playerBg}00`,
          `${theme.colors.playerBg}66`,
          theme.colors.playerBg,
        ]}
        locations={[0, 0.45, 0.85]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  image: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.22,
  },
  fade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});
