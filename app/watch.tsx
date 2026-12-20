import { useEffect } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import { parseWatchDeepLinkParams } from '@/src/core/deepLink';

/**
 * Alias route for `kissly://watch?v=<id>`; forwards to the existing player
 * route without duplicating any playback logic.
 */
export default function WatchDeepLinkScreen() {
  const params = useLocalSearchParams<{
    v?: string;
    videoId?: string;
    title?: string;
    startAt?: string;
  }>();
  const router = useRouter();
  const target = parseWatchDeepLinkParams(params);

  useEffect(() => {
    if (!target) {
      router.replace('/' as Href);
      return;
    }
    const query = new URLSearchParams({ videoId: target.videoId });
    if (target.title) query.set('title', target.title);
    if (target.startAt) query.set('startAt', target.startAt);
    router.replace(`/player?${query.toString()}` as Href);
  }, [router, target?.videoId, target?.title, target?.startAt]);

  return null;
}