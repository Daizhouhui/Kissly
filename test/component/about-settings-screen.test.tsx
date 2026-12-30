import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { translateApp } from '@/src/app/i18n/i18nFacade';
import { RELEASES_URL } from '@/src/app/root/UpdateCheckService';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
    useFocusEffect: (callback: () => void) => {
      useEffect(() => {
        callback();
      }, [callback]);
    },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.0' } },
}));

jest.mock('expo-image', () => ({
  Image: 'Image',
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
  writeFailureTracker: { stats: () => ({ total: 0 }) },
  useSetting: () => false,
}));

jest.mock('@/src/app/files/openExternal', () => ({
  openExternalUrl: jest.fn(),
}));

import AboutSettingsScreen from '@/src/app/screens/settings/AboutSettingsScreen';
import { openExternalUrl } from '@/src/app/files/openExternal';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

describe('AboutSettingsScreen（关于页无障碍收口）', () => {
  it('最新构建行把完整 RELEASES_URL 纳入无障碍播报，点击仍打开发布页', async () => {
    await act(async () => {
      render(<AboutSettingsScreen />);
    });
    const row = screen.getByLabelText(new RegExp(RELEASES_URL.replace(/\//g, '\\/')));
    const label = row.props.accessibilityLabel as string;
    expect(label).toContain(t('settings.aboutLatestBuild'));
    expect(label).toContain(t('settings.aboutLatestBuildSubtitle'));
    expect(label).toContain(RELEASES_URL);

    await act(async () => {
      fireEvent.press(row);
    });
    expect(openExternalUrl).toHaveBeenCalledWith(RELEASES_URL);
  });
});
