import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/src/app/i18n/useI18n';
import { useTheme } from '@/src/ui/theme/useTheme';

export function RootErrorFallback({ reset }: { reset: () => void }) {
  const theme = useTheme();
  const { t } = useI18n();
  const colors = theme.colors;
  return (
    <View
      style={[styles.wrap, { backgroundColor: colors.background }]}
      testID="root-error-fallback"
    >
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {t('errors.renderTitle')}
      </Text>
      <Text selectable style={[styles.body, { color: colors.textSecondary }]}>
        {t('errors.renderBody')}
      </Text>
      <Pressable
        onPress={reset}
        accessibilityRole="button"
        accessibilityLabel={t('common.retry')}
        testID="root-error-retry"
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: colors.primary,
            opacity: pressed ? 0.9 : 1,
            transform: [{ scale: pressed ? 0.97 : 1 }],
          },
        ]}
      >
        <Text style={[styles.buttonText, { color: colors.onPrimary }]}>{t('common.retry')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  title: { fontSize: 22, fontWeight: '800', textAlign: 'center', letterSpacing: -0.3 },
  body: { fontSize: 14.5, lineHeight: 21, textAlign: 'center', marginTop: 10, maxWidth: 340 },
  button: {
    marginTop: 22,
    minHeight: 48,
    paddingHorizontal: 28,
    borderRadius: 13,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 14.5, fontWeight: '800' },
});
