import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  DEFAULT_QUALITY_OPTIONS,
  QUALITY_FIXED_OPTIONS,
  loadQualityOptions,
  loadQualityPref,
  saveQualityOptions,
  saveQualityPref,
  type QualityOptions,
  type QualityPref,
} from '../../src/core/playerQuality';
import { RADIUS } from '../../src/tokens';
import { AppPressable } from '../../src/ui/app-pressable';
import { Card, NavHeader, SectionTitle } from '../../src/ui/components';
import { useAppTheme } from '../../src/ui/theme';

const Pressable = AppPressable;

export default function PlaybackSettingsScreen() {
  const theme = useAppTheme();
  const [pref, setPref] = useState<QualityPref>('auto');
  const [options, setOptions] = useState<QualityOptions>(DEFAULT_QUALITY_OPTIONS);

  useEffect(() => {
    let mounted = true;
    Promise.all([loadQualityPref(), loadQualityOptions()]).then(([savedPref, savedOptions]) => {
      if (!mounted) return;
      setPref(savedPref);
      setOptions(savedOptions);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const choose = (value: QualityPref) => {
    setPref(value);
    void saveQualityPref(value);
  };

  const toggleOption = (key: keyof QualityOptions) => {
    setOptions((current) => {
      const next = { ...current, [key]: !current[key] };
      void saveQualityOptions(next);
      return next;
    });
  };

  const CHECK_ITEMS: { key: keyof QualityOptions; label: string }[] = [
    {
      key: 'keepIfAlreadyHigh',
      label: '如果已选择高清质量且首选质量也是高清，则不再更改视频质量',
    },
    { key: 'changeOnce', label: '仅更改播放机的质量一次' },
    { key: 'allowHigherQuality', label: '允许播放机提升到更高的质量' },
    { key: 'fallbackNextBest', label: '如果首选质量不可用，选择下一个最高质量' },
  ];

  const renderOption = (option: { value: QualityPref; label: string }) => {
    const active = pref === option.value;
    return (
      <Pressable
        key={option.value}
        onPress={() => choose(option.value)}
        radius={RADIUS.card}
        tone={active ? 'onColor' : 'surface'}
        style={[
          styles.option,
          {
            backgroundColor: active ? theme.colors.primary : theme.colors.surface,
            borderColor: active ? theme.colors.primary : theme.colors.border,
          },
        ]}
      >
        <Text
          style={{
            color: active ? '#FFFFFF' : theme.colors.text,
            fontSize: 13,
            fontWeight: active ? '800' : '600',
          }}
        >
          {option.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader title="视频画质" subtitle="所有视频的首选画质" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <SectionTitle title="首选视频画质" />
        <View style={styles.optionRow}>
          {QUALITY_FIXED_OPTIONS.slice(0, 2).map(renderOption)}
        </View>

        <Text style={[styles.groupLabel, { color: theme.colors.textSecondary }]}>
          高清质量
        </Text>
        <View style={styles.optionRow}>
          {QUALITY_FIXED_OPTIONS.slice(2, 6).map(renderOption)}
        </View>

        <Text style={[styles.groupLabel, { color: theme.colors.textSecondary }]}>
          标清质量
        </Text>
        <View style={styles.optionRow}>
          {QUALITY_FIXED_OPTIONS.slice(6).map(renderOption)}
        </View>

        <SectionTitle title="高级选项" />
        <Card style={{ paddingHorizontal: 14, paddingVertical: 4 }}>
          {CHECK_ITEMS.map((item, index) => {
            const checked = options[item.key];
            return (
              <Pressable
                key={item.key}
                onPress={() => toggleOption(item.key)}
                radius={0}
                style={[
                  styles.checkRow,
                  index < CHECK_ITEMS.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.colors.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.checkbox,
                    {
                      borderColor: checked ? theme.colors.primary : theme.colors.border,
                      backgroundColor: checked ? theme.colors.primary : 'transparent',
                    },
                  ]}
                >
                  {checked ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
                </View>
                <Text style={[styles.checkLabel, { color: theme.colors.text }]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  optionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  groupLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 14,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  option: {
    minWidth: 92,
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    backgroundColor: 'transparent',
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkLabel: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 20,
  },
});