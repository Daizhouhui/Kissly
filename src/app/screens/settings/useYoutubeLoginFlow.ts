import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Subscription } from '@/src/core/library';
import { useI18n } from '@/src/app/i18n/useI18n';
import { subscriptions } from '@/src/app/runtime/services';
import { setYoutubeStatus } from '@/src/app/runtime/youtubeStatusStore';
import { CHANNEL_BRIDGE, resolveChannelInput } from '@/src/app/facades/youtubeFacade';
import {
  isAllowedYoutubeProbeUrl,
  normalizeYoutubeAvatarUrl,
  upgradeYoutubeAvatarUrl,
} from '@/src/app/facades/youtubeProbe';

type WebViewMessageEvent = { nativeEvent: { data: string } };

export type YoutubeWebViewHandle = {
  reload?: () => void;
  injectJavaScript?: (script: string) => void;
} | null;

type ExtractedChannel = {
  channelId?: string;
  title?: string;
  handle?: string;
  avatar?: string;
};

type BridgeMessage = {
  type?: string;
  text?: string;
  loggedIn?: boolean;
  blocked?: boolean;
  avatar?: string;
  items?: ExtractedChannel[];
};

const LOAD_TIMEOUT_MS = 20000;

export function useYoutubeLoginFlow(webRef: { current: YoutubeWebViewHandle }) {
  const { t } = useI18n();
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressHideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasLoadedRef = useRef(false);
  const firstLoadRef = useRef(true);

  const [status, setStatus] = useState(() => t('youtube.loginHint'));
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
  const [existingIds, setExistingIds] = useState<Set<string>>(new Set());
  const [subscriptionCount, setSubscriptionCount] = useState(0);

  const refreshExisting = useCallback(async () => {
    const listed = await subscriptions.list();
    if (!listed.ok) return;
    setExistingIds(new Set(listed.value.map((item) => item.channelId)));
    setSubscriptionCount(listed.value.length);
  }, []);

  useEffect(() => {
    void refreshExisting();
  }, [refreshExisting]);

  const importableItems = useMemo(
    () => reviewItems.filter((item) => !existingIds.has(item.channelId)),
    [reviewItems, existingIds],
  );

  const clearTimer = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
  }, []);

  const clearProgressHide = useCallback(() => {
    if (progressHideRef.current) clearTimeout(progressHideRef.current);
    progressHideRef.current = null;
  }, []);

  const beginLoad = useCallback(() => {
    clearTimer();
    clearProgressHide();
    hasLoadedRef.current = false;
    setProgress(0.06);
    setProgressVisible(true);
    setFailed(false);
    setLoggedIn(false);
    setLoginChecked(false);
    timeoutRef.current = setTimeout(() => {
      setProgressVisible(false);
      setFailed(true);
      setStatus(t('youtube.pageSlow'));
    }, LOAD_TIMEOUT_MS);
  }, [clearProgressHide, clearTimer, t]);

  useEffect(() => {
    beginLoad();
    return () => {
      clearTimer();
      clearProgressHide();
    };
  }, [beginLoad, clearProgressHide, clearTimer]);

  const reload = useCallback(() => {
    setStatus(t('youtube.reloading'));
    firstLoadRef.current = true;
    beginLoad();
    webRef.current?.reload?.();
  }, [beginLoad, t, webRef]);

  const extract = useCallback(() => {
    setExtracting(true);
    setStatus(t('youtube.extracting'));
    webRef.current?.injectJavaScript?.(
      'window.__kissExtractChannels && window.__kissExtractChannels(); true;',
    );
  }, [t, webRef]);

  const importChannels = useCallback(
    async (message: BridgeMessage) => {
      const raw = (message.items ?? []).filter((item) =>
        Boolean(item?.title && (item.channelId || item.handle)),
      );
      if (!raw.length) {
        setExtracting(false);
        setLastCount(0);
        setStatus(t('youtube.noSubscriptions'));
        return;
      }
      const direct = raw.filter((item) => item.channelId?.startsWith('UC') && item.title);
      const pending = raw.filter((item) => !item.channelId?.startsWith('UC') && item.handle);
      const resolved: Subscription[] = direct.map((item) => ({
        channelId: item.channelId as string,
        title: item.title as string,
        handle: item.handle || undefined,
        avatar: upgradeYoutubeAvatarUrl(item.avatar) || item.avatar || undefined,
        addedAt: Date.now(),
      }));

      if (pending.length) {
        let cursor = 0;
        let finished = 0;
        setStatus(
          t('youtube.resolving', { total: raw.length, finished: 0, pending: pending.length }),
        );
        const worker = async () => {
          for (;;) {
            const index = cursor;
            cursor += 1;
            if (index >= pending.length) return;
            const item = pending[index];
            try {
              const sub = await resolveChannelInput(item.handle as string);
              resolved.push({
                channelId: sub.channelId,
                title: sub.title || (item.title as string),
                handle: sub.handle || item.handle,
                avatar:
                  upgradeYoutubeAvatarUrl(sub.avatar || item.avatar) || sub.avatar || item.avatar,
                addedAt: Date.now(),
              });
            } catch {
              // Unresolvable handle: skip this channel and keep the rest.
            }
            finished += 1;
            if (finished % 5 === 0 || finished === pending.length) {
              setStatus(
                t('youtube.resolving', {
                  total: raw.length,
                  finished,
                  pending: pending.length,
                }),
              );
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(4, pending.length) }, () => worker()));
      }

      setExtracting(false);
      const uniqueResolved = Array.from(
        new Map(resolved.map((item) => [item.channelId, item])).values(),
      );
      setLastCount(uniqueResolved.length);
      if (uniqueResolved.length === 0) {
        setStatus(t('youtube.noValidChannels'));
        return;
      }
      const listed = await subscriptions.list();
      const currentExisting = new Set(
        (listed.ok ? listed.value : []).map((item) => item.channelId),
      );
      setExistingIds(currentExisting);
      setSubscriptionCount(listed.ok ? listed.value.length : 0);
      setReviewItems(uniqueResolved);
      setSelectedIds(
        new Set(
          uniqueResolved
            .filter((item) => !currentExisting.has(item.channelId))
            .map((item) => item.channelId),
        ),
      );
      setReviewOpen(true);
      setStatus(t('youtube.readCount', { count: uniqueResolved.length }));
    },
    [t],
  );

  const toggleReviewItem = useCallback(
    (channelId: string) => {
      if (existingIds.has(channelId)) return;
      setSelectedIds((current) => {
        const next = new Set(current);
        if (next.has(channelId)) next.delete(channelId);
        else next.add(channelId);
        return next;
      });
    },
    [existingIds],
  );

  const toggleAllReviewItems = useCallback(() => {
    if (selectedIds.size >= importableItems.length) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(importableItems.map((item) => item.channelId)));
  }, [importableItems, selectedIds]);

  const importSelectedChannels = useCallback(async () => {
    const listed = await subscriptions.list();
    const currentExisting = new Set((listed.ok ? listed.value : []).map((item) => item.channelId));
    const chosen = reviewItems.filter(
      (item) => selectedIds.has(item.channelId) && !currentExisting.has(item.channelId),
    );
    if (!chosen.length) {
      setStatus(t('youtube.notSelected'));
      return;
    }
    const before = listed.ok ? listed.value.length : 0;
    const added = await subscriptions.addMany(chosen);
    if (!added.ok) {
      setStatus(t('youtube.importFailed', { message: added.error.message }));
      return;
    }
    setReviewOpen(false);
    setExistingIds(new Set(added.value.map((item) => item.channelId)));
    setSubscriptionCount(added.value.length);
    setStatus(
      t('youtube.importedDetail', {
        chosen: chosen.length,
        added: Math.max(0, added.value.length - before),
      }),
    );
  }, [reviewItems, selectedIds, t]);

  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      let message: BridgeMessage | null = null;
      try {
        message = JSON.parse(event.nativeEvent.data) as BridgeMessage;
      } catch {
        return;
      }
      if (!message) return;
      if (message.type === 'status') {
        setStatus(String(message.text ?? ''));
        return;
      }
      if (message.type === 'page') {
        if (typeof message.loggedIn === 'boolean') {
          setLoggedIn(message.loggedIn);
          setLoginChecked(true);
          if (!message.blocked) {
            setYoutubeStatus({
              status: message.loggedIn ? 'loggedIn' : 'loggedOut',
              checkedAt: Date.now(),
              avatar: message.loggedIn ? normalizeYoutubeAvatarUrl(message.avatar) : '',
            });
          }
        }
        if (message.blocked) {
          clearTimer();
          clearProgressHide();
          setProgressVisible(false);
          setFailed(true);
          setStatus(t('youtube.blocked'));
        }
        return;
      }
      if (message.type === 'channels') {
        clearTimer();
        if (typeof message.loggedIn === 'boolean') {
          setLoggedIn(message.loggedIn);
          setLoginChecked(true);
          setYoutubeStatus({
            status: message.loggedIn ? 'loggedIn' : 'loggedOut',
            checkedAt: Date.now(),
            avatar: message.loggedIn ? normalizeYoutubeAvatarUrl(message.avatar) : '',
          });
        }
        void importChannels(message);
      }
    },
    [clearProgressHide, clearTimer, importChannels, t],
  );

  const onLoadStart = useCallback(() => {
    if (!hasLoadedRef.current) {
      clearProgressHide();
      setProgress(0.06);
      setProgressVisible(true);
    }
    if (firstLoadRef.current) {
      firstLoadRef.current = false;
      beginLoad();
    }
  }, [beginLoad, clearProgressHide]);

  const onLoadProgress = useCallback((next: number) => {
    if (hasLoadedRef.current) return;
    if (Number.isFinite(next)) setProgress(Math.max(0.06, Math.min(0.98, next)));
  }, []);

  const onLoadEnd = useCallback(
    (url: string) => {
      hasLoadedRef.current = true;
      clearTimer();
      clearProgressHide();
      setProgress(1);
      setProgressVisible(true);
      progressHideRef.current = setTimeout(() => setProgressVisible(false), 250);
      setFailed(false);
      firstLoadRef.current = false;
      setStatus((current) =>
        current === t('youtube.pageSlow') ? t('youtube.loginHint') : current,
      );
      if (isAllowedYoutubeProbeUrl(url)) {
        webRef.current?.injectJavaScript?.(CHANNEL_BRIDGE);
      }
    },
    [clearProgressHide, clearTimer, t, webRef],
  );

  const onLoadError = useCallback(() => {
    clearTimer();
    clearProgressHide();
    setProgressVisible(false);
    setFailed(true);
    setStatus(t('youtube.loadFailed'));
  }, [clearProgressHide, clearTimer, t]);

  return {
    status,
    progress,
    progressVisible,
    extracting,
    loggedIn,
    loginChecked,
    failed,
    lastCount,
    subscriptionCount,
    reviewOpen,
    setReviewOpen,
    reviewItems,
    selectedIds,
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
