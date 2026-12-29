import {
  notificationResponseKey,
  resolveNotificationHref,
  type NotificationResponseLike,
} from '../notificationRouting';
import { DAILY_REMINDER_ID } from '../notificationIds';

function response(
  identifier: string,
  data?: Record<string, unknown>,
  date = 1_700_000_000_000,
): NotificationResponseLike {
  return {
    actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
    notification: {
      date,
      request: {
        identifier,
        content: { data },
      },
    },
  };
}

describe('notificationRouting', () => {
  it('每日学习提醒点击后进入学习首页', () => {
    expect(resolveNotificationHref(response(DAILY_REMINDER_ID))).toBe('/learning');
  });

  it('每日学习提醒携带无效目标时仍安全回落到学习首页', () => {
    expect(
      resolveNotificationHref(response(DAILY_REMINDER_ID, { url: 'javascript:alert(1)' })),
    ).toBe('/learning');
    expect(resolveNotificationHref(response(DAILY_REMINDER_ID, { url: '/not-a-route' }))).toBe(
      '/learning',
    );
  });

  it('兼容 kissly://watch 深链并校验 videoId/startAt', () => {
    const href = resolveNotificationHref(
      response(DAILY_REMINDER_ID, {
        url: 'kissly://watch?v=abc123XYZ_-&title=Hello%20World&startAt=12',
      }),
    );
    expect(href).toBe('/player?videoId=abc123XYZ_-&title=Hello+World&startAt=12');
  });

  it('支持 data 中直接携带 videoId（WatchDeepLink 同义）', () => {
    expect(
      resolveNotificationHref(response('other', { videoId: 'dQw4w9WgXcQ', startAt: '30' })),
    ).toBe('/player?videoId=dQw4w9WgXcQ&startAt=30');
    expect(resolveNotificationHref(response('other', { videoId: 'bad id' }))).toBe('/');
  });

  it('支持白名单安全路由与收藏 tab 参数', () => {
    expect(resolveNotificationHref(response('other', { target: '/favorites?tab=sentence' }))).toBe(
      '/favorites?tab=sentence',
    );
    expect(resolveNotificationHref(response('other', { route: '/settings/study-plan' }))).toBe(
      '/settings/study-plan',
    );
  });

  it('无有效目标或未知通知安全落到首页，不产生无效路由', () => {
    expect(resolveNotificationHref(null)).toBeNull();
    expect(resolveNotificationHref(response('unknown'))).toBe('/');
    expect(resolveNotificationHref(response('unknown', { url: 'https://evil.example/x' }))).toBe(
      '/',
    );
    expect(resolveNotificationHref(response('unknown', { href: '/favorites?tab=bad' }))).toBe(
      '/favorites',
    );
  });

  it('dedupe key 由动作、identifier 与通知时间组成', () => {
    expect(notificationResponseKey(response(DAILY_REMINDER_ID, undefined, 123))).toContain(
      `${DAILY_REMINDER_ID}:123`,
    );
    expect(notificationResponseKey(response(DAILY_REMINDER_ID, undefined, 124))).not.toBe(
      notificationResponseKey(response(DAILY_REMINDER_ID, undefined, 123)),
    );
  });
});
