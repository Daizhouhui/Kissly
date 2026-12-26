import { createManualClock } from '../../foundation/clock';
import { createMemoryKeyValueStore } from '../../foundation/kv';
import { filterShorts, parseChannelRss } from '../rssParse';
import { createChannelSource, RSS_FEED_TTL_MS } from '../sources';
import { InnertubeClient, type InnertubeClientConfig } from '../client';
import { createFakeHttp, response } from '../../../../test/support/fakeHttp';

function feedXml(
  channelId: string,
  entries: Array<{ id: string; title: string; published: string; shorts?: boolean }>,
): string {
  const items = entries
    .map(
      (entry) => `
  <entry>
    <id>yt:video:${entry.id}</id>
    <yt:videoId>${entry.id}</yt:videoId>
    <yt:channelId>${channelId}</yt:channelId>
    <title>${entry.title}</title>
    <link rel="alternate" href="https://www.youtube.com/${entry.shorts ? 'shorts/' : 'watch?v='}${entry.id}"/>
    <author><name>Channel Author</name></author>
    <published>${entry.published}</published>
    <media:group>
      <media:thumbnail url="https://i.ytimg.com/vi/${entry.id}/hq.jpg" width="480" height="360"/>
    </media:group>
  </entry>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
  <title>Test Channel</title>
  <author><name>Channel Author</name></author>${items}
</feed>`;
}

const clientConfig: InnertubeClientConfig = {
  name: 'ANDROID',
  version: '1',
  key: 'key-a',
  headers: {},
};

function makeChannelSource(
  handler: Parameters<typeof createFakeHttp>[0],
  options: { ttl?: number } = {},
) {
  const clock = createManualClock(0);
  const { http, calls } = createFakeHttp(handler);
  const client = new InnertubeClient({ http, clients: [clientConfig] });
  const kv = createMemoryKeyValueStore();
  const source = createChannelSource({
    client,
    kv,
    clock,
    feedTtlMs: options.ttl ?? RSS_FEED_TTL_MS,
  });
  return { source, calls, clock, kv };
}

describe('parseChannelRss', () => {
  it('parses entries with channel metadata, thumbnails and short flags', () => {
    const xml = feedXml('UC1', [
      { id: 'v1', title: 'First video', published: '2026-01-01T00:00:00Z' },
      { id: 'v2', title: 'A short #shorts', published: '2026-01-02T00:00:00Z' },
      { id: 'v3', title: 'Third', published: 'not-a-date' },
    ]);
    const result = parseChannelRss(xml, 'UC1');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.channel).toEqual({
      channelId: 'UC1',
      title: 'Test Channel',
      author: 'Channel Author',
    });
    expect(result.value.items).toHaveLength(3);
    expect(result.value.items[0]).toMatchObject({
      videoId: 'v1',
      title: 'First video',
      channelId: 'UC1',
      channelTitle: 'Channel Author',
      published: Date.parse('2026-01-01T00:00:00Z'),
      thumbnail: 'https://i.ytimg.com/vi/v1/hq.jpg',
      isShort: false,
    });
    expect(result.value.items[1].isShort).toBe(true);
    expect(Number.isFinite(result.value.items[2].published)).toBe(true);
    expect(filterShorts(result.value.items).map((item) => item.videoId)).toEqual(['v1', 'v3']);
  });

  it('handles a single entry object and missing metadata', () => {
    const xml = `<feed><title>Only</title><entry><yt:videoId>single</yt:videoId><title>One</title></entry></feed>`;
    const result = parseChannelRss(xml, 'UC9');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.items).toHaveLength(1);
    expect(result.value.items[0].videoId).toBe('single');
    expect(result.value.items[0].channelTitle).toBe('Only');
    expect(result.value.items[0].thumbnail).toBe('https://i.ytimg.com/vi/single/hqdefault.jpg');
  });

  it('returns explicit parse errors for empty and non-feed documents', () => {
    const empty = parseChannelRss('   ');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error.code).toBe('empty_rss');
    const notFeed = parseChannelRss('<html><body>nope</body></html>');
    expect(notFeed.ok).toBe(false);
    if (!notFeed.ok) expect(notFeed.error.code).toBe('invalid_rss_feed');
  });
});

