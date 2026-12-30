import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { AppError } from '@/src/core/foundation';
import { AsyncStateView, ListStateView } from '@/src/ui/components/AsyncStateView';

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

jest.mock('@/src/ui/theme/useTheme', () => {
  const actual = jest.requireActual('@/src/ui/theme/useTheme');
  return {
    ...actual,
    useTheme: () => actual.buildAppTheme('light', 'blue', 'subtle'),
  };
});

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

  it('A9 未传 emptyView 时空态兜底渲染通用标题与说明，不出现空标题 header', async () => {
    await render(
      <AsyncStateView state={{ status: 'data', value: [] }} empty={(v) => v.length === 0}>
        {(items: string[]) => <Text>{items.join(',')}</Text>}
      </AsyncStateView>,
    );
    expect(screen.getByText('暂无内容')).toBeTruthy();
    expect(screen.getByText('这里还没有内容，稍后再来看看。')).toBeTruthy();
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
