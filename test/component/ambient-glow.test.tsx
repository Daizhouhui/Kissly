import type { SharedValue } from 'react-native-reanimated';
import { render } from '@testing-library/react-native';

jest.mock('expo-linear-gradient', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    LinearGradient: (props: Record<string, unknown>) => React.createElement(View, props),
  };
});

jest.mock('@/src/ui/theme/useTheme', () => {
  const actual = jest.requireActual('@/src/ui/theme/useTheme');
  return {
    ...actual,
    useTheme: () => actual.buildAppTheme('light', 'blue', 'subtle'),
  };
});

import { AmbientGlow } from '@/src/ui/feed/AmbientGlow';
import { RootBackground } from '@/src/ui/root-background';

function dump(result: { toJSON: () => unknown }): string {
  return JSON.stringify(result.toJSON());
}

describe('AmbientGlow / RootBackground（§7 根背景与氛围层）', () => {
  it('默认静态兜底：渲染玫瑰渐变且纯装饰层对读屏隐藏', async () => {
    const view = await render(<AmbientGlow />);
    const text = dump(view);
    expect(text).toContain('#F4D8DC');
    expect(text).toContain('#F5EDEF');
    expect(text).toContain('#F5F5FA');
    expect(text).toContain('"accessibilityElementsHidden":true');
    expect(text).toContain('"importantForAccessibility":"no-hide-descendants"');
    expect(text).toContain('"pointerEvents":"none"');
  });

  it('strong 强度使用对应静态梯度', async () => {
    const view = await render(<AmbientGlow strength="strong" />);
    expect(dump(view)).toContain('#F2D0D9');
  });

  it('tint 输入进入钳制后的动态渐变（不再等于静态玫瑰）', async () => {
    const view = await render(
      <AmbientGlow source={{ kind: 'tint', hueDeg: 260, chroma: 0.2 }} />,
    );
    const text = dump(view);
    expect(text).not.toContain('#F4D8DC');
    expect(text).toContain('#F5F5FA');
  });

  it('传入 scrollY 时外层透明度由滚动插值驱动（原生驱动）', async () => {
    const scrollY = { value: 0 } as unknown as SharedValue<number>;
    const view = await render(<AmbientGlow scrollY={scrollY} fadeDistance={220} />);
    const text = dump(view);
    expect(text).toContain('#F4D8DC');
    expect(text).toContain('"opacity"');
  });

  it('RootBackground 同时渲染页面底色与氛围层，并默认对无障碍隐藏', async () => {
    const view = await render(<RootBackground />);
    const text = dump(view);
    expect(text).toContain('#F5F5FA');
    expect(text).toContain('#F4D8DC');
    expect(text).toContain('"accessibilityElementsHidden":true');
  });
});