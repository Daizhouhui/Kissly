import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { create } from 'zustand';

/**
 * 设置区常驻容器：导航状态放在模块级 store 里，容器本体挂在
 * `app/_layout.tsx` 的 Stack 之上（见 `settings-shell.tsx`），
 * 不再是一个 expo-router 路由。
 *
 * 为什么不是路由：Stack 的 push/pop 会创建/销毁屏幕实例，`router.back()`
 * 后页面就被卸载，下次进入又要重新挂载一遍——这正是用户说的
 * "每次点开都像重新打开一个网页加载"。
 *
 * 现在：子页首次打开时挂载，之后只切换显隐；进出设置区也只是一层
 * 常驻视图的显示/隐藏，没有路由过渡，也没有首帧空白。
 *
 * 单独成文件（不含 JSX、不引入任何设置页）是为了让 `components.tsx`
 * 可以安全依赖它，而不会和设置页形成循环引用。
 */
export type SettingsScreenKey =
  | 'language'
  | 'translation'
  | 'voice'
  | 'appearance'
  | 'subtitle'
  | 'playback'
  | 'webdav'
  | 'more'
  | 'cache'
  | 'export'
  | 'about'
  | 'self-check'
  | 'study-plan';

type SettingsShellState = {
  /** 当前层级栈，最后一项是正在显示的那屏；空数组表示设置区已关闭。 */
  stack: SettingsScreenKey[];
  /** 已经挂载过的屏，挂载后永不卸载，切回来只是显示。 */
  mounted: SettingsScreenKey[];
  open: (key: SettingsScreenKey) => void;
  back: () => void;
  close: () => void;
};

export const useSettingsShellStore = create<SettingsShellState>((set, get) => ({
  stack: [],
  mounted: [],
  open: (key) =>
    set((state) => {
      const top = state.stack.length - 1;
      if (top >= 0 && state.stack[top] === key) return state;
      const existing = state.stack.indexOf(key);
      // 目标屏已经在栈里（比如从"更多"点回"播放"）就回退到它，不重复入栈。
      const stack =
        existing >= 0 ? state.stack.slice(0, existing + 1) : [...state.stack, key];
      const mounted = state.mounted.includes(key)
        ? state.mounted
        : [...state.mounted, key];
      return { stack, mounted };
    }),
  back: () => {
    const { stack } = get();
    set({ stack: stack.length > 1 ? stack.slice(0, -1) : [] });
  },
  close: () => set({ stack: [] }),
}));

/** 打开设置区里的某一屏（入口可在任意组件的事件回调里直接调用）。 */
export function openSettings(key: SettingsScreenKey) {
  useSettingsShellStore.getState().open(key);
}

/** 设置区退一层；已在最外层时整个关闭。 */
export function settingsBack() {
  useSettingsShellStore.getState().back();
}

/** 直接关闭设置区（用于从设置区跳到区外的页面）。 */
export function closeSettings() {
  useSettingsShellStore.getState().close();
}

/**
 * 空闲预挂载：设置区打开过一次之后，这一屏就一直在内存里。
 * 冷启动后调用一次，可以让"我的 → 设置"首次点击也不需要等挂载。
 */
export function warmSettingsShell(key: SettingsScreenKey = 'more') {
  const store = useSettingsShellStore.getState();
  store.open(key);
  store.close();
}

/**
 * 分批预挂载：一屏一屏错开挂，避免一次性把 8 个设置页全部渲染造成的长任务。
 * 只在冷启动空闲时调用（见 `settings-shell.tsx` 的 `warmSettingsArea`）。
 */
export function warmSettingsShellMany(keys: SettingsScreenKey[], gapMs = 200) {
  keys.forEach((key, index) => {
    setTimeout(() => warmSettingsShell(key), index * gapMs);
  });
}

/** 旧的深链地址（`/settings/xxx` 仍作为独立路由保留，供系统直达场景使用）。 */
export function settingsHref(key: SettingsScreenKey) {
  return `/settings/${key}` as any;
}

export function useSettingsNavigate() {
  return useCallback((key: SettingsScreenKey) => openSettings(key), []);
}

/**
 * 返回上一屏：设置区打开时退一层，否则退路由。
 * NavHeader 同时被设置区内外使用，所以必须保留路由兜底。
 */
export function useSettingsBack() {
  const router = useRouter();
  return useCallback(() => {
    if (useSettingsShellStore.getState().stack.length > 0) {
      settingsBack();
      return;
    }
    router.back();
  }, [router]);
}