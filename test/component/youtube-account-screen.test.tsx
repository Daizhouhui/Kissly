import { render, screen } from '@testing-library/react-native';
import { translateApp } from '@/src/app/i18n/i18nFacade';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
    useFocusEffect: (callback: () => void | (() => void)) => {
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
  subscriptions: {
    list: jest.fn().mockResolvedValue({ ok: true, value: [] }),
    addMany: jest.fn(),
  },
  logger: { warn: jest.fn() },
}));

jest.mock('@/src/app/runtime/youtubeStatusStore', () => ({
  setYoutubeStatus: jest.fn(),
}));

jest.mock('@/src/app/facades/youtubeFacade', () => ({
  ANDROID_UA: 'android-ua',
  IOS_UA: 'ios-ua',
  CHANNEL_BRIDGE: '',
  LOGIN_EARLY: '',
  LOGIN_URL: 'https://m.youtube.com/feed/channels',
  resolveChannelInput: jest.fn(),
}));

jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
jest.mock('expo-image', () => ({ Image: 'Image' }));

import YoutubeAccountScreen from '@/src/app/screens/settings/YoutubeAccountScreen';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

describe('YoutubeAccountScreen 渲染冒烟', () => {
  it('标题与主导入按钮可见，复核弹层默认关闭', async () => {
    await render(<YoutubeAccountScreen />);
    expect(screen.getByText(t('youtube.title'))).toBeTruthy();
    expect(screen.getByLabelText(t('a11y.importYoutubeButton'))).toBeTruthy();
    expect(screen.queryByText(t('youtube.importTitle'))).toBeNull();
  });
});
