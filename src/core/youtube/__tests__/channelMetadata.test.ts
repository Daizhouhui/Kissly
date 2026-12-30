import { parseChannelInfo, parseCountLabel } from '../channelMetadata';

describe('youtube-data channel metadata parsing', () => {
  describe('parseCountLabel', () => {
    it('returns undefined for empty or number-less labels', () => {
      expect(parseCountLabel(undefined as unknown as string)).toBeUndefined();
      expect(parseCountLabel('')).toBeUndefined();
      expect(parseCountLabel('   ')).toBeUndefined();
      expect(parseCountLabel('no numbers here')).toBeUndefined();
      expect(parseCountLabel('NaN')).toBeUndefined();
    });

    it('maps empty / zero subscriber and video labels to 0', () => {
      expect(parseCountLabel('no videos')).toBe(0);
      expect(parseCountLabel('0 subscribers')).toBe(0);
      expect(parseCountLabel('暂无')).toBe(0);
      expect(parseCountLabel('没有')).toBe(0);
    });

    it('parses plain counts and Latin / CJK suffixes', () => {
      expect(parseCountLabel('1,234')).toBe(1234);
      expect(parseCountLabel('6.1K videos')).toBe(6_100);
      expect(parseCountLabel('2.69M subscribers')).toBe(2_690_000);
      expect(parseCountLabel('1.5B')).toBe(1_500_000_000);
      expect(parseCountLabel('1.2K')).toBe(1_200);
      expect(parseCountLabel('1.2万')).toBe(12_000);
      expect(parseCountLabel('1.2亿')).toBe(120_000_000);
      expect(parseCountLabel('1.2千')).toBe(1_200);
    });
  });

  describe('parseChannelInfo', () => {
    it('returns undefined when the viewModel is missing', () => {
      expect(parseChannelInfo(null)).toBeUndefined();
      expect(parseChannelInfo({})).toBeUndefined();
      expect(parseChannelInfo({ header: {} })).toBeUndefined();
      expect(parseChannelInfo({ header: { pageHeaderRenderer: { content: {} } } })).toBeUndefined();
    });

    it('extracts handle, subscriber count, video count and description', () => {
      const info = parseChannelInfo({
        header: {
          pageHeaderRenderer: {
            content: {
              pageHeaderViewModel: {
                metadata: {
                  contentMetadataViewModel: {
                    metadataRows: [
                      { metadataParts: [{ text: { simpleText: '@alpha' } }] },
                      {
                        metadataParts: [
                          { text: { runs: [{ text: '2.69' }, { text: 'M subscribers' }] } },
                        ],
                      },
                      { metadataParts: [{ text: { content: '1,234 videos' } }] },
                    ],
                  },
                },
                description: {
                  descriptionPreviewViewModel: { description: { simpleText: 'Hello channel' } },
                },
              },
            },
          },
        },
      });
      expect(info).toEqual({
        handle: '@alpha',
        subscriberCount: 2_690_000,
        videoCount: 1234,
        description: 'Hello channel',
      });
    });

    it('reads description from the content variant and ignores empty text parts', () => {
      const info = parseChannelInfo({
        header: {
          pageHeaderRenderer: {
            content: {
              pageHeaderViewModel: {
                metadata: {
                  contentMetadataViewModel: {
                    metadataRows: [
                      { metadataParts: [{ text: '' }] },
                      { metadataParts: [{ text: { simpleText: '@beta' } }] },
                    ],
                  },
                },
                description: {
                  descriptionPreviewViewModel: { description: { content: 'About beta' } },
                },
              },
            },
          },
        },
      });
      expect(info).toEqual({
        handle: '@beta',
        subscriberCount: undefined,
        videoCount: undefined,
        description: 'About beta',
      });
    });

    it('returns undefined when every field is absent', () => {
      const info = parseChannelInfo({
        header: {
          pageHeaderRenderer: {
            content: {
              pageHeaderViewModel: {
                metadata: {
                  contentMetadataViewModel: {
                    metadataRows: [{ metadataParts: [{ text: { simpleText: '' } }] }],
                  },
                },
              },
            },
          },
        },
      });
      expect(info).toBeUndefined();
    });
  });
});
