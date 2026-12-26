/**
 * Fallback adapter for youtube-data (plan §2, gap G10).
 *
 * The youtube-data barrel exports the new Innertube/RSS sources, but the
 * login-probe script and channel search helpers still live in the legacy
 * files that were not re-exported. This adapter is the single import point
 * for the app-shell; reported as a facade gap to the Captain.
 */
export {
  ANDROID_UA,
  IOS_UA,
  LOGIN_URL,
  LOGIN_EARLY,
  CHANNEL_BRIDGE,
} from '@/src/core/youtube/loginProbeScript';
export {
  searchChannels,
  searchChannelsPage,
  type ChannelSearchResult,
  type ChannelSearchPage,
} from '@/src/core/youtube/search';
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
