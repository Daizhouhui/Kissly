import { StyleSheet } from 'react-native';

import {
  PLAYER_FONT_SIZE,
  PLAYER_RADIUS,
  PLAYER_SPACING,
  PLAYER_TOUCH_TARGET,
  TYPE,
  type PlayerTheme,
} from './theme';

/** 列表视口上/下边缘渐变淡出遮罩高度（dp），仅做边缘柔化，不替代首尾安全留白。 */
export const TRANSCRIPT_FADE_TOP_HEIGHT = 16;
export const TRANSCRIPT_FADE_BOTTOM_HEIGHT = 24;

export function createTranscriptListStyles(theme: PlayerTheme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      width: '100%',
      maxWidth: 720,
      alignSelf: 'center',
      position: 'relative',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: PLAYER_SPACING.lg,
      paddingTop: PLAYER_SPACING.sm,
      paddingBottom: PLAYER_SPACING.xs,
    },
    headerTime: {
      ...TYPE.caption,
      fontSize: PLAYER_FONT_SIZE.body,
      color: theme.colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xxs,
    },
    followingChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: PLAYER_SPACING.xs,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: theme.colors.accentSoft,
    },
    followingDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: theme.colors.primary,
    },
    following: {
      color: theme.colors.primary,
      fontSize: PLAYER_FONT_SIZE.caption,
      fontWeight: '700',
    },
    listWrap: {
      flex: 1,
      position: 'relative',
    },
    list: {
      flex: 1,
    },
    content: {
      paddingHorizontal: PLAYER_SPACING.md,
      // 顶部留白 ≥ 顶部 fade 高度 + 余量；底部留白 ≥ 底部 fade 高度 + 双语两行末行高度，
      // 保证滚到最顶/最底时首末行完整落在 fade 之外，不被遮成半字。
      paddingTop: TRANSCRIPT_FADE_TOP_HEIGHT + PLAYER_SPACING.sm,
      paddingBottom: TRANSCRIPT_FADE_BOTTOM_HEIGHT + PLAYER_SPACING.xxxl,
    },
    fadeTop: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: TRANSCRIPT_FADE_TOP_HEIGHT,
    },
    fadeBottom: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      height: TRANSCRIPT_FADE_BOTTOM_HEIGHT,
    },
    row: {
      alignItems: 'stretch',
      paddingVertical: PLAYER_SPACING.xs,
      borderRadius: PLAYER_RADIUS.control,
    },
    rowPressed: {
      opacity: 0.82,
    },
    rowText: {
      gap: 6,
    },
    original: {
      color: theme.colors.text,
    },
    translation: {
      color: theme.colors.textSecondary,
    },
    followFab: {
      position: 'absolute',
      right: PLAYER_SPACING.md,
      bottom: PLAYER_SPACING.md,
      width: PLAYER_TOUCH_TARGET.minimum,
      height: PLAYER_TOUCH_TARGET.minimum,
      borderRadius: PLAYER_TOUCH_TARGET.minimum / 2,
      backgroundColor: theme.colors.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: PLAYER_SPACING.sm,
      padding: PLAYER_SPACING.xl,
    },
    emptyIcon: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.amberSoft,
    },
    emptyText: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.body,
      lineHeight: 20,
      textAlign: 'center',
    },
  });
}
