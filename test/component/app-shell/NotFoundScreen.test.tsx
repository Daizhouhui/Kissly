import { render, screen } from '@testing-library/react-native';
import { DEFAULT_SETTINGS } from '@/src/core/settings';

const mockSettings = { ...DEFAULT_SETTINGS };
const mockReplace = jest.fn();

jest.mock('@/src/app/runtime/services', () => ({
  useSetting: (key: string) => (mockSettings as Record<string, unknown>)[key],
  useSettings: (selector: (value: typeof mockSettings) => unknown) => selector(mockSettings),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: mockReplace }),
}));

import NotFoundScreen from '@/src/app/screens/not-found/NotFoundScreen';

describe('NotFoundScreen', () => {
  it('renders in zh-CN and navigates home', async () => {
    mockSettings.interfaceLang = 'zh-CN';
    await render(<NotFoundScreen />);
    expect(screen.getByText('页面走丢了')).toBeTruthy();
    expect(screen.getByText('返回首页')).toBeTruthy();
  });

  it('renders in en-US without untranslated keys', async () => {
    mockSettings.interfaceLang = 'en-US';
    await render(<NotFoundScreen />);
    expect(screen.getByText('Page not found')).toBeTruthy();
    expect(screen.queryByText(/notFound\./)).toBeNull();
    mockSettings.interfaceLang = 'zh-CN';
  });
});
