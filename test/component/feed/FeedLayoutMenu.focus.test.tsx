import { act, render } from '@testing-library/react-native';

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

jest.mock('@/src/app/a11y/focus', () => ({ focusView: jest.fn() }));

import { focusView } from '@/src/app/a11y/focus';
import { FeedLayoutMenu } from '@/src/app/screens/feed/FeedLayoutMenu';

const focusViewMock = focusView as jest.Mock;

jest.setTimeout(20000);

describe('FeedLayoutMenu 焦点（P2-5）', () => {
  it('打开聚焦当前项；选中项切换不回落触发元素；卸载（关闭）时回落', async () => {
    const triggerRef = { current: {} };
    const onSelect = jest.fn();
    const onClose = jest.fn();
    const { rerender, unmount } = await render(
      <FeedLayoutMenu
        anchor={null}
        current="list"
        onSelect={onSelect}
        onClose={onClose}
        returnFocusRef={triggerRef}
      />,
    );

    // 挂载时聚焦当前项
    expect(focusViewMock).toHaveBeenCalledTimes(1);
    focusViewMock.mockClear();

    // 选中项切换：effect 不重跑，不应把焦点回落给触发元素（避免短暂往返）
    await act(async () => {
      rerender(
        <FeedLayoutMenu
          anchor={null}
          current="grid"
          onSelect={onSelect}
          onClose={onClose}
          returnFocusRef={triggerRef}
        />,
      );
    });
    expect(focusViewMock).not.toHaveBeenCalledWith(triggerRef);
    focusViewMock.mockClear();

    // 卸载/关闭：回落触发元素
    await act(async () => {
      unmount();
    });
    expect(focusViewMock).toHaveBeenCalledWith(triggerRef);
  });
});
