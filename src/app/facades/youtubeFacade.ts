/**
 * Fallback adapter for youtube-data (plan §2, gap G10).
 *
 * Channel search and login-probe helpers come from the rewritten youtube-data
 * module; channel/playlist pagination still lives in the legacy helpers that
 * were not re-exported. This adapter is the single import point for the
 * app-shell; reported as a facade gap to the Captain.
 */
import {
  createChannelSearch,
  type ChannelSearchPage,
  type ChannelSearchResult,
} from '@/src/core/youtube';
import { youtubeClient } from '@/src/app/runtime/services';

export {
  ANDROID_UA,
  IOS_UA,
  LOGIN_URL,
  LOGIN_EARLY,
  CHANNEL_BRIDGE,
} from '@/src/core/youtube/loginProbe';
export type { ChannelSearchResult, ChannelSearchPage };
export { resolveChannelInput, resolveChannelById } from '@/src/core/youtube/channel';
export {
  fetchChannelPlaylistsPage,
  fetchPlaylistVideosPage,
  type ChannelPlaylist,
  type ChannelVideoPage,
} from '@/src/core/youtube/channelVideos';
export {
  YOUTUBE_LOGIN_PROBE_URL,
  isAllowedYoutubeProbeUrl,
  upgradeYoutubeAvatarUrl,
  normalizeYoutubeAvatarUrl,
  YOUTUBE_AVATAR_SIZE,
} from './youtubeProbe';

const channelSearch = createChannelSearch({ client: youtubeClient });

export async function searchChannels(
  query: string,
  options?: { hl?: string; gl?: string },
): Promise<ChannelSearchResult[]> {
  const result = await channelSearch.searchChannels(query, options);
  if (!result.ok) throw result.error;
  return result.value;
}

export async function searchChannelsPage(
  query?: string,
  continuation?: string,
  options?: { hl?: string; gl?: string },
): Promise<ChannelSearchPage> {
  const result = await channelSearch.searchChannelsPage(query, continuation, options);
  if (!result.ok) throw result.error;
  return result.value;
}
