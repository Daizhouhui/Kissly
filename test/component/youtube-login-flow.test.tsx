import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, BackHandler, Platform } from 'react-native';
import { AppError, ok } from '@/src/core/foundation';
import type { Subscription } from '@/src/core/library';
import { translateApp } from '@/src/app/i18n/i18nFacade';
import { subscriptions } from '@/src/app/runtime/services';
import { resolveChannelInput } from '@/src/app/facades/youtubeFacade';
import { useYoutubeLoginFlow } from '@/src/app/screens/settings/useYoutubeLoginFlow';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
    useFocusEffect: (callback: () => void | (() => void)) => {
      useEffect(() => callback(), [callback]);
    },
  };
});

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

jest.mock('@/src/app/runtime/services', () => ({
  subscriptions: { list: jest.fn(), addMany: jest.fn() },
  logger: { warn: jest.fn() },
}));

jest.mock('@/src/app/runtime/youtubeStatusStore', () => ({
  setYoutubeStatus: jest.fn(),
}));

jest.mock('@/src/app/facades/youtubeFacade', () => ({
  CHANNEL_BRIDGE: '',
  resolveChannelInput: jest.fn(),
}));

const mockList = subscriptions.list as jest.Mock;
const mockAddMany = subscriptions.addMany as jest.Mock;
const mockResolve = resolveChannelInput as jest.Mock;

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

const at = 1_700_000_000_000;

const existingSub: Subscription = {
  channelId: 'UCexisting11111111111',
  title: '已订阅频道',
  handle: '@existing',
  addedAt: at,
};

function channelsMessage(items: Array<Record<string, unknown>>) {
  return {
    nativeEvent: {
      data: JSON.stringify({ type: 'channels', loggedIn: true, items }),
    },
  };
}

function makeWebRef() {
  return {
    current: {
      injectJavaScript: jest.fn(),
      reload: jest.fn(),
    },
  };
}

