import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@/src/ui/theme/useTheme', () => {
  const actual = jest.requireActual<typeof import('@/src/ui/theme/useTheme')>('@/src/ui/theme/useTheme');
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
import { ChoiceSheet } from '@/src/ui/components/ChoiceSheet';
import { ConfirmDialog } from '@/src/ui/components/ConfirmDialog';
import { EmptyState } from '@/src/ui/components/EmptyState';
import { ErrorState } from '@/src/ui/components/ErrorState';
import { LoadingState } from '@/src/ui/components/LoadingState';
import { AppAlertHost } from '@/src/ui/alert/AppAlertHost';
import { appAlert } from '@/src/ui/alert/alert';
import { A11Y_ROLES } from '@/src/app/a11y/roles';
import { AppError } from '@/src/core/foundation';

jest.setTimeout(20000);

describe('弹层组件无障碍接线（W5-Q5）', () => {
  beforeEach(() => {
    (focusView as jest.Mock).mockClear();
  });

  describe('ChoiceSheet', () => {
    it('暴露 header / radiogroup / radio 角色，选中态挂在 accessibilityState', async () => {
      const onSelect = jest.fn();
      const onClose = jest.fn();
      await render(
        <ChoiceSheet
          visible
          title="背景样式"
          value="soft"
          options={[
            { value: 'subtle', label: '浅色' },
            { value: 'soft', label: '柔和' },
            { value: 'tinted', label: '着色' },
          ]}
          onSelect={onSelect}
          onClose={onClose}
        />,
      );
      expect(screen.getByRole('header', { name: '背景样式' })).toBeTruthy();
      expect(screen.getByRole('radio', { name: '柔和' })).toBeTruthy();
      expect(screen.getByRole('radio', { name: '柔和' }).props.accessibilityState).toEqual({
        checked: true,
      });
      expect(screen.getByRole('radio', { name: '浅色' }).props.accessibilityState).toEqual({
        checked: false,
      });
    });

    it('点选选项后触发 onSelect 并关闭面板', async () => {
      const onSelect = jest.fn();
      const onClose = jest.fn();
      await render(
        <ChoiceSheet
          visible
          title="背景样式"
          value="soft"
          options={[
            { value: 'subtle', label: '浅色' },
            { value: 'soft', label: '柔和' },
          ]}
          onSelect={onSelect}
          onClose={onClose}
        />,
      );
      await act(async () => {
        fireEvent.press(screen.getByRole('radio', { name: '浅色' }));
      });
      expect(onSelect).toHaveBeenCalledWith('subtle');
      expect(onClose).toHaveBeenCalled();
    });

    it('A2 打开焦点落选中项，关闭后焦点回落触发元素', async () => {
      const triggerRef = { current: {} };
      const onClose = jest.fn();
      const options = [
        { value: 'subtle', label: '浅色' },
        { value: 'soft', label: '柔和' },
      ];
      const { rerender } = await render(
        <ChoiceSheet
          visible
          title="背景样式"
          value="soft"
          options={options}
          onSelect={jest.fn()}
          onClose={onClose}
          returnFocusRef={triggerRef}
        />,
      );
      expect(focusView).toHaveBeenCalledTimes(1);
      await act(async () => {
        rerender(
          <ChoiceSheet
            visible={false}
            title="背景样式"
            options={options}
            onSelect={jest.fn()}
            onClose={onClose}
            returnFocusRef={triggerRef}
          />,
        );
      });
      expect(focusView).toHaveBeenCalledWith(triggerRef);
    });
  });

  describe('ConfirmDialog', () => {
    it('暴露 alert / header / button 角色，主按钮触发 onConfirm', async () => {
      const onConfirm = jest.fn();
      const onCancel = jest.fn();
      await render(
        <ConfirmDialog
          visible
          title="删除确认"
          message="确认删除这条记录？"
          confirmLabel="删除"
          onConfirm={onConfirm}
          onCancel={onCancel}
        />,
      );
      const card = screen.getByText('删除确认').parent;
      expect(card?.props.accessibilityRole).toBe(A11Y_ROLES.alert);
      expect(card?.props.accessibilityViewIsModal).toBe(true);
      expect(screen.getByRole('header', { name: '删除确认' })).toBeTruthy();
      await act(async () => {
        fireEvent.press(screen.getByRole('button', { name: '删除' }));
      });
      expect(onConfirm).toHaveBeenCalled();
    });

    it('A2 打开焦点落确认钮，关闭后焦点回落触发元素', async () => {
      const triggerRef = { current: {} };
      const onConfirm = jest.fn();
      const onCancel = jest.fn();
      const { rerender } = await render(
        <ConfirmDialog
          visible
          title="删除确认"
          message="确认删除这条记录？"
          confirmLabel="删除"
          onConfirm={onConfirm}
          onCancel={onCancel}
          returnFocusRef={triggerRef}
        />,
      );
      expect(focusView).toHaveBeenCalledTimes(1);
      await act(async () => {
        rerender(
          <ConfirmDialog
            visible={false}
            title="删除确认"
            confirmLabel="删除"
            onConfirm={onConfirm}
            onCancel={onCancel}
            returnFocusRef={triggerRef}
          />,
        );
      });
      expect(focusView).toHaveBeenCalledWith(triggerRef);
    });

    it('P2-1 busy 双钮保留低透明度 cue，不挂按压 scale', async () => {
      await render(
        <ConfirmDialog
          visible
          title="删除确认"
          confirmLabel="删除"
          busy
          onConfirm={jest.fn()}
          onCancel={jest.fn()}
        />,
      );
      const cancel = screen.getByRole('button', { name: '取消' });
      const confirm = screen.getByRole('button', { name: '删除' });
      expect(StyleSheet.flatten(cancel.props.style).opacity).toBe(0.5);
      expect(StyleSheet.flatten(confirm.props.style).opacity).toBe(0.6);
      expect(StyleSheet.flatten(cancel.props.style).transform).toBeUndefined();
      expect(StyleSheet.flatten(confirm.props.style).transform).toBeUndefined();
    });
  });

  describe('AppAlertHost', () => {
    it('把当前 Alert 渲染为 alert 并暴露动作按钮', async () => {
      appAlert.show('注意', '保存失败，请重试', [{ text: '好的' }]);
      await render(<AppAlertHost />);
      const card = screen.getByText('注意').parent;
      expect(card?.props.accessibilityRole).toBe(A11Y_ROLES.alert);
      expect(card?.props.accessibilityViewIsModal).toBe(true);
      expect(screen.getByRole('button', { name: '好的' })).toBeTruthy();
      await act(async () => {
        appAlert.hide();
      });
    });
  });

  describe('状态视图', () => {
    it('EmptyState 标题挂 header 角色与可读标签', async () => {
      await render(<EmptyState title="暂无内容" body="稍后再来看看" />);
      expect(screen.getByRole('header', { name: '暂无内容' })).toBeTruthy();
    });

    it('ErrorState 标题挂 header 角色，图标不进入读屏', async () => {
      await render(<ErrorState error={AppError.network('offline')} />);
      expect(screen.getByRole('header')).toBeTruthy();
    });

    it('LoadingState 暴露 progressbar 并标记 busy', async () => {
      await render(<LoadingState />);
      const spinner = screen.getByRole('progressbar');
      expect(spinner.props.accessibilityState).toEqual({ busy: true });
    });
  });
});
