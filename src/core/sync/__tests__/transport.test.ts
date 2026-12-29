import { createMemorySecretStore, createSecretsService } from '../../foundation/secrets';
import { AppError } from '../../foundation/result';
import type { HttpClient, RequestOptions, HttpResponse } from '../../foundation/http';
import { DEFAULT_SETTINGS, normalizeSettings } from '../../settings';
import { resolveWebdavConfig, validateWebdavConfig } from '../config';
import {
  buildWebdavUrl,
  createWebDavTransport,
  decodeUtf8,
  encodeUtf8,
  encodeWebdavPath,
  isSyncConflictError,
  SyncConflictError,
  utf8ToBase64,
} from '../transport';

type RecordedRequest = { url: string; init: RequestOptions };

function fakeHttp(
  handler: (url: string, init: RequestOptions) => HttpResponse | Promise<HttpResponse>,
): { http: HttpClient; calls: RecordedRequest[] } {
  const calls: RecordedRequest[] = [];
  return {
    calls,
    http: {
      async request(url, init) {
        calls.push({ url, init });
        return handler(url, init);
      },
    },
  };
}

function response(status: number, text = '', headers: Record<string, string> = {}): HttpResponse {
  return { status, headers, text, url: 'https://dav.example/dav/Kissly' };
}

const baseConfig = {
  url: 'https://dav.example/dav',
  username: 'u',
  password: 'p',
  folder: 'Kissly',
};

describe('sync/transport helpers', () => {
  it('encodes WebDAV paths per segment and avoids double slashes', () => {
    expect(
      buildWebdavUrl('https://dav.example.com/base', 'Kissly 备份/中文#1', '设置?x.json'),
    ).toBe(
      'https://dav.example.com/base/Kissly%20%E5%A4%87%E4%BB%BD/%E4%B8%AD%E6%96%87%231/%E8%AE%BE%E7%BD%AE%3Fx.json',
    );
    expect(buildWebdavUrl('https://dav.example.com/base/', 'Kissly', 'subscriptions.json')).toBe(
      'https://dav.example.com/base/Kissly/subscriptions.json',
    );
    expect(buildWebdavUrl('https://dav.example.com', '我的 备份')).toBe(
      'https://dav.example.com/%E6%88%91%E7%9A%84%20%E5%A4%87%E4%BB%BD',
    );
    expect(encodeWebdavPath('a/b c')).toBe('a/b%20c');
  });

  it('round-trips UTF-8 and base64 without platform globals', () => {
    const samples = ['hello', '中文测试', 'emoji 😀 test', 'a\u0000b'];
    for (const sample of samples) {
      expect(decodeUtf8(encodeUtf8(sample))).toBe(sample);
    }
    expect(utf8ToBase64('u:p')).toBe('dTpw');
    expect(utf8ToBase64('用户:密码')).toBe('55So5oi3OuWvhueggQ==');
    expect(utf8ToBase64('a')).toBe('YQ==');
    expect(utf8ToBase64('ab')).toBe('YWI=');
    expect(decodeUtf8(Uint8Array.from([0xff]))).toBe('\uFFFD');
  });
});

