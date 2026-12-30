import { jest } from '@jest/globals';
import * as Haptics from 'expo-haptics';

import { selectionHaptic } from '../haptics';

jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn() }));

type ExpoMock = jest.Mock<(...args: unknown[]) => Promise<unknown>>;
const mockedSelection = Haptics.selectionAsync as ExpoMock;

describe('haptics（W8-05-1 容错触觉反馈）', () => {
  beforeEach(() => jest.clearAllMocks());

  it('触发 selectionAsync 轻触觉反馈', () => {
    mockedSelection.mockResolvedValue(undefined);
    selectionHaptic();
    expect(mockedSelection).toHaveBeenCalledTimes(1);
  });

  it('触觉反馈抛错时静默降级，不向外抛异常', () => {
    mockedSelection.mockRejectedValue(new Error('unsupported'));
    expect(() => selectionHaptic()).not.toThrow();
  });
});
