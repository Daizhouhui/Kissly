import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { openSettings } from '../../src/ui/settings-shell-nav';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PROVIDER_LABELS, targetLabel } from '../../src/core/defaults';
import { resolveTitleTranslationState } from '../../src/core/feedPolicy';
import {
  loadQualityPref,
  qualityFixedOptionLabel,
  type QualityPref,
} from '../../src/core/playerQuality';
import { useAppStore } from '../../src/core/store';
import { syncNow } from '../../src/core/sync';
import { relativeTime } from '../../src/core/utils';
import { CONTINUOUS_CORNER, RADIUS } from '../../src/tokens';
import { toast } from '../../src/ui/app-toast';
import { AppPressable } from '../../src/ui/app-pressable';
import { useShowExplainerCopy } from '../../src/ui/explainer-copy';
import { useAppTheme } from '../../src/ui/theme';
import { ChoiceDialog, MeGroup, MeRow } from '../../src/ui/me/MeRow';
import { upgradeYoutubeAvatarUrl } from '../../src/ui/youtube-avatar-url';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


const Pressable = AppPressable;



function providerLabel(provider: string) {
  return tr(PROVIDER_LABELS[provider] ?? provider);
}

const TAB_OPTIONS = [
  { id: 'video' as const, label: '视频', desc: '打开应用进入视频流' },
  { id: 'podcast' as const, label: '播客', desc: '打开应用进入长节目' },
  { id: 'learning' as const, label: '学习', desc: '打开应用进入学习页' },
];

const TITLE_MODE_OPTIONS = [
  { id: 'none' as const, label: '不翻译', desc: '标题只显示原文' },
  { id: 'bilingual' as const, label: '双语对照', desc: '原文在上，译文在下' },
  { id: 'translation' as const, label: '仅显示译文', desc: '优先展示翻译后的标题' },
];