describe('sync/WebDavTransport', () => {
  it('creates folders parent-first and tolerates existing folders', async () => {
    const { http, calls } = fakeHttp((_url, init) =>
      init.method === 'PROPFIND' ? response(404) : response(201),
    );
    const transport = createWebDavTransport({ ...baseConfig, http });
    expect(await transport.ensureFolder()).toEqual({ ok: true, value: undefined });
    expect(calls.map((call) => [call.init.method, call.url])).toEqual([
      ['PROPFIND', 'https://dav.example/dav/Kissly/'],
      ['MKCOL', 'https://dav.example/dav/Kissly'],
    ]);
    expect(calls[0].init.headers?.Authorization).toBe('Basic dTpw');

    const existing = fakeHttp(() => response(207));
    const existingTransport = createWebDavTransport({ ...baseConfig, http: existing.http });
    expect(await existingTransport.ensureFolder()).toEqual({ ok: true, value: undefined });
    expect(existing.calls.map((call) => call.init.method)).toEqual(['PROPFIND']);

    const nested = fakeHttp((url, init) => {
      if (init.method === 'PROPFIND') return response(404);
      return response(url.endsWith('/Backups') ? 405 : 201);
    });
    const nestedTransport = createWebDavTransport({
      ...baseConfig,
      folder: 'Backups/Kissly',
      http: nested.http,
    });
    expect(await nestedTransport.ensureFolder()).toEqual({ ok: true, value: undefined });
    expect(nested.calls.map((call) => [call.init.method, call.url])).toEqual([
      ['PROPFIND', 'https://dav.example/dav/Backups/'],
      ['MKCOL', 'https://dav.example/dav/Backups'],
      ['PROPFIND', 'https://dav.example/dav/Backups/Kissly/'],
      ['MKCOL', 'https://dav.example/dav/Backups/Kissly'],
    ]);
  });

  it('maps folder and connection errors to AppError', async () => {
    const auth = fakeHttp(() => response(401));
    const authTransport = createWebDavTransport({ ...baseConfig, http: auth.http });
    const authResult = await authTransport.ensureFolder();
    expect(authResult.ok).toBe(false);
    if (!authResult.ok) expect(authResult.error.kind).toBe('auth');

    const failing = fakeHttp(() => response(500));
    const failingTransport = createWebDavTransport({ ...baseConfig, http: failing.http });
    const failingResult = await failingTransport.ensureFolder();
    expect(failingResult.ok).toBe(false);
    if (!failingResult.ok) {
      expect(failingResult.error.kind).toBe('network');
      expect(failingResult.error.retryable).toBe(true);
    }

    const propfind = fakeHttp(() => response(207));
    const okTransport = createWebDavTransport({ ...baseConfig, http: propfind.http });
    expect(await okTransport.test()).toEqual({ ok: true, value: undefined });
    expect(propfind.calls[0].init.method).toBe('PROPFIND');
    expect(propfind.calls[0].init.headers?.Depth).toBe('0');
    // Collections are addressed with a trailing slash (Apache mod_dir 301s otherwise).
    expect(propfind.calls[0].url).toBe('https://dav.example/dav/Kissly/');

    const missing = fakeHttp((url, init) =>
      init.method === 'PROPFIND' ? response(404) : response(201),
    );
    const missingTransport = createWebDavTransport({ ...baseConfig, http: missing.http });
    expect(await missingTransport.test()).toEqual({ ok: true, value: undefined });
    expect(missing.calls.map((call) => call.init.method)).toEqual([
      'PROPFIND',
      'PROPFIND',
      'MKCOL',
    ]);

    const denied = fakeHttp(() => response(403));
    const deniedResult = await createWebDavTransport({ ...baseConfig, http: denied.http }).test();
    expect(deniedResult.ok).toBe(false);
    if (!deniedResult.ok) expect(deniedResult.error.kind).toBe('auth');
  });

  it('rejects invalid URLs on every operation', async () => {
    const { http, calls } = fakeHttp(() => response(200));
    const transport = createWebDavTransport({ ...baseConfig, url: 'http://dav.example.com', http });
    for (const result of [
      await transport.get('a.json'),
      await transport.put('a.json', encodeUtf8('{}')),
      await transport.ensureFolder(),
      await transport.test(),
    ]) {
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('webdav-url');
    }
    expect(calls).toHaveLength(0);
  });

  it('reads files with etag and maps 404 to null', async () => {
    const { http, calls } = fakeHttp((url) => {
      if (url.endsWith('missing.json')) return response(404);
      if (url.endsWith('empty.json')) return response(200, '', { etag: '"e0"' });
      return response(200, '{"version":2}', { etag: '"e1"' });
    });
    const transport = createWebDavTransport({ ...baseConfig, http });
    const found = await transport.get('favorites.json');
    expect(found.ok).toBe(true);
    if (found.ok && found.value) {
      expect(decodeUtf8(found.value.data)).toBe('{"version":2}');
      expect(found.value.etag).toBe('"e1"');
    }
    expect(calls[0].init.headers?.Accept).toBe('application/json');
    expect(await transport.get('missing.json')).toEqual({ ok: true, value: null });
    const empty = await transport.get('empty.json');
    expect(empty.ok && empty.value?.etag).toBe('"e0"');
  });

  it('writes files with If-Match and reports 412 conflicts', async () => {
    const { http, calls } = fakeHttp((url) => {
      if (url.endsWith('conflict.json')) return response(412);
      if (url.endsWith('auth.json')) return response(401);
      if (url.endsWith('fail.json')) return response(503);
      return response(201, '', { etag: '"new"' });
    });
    const transport = createWebDavTransport({ ...baseConfig, http });
    const written = await transport.put('favorites.json', encodeUtf8('{"a":1}'), '"old"');
    expect(written).toEqual({ ok: true, value: { etag: '"new"' } });
    expect(calls[0].init.method).toBe('PUT');
    expect(calls[0].init.headers?.['If-Match']).toBe('"old"');
    expect(calls[0].init.headers?.['Content-Type']).toBe('application/json; charset=utf-8');
    expect(calls[0].init.body).toBe('{"a":1}');

    // Apache mod_dav returns weak ETags; If-Match needs the strong form.
    const weak = await transport.put('weak.json', encodeUtf8('{}'), 'W/"e1"');
    expect(weak.ok).toBe(true);
    const weakCall = calls.find((call) => call.url.endsWith('weak.json'));
    expect(weakCall?.init.headers?.['If-Match']).toBe('"e1"');

    const conflict = await transport.put('conflict.json', encodeUtf8('{}'), '"old"');
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) {
      expect(isSyncConflictError(conflict.error)).toBe(true);
      expect(conflict.error).toBeInstanceOf(SyncConflictError);
      expect(conflict.error.details?.status).toBe(412);
    }
    expect(isSyncConflictError(new Error('upstream said 412'))).toBe(false);

    const auth = await transport.put('auth.json', encodeUtf8('{}'));
    expect(auth.ok).toBe(false);
    if (!auth.ok) expect(auth.error.kind).toBe('auth');

    const fail = await transport.put('fail.json', encodeUtf8('{}'));
    expect(fail.ok).toBe(false);
    if (!fail.ok) expect(fail.error.retryable).toBe(true);
  });

  it('maps thrown network errors and timeouts to AppError', async () => {
    const { http } = fakeHttp(() => {
      throw AppError.network('Request timed out', { code: 'ETIMEDOUT' });
    });
    const transport = createWebDavTransport({ ...baseConfig, http });
    const result = await transport.get('favorites.json');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('network');
      expect(result.error.code).toBe('ETIMEDOUT');
    }
  });
});

