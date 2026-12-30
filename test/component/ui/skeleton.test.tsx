import { Animated, StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';

jest.mock('@/src/ui/theme/useTheme', () => {
  const actual = jest.requireActual<typeof import('@/src/ui/theme/useTheme')>(
    '@/src/ui/theme/useTheme',
  );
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

const mockReducedMotion = { value: true };
jest.mock('@/src/app/a11y/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion.value,
}));

import { translateApp } from '@/src/app/i18n/i18nFacade';
import {
  Skeleton,
  SkeletonGrid,
  SkeletonList,
  type SkeletonVariant,
} from '@/src/ui/components/Skeleton';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);

type TestNode = {
  props: Record<string, unknown>;
  children: TestNode[];
};

type BarInstance = {
  props: { style: Record<string, unknown>; importantForAccessibility: string };
};

function walk(node: unknown, out: TestNode[]): TestNode[] {
  if (!node || typeof node !== 'object') return out;
  const current = node as TestNode;
  if (current.props) out.push(current);
  (current.children ?? []).forEach((child) => walk(child, out));
  return out;
}

function hiddenBars(): BarInstance[] {
  const root = screen.root as unknown as TestNode;
  return walk(root, [])
    .filter((n) => n.props.accessibilityElementsHidden === true)
    .map((n) => n as unknown as BarInstance);
}

function styleOf(bar: BarInstance): Record<string, unknown> {
  return StyleSheet.flatten(bar.props.style) as Record<string, unknown>;
}

describe('Skeleton 共享骨架基础层（W8-10a）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockReducedMotion.value = true;
  });

  describe('SkeletonList 向后兼容', () => {
    it('无 variant 时等价 videoRow，按 count 渲染视频行骨架', async () => {
      await render(<SkeletonList count={3} />);
      const bars = hiddenBars();
      // 3 行 ×（1 缩略图 + 3 文本条）= 12 条
      expect(bars.length).toBe(12);
      const firstBar = styleOf(bars[0]);
      expect(firstBar.width).toBe(168);
      expect(firstBar.height).toBe(94);
      expect(firstBar.borderRadius).toBe(14);
    });

    it('内置 progressbar 包装：role/label/busy，不播报骨架假文本', async () => {
      await render(<SkeletonList count={2} />);
      const wrapper = screen.getByRole('progressbar', { name: t('common.loading') });
      expect(wrapper.props.accessibilityState).toMatchObject({ busy: true });
      expect(screen.queryByText(t('common.loading'))).toBeNull();
    });

    it('透传 testID 与 style', async () => {
      await render(<SkeletonList testID="skeleton-list" style={{ padding: 0 }} />);
      expect(screen.getByTestId('skeleton-list')).toBeTruthy();
    });
  });

  describe('行/卡变体', () => {
    const variants: SkeletonVariant[] = [
      'videoRow',
      'squareRow',
      'avatarRow',
      'textCard',
      'statCard',
    ];

    it.each(variants)('变体 %s 渲染骨架，内部条对读屏隐藏', async (variant) => {
      await render(<SkeletonList variant={variant} count={2} />);
      expect(screen.getByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
      const bars = hiddenBars();
      expect(bars.length).toBeGreaterThan(0);
      bars.forEach((node: BarInstance) => {
        expect(node.props.importantForAccessibility).toBe('no-hide-descendants');
      });
    });

    it('squareRow 使用 108×108 方形缩略位', async () => {
      await render(<SkeletonList variant="squareRow" count={1} />);
      const firstBar = styleOf(hiddenBars()[0]);
      expect(firstBar.width).toBe(108);
      expect(firstBar.height).toBe(108);
    });

    it('avatarRow 使用 48×48 圆形头像位与右侧按钮位', async () => {
      await render(<SkeletonList variant="avatarRow" count={1} />);
      const bars = hiddenBars();
      const avatar = styleOf(bars[0]);
      expect(avatar.width).toBe(48);
      expect(avatar.height).toBe(48);
      expect(avatar.borderRadius).toBe(999);
      const button = styleOf(bars[bars.length - 1]);
      expect(button.width).toBe(32);
      expect(button.height).toBe(32);
    });

    it('textCard 无媒体位，分层文本条 + 右侧图标位', async () => {
      await render(<SkeletonList variant="textCard" showIcon count={1} />);
      const bars = hiddenBars();
      // 6 文本条 + 1 图标位
      expect(bars.length).toBe(7);
      const icon = styleOf(bars[bars.length - 1]);
      expect(icon.width).toBe(24);
      expect(icon.height).toBe(24);
    });

    it('statCard 大数字条 + 标签条，showIcon 控制右侧图标位', async () => {
      await render(<SkeletonList variant="statCard" showIcon count={1} />);
      // 2 文本条 + 1 图标位
      expect(hiddenBars().length).toBe(3);
      await render(<SkeletonList variant="statCard" count={1} />);
      expect(hiddenBars().length).toBe(2);
    });
  });

  describe('SkeletonGrid', () => {
    it('按 columns/count 分组渲染，内置 progressbar 包装', async () => {
      await render(<SkeletonGrid columns={2} count={5} />);
      expect(screen.getByRole('progressbar', { name: t('common.loading') })).toBeTruthy();
      // 5 个 videoRow 单元格 × 4 条 = 20
      expect(hiddenBars().length).toBe(20);
    });

    it('透传 testID', async () => {
      await render(<SkeletonGrid testID="skeleton-grid" />);
      expect(screen.getByTestId('skeleton-grid')).toBeTruthy();
    });
  });

  describe('脉冲动画与 reducedMotion', () => {
    it('reducedMotion 关闭且默认开启动画时启动 Animated.loop', async () => {
      mockReducedMotion.value = false;
      const loopSpy = jest.spyOn(Animated, 'loop');
      await render(<Skeleton animated />);
      expect(loopSpy).toHaveBeenCalledTimes(1);
      loopSpy.mockRestore();
    });

    it('animated=false 时不启动动画循环', async () => {
      const loopSpy = jest.spyOn(Animated, 'loop');
      await render(<Skeleton animated={false} />);
      expect(loopSpy).not.toHaveBeenCalled();
      loopSpy.mockRestore();
    });

    it('系统减弱动态效果时不启动动画循环', async () => {
      const loopSpy = jest.spyOn(Animated, 'loop');
      await render(<Skeleton />);
      expect(loopSpy).not.toHaveBeenCalled();
      loopSpy.mockRestore();
    });
  });

  describe('基础 Skeleton', () => {
    it('circle 形状使用 999 圆角', async () => {
      await render(<Skeleton shape="circle" width={48} height={48} />);
      const bar = styleOf(hiddenBars()[0]);
      expect(bar.borderRadius).toBe(999);
    });

    it('填充色取自主题 skeleton token，不写死 hex', async () => {
      await render(<Skeleton />);
      const bar = styleOf(hiddenBars()[0]);
      expect(bar.backgroundColor).toContain('rgba');
    });
  });
});
