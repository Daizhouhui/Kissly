import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { translateApp } from '@/src/app/i18n/i18nFacade';
import { DEFAULT_SETTINGS } from '@/src/core/settings';

const mockSeedTemplates: Array<{ id: string; name: string; patch: Record<string, unknown> }> =
  [];

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
}));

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
    const value = normalizeSettings({ customSubtitleTemplates: mockSeedTemplates });
    return selector ? selector(value) : value;
  },
}));

jest.mock('@/src/ui/toast/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn(), info: jest.fn(), show: jest.fn() },
}));

import { settingsStore } from '@/src/app/runtime/services';
import SubtitleSettingsScreen from '@/src/app/screens/settings/SubtitleSettingsScreen';
import { defaultSubtitleStylePatch } from '@/src/app/screens/settings/subtitlePresets';

const t = (key: string, vars?: Record<string, unknown>) =>
  translateApp('zh-CN', key as never, vars as never);
const patch = settingsStore.patch as jest.Mock;

// 本套件渲染整页字幕设置（多步进器 / 选择行 / 开关 / 弹层），是组件树最重的套件之一；
// 覆盖率 instrumentation 与并发负载下首跑挂载耗时会明显上浮，这里给套件级超时作为兜底。
// 断言等待仍一律走确定性的异步查询（findBy*），不靠放大全局超时掩盖时序抖动。
jest.setTimeout(20000);

async function renderScreen() {
  await render(<SubtitleSettingsScreen />);
  // 冲刷挂载阶段尚未落定的微任务与副作用（如 useReducedMotion 的 AccessibilityInfo promise），
  // 避免后续断言抢在 commit 之前执行。
  await act(async () => {
    await Promise.resolve();
  });
}

type TestNode = {
  props?: Record<string, unknown>;
  children?: TestNode[];
  instance?: TestNode;
};

function walk(node: unknown, parent: TestNode | null, out: Array<{ node: TestNode; parent: TestNode | null }>): void {
  if (!node || typeof node !== 'object') return;
  const current = (node as TestNode).instance ?? (node as TestNode);
  if (current.props) out.push({ node: current, parent });
  (current.children ?? []).forEach((child) => walk(child, current, out));
}

