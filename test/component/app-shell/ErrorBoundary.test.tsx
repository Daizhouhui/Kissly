import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ErrorBoundary } from '@/src/ui/error-boundary/ErrorBoundary';

function Bomb({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) throw new Error('boom');
  return <Text>recovered</Text>;
}

function Harness({ onError }: { onError: (error: Error) => void }) {
  const [broken, setBroken] = useState(true);
  return (
    <ErrorBoundary
      onError={onError}
      fallback={(_error, reset) => (
        <Text
          accessibilityRole="button"
          onPress={() => {
            setBroken(false);
            reset();
          }}
        >
          retry
        </Text>
      )}
    >
      <Bomb shouldThrow={broken} />
    </ErrorBoundary>
  );
}

describe('ErrorBoundary', () => {
  it('renders children when there is no error', async () => {
    await render(
      <ErrorBoundary fallback={() => <Text>fallback</Text>}>
        <Text>ok</Text>
      </ErrorBoundary>,
    );
    expect(screen.getByText('ok')).toBeTruthy();
  });

  it('catches render errors, reports them and resets on retry', async () => {
    const onError = jest.fn();
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await render(<Harness onError={onError} />);
    expect(screen.getByText('retry')).toBeTruthy();
    expect(onError).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('retry'));
    expect(screen.getByText('recovered')).toBeTruthy();
    consoleError.mockRestore();
  });

  it('resets automatically when resetKey changes while in error', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = await render(
      <ErrorBoundary resetKey="a" fallback={() => <Text>fallback</Text>}>
        <Bomb shouldThrow />
      </ErrorBoundary>,
    );
    expect(screen.getByText('fallback')).toBeTruthy();
    await view.rerender(
      <ErrorBoundary resetKey="b" fallback={() => <Text>fallback</Text>}>
        <Text>route recovered</Text>
      </ErrorBoundary>,
    );
    expect(screen.getByText('route recovered')).toBeTruthy();
    consoleError.mockRestore();
  });

  it('remounts children on reset so stale broken state cannot survive retry', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    let mounts = 0;
    function Flaky() {
      const [explode, setExplode] = useState(false);
      useEffect(() => {
        mounts += 1;
      }, []);
      if (explode) throw new Error('explode');
      return (
        <Text accessibilityRole="button" onPress={() => setExplode(true)}>
          trigger
        </Text>
      );
    }
    await render(
      <ErrorBoundary
        fallback={(_error, reset) => (
          <Text accessibilityRole="button" onPress={reset}>
            retry
          </Text>
        )}
      >
        <Flaky />
      </ErrorBoundary>,
    );
    expect(mounts).toBe(1);
    await fireEvent.press(screen.getByText('trigger'));
    expect(screen.getByText('retry')).toBeTruthy();
    await fireEvent.press(screen.getByText('retry'));
    expect(screen.getByText('trigger')).toBeTruthy();
    expect(mounts).toBe(2);
    consoleError.mockRestore();
  });
});
