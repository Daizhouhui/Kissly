/**
 * 视频流的一行。
 *
 * 单独成组件并 memo：列表滚动、页签切换、无关 store 更新引起的父级重渲染，
 * 只要这一行的数据和回调没变，就不会再进 React 渲染流程。
 * 之前这层是写在 renderItem 里的内联 JSX，并且给 VideoCard 传了
 * `{ ...item }` 新建对象，memo 形同虚设，每帧都在重算。
 */

import { memo } from 'react';
import { GestureResponderEvent, View } from 'react-native';

import { FeedRow } from '../core/feed/feedSelectors';
import { DiscoverLayout, VideoItem } from '../core/types';
import { LayoutSettleView } from './feed/LayoutSettleView';
import { VideoCard, VideoCardVariant } from './VideoCard';

export type FeedRowViewProps = {
  row: FeedRow;
  layout: DiscoverLayout;
  /** 这一行在列表里的位置，布局切换时用来算落位错峰。 */
  rowIndex: number;
  /** 最近一次切换布局的时间戳；0 表示还没切过。 */
  settleAt: number;
  /** 点击整行。悬停/点击判定都在页面侧，这里只转发。 */
  onOpen: (item: VideoItem) => void;
  onLongPress: (item: VideoItem, event: GestureResponderEvent) => void;
};

function variantOf(layout: DiscoverLayout): VideoCardVariant {
  if (layout === 'grid') return 'grid';
  if (layout === 'large') return 'large';
  return 'list';
}

function FeedRowViewBase({
  row,
  layout,
  rowIndex,
  settleAt,
  onOpen,
  onLongPress,
}: FeedRowViewProps) {
  const isGrid = layout === 'grid';
  const variant = variantOf(layout);
  const single = row.items.length === 1;

  return (
    <LayoutSettleView
      settleAt={settleAt}
      rowIndex={rowIndex}
      style={isGrid ? { flexDirection: 'row', gap: 12 } : undefined}
    >
      {row.items.map((item) => (
        <View
          key={item.videoId}
          style={{
            flex: isGrid ? (single ? 0 : 1) : undefined,
            width: isGrid ? (single ? '48%' : undefined) : '100%',
            minWidth: 0,
            marginBottom: 2,
          }}
        >
          <VideoCard
            item={item}
            variant={variant}
            bleed={layout === 'list' ? 20 : 0}
            onPress={() => onOpen(item)}
            onLongPress={(event) => onLongPress(item, event)}
          />
        </View>
      ))}
    </LayoutSettleView>
  );
}

export const FeedRowView = memo(FeedRowViewBase);