import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { translateApp } from '@/src/app/i18n/i18nFacade';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
    useFocusEffect: (callback: () => void) => {
      useEffect(() => callback(), [callback]);
    },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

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

jest.mock('@/src/app/runtime/services', () => ({
  http: {},
  kv: {},
  sync: { testConnection: jest.fn() },
  useSettings: (selector?: (value: unknown) => unknown) => {
    const { normalizeSettings } = jest.requireActual('@/src/core/settings');
    const value = normalizeSettings({});
    return selector ? selector(value) : value;
  },
}));

jest.mock('@/src/app/root/selfCheck', () => ({
  runSelfCheck: jest.fn(),
}));

jest.mock('expo-screen-orientation', () => ({
  getOrientationAsync: jest.fn(),
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(),
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), info: jest.fn(), show: jest.fn() },
}));

import { runSelfCheck } from '@/src/app/root/selfCheck';
import { toast } from '@/src/ui/toast/toast';
import SelfCheckScreen from '@/src/app/screens/settings/SelfCheckScreen';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

const runSelfCheckMock = runSelfCheck as jest.Mock;

describe('SelfCheckScreen（自检异常可感知）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('自检流程抛异常时弹出错误提示，并复位运行态', async () => {
    runSelfCheckMock.mockRejectedValue(new Error('boom'));

    await render(<SelfCheckScreen />);
    await act(async () => {
      await Promise.resolve();
    });

    await fireEvent.press(screen.getByLabelText(t('a11y.runSelfCheckButton')));
    await act(async () => {
      await Promise.resolve();
    });

    expect(toast.error).toHaveBeenCalled();
    // 异常后按钮恢复可点（running 复位），不再处于 busy 态。
    const runButton = screen.getByLabelText(t('a11y.runSelfCheckButton'));
    expect(runButton.props.accessibilityState?.busy).not.toBe(true);
  });
});
