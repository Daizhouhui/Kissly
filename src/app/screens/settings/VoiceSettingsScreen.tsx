import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { resolveSpeechOptions } from '@/src/core/learning';
import { SPEECH_PITCH_RANGE, SPEECH_RATE_RANGE } from '@/src/core/settings';
import { TYPE_SCALE } from '@/src/core/foundation/tokens';
import { useI18n } from '@/src/app/i18n/useI18n';
import { settingsStore, speech, useSettings } from '@/src/app/runtime/services';
import { presentError } from '@/src/app/errors/presentError';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  ChoiceSheet,
  SettingChoiceRow,
  SettingCustomRow,
  SettingValueRow,
  Stepper,
} from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';

export default function VoiceSettingsScreen() {
  const { t } = useI18n();
  const theme = useTheme();
  const settings = useSettings((value) => value);
  const [accentOpen, setAccentOpen] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const accentTriggerRef = useRef<unknown>(null);

  const patch = async (
    value: Partial<{ speechRate: number; speechPitch: number; speechAccent: 'en-US' | 'en-GB' }>,
  ) => {
    const result = await settingsStore.patch(value);
    if (!result.ok) {
      toast.error(t('common.saveFailed', { message: presentError(result.error, t).message }));
    }
  };

  const preview = async () => {
    setPreviewing(true);
    const result = await speech.speak(t('settings.previewText'), resolveSpeechOptions(settings));
    setPreviewing(false);
    if (!result.ok) {
      toast.error(t('settings.previewFailed', { message: presentError(result.error, t).message }));
    }
  };

  return (
    <SettingsScaffold title={t('settings.voiceTitle')} subtitle={t('settings.voiceSubtitle')}>
      <Card style={styles.card}>
        <SettingCustomRow
          label={t('settings.speechRate')}
          description={t('settings.speechRateHint')}
        >
          <Stepper
            label={t('settings.speechRate')}
            value={settings.speechRate}
            min={SPEECH_RATE_RANGE.min}
            max={SPEECH_RATE_RANGE.max}
            step={SPEECH_RATE_RANGE.step}
            format={(value) => `${value.toFixed(2)}x`}
            onChange={(value) => void patch({ speechRate: value })}
          />
        </SettingCustomRow>
        <SettingCustomRow
          label={t('settings.speechPitch')}
          description={t('settings.speechPitchHint')}
        >
          <Stepper
            label={t('settings.speechPitch')}
            value={settings.speechPitch}
            min={SPEECH_PITCH_RANGE.min}
            max={SPEECH_PITCH_RANGE.max}
            step={SPEECH_PITCH_RANGE.step}
            format={(value) => value.toFixed(2)}
            onChange={(value) => void patch({ speechPitch: value })}
          />
        </SettingCustomRow>
        <SettingChoiceRow
          label={t('settings.speechAccent')}
          description={t('settings.speechAccentHint')}
          valueLabel={
            settings.speechAccent === 'en-GB' ? t('settings.accentGb') : t('settings.accentUs')
          }
          onPress={() => setAccentOpen(true)}
          triggerRef={accentTriggerRef}
        />
        <SettingValueRow
          label={t('settings.voiceName')}
          value={t('settings.voiceSystemDefault')}
          last
        />
      </Card>
      <View style={styles.hintWrap}>
        <Text style={[styles.hint, { color: theme.colors.textSecondary }]}>
          {t('settings.voiceNameHint')}
        </Text>
      </View>
      <AppButton
        label={previewing ? t('settings.testingFree') : t('settings.preview')}
        tone="secondary"
        busy={previewing}
        onPress={() => void preview()}
        accessibilityLabel={t('a11y.preview')}
        style={styles.previewButton}
      />

      <ChoiceSheet
        visible={accentOpen}
        title={t('settings.speechAccent')}
        value={settings.speechAccent}
        options={[
          { value: 'en-US', label: t('settings.accentUs') },
          { value: 'en-GB', label: t('settings.accentGb') },
        ]}
        onSelect={(value) => void patch({ speechAccent: value === 'en-GB' ? 'en-GB' : 'en-US' })}
        onClose={() => setAccentOpen(false)}
        returnFocusRef={accentTriggerRef}
      />
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 2 },
  hintWrap: { paddingHorizontal: 6, paddingTop: 10 },
  hint: { ...TYPE_SCALE.fieldHelper, lineHeight: 19 },
  previewButton: { marginTop: 14 },
});
