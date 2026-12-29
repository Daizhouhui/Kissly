import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { translateApp } from '@/src/app/i18n/i18nFacade';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
}));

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
  settingsStore: { patch: jest.fn() },
  useSettings: (selector?: (value: unknown) => unknown) => {
    const { normalizeSettings } = jest.requireActual('@/src/core/settings');
    const value = normalizeSettings({});
    return selector ? selector(value) : value;
  },
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), info: jest.fn(), show: jest.fn() },
}));

import { settingsStore } from '@/src/app/runtime/services';
import AppearanceSettingsScreen from '@/src/app/screens/settings/AppearanceSettingsScreen';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);
const patch = settingsStore.patch as jest.Mock;

async function renderScreen() {
  await render(<AppearanceSettingsScreen />);
}

describe('AppearanceSettingsScreen（W5-14a 外观设置）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    patch.mockResolvedValue({ ok: true });
  });

  it('显示模式用三段 pill（浅色/深色/跟随系统），点选写入 theme', async () => {
    await renderScreen();
    expect(screen.getByRole('tab', { name: t('settings.modeLight') })).toBeTruthy();
    expect(screen.getByRole('tab', { name: t('settings.modeDark') })).toBeTruthy();
    expect(screen.getByRole('tab', { name: t('settings.modeSystem') })).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByRole('tab', { name: t('settings.modeDark') }));
    });
    expect(patch).toHaveBeenCalledWith({ theme: 'dark' });
  });

  it('主题色用 8 枚大胶囊（圆点 + 标签 + 对勾），点选写入 themeAccent', async () => {
    await renderScreen();
    expect(screen.getAllByRole('radio')).toHaveLength(8);
    const violet = screen.getByRole('radio', { name: t('settings.accentViolet') });
    expect(violet.props.accessibilityState).toEqual({ checked: false });
    const blue = screen.getByRole('radio', { name: t('settings.accentBlue') });
    expect(blue.props.accessibilityState).toEqual({ checked: true });
    await act(async () => {
      fireEvent.press(violet);
    });
    expect(patch).toHaveBeenCalledWith({ themeAccent: 'violet' });
  });

  it('保留背景样式入口与显示选项开关', async () => {
    await renderScreen();
    expect(screen.getByText(t('settings.bgStyle'))).toBeTruthy();
    expect(screen.getByText(t('settings.showExplainerCopy'))).toBeTruthy();
    expect(screen.getByText(t('settings.showChannelNickname'))).toBeTruthy();
    expect(screen.getByText(t('settings.showTranslationBadge'))).toBeTruthy();
  });
});