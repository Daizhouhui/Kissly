import { StyleSheet, Text, View } from 'react-native';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { FONT_WEIGHT } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';

export function SectionTitle({ title, right }: { title: string; right?: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text
        accessibilityRole={A11Y_ROLES.header}
        accessibilityLabel={title}
        style={[styles.title, { color: theme.colors.text }]}
      >
        {title}
      </Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 22,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  title: { fontSize: 14.5, fontWeight: FONT_WEIGHT.bold, letterSpacing: 0.1 },
});
