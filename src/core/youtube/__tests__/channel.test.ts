import { httpText } from '../../http';
import {
  fetchChannelDescription,
  refreshChannelInfo,
  resolveChannelById,
  resolveChannelInput,
} from '../channel';
import type { Subscription } from '../../types';

jest.mock('../../http', () => ({
  BROWSER_HEADERS: {},
  httpText: jest.fn(),
}));

const httpTextMock = jest.mocked(httpText);

const CHANNEL_ID = 'UCaaaaaaaaaaaaaaaaaaaaaa';

function channelHtml(
  overrides: { title?: string; image?: string; description?: string } = {},
): string {
  const title = overrides.title ?? 'Alpha - YouTube';
  const image = overrides.image ?? 'https://example.com/avatar.jpg';
  const description = overrides.description ?? 'About Alpha';
  return [
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta name="description" content="Meta description" />`,
    `"externalId":"${CHANNEL_ID}"`,
  ].join('\n');
}

function videoHtml(): string {
  return `<html><body>"channelId":"${CHANNEL_ID}"</body></html>`;
}

describe('youtube-data channel resolution', () => {
  beforeEach(() => {
    httpTextMock.mockReset();
  });

  describe('resolveChannelById', () => {
    it('returns a subscription parsed from the channel HTML', async () => {
      httpTextMock.mockResolvedValue({ status: 200, text: channelHtml(), headers: {} as Headers });
      const sub = await resolveChannelById(CHANNEL_ID);
      expect(sub).toMatchObject({
        channelId: CHANNEL_ID,
        title: 'Alpha',
        avatar: 'https://example.com/avatar.jpg',
      });
      expect(typeof sub.addedAt).toBe('number');
      expect(httpTextMock).toHaveBeenCalledWith(
        `https://www.youtube.com/channel/${CHANNEL_ID}?hl=en&gl=US`,
        expect.objectContaining({ timeoutMs: 20000 }),
      );
    });

    it('falls back to the channel id when og:title is missing', async () => {
      httpTextMock.mockResolvedValue({
        status: 200,
        text: channelHtml({ title: '', image: 'https://example.com/avatar.jpg' }),
        headers: {} as Headers,
      });
      const sub = await resolveChannelById(CHANNEL_ID);
      expect(sub.title).toBe(CHANNEL_ID);
    });

    it('rejects a non-200 response', async () => {
      httpTextMock.mockResolvedValue({ status: 503, text: 'unavailable', headers: {} as Headers });
      await expect(resolveChannelById(CHANNEL_ID)).rejects.toThrow(Error);
    });
  });

  describe('resolveChannelInput', () => {
    it('resolves a UC id and preserves an absent handle', async () => {
      httpTextMock.mockResolvedValue({ status: 200, text: channelHtml(), headers: {} as Headers });
      const sub = await resolveChannelInput(CHANNEL_ID);
      expect(sub).toMatchObject({ channelId: CHANNEL_ID, title: 'Alpha' });
      expect(sub.handle).toBeUndefined();
    });

    it('resolves an @handle and extracts it from the URL', async () => {
      httpTextMock.mockResolvedValue({ status: 200, text: channelHtml(), headers: {} as Headers });
      const sub = await resolveChannelInput('@alpha');
      expect(sub.handle).toBe('@alpha');
      expect(httpTextMock.mock.calls[0][0]).toBe('https://www.youtube.com/@alpha?hl=en&gl=US');
    });

    it('treats a bare name as an @handle', async () => {
      httpTextMock.mockResolvedValue({ status: 200, text: channelHtml(), headers: {} as Headers });
      const sub = await resolveChannelInput('AlphaChannel');
      expect(httpTextMock.mock.calls[0][0]).toBe(
        'https://www.youtube.com/@AlphaChannel?hl=en&gl=US',
      );
      expect(sub.channelId).toBe(CHANNEL_ID);
    });

    it('follows a youtu.be short link through the video page', async () => {
      httpTextMock.mockResolvedValue({ status: 200, text: videoHtml(), headers: {} as Headers });
      const sub = await resolveChannelInput('https://youtu.be/abc123');
      expect(sub.channelId).toBe(CHANNEL_ID);
      expect(httpTextMock.mock.calls[0][0]).toBe('https://www.youtube.com/watch?v=abc123');
    });

    it('rejects HTML that does not expose a channel id', async () => {
      httpTextMock.mockResolvedValue({
        status: 200,
        text: '<html>no channel here</html>',
        headers: {} as Headers,
      });
      await expect(resolveChannelInput('@alpha')).rejects.toThrow(Error);
    });

    it('rejects an input that cannot be turned into a channel URL', async () => {
      await expect(resolveChannelInput('not a channel!@#$')).rejects.toThrow(Error);
      expect(httpTextMock).not.toHaveBeenCalled();
    });
  });

  describe('refreshChannelInfo', () => {
    const existing: Subscription = {
      channelId: CHANNEL_ID,
      title: 'Old',
      avatar: 'https://example.com/old.jpg',
      addedAt: 1_000,
      group: 'subscriptions',
    };

    it('merges fresh metadata while preserving addedAt and group', async () => {
      httpTextMock.mockResolvedValue({ status: 200, text: channelHtml(), headers: {} as Headers });
      const fresh = await refreshChannelInfo(existing);
      expect(fresh).toMatchObject({
        title: 'Alpha',
        avatar: 'https://example.com/avatar.jpg',
        addedAt: 1_000,
        group: 'subscriptions',
      });
    });

    it('returns the original subscription when the refresh fails', async () => {
      httpTextMock.mockRejectedValue(new Error('network down'));
      const refreshed = await refreshChannelInfo(existing);
      expect(refreshed).toEqual(existing);
    });
  });

  describe('fetchChannelDescription', () => {
    it('returns an empty string for an invalid channel id without a request', async () => {
      expect(await fetchChannelDescription('invalid-id')).toBe('');
      expect(httpTextMock).not.toHaveBeenCalled();
    });

    it('prefers og:description and falls back to the meta description', async () => {
      httpTextMock.mockResolvedValue({ status: 200, text: channelHtml(), headers: {} as Headers });
      expect(await fetchChannelDescription(CHANNEL_ID)).toBe('About Alpha');

      httpTextMock.mockResolvedValue({
        status: 200,
        text: '<meta property="og:title" content="X" /><meta name="description" content="Meta description" />',
        headers: {} as Headers,
      });
      expect(await fetchChannelDescription(CHANNEL_ID)).toBe('Meta description');
    });

    it('falls back to an empty string when the request fails', async () => {
      httpTextMock.mockRejectedValue(new Error('network down'));
      expect(await fetchChannelDescription(CHANNEL_ID)).toBe('');
    });
  });
});
