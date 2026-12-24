/**
 * 频道页的播放列表行：缩略图 + 标题 + 视频数。
 * 只负责展示与点击回调，数据与跳转由页面决定。
 */

import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { tr } from '../../core/i18n';
import { ChannelPlaylist } from '../../core/youtube/channelVideos';
import { CONTINUOUS_CORNER, RADIUS } from '../../tokens';
import { AppPressable } from '../app-pressable';
import { useAppTheme } from '../theme';

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
  },
  thumb: {
    width: 126,
    height: 71,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
  },
  thumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export type PlaylistRowProps = {
  playlist: ChannelPlaylist;
  onOpen: (playlist: ChannelPlaylist) => void;
};

export function PlaylistRow({ playlist, onOpen }: PlaylistRowProps) {
  const theme = useAppTheme();
  return (
    <AppPressable
      onPress={() => onOpen(playlist)}
      feedback="ripple"
      accessibilityRole="button"
      accessibilityLabel={tr('打开播放列表 {title}', { title: playlist.title })}
      style={[styles.row, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
    >
      {playlist.thumbnail ? (
        <Image source={{ uri: playlist.thumbnail }} style={styles.thumb as any} contentFit="cover" transition={150} />
      ) : (
        <View style={[styles.thumb, styles.thumbFallback, { backgroundColor: theme.colors.primarySoft }]}>
          <Ionicons name="albums-outline" size={26} color={theme.colors.primary} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{ color: theme.colors.text, fontSize: 14.5, fontWeight: '800', lineHeight: 19 }}
          numberOfLines={2}
        >
          {playlist.title}
        </Text>
        <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 5 }}>
          {playlist.videoCount
            ? tr('{count} 个视频', { count: playlist.videoCount })
            : tr('播放列表')}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.colors.textTertiary} />
    </AppPressable>
  );
}