describe('createChannelSource', () => {
  it('fetches, parses and filters shorts', async () => {
    const xml = feedXml('UC1', [
      { id: 'v1', title: 'First', published: '2026-01-01T00:00:00Z' },
      { id: 'v2', title: 'Short', published: '2026-01-02T00:00:00Z', shorts: true },
    ]);
    const { source, calls } = makeChannelSource(() => response(200, xml));
    const result = await source.listVideos('UC1');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((item) => item.videoId)).toEqual(['v1']);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('channel_id=UC1');
  });

  it('caches feed results in memory until the TTL expires', async () => {
    const xml = feedXml('UC1', [{ id: 'v1', title: 'First', published: '2026-01-01T00:00:00Z' }]);
    const { source, calls, clock } = makeChannelSource(() => response(200, xml), { ttl: 1000 });
    await source.listVideos('UC1');
    await source.listVideos('UC1');
    expect(calls).toHaveLength(1);
    clock.advance(1001);
    await source.listVideos('UC1');
    expect(calls).toHaveLength(2);
    await source.listVideos('UC1', { force: true });
    expect(calls).toHaveLength(3);
  });

  it('reloads from the key-value cache after the memory cache is cold', async () => {
    const xml = feedXml('UC1', [{ id: 'v1', title: 'First', published: '2026-01-01T00:00:00Z' }]);
    const handler = () => response(200, xml);
    const { source, kv, clock } = makeChannelSource(handler, { ttl: 1000 });
    await source.listVideos('UC1');
    const keys = await kv.keys('yt-feed');
    expect(keys).toHaveLength(1);
    const { http, calls } = createFakeHttp(handler);
    const client = new InnertubeClient({ http, clients: [clientConfig] });
    const reader = createChannelSource({ client, kv, clock, feedTtlMs: 1000 });
    const result = await reader.listVideos('UC1');
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('returns getChannel metadata from the RSS feed', async () => {
    const xml = feedXml('UC1', []);
    const { source } = makeChannelSource(() => response(200, xml));
    const channel = await source.getChannel('UC1');
    expect(channel.ok).toBe(true);
    if (!channel.ok) return;
    expect(channel.value).toEqual({
      channelId: 'UC1',
      title: 'Test Channel',
      author: 'Channel Author',
    });
  });

  it('returns errors for empty ids, bad status and invalid RSS', async () => {
    const empty = makeChannelSource(() => response(200, ''));
    const emptyId = await empty.source.listVideos('  ');
    expect(emptyId.ok).toBe(false);
    if (!emptyId.ok) expect(emptyId.error.code).toBe('invalid_channel_id');

    const failing = makeChannelSource(() => response(503, ''));
    const badStatus = await failing.source.listVideos('UC1');
    expect(badStatus.ok).toBe(false);
    if (!badStatus.ok) expect(badStatus.error.code).toBe('rss_http_status');

    const invalid = makeChannelSource(() => response(200, '<html>no feed</html>'));
    const badFeed = await invalid.source.listVideos('UC1');
    expect(badFeed.ok).toBe(false);
    if (!badFeed.ok) expect(badFeed.error.code).toBe('invalid_rss_feed');
  });

  it('merges feeds across channels with dedupe, newest-first sort and limit', async () => {
    const feeds: Record<string, string> = {
      UC1: feedXml('UC1', [
        { id: 'a', title: 'A', published: '2026-01-01T00:00:00Z' },
        { id: 'shared', title: 'Shared', published: '2026-01-03T00:00:00Z' },
      ]),
      UC2: feedXml('UC2', [
        { id: 'shared', title: 'Shared', published: '2026-01-03T00:00:00Z' },
        { id: 'b', title: 'B', published: '2026-01-02T00:00:00Z' },
      ]),
    };
    const { source } = makeChannelSource(({ url }) => {
      const id = url.includes('UC1') ? 'UC1' : 'UC2';
      return response(200, feeds[id]);
    });
    const merged = await source.listFeed(['UC1', 'UC2']);
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;
    expect(merged.value.map((item) => item.videoId)).toEqual(['shared', 'b', 'a']);
    const limited = await source.listFeed(['UC1', 'UC2'], { limit: 2 });
    expect(limited.ok).toBe(true);
    if (limited.ok) expect(limited.value).toHaveLength(2);
    const none = await source.listFeed([]);
    expect(none.ok).toBe(true);
    if (none.ok) expect(none.value).toEqual([]);
  });

  it('returns the first error when every channel fails', async () => {
    const { source } = makeChannelSource(() => response(503, ''));
    const result = await source.listFeed(['UC1', 'UC2']);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('rss_http_status');
  });
});
