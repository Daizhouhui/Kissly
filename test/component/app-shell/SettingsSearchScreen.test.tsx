import { fireEvent, render, screen } from '@testing-library/react-native';
import { DEFAULT_SETTINGS } from '@/src/core/settings';

const mockSettings = { ...DEFAULT_SETTINGS };
const mockPush = jest.fn();

jest.mock('@/src/app/runtime/services', () => ({
  useSetting: (key: string) => (mockSettings as Record<string, unknown>)[key],
  useSettings: (selector: (value: typeof mockSettings) => unknown) => selector(mockSettings),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: mockPush, replace: jest.fn() }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import SettingsSearchScreen from '@/src/app/screens/settings/SettingsSearchScreen';

jest.setTimeout(20000);

describe('SettingsSearchScreen', () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it('lists searchable settings before typing', async () => {
    await render(<SettingsSearchScreen />);
    expect(screen.getByText('搜索设置')).toBeTruthy();
    expect(screen.getByText('输入关键词即时过滤全部设置项')).toBeTruthy();
    expect(screen.getAllByText('原文语言').length).toBeGreaterThan(0);
  });

  it('filters settings by keyword and navigates on press', async () => {
    await render(<SettingsSearchScreen />);
    const input = screen.getByLabelText('搜索设置项');
    await fireEvent.changeText(input, '主题');
    expect(screen.getByText(/找到 \d+ 个设置项/)).toBeTruthy();
    const row = screen.getAllByRole('button').find((node) => node.props.accessibilityLabel?.includes('主题'));
    expect(row).toBeTruthy();
    await fireEvent.press(row!);
    expect(mockPush).toHaveBeenCalledWith('/settings/appearance');
  });

  it('shows the empty state for unmatched queries', async () => {
    await render(<SettingsSearchScreen />);
    await fireEvent.changeText(screen.getByLabelText('搜索设置项'), 'zzzzzz');
    expect(screen.getByText('没有找到设置项')).toBeTruthy();
  });
});
