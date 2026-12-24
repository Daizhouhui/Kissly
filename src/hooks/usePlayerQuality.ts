import { useCallback, useEffect, useRef, useState } from 'react';

import { isQualityPref, loadQualityPref, type QualityPref } from '../core/playerQuality';

type SendScript = (script: string) => void;

type UsePlayerQualityOptions = {
  /** 向播放 WebView 注入脚本。 */
  send: SendScript;
  /** 打开画质弹层前的收口动作（关模式菜单、关倍速弹层）。 */
  closeSheets: () => void;
  /** 控制画质弹层显隐。 */
  setQualitySheetOpen: (open: boolean) => void;
};

/**
 * 播放页「本次播放的画质偏好」域。
 *
 * 状态、持久化读取、以及和 YouTube WebView 之间的画质协议全部收在这里，
 * 页面只负责把返回的 action 接到按钮和消息处理上，不再自己维护 ref 与副作用。
 */
export function usePlayerQuality({
  send,
  closeSheets,
  setQualitySheetOpen,
}: UsePlayerQualityOptions) {
  const [qualityPref, setQualityPref] = useState<QualityPref>('auto');
  const qualityPrefRef = useRef<QualityPref>('auto');

  // 回调全部走 ref，保证三个 action 的引用稳定，避免页面里的大 deps 反复失效。
  const sendRef = useRef(send);
  sendRef.current = send;
  const closeSheetsRef = useRef(closeSheets);
  closeSheetsRef.current = closeSheets;
  const setSheetRef = useRef(setQualitySheetOpen);
  setSheetRef.current = setQualitySheetOpen;

  /** 把当前偏好推给 WebView 的播放内核（加载完成、设置变化时用）。 */
  const pushQualityToWeb = useCallback(() => {
    const pref = qualityPrefRef.current || 'auto';
    sendRef.current(
      `window.__kiss && window.__kiss.qualitySettings && window.__kiss.qualitySettings(${JSON.stringify(pref)}); true;`
    );
  }, []);

  /** 只更新偏好，不触发任何播放器动作（供外部同步设置时用）。 */
  const setQualityPrefValue = useCallback((pref: QualityPref) => {
    qualityPrefRef.current = pref;
    setQualityPref(pref);
  }, []);

  /** 用户在弹层里手选一个档位：写偏好、收弹层、通知播放内核。 */
  const applyQualityPref = useCallback((pref: QualityPref) => {
    if (!isQualityPref(pref)) return;
    qualityPrefRef.current = pref;
    setQualityPref(pref);
    setSheetRef.current(false);
    // 播放页弹层只是当前这次播放的手动覆盖，等价于在 YouTube 原生菜单点一次档位；
    // 全局默认画质统一在「我的 → 播放设置」里维护。
    sendRef.current(
      `window.__kiss && window.__kiss.quality(${JSON.stringify(pref)}); true;`
    );
  }, []);

  /** 打开画质弹层：先向内核要一次可用档位，再显示弹层。 */
  const openQualitySheet = useCallback(() => {
    closeSheetsRef.current();
    sendRef.current('window.__kiss && window.__kiss.qualities && window.__kiss.qualities(); true;');
    setSheetRef.current(true);
  }, []);

  useEffect(() => {
    let mounted = true;
    loadQualityPref().then((savedPref) => {
      if (!mounted) return;
      qualityPrefRef.current = savedPref;
      setQualityPref(savedPref);
      pushQualityToWeb();
    });
    return () => {
      mounted = false;
    };
  }, [pushQualityToWeb]);

  return {
    qualityPref,
    qualityPrefRef,
    applyQualityPref,
    openQualitySheet,
    pushQualityToWeb,
    setQualityPrefValue,
  };
}