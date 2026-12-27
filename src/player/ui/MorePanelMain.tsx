import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import { usePlayerSelector, usePlayerT } from './hooks';
import { OptionRow, SectionTitle, ToggleRow } from './primitives';
import type { ReactNode } from 'react';
import { PLAYER_RADIUS, PLAYER_SPACING, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';

export function MorePanelMain(props: { controller: PlayerController }) {
  const { controller } = props;
  const { theme } = usePlayerStyles(createStyles);
  usePlayerT();
  const settings = usePlayerSelector(controller, (state) => state.settings);
  const favorite = usePlayerSelector(controller, (state) => state.favorite);
  const showTranslation = usePlayerSelector(controller, (state) => state.showTranslation);
  const cueCount = usePlayerSelector(controller, (state) => state.cueCount);
  const pdfSuffix =
    settings.subtitle.mode !== 'original' ? playerT('more.exportPdfBilingualSuffix') : '';
  const patch = (next: Parameters<typeof controller.act>[0]) => controller.act(next);

  return (
    <View testID="more-panel-main">
      <SectionTitle title={playerT('more.title')} />
      <GroupCard>
        <OptionRow
          label={playerT('more.scroll')}
          onPress={() => controller.act({ kind: 'openMorePanel', panel: 'scroll' })}
          testID="more-entry-scroll"
          trailing={<Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />}
        />
        <OptionRow
          label={playerT('more.listening')}
          onPress={() => controller.act({ kind: 'openMorePanel', panel: 'listening' })}
          testID="more-entry-listening"
          trailing={<Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />}
        />
        <OptionRow
          label={playerT('more.style')}
          onPress={() => controller.act({ kind: 'openMorePanel', panel: 'style' })}
          testID="more-entry-style"
          trailing={<Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />}
        />
        <OptionRow
          label={playerT('more.searchCaptions')}
          onPress={() => controller.act({ kind: 'openMorePanel', panel: 'search' })}
          testID="more-entry-search"
          trailing={<Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />}
        />
        <OptionRow
          label={playerT('more.exportCaptions')}
          onPress={() => controller.act({ kind: 'openMorePanel', panel: 'export' })}
          testID="more-entry-export"
          trailing={<Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />}
        />
        <OptionRow
          label={playerT('more.sleepTimer')}
          onPress={() => controller.act({ kind: 'openMorePanel', panel: 'sleep' })}
          testID="more-entry-sleep"
          trailing={<Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />}
        />
        <OptionRow
          label={playerT('more.record')}
          onPress={() => controller.act({ kind: 'openMorePanel', panel: 'record' })}
          testID="more-entry-record"
          trailing={<Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />}
        />
      </GroupCard>
      <SectionTitle title={playerT('more.settingsMore')} />
      <GroupCard>
        <ToggleRow
          label={playerT('more.showTranslation')}
          value={showTranslation}
          onToggle={() => controller.act({ kind: 'toggleTranslation' })}
          testID="more-toggle-translation"
        />
        <ToggleRow
          label={playerT('more.karaokeHighlight')}
          description={playerT('more.karaokeHighlightDesc')}
          value={settings.karaokeHighlight}
          onToggle={(value) => patch({ kind: 'patchSettings', patch: { karaokeHighlight: value } })}
          testID="more-toggle-karaoke"
        />
        <ToggleRow
          label={playerT('more.vocabularyHighlight')}
          description={playerT('more.vocabularyHighlightDesc')}
          value={settings.vocabularyHighlight}
          onToggle={(value) =>
            patch({ kind: 'patchSettings', patch: { vocabularyHighlight: value } })
          }
          testID="more-toggle-vocabulary"
        />
        <ToggleRow
          label={playerT('more.playerGestures')}
          description={playerT('more.playerGesturesDesc')}
          value={settings.playerGestures}
          onToggle={(value) => patch({ kind: 'patchSettings', patch: { playerGestures: value } })}
          testID="more-toggle-gestures"
        />
        <ToggleRow
          label={playerT('more.keepAwake')}
          description={playerT('more.keepAwakeDesc')}
          value={settings.keepAwake}
          onToggle={(value) => patch({ kind: 'patchSettings', patch: { keepAwake: value } })}
          testID="more-toggle-keep-awake"
        />
        <ToggleRow
          label={playerT('more.hideVideo')}
          value={settings.subtitle.hideVideo}
          onToggle={(value) =>
            patch({ kind: 'patchSettings', patch: { subtitle: { hideVideo: value } } })
          }
          testID="more-toggle-hide-video"
        />
        <ToggleRow
          label={playerT('more.hideTitle')}
          value={settings.subtitle.hideTitle}
          onToggle={(value) =>
            patch({ kind: 'patchSettings', patch: { subtitle: { hideTitle: value } } })
          }
          testID="more-toggle-hide-title"
        />
      </GroupCard>
      <SectionTitle title={playerT('more.analysis')} />
      <GroupCard>
        <OptionRow
          label={playerT('more.retranslate')}
          description={playerT('more.retranslateDesc')}
          onPress={() => controller.act({ kind: 'retranslate' })}
          testID="more-retranslate"
        />
        <OptionRow
          label={playerT('more.translationEngine')}
          onPress={() => controller.act({ kind: 'openExternalSettings', target: 'translation' })}
          testID="more-translation-settings"
        />
        <OptionRow
          label={playerT('more.openVocabulary')}
          onPress={() => controller.act({ kind: 'openExternalSettings', target: 'vocabulary' })}
          testID="more-vocabulary"
        />
        <OptionRow
          label={playerT('more.channelDetails')}
          onPress={() => controller.act({ kind: 'openExternalSettings', target: 'channel' })}
          testID="more-channel"
        />
        <OptionRow
          label={playerT('more.loginYoutube')}
          description={playerT('more.loginYoutubeDesc')}
          onPress={() => controller.act({ kind: 'openExternalSettings', target: 'youtubeAccount' })}
          testID="more-youtube-account"
        />
      </GroupCard>
      <SectionTitle title={playerT('more.shareVideo')} />
      <GroupCard>
        <OptionRow
          label={playerT(favorite ? 'more.unfavoriteVideo' : 'more.favoriteVideo')}
          onPress={() => controller.act({ kind: 'toggleFavorite' })}
          testID="more-favorite"
        />
        <OptionRow
          label={playerT('actions.favoriteCue')}
          onPress={() => controller.act({ kind: 'toggleCueFavorite' })}
          testID="more-cue-favorite"
        />
        <OptionRow
          label={playerT('more.shareVideo')}
          onPress={() => controller.act({ kind: 'share' })}
          testID="more-share"
        />
        <OptionRow
          label={playerT('more.exportPdf')}
          description={playerT('more.exportPdfDesc', { count: cueCount, suffix: pdfSuffix })}
          onPress={() => controller.act({ kind: 'exportPdf' })}
          testID="more-export-pdf"
        />
      </GroupCard>
    </View>
  );
}

function GroupCard(props: { children: ReactNode }) {
  const { styles } = usePlayerStyles(createStyles);
  return <View style={styles.groupCard}>{props.children}</View>;
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    groupCard: {
      backgroundColor: theme.colors.surfaceAlt,
      borderRadius: PLAYER_RADIUS.card,
      marginHorizontal: PLAYER_SPACING.md,
      overflow: 'hidden',
    },
  });
