import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/src/ui/theme/useTheme';
import { NavHeader } from './NavHeader';

export type ScreenScaffoldProps = {
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  right?: ReactNode;
  scrollable?: boolean;
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  bottomInset?: boolean;
};

export function ScreenScaffold({
  title,
  subtitle,
  onBack,
  right,
  scrollable = true,
  children,
  contentStyle,
  bottomInset = true,
}: ScreenScaffoldProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const paddingBottom = bottomInset ? Math.max(insets.bottom, 16) + 24 : 0;
  const header = title ? (
    <NavHeader title={title} subtitle={subtitle} onBack={onBack} right={right} />
  ) : null;
  return (
    <View
      style={[styles.root, { backgroundColor: theme.colors.background, paddingTop: insets.top }]}
    >
      {header}
      {scrollable ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.content, { paddingBottom }, contentStyle]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.flex, contentStyle]}>{children}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
});
