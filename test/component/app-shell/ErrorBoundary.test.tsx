import { useState } from 'react';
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
});
