import { Pressable, StyleSheet, Text, View } from 'react-native';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { FONT_SIZE, FONT_WEIGHT, RADIUS } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { pressFeedback } from '@/src/ui/components/pressFeedback';

export type UnderlineTabOption<T extends string> = { value: T; label: string };

export type UnderlineTabsProps<T extends string> = {
  tabs: ReadonlyArray<UnderlineTabOption<T>>;
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
};

/**
 * Trancy 下划线 tab：文字 15/600，激活 accent 字 + 2.5dp 胶囊下划线，非激活灰；
 * 每项触达高度 ≥44dp。收藏页与生词本等分段切换共用。
 */
export function UnderlineTabs<T extends string>({
  tabs,
  value,
  onChange,
  accessibilityLabel,
}: UnderlineTabsProps<T>) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole={A11Y_ROLES.tablist}
      accessibilityLabel={accessibilityLabel}
      style={styles.row}
    >
      {tabs.map((tab) => {
        const selected = tab.value === value;
        return (
          <Pressable
            key={tab.value}
            onPress={() => onChange(tab.value)}
            accessibilityRole={A11Y_ROLES.tab}
            accessibilityLabel={tab.label}
            accessibilityState={{ selected }}
            style={({ pressed }) => [styles.item, pressFeedback(pressed, 0.97)]}
          >
            <View style={styles.stack}>
              <Text
                numberOfLines={2}
                style={[
                  styles.label,
                  { color: selected ? theme.colors.primary : theme.colors.textSecondary },
                ]}
              >
                {tab.label}
              </Text>
              <View
                style={[
                  styles.underline,
                  { backgroundColor: selected ? theme.colors.primary : 'transparent' },
                ]}
              />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 28, minHeight: 44 },
  item: { minHeight: 44, justifyContent: 'center' },
  stack: { alignItems: 'stretch' },
  label: { fontSize: FONT_SIZE.callout, fontWeight: FONT_WEIGHT.semibold },
  underline: { height: 2.5, borderRadius: RADIUS.pill, marginTop: 3 },
});
