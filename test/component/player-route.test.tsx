import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from '@testing-library/react-native';

const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockRouteParams: Record<string, unknown> = {};

jest.mock('expo-router', () => ({
  useRouter: () => ({ canGoBack: () => true, back: mockBack, replace: mockReplace }),
  useLocalSearchParams: () => mockRouteParams,
}));

jest.mock('@/src/app/runtime/services', () => {
  const { DEFAULT_SETTINGS } = jest.requireActual('@/src/core/settings');
  return {
    useSetting: (key: keyof typeof DEFAULT_SETTINGS) => DEFAULT_SETTINGS[key],
    logger: {
      error: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      child: () => ({ error: jest.fn() }),
    },
  };
});

const mockPlayerScreen = jest.fn((_props: unknown) => null);
jest.mock('@/src/player', () => ({
  __esModule: true,
  PlayerScreen: (props: unknown) => {
    mockPlayerScreen(props);
    return null;
  },
}));

import PlayerRoute from '@/app/player';

const routeSource = readFileSync(resolve(__dirname, '../../app/player.tsx'), 'utf8');

describe('player 路由（D-17 屏幕错误边界）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = {};
  });

  it('源码被 ScreenErrorBoundary 包裹', () => {
    expect(routeSource).toContain("from '@/src/app/root/ScreenErrorBoundary'");
    expect(routeSource).toContain('<ScreenErrorBoundary>');
  });

  it('解析并透传深链参数，不改变参数契约', async () => {
    mockRouteParams = {
      videoId: 'dQw4w9WgXcQ',
      title: '测试标题',
      author: '作者',
      startAt: '12',
    };
    await render(<PlayerRoute />);
    expect(mockPlayerScreen).toHaveBeenCalledWith(
      expect.objectContaining({
        routeParams: {
          videoId: 'dQw4w9WgXcQ',
          title: '测试标题',
          author: '作者',
          startAt: '12',
        },
        themePreference: 'system',
      }),
    );
  });

  it('非法 videoId 回落空 videoId，不抛错', async () => {
    mockRouteParams = { videoId: 'ab!cde' };
    await render(<PlayerRoute />);
    expect(mockPlayerScreen).toHaveBeenCalledWith(
      expect.objectContaining({ routeParams: { videoId: '' } }),
    );
  });

  it('onBack 优先返回上一页，无栈时回首页', async () => {
    mockRouteParams = { videoId: 'dQw4w9WgXcQ' };
    await render(<PlayerRoute />);
    const props = mockPlayerScreen.mock.calls[0][0] as { onBack: () => void };    props.onBack();
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