export default function MeScreen() {
  useI18n();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const settings = useAppStore((state) => state.settings);
  const historyCount = useAppStore((state) => state.history.length);
  const lastSyncAt = useAppStore((state) => state.lastSyncAt);
  const syncState = useAppStore((state) => state.syncState);
  const youtubeLoginStatus = useAppStore((state) => state.youtubeLoginStatus);
  const showExplainer = useShowExplainerCopy();
  const youtubeAvatar = useAppStore((state) => state.youtubeAvatar);
  const youtubeAvatarUri = upgradeYoutubeAvatarUrl(youtubeAvatar) || youtubeAvatar;
  const patchSettings = useAppStore((state) => state.patchSettings);
  const [syncing, setSyncing] = useState(false);
  const [qualityPref, setQualityPref] = useState<QualityPref>('auto');
  useFocusEffect(
    useCallback(() => {
      let active = true;
      loadQualityPref().then((saved) => {
        if (active) setQualityPref(saved);
      });
      return () => {
        active = false;
      };
    }, [])
  );
  const [dialog, setDialog] = useState<'tab' | 'title' | null>(null);
  const version = Constants.expoConfig?.version ?? '0.0.0';

  const runSync = async () => {
    if (!settings.webdav.enabled) {
      openSettings('webdav');
      return;
    }
    setSyncing(true);
    try {
      const message = await syncNow();
      toast.success(message);
    } catch (error) {
      toast.error(
        tr("同步失败：{message}", { message: error instanceof Error ? error.message : String(error) })
      );
    } finally {
      setSyncing(false);
    }
  };

  const titleState = resolveTitleTranslationState(settings);
  const titleValue = tr(titleState.labelKey);
  const selectTitleMode = (mode: (typeof TITLE_MODE_OPTIONS)[number]['id']) => {
    patchSettings(
      mode === 'none'
        ? { translateTitles: false, titleTranslationMode: 'none' }
        : { translateTitles: true, titleTranslationMode: mode }
    );
    setDialog(null);
  };
  const tabValue =
    TAB_OPTIONS.find((option) => option.id === settings.defaultTab)?.label
      ? tr(TAB_OPTIONS.find((option) => option.id === settings.defaultTab)!.label)
      : tr("视频");
  const speechLabel = tr("系统语音 · {rate}x", { rate: settings.speechRate.toFixed(2) });
  const loginValue =
    youtubeLoginStatus === 'loggedIn'
      ? tr("已登录")
      : youtubeLoginStatus === 'loggedOut'
        ? tr("未登录")
        : tr("检测中…");
  const loginValueColor =
    youtubeLoginStatus === 'loggedIn' ? '#2FB980' : theme.colors.textTertiary;

  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 26,
          paddingHorizontal: 16,
          paddingBottom: 110,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Text
          style={{
            color: theme.colors.text,
            fontSize: 28,
            fontWeight: '800',
            marginTop: 0,
            marginBottom: 12,
          }}
        >
          {tr("我的")}</Text>

        <MeGroup first>
          <MeRow
            icon="person-circle-outline"
            leading={
              youtubeLoginStatus === 'loggedIn' && youtubeAvatarUri ? (
                <Image
                  source={{ uri: youtubeAvatarUri }}
                  style={styles.rowAvatar}
                  contentFit="cover"
                  transition={150}
                />
              ) : undefined
            }
            title={tr("账号")}
            subtitle={tr("YouTube 登录、头像与订阅同步")}
            value={loginValue}
            valueColor={loginValueColor}
            onPress={() => router.push('/youtube-account' as any)}
            roomy
          />
          <MeRow
            icon="time-outline"
            title={tr("历史记录")}
            value={tr("{count} 条", { count: historyCount })}
            onPress={() => router.push('/history' as any)}
            last
          />
        </MeGroup>

        <MeGroup>
          <MeRow
            icon="globe-outline"
            title={tr("语言设置")}
            value={tr("{learning} · {target}", {
        learning: tr(targetLabel(settings.learningLang)),
        target: tr(targetLabel(settings.targetLang)),
      })}
            onPress={() => openSettings('language')}
          />
          <MeRow
            icon="language-outline"
            title={tr("翻译引擎")}
            value={providerLabel(settings.provider)}
            onPress={() => openSettings('translation')}
          />
          <MeRow
            icon="volume-high-outline"
            title={tr("发音与朗读")}
            value={speechLabel}
            onPress={() => openSettings('voice')}
          />
          <MeRow
            icon="color-palette-outline"
            title={tr("外观")}
            value={
              settings.theme === 'system' ? tr("跟随系统") : settings.theme === 'light' ? tr("浅色") : tr("深色")
            }
            onPress={() => openSettings('appearance')}
          />
          <MeRow
            icon="document-text-outline"
            title={tr("字幕样式")}
            subtitle={tr("字号、显示方式与位置")}
            value={`${settings.subtitle.fontSize} / ${settings.subtitle.listeningFontSize} / ${settings.subtitle.landscapeFontSize}`}
            onPress={() => openSettings('subtitle')}
          />
          <MeRow
            icon="tv-outline"
            title={tr("播放设置")}
            subtitle={tr("画质与播放行为")}
            value={qualityFixedOptionLabel(qualityPref)}
            onPress={() => openSettings('playback')}
          />
          <MeRow
            icon="text-outline"
            title={tr("标题翻译")}
            value={titleValue}
            onPress={() => setDialog('title')}
          />
          <MeRow
            icon="phone-portrait-outline"
            title={tr("默认打开页")}
            value={tabValue}
            onPress={() => setDialog('tab')}
            last
          />
        </MeGroup>

        <MeGroup>
          <MeRow
            icon="cloud-outline"
            title={tr("WebDAV 同步")}
            subtitle={lastSyncAt ? tr("上次同步 {time}", { time: relativeTime(lastSyncAt) }) : tr("与网盘同步订阅、收藏、生词本与进度")}
            keepSubtitle={Boolean(lastSyncAt)}
            value={settings.webdav.enabled ? (syncState === 'error' ? tr("异常") : tr("已开启")) : tr("未配置")}
            onPress={() => openSettings('webdav')}
          />
          <MeRow
            icon="ellipsis-horizontal-circle-outline"
            title={tr("更多设置")}
            subtitle={tr("学习、缓存、导出与维护")}
            onPress={() => openSettings('more')}
            last
          />
        </MeGroup>

        {settings.webdav.enabled ? (
          <Pressable
            onPress={runSync}
            disabled={syncing}
            style={styles.syncButton}
          >
            {syncing || syncState === 'syncing' ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : (
              <Ionicons name="sync-outline" size={17} color={theme.colors.primary} />
            )}
            <Text style={{ color: theme.colors.primary, fontSize: 13, fontWeight: '700' }}>
              {syncing ? tr("正在同步…") : tr("立即同步")}
            </Text>
          </Pressable>
        ) : null}

        <Text
          style={{
            color: theme.colors.textTertiary,
            fontSize: 10.5,
            textAlign: 'center',
            marginTop: 24,
          }}
        >
          Kissly {version}
          {showExplainer ? tr(" · 把 YouTube 变成你的双语课堂") : ''}
        </Text>
      </ScrollView>

      <ChoiceDialog
        visible={dialog === 'tab'}
        variant="center"
        title={tr("默认打开页")}
        options={TAB_OPTIONS}
        currentId={settings.defaultTab}
        onSelect={(id) => {
          patchSettings({ defaultTab: id as typeof settings.defaultTab });
          setDialog(null);
        }}
        onClose={() => setDialog(null)}
      />

      <ChoiceDialog
        visible={dialog === 'title'}
        variant="sheet"
        title={tr("翻译视频标题")}
        options={TITLE_MODE_OPTIONS}
        currentId={!titleState.effective ? 'none' : titleState.mode}
        onSelect={selectTitleMode}
        onClose={() => setDialog(null)}
        sheetBottomInset={insets.bottom}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  rowAvatar: { width: 28, height: 28, borderRadius: 14 },
  syncButton: {
    marginTop: 14,
    height: 44,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
