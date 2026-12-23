import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import type { LoadFailureKind } from '../core/networkDiagnose';
import { loadIssueCopy, type LoadIssueSubject } from '../core/loadIssueCopy';
import { tr } from '../core/i18n';
import { CONTINUOUS_CORNER, RADIUS } from '../tokens';
import { AppPressable } from './app-pressable';
import { useAppTheme } from './theme';

/**
 * 网络异常的统一错误态：图标 + 标题（发生了什么）+ 说明（原因与下一步）+ 重试。
 *
 * 三态（offline / blocked / slow）文案来自 `src/core/loadIssueCopy.ts`，与播放器
 * 保持一致；页面只负责在“没有缓存可降级”时渲染它，有内容时不要盖住内容。
 */
export function NetworkErrorState({
  kind,
  subject = 'feed',
  onRetry,
  compact = false,
  icon,
  title,
  message,
}: {
  kind: LoadFailureKind;
  subject?: LoadIssueSubject;
  onRetry: () => void;
  compact?: boolean;
  /** 非网络原因（播放列表失败等）可覆盖图标与两行文案。 */
  icon?: ComponentProps<typeof MaterialCommunityIcons>['name'];
  title?: string;
  message?: string;
}) {
  const theme = useAppTheme();
  const copy = loadIssueCopy(subject, kind);
  const iconName = icon ?? copy.icon;
  const titleText = title ?? copy.title;
  const messageText = message ?? copy.message;

  return (
    <View
      style={[
        styles.wrap,
        { paddingVertical: compact ? 34 : 48, minHeight: compact ? 220 : 280 },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: theme.colors.primarySoft }]}>
        <MaterialCommunityIcons name={iconName} size={30} color={theme.colors.primary} />
      </View>
      <Text style={[styles.title, { color: theme.colors.text }]}>{titleText}</Text>
      <Text
        style={[styles.message, { color: theme.colors.textSecondary }]}
        accessibilityLiveRegion="polite"
      >
        {messageText}
      </Text>
      <AppPressable
        onPress={onRetry}
        feedback="ripple"
        tone="onColor"
        radius={RADIUS.control}
        accessibilityRole="button"
        accessibilityLabel={tr('重试')}
        style={[
          styles.retry,
          { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
        ]}
      >
        <MaterialCommunityIcons name="refresh" size={15} color={theme.colors.onPrimary} />
        <Text style={[styles.retryText, { color: theme.colors.onPrimary }]}>
          {tr('重试')}
        </Text>
      </AppPressable>
    </View>
  );
}

/**
 * 非网络原因（频道不存在、解析改版、服务端报错）的行内提示：一行可读文案 +
 * 文字按钮「重试」，不占满整屏，也不假装成断网。
 */
export function InlineRetryNotice({
  message,
  onRetry,
  style,
}: {
  message: string;
  onRetry: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();
  return (
    <View style={[styles.inlineRow, style]}>
      <Text style={[styles.inlineText, { color: theme.colors.danger }]} numberOfLines={3}>
        {message}
      </Text>
      <AppPressable
        onPress={onRetry}
        feedback="ripple"
        tone="onColor"
        radius={RADIUS.pill}
        accessibilityRole="button"
        accessibilityLabel={tr('重试')}
        hitSlop={6}
        style={{ paddingHorizontal: 10, paddingVertical: 4 }}
      >
        <Text style={{ color: theme.colors.primary, fontSize: 12.5, fontWeight: '700' }}>
          {tr('重试')}
        </Text>
      </AppPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  inlineText: { flex: 1, fontSize: 12, lineHeight: 18 },
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    width: '100%',
    flexGrow: 1,
  },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  message: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 22,
    maxWidth: 300,
  },
  retry: {
    height: 42,
    paddingHorizontal: 22,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  retryText: { fontSize: 13.5, fontWeight: '800' },
});