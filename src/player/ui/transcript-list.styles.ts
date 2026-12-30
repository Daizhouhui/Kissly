import { StyleSheet } from 'react-native';

import {
  PLAYER_FONT_SIZE,
  PLAYER_RADIUS,
  PLAYER_SPACING,
  PLAYER_TOUCH_TARGET,
  TYPE,
  type PlayerTheme,
} from './theme';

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
    list: {
      flex: 1,
    },
    content: {
      paddingHorizontal: PLAYER_SPACING.md,
      // 顶部留白：首行不贴「时间戳/跟随中/收藏」header 行；底部留白覆盖双语两行末行，
      // 不被固定进度条/控制栏硬切。
      paddingTop: PLAYER_SPACING.sm,
      paddingBottom: PLAYER_SPACING.xxxl + PLAYER_SPACING.sm,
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
