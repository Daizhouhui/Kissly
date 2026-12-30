import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, View as MockView } from 'react-native';
import { buildAppTheme } from '@/src/ui/theme/useTheme';
import { FONT_WEIGHT } from '@/src/core/foundation/tokens';

jest.mock('@/src/ui/theme/useTheme', () => {
  const actual = jest.requireActual('@/src/ui/theme/useTheme');
  return {
    ...actual,
    useTheme: () => actual.buildAppTheme('light', 'blue', 'subtle'),
  };
});

jest.mock('@/src/app/i18n/useI18n', () => {
  const { translateApp } = jest.requireActual('@/src/app/i18n/i18nFacade');
  return {
    useI18n: () => ({
      lang: 'zh-CN',
      t: (key: string, vars?: Record<string, unknown>) =>
        translateApp('zh-CN', key as never, vars as never),
    }),
  };
});

jest.mock('expo-image', () => ({
  Image: (props: Record<string, unknown>) => <MockView {...props} />,
}));

import { VideoCard } from '@/src/app/screens/shared/VideoCard';

const theme = buildAppTheme('light', 'blue', 'subtle');

type HostNode = {
  type?: unknown;
  props?: Record<string, unknown>;
  children?: HostNode[];
  parent?: HostNode | null;
};

function kidsOf(node: HostNode): HostNode[] {
  const internal = Array.isArray(node.children) ? node.children : [];
  const fromProps = Array.isArray(node.props?.children) ? node.props!.children! : [];
  return [...internal, ...fromProps];
}

function flatten(style: unknown): Record<string, unknown> {
  return (StyleSheet.flatten(style ?? {}) ?? {}) as Record<string, unknown>;
}

/** 从 root BFS，定位指定 testID 宿主节点并向上取首个命中样式谓词的祖先。 */
function ancestorByTestId(
  root: HostNode,
  testID: string,
  pred: (s: Record<string, unknown>) => boolean,
) {
  const queue: HostNode[] = [root];
  let target: HostNode | null = null;
  while (queue.length > 0) {
    const node = queue.shift()!;
    if (node.props?.testID === testID) {
      target = node;
      break;
    }
    kidsOf(node).forEach((kid) => {
      if (kid && typeof kid === 'object') {
        kid.parent = node;
        queue.push(kid);
      }
    });
  }
  let cur = target;
  while (cur) {
    const s = flatten(cur.props?.style);
    if (pred(s)) return cur;
    cur = cur.parent ?? null;
  }
  return null;
}

/** 收集所有带 numberOfLines 的文本节点（标题/译文/频道/元信息行）。 */
type TextHost = HostNode & { props: Record<string, unknown> };

function textNodes(root: HostNode): TextHost[] {
  const hits: TextHost[] = [];
  const queue: HostNode[] = [root];
  while (queue.length > 0) {
    const node = queue.shift()!;
    if (node.props && typeof node.props.numberOfLines === 'number') {
      hits.push(node as TextHost);
    }
    kidsOf(node).forEach((kid) => {
      if (kid && typeof kid === 'object') queue.push(kid);
    });
  }
  return hits;
}

/** 收集样式颜色命中目标色的宿主节点（定位元信息/频道行，避免与时长角标文案撞车）。 */
function nodesByColor(root: HostNode, color: string): HostNode[] {
  const hits: HostNode[] = [];
  const queue: HostNode[] = [root];
  while (queue.length > 0) {
    const node = queue.shift()!;
    const s = flatten(node.props?.style);
    if (s.color === color) hits.push(node);
    kidsOf(node).forEach((kid) => {
      if (kid && typeof kid === 'object') queue.push(kid);
    });
  }
  return hits;
}

jest.setTimeout(20000);

const THUMB = 'https://i.ytimg.com/vi/abc12345678/maxresdefault.jpg';

