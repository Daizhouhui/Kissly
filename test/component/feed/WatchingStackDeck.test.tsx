import type { ReactElement } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { buildAppTheme } from '@/src/ui/theme/useTheme';
import type { VideoItem } from '@/src/core/library';

jest.mock('@/src/ui/theme/useTheme', () => {
  const actual = jest.requireActual('@/src/ui/theme/useTheme');
  return {
    ...actual,
    useTheme: () => actual.buildAppTheme('light', 'blue', 'subtle'),
  };
});

jest.mock('@/src/app/i18n/useI18n', () => {
  const { translateApp: translate } = jest.requireActual('@/src/app/i18n/i18nFacade');
  return {
    useI18n: () => ({
      lang: 'zh-CN',
      t: (key: string, vars?: Record<string, unknown>) =>
        translate('zh-CN', key as never, vars as never),
    }),
  };
});

jest.mock('expo-image', () => ({ Image: 'Image' }));

afterEach(() => {
  cleanup();
});

import {
  WatchingStackDeck,
  watchedPercent,
  remainingMinutes,
} from '@/src/app/screens/feed/WatchingStackDeck';

const lightTheme = buildAppTheme('light', 'blue', 'subtle');

jest.setTimeout(20000);

function makeVideo(id: string, title: string, duration?: number): VideoItem {
  return {
    videoId: id,
    title,
    channelId: `ch-${id}`,
    channelTitle: '频道',
    published: 1_700_000_000_000,
    thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    duration,
  };
}

function history(progress: number, resumeAt?: number) {
  return { progress, resumeAt };
}

describe('WatchingStackDeck 纯函数', () => {
  it('watchedPercent 把进度分数钳制为 0-100 整数', () => {
    expect(watchedPercent(0.5)).toBe(50);
    expect(watchedPercent(1.2)).toBe(100);
    expect(watchedPercent(-0.3)).toBe(0);
    expect(watchedPercent(undefined)).toBe(0);
  });

  it('remainingMinutes 计算剩余分钟，无 duration / 无进度时返回 null', () => {
    expect(remainingMinutes(600, 0.5)).toBe(5);
    expect(remainingMinutes(300, 0.25)).toBe(4);
    expect(remainingMinutes(60, 0.9)).toBe(1);
    expect(remainingMinutes(undefined, 0.5)).toBeNull();
    expect(remainingMinutes(600, undefined)).toBeNull();
    expect(remainingMinutes(600, 0)).toBeNull();
  });
});

