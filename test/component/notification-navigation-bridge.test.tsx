import { act, render } from '@testing-library/react-native';

jest.mock('expo-router', () => {
  const replace = jest.fn();
  const state = { pathname: '/' };
  return {
    useRouter: () => ({ replace }),
    usePathname: () => state.pathname,
    __state: state,
    __replace: replace,
  };
});

import * as expoRouter from 'expo-router';
import { NotificationNavigationBridge } from '@/src/app/notifications/NotificationNavigationBridge';
import {
  handleNotificationResponse,
  resetNotificationNavigationForTests,
} from '@/src/app/notifications/notificationNavigation';
import { DAILY_REMINDER_ID } from '@/src/app/notifications/notificationIds';
import type { NotificationResponseLike } from '@/src/app/notifications/notificationRouting';

const mockState = (expoRouter as unknown as { __state: { pathname: string } }).__state;
const mockReplace = (expoRouter as unknown as { __replace: jest.Mock }).__replace;

function response(date: number, data: Record<string, unknown> = {}): NotificationResponseLike {
  return {
    actionIdentifier: 'default',
    notification: {
      date,
      request: { identifier: DAILY_REMINDER_ID, content: { data } },
    },
  };
}

describe('NotificationNavigationBridge', () => {
  beforeEach(() => {
    resetNotificationNavigationForTests();
    mockReplace.mockClear();
    mockState.pathname = '/';
  });

  it('冷启动/点击通知后通过 router.replace 进入学习首页', async () => {
    await act(async () => {
      render(<NotificationNavigationBridge />);
    });
    await act(async () => {
      handleNotificationResponse(response(1001));
    });
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('/learning');
  });

  it('已经在目标页时跳过同路径重复导航', async () => {
    mockState.pathname = '/learning';
    await act(async () => {
      render(<NotificationNavigationBridge />);
    });
    await act(async () => {
      handleNotificationResponse(response(1002));
    });
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('播放器带参目标即使当前在 /player 也允许 replace 到新视频', async () => {
    mockState.pathname = '/player';
    await act(async () => {
      render(<NotificationNavigationBridge />);
    });
    await act(async () => {
      handleNotificationResponse(
        response(1003, { url: 'kissly://watch?v=dQw4w9WgXcQ&startAt=12' }),
      );
    });
    expect(mockReplace).toHaveBeenCalledWith('/player?videoId=dQw4w9WgXcQ&startAt=12');
  });
});