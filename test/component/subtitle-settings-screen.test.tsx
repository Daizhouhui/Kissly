import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { translateApp } from '@/src/app/i18n/i18nFacade';
import { DEFAULT_SETTINGS } from '@/src/core/settings';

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
import SubtitleSettingsScreen from '@/src/app/screens/settings/SubtitleSettingsScreen';
import { defaultSubtitleStylePatch } from '@/src/app/screens/settings/subtitlePresets';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);
const patch = settingsStore.patch as jest.Mock;

async function renderScreen() {
  await render(<SubtitleSettingsScreen />);
}

describe('SubtitleSettingsScreen（W7-13 字幕设置页接入契约）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    patch.mockResolvedValue({ ok: true });
  });

  it('四个内置预设按契约 id 渲染，默认预设高亮', async () => {
    await renderScreen();
    const presetKeys = [
      'settings.presetDefault',
      'settings.presetCompact',
      'settings.presetCinema',
      'settings.presetFocus',
    ];
    for (const key of presetKeys) {
      const name = t(key);
      expect(screen.getByRole('button', { name: t('a11y.presetCard', { name }) })).toBeTruthy();
    }
    const defaultCard = screen.getByRole('button', {
      name: t('a11y.presetCard', { name: t('settings.presetDefault') }),
    });
    expect(defaultCard.props.accessibilityState).toEqual({ selected: true });
  });

  it('预览同时渲染原文与译文样例，文案来自三语字典', async () => {
    await renderScreen();
    expect(screen.getByText(t('settings.previewOriginal'))).toBeTruthy();
    expect(screen.getByText(t('settings.previewTranslation'))).toBeTruthy();
  });

  it('字号步进器按契约步长写入，减小按钮在当前值 20 时可点', async () => {
    await renderScreen();
    const decrease = screen.getByRole('button', {
      name: t('a11y.stepperDecrease', { label: t('settings.fontSize') }),
    });
    expect(decrease.props.accessibilityState.disabled).toBe(false);
    await act(async () => {
      fireEvent.press(decrease);
    });
    expect(patch).toHaveBeenCalledWith({
      subtitle: expect.objectContaining({ fontSize: 19 }),
    });
  });

  it('恢复默认字幕外观只写回样式字段，行为开关保持现状', async () => {
    await renderScreen();
    await act(async () => {
      fireEvent.press(screen.getByText(t('settings.subtitleStyleReset')));
    });
    const confirm = screen.getByRole('button', { name: t('settings.subtitleStyleReset') });
    await act(async () => {
      fireEvent.press(confirm);
    });
    expect(patch).toHaveBeenCalledTimes(1);
    const next = patch.mock.calls[0][0] as { subtitle: Record<string, unknown> };
    expect(next.subtitle).toMatchObject(defaultSubtitleStylePatch());
    expect(next.subtitle.showOnVideo).toBe(DEFAULT_SETTINGS.subtitle.showOnVideo);
    expect(next.subtitle.autoNext).toBe(DEFAULT_SETTINGS.subtitle.autoNext);
    expect(next.subtitle.repeatCount).toBe(DEFAULT_SETTINGS.subtitle.repeatCount);
  });

  it('点选字体选项打开选择面板，选项与契约白名单一致并显示回退说明', async () => {
    await renderScreen();
    await act(async () => {
      fireEvent.press(screen.getByText(t('settings.originalFont')));
    });
    expect(screen.getByRole('header', { name: t('settings.originalFont') })).toBeTruthy();
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(5);
    expect(screen.getAllByText(t('settings.fontFallbackSans'))).toHaveLength(2);
    expect(screen.getByText(t('settings.fontFallbackSerif'))).toBeTruthy();
  });
});
