import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { SubtitleExportFormat, SubtitleExportMode } from '../../core/captions';
import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import { usePlayerSelector, usePlayerT } from './hooks';
import { Chip, OptionRow, SectionTitle, TextButton } from './primitives';
import { PLAYER_FONT_SIZE, PLAYER_SPACING, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';

const FORMATS: SubtitleExportFormat[] = ['srt', 'vtt'];
const MODES: SubtitleExportMode[] = ['bilingual', 'original', 'translation'];

export function MorePanelExport(props: { controller: PlayerController }) {
  const { styles } = usePlayerStyles(createStyles);
  const { controller } = props;
  usePlayerT();
  const cueCount = usePlayerSelector(controller, (state) => state.cueCount);
  const bilingual = usePlayerSelector(
    controller,
    (state) => state.settings.subtitle.mode !== 'original',
  );
  const pdfSuffix = bilingual ? playerT('more.exportPdfBilingualSuffix') : '';
  const [format, setFormat] = useState<SubtitleExportFormat>('srt');
  const [mode, setMode] = useState<SubtitleExportMode>('bilingual');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'failed'>('idle');

  const exportFile = async () => {
    if (busy) return;
    setBusy(true);
    setStatus('idle');
    try {
      const ok = await controller.shareSubtitles(format, mode);
      setStatus(ok ? 'success' : 'failed');
    } catch {
      setStatus('failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View testID="more-panel-export">
      <SectionTitle title={playerT('more.exportFormat')} />
      <View style={styles.row}>
        {FORMATS.map((item) => (
          <Chip
            key={item}
            label={item.toUpperCase()}
            active={format === item}
            onPress={() => setFormat(item)}
            testID={`export-format-${item}`}
          />
        ))}
      </View>
      <SectionTitle title={playerT('more.exportContent')} />
      <View style={styles.row}>
        {MODES.map((item) => (
          <Chip
            key={item}
            label={playerT(
              item === 'bilingual'
                ? 'more.exportBilingual'
                : item === 'original'
                  ? 'more.exportOriginal'
                  : 'more.exportTranslation',
            )}
            active={mode === item}
            onPress={() => setMode(item)}
            testID={`export-mode-${item}`}
          />
        ))}
      </View>
      <Text style={styles.count}>{playerT('more.exportCount', { total: cueCount })}</Text>
      {cueCount === 0 ? <Text style={styles.count}>{playerT('more.exportNone')}</Text> : null}
      {status === 'success' ? (
        <Text style={styles.success}>{playerT('captions.exportSuccess')}</Text>
      ) : null}
      {status === 'failed' ? (
        <Text style={styles.failed}>{playerT('captions.exportFailedShort')}</Text>
      ) : null}
      <View style={styles.actions}>
        <TextButton
          label={playerT(busy ? 'more.exporting' : 'more.exportAndShare')}
          onPress={() => void exportFile()}
          disabled={busy || cueCount === 0}
          testID="export-share"
        />
      </View>
      <OptionRow
        label={playerT('more.exportPdf')}
        description={playerT('more.exportPdfDesc', { count: cueCount, suffix: pdfSuffix })}
        onPress={() => controller.act({ kind: 'exportPdf' })}
        testID="export-pdf"
      />
    </View>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: PLAYER_SPACING.xs,
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.xs,
    },
    count: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.small,
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.xxs,
    },
    success: {
      color: theme.colors.success,
      fontSize: PLAYER_FONT_SIZE.small,
      paddingHorizontal: PLAYER_SPACING.md,
    },
    failed: {
      color: theme.colors.danger,
      fontSize: PLAYER_FONT_SIZE.small,
      paddingHorizontal: PLAYER_SPACING.md,
    },
    actions: {
      flexDirection: 'row',
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.sm,
    },
  });
