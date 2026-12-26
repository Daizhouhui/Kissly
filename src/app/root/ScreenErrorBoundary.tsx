import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ErrorBoundary } from '@/src/ui/error-boundary/ErrorBoundary';
import { AppButton } from '@/src/ui/components/AppButton';
import { useI18n } from '@/src/app/i18n/useI18n';
import { useTheme } from '@/src/ui/theme/useTheme';
import { logger } from '@/src/app/runtime/services';

function ScreenFallback({ reset }: { reset: () => void }) {
  const theme = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  return (
    <View style={[styles.wrap, { backgroundColor: theme.colors.background }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.text }]}>
        {t('errors.screenTitle')}
      </Text>
      <Text style={[styles.body, { color: theme.colors.textSecondary }]}>
        {t('errors.screenBody')}
      </Text>
      <View style={styles.actions}>
        <AppButton label={t('common.retry')} onPress={reset} compact />
        <AppButton
          label={t('common.back')}
          tone="secondary"
          compact
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/');
          }}
        />
      </View>
    </View>
  );
}

export function ScreenErrorBoundary({
  children,
  resetKey,
}: {
  children: ReactNode;
  resetKey?: unknown;
}) {
  return (
    <ErrorBoundary
      resetKey={resetKey}
      onError={(error, info) => {
        logger.error('ui.render', { componentStack: info.componentStack ?? '' }, error);
      }}
      fallback={(_error, reset) => <ScreenFallback reset={reset} />}
    >
      {children}
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  title: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  body: { fontSize: 13.5, lineHeight: 20, textAlign: 'center', marginTop: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
});
