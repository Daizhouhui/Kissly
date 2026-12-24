import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { tr } from '../../core/i18n';
import { subtitleColorSwatch } from '../../core/subtitleTemplates';
import type {
  SubtitleColorId,
  SubtitleFont,
  SubtitleMode,
} from '../../core/types';
import { RADIUS } from '../../tokens';
import { AppPressable } from '../app-pressable';
import { SettingSwitch } from '../components';
import { useShowExplainerCopy } from '../explainer-copy';
import type { SubtitleFontOption } from '../subtitleOptions';
import type { SubtitleTextMetrics } from '../subtitleTypography';
import { useAppTheme } from '../theme';

const Pressable = AppPressable;

export type PreviewMode = 'portrait' | 'landscape';

export const SUBTITLE_COLOR_OPTIONS: { id: SubtitleColorId; label: string }[] = [
  { id: 'auto', label: '自动' },
  { id: 'white', label: '黑白' },
  { id: 'yellow', label: '暖黄' },
  { id: 'mint', label: '薄荷' },
  { id: 'cyan', label: '天蓝' },
  { id: 'pink', label: '樱粉' },
];

export function PreviewToggle({
  value,
  onChange,
  portrait,
}: {
  value: PreviewMode;
  onChange: (value: PreviewMode) => void;
  portrait: boolean;
}) {
  const theme = useAppTheme();
  return (
    <View
      style={[
        styles.toggleTrack,
        portrait && { backgroundColor: theme.colors.surfaceAlt },
      ]}
    >
      {(
        [
          ['portrait', tr('竖屏')],
          ['landscape', tr('横屏')],
        ] as const
      ).map(([id, label]) => {
        const active = value === id;
        return (
          <AppPressable
            key={id}
            tone={active && !portrait ? 'onColor' : undefined}
            onPress={() => onChange(id)}
            style={[
              styles.toggleItem,
              active && styles.toggleItemActive,
              portrait &&
                active && { backgroundColor: theme.colors.card },
            ]}
          >
            <Text
              style={[
                styles.toggleText,
                portrait && { color: theme.colors.textSecondary },
                active && styles.toggleTextActive,
                portrait &&
                  active && {
                    color: theme.colors.primary,
                    fontWeight: '800',
                  },
              ]}
            >
              {label}
            </Text>
          </AppPressable>
        );
      })}
    </View>
  );
}

export function SubtitleSample({
  mode,
  source,
  target,
  originalMetrics,
  translationMetrics,
  originalFont,
  translationFont,
  originalColor,
  translationColor,
  backgroundOpacity,
  horizontalPadding,
  verticalPadding,
  translationGap,
  borderRadius,
  maxWidth,
}: {
  mode: SubtitleMode;
  source: string;
  target: string;
  originalMetrics: SubtitleTextMetrics;
  translationMetrics: SubtitleTextMetrics;
  originalFont?: string;
  translationFont?: string;
  originalColor: string;
  translationColor: string;
  backgroundOpacity: number;
  horizontalPadding: number;
  verticalPadding: number;
  translationGap: number;
  borderRadius: number;
  maxWidth: `${number}%`;
}) {
  return (
    <View
      style={{
        alignSelf: 'center',
        maxWidth,
        backgroundColor: `rgba(0,0,0,${backgroundOpacity})`,
        borderRadius,
        paddingHorizontal: horizontalPadding,
        paddingVertical: verticalPadding,
      }}
    >
      {mode !== 'translation' ? (
        <Text
          numberOfLines={3}
          style={{
            color: originalColor,
            fontSize: originalMetrics.fontSize,
            lineHeight: originalMetrics.lineHeight,
            fontWeight: originalMetrics.fontWeight,
            fontFamily: originalFont,
            textAlign: 'center',
          }}
        >
          {source}
        </Text>
      ) : null}
      {mode !== 'original' ? (
        <Text
          numberOfLines={3}
          style={{
            color: translationColor,
            fontSize: translationMetrics.fontSize,
            lineHeight: translationMetrics.lineHeight,
            fontWeight: translationMetrics.fontWeight,
            fontFamily: translationFont,
            marginTop: mode === 'bilingual' ? translationGap : 0,
            textAlign: 'center',
          }}
        >
          {target}
        </Text>
      ) : null}
    </View>
  );
}

