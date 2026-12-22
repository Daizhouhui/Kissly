import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  QUALITY_FIXED_OPTIONS,
  loadQualityPref,
  saveQualityPref,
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

  useEffect(() => {
    let mounted = true;
    loadQualityPref().then((savedPref) => {
      if (!mounted) return;
      setPref(savedPref);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const choose = (value: QualityPref) => {
    setPref(value);
    void saveQualityPref(value);
  };

  const setSubtitle = (patch: Partial<typeof settings.subtitle>) => {
    patchSettings({ subtitle: patch });
  };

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
            color: active ? theme.colors.onPrimary : theme.colors.text,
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
});