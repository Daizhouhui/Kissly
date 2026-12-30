import { thumbnailCandidates } from '@/src/app/screens/shared/videoThumb';

describe('thumbnailCandidates 封面候选链（W8-06e）', () => {
  it('YouTube 封面按 maxresdefault → hq720 → 原始地址降级（重复 hqdefault 去重）', () => {
    const original = 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg';
    expect(thumbnailCandidates('abc12345678', original)).toEqual([
      'https://i.ytimg.com/vi/abc12345678/maxresdefault.jpg?kissly_thumb=v2',
      'https://i.ytimg.com/vi/abc12345678/hq720.jpg?kissly_thumb=v2',
      original,
    ]);
  });

  it('无封面地址时按视频 ID 推导 maxres → hq720 → hqdefault', () => {
    expect(thumbnailCandidates('abc12345678')).toEqual([
      'https://i.ytimg.com/vi/abc12345678/maxresdefault.jpg?kissly_thumb=v2',
      'https://i.ytimg.com/vi/abc12345678/hq720.jpg?kissly_thumb=v2',
      'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg',
    ]);
  });

  it('非 YouTube 自定义封面保持原样并作为首候选，不被改写成 YouTube 地址', () => {
    const custom = 'https://example.com/poster.jpg';
    expect(thumbnailCandidates('abc12345678', custom)).toEqual([
      custom,
      'https://i.ytimg.com/vi/abc12345678/maxresdefault.jpg?kissly_thumb=v2',
      'https://i.ytimg.com/vi/abc12345678/hq720.jpg?kissly_thumb=v2',
      'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg',
    ]);
  });

  it('无封面且视频 ID 非法时返回空链（组件显示占位，不留空白块）', () => {
    expect(thumbnailCandidates('', undefined)).toEqual([]);
    expect(thumbnailCandidates('bad-id', '')).toEqual([]);
  });

  it('仅自定义封面且无合法 ID 时保留自定义地址作为唯一候选', () => {
    expect(thumbnailCandidates('bad-id', 'https://example.com/poster.jpg')).toEqual([
      'https://example.com/poster.jpg',
    ]);
  });
});