export function ColorPickerRow({
  value,
  onChange,
}: {
  value: SubtitleColorId;
  onChange: (value: SubtitleColorId) => void;
}) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
        marginTop: 8,
      }}
    >
      {SUBTITLE_COLOR_OPTIONS.map((option) => {
        const active = option.id === value;
        const hex = subtitleColorSwatch(option.id, theme.dark);
        return (
          <AppPressable
            key={option.id}
            onPress={() => onChange(option.id)}
            accessibilityLabel={tr(option.label)}
            style={{
              width: 46,
              alignItems: 'center',
              paddingVertical: 6,
              borderRadius: RADIUS.control,
              borderWidth: 1,
              borderColor: active ? theme.colors.primary : 'transparent',
              backgroundColor: active
                ? theme.colors.primarySoft
                : 'transparent',
            }}
          >
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: RADIUS.pill,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: hex ?? theme.colors.surfaceAlt,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: active
                  ? theme.colors.primary
                  : theme.colors.border,
              }}
            >
              {option.id === 'auto' ? (
                <Ionicons
                  name="color-palette-outline"
                  size={14}
                  color={theme.colors.textSecondary}
                />
              ) : null}
            </View>
            <Text
              style={{
                marginTop: 4,
                color: active
                  ? theme.colors.primary
                  : theme.colors.textSecondary,
                fontSize: 10.5,
                fontWeight: active ? '700' : '500',
              }}
            >
              {tr(option.label)}
            </Text>
          </AppPressable>
        );
      })}
    </View>
  );
}

export function FontChoiceRow({
  options,
  value,
  onChange,
}: {
  options: SubtitleFontOption[];
  value: SubtitleFont;
  onChange: (value: SubtitleFont) => void;
}) {
  const theme = useAppTheme();
  return (
    <View style={styles.fontChipRow}>
      {options.map((option) => {
        const active = option.id === value;
        return (
          <AppPressable
            key={option.id}
            onPress={() => onChange(option.id)}
            style={[
              styles.fontChip,
              {
                backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceAlt,
                borderColor: active ? theme.colors.primary : 'transparent',
              },
            ]}
          >
            <Text
              style={{
                color: active ? theme.colors.primary : theme.colors.textSecondary,
                fontSize: 12,
                fontWeight: active ? '800' : '600',
              }}
            >
              {tr(option.label)}
            </Text>
          </AppPressable>
        );
      })}
    </View>
  );
}

export function SizeRow({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const theme = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <Pressable
        onPress={() => onChange(Math.max(min, value - 2))}
        style={{
          width: 42,
          height: 42,
          borderRadius: RADIUS.pill,
          backgroundColor: theme.colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="remove" size={20} color={theme.colors.text} />
      </Pressable>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text style={{ color: theme.colors.text, fontSize: 22, fontWeight: '800' }}>{value}px</Text>
        <Text style={{ color: theme.colors.textTertiary, fontSize: 10.5, marginTop: 2 }}>{label}</Text>
      </View>
      <Pressable
        onPress={() => onChange(Math.min(max, value + 2))}
        style={{
          width: 42,
          height: 42,
          borderRadius: RADIUS.pill,
          backgroundColor: theme.colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="add" size={20} color={theme.colors.text} />
      </Pressable>
    </View>
  );
}

export function SettingRow({
  title,
  desc,
  value,
  onChange,
  last,
}: {
  title: string;
  desc: string;
  value: boolean;
  onChange: (value: boolean) => void;
  last?: boolean;
}) {
  const theme = useAppTheme();
  const showExplainer = useShowExplainerCopy();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 13,
        gap: 12,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: theme.colors.border,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.colors.text, fontSize: 14, fontWeight: '600' }}>{title}</Text>
        {showExplainer ? (
          <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, marginTop: 3 }}>{desc}</Text>
        ) : null}
      </View>
      <SettingSwitch value={value} onValueChange={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  toggleTrack: {
    flexDirection: 'row',
    padding: 2,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255,255,255,.08)',
  },
  toggleItem: {
    height: 24,
    minWidth: 42,
    paddingHorizontal: 8,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleItemActive: {
    backgroundColor: 'rgba(255,255,255,.92)',
  },
  toggleText: {
    color: 'rgba(255,255,255,.62)',
    fontSize: 10,
    fontWeight: '600',
  },
  toggleTextActive: {
    color: '#15251C',
    fontWeight: '800',
  },
  fontChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  fontChip: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: RADIUS.control,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});