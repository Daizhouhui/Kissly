import { XMLParser } from 'fast-xml-parser';
import { AppError, err, ok, type Result } from '../foundation/result';
import type { ChannelSummary, VideoSummary } from './types';
import { asRecord, asString, firstString, isRecord } from './guards';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  parseTagValue: false,
});

export type ParsedChannelRss = {
  channel: ChannelSummary;
  items: VideoSummary[];
};

function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  const record = asRecord(value);
  if (!record) return '';
  return firstString(record['#text'], record.__text);
}

function asArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function thumbnailOf(entry: Record<string, unknown>, videoId: string): string {
  const group = asRecord(entry['media:group']);
  for (const thumb of asArray<unknown>(group?.['media:thumbnail'])) {
    const url = asRecord(thumb)?.['@_url'];
    if (typeof url === 'string' && url) return url;
  }
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

function linkOf(entry: Record<string, unknown>): string {
  for (const link of asArray<unknown>(entry.link)) {
    const href = asRecord(link)?.['@_href'];
    if (typeof href === 'string' && href) return href;
  }
  return '';
}

function isShortEntry(link: string, title: string): boolean {
  if (link.includes('/shorts/')) return true;
  return /#shorts?\b/i.test(title);
}

export function filterShorts(items: VideoSummary[]): VideoSummary[] {
  return items.filter((item) => !item.isShort);
}

/**
 * Parse a YouTube Atom feed (`feeds/videos.xml`). Returns an explicit parse
 * error when the document is not a feed, so callers can surface a real error
 * state instead of an empty list.
 */
export function parseChannelRss(
  xml: string,
  fallbackChannelId = '',
): Result<ParsedChannelRss, AppError> {
  if (typeof xml !== 'string' || !xml.trim()) {
    return err(AppError.parse('channel RSS document is empty', { code: 'empty_rss' }));
  }
  let parsed: unknown;
  try {
    parsed = parser.parse(xml);
  } catch (cause) {
    return err(
      AppError.parse('channel RSS document is not valid XML', {
        code: 'invalid_rss_xml',
        cause,
      }),
    );
  }
  const feed = asRecord(asRecord(parsed)?.feed);
  if (!feed) {
    return err(
      AppError.parse('channel RSS document has no feed element', {
        code: 'invalid_rss_feed',
      }),
    );
  }
  const feedTitle = textOf(feed.title);
  const author = textOf(asRecord(feed.author)?.name) || feedTitle || fallbackChannelId;
  const channelId =
    fallbackChannelId ||
    firstString(asRecord(feed['yt:channelId'])?.value, textOf(feed['yt:channelId']));
  const items: VideoSummary[] = [];
  for (const rawEntry of asArray<unknown>(feed.entry)) {
    if (!isRecord(rawEntry)) continue;
    const videoId = textOf(rawEntry['yt:videoId']);
    if (!videoId) continue;
    const publishedRaw = textOf(rawEntry.published) || textOf(rawEntry.updated);
    const published = publishedRaw ? Date.parse(publishedRaw) : Date.now();
    const link = linkOf(rawEntry);
    const title = textOf(rawEntry.title) || 'Untitled';
    items.push({
      videoId,
      title,
      channelId: textOf(rawEntry['yt:channelId']) || channelId || fallbackChannelId,
      channelTitle: author || 'Unknown',
      published: Number.isFinite(published) ? published : Date.now(),
      thumbnail: thumbnailOf(rawEntry, videoId),
      isShort: isShortEntry(link, title),
    });
  }
  return ok({
    channel: { channelId: channelId || fallbackChannelId, title: feedTitle, author },
    items,
  });
}

export function asFeedText(element: unknown): string {
  return asString(textOf(element));
}
