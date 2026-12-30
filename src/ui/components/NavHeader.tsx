import { StyleSheet, Text, View } from 'react-native';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { useI18n } from '@/src/app/i18n/useI18n';
import { FONT_SIZE, FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { IconButton } from './IconButton';

export type NavHeaderProps = {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
};

export function NavHeader({ title, subtitle, onBack, right }: NavHeaderProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const subtitleText = subtitle?.trim();
  const headerLabel = subtitleText
    ? t('a11y.headerWithSubtitle', { title, subtitle: subtitleText })
    : title;
  return (
    <View style={[styles.row, { paddingHorizontal: onBack ? 8 : 16 }]}>
      {onBack ? (
        <IconButton
          icon="chevron-back"
          label={t('common.back')}
          onPress={onBack}
          color={theme.colors.text}
        />
      ) : null}
      <View style={styles.titles}>
        <Text
          accessibilityRole={A11Y_ROLES.header}
          accessibilityLabel={headerLabel}
          style={[styles.title, { color: theme.colors.text }]}
          numberOfLines={2}
        >
          {title}
        </Text>
        {subtitleText ? (
          <Text
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.subtitle, { color: theme.colors.textSecondary }]}
            numberOfLines={2}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  titles: { flex: 1, paddingHorizontal: 8 },
  title: {
    fontSize: FONT_SIZE.hero,
    fontWeight: FONT_WEIGHT.heavy,
    letterSpacing: -0.6,
    lineHeight: 36,
  },
  subtitle: { ...TYPE_SCALE.rowDescription, marginTop: 2 },
  right: { flexDirection: 'row', alignItems: 'center' },
});
