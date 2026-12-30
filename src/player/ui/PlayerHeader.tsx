import { StyleSheet, Text, View } from 'react-native';

import { A11Y_ROLES } from '../../app/a11y/roles';
import { playerT } from '../i18n';
import { IconButton } from './primitives';
import { usePlayerT } from './hooks';
import { PLAYER_FONT_SIZE, PLAYER_SPACING, TYPE, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';

export type PlayerHeaderProps = {
  title: string;
  author: string;
  favorite: boolean;
  hideTitle: boolean;
  onBack: () => void;
  onToggleFavorite: () => void;
  onOpenMore: () => void;
};

/**
 * 竖屏顶栏（Trancy 精简版）：仅返回 + 收藏 + 更多；倍速、分享从更多面板进入。
 * 按钮为 plain 风格（无底色/描边），触达尺寸保持 44。
 */
export function PlayerHeader(props: PlayerHeaderProps) {
  const { theme, styles } = usePlayerStyles(createStyles);
  usePlayerT();
  return (
    <View style={styles.header} testID="player-header">
      <IconButton
        icon="chevron-back"
        label={playerT('common.back')}
        onPress={props.onBack}
        testID="player-back"
      />
      {props.hideTitle ? (
        <View style={styles.titleBlock} />
      ) : (
        <View style={styles.titleBlock}>
          <Text
            accessibilityRole={A11Y_ROLES.header}
            accessibilityLabel={
              props.author
                ? `${props.title || playerT('header.titleFallback')} · ${props.author}`
                : props.title || playerT('header.titleFallback')
            }
            style={styles.title}
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
          >
            {props.title || playerT('header.titleFallback')}
          </Text>
          {props.author ? (
            <Text style={styles.author} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {props.author}
            </Text>
          ) : null}
        </View>
      )}
      <View style={styles.actions}>
        <IconButton
          icon={props.favorite ? 'heart' : 'heart-outline'}
          label={playerT(props.favorite ? 'actions.unfavorite' : 'actions.favorite')}
          onPress={props.onToggleFavorite}
          active={props.favorite}
          color={props.favorite ? theme.colors.danger : theme.colors.text}
          testID="player-favorite"
        />
        <IconButton
          icon="ellipsis-horizontal"
          label={playerT('actions.more')}
          onPress={props.onOpenMore}
          testID="player-more"
        />
      </View>
    </View>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    header: {
      width: '100%',
      maxWidth: 720,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: PLAYER_SPACING.sm,
      paddingVertical: PLAYER_SPACING.xs,
      gap: PLAYER_SPACING.xs,
    },
    titleBlock: {
      flex: 1,
      minWidth: 0,
      gap: 1,
    },
    title: {
      ...TYPE.title,
      color: theme.colors.text,
    },
    author: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.small,
      fontWeight: '500',
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xxs,
    },
  });
