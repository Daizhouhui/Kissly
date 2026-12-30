import { StyleSheet } from 'react-native';

import { PRESS_FEEDBACK } from './pressFeedback';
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
    listWrap: {
      flex: 1,
      position: 'relative',
    },
    list: {
      flex: 1,
    },
    // 用 alpha 遮罩柔化视口上下边缘：只让列表内容淡出到透明、露出真实氛围底，
    // 不叠加任何背景色，避免与动态氛围渐变形成色差硬带。
    fadeMask: {
      flex: 1,
    },
    fadeTop: {
      height: PLAYER_SPACING.md,
    },
    fadeMaskSolid: {
      flex: 1,
      backgroundColor: '#000',
    },
    fadeBottom: {
      height: PLAYER_SPACING.xl,
    },
    content: {
      paddingHorizontal: PLAYER_SPACING.md,
      // 首尾安全留白：顶部给 header 行留余量，底部覆盖双语两行末行高度，
      // 保证滚到最顶/最底时首末行完整可见，不被 header/底部进度区遮挡。
      paddingTop: PLAYER_SPACING.xxl,
      paddingBottom: PLAYER_SPACING.xxxl + PLAYER_SPACING.xxl,
    },
    row: {
      alignItems: 'stretch',
      paddingVertical: PLAYER_SPACING.xs,
      borderRadius: PLAYER_RADIUS.control,
    },
    // 长列表行按压只保留 opacity 反馈（不做 scale）：快速滚动时整行缩放会引起布局抖动，
    // 数值同源 PRESS_FEEDBACK.opacity；scale 反馈仅用于普通按钮/胶囊（见 pressFeedback.ts）。
    rowPressed: {
      opacity: PRESS_FEEDBACK.opacity,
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
