import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useI18n } from '@/src/app/i18n/useI18n';
import { asHref, ROUTES } from '@/src/app/nav/routes';
import { useTheme } from '@/src/ui/theme/useTheme';
import { EmptyState } from '@/src/ui/components/index';

export default function NotFoundScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      <EmptyState
        icon="compass-outline"
        title={t('notFound.title')}
        body={t('notFound.body')}
        actionLabel={t('notFound.action')}
        onAction={() => router.replace(asHref(ROUTES.feed))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center' },
});
