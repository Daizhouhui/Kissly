import { DAILY_REMINDER_ID } from '../notificationIds';
import {
  handleNotificationResponse,
  registerNotificationNavigator,
  resetNotificationNavigationForTests,
} from '../notificationNavigation';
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

describe('notificationNavigation', () => {
  beforeEach(() => {
    resetNotificationNavigationForTests();
  });

  it('已注册导航器时点击通知直接导航到解析后的路由', () => {
    const navigate = jest.fn();
    registerNotificationNavigator(navigate);
    expect(handleNotificationResponse(response())).toBe('/learning');
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/learning');
  });

  it('同一通知响应重复送达只导航一次', () => {
    const navigate = jest.fn();
    registerNotificationNavigator(navigate);
    const payload = response();
    handleNotificationResponse(payload);
    handleNotificationResponse(payload);
    handleNotificationResponse({ ...payload, notification: { ...payload.notification } });
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('导航器尚未就绪时先暂存目标，注册后只补跳一次', () => {
    const first = handleNotificationResponse(response(111));
    expect(first).toBe('/learning');
    const navigate = jest.fn();
    const unregister = registerNotificationNavigator(navigate);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/learning');
    unregister();
    handleNotificationResponse(response(222));
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('无效响应不导航也不入队', () => {
    const navigate = jest.fn();
    registerNotificationNavigator(navigate);
    expect(handleNotificationResponse(null)).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });
});
