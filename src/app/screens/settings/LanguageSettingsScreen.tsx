import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { INTERFACE_LANGUAGES } from '@/src/core/foundation';
import { TYPE_SCALE } from '@/src/core/foundation/tokens';
import { TARGET_LANGUAGES, targetLanguageLabel } from '@/src/core/settings';
import { useI18n } from '@/src/app/i18n/useI18n';
import { settingsStore, useSettings } from '@/src/app/runtime/services';
import { presentError } from '@/src/app/errors/presentError';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import { Card, ChoiceSheet, SettingChoiceRow } from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';
import { interfaceLanguageLabel, languageLabel } from './formatSettingValue';

type PickerKind = 'learning' | 'target' | 'interface' | null;

export default function LanguageSettingsScreen() {
  const { t } = useI18n();
  const theme = useTheme();
  const settings = useSettings((value) => value);
  const [picker, setPicker] = useState<PickerKind>(null);
  const learningTriggerRef = useRef<unknown>(null);
  const targetTriggerRef = useRef<unknown>(null);
  const interfaceTriggerRef = useRef<unknown>(null);
  const pickerTriggerRefs: Record<NonNullable<PickerKind>, typeof learningTriggerRef> = {
    learning: learningTriggerRef,
    target: targetTriggerRef,
    interface: interfaceTriggerRef,
  };

  const patch = async (
    value: Partial<{ learningLang: string; targetLang: string; interfaceLang: string }>,
  ) => {
    const result = await settingsStore.patch(value);
    if (!result.ok) {
      toast.error(t('common.saveFailed', { message: presentError(result.error, t).message }));
    }
  };

  const languageOptions = TARGET_LANGUAGES.map((item) => ({
    value: item.code,
    label: targetLanguageLabel(item.code),
  }));
  const interfaceOptions = INTERFACE_LANGUAGES.map((item) => ({
    value: item.code,
    label: item.label,
    description: item.native,
  }));

  return (
    <SettingsScaffold title={t('settings.languageTitle')} subtitle={t('settings.languageSubtitle')}>
      <Card style={styles.card}>
        <SettingChoiceRow
          label={t('settings.learningLang')}
          valueLabel={languageLabel(settings.learningLang)}
          onPress={() => setPicker('learning')}
          triggerRef={learningTriggerRef}
        />
        <SettingChoiceRow
          label={t('settings.targetLang')}
          valueLabel={languageLabel(settings.targetLang)}
          onPress={() => setPicker('target')}
          triggerRef={targetTriggerRef}
        />
        <SettingChoiceRow
          label={t('settings.interfaceLang')}
          valueLabel={interfaceLanguageLabel(settings.interfaceLang)}
          onPress={() => setPicker('interface')}
          last
          triggerRef={interfaceTriggerRef}
        />
      </Card>
      <View style={styles.explainer}>
        <Text style={[styles.explainerText, { color: theme.colors.textSecondary }]}>
          {t('settings.languageExplainer')}
        </Text>
      </View>

      <ChoiceSheet
        visible={picker === 'learning'}
        title={t('settings.chooseLearning')}
        value={settings.learningLang}
        options={languageOptions}
        onSelect={(value) => void patch({ learningLang: value })}
        onClose={() => setPicker(null)}
        returnFocusRef={pickerTriggerRefs.learning}
      />
      <ChoiceSheet
        visible={picker === 'target'}
        title={t('settings.chooseTarget')}
        value={settings.targetLang}
        options={languageOptions}
        onSelect={(value) => void patch({ targetLang: value })}
        onClose={() => setPicker(null)}
        returnFocusRef={pickerTriggerRefs.target}
      />
      <ChoiceSheet
        visible={picker === 'interface'}
        title={t('settings.chooseInterface')}
        value={settings.interfaceLang}
        options={interfaceOptions}
        onSelect={(value) => void patch({ interfaceLang: value })}
        onClose={() => setPicker(null)}
        returnFocusRef={pickerTriggerRefs.interface}
      />
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 2 },
  explainer: { paddingHorizontal: 6, paddingTop: 12 },
  explainerText: { ...TYPE_SCALE.fieldHelper, lineHeight: 19 },
});
