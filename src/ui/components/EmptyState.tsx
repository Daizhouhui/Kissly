import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { TYPE_SCALE } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { AppButton } from './AppButton';

export type EmptyStateProps = {
  icon?: keyof typeof Ionicons.glyphMap;
  /**
   * 可选插画 slot：传入时替代默认 token 插画块（后续接吉祥物 Lottie/位图），
   * 不传则退化为现有 token 拼出的柔光插画，不引入假资产。
   */
  illustration?: ReactNode;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
};

/**
 * 空态（Trancy 形态）：柔光插画 + 16/600 标题 + 14 灰说明，不铺卡片。
 * 默认插画由主题 token 拼出（淡紫柔光底 + 圆角图标块 + 两颗点缀），
 * 不依赖位图资源，明暗与主题色自动适配；提供 illustration 时优先渲染外部插画。
 */
export function EmptyState({
  icon = 'file-tray-outline',
  illustration,
  title,
  body,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  const theme = useTheme();
  return (
    <View style={styles.wrap}>
      {illustration !== undefined && illustration !== null ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.customIllustration}
        >
          {illustration}
        </View>
      ) : (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.illustration}
        >
          <View style={[styles.blob, { backgroundColor: theme.colors.accentLearningSoft }]} />
          <View
            style={[
              styles.tile,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <Ionicons name={icon} size={34} color={theme.colors.accentLearning} />
          </View>
          <View style={[styles.dotLarge, { backgroundColor: theme.colors.accentLearning }]} />
          <View style={[styles.dotSmall, { backgroundColor: theme.colors.primary }]} />
        </View>
      )}
      <Text
        accessibilityRole={A11Y_ROLES.header}
        accessibilityLabel={title}
        style={[styles.title, { color: theme.colors.text }]}
      >
        {title}
      </Text>
      {body ? (
        <Text
          accessibilityLabel={body}
          style={[styles.body, { color: theme.colors.textSecondary }]}
        >
          {body}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <AppButton label={actionLabel} onPress={onAction} style={styles.action} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24 },
  illustration: { width: 132, height: 120, alignItems: 'center', justifyContent: 'center' },
  customIllustration: { alignItems: 'center', justifyContent: 'center' },
  blob: { position: 'absolute', width: 112, height: 112, borderRadius: 56 },
  tile: {
    width: 72,
    height: 72,
    borderRadius: 22,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotLarge: { position: 'absolute', top: 6, right: 10, width: 14, height: 14, borderRadius: 7 },
  dotSmall: { position: 'absolute', bottom: 10, left: 8, width: 9, height: 9, borderRadius: 5 },
  title: { ...TYPE_SCALE.emptyTitle, textAlign: 'center', marginTop: 8 },
  body: {
    ...TYPE_SCALE.emptyBody,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 320,
  },
  action: { marginTop: 20 },
});
