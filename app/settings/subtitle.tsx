import { Ionicons } from '@expo/vector-icons';
import * as ScreenOrientation from 'expo-screen-orientation';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppStore } from '../../src/core/store';
import { DEFAULT_SETTINGS } from '../../src/core/defaults';
import { normalizeLandscapePosition } from '../../src/core/settingsNormalize';
import {
  MAX_CUSTOM_SUBTITLE_TEMPLATES,
  matchesSubtitleTemplate,
  pickSubtitleStyle,
  resolveSubtitleTextColor,
  subtitleColorSwatch,
  SUBTITLE_TEMPLATES,
} from '../../src/core/subtitleTemplates';
import {
  SubtitleColorId,
  SubtitleCustomTemplate,
  SubtitleFont,
  SubtitleMode,
} from '../../src/core/types';
import { CONTINUOUS_CORNER, RADIUS } from '../../src/tokens';
import { appAlert as Alert } from '../../src/ui/app-alert';
import { toast } from '../../src/ui/app-toast';
import { AppPressable } from '../../src/ui/app-pressable';
import { Card, NavHeader, SectionTitle, SettingSwitch } from '../../src/ui/components';
import { SubtitlePositionSlider } from '../../src/ui/SubtitlePositionSlider';
import { useShowExplainerCopy } from '../../src/ui/explainer-copy';
import {
  ORIGINAL_FONT_OPTIONS,
  TRANSLATION_FONT_OPTIONS,
  type SubtitleFontOption,
} from '../../src/ui/subtitleOptions';
import { fontFamilyFor } from '../../src/ui/subtitleStyle';
import {
  subtitleTextMetrics,
  type SubtitleTextMetrics,
} from '../../src/ui/subtitleTypography';
import { useAppTheme } from '../../src/ui/theme';
import { WeightPicker } from '../../src/ui/weight-picker';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


const Pressable = AppPressable;

const MODES: { value: SubtitleMode; label: string; hint: string }[] = [
  { value: 'bilingual', label: '双语', hint: '原文 + 译文' },
  { value: 'original', label: '仅原文', hint: '只看原文' },
  { value: 'translation', label: '仅译文', hint: '只看译文' },
];

const SUBTITLE_COLOR_OPTIONS: { id: SubtitleColorId; label: string }[] = [
  { id: 'auto', label: '自动' },
  { id: 'white', label: '黑白' },
  { id: 'yellow', label: '暖黄' },
  { id: 'mint', label: '薄荷' },
  { id: 'cyan', label: '天蓝' },
  { id: 'pink', label: '樱粉' },
];

const SAMPLE_SOURCE = 'To have another language is to possess a second soul.';
const SAMPLE_TRANSLATION = '掌握另一种语言，就是拥有第二个灵魂。';
const PREVIEW_CARD_HEIGHT = 190;
/** 设置页横屏预览固定缩放，不读取手机横屏尺寸；全屏预览始终使用真实字号与比例。 */
const LANDSCAPE_PREVIEW_SCALE = 2 / 3;

type PreviewMode = 'portrait' | 'landscape';

