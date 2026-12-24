import { useEffect, useRef, useState, type RefObject } from 'react';
import type { WebViewMessageEvent } from 'react-native-webview';

import { tr } from '@/src/core/i18n';
import { useAppStore } from '@/src/core/store';
import type { Subscription } from '@/src/core/types';
import { resolveChannelInput } from '@/src/core/youtube/channel';
import { CHANNEL_BRIDGE } from '@/src/core/youtube/loginProbeScript';
import { isAllowedYoutubeProbeUrl } from '@/src/ui/youtube-login-probe-url';
import {
  normalizeYoutubeAvatarUrl,
  upgradeYoutubeAvatarUrl,
} from '@/src/ui/youtube-avatar-url';

type ExtractedChannel = {
  channelId: string;
  title: string;
  handle?: string;
  avatar?: string;
};

type ExtractDebug = {
  data?: number;
  dom?: number;
  domLinks?: number;
  unresolved?: number;
  path?: string;
};

export type YoutubeWebViewHandle = {
  reload?: () => void;
  injectJavaScript?: (script: string) => void;
} | null;

/**
 * YouTube 账户页的登录与导入状态机：加载进度、登录态、频道抓取、复核弹层。
 * 页面只负责把状态渲染出来，并把 WebView 的四个生命周期回调接到这里。
 */
