import { AppError, err, ok, type Result } from '../foundation/result';
import { BROWSER_HEADERS, DEFAULT_INNERTUBE_CLIENTS, type InnertubeClient } from './client';
import { firstString, isRecord } from './guards';

const CHANNEL_FILTER = 'EgIQAg%3D%3D';

export const CHANNEL_SEARCH_LIMIT = 24;
export const CHANNEL_SEARCH_TIMEOUT_MS = 20000;

export type ChannelSearchResult = {
  channelId: string;
  title: string;
  handle?: string;
  avatar?: string;
  subscriberCount?: string;
  subscriberCountValue?: number;
  videoCount?: string;
  description?: string;
  verified?: boolean;
};

export type ChannelSearchPage = {
  channels: ChannelSearchResult[];
  continuation?: string;
};

export type ChannelSearchOptions = {
  timeoutMs?: number;
  hl?: string;
  gl?: string;
};

export type ChannelSearchDeps = {
  client: InnertubeClient;
  limit?: number;
  /** Optional override; defaults to the client's WEB config key. */
  searchKey?: string;
};

export type ChannelSearch = {
  searchChannels(
    query: string,
    options?: ChannelSearchOptions,
  ): Promise<Result<ChannelSearchResult[], AppError>>;
  searchChannelsPage(
    query?: string,
    continuation?: string,
    options?: ChannelSearchOptions,
  ): Promise<Result<ChannelSearchPage, AppError>>;
};

function recordOf(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function arrayOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function textOf(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  const record = recordOf(value);
  if (!record) return '';
  if (typeof record.simpleText === 'string') return record.simpleText;
  if (typeof record.content === 'string') return record.content;
  if (Array.isArray(record.runs)) {
    return record.runs.map((run) => stringOf(recordOf(run)?.text)).join('');
  }
  return '';
}

function avatarOf(value: unknown): string {
  const record = recordOf(value);
  const thumbnail = recordOf(record?.thumbnail);
  const thumbnails = arrayOf(thumbnail?.thumbnails);
  if (!thumbnails.length) return '';
  const last = recordOf(thumbnails[thumbnails.length - 1]);
  const url = stringOf(last?.url);
  if (!url) return '';
  return url.startsWith('//') ? `https:${url}` : url;
}

function handleOf(node: Record<string, unknown>): string {
  const navigation = recordOf(node.navigationEndpoint);
  const browse = recordOf(navigation?.browseEndpoint);
  const commandMetadata = recordOf(navigation?.commandMetadata);
  const web = recordOf(commandMetadata?.webCommandMetadata);
  const subscriberText = recordOf(node.subscriberCountText);
  const runs = arrayOf(subscriberText?.runs);
  const firstRun = recordOf(runs[0]);
  const runBrowse = recordOf(recordOf(firstRun?.navigationEndpoint)?.browseEndpoint);
  const canonical = firstString(browse?.canonicalBaseUrl, web?.url, runBrowse?.canonicalBaseUrl);
  if (!canonical) return '';
  const clean = canonical.startsWith('/') ? canonical.slice(1) : canonical;
  return clean.startsWith('@') ? clean : '';
}

function isVerifiedChannel(node: Record<string, unknown>): boolean {
  const badges = arrayOf(node.ownerBadges);
  return badges.some((badge) => {
    const renderer = recordOf(recordOf(badge)?.metadataBadgeRenderer);
    if (!renderer) return false;
    const style = String(renderer.style ?? '');
    const tooltip = textOf(renderer.tooltip).toLowerCase();
    return /VERIFIED/i.test(style) || tooltip.includes('verified');
  });
}

/** 把 YouTube 返回的 "1.2M subscribers" / "14,3 M de suscriptores" / "950 mil" / "1.2万" 转成可比较的数值。 */
export function parseSubscriberCount(value?: string): number {
  if (!value) return 0;
  const text = String(value).trim();
  const numberMatch = text.match(/\d+(?:[.,\s]\d+)*/);
  if (!numberMatch) return 0;
  let raw = numberMatch[0].replace(/\s+/g, '');
  const lastComma = raw.lastIndexOf(',');
  const lastDot = raw.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    raw =
      lastComma > lastDot
        ? `${raw.slice(0, lastComma).replace(/[.,]/g, '')}.${raw.slice(lastComma + 1)}`
        : raw.replace(/,/g, '');
  } else if (lastComma >= 0) {
    const commaParts = raw.split(',');
    if (commaParts.length > 2) {
      if (commaParts.every((part, index) => index === 0 || part.length === 3)) {
        raw = commaParts.join('');
      } else {
        raw = `${commaParts.slice(0, -1).join('')}.${commaParts[commaParts.length - 1]}`;
      }
    } else {
      const decimalDigits = raw.length - lastComma - 1;
      const onlyOneComma = raw.indexOf(',') === lastComma;
      raw = decimalDigits === 3 && onlyOneComma ? raw.replace(',', '') : raw.replace(',', '.');
    }
  }
  const amount = Number.parseFloat(raw);
  if (!Number.isFinite(amount)) return 0;
  const suffixText = text
    .slice((numberMatch.index ?? 0) + numberMatch[0].length)
    .trim()
    .toLowerCase();
  let multiplier = 1;
  if (/^(millones|millions|million|millionen|mio\.?|m de|m\b)/.test(suffixText))
    multiplier = 1_000_000;
  else if (/^(mille|mil\b|mil\s|tsd\.?|k\b)/.test(suffixText)) multiplier = 1_000;
  else if (/^milliarden/.test(suffixText)) multiplier = 1_000_000_000;
  else if (/^m/.test(suffixText)) multiplier = 1_000_000;
  else if (/^b/.test(suffixText)) multiplier = 1_000_000_000;
  else if (/^k/.test(suffixText)) multiplier = 1_000;
  else if (/^万|^萬/.test(suffixText)) multiplier = 10_000;
  else if (/^亿|^億/.test(suffixText)) multiplier = 100_000_000;
  else if (/^억/.test(suffixText)) multiplier = 100_000_000;
  else if (/^만/.test(suffixText)) multiplier = 10_000;
  else if (/^천/.test(suffixText)) multiplier = 1_000;
  else if (/^千/.test(suffixText)) multiplier = 1_000;
  return Math.round(amount * multiplier);
}