describe('VideoCard 视觉契约（W9-04）', () => {
  describe('列表布局 row', () => {
    it('标题 2 行 16/22 半粗；频道 1 行 13 textSecondary；元信息 12.5 textTertiary 且不重复频道', async () => {
      await render(
        <VideoCard
          video={{
            videoId: 'abc12345678',
            title: '列表卡片标题',
            channelTitle: '频道 A',
            duration: 300,
            progress: 0.5,
            published: 1_700_000_000_000,
            thumbnail: THUMB,
          }}
          subtitle="上次观看 1 个月前"
          onPress={jest.fn()}
        />,
      );

      const title = screen.getByText('列表卡片标题');
      const titleStyle = flatten(title.props.style);
      expect(title.props.numberOfLines).toBe(2);
      expect(titleStyle.fontSize).toBe(16);
      expect(titleStyle.lineHeight).toBe(22);
      expect(titleStyle.fontWeight).toBe(FONT_WEIGHT.semibold);

      const channel = screen.getByText('频道 A');
      const channelStyle = flatten(channel.props.style);
      expect(channel.props.numberOfLines).toBe(1);
      expect(channelStyle.fontSize).toBe(13);
      expect(channelStyle.color).toBe(theme.colors.textSecondary);

      const metaNodes = nodesByColor(screen.root as HostNode, theme.colors.textTertiary);
      expect(metaNodes.length).toBeGreaterThan(0);
      const metaStyle = flatten(metaNodes[0].props!.style);
      expect(metaStyle.fontSize).toBe(12.5);
      expect(metaStyle.color).toBe(theme.colors.textTertiary);
      expect(String(metaNodes[0].props!.children)).not.toContain('频道 A');
      expect(String(metaNodes[0].props!.children)).toContain('上次观看 1 个月前');
    });

    it('宽幅缩略图 16:9、圆角 14；无时长/发布时间/译文时不渲染空元信息行', async () => {
      await render(
        <VideoCard
          video={{
            videoId: 'abc12345678',
            title: '极简卡片',
            channelTitle: '频道 B',
            thumbnail: THUMB,
          }}
          onPress={jest.fn()}
        />,
      );
      const thumb = ancestorByTestId(
        screen.root as HostNode,
        'video-card-thumb',
        (s) => typeof s.aspectRatio === 'number' || typeof s.width === 'number',
      );
      expect(thumb).toBeTruthy();
      const thumbStyle = flatten(thumb!.props!.style);
      expect(thumbStyle.aspectRatio).toBeCloseTo(16 / 9, 3);
      expect(thumbStyle.borderRadius).toBe(14);

      expect(screen.queryByText(/·/)).toBeNull();
    });

    it('方形播客变体保持 108×108、圆角 14，不被宽幅比例改动影响', async () => {
      await render(
        <VideoCard
          thumbShape="square"
          video={{
            videoId: 'abc12345678',
            title: '播客方形卡',
            channelTitle: '频道 C',
            thumbnail: THUMB,
          }}
          onPress={jest.fn()}
        />
      );
      const thumb = ancestorByTestId(
        screen.root as HostNode,
        'video-card-thumb',
        (s) => typeof s.width === 'number' && s.width === 108,
      );
      expect(thumb).toBeTruthy();
      const thumbStyle = flatten(thumb!.props!.style);
      expect(thumbStyle.width).toBe(108);
      expect(thumbStyle.height).toBe(108);
      expect(thumbStyle.borderRadius).toBe(14);
    });
  });

  describe('网格布局 grid', () => {
    it('缩略图 16:9 圆角 14；标题 2 行 14/19 半粗；频道 1 行 12.5 textSecondary；元信息 1 行', async () => {
      await render(
        <VideoCard
          variant="grid"
          video={{
            videoId: 'abc12345678',
            title: '网格卡片标题两行',
            channelTitle: '频道 D',
            duration: 456,
            thumbnail: THUMB,
          }}
          onPress={jest.fn()}
        />
      );

      const title = screen.getByText('网格卡片标题两行');
      const titleStyle = flatten(title.props.style);
      expect(title.props.numberOfLines).toBe(2);
      expect(titleStyle.fontSize).toBe(14);
      expect(titleStyle.lineHeight).toBe(19);
      expect(titleStyle.fontWeight).toBe(FONT_WEIGHT.semibold);

      const channel = screen.getByText('频道 D');
      const channelStyle = flatten(channel.props.style);
      expect(channel.props.numberOfLines).toBe(1);
      expect(channelStyle.fontSize).toBe(12.5);
      expect(channelStyle.color).toBe(theme.colors.textSecondary);

      const thumb = ancestorByTestId(
        screen.root as HostNode,
        'video-card-thumb',
        (s) => typeof s.aspectRatio === 'number',
      );
      const thumbStyle = flatten(thumb!.props!.style);
      expect(thumbStyle.aspectRatio).toBeCloseTo(16 / 9, 3);
      expect(thumbStyle.borderRadius).toBe(14);
    });
  });

  describe('大图布局 large', () => {
    it('全宽缩略图 16:9 圆角 18；标题最多 3 行 17/24 半粗；频道 13、元信息 12.5 层次分明', async () => {
      await render(
        <VideoCard
          variant="large"
          video={{
            videoId: 'abc12345678',
            title: '大图卡片标题可以写到第三行仍然清晰可读的长标题文案',
            channelTitle: '频道 E',
            duration: 789,
            published: 1_700_000_000_000,
            thumbnail: THUMB,
          }}
          onPress={jest.fn()}
        />
      );

      const title = screen.getByText(/大图卡片标题/);
      const titleStyle = flatten(title.props.style);
      expect(title.props.numberOfLines).toBe(3);
      expect(titleStyle.fontSize).toBe(17);
      expect(titleStyle.lineHeight).toBe(24);
      expect(titleStyle.fontWeight).toBe(FONT_WEIGHT.semibold);

      const channel = screen.getByText('频道 E');
      const channelStyle = flatten(channel.props.style);
      expect(channelStyle.fontSize).toBe(13);
      expect(channelStyle.color).toBe(theme.colors.textSecondary);

      const metaNodes = nodesByColor(screen.root as HostNode, theme.colors.textTertiary);
      expect(metaNodes.length).toBeGreaterThan(0);
      const metaStyle = flatten(metaNodes[0].props!.style);
      expect(metaStyle.fontSize).toBe(12.5);
      expect(metaStyle.color).toBe(theme.colors.textTertiary);

      const thumb = ancestorByTestId(
        screen.root as HostNode,
        'video-card-thumb',
        (s) => typeof s.aspectRatio === 'number',
      );
      const thumbStyle = flatten(thumb!.props!.style);
      expect(thumbStyle.aspectRatio).toBeCloseTo(16 / 9, 3);
      expect(thumbStyle.borderRadius).toBe(18);
    });
  });

  describe('文本截断契约（W10-03）', () => {
    it('row：标题/译文 2 行、频道 1 行；规范 tail 省略，文本可收缩不半字裁切', async () => {
      await render(
        <VideoCard
          video={{
            videoId: 'v-row',
            title: '行卡标题文案',
            secondaryTitle: '行卡译文内容',
            channelTitle: '频道 A',
            duration: 300,
            published: 1_700_000_000_000,
            thumbnail: THUMB,
          }}
          onPress={jest.fn()}
        />,
      );
      const texts = textNodes(screen.root as HostNode);
      expect(texts.length).toBeGreaterThanOrEqual(4);
      for (const node of texts) {
        expect(node.props.ellipsizeMode).toBe('tail');
        expect(flatten(node.props.style).flexShrink).toBe(1);
      }
      const title = texts.find((n) => String(n.props.children).includes('行卡标题'))!;
      const secondary = texts.find((n) => String(n.props.children).includes('行卡译文'))!;
      expect(title.props.numberOfLines).toBe(2);
      expect(secondary.props.numberOfLines).toBe(2);
    });

    it('grid：标题 2 行、译文/频道各 1 行；规范 tail 省略，文本可收缩不半字裁切', async () => {
      await render(
        <VideoCard
          variant="grid"
          video={{
            videoId: 'v-grid',
            title: '网格标题两行',
            secondaryTitle: '网格译文一行',
            channelTitle: '频道 D',
            duration: 456,
            thumbnail: THUMB,
          }}
          onPress={jest.fn()}
        />,
      );
      const texts = textNodes(screen.root as HostNode);
      for (const node of texts) {
        expect(node.props.ellipsizeMode).toBe('tail');
        expect(flatten(node.props.style).flexShrink).toBe(1);
      }
      const title = texts.find((n) => String(n.props.children).includes('网格标题'))!;
      const secondary = texts.find((n) => String(n.props.children).includes('网格译文'))!;
      expect(title.props.numberOfLines).toBe(2);
      expect(secondary.props.numberOfLines).toBe(1);
    });

    it('large：标题 3 行、译文 2 行；规范 tail 省略，文本可收缩不半字裁切', async () => {
      await render(
        <VideoCard
          variant="large"
          video={{
            videoId: 'v-large',
            title: '大图标题写到第三行',
            secondaryTitle: '大图译文两行以内',
            channelTitle: '频道 E',
            duration: 789,
            published: 1_700_000_000_000,
            thumbnail: THUMB,
          }}
          onPress={jest.fn()}
        />,
      );
      const texts = textNodes(screen.root as HostNode);
      for (const node of texts) {
        expect(node.props.ellipsizeMode).toBe('tail');
        expect(flatten(node.props.style).flexShrink).toBe(1);
      }
      const title = texts.find((n) => String(n.props.children).includes('大图标题'))!;
      const secondary = texts.find((n) => String(n.props.children).includes('大图译文'))!;
      expect(title.props.numberOfLines).toBe(3);
      expect(secondary.props.numberOfLines).toBe(2);
    });
  });

  describe('交互契约回归（W9-04 视觉改动不破坏）', () => {
    it('grid 卡片点击仍触发 onPress；提供 onLongPress 时暴露 longPress 读屏动作', async () => {
      const onPress = jest.fn();
      const onLongPress = jest.fn();
      await render(
        <VideoCard
          variant="grid"
          video={{ videoId: 'abc12345678', title: '交互回归卡', thumbnail: THUMB }}
          onPress={onPress}
          onLongPress={onLongPress}
        />
      );
      const card = screen.getByRole('button', { name: /交互回归卡/ });
      fireEvent.press(card);
      expect(onPress).toHaveBeenCalledTimes(1);

      const actions = card.props.accessibilityActions as Array<{ name: string }>;
      expect(actions.some((a) => a.name === 'longPress')).toBe(true);
      fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'longPress' } });
      expect(onLongPress).toHaveBeenCalledTimes(1);
      expect(onPress).toHaveBeenCalledTimes(1);
    });
  });
});
