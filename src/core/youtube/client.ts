import { AppError, err, ok, toAppError, type Result } from '../foundation/result';
import { systemClock, type Clock } from '../foundation/clock';
import { COMMON_BROWSER_HEADERS, type HttpClient, type HttpResponse } from '../foundation/http';
import type { VideoMeta } from './types';
import {
  extractInitialPlayerResponse,
  innertubeErrorFromPayload,
  parsePlayerResponse,
} from './parsers/player';
import { RequestBudget, utf8ByteLength } from './budget';
import { asFiniteNumber, asString, isRecord } from './guards';

const WEB_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';
const ANDROID_KEY = 'AIzaSyA8eiZmM1FaDVjRy-df2KTyQ_vz_yYM39w';

export type InnertubeClientConfig = {
  name: 'ANDROID' | 'IOS' | 'WEB' | string;
  version: string;
  key: string;
  headers: Record<string, string>;
  extra?: Record<string, unknown>;
};

export const DEFAULT_INNERTUBE_CLIENTS: InnertubeClientConfig[] = [
  {
    name: 'ANDROID',
    version: '21.03.36',
    key: ANDROID_KEY,
    headers: {
      'X-Youtube-Client-Name': '3',
      'X-Youtube-Client-Version': '21.03.36',
      'X-Goog-Api-Format-Version': '2',
      'User-Agent': 'com.google.android.youtube/21.03.36 (Linux; U; Android 14) gzip',
    },
    extra: { androidSdkVersion: 34, osName: 'Android', osVersion: '14' },
  },
  {
    name: 'ANDROID',
    version: '20.10.38',
    key: ANDROID_KEY,
    headers: {
      'X-Youtube-Client-Name': '3',
      'X-Youtube-Client-Version': '20.10.38',
      'X-Goog-Api-Format-Version': '2',
      'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 13) gzip',
    },
    extra: { androidSdkVersion: 33, osName: 'Android', osVersion: '13' },
  },
  {
    name: 'IOS',
    version: '20.03.02',
    key: ANDROID_KEY,
    headers: {
      'X-Youtube-Client-Name': '5',
      'X-Youtube-Client-Version': '20.03.02',
      'X-Goog-Api-Format-Version': '2',
      'User-Agent':
        'com.google.ios.youtube/20.03.02 (iPhone16,2; U; CPU iOS 18_2_1 like Mac OS X;)',
    },
    extra: {
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.2.1.22C161',
    },
  },
  {
    name: 'WEB',
    version: '2.20260101.00.00',
    key: WEB_KEY,
    headers: {
      'X-Youtube-Client-Name': '1',
      'X-Youtube-Client-Version': '2.20260101.00.00',
    },
  },
];

export const BROWSER_HEADERS: Record<string, string> = {
  Accept: 'application/json,text/plain,*/*',
  ...COMMON_BROWSER_HEADERS,
};

export const VIDEO_META_TOTAL_TIMEOUT_MS = 25000;
export const VIDEO_META_CLIENT_TIMEOUT_MS = 10000;
export const CAPTION_REQUEST_TIMEOUT_MS = 8000;
export const WATCH_PAGE_TIMEOUT_MS = 15000;

const PERMANENT_META_ERROR_CODES: ReadonlySet<string> = new Set([
  'login_required',
  'age_check_required',
  'video_unplayable',
  'live_stream_offline',
  'region_blocked',
]);

export type InnertubeClientOptions = {
  http: HttpClient;
  budget?: RequestBudget;
  clock?: Clock;
  clients?: InnertubeClientConfig[];
  totalTimeoutMs?: number;
  clientTimeoutMs?: number;
};

export type FetchTextOptions = {
  method?: string;
  headers?: Record<string, string>;
  body?: string | Uint8Array | Record<string, unknown>;
  timeoutMs: number;
  signal?: AbortSignal;
};

