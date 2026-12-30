import { useCallback, useMemo, useRef } from 'react';
import { learning } from '@/src/app/runtime/services';
import { toast } from '@/src/ui/toast/toast';
import { presentError } from '@/src/app/errors/presentError';
import { useI18n } from '@/src/app/i18n/useI18n';
import type { AppKey } from '@/src/app/i18n/i18nFacade';
import { copyVideoLink, shareVideoLink } from '@/src/app/files/shareVideo';
import {
  VIDEO_ACTION_META,
  type VideoAction,
  type VideoActionDispatch,
  type VideoActionId,
  type VideoPanelEntity,
} from './videoActions';

export type UseVideoActionsOptions = {
  entity: VideoPanelEntity;
  /** 收藏状态变更后页面回写（新增/移除）；hook 不直接依赖具体屏状态。 */
  onFavoriteChanged?: (added: boolean) => void;
  /** 继续观看/历史变更后页面回写。 */
  onHistoryChanged?: () => void;
  /** 跳转频道由页面处理（hook 不持有 router）。 */
  onOpenChannel?: (entity: VideoPanelEntity) => void;
};

type VideoFields = {
  videoId: string;
  title: string;
  author: string;
  thumbnail?: string;
  channelId?: string;
};

function fieldsOf(entity: VideoPanelEntity): VideoFields {
  switch (entity.kind) {
    case 'video':
      return {
        videoId: entity.video.videoId,
        title: entity.video.title,
        author: entity.video.channelTitle,
        thumbnail: entity.video.thumbnail,
        channelId: entity.video.channelId,
      };
    case 'favorite':
      return {
        videoId: entity.video.videoId,
        title: entity.video.title,
        author: entity.video.author,
        thumbnail: entity.video.thumbnail,
      };
    case 'history':
      return {
        videoId: entity.video.videoId,
        title: entity.video.title,
        author: entity.video.author,
        thumbnail: entity.video.thumbnail,
      };
  }
}

function actionIdsFor(entity: VideoPanelEntity): VideoActionId[] {
  switch (entity.kind) {
    case 'video':
      return [
        entity.isFavorite ? 'unfavorite' : 'favorite',
        'markWatched',
        'removeWatching',
        entity.video.channelId ? 'openChannel' : null,
        'share',
        'copyLink',
      ].filter((id): id is VideoActionId => id !== null);
    case 'favorite':
      return ['removeFavorite', 'share', 'copyLink'];
    case 'history':
      return ['removeHistory', 'share', 'copyLink'];
  }
}

function labelKeyFor(id: VideoActionId): AppKey {
  switch (id) {
    case 'favorite':
      return 'feed.actionFavorite';
    case 'unfavorite':
      return 'feed.actionUnfavorite';
    case 'markWatched':
      return 'feed.actionMarkWatched';
    case 'removeWatching':
      return 'feed.actionRemoveWatching';
    case 'removeFavorite':
      return 'feed.actionUnfavorite';
    case 'removeHistory':
      return 'feed.actionRemoveHistory';
    case 'openChannel':
      return 'feed.actionOpenChannel';
    case 'share':
      return 'feed.actionShare';
    case 'copyLink':
      return 'feed.actionCopyLink';
  }
}

/**
 * 构建视频长按面板的动作集与分发器。动作集按实体裁剪；仓库调用、toast 反馈、
 * 失败提示与 busy 防重入都收敛在 hook 内；页面状态回写通过回调注入。
 */
export function useVideoActions(options: UseVideoActionsOptions): {
  actions: VideoAction[];
  dispatch: VideoActionDispatch;
} {
  const { entity } = options;
  const { t } = useI18n();
  const busyRef = useRef(false);
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const actions = useMemo<VideoAction[]>(
    () =>
      actionIdsFor(entity).map((id) => ({
        id,
        label: t(labelKeyFor(id)),
        icon: VIDEO_ACTION_META[id].icon,
        tone: VIDEO_ACTION_META[id].tone,
        visible: true,
      })),
    [entity, t],
  );

  const runAction = useCallback(
    async (action: VideoActionId, target: VideoPanelEntity) => {
      if (busyRef.current) return;
      const fields = fieldsOf(target);
      const callbacks = callbacksRef.current;

      if (action === 'openChannel') {
        callbacks.onOpenChannel?.(target);
        return;
      }

      busyRef.current = true;
      try {
        switch (action) {
          case 'favorite':
          case 'unfavorite': {
            const result = await learning.favorites.toggle({
              videoId: fields.videoId,
              title: fields.title,
              author: fields.author,
              thumbnail: fields.thumbnail,
              savedAt: Date.now(),
            });
            if (result.ok) {
              callbacks.onFavoriteChanged?.(result.value.added);
              toast.success(t(result.value.added ? 'feed.favoriteAdded' : 'feed.favoriteRemoved'));
            } else {
              toast.error(presentError(result.error, t).message);
            }
            break;
          }
          case 'removeFavorite': {
            const result = await learning.favorites.remove(fields.videoId);
            if (result.ok) {
              callbacks.onFavoriteChanged?.(false);
              toast.success(t('feed.favoriteRemoved'));
            } else {
              toast.error(presentError(result.error, t).message);
            }
            break;
          }
          case 'markWatched': {
            const result = await learning.history.record({
              videoId: fields.videoId,
              title: fields.title,
              author: fields.author,
              thumbnail: fields.thumbnail,
              progress: 1,
              resumeAt: 0,
              lastWatchedAt: Date.now(),
            });
            if (result.ok) {
              callbacks.onHistoryChanged?.();
              toast.success(t('feed.markWatched'));
            } else {
              toast.error(presentError(result.error, t).message);
            }
            break;
          }
          case 'removeWatching':
          case 'removeHistory': {
            const result = await learning.history.remove([fields.videoId]);
            if (result.ok) {
              callbacks.onHistoryChanged?.();
              toast.success(
                action === 'removeHistory' ? t('common.deleted') : t('feed.removedFromWatching'),
              );
            } else {
              toast.error(presentError(result.error, t).message);
            }
            break;
          }
          case 'share': {
            const shared = await shareVideoLink({ videoId: fields.videoId, title: fields.title });
            if (!shared) toast.error(t('common.shareUnavailable'));
            break;
          }
          case 'copyLink': {
            const copied = await copyVideoLink(fields.videoId);
            if (copied) toast.success(t('feed.linkCopied'));
            else toast.error(t('common.error'));
            break;
          }
          default:
            break;
        }
      } finally {
        busyRef.current = false;
      }
    },
    [t],
  );

  const dispatch = useCallback<VideoActionDispatch>(
    (action, target) => {
      void runAction(action, target);
    },
    [runAction],
  );

  return { actions, dispatch };
}
