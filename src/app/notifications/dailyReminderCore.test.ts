import { DAILY_REMINDER_ID, type ReminderNotificationPort } from '@/src/core/learning';
import { syncDailyReminderWithPort } from './dailyReminderCore';

function createFakePort(options: { granted?: boolean; failSchedule?: boolean } = {}) {
  const calls: string[] = [];
  const scheduled: Array<{
    id: string;
    hour: number;
    minute: number;
    title: string;
    body: string;
  }> = [];
  const port: ReminderNotificationPort = {
    async cancel(id) {
      calls.push(`cancel:${id}`);
    },
    async ensureChannel() {
      calls.push('ensureChannel');
    },
    async requestPermission() {
      calls.push('requestPermission');
      return options.granted ?? true;
    },
    async scheduleDaily(input) {
      calls.push(`schedule:${input.hour}:${input.minute}`);
      if (options.failSchedule) throw new Error('schedule failed');
      scheduled.push(input);
    },
  };
  return { port, calls, scheduled };
}

describe('syncDailyReminderWithPort', () => {
  it('cancels and returns disabled when turned off', async () => {
    const fake = createFakePort();
    const result = await syncDailyReminderWithPort({
      enabled: false,
      time: '20:00',
      port: fake.port,
    });
    expect(result).toEqual({ status: 'disabled' });
    expect(fake.calls).toEqual([`cancel:${DAILY_REMINDER_ID}`]);
  });

  it('schedules the daily reminder when permission is granted', async () => {
    const fake = createFakePort();
    const result = await syncDailyReminderWithPort({
      enabled: true,
      time: '07:30',
      lang: 'en-US',
      port: fake.port,
    });
    expect(result).toEqual({ status: 'scheduled', hour: 7, minute: 30 });
    expect(fake.scheduled).toHaveLength(1);
    expect(fake.scheduled[0].id).toBe(DAILY_REMINDER_ID);
    expect(fake.scheduled[0].title).toBe('Kissly daily study');
  });

  it('returns denied when permission is refused', async () => {
    const fake = createFakePort({ granted: false });
    const result = await syncDailyReminderWithPort({
      enabled: true,
      time: '20:00',
      port: fake.port,
    });
    expect(result).toEqual({ status: 'denied' });
    expect(fake.scheduled).toHaveLength(0);
  });

  it('falls back to 20:00 for an invalid time', async () => {
    const fake = createFakePort();
    const result = await syncDailyReminderWithPort({
      enabled: true,
      time: '99:99',
      port: fake.port,
    });
    expect(result).toEqual({ status: 'scheduled', hour: 20, minute: 0 });
  });

  it('returns unavailable when scheduling throws', async () => {
    const fake = createFakePort({ failSchedule: true });
    const result = await syncDailyReminderWithPort({
      enabled: true,
      time: '20:00',
      port: fake.port,
    });
    expect(result).toEqual({ status: 'unavailable', message: 'schedule failed' });
  });

  it('is idempotent: rescheduling cancels the previous reminder first', async () => {
    const fake = createFakePort();
    await syncDailyReminderWithPort({ enabled: true, time: '08:00', port: fake.port });
    await syncDailyReminderWithPort({ enabled: true, time: '09:00', port: fake.port });
    expect(fake.calls.filter((call) => call.startsWith('cancel:'))).toHaveLength(2);
    expect(fake.scheduled.map((item) => item.hour)).toEqual([8, 9]);
  });
});
