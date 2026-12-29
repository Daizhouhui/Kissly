import { Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useFocusEffect: (callback: () => void | (() => void)) => {
      useEffect(() => callback(), [callback]);
    },
  };
});

import { BackHandler, Platform } from 'react-native';
import { useAndroidBackHandler } from '@/src/app/hooks/useAndroidBackHandler';

function Harness(props: { handler: () => boolean; enabled?: boolean }) {
  useAndroidBackHandler(props.handler, props.enabled);
  return <Text>harness</Text>;
}

describe('useAndroidBackHandler', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  it('registers on Android focus and consumes the event, cleaning up when disabled/unmounted', async () => {
    const remove = jest.fn();
    const holder: { handler?: () => boolean } = {};
    const addEventListener = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_event, handler) => {
        holder.handler = handler as () => boolean;
        return { remove } as ReturnType<typeof BackHandler.addEventListener>;
      });
    const handler = jest.fn(() => true);
    const view = await render(<Harness handler={handler} />);
    expect(addEventListener).toHaveBeenCalledTimes(1);
    expect(holder.handler).toBeTruthy();
    expect(holder.handler?.()).toBe(true);
    expect(handler).toHaveBeenCalledTimes(1);
    await view.rerender(<Harness handler={handler} enabled={false} />);
    expect(remove).toHaveBeenCalledTimes(1);
    await view.unmount();
    expect(screen.queryByText('harness')).toBeNull();
  });

  it('does not register on iOS, leaving native gesture behaviour unchanged', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const addEventListener = jest.spyOn(BackHandler, 'addEventListener');
    await act(async () => {
      render(<Harness handler={() => true} />);
    });
    expect(addEventListener).not.toHaveBeenCalled();
  });
});