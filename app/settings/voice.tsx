import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAppStore } from '../../src/core/store';
import { resolveSpeechOptions } from '../../src/core/speechOptions';
import type { SpeechAccent } from '../../src/core/types';
import { CONTINUOUS_CORNER, RADIUS } from '../../src/tokens';
import { toast } from '../../src/ui/app-toast';
import { AppPressable } from '../../src/ui/app-pressable';
import { NavHeader } from '../../src/ui/components';
import { useShowExplainerCopy } from '../../src/ui/explainer-copy';
import { useAppTheme } from '../../src/ui/theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


const Pressable = AppPressable;

const ACCENTS: { value: SpeechAccent; label: string; hint: string }[] = [
  { value: 'en-US', label: '美式', hint: 'en-US' },
  { value: 'en-GB', label: '英式', hint: 'en-GB' },
];

function Stepper({
  value,
  min,
  max,
  step,
  suffix,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  const theme = useAppTheme();
  const rounded = (next: number) => Math.round(next * 100) / 100;
  return (
    <View style={[styles.stepper, { backgroundColor: theme.colors.surfaceAlt }]}>
      <Pressable
        style={styles.stepButton}
        onPress={() => onChange(rounded(Math.max(min, value - step)))}
      >
        <Ionicons name="remove" size={18} color={theme.colors.text} />
      </Pressable>
      <Text style={[styles.stepValue, { color: theme.colors.text }]}>
        {value.toFixed(2)}
        {suffix ?? ''}
      </Text>
      <Pressable
        style={styles.stepButton}
        onPress={() => onChange(rounded(Math.min(max, value + step)))}
      >
        <Ionicons name="add" size={18} color={theme.colors.text} />
      </Pressable>
    </View>
  );
}

export default function VoiceSettingsScreen() {
  useI18n();
  const theme = useAppTheme();
  const settings = useAppStore((state) => state.settings);
  const patchSettings = useAppStore((state) => state.patchSettings);
  const showExplainer = useShowExplainerCopy();

  const preview = async () => {
    try {
      await Speech.stop();
      Speech.speak(
        'Hello, this is Kissly. Let us learn English together.',
        resolveSpeechOptions(settings)
      );
    } catch (error) {
      toast.error(
        tr("无法朗读：{message}", {
          message: error instanceof Error ? error.message : String(error),
        })
      );
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader title={tr("发音与朗读")} subtitle={tr("系统朗读与视频音轨的英语口音")} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.card,
            { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
          ]}
        >
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
              <Ionicons name="volume-medium-outline" size={20} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '700' }}>
                {tr("语速")}</Text>
              {showExplainer ? (
                <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 2 }}>
                  {tr("0.50x – 1.50x，默认 0.90x")}</Text>
              ) : null}
            </View>
            <Stepper
              value={settings.speechRate}
              min={0.5}
              max={1.5}
              step={0.05}
              suffix="x"
              onChange={(value) => patchSettings({ speechRate: value })}
            />
          </View>
          <View style={[styles.row, { borderBottomWidth: 0 }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
              <Ionicons name="options-outline" size={20} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '700' }}>
                {tr("音高")}</Text>
              {showExplainer ? (
                <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 2 }}>
                  {tr("0.80 – 1.30，默认 1.00")}</Text>
              ) : null}
            </View>
            <Stepper
              value={settings.speechPitch}
              min={0.8}
              max={1.3}
              step={0.05}
              onChange={(value) => patchSettings({ speechPitch: value })}
            />
          </View>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: theme.colors.card, borderColor: theme.colors.border, marginTop: 14 },
          ]}
        >
          <View style={styles.accentHeader}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
              <Ionicons name="mic-outline" size={20} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '700' }}>
                {tr("英语口音")}</Text>
              {showExplainer ? (
                <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 3 }}>
                  {tr("用于朗读和视频配音轨；有原始英语音轨时优先保留原声")}</Text>
              ) : null}
            </View>
          </View>
          <View style={styles.accentOptions}>
            {ACCENTS.map((accent) => {
              const active = settings.speechAccent === accent.value;
              return (
                <Pressable
                  key={accent.value}
                  feedback="ripple"
                  onPress={() => patchSettings({ speechAccent: accent.value })}
                  style={[
                    styles.accentOption,
                    {
                      backgroundColor: active
                        ? theme.colors.primarySoft
                        : theme.colors.surfaceAlt,
                      borderColor: active ? theme.colors.primary : theme.colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? theme.colors.primary : theme.colors.text,
                      fontSize: 14,
                      fontWeight: '800',
                    }}
                  >
                    {tr(accent.label)}
                  </Text>
                  {showExplainer ? (
                    <Text
                      style={{
                        color: theme.colors.textTertiary,
                        fontSize: 10.5,
                        marginTop: 2,
                      }}
                    >
                      {tr(accent.hint)}
                    </Text>
                  ) : null}
                  {active ? (
                    <Ionicons
                      name="checkmark-circle"
                      size={18}
                      color={theme.colors.primary}
                      style={{ position: 'absolute', right: 10, top: 8 }}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: theme.colors.card, borderColor: theme.colors.border, marginTop: 14 },
          ]}
        >
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
              <Ionicons name="person-outline" size={20} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '700' }}>
                {tr("发音人")}</Text>
              {showExplainer ? (
                <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 2 }}>
                  {tr("使用手机系统自带的英文语音")}</Text>
              ) : null}
            </View>
            <Text style={{ color: theme.colors.textSecondary, fontSize: 13 }}>{tr("系统默认")}</Text>
          </View>
        </View>

        <Pressable
          tone="onColor"
          onPress={preview}
          style={[
            styles.previewButton,
            { backgroundColor: theme.colors.primary },
          ]}
        >
          <Ionicons name="play" size={17} color={theme.colors.onPrimary} />
          <Text style={{ color: theme.colors.onPrimary, fontSize: 13.5, fontWeight: '800' }}>{tr("试听")}</Text>
        </Pressable>

        {showExplainer ? (
          <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, lineHeight: 18, marginTop: 16 }}>
            {tr("该设置用于系统朗读试听、单词发音和视频音轨。视频本身有原始英语音轨时优先保留原声，不会强行切换成美式或英式。部分安卓机型需要在系统设置里安装对应口音的语音包。")}</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 66,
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
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 34,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 2,
  },
  stepButton: { width: 30, height: 30, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
  stepValue: { minWidth: 50, textAlign: 'center', fontSize: 12.5, fontWeight: '800' },
  accentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 14,
  },
  accentOptions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 14,
  },
  accentOption: {
    flex: 1,
    minHeight: 58,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  previewButton: {
    marginTop: 18,
    height: 46,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
