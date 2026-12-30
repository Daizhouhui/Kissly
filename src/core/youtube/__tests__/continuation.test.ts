import {
  chooseContinuationToken,
  pickContinuationToken,
  readContinuation,
  scoreContinuationPath,
} from '../continuation';

describe('youtube-data continuation token parsing', () => {
  describe('readContinuation', () => {
    it('reads the legacy renderer token', () => {
      const node = {
        continuationItemRenderer: {
          continuationEndpoint: { continuationCommand: { token: 'legacy-token' } },
        },
      };
      expect(readContinuation(node)).toEqual({ token: 'legacy-token', kind: 'legacy' });
    });

    it('reads the modern innertube-command token', () => {
      const node = {
        continuationItemViewModel: {
          continuationCommand: {
            innertubeCommand: { continuationCommand: { token: 'modern-inner-token' } },
          },
        },
      };
      expect(readContinuation(node)).toEqual({ token: 'modern-inner-token', kind: 'modern' });
    });

    it('reads the modern direct token', () => {
      const node = {
        continuationItemViewModel: { continuationCommand: { token: 'modern-direct-token' } },
      };
      expect(readContinuation(node)).toEqual({ token: 'modern-direct-token', kind: 'modern' });
    });

    it('returns undefined for empty tokens and non-object nodes', () => {
      expect(
        readContinuation({
          continuationItemRenderer: {
            continuationEndpoint: { continuationCommand: { token: '' } },
          },
          continuationItemViewModel: { continuationCommand: { token: 'modern-token' } },
        }),
      ).toEqual({ token: 'modern-token', kind: 'modern' });
      expect(readContinuation({})).toBeUndefined();
      expect(readContinuation(null)).toBeUndefined();
      expect(readContinuation('text')).toBeUndefined();
    });
  });

  describe('scoreContinuationPath', () => {
    it('scores zero for empty, header and engagement-panel paths', () => {
      expect(scoreContinuationPath([])).toBe(0);
      expect(scoreContinuationPath(['header'])).toBe(0);
      expect(scoreContinuationPath(['engagementPanel', 'contents'])).toBe(0);
    });

    it('ranks the main list renderers above generic containers', () => {
      expect(scoreContinuationPath(['richGridRenderer', 'contents'])).toBe(100);
      expect(scoreContinuationPath(['playlistVideoListRenderer', 'contents'])).toBe(100);
      expect(scoreContinuationPath(['gridRenderer', 'contents'])).toBe(90);
      expect(scoreContinuationPath(['gridRenderer', 'items'])).toBe(90);
      expect(scoreContinuationPath(['itemSectionRenderer', 'contents'])).toBe(80);
      expect(scoreContinuationPath(['unknown', 'contents'])).toBe(10);
    });
  });

  describe('pickContinuationToken', () => {
    it('returns undefined when there are no candidates or all score zero', () => {
      expect(pickContinuationToken([])).toBeUndefined();
      expect(
        pickContinuationToken([{ token: 'header-token', path: ['header'], kind: 'legacy' }]),
      ).toBeUndefined();
    });

    it('picks the highest-scoring token', () => {
      const token = pickContinuationToken([
        { token: 'section-token', path: ['itemSectionRenderer', 'contents'], kind: 'legacy' },
        { token: 'grid-token', path: ['richGridRenderer', 'contents'], kind: 'modern' },
      ]);
      expect(token).toBe('grid-token');
    });

    it('breaks a score tie by the longer token', () => {
      const token = pickContinuationToken([
        { token: 'short', path: ['richGridRenderer', 'contents'], kind: 'legacy' },
        { token: 'longer-token', path: ['richGridRenderer', 'contents'], kind: 'modern' },
      ]);
      expect(token).toBe('longer-token');
    });
  });

  describe('chooseContinuationToken', () => {
    it('walks nested arrays and objects and prefers the main list token', () => {
      const data = {
        contents: [
          {
            header: {
              continuationItemRenderer: {
                continuationEndpoint: { continuationCommand: { token: 'header-token' } },
              },
            },
          },
          {
            richGridRenderer: {
              contents: [
                {
                  continuationItemViewModel: {
                    continuationCommand: {
                      innertubeCommand: { continuationCommand: { token: 'grid-token' } },
                    },
                  },
                },
              ],
            },
          },
        ],
      };
      expect(chooseContinuationToken(data)).toBe('grid-token');
    });

    it('collects modern direct tokens and ignores continuationCommand nesting', () => {
      const data = {
        itemSectionRenderer: {
          contents: [
            {
              continuationItemViewModel: {
                continuationCommand: { token: 'direct-token' },
              },
            },
          ],
        },
      };
      expect(chooseContinuationToken(data)).toBe('direct-token');
    });

    it('returns undefined for non-object payloads', () => {
      expect(chooseContinuationToken(null)).toBeUndefined();
      expect(chooseContinuationToken('text')).toBeUndefined();
      expect(chooseContinuationToken(42)).toBeUndefined();
    });
  });
});
