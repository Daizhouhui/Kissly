/**
 * 列表底部的状态只有三种，集中在纯函数里，避免首页、播客、观看中各自判断。
 *
 * - `page-failed`：这一页全部频道都失败，提示“继续上滑会重试”，不清空已有内容。
 * - `loading-more`：还有下一页，只提示上滑，不暴露总数上限。
 * - `end`：到顶，提示“已经到底了”。
 */
export type FeedFooterState = 'page-failed' | 'loading-more' | 'end';

export function feedFooterState(input: {
  /** 「观看中」来自历史记录，永远是到顶状态。 */
  watching: boolean;
  moreIssue: boolean;
  hasMore: boolean;
}): FeedFooterState {
  if (input.watching) return 'end';
  if (input.moreIssue) return 'page-failed';
  return input.hasMore ? 'loading-more' : 'end';
}