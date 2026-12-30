import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { translateApp } from '@/src/app/i18n/i18nFacade';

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
  kv: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue({ ok: true }),
    delete: jest.fn(),
    keys: jest.fn().mockResolvedValue([]),
  },
  logger: {
    child: () => ({ warn: jest.fn(), info: jest.fn(), error: jest.fn() }),
  },
  secrets: {
    getSecret: jest.fn().mockResolvedValue(null),
    setSecret: jest.fn(),
  },
  settingsStore: { patch: jest.fn().mockResolvedValue({ ok: true }) },
  sync: { syncNow: jest.fn().mockResolvedValue({ ok: true }) },
  useSettings: (selector?: (value: unknown) => unknown) => {
    const { normalizeSettings } = jest.requireActual('@/src/core/settings');
    const value = normalizeSettings({});
    return selector ? selector(value) : value;
  },
  useSyncStatus: () => ({ state: 'idle', message: '', at: 0, lastSyncAt: 0 }),
}));

jest.mock('@/src/app/files/openExternal', () => ({
  openExternalUrl: jest.fn(),
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), info: jest.fn(), show: jest.fn() },
}));

import { secrets, settingsStore } from '@/src/app/runtime/services';
import WebdavSettingsScreen from '@/src/app/screens/settings/WebdavSettingsScreen';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

async function renderScreen() {
  await render(<WebdavSettingsScreen />);
  await act(async () => {
    await Promise.resolve();
  });
}

describe('WebdavSettingsScreen（W7-06 WebDAV 设置页视觉对齐）', () => {
  it('渲染四个表单输入框、服务商 chips 与自动同步开关', async () => {
    await renderScreen();
    expect(screen.getByLabelText(t('a11y.webdavUrl'))).toBeTruthy();
    expect(screen.getByLabelText(t('a11y.webdavUsername'))).toBeTruthy();
    expect(screen.getByLabelText(t('a11y.webdavPassword'))).toBeTruthy();
    expect(screen.getByLabelText(t('a11y.webdavFolder'))).toBeTruthy();
    expect(screen.getByText('坚果云')).toBeTruthy();
    expect(screen.getByRole('switch')).toBeTruthy();
  });

  it('连接分组标题带 header 无障碍角色', async () => {
    await renderScreen();
    const title = screen.getByText(t('settings.connection'));
    expect(title.props.accessibilityRole).toBe('header');
  });

  it('空配置点测试连接时展示校验错误态，且不写存储', async () => {
    await renderScreen();
    await act(async () => {
      fireEvent.press(screen.getByLabelText(t('a11y.testConnection')));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(secrets.getSecret).toHaveBeenCalled();
    expect(screen.getByText(t('errors.auth'))).toBeTruthy();
    expect(settingsStore.patch).not.toHaveBeenCalled();
  });
});
