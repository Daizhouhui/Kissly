import { trIn } from '@/src/core/i18n';
import { HttpTimeoutError } from '@/src/core/http';
import { relativeTime } from '@/src/core/utils';
import { resolveChannelInput } from '@/src/core/youtube/channel';
import {
  getActiveLanguage,
  setActiveLanguage,
  subscribeMissingKey,
  takeMissingKeyReports,
  t,
  tIn,
  translateApp,
} from './i18nFacade';

describe('i18nFacade', () => {
  afterEach(() => {
    setActiveLanguage('zh-CN');
    takeMissingKeyReports();
  });

  it('translates app keys in all three languages', () => {
    expect(translateApp('zh-CN', 'common.retry')).toBe('重试');
    expect(translateApp('zh-TW', 'common.retry')).toBe('重試');
    expect(translateApp('en-US', 'common.retry')).toBe('Retry');
  });

  it('interpolates variables', () => {
    expect(translateApp('en-US', 'common.minutesAgo', { count: 3 })).toBe('3 min ago');
  });

  it('falls back to core messages for core keys', () => {
    expect(translateApp('en-US', 'settings.sourceLang.label')).toBe('Original language');
    expect(translateApp('zh-TW', 'settings.sourceLang.label')).toBe('原文語言');
    expect(translateApp('zh-CN', 'errors.network')).toBe('网络不可用或超时，请检查网络后重试');
  });

  it('translates CSV import messages in all three languages', () => {
    expect(translateApp('zh-CN', 'subscriptions.importCsv.missingColumn')).toBe(
      'CSV 里没有找到 Channel ID 列',
    );
    expect(translateApp('en-US', 'subscriptions.importCsv.missingColumn')).toBe(
      'No Channel ID column found in CSV',
    );
    expect(translateApp('zh-TW', 'subscriptions.importCsv.missingColumn')).toBe(
      'CSV 裡沒有找到 Channel ID 列',
    );
    expect(translateApp('en-US', 'subscriptions.importCsv.emptyRows')).toBe(
      'No importable channels in CSV',
    );
    expect(translateApp('zh-TW', 'subscriptions.importCsv.emptyRows')).toBe(
      'CSV 裡沒有可匯入的頻道',
    );
  });

  it('returns a safe empty string instead of leaking the raw key for absent keys', () => {
    expect(translateApp('en-US', 'missing.key' as never)).toBe('');
    const reports = takeMissingKeyReports();
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ lang: 'en-US', key: 'missing.key', fallback: 'absent' });
  });

  it('notifies missing-key subscribers without dropping diagnostics', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeMissingKey(listener);
    translateApp('zh-TW', 'missing.key' as never);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ lang: 'zh-TW', key: 'missing.key', fallback: 'absent' }),
    );
    unsubscribe();
    expect(takeMissingKeyReports()).toHaveLength(1);
  });

  it('tracks the active language', () => {
    setActiveLanguage('en-US');
    expect(getActiveLanguage()).toBe('en-US');
    expect(t('common.retry')).toBe('Retry');
    expect(tIn('zh-TW', 'common.retry')).toBe('重試');
    setActiveLanguage('zh-CN');
    expect(getActiveLanguage()).toBe('zh-CN');
  });

  it('normalizes unknown languages to zh-CN', () => {
    expect(setActiveLanguage('fr-FR')).toBe('zh-CN');
  });
});

describe('core legacy i18n wiring', () => {
  afterEach(() => {
    setActiveLanguage('zh-CN');
  });

  it('translates relative time through the active language', () => {
    const now = Date.now();
    setActiveLanguage('en-US');
    expect(relativeTime(now)).toBe('Just now');
    expect(relativeTime(now - 3 * 60 * 1000)).toBe('3 min ago');
    expect(relativeTime(now - 2 * 60 * 60 * 1000)).toBe('2 h ago');
    setActiveLanguage('zh-TW');
    expect(relativeTime(now)).toBe('剛剛');
    expect(relativeTime(now - 3 * 60 * 1000)).toBe('3 分鐘前');
    expect(relativeTime(now - 2 * 60 * 60 * 1000)).toBe('2 小時前');
    setActiveLanguage('zh-CN');
    expect(relativeTime(now)).toBe('刚刚');
    expect(relativeTime(now - 3 * 60 * 1000)).toBe('3 分钟前');
  });

  it('translates core error copy through the active language', () => {
    setActiveLanguage('en-US');
    expect(new HttpTimeoutError().message).toBe('Request timed out');
    setActiveLanguage('zh-TW');
    expect(new HttpTimeoutError().message).toBe('請求超時');
    setActiveLanguage('zh-CN');
    expect(new HttpTimeoutError().message).toBe('请求超时');
  });

  it('translates channel copy through the active language', async () => {
    setActiveLanguage('en-US');
    await expect(resolveChannelInput('not a valid channel input!')).rejects.toThrow(
      'Enter a channel link, @handle or channel ID starting with UC',
    );
    expect(trIn('en-US', '无法打开 YouTube 页面 ({status})', { status: 404 })).toBe(
      "Couldn't open YouTube page (404)",
    );
    expect(trIn('en-US', '无法从视频页面识别频道')).toBe(
      "Couldn't identify channel from the video page",
    );
    expect(trIn('en-US', '没有找到频道，请确认链接或 @handle 是否正确')).toBe(
      'Channel not found. Check the link or @handle.',
    );

    setActiveLanguage('zh-TW');
    await expect(resolveChannelInput('not a valid channel input!')).rejects.toThrow(
      '請輸入頻道連結、@handle 或 UC 開頭的頻道 ID',
    );
    expect(trIn('zh-TW', '没有找到频道，请确认链接或 @handle 是否正确')).toBe(
      '沒有找到頻道，請確認連結或 @handle 是否正確',
    );
    expect(trIn('zh-TW', '无法从视频页面识别频道')).toBe('無法從影片頁面識別頻道');
  });
});