export default function SubtitleSettingsScreen() {
  useI18n();
  const theme = useAppTheme();
  const subtitles = useAppStore((state) => state.settings.subtitle);
  const customTemplates = useAppStore(
    (state) => state.settings.customSubtitleTemplates
  );
  const karaokeHighlight = useAppStore((state) => state.settings.karaokeHighlight);
  const vocabularyHighlight = useAppStore((state) => state.settings.vocabularyHighlight);
  const patchSettings = useAppStore((state) => state.patchSettings);
  const showExplainer = useShowExplainerCopy();
  const landscapePosition = normalizeLandscapePosition(
    subtitles.landscapePosition
  );
  const [previewMode, setPreviewMode] = useState<PreviewMode>('portrait');
  const [fullPreview, setFullPreview] = useState(false);
  const insets = useSafeAreaInsets();

  const setSubtitle = (patch: Partial<typeof subtitles>) => {
    patchSettings({ subtitle: patch });
  };

  const previewPortrait = previewMode === 'portrait';
  const previewOriginalColor = previewPortrait
    ? resolveSubtitleTextColor(subtitles.originalColor, {
        surface: 'portrait',
        dark: theme.dark,
      }) ?? theme.colors.text
    : resolveSubtitleTextColor(subtitles.originalColor, { surface: 'overlay' }) ??
      '#FFFFFF';
  const previewTranslationColor = previewPortrait
    ? resolveSubtitleTextColor(subtitles.translationColor, {
        surface: 'portrait',
        dark: theme.dark,
      }) ?? theme.colors.textSecondary
    : resolveSubtitleTextColor(subtitles.translationColor, { surface: 'overlay' }) ??
      '#FFFFFF';
  const overlayOriginalColor =
    resolveSubtitleTextColor(subtitles.originalColor, { surface: 'overlay' }) ??
    '#FFFFFF';
  const overlayTranslationColor =
    resolveSubtitleTextColor(subtitles.translationColor, { surface: 'overlay' }) ??
    '#FFFFFF';

  const saveCurrentAsTemplate = () => {
    if (customTemplates.length >= MAX_CUSTOM_SUBTITLE_TEMPLATES) {
      toast.info(
        tr("最多保存 {n} 个自定义模板", {
          n: MAX_CUSTOM_SUBTITLE_TEMPLATES,
        })
      );
      return;
    }
    const patch = pickSubtitleStyle(subtitles);
    if (
      customTemplates.some((template) =>
        matchesSubtitleTemplate(patch, template)
      )
    ) {
      toast.info(tr("当前样式与已有自定义模板相同"));
      return;
    }
    let index = 1;
    while (
      customTemplates.some(
        (template) => template.name === tr("我的模板 {n}", { n: index })
      )
    ) {
      index += 1;
    }
    const template: SubtitleCustomTemplate = {
      id: `custom-${Date.now().toString(36)}`,
      name: tr("我的模板 {n}", { n: index }),
      patch,
    };
    patchSettings({ customSubtitleTemplates: [...customTemplates, template] });
    toast.success(tr("已保存为自定义模板"));
  };

  const deleteCustomTemplate = (template: SubtitleCustomTemplate) => {
    Alert.alert(
      tr("删除自定义模板？"),
      tr("将删除「{name}」，不会改变当前字幕样式。", { name: template.name }),
      [
        { text: tr("取消"), style: 'cancel' },
        {
          text: tr("删除"),
          style: 'destructive',
          onPress: () => {
            const remaining = useAppStore
              .getState()
              .settings.customSubtitleTemplates.filter(
                (item) => item.id !== template.id
              );
            patchSettings({ customSubtitleTemplates: remaining });
            toast.success(tr("已删除自定义模板"));
          },
        },
      ]
    );
  };

  const setPortraitSize = (value: number) => {
    setPreviewMode('portrait');
    setSubtitle({ fontSize: value });
  };
  const setLandscapeSize = (value: number) => {
    setPreviewMode('landscape');
    setSubtitle({ landscapeFontSize: value });
  };

  const portraitOriginal = subtitleTextMetrics({
    surface: 'portrait',
    line: 'original',
    mode: subtitles.mode,
    baseSize: subtitles.fontSize,
    weight: subtitles.originalWeight,
  });
  const portraitTranslation = subtitleTextMetrics({
    surface: 'portrait',
    line: 'translation',
    mode: subtitles.mode,
    baseSize: subtitles.fontSize,
    weight: subtitles.translationWeight,
  });
  const landscapeOriginal = subtitleTextMetrics({
    surface: 'landscape',
    line: 'original',
    mode: subtitles.mode,
    baseSize: subtitles.landscapeFontSize,
    weight: subtitles.originalWeight,
    scale: LANDSCAPE_PREVIEW_SCALE,
  });
  const landscapeTranslation = subtitleTextMetrics({
    surface: 'landscape',
    line: 'translation',
    mode: subtitles.mode,
    baseSize: subtitles.landscapeFontSize,
    weight: subtitles.translationWeight,
    scale: LANDSCAPE_PREVIEW_SCALE,
  });
  const actualLandscapeOriginal = subtitleTextMetrics({
    surface: 'landscape',
    line: 'original',
    mode: subtitles.mode,
    baseSize: subtitles.landscapeFontSize,
    weight: subtitles.originalWeight,
  });
  const actualLandscapeTranslation = subtitleTextMetrics({
    surface: 'landscape',
    line: 'translation',
    mode: subtitles.mode,
    baseSize: subtitles.landscapeFontSize,
    weight: subtitles.translationWeight,
  });

  const originalFont = fontFamilyFor(subtitles.originalFont, 'source');
  const translationFont = fontFamilyFor(subtitles.translationFont, 'translation');

  const openFullPreview = () => {
    setFullPreview(true);
    void ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.LANDSCAPE
    ).catch(() => undefined);
  };
  const closeFullPreview = () => {
    setFullPreview(false);
    void ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.PORTRAIT_UP
    ).catch(() => undefined);
  };

  useEffect(
    () => () => {
      void ScreenOrientation.lockAsync(
        ScreenOrientation.OrientationLock.PORTRAIT_UP
      ).catch(() => undefined);
    },
    []
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader
        title={tr("字幕样式")}
        subtitle={tr("竖屏、精听、横屏独立调节；预览与播放同源")}
      />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 36 }}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={
            previewPortrait
              ? [theme.colors.playerBg, theme.colors.playerBg]
              : ['#223129', '#0B0F0C']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.previewCard,
            previewPortrait
              ? { minHeight: PREVIEW_CARD_HEIGHT }
              : { height: PREVIEW_CARD_HEIGHT },
            {
              borderWidth: previewPortrait ? StyleSheet.hairlineWidth : 0,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <View style={styles.previewHeader}>
            <View style={styles.previewLabel}>
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: RADIUS.pill,
                  backgroundColor: previewPortrait
                    ? theme.colors.primary
                    : '#9DC3AC',
                }}
              />
              <Text
                style={[
                  styles.previewLabelText,
                  previewPortrait && { color: theme.colors.textSecondary },
                ]}
              >
                {tr("字幕预览")}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {previewMode === 'landscape' ? (
                <AppPressable
                  tone="onColor"
                  onPress={openFullPreview}
                  style={styles.fullPreviewButton}
                >
                  <Ionicons name="expand-outline" size={13} color="rgba(255,255,255,.82)" />
                  <Text style={styles.fullPreviewText}>{tr("全屏")}</Text>
                </AppPressable>
              ) : null}
              <PreviewToggle
                value={previewMode}
                onChange={setPreviewMode}
                portrait={previewPortrait}
              />
            </View>
          </View>

          <View
            style={{
              flex: 1,
              justifyContent: 'flex-end',
              paddingTop: previewMode === 'landscape' ? 10 : 4,
            }}
          >
            {previewMode === 'landscape' ? (
              <View style={{ flex: landscapePosition }} />
            ) : null}
            <SubtitleSample
              mode={subtitles.mode}
              source={SAMPLE_SOURCE}
              target={tr(SAMPLE_TRANSLATION)}
              originalMetrics={
                previewMode === 'portrait' ? portraitOriginal : landscapeOriginal
              }
              translationMetrics={
                previewMode === 'portrait' ? portraitTranslation : landscapeTranslation
              }
              originalFont={originalFont}
              translationFont={translationFont}
              originalColor={previewOriginalColor}
              translationColor={previewTranslationColor}
              backgroundOpacity={
                previewMode === 'landscape' ? subtitles.backgroundOpacity : 0
              }
              horizontalPadding={
                previewMode === 'landscape' ? 18 : 12
              }
              verticalPadding={10}
              translationGap={previewMode === 'portrait' ? 10 : 2}
              borderRadius={previewMode === 'landscape' ? RADIUS.control : 0}
              maxWidth={previewMode === 'landscape' ? '88%' : '100%'}
            />
            {previewMode === 'landscape' ? (
              <View style={{ flex: 1 - landscapePosition }} />
            ) : null}
          </View>
        </LinearGradient>

        <SectionTitle title={tr("样式模板")} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {SUBTITLE_TEMPLATES.map((template) => {
            const active = matchesSubtitleTemplate(subtitles, template);
            return (
              <Pressable
                key={template.id}
                tone={active ? 'surface' : undefined}
                onPress={() => setSubtitle(template.patch)}
                accessibilityLabel={`${tr(template.name)} ${tr(template.description)}`}
                style={{
                  width: '48.5%',
                  paddingVertical: 11,
                  paddingHorizontal: 12,
                  borderRadius: RADIUS.control,
                  borderWidth: 1,
                  borderColor: active
                    ? theme.colors.primary
                    : theme.colors.border,
                  backgroundColor: active
                    ? theme.colors.primarySoft
                    : theme.colors.card,
                }}
              >
                <Text
                  style={{
                    color: active ? theme.colors.primary : theme.colors.text,
                    fontSize: 13.5,
                    fontWeight: '800',
                  }}
                >
                  {tr(template.name)}
                </Text>
                <Text
                  style={{
                    color: theme.colors.textTertiary,
                    fontSize: 11,
                    marginTop: 2,
                  }}
                >
                  {tr(template.description)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <SectionTitle title={tr("自定义模板")} />
        {customTemplates.length > 0 ? (
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 8,
              marginBottom: 8,
            }}
          >
            {customTemplates.map((template) => {
              const active = matchesSubtitleTemplate(subtitles, template);
              const originalDot =
                resolveSubtitleTextColor(template.patch.originalColor, {
                  surface: 'portrait',
                  dark: theme.dark,
                }) ?? theme.colors.text;
              const translationDot =
                resolveSubtitleTextColor(template.patch.translationColor, {
                  surface: 'portrait',
                  dark: theme.dark,
                }) ?? theme.colors.textSecondary;
              return (
                <View key={template.id} style={{ width: '48.5%' }}>
                  <Pressable
                    tone={active ? 'surface' : undefined}
                    onPress={() => setSubtitle(template.patch)}
                    accessibilityLabel={template.name}
                    style={{
                      width: '100%',
                      paddingVertical: 11,
                      paddingLeft: 12,
                      paddingRight: 34,
                      borderRadius: RADIUS.control,
                      borderWidth: 1,
                      borderColor: active
                        ? theme.colors.primary
                        : theme.colors.border,
                      backgroundColor: active
                        ? theme.colors.primarySoft
                        : theme.colors.card,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        color: active
                          ? theme.colors.primary
                          : theme.colors.text,
                        fontSize: 13.5,
                        fontWeight: '800',
                      }}
                    >
                      {template.name}
                    </Text>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 5,
                        marginTop: 4,
                      }}
                    >
                      <View
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: RADIUS.pill,
                          backgroundColor: originalDot,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: theme.colors.border,
                        }}
                      />
                      <View
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: RADIUS.pill,
                          backgroundColor: translationDot,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: theme.colors.border,
                        }}
                      />
                      <Text
                        style={{
                          color: theme.colors.textTertiary,
                          fontSize: 11,
                        }}
                      >
                        {tr("已保存的样式")}
                      </Text>
                    </View>
                  </Pressable>
                  <AppPressable
                    onPress={() => deleteCustomTemplate(template)}
                    accessibilityLabel={tr("删除自定义模板 {name}", {
                      name: template.name,
                    })}
                    hitSlop={6}
                    style={{
                      position: 'absolute',
                      top: 6,
                      right: 6,
                      width: 28,
                      height: 28,
                      borderRadius: RADIUS.pill,
                      backgroundColor: theme.colors.surfaceAlt,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={14}
                      color={theme.colors.textTertiary}
                    />
                  </AppPressable>
                </View>
              );
            })}
          </View>
        ) : (
          <Text
            style={{
              color: theme.colors.textTertiary,
              fontSize: 12,
              lineHeight: 18,
              marginBottom: 8,
            }}
          >
            {tr("把当前调好的样式保存下来，之后可一键套用。")}
          </Text>
        )}
        <Pressable
          tone="surface"
          onPress={saveCurrentAsTemplate}
          accessibilityLabel={tr("保存当前样式为模板")}
          style={{
            height: 42,
            borderRadius: RADIUS.control,
            borderWidth: 1,
            borderColor: theme.colors.primary,
            backgroundColor: theme.colors.primarySoft,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <Ionicons
            name="bookmark-outline"
            size={16}
            color={theme.colors.primary}
          />
          <Text
            style={{
              color: theme.colors.primary,
              fontSize: 13,
              fontWeight: '800',
            }}
          >
            {tr("保存当前样式为模板")}
          </Text>
        </Pressable>

        <SectionTitle title={tr("显示模式")} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {MODES.map((mode) => {
            const active = subtitles.mode === mode.value;
            return (
              <Pressable
                key={mode.value}
                onPress={() => setSubtitle({ mode: mode.value })}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  borderRadius: RADIUS.control,
                  backgroundColor: active ? theme.colors.primarySoft : theme.colors.card,
                  borderWidth: active ? 1 : StyleSheet.hairlineWidth,
                  borderColor: active ? theme.colors.primary : theme.colors.border,
                  alignItems: 'center',
                }}
              >
                <Text
                  style={{
                    color: active ? theme.colors.primary : theme.colors.text,
                    fontSize: 13.5,
                    fontWeight: '700',
                  }}
                >
                  {tr(mode.label)}
                </Text>
                {showExplainer ? (
                  <Text style={{ color: theme.colors.textTertiary, fontSize: 10.5, marginTop: 3 }}>
                    {tr(mode.hint)}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <SectionTitle title={tr("滚动与断句")} />
        <Card style={{ paddingVertical: 12, paddingHorizontal: 12 }}>
          <Text style={{ color: theme.colors.textSecondary, fontSize: 11.5, fontWeight: '600', marginBottom: 8 }}>
            {tr("字幕滚动")}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
            {(
              [
                ['top', tr("置顶")],
                ['page', tr("翻页")],
              ] as const
            ).map(([id, label]) => {
              const active = subtitles.scrollMode === id;
              return (
                <Pressable
                  key={id}
                  tone={active ? 'onColor' : 'surface'}
                  onPress={() => setSubtitle({ scrollMode: id })}
                  style={{
                    flex: 1,
                    height: 38,
                    borderRadius: RADIUS.control,
                    backgroundColor: active ? theme.colors.primary : theme.colors.surfaceAlt,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: active ? theme.colors.onPrimary : theme.colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={{ color: theme.colors.textSecondary, fontSize: 11.5, fontWeight: '600', marginBottom: 8 }}>
            {tr("断句模式")}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(
              [
                ['smart', tr("智能断句")],
                ['whole', tr("整句")],
                ['ai', tr("AI 断句")],
              ] as const
            ).map(([id, label]) => {
              const active = subtitles.sentenceMode === id;
              return (
                <Pressable
                  key={id}
                  tone={active ? 'onColor' : 'surface'}
                  onPress={() => setSubtitle({ sentenceMode: id })}
                  style={{
                    flex: 1,
                    height: 38,
                    borderRadius: RADIUS.control,
                    backgroundColor: active ? theme.colors.primary : theme.colors.surfaceAlt,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: active ? theme.colors.onPrimary : theme.colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <SectionTitle title={tr("字号")} />
        <Card style={{ gap: 14 }}>
          <SizeRow
            label={tr("竖屏逐句稿")}
            value={subtitles.fontSize}
            min={16}
            max={28}
            onChange={setPortraitSize}
          />
          <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.border }} />
          <SizeRow
            label={tr("精听")}
            value={subtitles.listeningFontSize}
            min={16}
            max={28}
            onChange={(value) => setSubtitle({ listeningFontSize: value })}
          />
          <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.border }} />
          <SizeRow
            label={tr("横屏 / 全屏字幕")}
            value={subtitles.landscapeFontSize}
            min={14}
            max={32}
            onChange={setLandscapeSize}
          />
        </Card>

        <SectionTitle title={tr("字体与粗细")} />
        <Card style={{ gap: 14 }}>
          <View>
            <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>{tr("原文字体")}</Text>
            <FontChoiceRow
              options={ORIGINAL_FONT_OPTIONS}
              value={subtitles.originalFont}
              onChange={(value) => setSubtitle({ originalFont: value })}
            />
            {showExplainer ? (
              <Text style={[styles.fieldHint, { color: theme.colors.textTertiary }]}>
                {tr(ORIGINAL_FONT_OPTIONS.find((option) => option.id === subtitles.originalFont)?.description ?? '')}
              </Text>
            ) : null}
          </View>
          <View>
            <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>{tr("原文粗细")}</Text>
            <WeightPicker
              value={subtitles.originalWeight}
              onChange={(value) => setSubtitle({ originalWeight: value })}
            />
          </View>
          <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.border }} />
          <View>
            <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>{tr("翻译字体")}</Text>
            <FontChoiceRow
              options={TRANSLATION_FONT_OPTIONS}
              value={subtitles.translationFont}
              onChange={(value) => setSubtitle({ translationFont: value })}
            />
            {showExplainer ? (
              <Text style={[styles.fieldHint, { color: theme.colors.textTertiary }]}>
                {tr(TRANSLATION_FONT_OPTIONS.find((option) => option.id === subtitles.translationFont)?.description ?? '')}
              </Text>
            ) : null}
          </View>
          <View>
            <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>{tr("翻译粗细")}</Text>
            <WeightPicker
              value={subtitles.translationWeight}
              onChange={(value) => setSubtitle({ translationWeight: value })}
            />
          </View>
        </Card>

        <SectionTitle title={tr("字幕颜色")} />
        <Card style={{ gap: 14 }}>
          <View>
            <Text
              style={[
                styles.fieldLabel,
                { color: theme.colors.textSecondary },
              ]}
            >
              {tr("原文字幕颜色")}
            </Text>
            <ColorPickerRow
              value={subtitles.originalColor}
              onChange={(value) => setSubtitle({ originalColor: value })}
            />
          </View>
          <View
            style={{
              height: StyleSheet.hairlineWidth,
              backgroundColor: theme.colors.border,
            }}
          />
          <View>
            <Text
              style={[
                styles.fieldLabel,
                { color: theme.colors.textSecondary },
              ]}
            >
              {tr("译文字幕颜色")}
            </Text>
            <ColorPickerRow
              value={subtitles.translationColor}
              onChange={(value) => setSubtitle({ translationColor: value })}
            />
          </View>
          {showExplainer ? (
            <Text
              style={[
                styles.fieldHint,
                { color: theme.colors.textTertiary },
              ]}
            >
              {tr(
                "「自动」沿用主题配色与当前词高亮；手动选色在竖屏会随深浅主题自动调整明暗、横屏保持亮色，生词高亮仍然保留。"
              )}
            </Text>
          ) : null}
        </Card>

        <SectionTitle title={tr("字幕位置")} />
        <Card style={{ paddingVertical: 14, paddingHorizontal: 12 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  color: theme.colors.text,
                  fontSize: 13,
                  fontWeight: '600',
                }}
              >
                {tr("横屏字幕位置")}
              </Text>
              <Text
                style={[
                  styles.fieldHint,
                  { color: theme.colors.textTertiary, marginTop: 3 },
                ]}
              >
                {tr("仅影响横屏 / 全屏播放时的字幕垂直位置")}
              </Text>
            </View>
            <AppPressable
              tone="surface"
              onPress={() =>
                setSubtitle({
                  landscapePosition:
                    DEFAULT_SETTINGS.subtitle.landscapePosition,
                })
              }
              style={{
                paddingHorizontal: 10,
                height: 28,
                borderRadius: RADIUS.control,
                backgroundColor: theme.colors.surfaceAlt,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 11,
                  fontWeight: '600',
                }}
              >
                {tr("恢复默认")}
              </Text>
            </AppPressable>
          </View>
          <View style={{ marginTop: 12 }}>
            <SubtitlePositionSlider
              value={landscapePosition}
              onChange={(value) => setSubtitle({ landscapePosition: value })}
            />
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            {([0, 1] as const).map((position) => {
              const active = Math.abs(landscapePosition - position) < 0.02;
              return (
                <Pressable
                  key={position}
                  onPress={() => setSubtitle({ landscapePosition: position })}
                  style={{
                    flex: 1,
                    height: 40,
                    borderRadius: RADIUS.control,
                    backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceAlt,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      color: active ? theme.colors.primary : theme.colors.textSecondary,
                      fontSize: 12,
                      fontWeight: active ? '700' : '500',
                    }}
                  >
                    {position === 1 ? tr("底部") : tr("顶部")}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <SectionTitle title={tr("字幕背景")} />
        <Card style={{ paddingVertical: 14, paddingHorizontal: 12 }}>
          <Text style={{ color: theme.colors.textSecondary, fontSize: 11.5, fontWeight: '600', marginBottom: 9 }}>
            {tr("背景不透明度")}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[0, 0.3, 0.55, 0.8].map((opacity) => {
              const active = Math.abs(subtitles.backgroundOpacity - opacity) < 0.01;
              return (
                <Pressable
                  key={opacity}
                  tone={active ? 'onColor' : 'surface'}
                  onPress={() => setSubtitle({ backgroundOpacity: opacity })}
                  style={{
                    flex: 1,
                    height: 34,
                    borderRadius: RADIUS.control,
                    backgroundColor: active ? theme.colors.primary : theme.colors.surfaceAlt,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      color: active ? theme.colors.onPrimary : theme.colors.textSecondary,
                      fontSize: 11,
                      fontWeight: active ? '700' : '500',
                    }}
                  >
                    {opacity === 0 ? tr("无") : `${Math.round(opacity * 100)}%`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <SectionTitle title={tr("显示内容")} />
        <Card style={{ paddingVertical: 4 }}>
          <SettingRow
            title={tr("逐词高亮")}
            desc={tr("按词级时间轴着色当前词；无词级时间时整句高亮")}
            value={karaokeHighlight}
            onChange={(value) => patchSettings({ karaokeHighlight: value })}
          />
          <SettingRow
            title={tr("生词高亮")}
            desc={tr("字幕里标注已收藏的单词")}
            value={vocabularyHighlight}
            onChange={(value) => patchSettings({ vocabularyHighlight: value })}
          />
          <SettingRow
            title={tr("在视频画面上显示字幕")}
            desc={tr("横屏全屏时叠加双语字幕")}
            value={subtitles.showOnVideo}
            onChange={(value) => setSubtitle({ showOnVideo: value })}
          />
          <SettingRow
            title={tr("显示逐句稿")}
            desc={tr("竖屏时按句高亮，方便跟读")}
            value={subtitles.transcript}
            onChange={(value) => setSubtitle({ transcript: value })}
            last
          />
        </Card>
      </ScrollView>

      <Modal
        visible={fullPreview}
        animationType="fade"
        presentationStyle="fullScreen"
        statusBarTranslucent
        navigationBarTranslucent
        supportedOrientations={['portrait', 'landscape', 'landscape-left', 'landscape-right']}
        onRequestClose={closeFullPreview}
      >
        <LinearGradient
          colors={['#223129', '#0B0F0C']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.fullScreen,
            {
              paddingTop: insets.top + 16,
              paddingBottom: insets.bottom + 18,
            },
          ]}
        >
          <AppPressable
            tone="onColor"
            onPress={closeFullPreview}
            accessibilityLabel={tr("关闭全屏预览")}
            style={[styles.closeButton, { top: insets.top + 12 }]}
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </AppPressable>
          <View style={{ flex: 1 }}>
            <View style={{ flex: landscapePosition }} />
            <SubtitleSample
              mode={subtitles.mode}
              source={SAMPLE_SOURCE}
              target={tr(SAMPLE_TRANSLATION)}
              originalMetrics={actualLandscapeOriginal}
              translationMetrics={actualLandscapeTranslation}
              originalFont={originalFont}
              translationFont={translationFont}
              originalColor={overlayOriginalColor}
              translationColor={overlayTranslationColor}
              backgroundOpacity={subtitles.backgroundOpacity}
              horizontalPadding={18}
              verticalPadding={10}
              translationGap={2}
              borderRadius={RADIUS.control}
              maxWidth="88%"
            />
            <View style={{ flex: 1 - landscapePosition }} />
          </View>
          {showExplainer ? (
            <Text style={styles.fullScreenHint}>{tr("1:1 真实横屏字号 · 关闭后恢复竖屏")}</Text>
          ) : null}
        </LinearGradient>
      </Modal>
    </View>
  );
}

function PreviewToggle({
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
          ['portrait', tr("竖屏")],
          ['landscape', tr("横屏")],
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

function SubtitleSample({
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

function ColorPickerRow({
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

function FontChoiceRow({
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

function SizeRow({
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

function SettingRow({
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
  previewCard: {
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    padding: 16,
    overflow: 'hidden',
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  previewLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  previewLabelText: {
    color: 'rgba(255,255,255,.55)',
    fontSize: 10,
    fontWeight: '600',
  },
  fullPreviewButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 26,
    paddingHorizontal: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255,255,255,.08)',
  },
  fullPreviewText: {
    color: 'rgba(255,255,255,.82)',
    fontSize: 10,
    fontWeight: '600',
  },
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
  fieldLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    marginBottom: 9,
  },
  fieldHint: {
    fontSize: 10.5,
    marginTop: 7,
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
  fullScreen: {
    flex: 1,
    paddingHorizontal: 32,
  },
  closeButton: {
    position: 'absolute',
    right: 20,
    zIndex: 5,
    width: 38,
    height: 38,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255,255,255,.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullScreenHint: {
    color: 'rgba(255,255,255,.42)',
    fontSize: 10.5,
    textAlign: 'center',
  },
});
