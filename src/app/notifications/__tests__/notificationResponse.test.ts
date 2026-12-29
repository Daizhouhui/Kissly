import { DAILY_REMINDER_ID } from '../notificationIds';
import {
  resetNotificationNavigationForTests,
  registerNotificationNavigator,
} from '../notificationNavigation';
import {
  attachNotificationResponseListener,
  processInitialNotificationResponse,
} from '../notificationResponse';
import type { NotificationResponseLike } from '../notificationRouting';

function response(date = 1_700_000_000_000): NotificationResponseLike {
  return {
    actionIdentifier: 'default',
    notification: {
      date,
      request: { identifier: DAILY_REMINDER_ID, content: { data: {} } },
    },
  };
}

describe('notificationResponse', () => {
  beforeEach(() => {
    resetNotificationNavigationForTests();
  });

  it('前台响应监听器注册后收到点击即派发导航', () => {
    const holder: { listener?: (value: NotificationResponseLike) => void } = {};
    const navigate = jest.fn();
    registerNotificationNavigator(navigate);
    const attached = attachNotificationResponseListener({
      addNotificationResponseReceivedListener: (callback) => {
        holder.listener = callback;
        return { remove: jest.fn() };
      },
    });
    expect(attached).toBe(true);
    expect(holder.listener).toBeTruthy();
    holder.listener?.(response());
    expect(navigate).toHaveBeenCalledWith('/learning');
  });

  it('监听器注册抛错时返回 false，不阻塞启动流程', () => {
    const attached = attachNotificationResponseListener({
      addNotificationResponseReceivedListener: () => {
        throw new Error('native unavailable');
      },
    });
    expect(attached).toBe(false);
  });

  it('冷启动初始通知只消费一次并清理原生 pending response', () => {
    const navigate = jest.fn();
    registerNotificationNavigator(navigate);
    const clear = jest.fn();
    const initial = response(555);
    let nativeLast: NotificationResponseLike | null = initial;

    const first = processInitialNotificationResponse(
      () => nativeLast,
      () => {
        nativeLast = null;
        clear();
      },
    );
    expect(first).toBe('/learning');
    expect(clear).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);

    const second = processInitialNotificationResponse(
      () => nativeLast,
      () => clear(),
    );
    expect(second).toBeNull();
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it('冷启动响应与前台监听同 payload 时去重', () => {
    const navigate = jest.fn();
    registerNotificationNavigator(navigate);
    const payload = response(888);
    const holder: { listener?: (value: NotificationResponseLike) => void } = {};
    attachNotificationResponseListener({
      addNotificationResponseReceivedListener: (callback) => {
        holder.listener = callback;
        return {};
      },
    });
    processInitialNotificationResponse(
      () => payload,
      () => undefined,
    );
    holder.listener?.(payload);
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