describe('SubtitleSettingsScreen（W7-13 字幕设置页接入契约）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    patch.mockResolvedValue({ ok: true });
  });

  it('四个内置预设按契约 id 渲染，默认预设高亮', async () => {
    await renderScreen();
    const presetKeys = [
      'settings.presetDefault',
      'settings.presetCompact',
      'settings.presetCinema',
      'settings.presetFocus',
    ];
    for (const key of presetKeys) {
      const name = t(key);
      await expect(
        screen.findByRole('button', { name: t('a11y.presetCard', { name }) }),
      ).resolves.toBeTruthy();
    }
    const defaultCard = await screen.findByRole('button', {
      name: t('a11y.presetCard', { name: t('settings.presetDefault') }),
    });
    expect(defaultCard.props.accessibilityState).toEqual({ selected: true });
  });

  it('预览同时渲染原文与译文样例，文案来自三语字典', async () => {
    await renderScreen();
    await expect(screen.findByText(t('settings.previewOriginal'))).resolves.toBeTruthy();
    await expect(screen.findByText(t('settings.previewTranslation'))).resolves.toBeTruthy();
  });

  it('字号步进器按契约步长写入，减小按钮在当前值 20 时可点', async () => {
    await renderScreen();
    const decrease = await screen.findByRole('button', {
      name: t('a11y.stepperDecrease', { label: t('settings.fontSize') }),
    });
    expect(decrease.props.accessibilityState.disabled).toBe(false);
    await act(async () => {
      fireEvent.press(decrease);
    });
    expect(patch).toHaveBeenCalledWith({
      subtitle: expect.objectContaining({ fontSize: 19 }),
    });
  });

  it('恢复默认字幕外观只写回样式字段，行为开关保持现状', async () => {
    await renderScreen();
    const resetRow = await screen.findByText(t('settings.subtitleStyleReset'));
    await act(async () => {
      fireEvent.press(resetRow);
    });
    const confirm = await screen.findByRole('button', { name: t('settings.subtitleStyleReset') });
    await act(async () => {
      fireEvent.press(confirm);
    });
    expect(patch).toHaveBeenCalledTimes(1);
    const next = patch.mock.calls[0][0] as { subtitle: Record<string, unknown> };
    expect(next.subtitle).toMatchObject(defaultSubtitleStylePatch());
    expect(next.subtitle.showOnVideo).toBe(DEFAULT_SETTINGS.subtitle.showOnVideo);
    expect(next.subtitle.autoNext).toBe(DEFAULT_SETTINGS.subtitle.autoNext);
    expect(next.subtitle.repeatCount).toBe(DEFAULT_SETTINGS.subtitle.repeatCount);
  });

  it('点选字体选项打开选择面板，选项与契约白名单一致并显示回退说明', async () => {
    await renderScreen();
    const originalFontRow = await screen.findByText(t('settings.originalFont'));
    await act(async () => {
      fireEvent.press(originalFontRow);
    });
    await expect(
      screen.findByRole('header', { name: t('settings.originalFont') }),
    ).resolves.toBeTruthy();
    const radios = await screen.findAllByRole('radio');
    expect(radios).toHaveLength(5);
    expect(await screen.findAllByText(t('settings.fontFallbackSans'))).toHaveLength(2);
    expect(await screen.findByText(t('settings.fontFallbackSerif'))).toBeTruthy();
  });

  it('竖屏字号快捷档按契约取值，点选大号写入对应字号', async () => {
    await renderScreen();
    // 竖屏 large 档 = 20（standard）之上的 26；accessibilityLabel 含档位与数值以便定位。
    const largeChip = await screen.findByRole('button', { name: '大 · 26' });
    await act(async () => {
      fireEvent.press(largeChip);
    });
    expect(patch).toHaveBeenCalledWith({
      subtitle: expect.objectContaining({ fontSize: 26 }),
    });
  });

  it('重复次数快捷档渲染 3/5/10，点选 5 写入重复次数', async () => {
    await renderScreen();
    await expect(screen.findByRole('button', { name: '3 · 3' })).resolves.toBeTruthy();
    await expect(screen.findByRole('button', { name: '10 · 10' })).resolves.toBeTruthy();
    const repeatFive = await screen.findByRole('button', { name: '5 · 5' });
    await act(async () => {
      fireEvent.press(repeatFive);
    });
    expect(patch).toHaveBeenCalledWith({
      subtitle: expect.objectContaining({ repeatCount: 5 }),
    });
  });

  it('edgeStyle 仅提供无/阴影两档，选择阴影写入 edgeStyle', async () => {
    await renderScreen();
    const edgeRow = await screen.findByText(t('settings.edgeStyle'));
    await act(async () => {
      fireEvent.press(edgeRow);
    });
    await expect(
      screen.findByRole('header', { name: t('settings.edgeStyle') }),
    ).resolves.toBeTruthy();
    const radios = await screen.findAllByRole('radio');
    expect(radios).toHaveLength(2);
    const shadowRadio = await screen.findByRole('radio', {
      name: t('settings.edgeStyleShadow'),
    });
    await act(async () => {
      fireEvent.press(shadowRadio);
    });
    expect(patch).toHaveBeenCalledWith({
      subtitle: expect.objectContaining({ edgeStyle: 'shadow' }),
    });
  });

  it('自定义模板列表末行不绘制分隔线，首行保留 hairline 分隔线', async () => {
    mockSeedTemplates.push(
      { id: 'tpl-1', name: '模板一', patch: {} },
      { id: 'tpl-2', name: '模板二', patch: {} },
    );
    await renderScreen();

    const nodes: Array<{ node: TestNode; parent: TestNode | null }> = [];
    walk(screen.root, null, nodes);

    const byName = (name: string) =>
      nodes.find(({ node }) => node.props?.children === name);
    const climb = (entry: { node: TestNode; parent: TestNode | null } | undefined) => {
      let current: TestNode | null = entry?.parent ?? null;
      while (current) {
        const style = StyleSheet.flatten(
          (current.props?.style ?? {}) as Record<string, unknown>,
        ) as Record<string, unknown>;
        if (style.minHeight === 64) return current;
        current = nodes.find((n) => n.node === current)?.parent ?? null;
      }
      return null;
    };

    const last = byName('模板二');
    expect(last).toBeTruthy();
    const lastRow = climb(last);
    expect(lastRow).toBeTruthy();
    const lastRowStyle = StyleSheet.flatten(
      (lastRow?.props?.style ?? {}) as Record<string, unknown>,
    ) as Record<string, unknown>;
    expect(lastRowStyle.borderBottomWidth).toBeFalsy();

    const first = byName('模板一');
    expect(first).toBeTruthy();
    const firstRow = climb(first);
    expect(firstRow).toBeTruthy();
    const firstRowStyle = StyleSheet.flatten(
      (firstRow?.props?.style ?? {}) as Record<string, unknown>,
    ) as Record<string, unknown>;
    expect(firstRowStyle.borderBottomWidth).toBe(StyleSheet.hairlineWidth);

    mockSeedTemplates.length = 0;
  });

  it('showOnVideo 开关带说明文案，关闭后写入 false', async () => {
    await renderScreen();
    await expect(screen.findByText(t('settings.showOnVideoDesc'))).resolves.toBeTruthy();
    const showRow = await screen.findByText(t('settings.showOnVideo'));
    await act(async () => {
      fireEvent.press(showRow);
    });
    expect(patch).toHaveBeenCalledWith({
      subtitle: expect.objectContaining({ showOnVideo: false }),
    });
  });
});
