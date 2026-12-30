import { fireEvent, render, screen } from '@testing-library/react-native';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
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

import { WatchingStackDeck } from '@/src/app/screens/feed/WatchingStackDeck';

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

function history(progress: number) {
  return { progress };
}

function scrollEvent(x: number, width: number) {
  return {
    nativeEvent: {
      contentOffset: { x, y: 0 },
      layoutMeasurement: { width, height: 0 },
      contentSize: { width: 0, height: 0 },
    },
  } as NativeSyntheticEvent<NativeScrollEvent>;
}

function makeItems() {
  return [
    makeVideo('v1', '第一条视频标题', 2700),
    makeVideo('v2', '第二条视频标题', 1800),
    makeVideo('v3', '第三条视频标题', 1200),
  ];
}

describe('WatchingStackDeck 横滑分页-切换到当前卡（W10-03）', () => {
  it('滑动到第二条后，主卡标题与点击/长按回调都作用于当前卡', async () => {
    const onOpenVideo = jest.fn();
    const onLongPressVideo = jest.fn();
    const items = makeItems();
    await render(
      <WatchingStackDeck
        watching={items}
        historyById={new Map(items.map((v) => [v.videoId, history(0.4)]))}
        onOpenVideo={onOpenVideo}
        onLongPressVideo={onLongPressVideo}
      />,
    );
    const list = screen.getByTestId('watching-deck-list');
    fireEvent(list, 'momentumScrollEnd', scrollEvent(320, 320));

    await expect(screen.findByText('第二条视频标题')).resolves.toBeTruthy();
    expect(screen.queryByText('第一条视频标题')).toBeNull();

    const card = await screen.findByTestId('watching-main-card');
    fireEvent.press(card);
    expect(onOpenVideo).toHaveBeenCalledWith(items[1]);
    fireEvent(card, 'longPress');
    expect(onLongPressVideo).toHaveBeenCalledWith(items[1]);
  });
});
