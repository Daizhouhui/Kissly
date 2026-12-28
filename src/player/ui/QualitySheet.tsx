import { StyleSheet, Text, View } from 'react-native';

import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import {
  QUALITY_FIXED_OPTIONS,
  availableQualityOptions,
  qualityLabelForActual,
  qualityLabelForPref,
} from '../state/quality';
import { usePlayerSelector, usePlayerT } from './hooks';
import { OptionRow, RowGroup, SectionTitle, Sheet } from './primitives';
import { PLAYER_FONT_SIZE, PLAYER_SPACING, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';

export function QualitySheet(props: { controller: PlayerController }) {
  const { styles } = usePlayerStyles(createStyles);
  const { controller } = props;
  usePlayerT();
  const visible = usePlayerSelector(controller, (state) => state.sheets.quality);
  const quality = usePlayerSelector(controller, (state) => state.quality);
  const close = () => controller.act({ kind: 'closeSheet', sheet: 'quality' });
  const options = availableQualityOptions(quality.available);
  const activePref = quality.manualPref ?? quality.globalPref;
  const currentLabel = quality.actual ? qualityLabelForActual(quality.actual) : null;

  return (
    <Sheet
      visible={visible}
      title={playerT('quality.sheetTitle')}
      onClose={close}
      testID="quality-sheet"
    >
      <View style={styles.current}>
        <Text style={styles.currentText}>
          {currentLabel
            ? playerT('quality.current', { quality: currentLabel })
            : playerT('quality.currentFetching', {
                quality: qualityLabelForPref(activePref),
              })}
        </Text>
      </View>
      <SectionTitle title={playerT('quality.sheetTitle')} />
      <RowGroup>
        <OptionRow
          label={playerT('quality.auto')}
          selected={quality.manualPref === null}
          onPress={() => controller.act({ kind: 'setQuality', pref: 'auto' })}
          testID="quality-option-auto"
        />
        {options.map((option) => (
          <OptionRow
            key={option.value}
            label={option.label}
            selected={quality.manualPref === option.value}
            onPress={() => controller.act({ kind: 'setQuality', pref: option.value })}
            testID={`quality-option-${option.value}`}
          />
        ))}
      </RowGroup>
      <SectionTitle title={playerT('quality.globalAuto')} subtitle={playerT('quality.hint')} />
      <RowGroup>
        {QUALITY_FIXED_OPTIONS.map((option) => (
          <OptionRow
            key={option.value}
            label={playerT(option.labelKey)}
            selected={quality.globalPref === option.value}
            onPress={() => controller.act({ kind: 'setQualityGlobal', pref: option.value })}
            testID={`quality-global-${option.value}`}
          />
        ))}
      </RowGroup>
    </Sheet>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    current: {
      paddingVertical: PLAYER_SPACING.xs,
    },
    currentText: {
      color: theme.colors.textSecondary,
      fontSize: PLAYER_FONT_SIZE.body,
    },
  });
