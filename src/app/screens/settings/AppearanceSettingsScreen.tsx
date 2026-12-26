import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BackgroundStyle, Settings } from '@/src/core/settings';
import { useI18n } from '@/src/app/i18n/useI18n';
import { settingsStore, useSettings } from '@/src/app/runtime/services';
import { presentError } from '@/src/app/errors/presentError';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import { Card, ChoiceSheet, SettingChoiceRow, SettingSwitchRow } from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';
import { formatSettingValue } from './formatSettingValue';

type PickerKind = 'theme' | 'accent' | 'bg' | null;

export default function AppearanceSettingsScreen() {
  const { t } = useI18n();
  const theme = useTheme();
  const settings = useSettings((value) => value);
  const [picker, setPicker] = useState<PickerKind>(null);

  const patch = async (value: Partial<Settings>) => {
    const result = await settingsStore.patch(value);
    if (!result.ok) {
      toast.error(t('common.saveFailed', { message: presentError(result.error, t).message }));
    }
  };

  return (
    <SettingsScaffold
      title={t('settings.appearanceTitle')}
      subtitle={t('settings.appearanceSubtitle')}
    >
      <Card style={styles.card}>
        <SettingChoiceRow
          label={t('settings.displayMode')}
          valueLabel={formatSettingValue('theme', settings, t)}
          onPress={() => setPicker('theme')}
        />
        <SettingChoiceRow
          label={t('settings.accentColor')}
          valueLabel={formatSettingValue('themeAccent', settings, t)}
          onPress={() => setPicker('accent')}
        />
        <SettingChoiceRow
          label={t('settings.bgStyle')}
          valueLabel={formatSettingValue('bgStyle', settings, t)}
          onPress={() => setPicker('bg')}
          last
        />
      </Card>
      {settings.showExplainerCopy ? (
        <View style={styles.hintWrap}>
          <Text style={[styles.hint, { color: theme.colors.textSecondary }]}>
            {t('settings.modeExplainer')}
          </Text>
          <Text style={[styles.hint, { color: theme.colors.textSecondary }]}>
            {t('settings.bgExplainer')}
          </Text>
        </View>
      ) : null}

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.displayOptions')}
      </Text>
      <Card style={styles.card}>
        <SettingSwitchRow
          label={t('settings.showExplainerCopy')}
          description={t('settings.showExplainerCopyDesc')}
          value={settings.showExplainerCopy}
          onValueChange={(value) => void patch({ showExplainerCopy: value })}
        />
        <SettingSwitchRow
          label={t('settings.showChannelNickname')}
          description={t('settings.showChannelNicknameDesc')}
          value={settings.showChannelNickname}
          onValueChange={(value) => void patch({ showChannelNickname: value })}
        />
        <SettingSwitchRow
          label={t('settings.showTranslationBadge')}
          description={t('settings.showTranslationBadgeDesc')}
          value={settings.showTranslationBadge}
          onValueChange={(value) => void patch({ showTranslationBadge: value })}
          last
        />
      </Card>

      <ChoiceSheet
        visible={picker === 'theme'}
        title={t('settings.displayMode')}
        value={settings.theme}
        options={[
          { value: 'system', label: t('settings.modeSystem') },
          { value: 'light', label: t('settings.modeLight') },
          { value: 'dark', label: t('settings.modeDark') },
        ]}
        onSelect={(value) => void patch({ theme: value as Settings['theme'] })}
        onClose={() => setPicker(null)}
      />
      <ChoiceSheet
        visible={picker === 'accent'}
        title={t('settings.accentColor')}
        value={settings.themeAccent}
        options={[
          { value: 'blue', label: t('settings.accentBlue') },
          { value: 'violet', label: t('settings.accentViolet') },
          { value: 'red', label: t('settings.accentRed') },
          { value: 'amber', label: t('settings.accentAmber') },
          { value: 'teal', label: t('settings.accentTeal') },
          { value: 'rose', label: t('settings.accentRose') },
          { value: 'olive', label: t('settings.accentOlive') },
          { value: 'cocoa', label: t('settings.accentCocoa') },
        ]}
        onSelect={(value) => void patch({ themeAccent: value as Settings['themeAccent'] })}
        onClose={() => setPicker(null)}
      />
      <ChoiceSheet
        visible={picker === 'bg'}
        title={t('settings.bgStyle')}
        value={settings.bgStyle}
        options={[
          {
            value: 'subtle',
            label: t('settings.bgSubtle'),
            description: t('settings.bgSubtleHint'),
          },
          { value: 'soft', label: t('settings.bgSoft'), description: t('settings.bgSoftHint') },
          {
            value: 'tinted',
            label: t('settings.bgTinted'),
            description: t('settings.bgTintedHint'),
          },
        ]}
        onSelect={(value) => void patch({ bgStyle: value as BackgroundStyle })}
        onClose={() => setPicker(null)}
      />
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 2 },
  hintWrap: { paddingHorizontal: 6, paddingTop: 10, gap: 6 },
  hint: { fontSize: 12.5, lineHeight: 19 },
  groupTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
});
