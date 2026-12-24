/**
 * 播放页底部动作行：字幕模式 / 收藏 / 精听 / 全屏，以及精听模式下那一组
 * （AI 分析 / 译文开关 / 退出精听 / 收藏当前句）。
 *
 * 与顶栏同样的理由抽出来：它不依赖当前播放秒数，但过去和播放进度挤在同一个
 * 5700 行的组件里，每条进度消息都会把它重排一遍。
 */

import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { View } from 'react-native';

import { tr } from '../../core/i18n';
import { PopIcon } from '../PopIcon';
import { styles } from '../playerStyles';
import { Pressable } from '../playerRuntime';
import { useAppTheme } from '../theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export type PlayerBottomActionsProps = {
  blindMode: boolean;
  // —— 精听（blindMode）分支 ——
  onAnalyzeCue: () => void;
  translationVisible: boolean;
  onToggleTranslation: () => void;
  onExitPrecision: () => void;
  cueFavoriteActive: boolean;
  onToggleCueFavorite: () => void;
  // —— 常规分支 ——
  subtitleIcon: IconName;
  subtitleButtonRef: React.RefObject<any>;
  onOpenSubtitleModeMenu: () => void;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onTogglePrecision: () => void;
  onToggleFullscreen: () => void;
};

function PlayerBottomActionsBase({
  blindMode,
  onAnalyzeCue,
  translationVisible,
  onToggleTranslation,
  onExitPrecision,
  cueFavoriteActive,
  onToggleCueFavorite,
  subtitleIcon,
  subtitleButtonRef,
  onOpenSubtitleModeMenu,
  isFavorite,
  onToggleFavorite,
  onTogglePrecision,
  onToggleFullscreen,
}: PlayerBottomActionsProps) {
  const theme = useAppTheme();

  if (blindMode) {
    return (
      <View style={styles.bottomActions}>
        <Pressable
          style={styles.action}
          onPress={onAnalyzeCue}
          accessibilityLabel={tr("AI 对话分析")}
        >
          <Ionicons name="sparkles-outline" size={24} color={theme.colors.textSecondary} />
        </Pressable>
        <Pressable
          style={styles.action}
          onPress={onToggleTranslation}
          accessibilityLabel={tr("显示或隐藏译文")}
        >
          <Ionicons
            name="language"
            size={24}
            color={translationVisible ? theme.colors.primary : theme.colors.textSecondary}
          />
        </Pressable>
        <Pressable
          style={styles.action}
          onPress={onExitPrecision}
          accessibilityLabel={tr("退出精听")}
        >
          <View
            pointerEvents="none"
            style={[styles.precisionActiveBadge, { backgroundColor: theme.colors.primarySoft }]}
          />
          <Ionicons name="headset" size={24} color={theme.colors.primary} />
        </Pressable>
        <Pressable
          style={styles.action}
          onPress={onToggleCueFavorite}
          accessibilityLabel={tr("收藏当前句")}
        >
          <PopIcon
            active={cueFavoriteActive}
            iconOn="heart"
            iconOff="heart-outline"
            size={24}
            colorOn={theme.colors.primary}
            colorOff={theme.colors.textSecondary}
          />
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.bottomActions}>
      <Pressable
        pressableRef={subtitleButtonRef}
        collapsable={false}
        style={styles.action}
        onPress={onOpenSubtitleModeMenu}
        accessibilityLabel={tr("字幕设置")}
      >
        <Ionicons name={subtitleIcon} size={24} color={theme.colors.text} />
      </Pressable>
      <Pressable
        style={styles.action}
        onPress={onToggleFavorite}
        accessibilityLabel={isFavorite ? tr("取消收藏") : tr("收藏")}
      >
        <PopIcon
          active={isFavorite}
          iconOn="bookmark"
          iconOff="bookmark-outline"
          size={24}
          colorOn={theme.colors.primary}
          colorOff={theme.colors.text}
        />
      </Pressable>
      <Pressable
        style={styles.action}
        onPress={onTogglePrecision}
        accessibilityLabel={tr("进入精听")}
      >
        <Ionicons name="headset-outline" size={24} color={theme.colors.text} />
      </Pressable>
      <Pressable
        style={styles.action}
        onPress={onToggleFullscreen}
        accessibilityLabel={tr("全屏")}
      >
        <Ionicons name="resize-outline" size={24} color={theme.colors.text} />
      </Pressable>
    </View>
  );
}

export const PlayerBottomActions = memo(PlayerBottomActionsBase);