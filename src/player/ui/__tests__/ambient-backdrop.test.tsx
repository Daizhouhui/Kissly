import { render } from '@testing-library/react-native';

jest.mock('expo-linear-gradient', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    LinearGradient: (props: Record<string, unknown>) => React.createElement(View, props),
  };
});

jest.mock('expo-image', () => ({ Image: 'Image' }));

const mockReducedMotion = jest.fn(() => false);
jest.mock('../../../app/a11y/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion(),
}));

import { buildAmbientGradient, type AmbientGradient } from '../../../core/foundation';
import { AmbientBackdrop } from '../AmbientBackdrop';
import { DEFAULT_PLAYER_THEME } from '../theme';

const STATIC_DARK: AmbientGradient = buildAmbientGradient('dark', 'soft');
const TINTED_DARK: AmbientGradient = buildAmbientGradient('dark', 'soft', {
  hueDeg: 260,
  chroma: 0.2,
});

function dump(result: { toJSON: () => unknown }): string {
  return JSON.stringify(result.toJSON());
}

describe('AmbientBackdrop（§7 播放器氛围背景：取色→钳制→渐变管线）', () => {
  afterEach(() => {
    mockReducedMotion.mockReturnValue(false);
  });

  it('取色失败/未解析：渲染静态兜底渐变，模糊封面层与向下淡出层保留', async () => {
    const view = await render(
      <AmbientBackdrop videoId="vid123" theme={DEFAULT_PLAYER_THEME} gradient={STATIC_DARK} />,
    );
    const text = dump(view);
    // 静态玫瑰兜底三段色
    expect(text).toContain(STATIC_DARK.top);
    expect(text).toContain(STATIC_DARK.mid);
    expect(text).toContain(STATIC_DARK.base);
    // 模糊封面层保留（地址 / 模糊半径 / 透明度 / 图片过渡）
    expect(text).toContain('mqdefault.jpg');
    expect(text).toContain('"blurRadius":32');
    expect(text).toContain('"opacity":0.22');
    expect(text).toContain('"transition":220');
    // 纯装饰层
    expect(text).toContain('"pointerEvents":"none"');
  });

  it('取色成功：渲染钳制后的氛围渐变（top/mid 跟随 hue，base 仍落地 playerBg）', async () => {
    const view = await render(
      <AmbientBackdrop videoId="vid123" theme={DEFAULT_PLAYER_THEME} gradient={TINTED_DARK} />,
    );
    const text = dump(view);
    expect(text).toContain(TINTED_DARK.top);
    expect(text).toContain(TINTED_DARK.mid);
    expect(text).toContain(TINTED_DARK.base);
    expect(text).not.toContain(STATIC_DARK.top);
  });

  it('非减弱动效：渐变变化时双层叠放交叉淡入（旧层 base + 新层 incoming）', async () => {
    const view = await render(
      <AmbientBackdrop videoId="vid123" theme={DEFAULT_PLAYER_THEME} gradient={STATIC_DARK} />,
    );
    await view.rerender(
      <AmbientBackdrop videoId="vid123" theme={DEFAULT_PLAYER_THEME} gradient={TINTED_DARK} />,
    );
    const text = dump(view);
    // 交叉淡入完成前：旧层与新层同时在树中
    expect(text).toContain(STATIC_DARK.top);
    expect(text).toContain(TINTED_DARK.top);
  });

  it('减弱动效：渐变直接切换，不保留旧层', async () => {
    mockReducedMotion.mockReturnValue(true);
    const view = await render(
      <AmbientBackdrop videoId="vid123" theme={DEFAULT_PLAYER_THEME} gradient={STATIC_DARK} />,
    );
    await view.rerender(
      <AmbientBackdrop videoId="vid123" theme={DEFAULT_PLAYER_THEME} gradient={TINTED_DARK} />,
    );
    const text = dump(view);
    expect(text).toContain(TINTED_DARK.top);
    expect(text).not.toContain(STATIC_DARK.top);
  });

  it('无 videoId 时不渲染背景层', async () => {
    const view = await render(
      <AmbientBackdrop videoId="" theme={DEFAULT_PLAYER_THEME} gradient={STATIC_DARK} />,
    );
    expect(view.toJSON()).toBeNull();
  });
});
