import { videoThumbnailCandidates } from '@/src/core/library/videoThumbnails';

const YT_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * 卡片封面候选链（按清晰度从高到低降级）。
 *
 * - YouTube 原始封面：maxresdefault → hq720 → 原始地址 → hqdefault；
 * - 非 YouTube 自定义封面保持原样并作为首候选；
 * - 无封面地址且视频 ID 非法时返回空数组，由组件渲染错误占位。
 *
 * 候选顺序与去重规则复用 core/library/videoThumbnails，展示层只补 ID 合法性兜底。
 */
export function thumbnailCandidates(videoId: string, thumbnail?: string): string[] {
  const id = String(videoId ?? '').trim();
  const preferred = String(thumbnail ?? '').trim();
  const hasValidId = YT_VIDEO_ID.test(id);
  if (!preferred && !hasValidId) return [];
  return videoThumbnailCandidates(hasValidId ? id : '', preferred);
}
