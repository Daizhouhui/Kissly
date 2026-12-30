import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { FONT_SIZE, FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import {
  MAX_CUSTOM_SUBTITLE_TEMPLATES,
  SUBTITLE_APPEARANCE_RANGES,
  SUBTITLE_FONT_SIZE_QUICK_PRESETS,
  SUBTITLE_REPEAT_COUNT_QUICK,
  subtitleFontFamily,
  type Settings,
  type SubtitleColorId,
  type SubtitleCustomTemplate,
  type SubtitleFontPlatform,
  type SubtitleFontSizeQuickId,
  type SubtitlePrefs,
} from '@/src/core/settings';
import { subtitleTextMetrics } from '@/src/core/subtitleTypography';
import { useI18n } from '@/src/app/i18n/useI18n';
import { useTriggerRefs } from '@/src/app/a11y/triggerRefs';
import type { AppKey } from '@/src/app/i18n/i18nFacade';
import { settingsStore, useSettings } from '@/src/app/runtime/services';
import { presentError } from '@/src/app/errors/presentError';
import { toast } from '@/src/ui/toast/toast';
import { useTheme, type AppTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  Chip,
  ChoiceSheet,
  ConfirmDialog,
  FormField,
  IconButton,
  SettingActionRow,
  SettingChoiceRow,
  SettingCustomRow,
  SettingSwitchRow,
  Stepper,
  pressFeedback,
} from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';
import {
  defaultSubtitleStylePatch,
  matchesSubtitlePatch,
  pickSubtitleStyle,
  SUBTITLE_PRESETS,
} from './subtitlePresets';
import {
  subtitleChoiceLabel,
  subtitleChoiceOptions,
  subtitleChoicePatch,
  subtitleChoiceTitle,
  subtitleChoiceValue,
  type SubtitleChoiceKind,
} from './subtitleChoices';

const RANGES = SUBTITLE_APPEARANCE_RANGES;

/** 字号快捷档文案键；档位 id 与取值单一来源在 core 契约 SUBTITLE_FONT_SIZE_QUICK_PRESETS。 */
const SIZE_QUICK_LABEL_KEYS: Record<SubtitleFontSizeQuickId, AppKey> = {
  small: 'settings.fontSizeQuickSmall',
  standard: 'settings.fontSizeQuickStandard',
  large: 'settings.fontSizeQuickLarge',
  xlarge: 'settings.fontSizeQuickXlarge',
};

function QuickChips({
  options,
  current,
  onPick,
}: {
  options: ReadonlyArray<{ id: string; label: string; value: number }>;
  current: number;
  onPick: (value: number) => void;
}) {
  return (
    <View style={styles.quickChips}>
      {options.map((option) => (
        <Chip
          key={option.id}
          label={option.label}
          selected={option.value === current}
          accessibilityLabel={`${option.label} · ${option.value}`}
          onPress={() => onPick(option.value)}
        />
      ))}
    </View>
  );
}

/** 预览样例的文字阴影（edgeStyle=shadow）；颜色取主题 overlay 语义 token，深浅主题各自可读。 */
function previewShadow(theme: AppTheme) {
  return {
    textShadowColor: theme.colors.overlay,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  };
}

export default function SubtitleSettingsScreen() {
  const { t } = useI18n();
  const theme = useTheme();
  const settings = useSettings((value) => value);
  const subtitle = settings.subtitle;
  const [choice, setChoice] = useState<SubtitleChoiceKind>(null);
  const [templateName, setTemplateName] = useState('');
  const [pendingDelete, setPendingDelete] = useState<SubtitleCustomTemplate | null>(null);
  const [pendingReset, setPendingReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const resetTriggerRef = useRef<unknown>(null);
  const { getRef } = useTriggerRefs();

  const platform: SubtitleFontPlatform = Platform.OS === 'ios' ? 'ios' : 'android';

  const sizeQuickOptions = (surface: keyof typeof SUBTITLE_FONT_SIZE_QUICK_PRESETS) =>
    SUBTITLE_FONT_SIZE_QUICK_PRESETS[surface].map((preset) => ({
      id: preset.id,
      label: t(SIZE_QUICK_LABEL_KEYS[preset.id]),
      value: preset.value,
    }));

  const repeatQuickOptions = SUBTITLE_REPEAT_COUNT_QUICK.map((value) => ({
    id: `repeat-${value}`,
    label: String(value),
    value,
  }));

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
    return result.ok;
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

  const resetSubtitleStyle = async () => {
    setResetting(true);
    const ok = await patchSubtitle(defaultSubtitleStylePatch());
    setResetting(false);
    setPendingReset(false);
    if (ok) toast.success(t('settings.subtitleStyleResetDone'));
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

  const activePreset = SUBTITLE_PRESETS.find((preset) =>
    matchesSubtitlePatch(subtitle, preset.patch),
  );

  const previewOriginal = subtitle.mode !== 'translation';
  const previewTranslation = subtitle.mode !== 'original';

  // 预览与真实三屏同源：字号差值、行高、字重、字体族全部走 core 公式与契约。
  const originalMetrics = subtitleTextMetrics({
    surface: 'portrait',
    line: 'original',
    mode: subtitle.mode,
    baseSize: subtitle.fontSize,
    weight: subtitle.originalWeight,
  });
  const translationMetrics = subtitleTextMetrics({
    surface: 'portrait',
    line: 'translation',
    mode: subtitle.mode,
    baseSize: subtitle.fontSize,
    weight: subtitle.translationWeight,
  });

  return (
    <SettingsScaffold title={t('settings.subtitleTitle')} subtitle={t('settings.subtitleSubtitle')}>
      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.presets')}
      </Text>
      <View style={styles.presetGrid}>
        {SUBTITLE_PRESETS.map((preset) => {
          const active = activePreset?.id === preset.id;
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
              <Text numberOfLines={1} style={[styles.presetName, { color: theme.colors.text }]}>
                {t(preset.nameKey)}
              </Text>
              <Text
                numberOfLines={2}
                style={[styles.presetDesc, { color: theme.colors.textSecondary }]}
              >
                {t(preset.descKey)}
              </Text>
            </Pressable>
          );
        })}
        {!activePreset ? (
          <View
            accessibilityRole="text"
            accessibilityLabel={t('settings.customPreset')}
            style={[
              styles.presetCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                borderStyle: 'dashed',
              },
            ]}
          >
            <Text style={[styles.presetName, { color: theme.colors.textSecondary }]}>
              {t('settings.customPreset')}
            </Text>
          </View>
        ) : null}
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
          settings.customSubtitleTemplates.map((template, index) => {
            const isLast = index === settings.customSubtitleTemplates.length - 1;
            return (
              <View
                key={template.id}
                style={[
                  styles.templateRow,
                  !isLast && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.colors.divider,
                  },
                ]}
              >
                <Pressable
                  onPress={() => void patchSubtitle(template.patch)}
                  accessibilityRole="button"
                  accessibilityLabel={t('a11y.templateCard', { name: template.name })}
                  style={({ pressed }) => [styles.templateMain, { opacity: pressed ? 0.7 : 1 }]}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.templateName, { color: theme.colors.text }]}
                  >
                    {template.name}
                  </Text>
                </Pressable>
                <IconButton
                  icon="trash-outline"
                  label={t('a11y.templateDelete', { name: template.name })}
                  size={18}
                  color={theme.colors.danger}
                  style={styles.templateDelete}
                  onPress={() => setPendingDelete(template)}
                  triggerRef={getRef(template.id)}
                />
              </View>
            );
          })
        )}
        <View style={styles.templateForm}>
          <FormField
            label={t('settings.templateName')}
            value={templateName}
            onChangeText={setTemplateName}
            placeholder={t('settings.templateNamePlaceholder')}
            accessibilityLabel={t('settings.templateName')}
            hint={t('settings.templateLimit', { count: MAX_CUSTOM_SUBTITLE_TEMPLATES })}
          />
          <AppButton
            label={t('settings.templateSave')}
            tone="secondary"
            compact
            onPress={() => void saveTemplate()}
            accessibilityLabel={t('a11y.templateSave')}
          />
        </View>
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.previewLabel')}
      </Text>
      <Card style={[styles.previewCard, { backgroundColor: theme.colors.surface }]}>
        {previewOriginal ? (
          <Text
            style={{
              color: colorFor(subtitle.originalColor),
              fontSize: originalMetrics.fontSize,
              lineHeight: originalMetrics.lineHeight,
              fontWeight: originalMetrics.fontWeight,
              fontFamily: subtitleFontFamily(subtitle.originalFont, platform),
              textAlign: 'center',
              ...(subtitle.edgeStyle === 'shadow' ? previewShadow(theme) : null),
            }}
          >
            {t('settings.previewOriginal')}
          </Text>
        ) : null}
        {previewTranslation ? (
          <Text
            style={{
              color: colorFor(subtitle.translationColor),
              fontSize: translationMetrics.fontSize,
              lineHeight: translationMetrics.lineHeight,
              fontWeight: translationMetrics.fontWeight,
              fontFamily: subtitleFontFamily(subtitle.translationFont, platform),
              textAlign: 'center',
              marginTop: previewOriginal ? 6 : 0,
              ...(subtitle.edgeStyle === 'shadow' ? previewShadow(theme) : null),
            }}
          >
            {t('settings.previewTranslation')}
          </Text>
        ) : null}
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.groupDisplayMode')}
      </Text>
      <Card style={styles.card}>
        <SettingChoiceRow
          label={t('settings.subtitleMode')}
          valueLabel={subtitleChoiceLabel('mode', subtitle, t)}
          onPress={() => setChoice('mode')}
          last
          triggerRef={getRef('mode')}
        />
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.groupFontSize')}
      </Text>
      <Card style={styles.card}>
        <SettingCustomRow label={t('settings.fontSize')}>
          <Stepper
            label={t('settings.fontSize')}
            value={subtitle.fontSize}
            min={RANGES.fontSize.min}
            max={RANGES.fontSize.max}
            step={RANGES.fontSize.step}
            onChange={(value) => void patchSubtitle({ fontSize: value })}
          />
        </SettingCustomRow>
        <QuickChips
          options={sizeQuickOptions('portrait')}
          current={subtitle.fontSize}
          onPick={(value) => void patchSubtitle({ fontSize: value })}
        />
        <SettingCustomRow label={t('settings.listeningFontSize')}>
          <Stepper
            label={t('settings.listeningFontSize')}
            value={subtitle.listeningFontSize}
            min={RANGES.listeningFontSize.min}
            max={RANGES.listeningFontSize.max}
            step={RANGES.listeningFontSize.step}
            onChange={(value) => void patchSubtitle({ listeningFontSize: value })}
          />
        </SettingCustomRow>
        <QuickChips
          options={sizeQuickOptions('listening')}
          current={subtitle.listeningFontSize}
          onPick={(value) => void patchSubtitle({ listeningFontSize: value })}
        />
        <SettingCustomRow label={t('settings.landscapeFontSize')} last>
          <Stepper
            label={t('settings.landscapeFontSize')}
            value={subtitle.landscapeFontSize}
            min={RANGES.landscapeFontSize.min}
            max={RANGES.landscapeFontSize.max}
            step={RANGES.landscapeFontSize.step}
            onChange={(value) => void patchSubtitle({ landscapeFontSize: value })}
          />
        </SettingCustomRow>
        <QuickChips
          options={sizeQuickOptions('landscape')}
          current={subtitle.landscapeFontSize}
          onPick={(value) => void patchSubtitle({ landscapeFontSize: value })}
        />
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.groupAppearance')}
      </Text>
      <Card style={styles.card}>
        <SettingChoiceRow
          label={t('settings.originalFont')}
          valueLabel={subtitleChoiceLabel('originalFont', subtitle, t)}
          onPress={() => setChoice('originalFont')}
          triggerRef={getRef('originalFont')}
        />
        <SettingChoiceRow
          label={t('settings.translationFont')}
          valueLabel={subtitleChoiceLabel('translationFont', subtitle, t)}
          onPress={() => setChoice('translationFont')}
          triggerRef={getRef('translationFont')}
        />
        <SettingChoiceRow
          label={t('settings.originalWeight')}
          valueLabel={subtitleChoiceLabel('originalWeight', subtitle, t)}
          onPress={() => setChoice('originalWeight')}
          triggerRef={getRef('originalWeight')}
        />
        <SettingChoiceRow
          label={t('settings.translationWeight')}
          valueLabel={subtitleChoiceLabel('translationWeight', subtitle, t)}
          onPress={() => setChoice('translationWeight')}
          triggerRef={getRef('translationWeight')}
        />
        <SettingChoiceRow
          label={t('settings.originalColor')}
          valueLabel={subtitleChoiceLabel('originalColor', subtitle, t)}
          onPress={() => setChoice('originalColor')}
          triggerRef={getRef('originalColor')}
        />
        <SettingChoiceRow
          label={t('settings.translationColor')}
          valueLabel={subtitleChoiceLabel('translationColor', subtitle, t)}
          onPress={() => setChoice('translationColor')}
          triggerRef={getRef('translationColor')}
        />
        <SettingChoiceRow
          label={t('settings.edgeStyle')}
          valueLabel={subtitleChoiceLabel('edgeStyle', subtitle, t)}
          onPress={() => setChoice('edgeStyle')}
          triggerRef={getRef('edgeStyle')}
        />
        <SettingCustomRow
          label={t('settings.backgroundOpacity')}
          description={t('settings.backgroundOpacityDesc')}
        >
          <Stepper
            label={t('settings.backgroundOpacity')}
            value={subtitle.backgroundOpacity}
            min={RANGES.backgroundOpacity.min}
            max={RANGES.backgroundOpacity.max}
            step={RANGES.backgroundOpacity.step}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(value) => void patchSubtitle({ backgroundOpacity: value })}
          />
        </SettingCustomRow>
        <SettingCustomRow label={t('settings.landscapePosition')} last>
          <Stepper
            label={t('settings.landscapePosition')}
            value={subtitle.landscapePosition}
            min={RANGES.landscapePosition.min}
            max={RANGES.landscapePosition.max}
            step={RANGES.landscapePosition.step}
            format={(value) => value.toFixed(2)}
            onChange={(value) => void patchSubtitle({ landscapePosition: value })}
          />
        </SettingCustomRow>
        <SettingActionRow
          label={t('settings.subtitleStyleReset')}
          description={t('settings.subtitleStyleResetDesc')}
          onPress={() => setPendingReset(true)}
          busy={resetting}
          last
          triggerRef={resetTriggerRef}
        />
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.groupTranscript')}
      </Text>
      <Card style={styles.card}>
        <SettingSwitchRow
          label={t('settings.showOnVideo')}
          description={t('settings.showOnVideoDesc')}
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
          triggerRef={getRef('scrollMode')}
        />
        <SettingChoiceRow
          label={t('settings.sentenceMode')}
          valueLabel={subtitleChoiceLabel('sentenceMode', subtitle, t)}
          onPress={() => setChoice('sentenceMode')}
          last
          triggerRef={getRef('sentenceMode')}
        />
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.groupListening')}
      </Text>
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
            min={RANGES.repeatCount.min}
            max={RANGES.repeatCount.max}
            step={RANGES.repeatCount.step}
            onChange={(value) => void patchSubtitle({ repeatCount: value })}
          />
        </SettingCustomRow>
        <QuickChips
          options={repeatQuickOptions}
          current={subtitle.repeatCount}
          onPick={(value) => void patchSubtitle({ repeatCount: value })}
        />
        <SettingCustomRow label={t('settings.repeatInterval')}>
          <Stepper
            label={t('settings.repeatInterval')}
            value={subtitle.repeatInterval}
            min={RANGES.repeatInterval.min}
            max={RANGES.repeatInterval.max}
            step={RANGES.repeatInterval.step}
            format={(value) => `${value.toFixed(1)}s`}
            onChange={(value) => void patchSubtitle({ repeatInterval: value })}
          />
        </SettingCustomRow>
        <SettingChoiceRow
          label={t('settings.listeningOriginalMode')}
          valueLabel={subtitleChoiceLabel('listeningOriginalMode', subtitle, t)}
          onPress={() => setChoice('listeningOriginalMode')}
          triggerRef={getRef('listeningOriginalMode')}
        />
        <SettingChoiceRow
          label={t('settings.listeningTranslationMode')}
          valueLabel={subtitleChoiceLabel('listeningTranslationMode', subtitle, t)}
          onPress={() => setChoice('listeningTranslationMode')}
          last
          triggerRef={getRef('listeningTranslationMode')}
        />
      </Card>

      <ChoiceSheet
        visible={choice !== null}
        title={subtitleChoiceTitle(choice, t)}
        value={subtitleChoiceValue(choice, subtitle)}
        options={subtitleChoiceOptions(choice, t)}
        onSelect={applyChoice}
        onClose={() => setChoice(null)}
        returnFocusRef={choice ? getRef(choice) : undefined}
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
        returnFocusRef={pendingDelete ? getRef(pendingDelete.id) : undefined}
      />
      <ConfirmDialog
        visible={pendingReset}
        title={t('settings.subtitleStyleResetConfirmTitle')}
        message={t('settings.subtitleStyleResetConfirmBody')}
        confirmLabel={t('settings.subtitleStyleReset')}
        busy={resetting}
        onConfirm={() => void resetSubtitleStyle()}
        onCancel={() => setPendingReset(false)}
        returnFocusRef={resetTriggerRef}
      />
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  groupTitle: {
    ...TYPE_SCALE.rowDescription,
    fontWeight: FONT_WEIGHT.semibold,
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
  presetName: { fontSize: FONT_SIZE.body, fontWeight: FONT_WEIGHT.bold },
  presetDesc: { fontSize: FONT_SIZE.small, fontWeight: FONT_WEIGHT.regular, lineHeight: 16 },
  card: { paddingVertical: 2, marginBottom: 4 },
  emptyText: { ...TYPE_SCALE.rowDescription, paddingVertical: 10 },
  templateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 64,
  },
  templateMain: { flex: 1, flexShrink: 1, minHeight: 44, justifyContent: 'center' },
  templateName: { ...TYPE_SCALE.rowTitle, flexShrink: 1 },
  templateDelete: { flexShrink: 0 },
  templateForm: { alignItems: 'stretch', gap: 8, paddingTop: 10, paddingBottom: 8 },
  previewCard: { padding: 16, gap: 2, marginBottom: 10 },
  quickChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
});
