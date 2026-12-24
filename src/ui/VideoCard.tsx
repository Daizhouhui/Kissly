import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  GestureResponderEvent,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { tr } from '../core/i18n';
import { VideoItem } from '../core/types';
import { formatTime, relativeTime } from '../core/utils';
import { useAppStore } from '../core/store';
import { videoThumbnailCandidates } from '../core/videoThumbnails';
import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import { AppPressable } from './app-pressable';
import { useAppTheme } from './theme';

export type VideoCardVariant = 'list' | 'grid' | 'large';

// Layout switches remount the list; a short fade keeps it responsive.
const THUMBNAIL_TRANSITION = 70;

function VideoCardBase({
  item,
  onPress,
  onLongPress,
  variant = 'list',
  bleed = 0,
  accessory,
}: {
  item: VideoItem;
  onPress: () => void;
  onLongPress?: (event: GestureResponderEvent) => void;
  variant?: VideoCardVariant;
  /** 列表项所在容器的左右内边距：传入后按压区域向外铺满到屏幕边缘。 */
  bleed?: number;
  /** list 布局右侧附加控件（如管理态的勾选圆圈），不影响常规列表样式。 */
  accessory?: ReactNode;
}) {
  const theme = useAppTheme();
  const longPressedRef = useRef(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A long press still emits onPress on release; swallow that one press so
  // opening the action menu never starts playback underneath it.
  const handleLongPress = (event: GestureResponderEvent) => {
    longPressedRef.current = true;
    onLongPress?.(event);
  };
  const handlePress = () => {
    if (longPressedRef.current) return;
    onPress();
  };
  const handlePressOut = () => {
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    if (!longPressedRef.current) return;
    resetTimerRef.current = setTimeout(() => {
      longPressedRef.current = false;
      resetTimerRef.current = null;
    }, 350);
  };
  const titleMode = useAppStore((state) => state.settings.titleTranslationMode);
  const { width } = useWindowDimensions();
  const large = variant === 'large';
  // 大图海报铺满整行，必须优先请求 720P/最高档封面；原地址是 480x360 时
  // 会明显发糊。列表/网格仍沿用原地址，避免不必要的流量。加载失败按候选顺序回退。
  const thumbnailCandidates = useMemo(
    () =>
      large
        ? videoThumbnailCandidates(item.videoId, item.thumbnail)
        : item.thumbnail
          ? [item.thumbnail]
          : [],
    [item.thumbnail, item.videoId, large]
  );
  const [thumbnailIndex, setThumbnailIndex] = useState(0);
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  useEffect(() => {
    setThumbnailIndex(0);
    setThumbnailFailed(false);
  }, [thumbnailCandidates]);
  const thumbnailUri = thumbnailCandidates[thumbnailIndex] ?? '';
  const handleThumbnailError = () => {
    if (thumbnailIndex + 1 < thumbnailCandidates.length) {
      setThumbnailIndex(thumbnailIndex + 1);
      return;
    }
    setThumbnailFailed(true);
  };
  // 对齐 Trancy 列表项：缩略图占内容宽度约 44.2%（353dp 内容宽 → 156dp）。
  const thumbWidth = Math.min(
    180,
    Math.max(132, Math.round((width - 40) * (429 / 970)))
  );
    const translationOnly = titleMode === 'translation' && !!item.translatedTitle;
  const primaryTitle = translationOnly ? item.translatedTitle! : item.title;
  const secondaryTitle =
    titleMode === 'bilingual' && item.translatedTitle ? item.translatedTitle : undefined;

  const scale = large ? 1.1 : 1;
  const titleStyle = {
    color: theme.colors.text,
    fontSize: 12.5 * scale,
    fontWeight: '600' as const,
    lineHeight: 20.5 * scale,
    letterSpacing: -0.1,
  };
  const secondaryStyle = {
    color: theme.colors.textTertiary,
    fontSize: 14 * scale,
    lineHeight: 20 * scale,
    marginTop: 3,
  };
  const channelStyle = {
    color: theme.colors.textSecondary,
    fontSize: 11.5 * scale,
    fontWeight: '600' as const,
    lineHeight: 16 * scale,
    marginTop: 7 * scale,
  };
  const metaTextStyle = {
    color: theme.colors.textTertiary,
    opacity: 0.88,
    fontSize: 10.5 * scale,
    lineHeight: 15 * scale,
  };

  if (variant !== 'list') {
    return (
      <AppPressable
        onPress={handlePress}
        onLongPress={handleLongPress}
        onPressOut={handlePressOut}
        delayLongPress={180}
        feedback="ripple"
        radius={large ? RADIUS.card : RADIUS.control}
        accessibilityLabel={primaryTitle}
        style={{
          paddingVertical: large ? 6.6 : 6,
          width: '100%',
        }}
      >
        <View
          style={{
            width: '100%',
            aspectRatio: 16 / 9,
            borderRadius: 12,
            ...CONTINUOUS_CORNER,
            overflow: 'hidden',
            backgroundColor: theme.colors.surfaceAlt,
          }}
        >
          {thumbnailUri && !thumbnailFailed ? (
            <Image
              source={{ uri: thumbnailUri }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={THUMBNAIL_TRANSITION}
              cachePolicy="memory-disk"
              onError={handleThumbnailError}
            />
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="play-circle-outline" size={34} color={theme.colors.textTertiary} />
            </View>
          )}
          {item.duration ? (
            <View style={styles.duration}>
              <Text style={styles.durationText}>{formatTime(item.duration)}</Text>
            </View>
          ) : null}
        </View>
        <Text
          style={[titleStyle, { marginTop: large ? 8.8 : 8 }]}
          numberOfLines={2}
        >
          {primaryTitle}
        </Text>
        {secondaryTitle ? (
          <Text style={secondaryStyle} numberOfLines={2}>
            {secondaryTitle}
          </Text>
        ) : null}
        {item.channelTitle ? (
          <Text style={channelStyle} numberOfLines={1}>
            {item.channelTitle}
          </Text>
        ) : null}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            marginTop: 3,
          }}
        >
          {item.duration ? (
            <Text style={metaTextStyle}>{formatTime(item.duration)}</Text>
          ) : null}
          {item.viewCount ? (
            <Text style={metaTextStyle}>
              {item.viewCount >= 10000
                ? tr("{count}万次观看", { count: (item.viewCount / 10000).toFixed(1) })
                : tr("{count} 次观看", { count: item.viewCount })}
            </Text>
          ) : null}
          <Text style={metaTextStyle}>{relativeTime(item.published)}</Text>
        </View>
      </AppPressable>
    );
  }

  return (
    <AppPressable
      onPress={handlePress}
      onLongPress={handleLongPress}
      onPressOut={handlePressOut}
      delayLongPress={180}
      feedback="ripple"
      radius={bleed > 0 ? 0 : RADIUS.control}
      accessibilityLabel={primaryTitle}
      style={{
        flexDirection: 'row',
        gap: 15,
        paddingVertical: 9,
        ...(bleed > 0
          ? { marginHorizontal: -bleed, paddingHorizontal: bleed }
          : null),
      }}
    >
      <View
        style={{
          width: thumbWidth,
          aspectRatio: 16 / 9,
          borderRadius: 12,
          ...CONTINUOUS_CORNER,
          overflow: 'hidden',
          backgroundColor: theme.colors.surfaceAlt,
        }}
      >
        {thumbnailUri && !thumbnailFailed ? (
          <Image
            source={{ uri: thumbnailUri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={THUMBNAIL_TRANSITION}
            cachePolicy="memory-disk"
            onError={handleThumbnailError}
          />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="play-circle-outline" size={30} color={theme.colors.textTertiary} />
          </View>
        )}
      </View>

      <View style={{ flex: 1, minWidth: 0, marginTop: -2.5 }}>
        <Text style={titleStyle} numberOfLines={2}>
          {primaryTitle}
        </Text>
        {secondaryTitle ? (
          <Text style={[secondaryStyle, { color: theme.colors.textTertiary }]} numberOfLines={2}>
            {secondaryTitle}
          </Text>
        ) : null}
        {item.channelTitle ? (
          <Text style={channelStyle} numberOfLines={1}>
            {item.channelTitle}
          </Text>
        ) : null}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            marginTop: 3,
          }}
        >
          {item.duration ? (
            <Text style={metaTextStyle}>{formatTime(item.duration)}</Text>
          ) : null}
          <Text style={metaTextStyle}>{relativeTime(item.published)}</Text>
        </View>
      </View>
      {accessory ? <View style={{ alignSelf: 'center' }}>{accessory}</View> : null}
    </AppPressable>
  );
}

/**
 * 卡片本身 memo：父级重渲染（滚动、页签切换、无关 store 变化）不带着它一起重算。
 * 前提是调用方传稳定的 `item` 引用——不要再用 `{ ...item }` 展开新建对象。
 */
export const VideoCard = memo(VideoCardBase);

const styles = StyleSheet.create({
  duration: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    backgroundColor: 'rgba(0,0,0,0.74)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: RADIUS.badge,
    ...CONTINUOUS_CORNER,
  },
  durationText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '700' },
});
