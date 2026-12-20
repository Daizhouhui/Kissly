/**
 * 清空磁盘缓存后同步丢弃对应的内存缓存与待写盘节流状态。
 * 用动态 import 保持缓存统计等纯模块在 Node 单测里可独立加载。
 */
export async function resetMemoryCaches(): Promise<void> {
  const [translate, channelVideos, rss] = await Promise.all([
    import('./translate'),
    import('./youtube/channelVideos'),
    import('./youtube/rss'),
  ]);
  translate.resetTranslationCacheMemory();
  channelVideos.clearChannelVideoCache();
  rss.clearFeedMemoryCache();
}