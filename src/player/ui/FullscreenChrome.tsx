import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { A11Y_ROLES } from '../../app/a11y/roles';
import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import { selectControlsHidden } from '../state/selectors';
import { BottomActions } from './BottomActions';
import { usePlayerSelector, usePlayerT } from './hooks';
import { IconButton } from './primitives';
import { ProgressRail } from './ProgressRail';
import {
  PLAYER_FONT_SIZE,
  PLAYER_SPACING,
  TYPE,
  createOnVideoTheme,
  type PlayerTheme,
} from './theme';
import { PlayerThemeScope, usePlayerTheme } from './themeContext';

export function FullscreenChrome(props: {
  controller: PlayerController;
  onBack: () => void;
  positionAdjusting: boolean;
  onTogglePositionAdjusting: () => void;
}) {
  const { controller } = props;
  const baseTheme = usePlayerTheme();
  const theme = useMemo(() => createOnVideoTheme(baseTheme), [baseTheme]);
  const styles = useMemo(() => createStyles(theme), [theme]);
  usePlayerT();
  const hidden = usePlayerSelector(controller, selectControlsHidden);
  const title = usePlayerSelector(controller, (state) => state.title);
  const favorite = usePlayerSelector(controller, (state) => state.favorite);
  const adPlaying = usePlayerSelector(controller, (state) => state.adPlaying);
  if (hidden) return null;
  return (
    <PlayerThemeScope theme={theme}>
      <View style={styles.container} pointerEvents="box-none" testID="fullscreen-chrome">
        <View style={styles.topBar}>
          <IconButton
            icon="chevron-back"
            label={playerT('common.back')}
            onPress={props.onBack}
            testID="fullscreen-back"
          />
          <Text
            accessibilityRole={A11Y_ROLES.header}
            accessibilityLabel={title || playerT('header.titleFallback')}
            style={styles.title}
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
          >
            {title || playerT('header.titleFallback')}
          </Text>
          <IconButton
            icon={props.positionAdjusting ? 'checkmark' : 'swap-vertical-outline'}
            label={playerT(
              props.positionAdjusting ? 'landscape.closePosition' : 'landscape.adjustPosition',
            )}
            onPress={props.onTogglePositionAdjusting}
            active={props.positionAdjusting}
            testID="fullscreen-position"
          />
          <IconButton
            icon={favorite ? 'heart' : 'heart-outline'}
            label={playerT(favorite ? 'actions.unfavorite' : 'actions.favorite')}
            onPress={() => controller.act({ kind: 'toggleFavorite' })}
            color={favorite ? theme.colors.danger : theme.colors.text}
            testID="fullscreen-favorite"
          />
          <IconButton
            icon="ellipsis-horizontal"
            label={playerT('actions.more')}
            onPress={() => controller.act({ kind: 'openSheet', sheet: 'more' })}
            testID="fullscreen-more"
          />
        </View>
        {adPlaying ? null : (
          <View style={styles.bottomBar}>
            <ProgressRail controller={controller} compact />
            <BottomActions controller={controller} compact />
          </View>
        )}
      </View>
    </PlayerThemeScope>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    container: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      justifyContent: 'space-between',
      zIndex: 9,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: PLAYER_SPACING.xs,
      paddingHorizontal: PLAYER_SPACING.sm,
      paddingVertical: PLAYER_SPACING.xs,
      backgroundColor: theme.colors.glass,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.hairline,
    },
    title: {
      ...TYPE.title,
      flex: 1,
      color: theme.colors.text,
      fontSize: PLAYER_FONT_SIZE.callout,
    },
    bottomBar: {
      backgroundColor: theme.colors.glass,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.hairline,
      paddingBottom: PLAYER_SPACING.xs,
    },
  });
