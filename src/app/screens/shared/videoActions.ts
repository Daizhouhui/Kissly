import { Ionicons } from '@expo/vector-icons';
import type { VideoItem } from '@/src/core/library';
import type { FavoriteItem, HistoryItem } from '@/src/core/learning';

/** 面板动作 id（新增动作在此联合类型上扩展）。 */
export type VideoActionId =
  | 'favorite'
  | 'unfavorite'
  | 'markWatched'
  | 'removeWatching'
  | 'removeFavorite'
  | 'removeHistory'
  | 'openChannel'
  | 'share'
  | 'copyLink';

/** 面板目标实体（判别联合，收窄后动作类型安全）。 */
export type VideoPanelEntity =
  | { kind: 'video'; video: VideoItem; isFavorite: boolean }
  | { kind: 'favorite'; video: FavoriteItem }
  | { kind: 'history'; video: HistoryItem };

export type VideoActionTone = 'default' | 'danger';

export type VideoAction = {
  id: VideoActionId;
  /** 已本地化的展示文案（由 hook 经 i18n 生成）。 */
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone?: VideoActionTone;
  /** 缺字段/不支持时隐藏，不渲染禁用占位。 */
  visible: boolean;
};

export type VideoActionDispatch = (action: VideoActionId, entity: VideoPanelEntity) => void;

/** 动作默认视觉元数据（图标/色调）；文案由 hook 经 i18n 生成，不在此硬编码。 */
export const VIDEO_ACTION_META: Record<
  VideoActionId,
  { icon: keyof typeof Ionicons.glyphMap; tone: VideoActionTone }
> = {
  favorite: { icon: 'heart-outline', tone: 'default' },
  unfavorite: { icon: 'heart', tone: 'default' },
  markWatched: { icon: 'checkmark-done-outline', tone: 'default' },
  removeWatching: { icon: 'eye-off-outline', tone: 'default' },
  removeFavorite: { icon: 'heart-outline', tone: 'danger' },
  removeHistory: { icon: 'trash-outline', tone: 'danger' },
  openChannel: { icon: 'people-outline', tone: 'default' },
  share: { icon: 'share-social-outline', tone: 'default' },
  copyLink: { icon: 'copy-outline', tone: 'default' },
};
