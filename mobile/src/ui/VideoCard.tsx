import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRef } from 'react';
import {
  GestureResponderEvent,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { VideoItem } from '../core/types';
import { formatTime, relativeTime } from '../core/utils';
import { useAppStore } from '../core/store';
import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import { AppPressable } from './app-pressable';
import { useAppTheme } from './theme';

export type VideoCardVariant = 'list' | 'grid' | 'large';

// Covers are deliberately flatter than the app's generic control radius.
const VIDEO_THUMBNAIL_RADIUS = 8;
// Layout switches remount the list; a short fade keeps it responsive.
const THUMBNAIL_TRANSITION = 70;

export function VideoCard({
  item,
  onPress,
  onLongPress,
  variant = 'list',
  bleed = 0,
}: {
  item: VideoItem;
  onPress: () => void;
  onLongPress?: (event: GestureResponderEvent) => void;
  variant?: VideoCardVariant;
  /** 列表项所在容器的左右内边距：传入后按压区域向外铺满到屏幕边缘。 */
  bleed?: number;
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
  // 对齐 Trancy 列表项：缩略图占内容宽度约 44.2%（353dp 内容宽 → 156dp）。
  const thumbWidth = Math.min(
    180,
    Math.max(132, Math.round((width - 40) * (429 / 970)))
  );
  const translatedColor = theme.colors.textSecondary;
  const translationOnly = titleMode === 'translation' && !!item.translatedTitle;
  const primaryTitle = translationOnly ? item.translatedTitle! : item.title;
  const secondaryTitle =
    titleMode === 'bilingual' && item.translatedTitle ? item.translatedTitle : undefined;

  const meta = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 7 }}>
      {item.channelAvatar ? (
        <Image
          source={{ uri: item.channelAvatar }}
          style={{ width: 17, height: 17, borderRadius: RADIUS.pill }}
          contentFit="cover"
          transition={120}
        />
      ) : null}
      <Text
        style={{ color: theme.colors.textSecondary, fontSize: 10.5, flexShrink: 1 }}
        numberOfLines={1}
      >
        {item.channelTitle}
      </Text>
      {item.viewCount ? (
        <>
          <Text style={{ color: theme.colors.textTertiary, fontSize: 10 }}>·</Text>
          <Text style={{ color: theme.colors.textTertiary, fontSize: 10 }}>
            {item.viewCount >= 10000
              ? `${(item.viewCount / 10000).toFixed(1)}万次观看`
              : `${item.viewCount} 次观看`}
          </Text>
        </>
      ) : null}
      <Text style={{ color: theme.colors.textTertiary, fontSize: 10 }}>·</Text>
      <Text style={{ color: theme.colors.textTertiary, fontSize: 10 }}>
        {relativeTime(item.published)}
      </Text>
    </View>
  );

  if (variant !== 'list') {
    const large = variant === 'large';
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
          paddingVertical: large ? 10 : 6,
          width: '100%',
        }}
      >
        <View
          style={{
            width: '100%',
            aspectRatio: 16 / 9,
            borderRadius: VIDEO_THUMBNAIL_RADIUS,
            ...CONTINUOUS_CORNER,
            overflow: 'hidden',
            backgroundColor: theme.colors.surfaceAlt,
          }}
        >
          {item.thumbnail ? (
            <Image
              source={{ uri: item.thumbnail }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={THUMBNAIL_TRANSITION}
              cachePolicy="memory-disk"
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
          style={{
            color: theme.colors.text,
            fontSize: large ? 18 : 14.5,
            fontWeight: '800',
            lineHeight: large ? 24 : 19.5,
            letterSpacing: -0.2,
            marginTop: 9,
          }}
          numberOfLines={2}
        >
          {primaryTitle}
        </Text>
        {secondaryTitle ? (
          <Text
            style={{
              color: translatedColor,
              opacity: 0.87,
              fontSize: large ? 14 : 12,
              lineHeight: large ? 20 : 17,
              marginTop: 3,
              fontWeight: '500',
            }}
            numberOfLines={2}
          >
            {secondaryTitle}
          </Text>
        ) : null}
        {meta}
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
        {item.thumbnail ? (
          <Image
            source={{ uri: item.thumbnail }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={THUMBNAIL_TRANSITION}
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="play-circle-outline" size={30} color={theme.colors.textTertiary} />
          </View>
        )}
      </View>

      <View style={{ flex: 1, minWidth: 0, marginTop: -2.5 }}>
        <Text
          style={{
            color: theme.colors.text,
            fontSize: 12.5,
            fontWeight: '600',
            lineHeight: 20.5,
            letterSpacing: -0.1,
          }}
          numberOfLines={2}
        >
          {primaryTitle}
        </Text>
        {secondaryTitle ? (
          <Text
            style={{
              color: theme.colors.textTertiary,
              fontSize: 14,
              lineHeight: 20,
              marginTop: 3,
            }}
            numberOfLines={2}
          >
            {secondaryTitle}
          </Text>
        ) : null}
        {item.channelTitle ? (
          <Text
            style={{
              color: theme.colors.textSecondary,
              fontSize: 11.5,
              fontWeight: '600',
              lineHeight: 16,
              marginTop: 7,
            }}
            numberOfLines={1}
          >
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
            <Text
              style={{
                color: theme.colors.textTertiary,
                opacity: 0.88,
                fontSize: 10.5,
                lineHeight: 15,
              }}
            >
              {formatTime(item.duration)}
            </Text>
          ) : null}
          <Text
            style={{
              color: theme.colors.textTertiary,
              opacity: 0.88,
              fontSize: 10.5,
              lineHeight: 15,
            }}
          >
            {relativeTime(item.published)}
          </Text>
        </View>
      </View>
    </AppPressable>
  );
}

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
