import { useLocalSearchParams, useRouter } from 'expo-router';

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
  const routeParams: PlayerRouteParams = {
    videoId: String(params.videoId ?? ''),
    startAt: params.startAt,
    title: params.title,
    author: params.author,
  };
  return (
    <PlayerScreen
      routeParams={routeParams}
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/');
      }}
    />
  );
}
