import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Subscription } from '@/src/core/library';
import type { Result } from '@/src/core/foundation';
import { useI18n } from '@/src/app/i18n/useI18n';
import { logger, subscriptions } from '@/src/app/runtime/services';
import { setYoutubeStatus } from '@/src/app/runtime/youtubeStatusStore';
import { CHANNEL_BRIDGE, resolveChannelInput } from '@/src/app/facades/youtubeFacade';
import {
  isAllowedYoutubeProbeUrl,
  normalizeYoutubeAvatarUrl,
  upgradeYoutubeAvatarUrl,
} from '@/src/app/facades/youtubeProbe';
import { presentError } from '@/src/app/errors/presentError';
import { announce } from '@/src/app/a11y/liveRegion';
import { useAndroidBackHandler } from '@/src/app/hooks/useAndroidBackHandler';
import {
  classifyProbeChannels,
  computeImportable,
  defaultSelectedIds,
  dedupeSubscriptions,
  filterValidProbeChannels,
  pickImportTargets,
  toggleAllSelected,
  toggleSelectedId,
  toSubscription,
} from './youtubeImportSelection';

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
const RESOLVE_WORKERS = 4;

export function useYoutubeLoginFlow(webRef: { current: YoutubeWebViewHandle }) {
  const { t } = useI18n();
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressHideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasLoadedRef = useRef(false);
  const firstLoadRef = useRef(true);
  const aliveRef = useRef(true);
  const extractingRef = useRef(false);
  const importingRef = useRef(false);

  const [status, setStatus] = useState(() => t('youtube.loginHint'));
  const [progress, setProgress] = useState(0.06);
  const [progressVisible, setProgressVisible] = useState(true);
  const [extracting, setExtracting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [loginChecked, setLoginChecked] = useState(false);
  const [failed, setFailed] = useState(false);
  const [lastCount, setLastCount] = useState<number | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewItems, setReviewItems] = useState<Subscription[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [existingIds, setExistingIds] = useState<Set<string>>(new Set());
  const [subscriptionCount, setSubscriptionCount] = useState(0);

  const clearTimer = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
  }, []);

  const clearProgressHide = useCallback(() => {
    if (progressHideRef.current) clearTimeout(progressHideRef.current);
    progressHideRef.current = null;
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      clearTimer();
      clearProgressHide();
    };
  }, [clearTimer, clearProgressHide]);

  const refreshExisting = useCallback(async () => {
    try {
      const listed = await subscriptions.list();
      if (!aliveRef.current) return;
      if (!listed.ok) return;
      setExistingIds(new Set(listed.value.map((item) => item.channelId)));
      setSubscriptionCount(listed.value.length);
    } catch (error) {
      // Existing list is only used for the "already subscribed" badge; a load
      // failure degrades gracefully instead of crashing the import flow.
      logger.warn('youtube existing subscriptions load failed', undefined, error);
    }
  }, []);

  useEffect(() => {
    void refreshExisting();
  }, [refreshExisting]);

  const importableItems = useMemo(
    () => computeImportable(reviewItems, existingIds),
    [reviewItems, existingIds],
  );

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
    extractingRef.current = false;
    setExtracting(false);
    importingRef.current = false;
    setImporting(false);
    setStatus(t('youtube.reloading'));
    firstLoadRef.current = true;
    beginLoad();
    webRef.current?.reload?.();
  }, [beginLoad, t, webRef]);

  const extract = useCallback(() => {
    if (extractingRef.current || importingRef.current) return;
    const inject = webRef.current?.injectJavaScript;
    if (!inject) {
      setStatus(t('youtube.loginHint'));
      return;
    }
    extractingRef.current = true;
    setExtracting(true);
    setStatus(t('youtube.extracting'));
    inject('window.__kissExtractChannels && window.__kissExtractChannels(); true;');
  }, [t, webRef]);

  const importChannels = useCallback(
    async (message: BridgeMessage) => {
      const raw = filterValidProbeChannels(message.items ?? []);
      if (!raw.length) {
        extractingRef.current = false;
        setExtracting(false);
        setLastCount(0);
        setStatus(t('youtube.noSubscriptions'));
        return;
      }

      const { direct, pending } = classifyProbeChannels(raw);
      const resolved: Subscription[] = direct.map((item) =>
        toSubscription({
          channelId: item.channelId as string,
          title: item.title as string,
          handle: item.handle || undefined,
          avatar: upgradeYoutubeAvatarUrl(item.avatar) || item.avatar || undefined,
          addedAt: Date.now(),
        }),
      );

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
              resolved.push(
                toSubscription({
                  channelId: sub.channelId,
                  title: sub.title || (item.title as string),
                  handle: sub.handle || item.handle,
                  avatar:
                    upgradeYoutubeAvatarUrl(sub.avatar || item.avatar) || sub.avatar || item.avatar,
                  addedAt: Date.now(),
                }),
              );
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
        await Promise.all(
          Array.from({ length: Math.min(RESOLVE_WORKERS, pending.length) }, () => worker()),
        );
      }

      if (!aliveRef.current) {
        extractingRef.current = false;
        setExtracting(false);
        return;
      }

      const uniqueResolved = dedupeSubscriptions(resolved);
      setLastCount(uniqueResolved.length);
      if (uniqueResolved.length === 0) {
        extractingRef.current = false;
        setExtracting(false);
        setStatus(t('youtube.noValidChannels'));
        return;
      }

      let listed: Result<Subscription[]>;
      try {
        listed = await subscriptions.list();
      } catch (error) {
        extractingRef.current = false;
        setExtracting(false);
        setStatus(presentError(error, t).message);
        return;
      }
      if (!aliveRef.current) {
        extractingRef.current = false;
        setExtracting(false);
        return;
      }

      const currentExisting = new Set(
        (listed.ok ? listed.value : []).map((item) => item.channelId),
      );
      const importable = computeImportable(uniqueResolved, currentExisting);
      setExistingIds(currentExisting);
      setSubscriptionCount(listed.ok ? listed.value.length : 0);
      setReviewItems(uniqueResolved);
      setSelectedIds(defaultSelectedIds(importable));
      setReviewOpen(true);
      extractingRef.current = false;
      setExtracting(false);
      setStatus(t('youtube.readCount', { count: uniqueResolved.length }));
      announce(t('youtube.importTitle'));
    },
    [t],
  );

  const toggleReviewItem = useCallback(
    (channelId: string) => {
      setSelectedIds((current) => toggleSelectedId(current, channelId, existingIds));
    },
    [existingIds],
  );

  const toggleAllReviewItems = useCallback(() => {
    setSelectedIds((current) => toggleAllSelected(importableItems, current));
  }, [importableItems]);

  const importSelectedChannels = useCallback(async () => {
    if (importingRef.current || extractingRef.current) return;
    let listed: Result<Subscription[]>;
    try {
      listed = await subscriptions.list();
    } catch (error) {
      setStatus(presentError(error, t).message);
      return;
    }
    const currentExisting = new Set((listed.ok ? listed.value : []).map((item) => item.channelId));
    const chosen = pickImportTargets(reviewItems, selectedIds, currentExisting);
    if (!chosen.length) {
      setStatus(t('youtube.notSelected'));
      return;
    }
    importingRef.current = true;
    setImporting(true);
    try {
      const before = listed.ok ? listed.value.length : 0;
      const added = await subscriptions.addMany(chosen);
      if (!aliveRef.current) return;
      if (!added.ok) {
        setStatus(t('youtube.importFailed', { message: presentError(added.error, t).message }));
        return;
      }
      setReviewOpen(false);
      setExistingIds(new Set(added.value.map((item) => item.channelId)));
      setSubscriptionCount(added.value.length);
      const summary = t('youtube.importedDetail', {
        chosen: chosen.length,
        added: Math.max(0, added.value.length - before),
      });
      setStatus(summary);
      announce(summary);
    } catch (error) {
      if (aliveRef.current) {
        setStatus(t('youtube.importFailed', { message: presentError(error, t).message }));
      }
    } finally {
      importingRef.current = false;
      setImporting(false);
    }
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
    setLoggedIn(false);
    setLoginChecked(false);
    setFailed(true);
    setStatus(t('youtube.loadFailed'));
  }, [clearProgressHide, clearTimer, t]);

  useAndroidBackHandler(() => {
    if (reviewOpen) {
      setReviewOpen(false);
      return true;
    }
    return false;
  }, reviewOpen);

  return {
    status,
    progress,
    progressVisible,
    extracting,
    importing,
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