export class InnertubeClient {
  private readonly http: HttpClient;
  readonly budget: RequestBudget;
  private readonly clock: Clock;
  private readonly clients: InnertubeClientConfig[];
  private readonly totalTimeoutMs: number;
  private readonly clientTimeoutMs: number;

  constructor(options: InnertubeClientOptions) {
    this.http = options.http;
    this.budget = options.budget ?? new RequestBudget({ clock: options.clock });
    this.clock = options.clock ?? systemClock;
    this.clients = options.clients ?? DEFAULT_INNERTUBE_CLIENTS;
    this.totalTimeoutMs = Math.max(50, options.totalTimeoutMs ?? VIDEO_META_TOTAL_TIMEOUT_MS);
    this.clientTimeoutMs = Math.max(50, options.clientTimeoutMs ?? VIDEO_META_CLIENT_TIMEOUT_MS);
  }

  clientConfig(name: string): InnertubeClientConfig | undefined {
    return this.clients.find((client) => client.name === name);
  }

  async fetchText(url: string, options: FetchTextOptions): Promise<Result<HttpResponse, AppError>> {
    let release: (() => void) | null = null;
    try {
      release = await this.budget.acquire(options.signal);
      const response = await this.http.request(url, {
        method: options.method ?? 'GET',
        headers: options.headers,
        body: options.body,
        signal: options.signal,
        timeoutMs: options.timeoutMs,
      });
      const bytes = utf8ByteLength(response.text ?? '');
      if (bytes > this.budget.maxResponseBytes) {
        return err(
          AppError.parse('response exceeds the response size budget', {
            code: 'response_too_large',
            details: { bytes, limit: this.budget.maxResponseBytes },
          }),
        );
      }
      this.budget.recordBytes(bytes);
      return ok(response);
    } catch (error) {
      return err(toAppError(error, 'network'));
    } finally {
      release?.();
    }
  }

  private async fetchPlayerWithClient(
    videoId: string,
    client: InnertubeClientConfig,
    timeoutMs: number,
  ): Promise<Result<VideoMeta, AppError>> {
    const url = `https://www.youtube.com/youtubei/v1/player?key=${client.key}&prettyPrint=false`;
    const body = {
      context: {
        client: {
          clientName: client.name,
          clientVersion: client.version,
          hl: 'en',
          gl: 'US',
          ...(client.extra ?? {}),
        },
      },
      videoId,
      contentCheckOk: true,
      racyCheckOk: true,
    };
    const response = await this.fetchText(url, {
      method: 'POST',
      body,
      timeoutMs,
      headers: {
        ...BROWSER_HEADERS,
        ...client.headers,
        'Content-Type': 'application/json',
        Origin: 'https://www.youtube.com',
        Referer: `https://www.youtube.com/watch?v=${videoId}`,
      },
    });
    if (!response.ok) return response;
    if (response.value.status !== 200) {
      return err(
        AppError.network('innertube player request failed', {
          code: 'innertube_http_status',
          details: { status: response.value.status },
        }),
      );
    }
    const text = response.value.text.trim();
    if (!text) {
      return err(
        AppError.parse('innertube player response is empty', {
          code: 'empty_player_response',
        }),
      );
    }
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch (cause) {
      return err(
        AppError.parse('innertube player response is not valid JSON', {
          code: 'invalid_player_json',
          cause,
        }),
      );
    }
    if (isInnertubeErrorPayload(payload)) {
      const innertubeError = innertubeErrorFromPayload(payload);
      if (innertubeError) return err(innertubeError);
    }
    return parsePlayerResponse(payload);
  }

