import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppPressable } from './app-pressable';
import { useAppTheme } from './theme';
import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


type NoticeIcon = ComponentProps<typeof MaterialCommunityIcons>['name'];

export type LoadTimeoutNoticeProps = {
  /** 仅视频覆盖层使用；字幕样式不带图标，保持简洁。 */
  icon?: NoticeIcon;
  title: string;
  message?: string;
  onRetry: () => void;
  retryLabel?: string;
  /** `video`: 覆盖在视频区域上的黑底提示；`inline`: 字幕区域的简洁文字提示。 */
  variant?: 'video' | 'inline';
};

/**
 * 视频 / 字幕加载超时（或加载失败）时的统一提示：
 * 视频：图标 + 标题 + 说明 + 胶囊重试；
 * 字幕：纯文字标题 + 说明 + 主题色文字“重试”，不带图标。
 */
export function LoadTimeoutNotice({
  icon,
  title,
  message,
  onRetry,
  retryLabel = tr("重试"),
  variant = 'video',
}: LoadTimeoutNoticeProps) {
  const theme = useAppTheme();
  const inline = variant === 'inline';
  return (
    <View style={inline ? styles.inline : styles.video}>
      {!inline && icon ? (
        <View style={styles.iconWrap}>
          <MaterialCommunityIcons name={icon} size={24} color="#FFFFFF" />
        </View>
      ) : null}
      <Text
        style={[
          styles.title,
          inline && styles.titleInline,
          { color: inline ? theme.colors.text : '#FFFFFF' },
        ]}
      >
        {title}
      </Text>
      {message ? (
        <Text
          style={[
            styles.message,
            inline && styles.messageInline,
            { color: inline ? theme.colors.textTertiary : '#A9A4B8' },
          ]}
        >
          {message}
        </Text>
      ) : null}
      {inline ? (
        <AppPressable
          feedback="opacity"
          onPress={onRetry}
          style={styles.retryLink}
          accessibilityRole="button"
          accessibilityLabel={retryLabel}
        >
          <Text style={[styles.retryLinkText, { color: theme.colors.primary }]}>
            {retryLabel}
          </Text>
        </AppPressable>
      ) : (
        <AppPressable
          tone="onColor"
          haptic="light"
          onPress={onRetry}
          style={[styles.retry, { backgroundColor: theme.colors.primary }]}
          accessibilityRole="button"
          accessibilityLabel={retryLabel}
        >
          <Text style={styles.retryText}>{retryLabel}</Text>
        </AppPressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  video: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#050508',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    zIndex: 20,
  },
  inline: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 20,
  },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: 5,
    fontSize: 15.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  titleInline: { marginTop: 0, fontSize: 17, fontWeight: '600' },
  message: {
    marginTop: 5,
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  messageInline: { marginTop: 7, fontSize: 14.5, lineHeight: 20 },
  retry: {
    marginTop: 14,
    minWidth: 84,
    height: 36,
    paddingHorizontal: 26,
    borderRadius: RADIUS.pill,
    ...CONTINUOUS_CORNER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
  retryLink: {
    marginTop: 2,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  retryLinkText: { fontSize: 15.5, fontWeight: '600' },
});