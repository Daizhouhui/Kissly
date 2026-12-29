import type { HttpClient, HttpResponse } from '../foundation/http';
import type { Logger } from '../foundation/log';
import { AppError, err, ok, toAppError, type Result } from '../foundation/result';
import { webdavServerUrlError } from './profiles';
import type { SyncTransport, SyncTransportEntry } from './types';

/** UTF-8 encode/decode without relying on platform globals (Hermes compatibility). */
export function encodeUtf8(value: string): Uint8Array {
  const out: number[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        const point = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        out.push(
          0xf0 | (point >> 18),
          0x80 | ((point >> 12) & 0x3f),
          0x80 | ((point >> 6) & 0x3f),
          0x80 | (point & 0x3f),
        );
        index += 1;
      } else {
        out.push(0xef, 0xbf, 0xbd);
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      out.push(0xef, 0xbf, 0xbd);
    } else {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return Uint8Array.from(out);
}

export function decodeUtf8(bytes: Uint8Array): string {
  let result = '';
  let index = 0;
  while (index < bytes.length) {
    const first = bytes[index];
    if (first < 0x80) {
      result += String.fromCharCode(first);
      index += 1;
      continue;
    }
    if (first >= 0xc0 && first < 0xe0 && index + 1 < bytes.length) {
      const code = ((first & 0x1f) << 6) | (bytes[index + 1] & 0x3f);
      result += String.fromCharCode(code);
      index += 2;
      continue;
    }
    if (first >= 0xe0 && first < 0xf0 && index + 2 < bytes.length) {
      const code =
        ((first & 0x0f) << 12) | ((bytes[index + 1] & 0x3f) << 6) | (bytes[index + 2] & 0x3f);
      result += String.fromCharCode(code);
      index += 3;
      continue;
    }
    if (first >= 0xf0 && first < 0xf8 && index + 3 < bytes.length) {
      const point =
        ((first & 0x07) << 18) |
        ((bytes[index + 1] & 0x3f) << 12) |
        ((bytes[index + 2] & 0x3f) << 6) |
        (bytes[index + 3] & 0x3f);
      const offset = point - 0x10000;
      result += String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
      index += 4;
      continue;
    }
    result += '\uFFFD';
    index += 1;
    while (index < bytes.length && (bytes[index] & 0xc0) === 0x80 && first >= 0xc0) {
      index += 1;
    }
  }
  return result;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function utf8ToBase64(value: string): string {
  const bytes = encodeUtf8(value);
  let output = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index];
    const b = bytes[index + 1];
    const c = bytes[index + 2];
    const triplet = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    output += BASE64_CHARS[(triplet >> 18) & 63];
    output += BASE64_CHARS[(triplet >> 12) & 63];
    output += b === undefined ? '=' : BASE64_CHARS[(triplet >> 6) & 63];
    output += c === undefined ? '=' : BASE64_CHARS[triplet & 63];
  }
  return output;
}

