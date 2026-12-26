import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  MAX_CUSTOM_SUBTITLE_TEMPLATES,
  type Settings,
  type SubtitleColorId,
  type SubtitleCustomTemplate,
  type SubtitlePrefs,
} from '@/src/core/settings';
import { useI18n } from '@/src/app/i18n/useI18n';
import { settingsStore, useSettings } from '@/src/app/runtime/services';
import { presentError } from '@/src/app/errors/presentError';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  ChoiceSheet,
  ConfirmDialog,
  IconButton,
  SettingChoiceRow,
  SettingCustomRow,
  SettingSwitchRow,
  Stepper,
  pressFeedback,
} from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';
import { matchesSubtitlePatch, pickSubtitleStyle, SUBTITLE_PRESETS } from './subtitlePresets';
import {
  subtitleChoiceLabel,
  subtitleChoiceOptions,
  subtitleChoicePatch,
  subtitleChoiceTitle,
  subtitleChoiceValue,
  type SubtitleChoiceKind,
} from './subtitleChoices';

export default function SubtitleSettingsScreen() {
  const { t } = useI18n();
  const theme = useTheme();
  const settings = useSettings((value) => value);
  const subtitle = settings.subtitle;
  const [choice, setChoice] = useState<SubtitleChoiceKind>(null);
  const [templateName, setTemplateName] = useState('');
  const [pendingDelete, setPendingDelete] = useState<SubtitleCustomTemplate | null>(null);
  const [busy, setBusy] = useState(false);

  const patchSetting = async (patch: Partial<Settings>) => {
    const result = await settingsStore.patch(patch);
    if (!result.ok) {
      toast.error(t('common.saveFailed', { message: presentError(result.error, t).message }));
    }
  };

  const patchSubtitle = async (patch: Partial<SubtitlePrefs>) => {
    const result = await settingsStore.patch({ subtitle: { ...subtitle, ...patch } });
    if (!result.ok) {
      toast.error(t('common.saveFailed', { message: presentError(result.error, t).message }));
    }
  };

  const patchTemplates = async (templates: SubtitleCustomTemplate[]) => {
    const result = await settingsStore.patch({ customSubtitleTemplates: templates });
    if (!result.ok) {
      toast.error(t('common.saveFailed', { message: presentError(result.error, t).message }));
      return false;
    }
    return true;
  };

  const saveTemplate = async () => {
    const name = templateName.trim();
    if (!name) {
      toast.info(t('settings.templateNameRequired'));
      return;
    }
    if (settings.customSubtitleTemplates.length >= MAX_CUSTOM_SUBTITLE_TEMPLATES) {
      toast.info(t('settings.templateLimit', { count: MAX_CUSTOM_SUBTITLE_TEMPLATES }));
      return;
    }
    const next: SubtitleCustomTemplate[] = [
      ...settings.customSubtitleTemplates,
      {
        id: `tpl-${Date.now().toString(36)}`,
        name,
        patch: pickSubtitleStyle(subtitle),
      },
    ];
    if (await patchTemplates(next)) {
      setTemplateName('');
      toast.success(t('settings.templateSaved'));
    }
  };

  const deleteTemplate = async () => {
    if (!pendingDelete) return;
    setBusy(true);
    const next = settings.customSubtitleTemplates.filter((item) => item.id !== pendingDelete.id);
    await patchTemplates(next);
    setBusy(false);
    setPendingDelete(null);
  };

  const applyChoice = (value: string) => {
    const patch = subtitleChoicePatch(choice, value);
    if (patch) void patchSubtitle(patch);
  };

  const colorFor = (value: SubtitleColorId): string => {
    switch (value) {
      case 'yellow':
        return theme.colors.warning;
      case 'mint':
        return theme.colors.success;
      case 'cyan':
        return theme.colors.primary;
      case 'pink':
        return theme.colors.danger;
      case 'white':
      default:
        return theme.colors.text;
    }
  };

  const weightFor = (weight: SubtitlePrefs['originalWeight']): '400' | '600' | '800' | '900' => {
    if (weight === 'heavy') return '900';
    if (weight === 'bold') return '800';
    if (weight === 'medium') return '600';
    return '400';
  };

  const previewOriginal = subtitle.mode !== 'translation';
  const previewTranslation = subtitle.mode !== 'original';

  return (
    <SettingsScaffold title={t('settings.subtitleTitle')} subtitle={t('settings.subtitleSubtitle')}>
      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.presets')}
      </Text>
      <View style={styles.presetGrid}>
        {SUBTITLE_PRESETS.map((preset) => {
          const active = matchesSubtitlePatch(subtitle, preset.patch);
          return (
            <Pressable
              key={preset.id}
              onPress={() => void patchSubtitle(preset.patch)}
              accessibilityRole="button"
              accessibilityLabel={t('a11y.presetCard', { name: t(preset.nameKey) })}
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [
                styles.presetCard,
                {
                  backgroundColor: active ? theme.colors.primarySoft : theme.colors.card,
                  borderColor: active ? theme.colors.primary : theme.colors.border,
                },
                pressFeedback(pressed, 0.98),
              ]}
            >
              <Text style={[styles.presetName, { color: theme.colors.text }]}>
                {t(preset.nameKey)}
              </Text>
              <Text style={[styles.presetDesc, { color: theme.colors.textSecondary }]}>
                {t(preset.descKey)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.customTemplates')}
      </Text>
      <Card style={styles.card}>
        {settings.customSubtitleTemplates.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.colors.textTertiary }]}>
            {t('settings.templateEmpty')}
          </Text>
        ) : (
          settings.customSubtitleTemplates.map((template) => (
            <View
              key={template.id}
              style={[styles.templateRow, { borderBottomColor: theme.colors.divider }]}
            >
              <Pressable
                onPress={() => void patchSubtitle(template.patch)}
                accessibilityRole="button"
                accessibilityLabel={t('a11y.templateCard', { name: template.name })}
                style={({ pressed }) => [styles.templateMain, { opacity: pressed ? 0.7 : 1 }]}
              >
                <Text style={[styles.templateName, { color: theme.colors.text }]}>
                  {template.name}
                </Text>
              </Pressable>
              <IconButton
                icon="trash-outline"
                label={t('a11y.templateDelete', { name: template.name })}
                size={18}
                color={theme.colors.danger}
                onPress={() => setPendingDelete(template)}
              />
            </View>
          ))
        )}
        <View style={styles.templateForm}>
          <TextInput
            value={templateName}
            onChangeText={setTemplateName}
            placeholder={t('settings.templateNamePlaceholder')}
            placeholderTextColor={theme.colors.textTertiary}
            accessibilityLabel={t('settings.templateName')}
            style={[
              styles.input,
              {
                color: theme.colors.text,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface,
              },
            ]}
          />
          <AppButton
            label={t('settings.templateSave')}
            tone="secondary"
            compact
            onPress={() => void saveTemplate()}
            accessibilityLabel={t('a11y.templateSave')}
          />
        </View>
        <Text style={[styles.limitHint, { color: theme.colors.textTertiary }]}>
          {t('settings.templateLimit', { count: MAX_CUSTOM_SUBTITLE_TEMPLATES })}
        </Text>
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.previewLabel')}
      </Text>
      <Card style={[styles.previewCard, { backgroundColor: theme.colors.surface }]}>
        {previewOriginal ? (
          <Text
            style={{
              color: colorFor(subtitle.originalColor),
              fontSize: Math.min(30, subtitle.fontSize),
              fontWeight: weightFor(subtitle.originalWeight),
              textAlign: 'center',
            }}
          >
            {t('settings.previewOriginal')}
          </Text>
        ) : null}
        {previewTranslation ? (
          <Text
            style={{
              color: colorFor(subtitle.translationColor),
              fontSize: Math.min(28, Math.max(12, subtitle.fontSize - 3)),
              fontWeight: weightFor(subtitle.translationWeight),
              textAlign: 'center',
              marginTop: previewOriginal ? 6 : 0,
            }}
          >
            {t('settings.previewTranslation')}
          </Text>
        ) : null}
      </Card>

      <Card style={styles.card}>
        <SettingCustomRow label={t('settings.fontSize')}>
          <Stepper
            label={t('settings.fontSize')}
            value={subtitle.fontSize}
            min={12}
            max={40}
            step={1}
            onChange={(value) => void patchSubtitle({ fontSize: value })}
          />
        </SettingCustomRow>
        <SettingCustomRow label={t('settings.listeningFontSize')}>
          <Stepper
            label={t('settings.listeningFontSize')}
            value={subtitle.listeningFontSize}
            min={12}
            max={40}
            step={1}
            onChange={(value) => void patchSubtitle({ listeningFontSize: value })}
          />
        </SettingCustomRow>
        <SettingCustomRow label={t('settings.landscapeFontSize')}>
          <Stepper
            label={t('settings.landscapeFontSize')}
            value={subtitle.landscapeFontSize}
            min={12}
            max={48}
            step={1}
            onChange={(value) => void patchSubtitle({ landscapeFontSize: value })}
          />
        </SettingCustomRow>
        <SettingChoiceRow
          label={t('settings.subtitleMode')}
          valueLabel={subtitleChoiceLabel('mode', subtitle, t)}
          onPress={() => setChoice('mode')}
        />
        <SettingChoiceRow
          label={t('settings.originalFont')}
          valueLabel={subtitleChoiceLabel('originalFont', subtitle, t)}
          onPress={() => setChoice('originalFont')}
        />
        <SettingChoiceRow
          label={t('settings.translationFont')}
          valueLabel={subtitleChoiceLabel('translationFont', subtitle, t)}
          onPress={() => setChoice('translationFont')}
        />
        <SettingChoiceRow
          label={t('settings.originalWeight')}
          valueLabel={subtitleChoiceLabel('originalWeight', subtitle, t)}
          onPress={() => setChoice('originalWeight')}
        />
        <SettingChoiceRow
          label={t('settings.translationWeight')}
          valueLabel={subtitleChoiceLabel('translationWeight', subtitle, t)}
          onPress={() => setChoice('translationWeight')}
        />
        <SettingChoiceRow
          label={t('settings.originalColor')}
          valueLabel={subtitleChoiceLabel('originalColor', subtitle, t)}
          onPress={() => setChoice('originalColor')}
        />
        <SettingChoiceRow
          label={t('settings.translationColor')}
          valueLabel={subtitleChoiceLabel('translationColor', subtitle, t)}
          onPress={() => setChoice('translationColor')}
          last
        />
      </Card>

      <Card style={styles.card}>
        <SettingCustomRow label={t('settings.backgroundOpacity')}>
          <Stepper
            label={t('settings.backgroundOpacity')}
            value={subtitle.backgroundOpacity}
            min={0}
            max={1}
            step={0.05}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(value) => void patchSubtitle({ backgroundOpacity: value })}
          />
        </SettingCustomRow>
        <SettingCustomRow label={t('settings.landscapePosition')}>
          <Stepper
            label={t('settings.landscapePosition')}
            value={subtitle.landscapePosition}
            min={0.1}
            max={1}
            step={0.05}
            format={(value) => value.toFixed(2)}
            onChange={(value) => void patchSubtitle({ landscapePosition: value })}
          />
        </SettingCustomRow>
        <SettingSwitchRow
          label={t('settings.showOnVideo')}
          value={subtitle.showOnVideo}
          onValueChange={(value) => void patchSubtitle({ showOnVideo: value })}
        />
        <SettingSwitchRow
          label={t('settings.karaokeHighlight.label')}
          description={t('settings.karaokeHighlightDesc')}
          value={settings.karaokeHighlight}
          onValueChange={(value) => void patchSetting({ karaokeHighlight: value })}
        />
        <SettingSwitchRow
          label={t('settings.vocabularyHighlight.label')}
          description={t('settings.vocabularyHighlightDesc')}
          value={settings.vocabularyHighlight}
          onValueChange={(value) => void patchSetting({ vocabularyHighlight: value })}
        />
        <SettingSwitchRow
          label={t('settings.transcript')}
          value={subtitle.transcript}
          onValueChange={(value) => void patchSubtitle({ transcript: value })}
        />
        <SettingChoiceRow
          label={t('settings.scrollMode')}
          valueLabel={subtitleChoiceLabel('scrollMode', subtitle, t)}
          onPress={() => setChoice('scrollMode')}
        />
        <SettingChoiceRow
          label={t('settings.sentenceMode')}
          valueLabel={subtitleChoiceLabel('sentenceMode', subtitle, t)}
          onPress={() => setChoice('sentenceMode')}
          last
        />
      </Card>

      <Card style={styles.card}>
        <SettingSwitchRow
          label={t('settings.autoNext')}
          value={subtitle.autoNext}
          onValueChange={(value) => void patchSubtitle({ autoNext: value })}
        />
        <SettingCustomRow label={t('settings.repeatCount')}>
          <Stepper
            label={t('settings.repeatCount')}
            value={subtitle.repeatCount}
            min={1}
            max={10}
            step={1}
            onChange={(value) => void patchSubtitle({ repeatCount: value })}
          />
        </SettingCustomRow>
        <SettingCustomRow label={t('settings.repeatInterval')}>
          <Stepper
            label={t('settings.repeatInterval')}
            value={subtitle.repeatInterval}
            min={0}
            max={10}
            step={0.5}
            format={(value) => `${value.toFixed(1)}s`}
            onChange={(value) => void patchSubtitle({ repeatInterval: value })}
          />
        </SettingCustomRow>
        <SettingChoiceRow
          label={t('settings.listeningOriginalMode')}
          valueLabel={subtitleChoiceLabel('listeningOriginalMode', subtitle, t)}
          onPress={() => setChoice('listeningOriginalMode')}
        />
        <SettingChoiceRow
          label={t('settings.listeningTranslationMode')}
          valueLabel={subtitleChoiceLabel('listeningTranslationMode', subtitle, t)}
          onPress={() => setChoice('listeningTranslationMode')}
          last
        />
      </Card>

      <ChoiceSheet
        visible={choice !== null}
        title={subtitleChoiceTitle(choice, t)}
        value={subtitleChoiceValue(choice, subtitle)}
        options={subtitleChoiceOptions(choice, t)}
        onSelect={applyChoice}
        onClose={() => setChoice(null)}
      />
      <ConfirmDialog
        visible={pendingDelete !== null}
        title={t('settings.templateDeleteTitle')}
        message={
          pendingDelete ? t('settings.templateDeleteBody', { name: pendingDelete.name }) : ''
        }
        confirmLabel={t('common.delete')}
        destructive
        busy={busy}
        onConfirm={() => void deleteTemplate()}
        onCancel={() => setPendingDelete(null)}
      />
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  groupTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  presetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  presetCard: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    minHeight: 68,
    gap: 3,
    justifyContent: 'center',
  },
  presetName: { fontSize: 14, fontWeight: '800' },
  presetDesc: { fontSize: 12, lineHeight: 16 },
  card: { paddingVertical: 2, marginBottom: 4 },
  emptyText: { fontSize: 13, paddingVertical: 10 },
  templateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  templateMain: { flex: 1, minHeight: 44, justifyContent: 'center' },
  templateName: { fontSize: 14.5, fontWeight: '700' },
  templateForm: { alignItems: 'stretch', gap: 8, paddingTop: 10 },
  input: {
    minHeight: 48,
    borderRadius: 11,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  limitHint: { fontSize: 11.5, paddingTop: 8 },
  previewCard: { padding: 16, gap: 2, marginBottom: 10 },
});
