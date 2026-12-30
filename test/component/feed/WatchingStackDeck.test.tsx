import { act, fireEvent, render, screen } from '@testing-library/react-native';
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