export function encodeWebdavPath(value: string): string {
  return value
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export function buildWebdavUrl(base: string, folder: string, path = ''): string {
  const root = base.replace(/\/+$/, '');
  const folderPath = encodeWebdavPath((folder || 'Kissly').replace(/^\/+|\/+$/g, ''));
  const clean = path.replace(/^\/+/, '');
  return clean ? `${root}/${folderPath}/${encodeWebdavPath(clean)}` : `${root}/${folderPath}`;
}

export class SyncConflictError extends AppError {
  constructor(message = 'WebDAV file was modified by another device') {
    super('network', message, {
      code: 'webdav-conflict',
      retryable: false,
      details: { status: 412 },
    });
    this.name = 'SyncConflictError';
  }
}

export function isSyncConflictError(error: unknown): boolean {
  return error instanceof AppError && error.code === 'webdav-conflict';
}

export type WebDavTransportOptions = {
  url: string;
  username: string;
  password: string;
  folder?: string;
  http: HttpClient;
  timeoutMs?: number;
  logger?: Logger;
};

export type WebDavTransport = SyncTransport & {
  readonly baseUrl: string;
  readonly folder: string;
  urlFor(path?: string): string;
  ensureFolder(): Promise<Result<void>>;
  test(): Promise<Result<void>>;
};

const DEFAULT_TIMEOUT_MS = 25_000;
const FOLDER_OK_STATUSES = [201, 200, 204, 301, 405];

/**
 * RFC 9110 If-Match uses strong comparison, so a weak validator (Apache
 * mod_dav answers GET with `W/"..."`) can never satisfy it. Apache compares
 * the opaque tag and accepts the strong form, so strip the weakness marker
 * before sending; servers that already return strong ETags are unchanged.
 */
function ifMatchValue(etag: string): string {
  const trimmed = etag.trim();
  return trimmed.startsWith('W/') ? trimmed.slice(2) : trimmed;
}

function isRetryableStatus(status: number): boolean {
  return status >= 500 || status === 408 || status === 429;
}

function authError(status: number): AppError {
  return AppError.auth('WebDAV authentication failed', {
    code: 'webdav-auth',
    retryable: false,
    details: { status },
  });
}

function statusError(action: string, status: number): AppError {
  return AppError.network(`WebDAV ${action} failed (${status})`, {
    code: `webdav-${action}`,
    retryable: isRetryableStatus(status),
    details: { status },
  });
}

/**
 * WebDAV transport over the foundation HttpClient (timeout / cancellation /
 * fetch injection come from there). Paths are relative to the configured
 * folder; URL encoding and folder creation match the legacy client byte for
 * byte so old and new app versions share one WebDAV account.
 */
export function createWebDavTransport(options: WebDavTransportOptions): WebDavTransport {
  const baseUrl = options.url.trim().replace(/\/+$/, '');
  const folder = (options.folder || 'Kissly').replace(/^\/+|\/+$/g, '') || 'Kissly';
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const logger = options.logger;
  const urlError = webdavServerUrlError(options.url);
  const configError = urlError
    ? AppError.parse(urlError, { code: 'webdav-url', retryable: false })
    : null;
  const auth = `Basic ${utf8ToBase64(`${options.username}:${options.password}`)}`;

  const urlFor = (path = '') => buildWebdavUrl(baseUrl, folder, path);

  const request = async (
    method: string,
    url: string,
    init?: { body?: string; headers?: Record<string, string>; signal?: AbortSignal },
  ): Promise<Result<HttpResponse>> => {
    if (configError) return err(configError);
    try {
      const response = await options.http.request(url, {
        method,
        headers: {
          Authorization: auth,
          ...(init?.headers ?? {}),
        },
        body: init?.body,
        signal: init?.signal,
        timeoutMs,
      });
      return ok(response);
    } catch (error) {
      const appError = toAppError(error, 'network');
      logger?.warn('webdav request failed', { method }, appError);
      return err(appError);
    }
  };

  const ensureFolder = async (): Promise<Result<void>> => {
    if (configError) return err(configError);
    const parts = folder
      .split('/')
      .map((part) => part.trim())
      .filter(Boolean);
    // WebDAV has no recursive MKCOL: "Backups/Kissly" needs its parent first.
    // Probe each collection with PROPFIND first: Apache mod_dav answers MKCOL
    // on an existing folder with a 301 redirect, and fetch follows it as GET
    // (404 on a collection), which would fail every sync after the first one.
    for (let index = 0; index < parts.length; index += 1) {
      const folderPath = parts.slice(0, index + 1).join('/');
      const folderUrl = buildWebdavUrl(baseUrl, folderPath);
      const probe = await request('PROPFIND', `${folderUrl}/`, { headers: { Depth: '0' } });
      if (!probe.ok) return probe;
      const probeStatus = probe.value.status;
      if (probeStatus === 207 || probeStatus === 200 || probeStatus === 301) continue;
      if (probeStatus === 401 || probeStatus === 403) return err(authError(probeStatus));
      if (probeStatus !== 404) return err(statusError('mkcol', probeStatus));
      const response = await request('MKCOL', folderUrl);
      if (!response.ok) return response;
      const status = response.value.status;
      if (FOLDER_OK_STATUSES.includes(status)) continue;
      if (status === 401 || status === 403) return err(authError(status));
      return err(statusError('mkcol', status));
    }
    return ok(undefined);
  };

  const test = async (): Promise<Result<void>> => {
    if (configError) return err(configError);
    // Collections are addressed with a trailing slash; Apache mod_dir answers
    // 301 for a folder URL without one.
    const response = await request('PROPFIND', `${urlFor()}/`, { headers: { Depth: '0' } });
    if (!response.ok) return response;
    const status = response.value.status;
    if (status === 207 || status === 200) return ok(undefined);
    if (status === 404) return ensureFolder();
    if (status === 401 || status === 403) return err(authError(status));
    return err(statusError('connect', status));
  };

  return {
    baseUrl,
    folder,
    urlFor,
    ensureFolder,
    test,
    async get(path, signal): Promise<Result<SyncTransportEntry | null>> {
      const response = await request('GET', urlFor(path), {
        headers: { Accept: 'application/json' },
        signal,
      });
      if (!response.ok) return response;
      const { status, headers, text } = response.value;
      if (status === 404) return ok(null);
      if (status === 401 || status === 403) return err(authError(status));
      if (status < 200 || status >= 300) return err(statusError('read', status));
      return ok({ data: encodeUtf8(text), etag: headers['etag'] ?? '' });
    },
    async put(path, data, ifMatchEtag, signal) {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json; charset=utf-8',
      };
      if (ifMatchEtag) headers['If-Match'] = ifMatchValue(ifMatchEtag);
      const response = await request('PUT', urlFor(path), {
        body: decodeUtf8(data),
        headers,
        signal,
      });
      if (!response.ok) return response;
      const { status, headers: responseHeaders } = response.value;
      if (status === 412) return err(new SyncConflictError());
      if (status === 401 || status === 403) return err(authError(status));
      if (status < 200 || status >= 300) return err(statusError('write', status));
      return ok({ etag: responseHeaders['etag'] ?? '' });
    },
  };
}
