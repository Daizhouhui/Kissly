import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, View as MockView } from 'react-native';
import { buildAppTheme } from '@/src/ui/theme/useTheme';
import { translateApp } from '@/src/app/i18n/i18nFacade';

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

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

jest.setTimeout(20000);

describe('VideoCard 无障碍标签（W7-15）', () => {
  it('行卡可读标签含标题、频道、时长、次信息与观看进度，不重复播报', async () => {
    const onPress = jest.fn();
    await render(
      <VideoCard
        video={{
          videoId: 'v1',
          title: '测试视频标题',
          channelTitle: '频道 A',
          duration: 300,
          progress: 0.5,
          published: 1_700_000_000_000,
          thumbnail: 'https://i.ytimg.com/vi/v1/mqdefault.jpg',
        }}
        subtitle="上次观看 1 个月前"
        onPress={onPress}
      />,
    );
    const card = screen.getByRole('button', { name: /测试视频标题/ });
    const label = String(card.props.accessibilityLabel);
    expect(label).toContain('测试视频标题');
    expect(label).toContain('频道 A');
    expect(label).toContain('5:00');
    expect(label).toContain('上次观看 1 个月前');
    expect(label).toContain(t('feed.watchedPercent', { percent: 50 }));
    // 频道名只播报一次
    expect(label.indexOf('频道 A')).toBe(label.lastIndexOf('频道 A'));
  });

  it('点击卡片触发 onPress', async () => {
    const onPress = jest.fn();
    await render(
      <VideoCard
        video={{ videoId: 'v2', title: '另一个视频' }}
        onPress={onPress}
      />,
    );
    fireEvent.press(screen.getByRole('button', { name: /另一个视频/ }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('VideoCard 长按面板（W8-05-1）', () => {
  it('提供 onLongPress 时暴露 longPress 无障碍动作，触发时回调 onLongPress', async () => {
    const onLongPress = jest.fn();
    const onPress = jest.fn();
    await render(
      <VideoCard
        video={{ videoId: 'v3', title: '长按卡片' }}
        onPress={onPress}
        onLongPress={onLongPress}
      />,
    );
    const card = screen.getByRole('button', { name: /长按卡片/ });
    const actions = card.props.accessibilityActions as Array<{ name: string; label: string }>;
    expect(actions).toHaveLength(1);
    expect(actions[0].name).toBe('longPress');

    fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'longPress' } });
    expect(onLongPress).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('未提供 onLongPress 时不挂长按无障碍动作', async () => {
    await render(
      <VideoCard
        video={{ videoId: 'v4', title: '普通卡片' }}
        onPress={jest.fn()}
      />,
    );
    const card = screen.getByRole('button', { name: /普通卡片/ });
    expect(card.props.accessibilityActions).toBeUndefined();
  });
});

describe('VideoCard 右侧 ⋮ 按钮留白（P1 首页列表返工）', () => {
  it.each(['row', 'grid', 'large'] as const)(
    '%s 布局未传 onMenu 时文本列不预留 40dp 右内边距',
    async (variant) => {
      await render(
        <VideoCard
          variant={variant}
          video={{ videoId: `no-menu-${variant}`, title: `无菜单${variant}` }}
          onPress={jest.fn()}
        />,
      );
      const body = screen.getByText(`无菜单${variant}`).parent;
      const style = StyleSheet.flatten(body?.props.style);
      expect(style.paddingRight ?? 0).toBe(0);
    },
  );

  it('传 onMenu 时渲染 ⋮ 按钮并为文本列保留 40dp 右内边距', async () => {
    const onMenu = jest.fn();
    await render(
      <VideoCard
        variant="row"
        video={{ videoId: 'with-menu', title: '有菜单卡片' }}
        onPress={jest.fn()}
        onMenu={onMenu}
        menuLabel="更多操作"
      />,
    );
    const body = screen.getByText('有菜单卡片').parent;
    expect(StyleSheet.flatten(body?.props.style).paddingRight).toBe(40);
    const menuButton = screen.getByRole('button', { name: '更多操作' });
    fireEvent.press(menuButton);
    expect(onMenu).toHaveBeenCalledTimes(1);
  });
});

describe('VideoCard 缩略图兜底（W8-06e）', () => {
  const hidden = { includeHiddenElements: true };

  it('图片带 memory-disk 缓存、渐显过渡与 cover 裁剪，复用 recyclingKey', async () => {
    await render(
      <VideoCard video={{ videoId: 'abc12345678', title: '缓存与过渡' }} onPress={jest.fn()} />,
    );
    const img = screen.getByTestId('video-card-thumb', hidden);
    expect(img.props.cachePolicy).toBe('memory-disk');
    expect(img.props.transition).toMatchObject({ duration: 250 });
    expect(img.props.contentFit).toBe('cover');
    expect(img.props.recyclingKey).toBe('abc12345678');
  });

  it('非 YouTube 封面不被改写，作为首候选加载', async () => {
    const custom = 'https://example.com/poster.jpg';
    await render(
      <VideoCard
        video={{ videoId: 'abc12345678', title: '自定义封面', thumbnail: custom }}
        onPress={jest.fn()}
      />,
    );
    const img = screen.getByTestId('video-card-thumb', hidden);
    expect(img.props.source.uri).toBe(custom);
  });

  it('onError 逐级切换候选，全部失败后显示错误占位且不留空白块', async () => {
    await render(
      <VideoCard video={{ videoId: 'abc12345678', title: '降级链' }} onPress={jest.fn()} />,
    );
    let img = screen.getByTestId('video-card-thumb', hidden);
    const firstUri = img.props.source.uri;
    expect(firstUri).toContain('maxresdefault');

    await fireEvent(img, 'error', { nativeEvent: { error: '404' } });
    img = screen.getByTestId('video-card-thumb', hidden);
    expect(img.props.source.uri).not.toBe(firstUri);
    expect(img.props.source.uri).toContain('hq720');

    await fireEvent(img, 'error', { nativeEvent: { error: '404' } });
    img = screen.getByTestId('video-card-thumb', hidden);
    expect(img.props.source.uri).toContain('hqdefault');

    await fireEvent(img, 'error', { nativeEvent: { error: '404' } });
    expect(screen.queryByTestId('video-card-thumb', hidden)).toBeNull();
    expect(screen.getByTestId('video-card-thumb-fallback', hidden)).toBeTruthy();
  });

  it('卡片本体不绑定滚动动画缩放（transform 仅为静态数值）', async () => {
    await render(<VideoCard video={{ videoId: 'v-scale', title: '不缩放卡片' }} onPress={jest.fn()} />);
    const card = screen.getByRole('button', { name: /不缩放卡片/ });
    const cardStyle = StyleSheet.flatten(card.props?.style ?? {});
    const transforms = Array.isArray(cardStyle.transform) ? cardStyle.transform : [];
    for (const entry of transforms) {
      expect(typeof entry?.scale).toBe('number');
    }
  });

  it('P1-1 时长角标文字取 onOverlay 固定反白 token；dark 板 onOverlay 恒为 #FFFFFF 不翻转', async () => {
    const light = buildAppTheme('light', 'blue', 'subtle');
    const dark = buildAppTheme('dark', 'blue', 'subtle');
    expect(light.colors.onOverlay).toBe('#FFFFFF');
    expect(dark.colors.onOverlay).toBe('#FFFFFF');
    await render(
      <VideoCard
        variant="grid"
        video={{ videoId: 'v-on-overlay', title: '角标前景', duration: 300 }}
        onPress={jest.fn()}
      />,
    );
    const cap = screen.getByText('5:00');
    expect(StyleSheet.flatten(cap.props.style).color).toBe(light.colors.onOverlay);
  });

  it('videoId 变化时重置候选索引与失败状态，不复用其他视频的失败占位', async () => {
    const { rerender } = await render(
      <VideoCard video={{ videoId: 'abc12345678', title: '旧视频' }} onPress={jest.fn()} />,
    );
    await fireEvent(screen.getByTestId('video-card-thumb', hidden), 'error', {
      nativeEvent: { error: '404' },
    });

    await rerender(
      <VideoCard video={{ videoId: 'xyz98765432', title: '新视频' }} onPress={jest.fn()} />,
    );
    const img = screen.getByTestId('video-card-thumb', hidden);
    expect(img.props.source.uri).toContain('xyz98765432');
    expect(screen.queryByTestId('video-card-thumb-fallback', hidden)).toBeNull();
  });
});
