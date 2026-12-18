import { BROWSER_HEADERS, httpJson } from '../http';

const SEARCH_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';
const SEARCH_URL = `https://www.youtube.com/youtubei/v1/search?key=${SEARCH_KEY}&prettyPrint=false`;
const CHANNEL_FILTER = 'EgIQAg%3D%3D';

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

function textOf(value: any): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value.simpleText === 'string') return value.simpleText;
  if (typeof value.content === 'string') return value.content;
  if (Array.isArray(value.runs)) {
    return value.runs.map((run: any) => run?.text ?? '').join('');
  }
  return '';
}

function avatarOf(value: any): string {
  const thumbnails = value?.thumbnail?.thumbnails;
  if (!Array.isArray(thumbnails) || !thumbnails.length) return '';
  const url = String(thumbnails[thumbnails.length - 1]?.url ?? '');
  if (!url) return '';
  return url.startsWith('//') ? `https:${url}` : url;
}

function handleOf(node: any): string {
  const canonical =
    node?.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl ??
    node?.navigationEndpoint?.commandMetadata?.webCommandMetadata?.url ??
    node?.subscriberCountText?.runs?.[0]?.navigationEndpoint?.browseEndpoint
      ?.canonicalBaseUrl ??
    '';
  if (typeof canonical !== 'string') return '';
  const clean = canonical.startsWith('/') ? canonical.slice(1) : canonical;
  return clean.startsWith('@') ? clean : '';
}

function isVerifiedChannel(node: any): boolean {
  const badges = node?.ownerBadges;
  if (!Array.isArray(badges)) return false;
  return badges.some((badge: any) => {
    const renderer = badge?.metadataBadgeRenderer;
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
  const suffixText = text.slice((numberMatch.index ?? 0) + numberMatch[0].length).trim().toLowerCase();
  let multiplier = 1;
  if (/^(millones|millions|million|millionen|mio\.?|m de|m\b)/.test(suffixText)) multiplier = 1_000_000;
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

export function sortChannelsBySubscribers(
  channels: ChannelSearchResult[]
): ChannelSearchResult[] {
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

function parseChannel(node: any): ChannelSearchResult | null {
  const channelId = String(node?.channelId ?? '');
  if (!channelId.startsWith('UC')) return null;
  const title = textOf(node.title) || textOf(node.channelTitle);
  if (!title) return null;

  // YouTube 的频道搜索结果里这两个字段有时语义互换：
  // subscriberCountText 放 @handle，videoCountText 放 "107K subscribers"。
  // 按文本内容识别，避免把 handle 当成订阅数。
  let handle = handleOf(node) || undefined;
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
  classifyCountText(textOf(node.subscriberCountText), 'subscriber');
  classifyCountText(textOf(node.videoCountText), 'video');

  return {
    channelId,
    title,
    handle,
    avatar: avatarOf(node) || undefined,
    subscriberCount,
    subscriberCountValue: parseSubscriberCount(subscriberCount),
    videoCount,
    description: textOf(node.descriptionSnippet) || undefined,
    verified: isVerifiedChannel(node),
  };
}

function walkChannels(node: any, output: Map<string, ChannelSearchResult>) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) walkChannels(item, output);
    return;
  }
  const renderer = node.channelRenderer ?? node.gridChannelRenderer;
  if (renderer) {
    const parsed = parseChannel(renderer);
    if (parsed && !output.has(parsed.channelId)) output.set(parsed.channelId, parsed);
  }
  for (const key of Object.keys(node)) {
    if (key === 'channelRenderer' || key === 'gridChannelRenderer') continue;
    walkChannels(node[key], output);
  }
}

function collectContinuationTokens(
  node: any,
  tokens: string[],
  genericTokens?: string[]
) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectContinuationTokens(item, tokens, genericTokens);
    return;
  }
  const renderer = node.continuationItemRenderer;
  if (renderer) {
    const token =
      renderer?.continuationEndpoint?.continuationCommand?.token ??
      renderer?.continuationCommand?.token ??
      renderer?.button?.buttonRenderer?.command?.continuationCommand?.token;
    if (typeof token === 'string' && token) tokens.push(token);
  }
  if (genericTokens) {
    const generic = node.continuationCommand?.token;
    if (typeof generic === 'string' && generic) genericTokens.push(generic);
  }
  for (const key of Object.keys(node)) {
    if (key === 'continuationItemRenderer') continue;
    collectContinuationTokens(node[key], tokens, genericTokens);
  }
}

export type ChannelSearchPage = {
  channels: ChannelSearchResult[];
  continuation?: string;
};

function searchContext(hl = 'en', gl = 'US') {
  return {
    client: {
      clientName: 'WEB',
      clientVersion: '2.20260101.00.00',
      hl,
      gl,
    },
  };
}

export async function searchChannelsPage(
  query?: string,
  continuation?: string,
  options?: { timeoutMs?: number; hl?: string; gl?: string }
): Promise<ChannelSearchPage> {
  const trimmed = query?.trim() ?? '';
  if (!trimmed && !continuation) return { channels: [] };
  const context = searchContext(options?.hl, options?.gl);
  const body = continuation
    ? { context, continuation }
    : {
        context,
        query: trimmed,
        params: CHANNEL_FILTER,
      };
  const data = await httpJson(SEARCH_URL, {
    method: 'POST',
    timeoutMs: options?.timeoutMs ?? 20000,
    headers: {
      ...BROWSER_HEADERS,
      'Content-Type': 'application/json',
      Origin: 'https://www.youtube.com',
      Referer: 'https://www.youtube.com/',
    },
    body,
  });
  const output = new Map<string, ChannelSearchResult>();
  walkChannels(data, output);
  const specificTokens: string[] = [];
  const genericTokens: string[] = [];
  collectContinuationTokens(data, specificTokens, genericTokens);
  const candidates = specificTokens.length ? specificTokens : genericTokens;
  const nextToken = [...candidates].reverse().find((token) => token !== continuation);
  return {
    channels: sortChannelsBySubscribers(Array.from(output.values())),
    continuation: nextToken,
  };
}

export async function searchChannels(
  query: string,
  options?: { timeoutMs?: number; hl?: string; gl?: string }
): Promise<ChannelSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const page = await searchChannelsPage(trimmed, undefined, options);
  return page.channels.slice(0, 24);
}