export function useYoutubeLoginFlow(webRef: RefObject<YoutubeWebViewHandle>) {
  const addSubscriptions = useAppStore((state) => state.addSubscriptions);
  const subscriptions = useAppStore((state) => state.subscriptions);
  const setYoutubeLoginStatus = useAppStore((state) => state.setYoutubeLoginStatus);
  const setYoutubeAvatar = useAppStore((state) => state.setYoutubeAvatar);

  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressHideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasLoadedRef = useRef(false);
  const firstLoadRef = useRef(true);

  const [status, setStatus] = useState(tr('请在上方网页中登录 YouTube 账号'));
  const [progress, setProgress] = useState(0.06);
  const [progressVisible, setProgressVisible] = useState(true);
  const [extracting, setExtracting] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [loginChecked, setLoginChecked] = useState(false);
  const [failed, setFailed] = useState(false);
  const [lastCount, setLastCount] = useState<number | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewItems, setReviewItems] = useState<Subscription[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [reviewNote, setReviewNote] = useState('');

  const existingIds = new Set(subscriptions.map((item) => item.channelId));
  const importableItems = reviewItems.filter(
    (item) => !existingIds.has(item.channelId)
  );

  const clearTimer = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
  };

  const clearProgressHide = () => {
    if (progressHideRef.current) clearTimeout(progressHideRef.current);
    progressHideRef.current = null;
  };

  const beginLoad = () => {
    clearTimer();
    clearProgressHide();
    hasLoadedRef.current = false;
    setProgress(0.06);
    setProgressVisible(true);
    setFailed(false);
    setLoggedIn(false);
    setLoginChecked(false);
    timeoutRef.current = setTimeout(() => {
      // Never cover the WebView. Google's consent/login redirect chain can
      // legitimately take longer than 20 s on slow networks; hiding the page
      // behind an overlay made the previous build look "stuck forever".
      setProgressVisible(false);
      setFailed(true);
      setStatus(tr('页面仍在加载。可以继续等待，或点下方按钮重试/改用浏览器。'));
    }, 20000);
  };

  useEffect(() => {
    beginLoad();
    return () => {
      clearTimer();
      clearProgressHide();
    };
    // 只在挂载时启动一次加载计时。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reload = () => {
    setStatus(tr('正在重新打开 YouTube…'));
    firstLoadRef.current = true;
    beginLoad();
    webRef.current?.reload?.();
  };

  const extract = () => {
    setExtracting(true);
    setStatus(tr('正在读取你的订阅频道…'));
    webRef.current?.injectJavaScript?.(
      'window.__kissExtractChannels && window.__kissExtractChannels(); true;'
    );
  };

  const importChannels = async (message: any) => {
    const debug = message.debug as ExtractDebug | undefined;
    const raw = ((message.items as ExtractedChannel[] | undefined) ?? []).filter(
      (item) => Boolean(item?.title && (item.channelId || item.handle))
    );
    if (!raw.length) {
      setExtracting(false);
      setLastCount(0);
      setStatus(
        debug
          ? tr(
              '没有读取到频道（页面找到 {data} 个数据项、{links} 个频道链接）。请确认停在“订阅频道”页面后重试。',
              {
                data: debug.data ?? 0,
                links: debug.domLinks ?? 0,
              }
            )
          : tr('没有读取到频道。请确认已登录，并停在“订阅频道”页面后重试。')
      );
      return;
    }

    const direct = raw.filter(
      (item) => item.channelId?.startsWith('UC') && item.title
    );
    const pending = raw.filter(
      (item) => !item.channelId?.startsWith('UC') && item.handle
    );
    const resolved: Subscription[] = direct.map((item) => ({
      channelId: item.channelId,
      title: item.title,
      handle: item.handle || undefined,
      avatar: upgradeYoutubeAvatarUrl(item.avatar) || item.avatar || undefined,
      addedAt: Date.now(),
    }));
    let failedCount = raw.length - direct.length - pending.length;

    if (pending.length) {
      let cursor = 0;
      let finished = 0;
      setStatus(
        tr('已找到 {total} 个频道，正在解析 {pending} 个账号…', {
          total: raw.length,
          pending: pending.length,
        })
      );
      const worker = async () => {
        while (true) {
          const index = cursor++;
          if (index >= pending.length) return;
          const item = pending[index];
          try {
            const sub = await resolveChannelInput(item.handle as string);
            resolved.push({
              channelId: sub.channelId,
              title: sub.title || item.title,
              handle: sub.handle || item.handle,
              avatar:
                upgradeYoutubeAvatarUrl(sub.avatar || item.avatar) ||
                sub.avatar ||
                item.avatar,
              addedAt: Date.now(),
            });
          } catch {
            failedCount++;
          }
          finished++;
          if (finished % 5 === 0 || finished === pending.length) {
            setStatus(
              tr('已找到 {total} 个频道，正在解析账号 {finished}/{pending}…', {
                total: raw.length,
                finished,
                pending: pending.length,
              })
            );
          }
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(4, pending.length) }, () => worker())
      );
    }

    setExtracting(false);
    const uniqueResolved = Array.from(
      new Map(resolved.map((item) => [item.channelId, item])).values()
    );
    const suffix =
      failedCount > 0 ? tr('，{count} 个未能识别账号', { count: failedCount }) : '';
    setLastCount(uniqueResolved.length);
    if (uniqueResolved.length === 0) {
      setStatus(
        tr('没有读取到有效的 Channel ID（找到 {count} 个频道项{suffix}）。请重试或改用 CSV 导入。', {
          count: raw.length,
          suffix,
        })
      );
      return;
    }
    const currentExisting = new Set(
      useAppStore.getState().subscriptions.map((item) => item.channelId)
    );
    setReviewItems(uniqueResolved);
    setSelectedIds(
      new Set(
        uniqueResolved
          .filter((item) => !currentExisting.has(item.channelId))
          .map((item) => item.channelId)
      )
    );
    setReviewNote(suffix);
    setReviewOpen(true);
    setStatus(
      tr('读取到 {count} 个频道，请选择要导入的频道{suffix}。', {
        count: uniqueResolved.length,
        suffix,
      })
    );
  };

  const toggleReviewItem = (channelId: string) => {
    if (existingIds.has(channelId)) return;
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(channelId)) next.delete(channelId);
      else next.add(channelId);
      return next;
    });
  };

  const toggleAllReviewItems = () => {
    if (selectedIds.size >= importableItems.length) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(importableItems.map((item) => item.channelId)));
  };

  const importSelectedChannels = () => {
    const currentExisting = new Set(
      useAppStore.getState().subscriptions.map((item) => item.channelId)
    );
    const chosen = reviewItems.filter(
      (item) => selectedIds.has(item.channelId) && !currentExisting.has(item.channelId)
    );
    if (!chosen.length) {
      setStatus(tr('还没有选择要导入的频道。'));
      return;
    }
    const before = useAppStore.getState().subscriptions.length;
    addSubscriptions(chosen);
    const after = useAppStore.getState().subscriptions.length;
    const added = Math.max(0, after - before);
    setReviewOpen(false);
    setStatus(
      tr('已导入 {chosen} 个频道，新增 {added} 个{note}。', {
        chosen: chosen.length,
        added,
        note: reviewNote,
      })
    );
  };

  const onMessage = (event: WebViewMessageEvent) => {
    let message: any = null;
    try {
      message = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (message?.type === 'status') {
      setStatus(String(message.text ?? ''));
      return;
    }
    if (message?.type === 'page') {
      if (typeof message.loggedIn === 'boolean') {
        setLoggedIn(message.loggedIn);
        setLoginChecked(true);
        if (!message.blocked) {
          setYoutubeLoginStatus(message.loggedIn ? 'loggedIn' : 'loggedOut');
          if (message.loggedIn) {
            const avatar = normalizeYoutubeAvatarUrl(message.avatar);
            if (avatar) setYoutubeAvatar(avatar);
          } else {
            setYoutubeAvatar('');
          }
        }
      }
      if (message.blocked) {
        clearTimer();
        clearProgressHide();
        setProgressVisible(false);
        setFailed(true);
        setStatus(tr('Google 拦截了应用内登录，请改用 CSV 导入订阅。'));
      }
      return;
    }
    if (message?.type === 'channels') {
      clearTimer();
      if (typeof message.loggedIn === 'boolean') {
        setLoggedIn(message.loggedIn);
        setLoginChecked(true);
        setYoutubeLoginStatus(message.loggedIn ? 'loggedIn' : 'loggedOut');
        if (message.loggedIn) {
          const avatar = normalizeYoutubeAvatarUrl(message.avatar);
          if (avatar) setYoutubeAvatar(avatar);
        } else {
          setYoutubeAvatar('');
        }
      }
      void importChannels(message);
    }
  };

  const onLoadStart = () => {
    if (!hasLoadedRef.current) {
      clearProgressHide();
      setProgress(0.06);
      setProgressVisible(true);
    }
    if (firstLoadRef.current) {
      firstLoadRef.current = false;
      beginLoad();
    }
  };

  const onLoadProgress = (next: number) => {
    if (hasLoadedRef.current) return;
    if (Number.isFinite(next)) {
      setProgress(Math.max(0.06, Math.min(0.98, next)));
    }
  };

  const onLoadEnd = (url: string) => {
    hasLoadedRef.current = true;
    clearTimer();
    clearProgressHide();
    setProgress(1);
    setProgressVisible(true);
    progressHideRef.current = setTimeout(() => setProgressVisible(false), 250);
    setFailed(false);
    firstLoadRef.current = false;
    setStatus((current) =>
      current.startsWith(tr('页面仍在加载')) || current.startsWith(tr('正在打开'))
        ? tr('请在上方网页中登录 YouTube 账号')
        : current
    );
    if (isAllowedYoutubeProbeUrl(url)) {
      webRef.current?.injectJavaScript?.(CHANNEL_BRIDGE);
    }
  };

  const onLoadError = () => {
    clearTimer();
    clearProgressHide();
    setProgressVisible(false);
    setFailed(true);
    setStatus(tr('网页加载失败，请检查网络后重试。'));
  };

  return {
    status,
    progress,
    progressVisible,
    extracting,
    loggedIn,
    loginChecked,
    failed,
    lastCount,
    subscriptionCount: subscriptions.length,
    reviewOpen,
    setReviewOpen,
    reviewItems,
    selectedIds,
    reviewNote,
    existingIds,
    importableItems,
    reload,
    extract,
    toggleReviewItem,
    toggleAllReviewItems,
    importSelectedChannels,
    onMessage,
    onLoadStart,
    onLoadProgress,
    onLoadEnd,
    onLoadError,
  };
}