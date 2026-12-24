import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { useRouter } from 'expo-router';
import { closeSettings, useSettingsNavigate } from '../../src/ui/settings-shell-nav';
import { useState } from 'react';
import {
  Linking,
  Platform,
  ScrollView,
  Share,
  Text,
  View,
} from 'react-native';

import {
  AppRelease,
  cleanVersion,
  compareVersions,
  isPrereleaseVersion,
  parseReleaseTagsFromHtml,
  pickLatestTag,
  releaseFromAsset,
  selectLatestRelease,
} from '../../src/core/appUpdate';
import { extractApkSha256, normalizeSha256 } from '../../src/core/sha256';
import { useAppStore } from '../../src/core/store';
import { verifyFileSha256 } from '../../src/core/updateIntegrity';
import {
  ensureUpdateCacheDirectory,
  safeUpdateFileName,
} from '../../src/core/updateCache';
import { Card, NavHeader, Row, SectionTitle, SettingSwitch } from '../../src/ui/components';
import { appAlert as Alert } from '../../src/ui/app-alert';
import { toast } from '../../src/ui/app-toast';
import { useShowExplainerCopy } from '../../src/ui/explainer-copy';
import { useAppTheme } from '../../src/ui/theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


type UpdatePhase = 'idle' | 'checking' | 'downloading' | 'verifying' | 'installing';

const RELEASES_API =
  'https://api.github.com/repos/Daizhouhui/Kissly/releases/latest';
const RELEASES_LIST_API =
  'https://api.github.com/repos/Daizhouhui/Kissly/releases?per_page=30';
const RELEASES_PAGE = 'https://github.com/Daizhouhui/Kissly/releases';
const RELEASES_LATEST_PAGE = 'https://github.com/Daizhouhui/Kissly/releases/latest';
const APK_MIME = 'application/vnd.android.package-archive';
const INSTALL_FLAG_GRANT_READ_URI_PERMISSION = 1;

async function fetchLatestReleaseFromApi(
  platform: 'android' | 'ios',
  usePreview: boolean
): Promise<AppRelease | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(usePreview ? RELEASES_LIST_API : RELEASES_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Kissly-Update',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(tr("GitHub 返回 {status}", { status: response.status }));
    }
    return selectLatestRelease(await response.json(), platform, usePreview);
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * The unauthenticated GitHub API is rate limited aggressively (403). Fall back
 * to the public release page and its expanded-assets fragment, which are not
 * subject to that quota. Preview-channel checks also use the releases list to
 * discover pre-release tags when the API is unavailable.
 */