describe('useYoutubeLoginFlow 导入流程闭环', () => {
  const originalOS = Platform.OS;
  let capturedBack: ((() => boolean) | null) = null;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    capturedBack = null;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      capturedBack = handler as () => boolean;
      return { remove: jest.fn() };
    });
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    mockList.mockResolvedValue(ok([existingSub]));
    mockAddMany.mockResolvedValue(ok([existingSub]));
    mockResolve.mockResolvedValue({
      channelId: 'UCpending33333333333',
      title: '待解析频道',
      handle: '@pending',
      addedAt: at,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  it('提取成功后打开复核弹层，已有订阅跳过，默认全选可导入项', async () => {
    const webRef = makeWebRef();
    const { result } = await renderHook(() => useYoutubeLoginFlow(webRef));

    await act(async () => {
      result.current.onMessage(
        channelsMessage([
          { channelId: 'UCdirect22222222222', title: '直接频道', handle: '@direct' },
          { title: '待解析频道', handle: '@pending' },
        ]),
      );
    });

    await waitFor(() => expect(result.current.reviewOpen).toBe(true));
    expect(result.current.reviewItems).toHaveLength(2);
    expect(result.current.existingIds.has(existingSub.channelId)).toBe(true);
    expect(result.current.selectedIds).toEqual(
      new Set(['UCdirect22222222222', 'UCpending33333333333']),
    );
    expect(result.current.extracting).toBe(false);
  });

  it('重复点击提取只注入一次脚本，防重复触发', async () => {
    const webRef = makeWebRef();
    const { result } = await renderHook(() => useYoutubeLoginFlow(webRef));

    await act(async () => {
      result.current.extract();
      result.current.extract();
    });

    expect(webRef.current?.injectJavaScript).toHaveBeenCalledTimes(1);
    expect(result.current.extracting).toBe(true);
  });

  it('空选择被拦截，不调用写入接口', async () => {
    const webRef = makeWebRef();
    const { result } = await renderHook(() => useYoutubeLoginFlow(webRef));
    await act(async () => {
      result.current.onMessage(
        channelsMessage([{ channelId: 'UCdirect22222222222', title: '直接频道' }]),
      );
    });
    await waitFor(() => expect(result.current.reviewOpen).toBe(true));

    await act(async () => {
      result.current.toggleAllReviewItems();
    });
    expect(result.current.selectedIds.size).toBe(0);

    await act(async () => {
      await result.current.importSelectedChannels();
    });
    expect(mockAddMany).not.toHaveBeenCalled();
    expect(result.current.status).toBe(t('youtube.notSelected'));
  });

  it('导入失败保持弹层，错误分类后可重试，重试成功关闭弹层', async () => {
    const webRef = makeWebRef();
    const { result } = await renderHook(() => useYoutubeLoginFlow(webRef));
    await act(async () => {
      result.current.onMessage(
        channelsMessage([{ channelId: 'UCdirect22222222222', title: '直接频道' }]),
      );
    });
    await waitFor(() => expect(result.current.reviewOpen).toBe(true));

    mockAddMany.mockResolvedValue({ ok: false, error: AppError.network('boom') });
    await act(async () => {
      await result.current.importSelectedChannels();
    });
    expect(mockAddMany).toHaveBeenCalledTimes(1);
    expect(result.current.reviewOpen).toBe(true);
    expect(result.current.importing).toBe(false);
    expect(result.current.status).toBe(
      t('youtube.importFailed', { message: t('errors.network') }),
    );

    mockAddMany.mockResolvedValue(ok([existingSub]));
    await act(async () => {
      await result.current.importSelectedChannels();
    });
    expect(mockAddMany).toHaveBeenCalledTimes(2);
    expect(result.current.reviewOpen).toBe(false);
  });

  it('待解析频道解析失败时跳过该项，其余正常进入复核', async () => {
    const webRef = makeWebRef();
    mockResolve.mockRejectedValue(new Error('unresolvable'));
    const { result } = await renderHook(() => useYoutubeLoginFlow(webRef));
    await act(async () => {
      result.current.onMessage(
        channelsMessage([
          { channelId: 'UCdirect22222222222', title: '直接频道' },
          { title: '坏频道', handle: '@broken' },
        ]),
      );
    });
    await waitFor(() => expect(result.current.reviewOpen).toBe(true));
    expect(result.current.reviewItems).toHaveLength(1);
    expect(result.current.selectedIds).toEqual(new Set(['UCdirect22222222222']));
  });

  it('订阅列表读取抛错时不产生未捕获拒绝，提取状态复位', async () => {
    const webRef = makeWebRef();
    mockList.mockRejectedValue(new Error('storage down'));
    const { result } = await renderHook(() => useYoutubeLoginFlow(webRef));

    await act(async () => {
      result.current.onMessage(
        channelsMessage([{ channelId: 'UCdirect22222222222', title: '直接频道' }]),
      );
    });

    expect(result.current.extracting).toBe(false);
    expect(result.current.reviewOpen).toBe(false);
    expect(result.current.status).not.toBe('');
  });

  it('mount 时已有订阅列表读取失败静默降级，不崩溃', async () => {
    const webRef = makeWebRef();
    mockList.mockRejectedValue(new Error('storage down'));
    const { result } = await renderHook(() => useYoutubeLoginFlow(webRef));
    expect(result.current.existingIds.size).toBe(0);
  });

  it('Android 返回键：弹层打开时先关闭弹层并消费事件；关闭时不拦截', async () => {
    const webRef = makeWebRef();
    const { result } = await renderHook(() => useYoutubeLoginFlow(webRef));

    // 弹层关闭时不注册监听，事件自然回落给导航器。
    expect(capturedBack).toBeNull();

    await act(async () => {
      result.current.onMessage(
        channelsMessage([{ channelId: 'UCdirect22222222222', title: '直接频道' }]),
      );
    });
    await waitFor(() => expect(result.current.reviewOpen).toBe(true));
    await waitFor(() => expect(capturedBack).toBeTruthy());

    let consumed = false;
    await act(async () => {
      consumed = capturedBack?.() ?? false;
    });
    expect(consumed).toBe(true);
    expect(result.current.reviewOpen).toBe(false);
  });
});
