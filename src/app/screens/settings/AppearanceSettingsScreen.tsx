import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  FONT_SIZE,
  FONT_WEIGHT,
  RADIUS,
  TOUCH_TARGET,
  TYPE_SCALE,
} from '@/src/core/foundation/tokens';
import type { BackgroundStyle, Settings } from '@/src/core/settings';
import type { AppKey } from '@/src/app/i18n/i18nFacade';
import { useI18n } from '@/src/app/i18n/useI18n';
import { settingsStore, useSettings } from '@/src/app/runtime/services';
import { presentError } from '@/src/app/errors/presentError';
import { THEME_ACCENTS } from '@/src/themePalette';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  Card,
  ChoiceSheet,
  SegmentedControl,
  SettingChoiceRow,
  SettingSwitchRow,
  pressFeedback,
  type SegmentOption,
} from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';
import { formatSettingValue } from './formatSettingValue';

const ACCENT_LABEL_KEYS: Record<Settings['themeAccent'], AppKey> = {
  blue: 'settings.accentBlue',
  violet: 'settings.accentViolet',
  red: 'settings.accentRed',
  amber: 'settings.accentAmber',
  teal: 'settings.accentTeal',
  rose: 'settings.accentRose',
  olive: 'settings.accentOlive',
  cocoa: 'settings.accentCocoa',
};

export default function AppearanceSettingsScreen() {
  const { t } = useI18n();
  const theme = useTheme();
  const settings = useSettings((value) => value);
  const [bgOpen, setBgOpen] = useState(false);
  const bgTriggerRef = useRef<unknown>(null);

  const modeOptions: ReadonlyArray<SegmentOption<Settings['theme']>> = [
    { value: 'light', label: t('settings.modeLight') },
    { value: 'dark', label: t('settings.modeDark') },
    { value: 'system', label: t('settings.modeSystem') },
  ];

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
      <Text
        accessibilityRole="header"
        style={[styles.groupTitle, { color: theme.colors.textSecondary }]}
      >
        {t('settings.displayMode')}
      </Text>
      <Card style={styles.controlCard}>
        <SegmentedControl
          accessibilityLabel={t('settings.displayMode')}
          options={modeOptions}
          value={settings.theme}
          onChange={(value) => void patch({ theme: value })}
        />
      </Card>

      <Text
        accessibilityRole="header"
        style={[styles.groupTitle, { color: theme.colors.textSecondary }]}
      >
        {t('settings.accentColor')}
      </Text>
      <Card style={styles.controlCard}>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t('settings.accentColor')}
          style={styles.accentGrid}
        >
          {THEME_ACCENTS.map((preset) => {
            const selected = settings.themeAccent === preset.id;
            const label = t(ACCENT_LABEL_KEYS[preset.id]);
            return (
              <Pressable
                key={preset.id}
                onPress={() => void patch({ themeAccent: preset.id })}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ checked: selected }}
                style={({ pressed }) => [
                  styles.accentPill,
                  {
                    backgroundColor: selected ? theme.colors.primarySoft : theme.colors.surface,
                    borderColor: selected ? theme.colors.primary : theme.colors.border,
                  },
                  pressFeedback(pressed, 0.98),
                ]}
              >
                <View
                  accessible={false}
                  importantForAccessibility="no"
                  style={[
                    styles.accentDot,
                    { backgroundColor: theme.dark ? preset.dark : preset.light },
                  ]}
                />
                <Text numberOfLines={1} style={[styles.accentLabel, { color: theme.colors.text }]}>
                  {label}
                </Text>
                <Ionicons
                  name="checkmark-circle"
                  size={20}
                  color={selected ? theme.colors.primary : 'transparent'}
                  style={styles.accentCheck}
                />
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Card style={styles.rowCard}>
        <SettingChoiceRow
          label={t('settings.bgStyle')}
          valueLabel={formatSettingValue('bgStyle', settings, t)}
          icon="image-outline"
          onPress={() => setBgOpen(true)}
          last
          triggerRef={bgTriggerRef}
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

      <Text
        accessibilityRole="header"
        style={[styles.groupTitle, { color: theme.colors.textSecondary }]}
      >
        {t('settings.displayOptions')}
      </Text>
      <Card style={styles.rowCard}>
        <SettingSwitchRow
          label={t('settings.showExplainerCopy')}
          description={t('settings.showExplainerCopyDesc')}
          value={settings.showExplainerCopy}
          icon="document-text-outline"
          onValueChange={(value) => void patch({ showExplainerCopy: value })}
        />
        <SettingSwitchRow
          label={t('settings.showChannelNickname')}
          description={t('settings.showChannelNicknameDesc')}
          value={settings.showChannelNickname}
          icon="person-outline"
          onValueChange={(value) => void patch({ showChannelNickname: value })}
        />
        <SettingSwitchRow
          label={t('settings.showTranslationBadge')}
          description={t('settings.showTranslationBadgeDesc')}
          value={settings.showTranslationBadge}
          icon="pricetag-outline"
          onValueChange={(value) => void patch({ showTranslationBadge: value })}
          last
        />
      </Card>

      <ChoiceSheet
        visible={bgOpen}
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
        onClose={() => setBgOpen(false)}
        returnFocusRef={bgTriggerRef}
      />
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  controlCard: { padding: 12 },
  rowCard: { paddingVertical: 2 },
  hintWrap: { paddingHorizontal: 6, paddingTop: 10, gap: 6 },
  hint: TYPE_SCALE.fieldHelper,
  groupTitle: {
    ...TYPE_SCALE.rowDescription,
    fontWeight: FONT_WEIGHT.semibold,
    letterSpacing: 0.2,
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  accentGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  accentPill: {
    width: '48%',
    flexGrow: 1,
    minHeight: TOUCH_TARGET.comfortable,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  accentDot: { width: 24, height: 24, borderRadius: 12 },
  accentLabel: {
    flex: 1,
    flexShrink: 1,
    fontSize: FONT_SIZE.body,
    fontWeight: FONT_WEIGHT.semibold,
  },
  accentCheck: { flexShrink: 0 },
});
