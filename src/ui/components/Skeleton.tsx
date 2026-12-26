import { StyleSheet, View, type DimensionValue } from 'react-native';
import { useTheme } from '@/src/ui/theme/useTheme';

export function Skeleton({
  width = '100%',
  height = 16,
  radius = 8,
}: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
}) {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width,
        height,
        borderRadius: radius,
        borderCurve: 'continuous',
        backgroundColor: theme.colors.skeleton,
      }}
    />
  );
}

export function SkeletonList({ count = 4 }: { count?: number }) {
  return (
    <View style={styles.list}>
      {Array.from({ length: count }).map((_, index) => (
        <View key={index} style={styles.row}>
          <Skeleton width={112} height={64} radius={12} />
          <View style={styles.lines}>
            <Skeleton width="92%" height={14} />
            <Skeleton width="64%" height={12} />
            <Skeleton width="40%" height={11} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 16, paddingVertical: 8 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  lines: { flex: 1, gap: 8 },
});
