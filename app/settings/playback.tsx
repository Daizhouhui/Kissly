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
import { useAppStore } from '../../src/core/store';
import { RADIUS } from '../../src/tokens';
import { AppPressable } from '../../src/ui/app-pressable';
import { Card, NavHeader, SectionTitle, SettingSwitch } from '../../src/ui/components';
import { useShowExplainerCopy } from '../../src/ui/explainer-copy';
import { useAppTheme } from '../../src/ui/theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


const Pressable = AppPressable;

function PlaybackToggleRow({
  title,
  desc,
  value,
  onChange,
  last,
}: {
  title: string;
  desc?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  last?: boolean;
}) {
  const theme = useAppTheme();
  const showExplainer = useShowExplainerCopy();
  return (
    <View
      style={[
        styles.toggleRow,
        !last && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.colors.border,
        },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.colors.text, fontSize: 14, fontWeight: '600' }}>
          {title}
        </Text>
        {desc && showExplainer ? (
          <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, marginTop: 3 }}>
            {desc}
          </Text>
        ) : null}
      </View>
      <SettingSwitch value={value} onValueChange={onChange} />
    </View>
  );
}

export default function PlaybackSettingsScreen() {
  useI18n();
  const theme = useAppTheme();
  const settings = useAppStore((state) => state.settings);
  const patchSettings = useAppStore((state) => state.patchSettings);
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

  const setSubtitle = (patch: Partial<typeof settings.subtitle>) => {
    patchSettings({ subtitle: patch });
  };

  const CHECK_ITEMS: { key: keyof QualityOptions; label: string }[] = [
    {
      key: 'keepIfAlreadyHigh',
      label: tr("当前已是 1080P 及以上，且首选质量不高于当前时，不再更改视频质量"),
    },
  ];

  const QUALITY_GROUPS: { title: string; values: QualityPref[] }[] = [
    { title: tr("首选视频画质"), values: ['auto', 'highres'] },
    { title: tr("高清质量"), values: ['hd2160', 'hd1440', 'hd1080'] },
    { title: tr("标准质量"), values: ['hd720', 'large', 'medium', 'small', 'tiny'] },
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
          {tr(option.label)}
        </Text>
      </Pressable>
    );
  };

  
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader title={tr("播放设置")} subtitle={tr("画质与播放行为")} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <SectionTitle title={tr("画质")} />
        {QUALITY_GROUPS.map((group, groupIndex) => (
          <View key={group.title}>
            <Text
              style={[
                styles.groupLabel,
                { color: theme.colors.textSecondary, marginTop: groupIndex === 0 ? 4 : 14 },
              ]}
            >
              {group.title}
            </Text>
            <View style={styles.optionRow}>
              {group.values.map((value) => {
                const option = QUALITY_FIXED_OPTIONS.find((item) => item.value === value);
                return option ? renderOption(option) : null;
              })}
            </View>
          </View>
        ))}

        <Text style={[styles.groupLabel, { color: theme.colors.textSecondary }]}>
          {tr("高级选项")}</Text>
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

        <SectionTitle title={tr("播放行为")} />
        <Card style={{ paddingVertical: 4 }}>
          <PlaybackToggleRow
            title={tr("播放手势")}
            desc={tr("长按 2 倍速 · 双击两侧 ±10 秒")}
            value={settings.playerGestures}
            onChange={(value) => patchSettings({ playerGestures: value })}
          />
          <PlaybackToggleRow
            title={tr("播放时屏幕常亮")}
            desc={tr("播放页不会自动变暗或锁屏")}
            value={settings.keepAwake}
            onChange={(value) => patchSettings({ keepAwake: value })}
          />
          <PlaybackToggleRow
            title={tr("隐藏视频")}
            desc={tr("播放时隐藏视频画面，专注于字幕")}
            value={settings.subtitle.hideVideo}
            onChange={(value) => setSubtitle({ hideVideo: value })}
          />
          <PlaybackToggleRow
            title={tr("隐藏标题")}
            desc={tr("隐藏播放页顶部的标题与频道信息")}
            value={settings.subtitle.hideTitle}
            onChange={(value) => setSubtitle({ hideTitle: value })}
            last
          />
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
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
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