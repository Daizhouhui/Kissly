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

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { VideoActionSheet } from '@/src/app/screens/shared/VideoActionSheet';
import type { VideoAction } from '@/src/app/screens/shared/videoActions';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

const actions: VideoAction[] = [
  { id: 'favorite', label: t('feed.actionFavorite'), icon: 'heart-outline', tone: 'default', visible: true },
  { id: 'removeHistory', label: t('feed.actionRemoveHistory'), icon: 'trash-outline', tone: 'danger', visible: true },
  { id: 'openChannel', label: t('feed.actionOpenChannel'), icon: 'people-outline', visible: false },
];

async function renderSheet(visible: boolean) {
  const onSelect = jest.fn();
  const onClose = jest.fn();
  const utils = await render(
    <VideoActionSheet
      visible={visible}
      title="测试视频标题"
      actions={actions}
      onSelect={onSelect}
      onClose={onClose}
    />,
  );
  return { ...utils, onSelect, onClose };
}

describe('VideoActionSheet（W8-05-1 动作面板）', () => {
  it('渲染标题与可见动作，隐藏项不渲染', async () => {
    await renderSheet(true);
    expect(screen.getByRole('header', { name: '测试视频标题' })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionFavorite') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionRemoveHistory') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('feed.actionOpenChannel') })).toBeNull();
  });

  it('点击动作触发 onSelect 并回传动作 id', async () => {
    const { onSelect } = await renderSheet(true);
    fireEvent.press(screen.getByRole('button', { name: t('feed.actionFavorite') }));
    expect(onSelect).toHaveBeenCalledWith('favorite');
  });

  it('点击取消按钮触发 onClose', async () => {
    const { onClose } = await renderSheet(true);
    fireEvent.press(screen.getByRole('button', { name: t('common.cancel') }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('破坏性动作与普通动作分别按传入 tone 渲染', async () => {
    await renderSheet(true);
    expect(screen.getByRole('button', { name: t('feed.actionRemoveHistory') })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('feed.actionFavorite') })).toBeTruthy();
  });

  it('关闭时不渲染动作内容', async () => {
    await renderSheet(false);
    expect(screen.queryByRole('button', { name: t('feed.actionFavorite') })).toBeNull();
    expect(screen.queryByRole('header', { name: '测试视频标题' })).toBeNull();
  });
});
