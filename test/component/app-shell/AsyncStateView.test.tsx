import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { AppError } from '@/src/core/foundation';
import { AsyncStateView, ListStateView } from '@/src/ui/components/AsyncStateView';

describe('AsyncStateView', () => {
  it('shows the loading state', async () => {
    await render(
      <AsyncStateView state={{ status: 'loading' }} loading={<Text>loading-view</Text>}>
        {(value: string) => <Text>{value}</Text>}
      </AsyncStateView>,
    );
    expect(screen.getByText('loading-view')).toBeTruthy();
  });

  it('shows the error state with retry', async () => {
    const retry = jest.fn();
    await render(
      <AsyncStateView
        state={{ status: 'error', error: AppError.network('offline'), retry }}
        onRetry={retry}
      >
        {(value: string) => <Text>{value}</Text>}
      </AsyncStateView>,
    );
    expect(screen.getByText('网络不可用或超时，请检查网络后重试')).toBeTruthy();
    expect(screen.getByText('重试')).toBeTruthy();
  });

  it('renders data through the children render prop', async () => {
    await render(
      <AsyncStateView state={{ status: 'data', value: 'hello' }}>
        {(value: string) => <Text>{value}</Text>}
      </AsyncStateView>,
    );
    expect(screen.getByText('hello')).toBeTruthy();
  });

  it('renders the empty view for empty lists', async () => {
    await render(
      <ListStateView state={{ status: 'data', value: [] }} emptyTitle="nothing here">
        {(items: string[]) => <Text>{items.join(',')}</Text>}
      </ListStateView>,
    );
    expect(screen.getByText('nothing here')).toBeTruthy();
  });
});
