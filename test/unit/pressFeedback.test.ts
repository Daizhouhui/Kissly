import { pressFeedback } from '@/src/ui/components/pressFeedback';

describe('pressFeedback（共享按压反馈档）', () => {
  it('按压态返回 0.9 轻 opacity + 0.97 scale', () => {
    expect(pressFeedback(true)).toEqual({ opacity: 0.9, transform: [{ scale: 0.97 }] });
  });

  it('空闲态返回 opacity 1 + scale 1', () => {
    expect(pressFeedback(false)).toEqual({ opacity: 1, transform: [{ scale: 1 }] });
  });

  it('自定义 scale 档位生效', () => {
    expect(pressFeedback(true, 0.96)).toEqual({ opacity: 0.9, transform: [{ scale: 0.96 }] });
  });
});
