import { useEffect } from 'react';

import { useAppStore } from '@/src/core/store';

type Props = {
  webRef: { current: any };
};

/**
 * 「播放手势」开关 → WebView 的桥。
 *
 * 这个订阅必须落在子组件里：挂在播放页页面体会让整个播放页为这个开关重渲染
 * （S3 收窄订阅）。本组件只渲染 null，翻开关时也只有它自己重新执行。
 */
export function PlayerGestureBridge({ webRef }: Props) {
  const gesturesOn = useAppStore(
    (state) => state.settings.playerGestures !== false
  );
  useEffect(() => {
    try {
      webRef.current?.injectJavaScript(
        `window.__kissGesturesEnabled=${gesturesOn ? 'true' : 'false'};true;`
      );
    } catch {}
  }, [gesturesOn, webRef]);
  return null;
}