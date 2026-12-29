import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { presentError } from '@/src/app/errors/presentError';
import { useI18n } from '@/src/app/i18n/useI18n';
import { FONT_WEIGHT } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { AppButton } from './AppButton';

export type ErrorStateProps = {
  error: unknown;
  title?: string;
  onRetry?: () => void;
  onSettings?: () => void;
  compact?: boolean;
};

export function ErrorState({
  error,
  title,
  onRetry,
  onSettings,
  compact = false,
}: ErrorStateProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const presented = presentError(error, t);
  if (presented.kind === 'cancelled') return null;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.wrap, compact && styles.compact]}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          styles.iconWrap,
          compact && styles.iconWrapCompact,
          { backgroundColor: theme.colors.dangerSoft },
        ]}
      >
        <Ionicons
          name="alert-circle-outline"
          size={compact ? 22 : 30}
          color={theme.colors.danger}
        />
      </View>
      <Text
        accessibilityRole={A11Y_ROLES.header}
        accessibilityLabel={title ?? t('common.error')}
        style={[styles.title, { color: theme.colors.text }]}
      >
        {title ?? t('common.error')}
      </Text>
      <Text
        accessibilityLabel={presented.message}
        selectable
        style={[styles.message, { color: theme.colors.textSecondary }]}
      >
        {presented.message}
      </Text>
      <View style={styles.actions}>
        {onRetry && presented.retryable ? (
          <AppButton label={t('common.retry')} onPress={onRetry} compact />
        ) : null}
        {onSettings && presented.showSettings ? (
          <AppButton
            label={t('common.openSettings')}
            onPress={onSettings}
            tone="secondary"
            compact
          />
        ) : null}
      </View>
    </View>
  );
}

export function InlineError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const theme = useTheme();
  const { t } = useI18n();
  const presented = presentError(error, t);
  if (presented.kind === 'cancelled') return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.inline,
        { backgroundColor: theme.colors.dangerSoft, borderColor: theme.colors.danger },
      ]}
    >
      <Ionicons
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        name="alert-circle-outline"
        size={16}
        color={theme.colors.danger}
      />
      <Text selectable style={[styles.inlineText, { color: theme.colors.danger }]}>
        {presented.message}
      </Text>
      {onRetry && presented.retryable ? (
        <AppButton label={t('common.retry')} onPress={onRetry} tone="ghost" compact />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 24 },
  compact: { paddingVertical: 16 },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapCompact: { width: 40, height: 40, borderRadius: 20 },
  title: { fontSize: 16, fontWeight: FONT_WEIGHT.heavy, marginTop: 12, textAlign: 'center' },
  message: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 320,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    marginTop: 16,
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  inlineText: { flex: 1, fontSize: 12.5, fontWeight: FONT_WEIGHT.semibold, lineHeight: 17 },
});
