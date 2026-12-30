import { fireEvent, render, screen } from '@testing-library/react-native';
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

jest.mock('expo-image', () => ({ Image: 'Image' }));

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