async function fetchLatestReleaseFromHtml(
  platform: 'android' | 'ios',
  usePreview: boolean
): Promise<AppRelease | null> {
  const pageUrl = usePreview ? RELEASES_PAGE : RELEASES_LATEST_PAGE;
  const page = await fetch(pageUrl, {
    headers: { 'User-Agent': 'Kissly-Update' },
  });
  if (!page.ok) throw new Error(tr("GitHub 返回 {status}", { status: page.status }));
  const finalUrl = page.url || pageUrl;
  const html = await page.text();
  const finalTag = finalUrl.match(/\/releases\/tag\/([^/?#]+)/i)?.[1];
  let tag =
    finalTag ||
    html.match(/\/releases\/tag\/([^"?#\s]+)/)?.[1];
  let releasePageUrl = finalUrl;
  if (usePreview) {
    const pickedTag = pickLatestTag(parseReleaseTagsFromHtml(html), true);
    if (!pickedTag) throw new Error(tr("无法解析最新版本号"));
    tag = pickedTag;
    releasePageUrl = `https://github.com/Daizhouhui/Kissly/releases/tag/${encodeURIComponent(pickedTag)}`;
  }
  if (!tag) throw new Error(tr("无法解析最新版本号"));

  const assets = await fetch(
    `https://github.com/Daizhouhui/Kissly/releases/expanded_assets/${encodeURIComponent(tag)}`,
    { headers: { 'User-Agent': 'Kissly-Update' } }
  );
  if (!assets.ok) throw new Error(tr("GitHub 返回 {status}", { status: assets.status }));
  const assetsHtml = await assets.text();
  const links: string[] = [];
  const pattern = /href="(\/Daizhouhui\/Kissly\/releases\/download\/[^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(assetsHtml))) links.push(match[1]);

  const version = cleanVersion(tag);
  const extension = platform === 'ios' ? '.ipa' : '.apk';
  const assetPath = links.find((item) =>
    item.toLowerCase().endsWith(extension)
  );
  if (!assetPath) {
    if (platform === 'ios') {
      return {
        version,
        downloadUrl: releasePageUrl,
        size: 0,
        prerelease: isPrereleaseVersion(version),
        htmlUrl: releasePageUrl,
      };
    }
    return null;
  }
  return releaseFromAsset(
    platform,
    version,
    assetPath,
    0,
    platform === 'android'
      ? extractApkSha256(html) ?? extractApkSha256(assetsHtml) ?? undefined
      : undefined,
    isPrereleaseVersion(version),
    releasePageUrl
  );
}

async function fetchLatestRelease(
  platform: 'android' | 'ios',
  usePreview: boolean
): Promise<AppRelease | null> {
  try {
    return await fetchLatestReleaseFromApi(platform, usePreview);
  } catch (apiError) {
    try {
      return await fetchLatestReleaseFromHtml(platform, usePreview);
    } catch {
      throw apiError;
    }
  }
}

export default function MoreSettingsScreen() {
  useI18n();
  const theme = useAppTheme();
  const router = useRouter();
  const openSettings = useSettingsNavigate();
  const currentVersion = cleanVersion(
    Constants.nativeAppVersion ?? Constants.expoConfig?.version ?? '0.0.0'
  );
  const resetSettings = useAppStore((state) => state.resetSettings);
  const usePreviewUpdates = useAppStore(
    (state) => state.settings.updateUsePreview === true
  );
  const patchSettings = useAppStore((state) => state.patchSettings);
  const showExplainer = useShowExplainerCopy();
  const [updatePhase, setUpdatePhase] = useState<UpdatePhase>('idle');
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [maintenance, setMaintenance] = useState<'reset' | null>(null);

  const openInstallSettings = () => {
    IntentLauncher.startActivityAsync(
      'android.settings.MANAGE_UNKNOWN_APP_SOURCES',
      {
        data: `package:${
          Constants.expoConfig?.android?.package ?? 'com.kissly.app'
        }`,
      }
    ).catch(() => {
      Linking.openSettings();
    });
  };

  const downloadAndInstall = async (release: AppRelease) => {
    // P2-7：缺少有效 SHA256 时 fail-closed，绝不把无法校验的 APK 交给系统安装器。
    const expectedSha256 = normalizeSha256(release.sha256);
    if (!expectedSha256) {
      Alert.alert(
        tr("无法校验更新包"),
        tr("本次更新缺少有效的 SHA256 校验值，为安全起见已取消下载。请前往发布页手动下载安装。"),
        [{ text: tr("知道了"), style: 'cancel' }]
      );
      return;
    }
    const updateDirectory = await ensureUpdateCacheDirectory();
    if (!updateDirectory) {
      toast.error(tr("更新失败：没有可用的缓存目录"));
      return;
    }

    const target = `${updateDirectory}${safeUpdateFileName(
      release.fileName || '',
      release.version
    )}`;
    setUpdatePhase('downloading');
    setDownloadProgress(0);
    try {
      await FileSystem.deleteAsync(target, { idempotent: true });
      const task = FileSystem.createDownloadResumable(
        release.downloadUrl,
        target,
        { headers: { Accept: 'application/octet-stream' } },
        (event) => {
          const total = event.totalBytesExpectedToWrite;
          if (total <= 0) return;
          const percent = Math.min(
            99,
            Math.round((event.totalBytesWritten / total) * 100)
          );
          setDownloadProgress((value) => (value === percent ? value : percent));
        }
      );
      const result = await task.downloadAsync();
      if (!result?.uri) throw new Error(tr("下载没有完成，请重试。"));

      setUpdatePhase('verifying');
      setDownloadProgress(0);
      try {
        await verifyFileSha256(result.uri, expectedSha256, {
          onProgress: (fraction) => {
            const percent = Math.min(99, Math.round(fraction * 100));
            setDownloadProgress((value) => (value === percent ? value : percent));
          },
        });
      } catch (error) {
        // 校验失败或读取失败都删除安装包，绝不把可疑文件交给系统安装器。
        await FileSystem.deleteAsync(result.uri, {
          idempotent: true,
        }).catch(() => {});
        throw error;
      }

      setUpdatePhase('installing');
      setDownloadProgress(100);
      const contentUri = await FileSystem.getContentUriAsync(result.uri);
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: contentUri,
        type: APK_MIME,
        flags: INSTALL_FLAG_GRANT_READ_URI_PERMISSION,
      });
      setUpdatePhase('idle');
    } catch (error) {
      setUpdatePhase('idle');
      const message = error instanceof Error ? error.message : String(error);
      Alert.alert(
        tr("更新失败"),
        tr("{message}\n\n如果系统阻止安装，请允许 Kissly 安装未知应用。", { message }),
        [
          { text: tr("知道了"), style: 'cancel' },
          { text: tr("去设置"), onPress: openInstallSettings },
        ]
      );
    }
  };

  const checkForAndroidUpdate = async () => {
    if (Platform.OS !== 'android' || updatePhase !== 'idle') return;
    setUpdatePhase('checking');
    try {
      const release = await fetchLatestRelease('android', usePreviewUpdates);
      if (!release) {
        toast.info(tr("最新版本没有提供安卓安装包"));
        return;
      }
      const channel = release.prerelease ? tr("预览版") : tr("正式版");
      const versionDiff = compareVersions(release.version, currentVersion);
      if (versionDiff < 0) {
        if (isPrereleaseVersion(currentVersion) && !release.prerelease) {
          Alert.alert(
            tr("当前为预览版本"),
            tr(
              "当前安装的是预览版 v{current}，正式通道最新为 v{version}。Android 不支持降级安装，请等待下一个正式版发布后再检查更新。",
              { current: currentVersion, version: release.version }
            ),
            [{ text: tr("知道了"), style: 'cancel' }]
          );
        } else {
          Alert.alert(
            tr("已是最新版本"),
            tr("当前版本 v{current} 高于远程最新版本 v{version}，无需更新。", {
              current: currentVersion,
              version: release.version,
            }),
            [{ text: tr("知道了"), style: 'cancel' }]
          );
        }
        return;
      }
      if (versionDiff === 0) {
        Alert.alert(
          tr("已是最新版本"),
          tr("当前 v{current} 已经是{channel}最新版本。\n\n需要重新下载并覆盖安装吗？", { current: currentVersion, channel }),
          [
            { text: tr("取消"), style: 'cancel' },
            {
              text: tr("重新安装"),
              onPress: () => {
                void downloadAndInstall(release);
              },
            },
          ]
        );
        return;
      }
      Alert.alert(
        release.prerelease ? tr("发现预览版本") : tr("发现新版本"),
        tr("v{version}（当前 v{current}）\n\n是否下载并安装？", {
          version: release.version,
          current: currentVersion,
        }),
        [
          { text: tr("稍后"), style: 'cancel' },
          {
            text: tr("下载并安装"),
            onPress: () => {
              void downloadAndInstall(release);
            },
          },
        ]
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(tr("检查更新失败：无法读取远程版本信息（{message}）", { message }));
    } finally {
      setUpdatePhase('idle');
    }
  };

  const checkForIosUpdate = async () => {
    if (updatePhase !== 'idle') return;
    setUpdatePhase('checking');
    try {
      const release = await fetchLatestRelease('ios', usePreviewUpdates);
      if (!release) {
        toast.info(tr("最新版本没有提供 iOS 安装包"));
        return;
      }
      const versionDiff = compareVersions(release.version, currentVersion);
      if (versionDiff < 0) {
        toast.info(
          tr("当前版本 v{current} 高于远程最新版本 v{version}，无需更新。", {
            current: currentVersion,
            version: release.version,
          })
        );
        return;
      }
      if (versionDiff === 0) {
        const channel = release.prerelease ? tr("预览版") : tr("正式版");
        toast.info(tr("当前已是最新{channel}版本", { channel }));
        return;
      }
      Alert.alert(
        release.prerelease ? tr("发现预览版本") : tr("发现新版本"),
        tr("v{version}（当前 v{current}）\n\n是否立即前往下载新版本？", {
          version: release.version,
          current: currentVersion,
        }),
        [
          { text: tr("取消"), style: 'cancel' },
          {
            text: tr("立即更新"),
            onPress: () => {
              Linking.openURL(release.downloadUrl).catch((error) => {
                toast.error(
                  tr("打开下载链接失败：{message}", {
                    message: error instanceof Error ? error.message : String(error),
                  })
                );
              });
            },
          },
        ]
      );
    } catch (error) {
      toast.error(
        tr("打开下载链接失败：{message}", {
                    message: error instanceof Error ? error.message : String(error),
                  })
      );
    } finally {
      setUpdatePhase('idle');
    }
  };

  const checkForUpdate = () => {
    if (Platform.OS === 'ios') {
      void checkForIosUpdate();
      return;
    }
    if (Platform.OS !== 'android') {
      toast.info(tr("当前平台暂不支持应用内更新"));
      return;
    }
    void checkForAndroidUpdate();
  };

  const updateLabel =
    updatePhase === 'checking'
      ? tr("正在检查更新…")
      : updatePhase === 'downloading'
        ? tr("正在下载 {progress}%", { progress: downloadProgress })
        : updatePhase === 'verifying'
          ? tr("正在校验安装包 {progress}%", { progress: downloadProgress })
          : updatePhase === 'installing'
          ? tr("正在打开安装器…")
          : undefined;

  const confirmResetSettings = () => {
    if (maintenance) return;
    Alert.alert(
      tr("恢复默认设置？"),
      tr("会重置语言、翻译引擎、字幕、外观和默认打开页等偏好。\n\n不会删除历史、收藏、订阅、WebDAV 连接配置或已保存的 API Key。"),
      [
        { text: tr("取消"), style: 'cancel' },
        {
          text: tr("恢复默认"),
          style: 'destructive',
          onPress: () => {
            setMaintenance('reset');
            resetSettings();
            setMaintenance(null);
            toast.success(tr("已恢复默认设置，WebDAV 连接和账号数据已保留"));
          },
        },
      ]
    );
  };

  const shareApp = () => {
    Share.share({
      message: tr("Kissly：在 YouTube 里读懂每一句话。https://github.com/Daizhouhui/Kissly"),
    }).catch(() => {});
  };

  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
      <NavHeader title={tr("更多设置")} subtitle={tr("学习、缓存、导出与维护")} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 36 }}
        showsVerticalScrollIndicator={false}
      >
        <SectionTitle title={tr("学习")} />
        <Card style={{ paddingVertical: 2, paddingHorizontal: 16 }}>
          <Row
            icon="calendar-outline"
            title={tr("学习计划")}
            subtitle={tr("每日生词/句子目标与本地提醒时间")}
            onPress={() => openSettings('study-plan')}
          />
          <Row
            icon="book-outline"
            title={tr("生词本")}
            subtitle={tr("复习已收藏生词，导出 CSV 或 Anki")}
            onPress={() => { closeSettings(); router.push('/vocabulary' as any); }}
          />
          <Row
            icon="stats-chart-outline"
            title={tr("学习统计")}
            subtitle={tr("连续学习天数、7 日趋势与学习概览")}
            onPress={() => { closeSettings(); router.push('/learning-stats' as any); }}
            last
          />
        </Card>

        <SectionTitle title={tr("存储与数据")} />
        <Card style={{ paddingVertical: 2, paddingHorizontal: 16 }}>
          <Row
            icon="pie-chart-outline"
            title={tr("缓存管理")}
            subtitle={tr("按分类查看占用并清理全部缓存")}
            onPress={() => openSettings('cache')}
          />
          <Row
            icon="download-outline"
            title={tr("导出")}
            subtitle={tr("历史、收藏、订阅、生词与设置")}
            onPress={() => openSettings('export')}
            last
          />
        </Card>

        <SectionTitle title={tr("重置")} />
        <Card style={{ paddingVertical: 2, paddingHorizontal: 16 }}>
          <Row
            icon="refresh-outline"
            title={tr("恢复默认设置")}
            subtitle={tr("只重置偏好，不删历史、收藏、订阅")}
            danger
            onPress={confirmResetSettings}
            last
          />
        </Card>

        <SectionTitle title={tr("支持与关于")} />
        <Card style={{ paddingVertical: 2, paddingHorizontal: 16 }}>
          <Row
            icon="share-social-outline"
            title={tr("分享 Kissly")}
            subtitle={tr("把双语学习工具分享给朋友")}
            onPress={shareApp}
          />
          <Row
            icon="chatbubble-ellipses-outline"
            title={tr("反馈问题")}
            subtitle={tr("到 GitHub Issues 提交问题")}
            onPress={() =>
              Linking.openURL('https://github.com/Daizhouhui/Kissly/issues').catch(() => {})
            }
          />
          <Row
            icon="shield-checkmark-outline"
            title={tr("应用自检")}
            subtitle={tr("方向锁、登录探测、WebDAV 与更新源")}
            onPress={() => openSettings('self-check')}
          />
          <Row
            icon="information-circle-outline"
            title={tr("关于")}
            value={`v${currentVersion}`}
            onPress={() => openSettings('about')}
          />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingVertical: 12,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.border,
            }}
          >
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '600' }}>
                {tr("使用预览版本")}
              </Text>
              <Text
                style={{
                  color: theme.colors.textTertiary,
                  fontSize: 11.5,
                  lineHeight: 16,
                  marginTop: 3,
                }}
              >
                {tr("开启后检查更新会获取 GitHub 预发布版本（预览版），关闭后仅检查正式版。")}
              </Text>
            </View>
            <SettingSwitch
              value={usePreviewUpdates}
              onValueChange={(value) =>
                patchSettings({ updateUsePreview: value })
              }
            />
          </View>
          <Row
            icon={updatePhase !== 'idle' ? 'sync-outline' : 'cloud-download-outline'}
            title={tr("检查更新")}
            subtitle={
              usePreviewUpdates
                ? tr("当前更新通道：预览版")
                : Platform.OS === 'ios'
                  ? tr("检测到新版本会打开浏览器下载 IPA，需自行签名安装")
                  : undefined
            }
            keepSubtitle={usePreviewUpdates}
            value={updateLabel}
            onPress={checkForUpdate}
            last
          />
        </Card>

        {showExplainer ? (
          <View
            style={{
              marginTop: 26,
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <Ionicons name="shield-checkmark-outline" size={14} color={theme.colors.textTertiary} />
            <Text style={{ color: theme.colors.textTertiary, fontSize: 11 }}>
              {tr("API Key 与 WebDAV 密码保存在系统安全存储")}</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