describe('WatchingStackDeck 渲染', () => {
  it('无观看条目时整块返回 null，不渲染主卡或幽灵层', async () => {
    await render(
      <WatchingStackDeck watching={[]} historyById={new Map()} onOpenVideo={() => {}} />,
    );
    expect(screen.queryByTestId('watching-main-card')).toBeNull();
    expect(screen.queryByTestId('watching-ghost-1')).toBeNull();
    expect(screen.queryByTestId('watching-ghost-2')).toBeNull();
  });

  it('单条观看记录：渲染主卡 + 固定 2 层幽灵层', async () => {
    const item = makeVideo('v1', 'Seth Rollins to the RESCUE', 2700);
    await render(
      <WatchingStackDeck
        watching={[item]}
        historyById={new Map([['v1', history(0.4)]])}
        onOpenVideo={() => {}}
      />,
    );
    expect(screen.getByTestId('watching-main-card')).toBeTruthy();
    expect(screen.getByText('Seth Rollins to the RESCUE')).toBeTruthy();
    expect(
      screen.getByTestId('watching-ghost-1', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(
      screen.getByTestId('watching-ghost-2', { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('A13 横滑容器左右内边距对称，末页不被额外右内边距压缩', async () => {
    const item = makeVideo('v1', '对称内边距', 2700);
    await render(
      <WatchingStackDeck
        watching={[item]}
        historyById={new Map([['v1', history(0.4)]])}
        onOpenVideo={() => {}}
      />,
    );
    const wrap = screen.getByTestId('watching-stack-wrap');
    const style = StyleSheet.flatten(wrap.props.style);
    expect(style.paddingHorizontal).toBe(20);
    // A13：移除了叠加的额外右内边距，左右对称
    expect(style.paddingRight).toBeUndefined();
  });

  it('多条观看记录时幽灵层仍只画 2 层，不随条目增多', async () => {
    const items = [
      makeVideo('v1', '第一条'),
      makeVideo('v2', '第二条'),
      makeVideo('v3', '第三条'),
    ];
    await render(
      <WatchingStackDeck
        watching={items}
        historyById={new Map(items.map((v) => [v.videoId, history(0.3)]))}
        onOpenVideo={() => {}}
      />,
    );
    expect(
      screen.getByTestId('watching-ghost-1', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(
      screen.getByTestId('watching-ghost-2', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.queryByTestId('watching-ghost-3')).toBeNull();
  });

  it('点击主卡触发 onOpenVideo 并带上对应 videoId 的条目', async () => {
    const onOpenVideo = jest.fn();
    const item = makeVideo('v9', '目标视频', 1800);
    await render(
      <WatchingStackDeck
        watching={[item]}
        historyById={new Map([['v9', history(0.6)]])}
        onOpenVideo={onOpenVideo}
      />,
    );
    fireEvent.press(screen.getByTestId('watching-main-card'));
    expect(onOpenVideo).toHaveBeenCalledTimes(1);
    expect(onOpenVideo).toHaveBeenCalledWith(item);
  });

  it('幽灵层不拦截触摸、不进入无障碍焦点/读屏，也没有 onPress', async () => {
    const item = makeVideo('v1', '幽灵层测试', 1800);
    await render(
      <WatchingStackDeck
        watching={[item]}
        historyById={new Map([['v1', history(0.6)]])}
        onOpenVideo={() => {}}
      />,
    );
    for (const ghostId of ['watching-ghost-1', 'watching-ghost-2']) {
      const ghost = screen.getByTestId(ghostId, { includeHiddenElements: true });
      expect(ghost.props.pointerEvents).toBe('none');
      expect(ghost.props.accessibilityElementsHidden).toBe(true);
      expect(ghost.props.importantForAccessibility).toBe('no-hide-descendants');
      expect(ghost.props.onPress).toBeUndefined();
    }
  });

  it('P1-1 剩余 pill 前景取 onOverlay 固定反白 token；dark 板恒白不翻转', async () => {
    const dark = buildAppTheme('dark', 'blue', 'subtle');
    expect(dark.colors.onOverlay).toBe('#FFFFFF');
    const item = makeVideo('v-on-overlay', '遮罩前景', 2700);
    await render(
      <WatchingStackDeck
        watching={[item]}
        historyById={new Map([['v-on-overlay', history(0.4)]])}
        onOpenVideo={() => {}}
      />,
    );
    const pillText = screen.getByText('剩 27 分钟');
    expect(StyleSheet.flatten(pillText.props.style).color).toBe(
      lightTheme.colors.onOverlay,
    );
    expect(lightTheme.colors.onOverlay).toBe('#FFFFFF');
  });

  it('有剩余时长时右侧 pill 展示剩余分钟；无剩余时长时退化为已看百分比 + 缩略图细轨', async () => {
    const withDuration = makeVideo('v1', '有剩余时长', 2700);
    const noDuration = makeVideo('v2', '无时长记录');
    const onOpenVideo = jest.fn();
    const view = await render(
      <WatchingStackDeck
        watching={[withDuration]}
        historyById={new Map([['v1', history(0.4)]])}
        onOpenVideo={onOpenVideo}
      />,
    );
    expect(screen.getByText('剩 27 分钟')).toBeTruthy();
    expect(screen.queryByText('已看 40%')).toBeNull();

    await view.rerender(
      <WatchingStackDeck
        watching={[noDuration]}
        historyById={new Map([['v2', history(0.72)]])}
        onOpenVideo={onOpenVideo}
      />,
    );
    expect(screen.getByText('已看 72%')).toBeTruthy();
    expect(screen.queryByText(/分钟/)).toBeNull();
  });

  it('提供 onLongPressVideo 时主卡暴露 longPress 无障碍动作，长按回调对应条目；点击仍续播', async () => {
    const onLongPressVideo = jest.fn();
    const onOpenVideo = jest.fn();
    const item = makeVideo('v8', '长按叠放卡', 1800);
    await render(
      <WatchingStackDeck
        watching={[item]}
        historyById={new Map([['v8', history(0.6)]])}
        onOpenVideo={onOpenVideo}
        onLongPressVideo={onLongPressVideo}
      />,
    );
    const card = screen.getByTestId('watching-main-card');
    const actions = card.props.accessibilityActions as Array<{ name: string }>;
    expect(actions.some((action) => action.name === 'longPress')).toBe(true);

    await act(async () => {
      fireEvent(card, 'longPress');
    });
    expect(onLongPressVideo).toHaveBeenCalledWith(item);

    fireEvent.press(card);
    expect(onOpenVideo).toHaveBeenCalledWith(item);
  });

  it('未提供 onLongPressVideo 时不挂长按无障碍动作', async () => {
    const item = makeVideo('v7', '普通叠放卡', 1800);
    await render(
      <WatchingStackDeck
        watching={[item]}
        historyById={new Map([['v7', history(0.6)]])}
        onOpenVideo={() => {}}
      />,
    );
    const card = screen.getByTestId('watching-main-card');
    expect(card.props.accessibilityActions).toBeUndefined();
  });

  it('主卡与幽灵层背景分别使用 card / skeleton wash 主题 token，不写死色值', async () => {
    const item = makeVideo('v1', '主题 token 测试', 1800);
    await render(
      <WatchingStackDeck
        watching={[item]}
        historyById={new Map([['v1', history(0.6)]])}
        onOpenVideo={() => {}}
      />,
    );
    const main = screen.getByTestId('watching-main-card');
    const ghost = screen.getByTestId('watching-ghost-1', {
      includeHiddenElements: true,
    });
    const mainBg = Array.isArray(main.props.style)
      ? main.props.style.find((s: { backgroundColor?: string }) => s?.backgroundColor)
      : main.props.style;
    const ghostBg = Array.isArray(ghost.props.style)
      ? ghost.props.style.find((s: { backgroundColor?: string }) => s?.backgroundColor)
      : ghost.props.style;
    expect(mainBg.backgroundColor).toBe(lightTheme.colors.card);
    expect(ghostBg.backgroundColor).toBe(lightTheme.colors.skeleton);
  });

  it('主卡与幽灵层圆角对齐 16（Trancy 参考）', async () => {
    const item = makeVideo('v1', '圆角对齐测试', 1800);
    await render(
      <WatchingStackDeck
        watching={[item]}
        historyById={new Map([['v1', history(0.6)]])}
        onOpenVideo={() => {}}
      />,
    );
    const main = screen.getByTestId('watching-main-card');
    const ghost = screen.getByTestId('watching-ghost-1', {
      includeHiddenElements: true,
    });
    expect(StyleSheet.flatten(main.props.style).borderRadius).toBe(16);
    expect(StyleSheet.flatten(ghost.props.style).borderRadius).toBe(16);
  });
});

describe('WatchingStackDeck 横滑分页（W10-03）', () => {
  function makeItems() {
    return [
      makeVideo('v1', '第一条视频标题', 2700),
      makeVideo('v2', '第二条视频标题', 1800),
      makeVideo('v3', '第三条视频标题', 1200),
    ];
  }

  async function renderDeck(node: ReactElement) {
    // RTL render 内部已自带 act，外层不再嵌套 act，避免 act 作用域残留污染下一用例挂载
    await render(node);
  }

  it('渲染横向分页列表；首屏主卡展示第一条，非当前页隐藏于读屏焦点树', async () => {
    const items = makeItems();
    await renderDeck(
      <WatchingStackDeck
        watching={items}
        historyById={new Map(items.map((v) => [v.videoId, history(0.3)]))}
        onOpenVideo={() => {}}
      />,
    );
    const list = screen.getByTestId('watching-deck-list');
    expect(list.props.horizontal).toBe(true);
    expect(list.props.pagingEnabled).toBe(true);
    // 嵌套在竖向 Feed 列表内：Android 允许嵌套滚动，iOS 方向锁定不抢竖向手势
    expect(list.props.nestedScrollEnabled).toBe(true);
    expect(list.props.directionalLockEnabled).toBe(true);

    expect(screen.getByText('第一条视频标题')).toBeTruthy();
    expect(screen.queryByText('第二条视频标题', { includeHiddenElements: true })).toBeTruthy();
    const inactive = screen.getByTestId('watching-card-page-1', { includeHiddenElements: true });
    expect(inactive.props.accessibilityElementsHidden).toBe(true);
    expect(inactive.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('onLayout 后按视口实测宽度固定每页宽度，避免横向百分比分页错位', async () => {
    const items = makeItems();
    await renderDeck(
      <WatchingStackDeck
        watching={items}
        historyById={new Map(items.map((v) => [v.videoId, history(0.3)]))}
        onOpenVideo={() => {}}
      />,
    );
    const list = screen.getByTestId('watching-deck-list');
    await act(async () => {
      list.props.onLayout?.({
        nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 200 } },
      });
    });
    const main = screen.getByTestId('watching-main-card');
    const page = main.parent;
    expect(page).not.toBeNull();
    expect(StyleSheet.flatten(page?.props.style).width).toBe(360);
  });

  it('单条记录只渲染一个卡片页，不出现额外空滑页；幽灵层仍为固定 2 层', async () => {
    const item = makeVideo('v1', '单条记录', 1800);
    await renderDeck(
      <WatchingStackDeck
        watching={[item]}
        historyById={new Map([['v1', history(0.6)]])}
        onOpenVideo={() => {}}
      />,
    );
    expect(screen.getByTestId('watching-main-card')).toBeTruthy();
    expect(screen.queryByTestId('watching-card-page-1')).toBeNull();
    expect(screen.getByTestId('watching-ghost-1', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('watching-ghost-2', { includeHiddenElements: true })).toBeTruthy();
  });
});
