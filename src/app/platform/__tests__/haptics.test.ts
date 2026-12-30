import { jest } from '@jest/globals';
import * as Haptics from 'expo-haptics';

import { errorHaptic, impactHaptic, selectionHaptic, successHaptic } from '../haptics';

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(),
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Error: 'error', Warning: 'warning' },
}));

type ExpoMock = jest.Mock<(...args: unknown[]) => Promise<unknown>>;
const mockedSelection = Haptics.selectionAsync as ExpoMock;
const mockedImpact = Haptics.impactAsync as ExpoMock;
const mockedNotification = Haptics.notificationAsync as ExpoMock;

describe('haptics（容错触觉反馈包装）', () => {
  beforeEach(() => jest.clearAllMocks());

  it('selectionHaptic 触发 selectionAsync 轻触觉反馈', () => {
    mockedSelection.mockResolvedValue(undefined);
    selectionHaptic();
    expect(mockedSelection).toHaveBeenCalledTimes(1);
  });

  it('impactHaptic 默认 Light 冲击反馈，可传入指定档位', () => {
    mockedImpact.mockResolvedValue(undefined);
    impactHaptic();
    expect(mockedImpact).toHaveBeenCalledWith('light');
    impactHaptic(Haptics.ImpactFeedbackStyle.Medium);
    expect(mockedImpact).toHaveBeenLastCalledWith('medium');
  });

  it('successHaptic / errorHaptic 走 notificationAsync 对应类型', () => {
    mockedNotification.mockResolvedValue(undefined);
    successHaptic();
    expect(mockedNotification).toHaveBeenLastCalledWith('success');
    errorHaptic();
    expect(mockedNotification).toHaveBeenLastCalledWith('error');
  });

  it('触觉反馈抛错或 Promise reject 时静默降级，不向外抛异常', () => {
    mockedSelection.mockRejectedValue(new Error('unsupported'));
    mockedImpact.mockRejectedValue(new Error('unsupported'));
    mockedNotification.mockRejectedValue(new Error('unsupported'));
    expect(() => selectionHaptic()).not.toThrow();
    expect(() => impactHaptic()).not.toThrow();
    expect(() => successHaptic()).not.toThrow();
    expect(() => errorHaptic()).not.toThrow();
  });
});