describe('sync/config', () => {
  it('resolves the WebDAV password from settings or SecureStore', async () => {
    const secrets = createSecretsService(
      createMemorySecretStore({ 'kissmobile.secret.webdavPassword': 'stored' }),
    );
    const settings = normalizeSettings({
      ...DEFAULT_SETTINGS,
      webdav: { ...DEFAULT_SETTINGS.webdav, password: '' },
    });
    const resolved = await resolveWebdavConfig(settings, secrets);
    expect(resolved.password).toBe('stored');
    // SecureStore wins over the legacy plaintext kept in settings.
    const withInline = normalizeSettings({
      ...DEFAULT_SETTINGS,
      webdav: { ...DEFAULT_SETTINGS.webdav, password: 'inline' },
    });
    expect((await resolveWebdavConfig(withInline, secrets)).password).toBe('stored');

    // Legacy plaintext is the fallback when SecureStore has no entry.
    const emptySecrets = createSecretsService(createMemorySecretStore({}));
    expect((await resolveWebdavConfig(withInline, emptySecrets)).password).toBe('inline');
  });

  it('validates config before connecting', () => {
    expect(validateWebdavConfig({ url: '', username: 'u', password: 'p' })?.code).toBe(
      'webdav-config',
    );
    expect(
      validateWebdavConfig({ url: 'http://example.com', username: 'u', password: 'p' })?.code,
    ).toBe('webdav-url');
    expect(
      validateWebdavConfig({ url: 'https://dav.example', username: '', password: 'p' })?.kind,
    ).toBe('auth');
    expect(
      validateWebdavConfig({ url: 'https://dav.example', username: 'u', password: '' })?.kind,
    ).toBe('auth');
    expect(
      validateWebdavConfig({ url: 'https://dav.example', username: 'u', password: 'p' }),
    ).toBeNull();
  });
});
