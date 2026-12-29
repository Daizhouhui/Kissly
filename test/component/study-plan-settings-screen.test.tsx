import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { translateApp } from '@/src/app/i18n/i18nFacade';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
    useFocusEffect: (callback: () => void) => {
      useEffect(() => {
        callback();
      }, [callback]);
    },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@/src/ui/theme/useTheme', () => {
  const actual = jest.requireActual('@/src/ui/theme/useTheme');
  return {
    ...actual,
    useTheme: () => actual.buildAppTheme('light', 'blue', 'subtle'),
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
  settingsStore: { patch: jest.fn() },
  useSettings: (selector?: (value: unknown) => unknown) => {
    const { normalizeSettings } = jest.requireActual('@/src/core/settings');
    const value = normalizeSettings({});
    return selector ? selector(value) : value;
  },
}));

jest.mock('@/src/app/notifications/dailyReminder', () => ({
  getDailyReminderScheduled: jest.fn(() => Promise.resolve(false)),
  syncDailyReminder: jest.fn(() => Promise.resolve({ status: 'disabled' })),
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), info: jest.fn(), show: jest.fn() },
}));

import { settingsStore } from '@/src/app/runtime/services';
import {
  getDailyReminderScheduled,
  syncDailyReminder,
} from '@/src/app/notifications/dailyReminder';
import { toast } from '@/src/ui/toast/toast';
import StudyPlanSettingsScreen from '@/src/app/screens/settings/StudyPlanSettingsScreen';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);
const patch = settingsStore.patch as jest.Mock;
const syncReminder = syncDailyReminder as jest.Mock;

async function renderScreen() {
  await render(<StudyPlanSettingsScreen />);
  await act(async () => {
    await Promise.resolve();
  });
}

async function pressByLabel(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByLabelText(label));
  });
}

describe('StudyPlanSettingsScreen（W5-14a 学习计划收敛为提醒）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    patch.mockResolvedValue({ ok: true });
    (getDailyReminderScheduled as jest.Mock).mockResolvedValue(false);
  });

  it('移除今日目标进度与每日词/句目标 Stepper，保留提醒开关与时间表单', async () => {
    await renderScreen();
    expect(screen.queryByText(t('settings.studyPlanToday'))).toBeNull();
    expect(screen.queryByText(t('settings.studyPlanDailyGoals'))).toBeNull();
    expect(screen.queryByText(t('settings.studyPlanDailyWords'))).toBeNull();
    expect(screen.queryByText(t('settings.studyPlanDailySentences'))).toBeNull();
    expect(screen.getByText(t('settings.studyPlanReminderTitle'))).toBeTruthy();
    expect(screen.getByText(t('settings.studyPlanReminderTime'))).toBeTruthy();
    expect(screen.getByLabelText(t('a11y.timeField'))).toBeTruthy();
    expect(screen.getByLabelText(t('a11y.saveTime'))).toBeTruthy();
  });

  it('非法时间走 FormField 错误态且不保存', async () => {
    await renderScreen();
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText(t('a11y.timeField')), '25:99');
    });
    await pressByLabel(t('a11y.saveTime'));
    expect(screen.getByText(t('settings.studyPlanBadTime'))).toBeTruthy();
    expect(patch).not.toHaveBeenCalled();
  });

  it('合法时间保存到既有 dailyReminderTime 键', async () => {
    await renderScreen();
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText(t('a11y.timeField')), '21:30');
    });
    await pressByLabel(t('a11y.saveTime'));
    expect(patch).toHaveBeenCalledWith({ dailyReminderTime: '21:30' });
    expect(toast.success).toHaveBeenCalledWith(t('settings.studyPlanTimeSaved'));
  });

  it('开关切换写入既有 dailyReminderEnabled 键并同步本地提醒', async () => {
    syncReminder.mockResolvedValue({ status: 'scheduled', hour: 20, minute: 0 });
    await renderScreen();
    await act(async () => {
      fireEvent.press(screen.getByRole('switch'));
    });
    expect(patch).toHaveBeenCalledWith({ dailyReminderEnabled: true });
    expect(syncReminder).toHaveBeenCalledWith(true, '20:00', 'zh-CN');
  });
});