export function sortChannelsBySubscribers(channels: ChannelSearchResult[]): ChannelSearchResult[] {
  return [...channels].sort((a, b) => {
    const aCount = a.subscriberCountValue ?? parseSubscriberCount(a.subscriberCount);
    const bCount = b.subscriberCountValue ?? parseSubscriberCount(b.subscriberCount);
    if (bCount !== aCount) return bCount - aCount;
    const aHasVideo = a.videoCount ? 1 : 0;
    const bHasVideo = b.videoCount ? 1 : 0;
    if (bHasVideo !== aHasVideo) return bHasVideo - aHasVideo;
    return a.title.localeCompare(b.title);
  });
}

function parseChannel(node: unknown): ChannelSearchResult | null {
  const record = recordOf(node);
  if (!record) return null;
  const channelId = stringOf(record.channelId);
  if (!channelId.startsWith('UC')) return null;
  const title = textOf(record.title) || textOf(record.channelTitle);
  if (!title) return null;

  // YouTube 的频道搜索结果里这两个字段有时语义互换：
  // subscriberCountText 放 @handle，videoCountText 放 "107K subscribers"。
  // 按文本内容识别，避免把 handle 当成订阅数。
  let handle = handleOf(record) || undefined;
  let subscriberCount: string | undefined;
  let videoCount: string | undefined;
  const classifyCountText = (raw: string, source: 'subscriber' | 'video') => {
    const text = raw.trim();
    if (!text) return;
    if (text.startsWith('@')) {
      if (!handle) handle = text;
      return;
    }
    if (/subscriber|suscriptor|abonn|登録者|チャンネル登録|구독자|订阅|訂閱/i.test(text)) {
      subscriberCount = text;
      return;
    }
    if (/video|vídeo|vidéo|動画|동영상|影片|视频/i.test(text)) {
      videoCount = text;
      return;
    }
    if (source === 'subscriber') subscriberCount = text;
    else videoCount = text;
  };
  classifyCountText(textOf(record.subscriberCountText), 'subscriber');
  classifyCountText(textOf(record.videoCountText), 'video');

  return {
    channelId,
    title,
    handle,
    avatar: avatarOf(record) || undefined,
    subscriberCount,
    subscriberCountValue: parseSubscriberCount(subscriberCount),
    videoCount,
    description: textOf(record.descriptionSnippet) || undefined,
    verified: isVerifiedChannel(record),
  };
}

function walkChannels(node: unknown, output: Map<string, ChannelSearchResult>, depth = 0): void {
  if (!node || typeof node !== 'object' || depth > 40) return;
  if (Array.isArray(node)) {
    for (const item of node) walkChannels(item, output, depth + 1);
    return;
  }
  const record = node as Record<string, unknown>;
  const renderer = record.channelRenderer ?? record.gridChannelRenderer;
  if (renderer) {
    const parsed = parseChannel(renderer);
    if (parsed && !output.has(parsed.channelId)) output.set(parsed.channelId, parsed);
  }
  for (const key of Object.keys(record)) {
    if (key === 'channelRenderer' || key === 'gridChannelRenderer') continue;
    walkChannels(record[key], output, depth + 1);
  }
}

