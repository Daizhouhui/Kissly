import { isReducedMotionActive } from '../useReducedMotion';

describe('isReducedMotionActive（E10 初值竞态）', () => {
  it('系统值尚未解析（null）时保守按减弱动效处理', () => {
    expect(isReducedMotionActive(null)).toBe(true);
  });

  it('系统值解析后跟随系统结果', () => {
    expect(isReducedMotionActive(true)).toBe(true);
    expect(isReducedMotionActive(false)).toBe(false);
  });
});
