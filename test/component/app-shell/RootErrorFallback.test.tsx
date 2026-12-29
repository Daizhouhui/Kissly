import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { LIGHT_COLORS } from '@/src/core/foundation';
import { RootErrorFallback } from '@/src/app/root/RootErrorFallback';
import { translateApp } from '@/src/app/i18n/i18nFacade';
import { buildAppTheme } from '@/src/ui/theme/useTheme';

const mockTheme = { mode: 'dark' as 'dark' | 'light' };

jest.mock('@/src/ui/theme/useTheme', () => {
  const actual =
    jest.requireActual<typeof import('@/src/ui/theme/useTheme')>('@/src/ui/theme/useTheme');
  return {
    ...actual,
    useTheme: () => actual.buildAppTheme(mockTheme.mode, 'blue', 'subtle'),
  };
});

jest.mock('@/src/app/i18n/useI18n', () => {
  const { translateApp: translate } = jest.requireActual<
    typeof import('@/src/app/i18n/i18nFacade')
  >('@/src/app/i18n/i18nFacade');
  return {
    useI18n: () => ({
      lang: 'zh-CN',
      t: (key: string, vars?: Record<string, unknown>) =>
        translate('zh-CN', key as never, vars as never),
    }),
  };
});

const t = (key: string) => translateApp('zh-CN', key as never);

describe('RootErrorFallback', () => {
  beforeEach(() => {
    mockTheme.mode = 'dark';
  });

  it('uses dark theme tokens instead of the hard-coded light palette', async () => {
    const dark = buildAppTheme('dark', 'blue', 'subtle');
    await render(<RootErrorFallback reset={jest.fn()} />);
    const root = screen.getByTestId('root-error-fallback');
    expect(StyleSheet.flatten(root.props.style).backgroundColor).toBe(dark.colors.background);
    expect(StyleSheet.flatten(root.props.style).backgroundColor).not.toBe(LIGHT_COLORS.background);
    const title = screen.getByText(t('errors.renderTitle'));
    const body = screen.getByText(t('errors.renderBody'));
    expect(StyleSheet.flatten(title.props.style).color).toBe(dark.colors.text);
    expect(StyleSheet.flatten(body.props.style).color).toBe(dark.colors.textSecondary);
  });

  it('switches to light tokens when the theme resolves to light', async () => {
    mockTheme.mode = 'light';
    const light = buildAppTheme('light', 'blue', 'subtle');
    await render(<RootErrorFallback reset={jest.fn()} />);
    const root = screen.getByTestId('root-error-fallback');
    expect(StyleSheet.flatten(root.props.style).backgroundColor).toBe(light.colors.background);
    expect(StyleSheet.flatten(screen.getByText(t('errors.renderTitle')).props.style).color).toBe(
      light.colors.text,
    );
  });

  it('invokes reset when the retry button is pressed', async () => {
    const reset = jest.fn();
    await render(<RootErrorFallback reset={reset} />);
    const button = screen.getByTestId('root-error-retry');
    expect(button.props.accessibilityRole).toBe('button');
    await fireEvent.press(button);
    expect(reset).toHaveBeenCalledTimes(1);
  });
});