import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { useI18n } from '@/src/app/i18n/useI18n';
import { FONT_WEIGHT } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';

export function LoadingState({ label }: { label?: string }) {
  const theme = useTheme();
  const { t } = useI18n();
  const text = label ?? t('common.loading');
  return (
    <View
      accessible
      accessibilityLabel={text}
      accessibilityRole={A11Y_ROLES.progressbar}
      accessibilityState={{ busy: true }}
      accessibilityLiveRegion="polite"
      style={styles.wrap}
    >
      <ActivityIndicator color={theme.colors.primary} />
      <Text style={[styles.text, { color: theme.colors.textSecondary }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, gap: 12 },
  text: { fontSize: 13, fontWeight: FONT_WEIGHT.semibold },
});
