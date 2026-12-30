import { jest } from '@jest/globals';
import { Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';

import { copyVideoLink, shareVideoLink, videoShareUrl } from '../shareVideo';

jest.mock('react-native', () => ({ Share: { share: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));

type ExpoMock = jest.Mock<(...args: unknown[]) => Promise<unknown>>;
const mockedShare = Share.share as ExpoMock;
const mockedSetClipboard = Clipboard.setStringAsync as ExpoMock;

describe('shareVideo（W8-05-1 分享/复制链接）', () => {
  beforeEach(() => jest.clearAllMocks());

  it('短链规则与播放器一致：https://youtu.be/<videoId>，id 做 URL 编码', () => {
    expect(videoShareUrl('abc123_-')).toBe('https://youtu.be/abc123_-');
    expect(videoShareUrl('a b?')).toBe('https://youtu.be/a%20b%3F');
  });

  it('分享成功返回 true，消息含标题与短链', async () => {
    mockedShare.mockResolvedValue({ action: 'shared' });
    const result = await shareVideoLink({ videoId: 'v1', title: '视频标题' });
    expect(result).toBe(true);
    expect(mockedShare).toHaveBeenCalledWith({
      message: '视频标题\nhttps://youtu.be/v1',
      url: 'https://youtu.be/v1',
    });
  });

  it('无标题时消息只含短链', async () => {
    mockedShare.mockResolvedValue({ action: 'shared' });
    const result = await shareVideoLink({ videoId: 'v2' });
    expect(result).toBe(true);
    expect(mockedShare).toHaveBeenCalledWith({
      message: 'https://youtu.be/v2',
      url: 'https://youtu.be/v2',
    });
  });

  it('分享面板抛错时返回 false，不向外抛异常', async () => {
    mockedShare.mockRejectedValue(new Error('unavailable'));
    await expect(shareVideoLink({ videoId: 'v3', title: 'x' })).resolves.toBe(false);
  });

  it('复制成功返回 true，剪贴板写入短链', async () => {
    mockedSetClipboard.mockResolvedValue(undefined);
    const result = await copyVideoLink('v4');
    expect(result).toBe(true);
    expect(mockedSetClipboard).toHaveBeenCalledWith('https://youtu.be/v4');
  });

  it('剪贴板失败返回 false，不向外抛异常', async () => {
    mockedSetClipboard.mockRejectedValue(new Error('denied'));
    await expect(copyVideoLink('v5')).resolves.toBe(false);
  });
});
