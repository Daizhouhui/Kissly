import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { buildPlayerHref, parseWatchDeepLink } from '@/src/app/deeplink/parseWatchDeepLink';
import { asHref, ROUTES } from '@/src/app/nav/routes';
import { LoadingState } from '@/src/ui/components/index';
import { useTheme } from '@/src/ui/theme/useTheme';

export default function WatchRedirectScreen() {
  const params = useLocalSearchParams<{
    v?: string;
    videoId?: string;
    title?: string;
    startAt?: string;
  }>();
  const router = useRouter();
  const theme = useTheme();
  const target = parseWatchDeepLink(params);
  const videoId = target?.videoId ?? '';
  const title = target?.title ?? '';
  const startAt = target?.startAt ?? '';

  useEffect(() => {
    if (!videoId) {
      router.replace(asHref(ROUTES.feed));
      return;
    }
    router.replace(
      asHref(
        buildPlayerHref({ videoId, title: title || undefined, startAt: startAt || undefined }),
      ),
    );
  }, [router, videoId, title, startAt]);

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      <LoadingState />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
