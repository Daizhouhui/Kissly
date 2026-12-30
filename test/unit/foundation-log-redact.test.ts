import { createLogBuffer, createLogger, redactLogData } from '../../src/core/foundation/log';

describe('foundation/log 脱敏扩面', () => {
  it('剥离字符串值里 URL 内嵌的 userinfo，保留主机与路径', () => {
    const data = redactLogData({
      endpoint: 'https://alice:hunter2@dav.example.com/dav',
      relative: '//bob:topsecret@cdn.example.com/assets/a.js',
      plain: 'https://example.com/watch?v=1',
      note: 'connect to https://u:p@host/path for details',
    });

    expect(data).toEqual({
      endpoint: 'https://[redacted]@dav.example.com/dav',
      relative: '//[redacted]@cdn.example.com/assets/a.js',
      plain: 'https://example.com/watch?v=1',
      note: 'connect to https://[redacted]@host/path for details',
    });
    expect(JSON.stringify(data)).not.toContain('hunter2');
    expect(JSON.stringify(data)).not.toContain('topsecret');
  });

  it('大小写不敏感并覆盖 camelCase / snake_case 凭据变体', () => {
    const data = redactLogData({
      accessToken: 'tok-access',
      access_token: 'tok-access-snake',
      apiKey: 'sk-live',
      api_key: 'sk-live-snake',
      ApiKey: 'sk-live-pascal',
      CREDENTIAL: 'cred-1',
      credentials: 'cred-2',
      Cookie: 'session=abc',
      AUTHORIZATION: 'Bearer xyz',
      password: 'pw',
      secret: 'sec',
    });

    for (const value of Object.values(data ?? {})) {
      expect(value).toBe('[redacted]');
    }
  });

  it('递归脱敏嵌套对象与数组中的凭据字段', () => {
    const data = redactLogData({
      headers: { authorization: 'Bearer keep-me-out', nested: { apiKey: 'k' } },
      list: [{ refreshToken: 'r1' }, { ok: true }, ['plain', { secret: 's' }]],
    });

    expect(data).toEqual({
      headers: { authorization: '[redacted]', nested: { apiKey: '[redacted]' } },
      list: [{ refreshToken: 'r1' }, { ok: true }, ['plain', { secret: '[redacted]' }]],
    });
  });

  it('不误伤普通排障字段（url / 标识键 / 状态 / 普通单词）', () => {
    const data = redactLogData({
      url: 'https://example.com/watch?v=1',
      host: 'example.com',
      status: 200,
      attempt: 2,
      endpoint: '/api/health',
      trackKey: 'en:manual',
      storageKey: 'kissmobile:settings',
      cacheKey: 'video:abc',
      keyword: 'keyword',
      monkey: 'monkey',
      note: 'keep me visible',
    });

    expect(data).toEqual({
      url: 'https://example.com/watch?v=1',
      host: 'example.com',
      status: 200,
      attempt: 2,
      endpoint: '/api/health',
      trackKey: 'en:manual',
      storageKey: 'kissmobile:settings',
      cacheKey: 'video:abc',
      keyword: 'keyword',
      monkey: 'monkey',
      note: 'keep me visible',
    });
  });

  it('logger 缓冲前完成脱敏，不泄露明文凭据', () => {
    const buffer = createLogBuffer(10);
    const logger = createLogger({ buffer, minLevel: 'debug' });
    logger.info('request', {
      accessToken: 'tok-access',
      headers: { Authorization: 'Bearer token' },
      endpoint: 'https://alice:hunter2@dav.example.com/dav',
      url: 'https://example.com/watch?v=1',
    });

    const serialized = JSON.stringify(buffer.entries());
    expect(serialized).not.toContain('tok-access');
    expect(serialized).not.toContain('hunter2');
    expect(serialized).not.toContain('Bearer token');
    expect(serialized).toContain('[redacted]');
    expect(serialized).toContain('https://example.com/watch?v=1');
  });

  it('保留深度限制与 undefined 透传行为', () => {
    expect(redactLogData(undefined)).toBeUndefined();
    const deep = redactLogData({ a: { b: { c: { d: { e: { password: 'x' } } } } } });
    expect(deep).toBeDefined();
  });
});
