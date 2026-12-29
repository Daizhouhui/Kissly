import { useLocalSearchParams, useRouter } from 'expo-router';

import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import { parsePlayerParams } from '@/src/app/nav/routes';
import { useSetting } from '@/src/app/runtime/services';
import { PlayerScreen, type PlayerRouteParams } from '@/src/player';

type PlayerRouteQuery = {
  videoId?: string;
  startAt?: string;
  title?: string;
  author?: string;
};

function PlayerRouteContent() {
  const router = useRouter();
  const params = useLocalSearchParams<PlayerRouteQuery>();
  const themePreference = useSetting('theme');
  const routeParams: PlayerRouteParams = parsePlayerParams(params) ?? { videoId: '' };
  return (
    <PlayerScreen
      routeParams={routeParams}
      themePreference={themePreference}
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/');
      }}
    />
  );
}

export default function PlayerRoute() {
  return (
    <ScreenErrorBoundary>
      <PlayerRouteContent />
    </ScreenErrorBoundary>
  );
}
