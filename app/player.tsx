import { useLocalSearchParams, useRouter } from 'expo-router';

import { parsePlayerParams } from '@/src/app/nav/routes';
import { useSetting } from '@/src/app/runtime/services';
import { PlayerScreen, type PlayerRouteParams } from '@/src/player';

type PlayerRouteQuery = {
  videoId?: string;
  startAt?: string;
  title?: string;
  author?: string;
};

export default function PlayerRoute() {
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
