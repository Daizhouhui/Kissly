import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { TARGET_LANGUAGES } from '../../src/core/defaults';
import { INTERFACE_LANGUAGES, normalizeInterfaceLang } from '../../src/core/i18n';
import { syncDailyReminder } from '../../src/core/notifications';
import { useAppStore } from '../../src/core/store';
import { CONTINUOUS_CORNER, RADIUS } from '../../src/tokens';
import { AppPressable } from '../../src/ui/app-pressable';
import { NavHeader } from '../../src/ui/components';
import { useShowExplainerCopy } from '../../src/ui/explainer-copy';
import { useAppTheme } from '../../src/ui/theme';
import { useI18n } from '../../src/ui/use-i18n';

const Pressable = AppPressable;

const LEARNING_LANGUAGES = [
  { code: 'en', label: 'English', native: '英语' },
  { code: 'ja', label: '日本語', native: '日语' },
  { code: 'ko', label: '한국어', native: '韩语' },
  { code: 'es', label: 'Español', native: '西班牙语' },
  { code: 'fr', label: 'Français', native: '法语' },
  { code: 'de', label: 'Deutsch', native: '德语' },
];

export default function LanguageSettingsScreen() {
  const theme = useAppTheme();
  const { t, tr } = useI18n();
  const settings = useAppStore((state) => state.settings);
  const patchSettings = useAppStore((state) => state.patchSettings);
  const showExplainer = useShowExplainerCopy();
  const [panel, setPanel] = useState<'learning' | 'target' | 'interface' | null>(null);
  const interfaceLang = normalizeInterfaceLang(settings.interfaceLang);
  const currentInterface =
    INTERFACE_LANGUAGES.find((item) => item.code === interfaceLang) ??
    INTERFACE_LANGUAGES[0];

  const learning =
    LEARNING_LANGUAGES.find((language) => language.code === settings.learningLang) ??
    LEARNING_LANGUAGES[0];
  const target =
    TARGET_LANGUAGES.find((language) => language.code === settings.targetLang) ??
    TARGET_LANGUAGES[0];

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader title={t('settings.language.title')} subtitle={t('settings.language.subtitle')} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.group,
            { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
          ]}
        >
          <Pressable onPress={() => setPanel('learning')} style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
              <Ionicons name="school-outline" size={20} color={theme.colors.primary} />
            </View>
            <Text style={[styles.rowTitle, { color: theme.colors.text }]}>{t('settings.language.learning')}</Text>
            <Text style={[styles.rowValue, { color: theme.colors.textSecondary }]}>
              {tr(learning.label)}
            </Text>
            <Ionicons name="chevron-forward" size={17} color={theme.colors.textTertiary} />
          </Pressable>
          <Pressable onPress={() => setPanel('target')} style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
              <Ionicons name="language-outline" size={20} color={theme.colors.primary} />
            </View>
            <Text style={[styles.rowTitle, { color: theme.colors.text }]}>{t('settings.language.target')}</Text>
            <Text style={[styles.rowValue, { color: theme.colors.textSecondary }]}>
              {tr(target.label)}
            </Text>
            <Ionicons name="chevron-forward" size={17} color={theme.colors.textTertiary} />
          </Pressable>
          <Pressable onPress={() => setPanel('interface')} style={[styles.row, { borderBottomWidth: 0 }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
              <Ionicons name="globe-outline" size={20} color={theme.colors.primary} />
            </View>
            <Text style={[styles.rowTitle, { color: theme.colors.text }]}>{t('settings.language.interface')}</Text>
            <Text style={[styles.rowValue, { color: theme.colors.textSecondary }]}>
              {tr(currentInterface.label)}
            </Text>
            <Ionicons name="chevron-forward" size={17} color={theme.colors.textTertiary} />
          </Pressable>
        </View>

        {panel ? (
          <View style={{ marginTop: 24 }}>
            <Text style={{ color: theme.colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 10, marginLeft: 4 }}>
              {panel === 'learning'
                ? t('settings.language.chooseLearning')
                : panel === 'target'
                  ? t('settings.language.chooseTarget')
                  : t('settings.language.chooseInterface')}
            </Text>
            {(panel === 'learning'
              ? LEARNING_LANGUAGES
              : panel === 'target'
                ? TARGET_LANGUAGES
                : INTERFACE_LANGUAGES
            ).map((language) => {
              const current =
                panel === 'learning'
                  ? settings.learningLang === language.code
                  : panel === 'target'
                    ? settings.targetLang === language.code
                    : interfaceLang === language.code;
              const native =
                'native' in language ? language.native : undefined;
              return (
                <Pressable
                  key={language.code}
                  feedback="ripple"
                  onPress={() => {
                    if (panel === 'learning') {
                      patchSettings({ learningLang: language.code });
                      setPanel(null);
                    } else if (panel === 'target') {
                      patchSettings({ targetLang: language.code });
                      setPanel(null);
                    } else {
                      patchSettings({ interfaceLang: language.code as any });
                      if (settings.dailyReminderEnabled) {
                        void syncDailyReminder(
                          true,
                          settings.dailyReminderTime,
                          language.code
                        ).catch(() => {});
                      }
                      setPanel(null);
                    }
                  }}
                  style={[
                    styles.optionRow,
                    { backgroundColor: current ? theme.colors.primarySoft : theme.colors.card },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '700' }}>
                      {tr(language.label)}
                    </Text>
                    {native ? (
                      <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 2 }}>
                        {tr(native)}
                      </Text>
                    ) : null}
                  </View>
                  {current ? (
                    <Ionicons name="checkmark" size={20} color={theme.colors.primary} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : showExplainer ? (
          <Text
            style={{
              color: theme.colors.textTertiary,
              fontSize: 11.5,
              lineHeight: 18,
              marginTop: 18,
              paddingHorizontal: 4,
            }}
          >
            {t('settings.language.explainer')}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(120,116,104,0.16)',
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.control,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  rowTitle: { flex: 1, fontSize: 15, fontWeight: '700' },
  rowValue: { fontSize: 13, marginRight: 8 },
  optionRow: {
    minHeight: 58,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