function collectContinuationTokens(
  node: unknown,
  tokens: string[],
  genericTokens: string[],
  depth = 0,
): void {
  if (!node || typeof node !== 'object' || depth > 40) return;
  if (Array.isArray(node)) {
    for (const item of node) collectContinuationTokens(item, tokens, genericTokens, depth + 1);
    return;
  }
  const record = node as Record<string, unknown>;
  const renderer = recordOf(record.continuationItemRenderer);
  if (renderer) {
    const endpoint = recordOf(renderer.continuationEndpoint);
    const command = recordOf(endpoint?.continuationCommand);
    const direct = recordOf(renderer.continuationCommand);
    const button = recordOf(recordOf(renderer.button)?.buttonRenderer);
    const buttonCommand = recordOf(recordOf(button?.command)?.continuationCommand);
    const token = firstString(command?.token, direct?.token, buttonCommand?.token);
    if (token) tokens.push(token);
  }
  const generic = recordOf(record.continuationCommand);
  const genericToken = stringOf(generic?.token);
  if (genericToken) genericTokens.push(genericToken);
  for (const key of Object.keys(record)) {
    if (key === 'continuationItemRenderer') continue;
    collectContinuationTokens(record[key], tokens, genericTokens, depth + 1);
  }
}

export function parseChannelSearchPage(
  data: unknown,
  previousContinuation?: string,
): ChannelSearchPage {
  const output = new Map<string, ChannelSearchResult>();
  walkChannels(data, output);
  const specificTokens: string[] = [];
  const genericTokens: string[] = [];
  collectContinuationTokens(data, specificTokens, genericTokens);
  const candidates = specificTokens.length ? specificTokens : genericTokens;
  const nextToken = [...candidates].reverse().find((token) => token !== previousContinuation);
  return {
    channels: sortChannelsBySubscribers(Array.from(output.values())),
    continuation: nextToken,
  };
}

function searchContext(hl = 'en', gl = 'US'): Record<string, unknown> {
  return {
    client: {
      clientName: 'WEB',
      clientVersion: '2.20260101.00.00',
      hl,
      gl,
    },
  };
}

function resolveSearchKey(deps: ChannelSearchDeps): string {
  if (deps.searchKey !== undefined) return deps.searchKey;
  const fromClient = deps.client.clientConfig('WEB')?.key;
  if (fromClient) return fromClient;
  return DEFAULT_INNERTUBE_CLIENTS.find((client) => client.name === 'WEB')?.key ?? '';
}

export function createChannelSearch(deps: ChannelSearchDeps): ChannelSearch {
  const limit = deps.limit ?? CHANNEL_SEARCH_LIMIT;

  const searchChannelsPage = async (
    query?: string,
    continuation?: string,
    options?: ChannelSearchOptions,
  ): Promise<Result<ChannelSearchPage, AppError>> => {
    const trimmed = query?.trim() ?? '';
    if (!trimmed && !continuation) return ok({ channels: [] });
    const searchKey = resolveSearchKey(deps);
    if (!searchKey) {
      return err(
        AppError.auth('YouTube search API key is missing', { code: 'MISSING_SEARCH_KEY' }),
      );
    }
    const searchUrl = `https://www.youtube.com/youtubei/v1/search?key=${searchKey}&prettyPrint=false`;
    const context = searchContext(options?.hl, options?.gl);
    const body = continuation
      ? { context, continuation }
      : { context, query: trimmed, params: CHANNEL_FILTER };
    const response = await deps.client.fetchText(searchUrl, {
      method: 'POST',
      timeoutMs: options?.timeoutMs ?? CHANNEL_SEARCH_TIMEOUT_MS,
      headers: {
        ...BROWSER_HEADERS,
        'Content-Type': 'application/json',
        Origin: 'https://www.youtube.com',
        Referer: 'https://www.youtube.com/',
      },
      body,
    });
    if (!response.ok) return response;
    if (response.value.status !== 200) {
      return err(
        AppError.network('channel search request failed', {
          code: 'channel_search_http_status',
          details: { status: response.value.status },
        }),
      );
    }
    let payload: unknown;
    try {
      payload = JSON.parse(response.value.text);
    } catch (cause) {
      return err(
        AppError.parse('channel search response is not valid JSON', {
          code: 'invalid_channel_search_json',
          cause,
        }),
      );
    }
    return ok(parseChannelSearchPage(payload, continuation));
  };

  const searchChannels = async (
    query: string,
    options?: ChannelSearchOptions,
  ): Promise<Result<ChannelSearchResult[], AppError>> => {
    const trimmed = String(query ?? '').trim();
    if (!trimmed) return ok([]);
    const page = await searchChannelsPage(trimmed, undefined, options);
    if (!page.ok) return page;
    return ok(page.value.channels.slice(0, limit));
  };

  return { searchChannels, searchChannelsPage };
}