  private async fetchPlayerFromWatchPage(
    videoId: string,
    timeoutMs: number,
  ): Promise<Result<VideoMeta, AppError>> {
    const url = `https://www.youtube.com/watch?v=${videoId}&hl=en&bpctr=9999999999&has_verified=1`;
    const response = await this.fetchText(url, {
      timeoutMs,
      headers: {
        ...BROWSER_HEADERS,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    if (!response.ok) return response;
    if (response.value.status !== 200) {
      return err(
        AppError.network('watch page request failed', {
          code: 'watch_page_http_status',
          details: { status: response.value.status },
        }),
      );
    }
    const payload = extractInitialPlayerResponse(response.value.text);
    if (payload === null) {
      return err(
        AppError.parse('watch page has no initial player response', {
          code: 'missing_initial_player_response',
        }),
      );
    }
    return parsePlayerResponse(payload);
  }

  async getVideoMeta(videoId: string): Promise<Result<VideoMeta, AppError>> {
    const trimmedId = asString(videoId).trim();
    if (!trimmedId) {
      return err(AppError.parse('videoId is required', { code: 'invalid_video_id' }));
    }
    const deadline = this.clock.now() + this.totalTimeoutMs;
    const remaining = () => deadline - this.clock.now();
    const errors: AppError[] = [];

    const tryClient = async (client: InnertubeClientConfig): Promise<VideoMeta | null> => {
      const budget = Math.min(this.clientTimeoutMs, remaining());
      if (budget <= 0) return null;
      const result = await this.fetchPlayerWithClient(trimmedId, client, budget).catch(
        (error: unknown) => err(toAppError(error, 'network')),
      );
      if (!result.ok) {
        errors.push(result.error);
        return null;
      }
      return result.value;
    };

    const primary = await this.raceForCaptions(this.clients.slice(0, 2), tryClient);
    if (primary) return ok(primary);

    const rest = this.clients.slice(2);
    let fallback: VideoMeta | null = null;
    for (const client of rest) {
      if (remaining() <= 0) break;
      const meta = await tryClient(client);
      if (!meta) continue;
      if (!fallback) fallback = meta;
      if (meta.captionTracks.length) return ok(meta);
    }
    if (fallback) return ok(fallback);

    const permanentFrom = (): AppError | undefined =>
      errors.find(
        (error) => error.code !== undefined && PERMANENT_META_ERROR_CODES.has(error.code),
      );
    const permanent = permanentFrom();
    if (permanent) return err(permanent);

    if (remaining() > 0) {
      const watch = await this.fetchPlayerFromWatchPage(
        trimmedId,
        Math.min(WATCH_PAGE_TIMEOUT_MS, remaining()),
      );
      if (watch.ok) return watch;
      errors.push(watch.error);
      const watchPermanent = permanentFrom();
      if (watchPermanent) return err(watchPermanent);
    }

    return err(
      AppError.network('unable to load video metadata', {
        code: 'video_meta_unavailable',
        cause: errors[0],
        details: {
          attempts: errors.length,
          lastCode: errors[errors.length - 1]?.code ?? 'unknown',
        },
      }),
    );
  }

  private async raceForCaptions(
    clients: InnertubeClientConfig[],
    tryClient: (client: InnertubeClientConfig) => Promise<VideoMeta | null>,
  ): Promise<VideoMeta | null> {
    if (!clients.length) return null;
    return new Promise<VideoMeta | null>((resolve) => {
      let pending = clients.length;
      let fallback: VideoMeta | null = null;
      let settled = false;
      for (const client of clients) {
        tryClient(client).then(
          (meta) => {
            pending -= 1;
            if (meta) {
              if (!fallback) fallback = meta;
              if (meta.captionTracks.length && !settled) {
                settled = true;
                resolve(meta);
                return;
              }
            }
            if (pending === 0 && !settled) {
              settled = true;
              resolve(fallback);
            }
          },
          () => {
            pending -= 1;
            if (pending === 0 && !settled) {
              settled = true;
              resolve(fallback);
            }
          },
        );
      }
    });
  }
}

export function isInnertubeErrorPayload(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const error = value.error;
  if (typeof error === 'string') return error.length > 0;
  if (!isRecord(error)) return false;
  return (
    asString(error.status).length > 0 ||
    asString(error.message).length > 0 ||
    asFiniteNumber(error.code, 0) > 0
  );
}
