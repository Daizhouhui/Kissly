import { Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { RootProviders } from '@/src/app/root/RootProviders';
import { logger } from '@/src/app/runtime/services';

jest.mock('@/src/app/runtime/services', () => ({
  logger: { warn: jest.fn(), error: jest.fn(), debug: jest.fn(), info: jest.fn() },
  useSettingsHydrated: () => true,
}));

jest.mock('@/src/ui/theme/useTheme', () => {
  const actual =
    jest.requireActual<typeof import('@/src/ui/theme/useTheme')>('@/src/ui/theme/useTheme');
  return {
    ...actual,
    useTheme: () => actual.buildAppTheme('dark', 'blue', 'subtle'),
  };
});

jest.mock('@/src/app/i18n/useI18n', () => ({
  useI18n: () => ({ lang: 'zh-CN', t: (key: string) => key }),
}));

jest.mock('react-native-gesture-handler', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { GestureHandlerRootView: View };
});

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { SafeAreaProvider: View };
});

jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-splash-screen', () => ({ hideAsync: jest.fn(async () => undefined) }));
jest.mock('@/src/ui/toast/AppToastHost', () => ({ AppToastHost: () => null }));
jest.mock('@/src/ui/alert/AppAlertHost', () => ({ AppAlertHost: () => null }));
jest.mock('@/src/app/root/StartupTasks', () => ({
  runStartupTasks: jest.fn(async () => undefined),
  installAppStateTasks: jest.fn(() => () => undefined),
}));

function Bomb({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) throw new Error('root boom');
  return <Text>root content</Text>;
}

describe('RootProviders root error boundary', () => {
  it('recovers when the resetKey changes after a render error', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = await render(
      <RootProviders resetKey="/player">
        <Bomb shouldThrow />
      </RootProviders>,
    );
    expect(screen.getByTestId('root-error-fallback')).toBeTruthy();
    expect(logger.error).toHaveBeenCalledWith(
      'ui.root',
      expect.objectContaining({ componentStack: expect.any(String) }),
      expect.any(Error),
    );
    await view.rerender(
      <RootProviders resetKey="/home">
        <Text>root recovered</Text>
      </RootProviders>,
    );
    expect(screen.queryByTestId('root-error-fallback')).toBeNull();
    expect(screen.getByText('root recovered')).toBeTruthy();
    consoleError.mockRestore();
  });

  it('recovers when the fallback retry button is pressed', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    let shouldThrow = true;
    function Gate() {
      if (shouldThrow) throw new Error('boom');
      return <Text>recovered after retry</Text>;
    }
    await render(
      <RootProviders resetKey="/home">
        <Gate />
      </RootProviders>,
    );
    expect(screen.getByTestId('root-error-fallback')).toBeTruthy();
    shouldThrow = false;
    await fireEvent.press(screen.getByTestId('root-error-retry'));
    expect(screen.getByText('recovered after retry')).toBeTruthy();
    consoleError.mockRestore();
  });
});