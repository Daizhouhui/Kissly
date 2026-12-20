import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAppStore } from '../../src/core/store';
import { cleanupTempExportFile } from '../../src/core/exportCleanup';
import { parseSettingsImport } from '../../src/core/settingsImport';
import {
  sanitizeFilename,
  vocabularyToAnkiTsv,
  vocabularyToCsv,
} from '../../src/core/vocabulary';
import { CONTINUOUS_CORNER, RADIUS } from '../../src/tokens';
import { appAlert as Alert } from '../../src/ui/app-alert';
import { toast } from '../../src/ui/app-toast';
import { AppPressable } from '../../src/ui/app-pressable';
import { NavHeader } from '../../src/ui/components';
import { useShowExplainerCopy } from '../../src/ui/explainer-copy';
import { useAppTheme } from '../../src/ui/theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


const Pressable = AppPressable;

function csvCell(value: unknown) {
  const text = String(value ?? '');
  return `"${text.replace(/"/g, '""')}"`;
}

async function shareText(
  filename: string,
  content: string,
  mimeType: string,
  uti?: string
) {
  if (!(await Sharing.isAvailableAsync())) {
    toast.info(tr("当前设备没有可用的系统分享面板"));
    return;
  }
  const path = `${FileSystem.cacheDirectory}${sanitizeFilename(filename)}`;
  try {
    await FileSystem.writeAsStringAsync(path, content);
    await Sharing.shareAsync(path, {
      mimeType,
      dialogTitle: tr("导出 Kissly 数据"),
      UTI:
        uti ??
        (mimeType === 'text/csv'
          ? 'public.comma-separated-values-text'
          : 'public.json'),
    });
  } finally {
    await cleanupTempExportFile(path, FileSystem.deleteAsync);
  }
}

function reportExportError(error: unknown) {
  toast.error(
    tr("导出失败：{message}", {
      message: error instanceof Error ? error.message : String(error),
    })
  );
}

function ExportRow({
  icon,
  title,
  subtitle,
  count,
  onPress,
  trailingIcon = 'share-outline',
}: {
  icon: any;
  title: string;
  subtitle: string;
  count: string;
  onPress: () => void;
  trailingIcon?: any;
}) {
  const theme = useAppTheme();
  const showExplainer = useShowExplainerCopy();
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.row,
        { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
      ]}
    >
      <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
        <Ionicons name={icon} size={21} color={theme.colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '700' }}>{title}</Text>
        {showExplainer ? (
          <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 2 }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Text style={{ color: theme.colors.textSecondary, fontSize: 12, marginRight: 7 }}>{count}</Text>
      <Ionicons name={trailingIcon} size={18} color={theme.colors.textTertiary} />
    </Pressable>
  );
}

export default function ExportScreen() {
  useI18n();
  const theme = useAppTheme();
  const settings = useAppStore((state) => state.settings);
  const replaceSettings = useAppStore((state) => state.replaceSettings);
  const subscriptions = useAppStore((state) => state.subscriptions);
  const favorites = useAppStore((state) => state.favorites);
  const history = useAppStore((state) => state.history);
  const vocabulary = useAppStore((state) => state.vocabulary);
  const sentenceFavorites = useAppStore((state) => state.sentenceFavorites);
  const showExplainer = useShowExplainerCopy();

  const exportHistory = async () => {
    const rows = [
      [
        'videoId',
        'title',
        'author',
        'progress',
        'duration',
        'savedAt',
        'lastWatchedAt',
      ],
      ...history.map((item) => [
        item.videoId,
        item.title,
        item.author,
        item.progress ?? 0,
        item.duration ?? 0,
        new Date(item.savedAt).toISOString(),
        new Date(item.lastWatchedAt ?? item.savedAt).toISOString(),
      ]),
    ];
    await shareText(
      'kissly-history.csv',
      '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n'),
      'text/csv'
    );
  };

  const exportFavorites = async () => {
    const rows = [
      ['videoId', 'title', 'author', 'savedAt'],
      ...favorites.map((item) => [
        item.videoId,
        item.title,
        item.author,
        new Date(item.savedAt).toISOString(),
      ]),
    ];
    await shareText(
      'kissly-favorites.csv',
      '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n'),
      'text/csv'
    );
  };

  const exportSubscriptions = async () => {
    const rows = [
      ['channelId', 'title', 'handle', 'url', 'group'],
      ...subscriptions.map((item) => [
        item.channelId,
        item.title,
        item.handle ?? '',
        item.handle
          ? `https://www.youtube.com/@${item.handle.replace(/^@/, '')}`
          : `https://www.youtube.com/channel/${item.channelId}`,
        item.group ?? '',
      ]),
    ];
    await shareText(
      'kissly-subscriptions.csv',
      '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n'),
      'text/csv'
    );
  };

  const exportVocabulary = async (kind: 'csv' | 'anki') => {
    const isCsv = kind === 'csv';
    const content = isCsv
      ? vocabularyToCsv(vocabulary)
      : vocabularyToAnkiTsv(vocabulary);
    await shareText(
      isCsv ? 'kissly-vocabulary.csv' : 'kissly-vocabulary-anki.txt',
      content,
      isCsv ? 'text/csv' : 'text/tab-separated-values',
      isCsv ? 'public.comma-separated-values-text' : 'public.plain-text'
    );
  };

  const chooseVocabularyExport = () => {
    if (!vocabulary.length) {
      toast.info(tr("生词本为空，先在播放页长按单词收藏吧"));
      return;
    }
    Alert.alert(tr("导出生词本"), tr("选择导出格式"), [
      { text: tr("取消"), style: 'cancel' },
      {
        text: 'Anki',
        onPress: () => {
          exportVocabulary('anki').catch(reportExportError);
        },
      },
      {
        text: 'CSV',
        onPress: () => {
          exportVocabulary('csv').catch(reportExportError);
        },
      },
    ]);
  };

  const exportSentenceFavorites = async () => {
    if (!sentenceFavorites.length) {
      toast.info(tr("还没有收藏的句子"));
      return;
    }
    const rows = [
      [
        'id',
        'videoId',
        'videoTitle',
        'videoAuthor',
        'start',
        'end',
        'text',
        'translation',
        'savedAt',
      ],
      ...sentenceFavorites.map((item) => [
        item.id,
        item.videoId,
        item.videoTitle,
        item.videoAuthor,
        item.start,
        item.end,
        item.text,
        item.translation ?? '',
        new Date(item.savedAt).toISOString(),
      ]),
    ];
    await shareText(
      'kissly-sentence-favorites.csv',
      '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n'),
      'text/csv'
    );
  };

  const importSettings = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/json', 'text/plain', 'application/octet-stream'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset) return;
      if (typeof asset.size === 'number' && asset.size > 2_000_000) {
        toast.error(tr("设置文件过大"));
        return;
      }
      const content = await FileSystem.readAsStringAsync(asset.uri);
      const parsed = parseSettingsImport(content);
      if (!parsed.ok) {
        const message =
          parsed.error === 'invalid-json'
            ? tr("设置文件不是有效的 JSON")
            : parsed.error === 'invalid-settings'
              ? tr("设置文件中没有可导入的设置")
              : tr("设置文件格式不正确");
        toast.error(message);
        return;
      }
      Alert.alert(
        tr("导入应用设置"),
        tr("将用此文件覆盖当前应用设置（API Key 与 WebDAV 密码不会被修改）。"),
        [
          { text: tr("取消"), style: 'cancel' },
          {
            text: tr("导入"),
            onPress: () => {
              const current = useAppStore.getState().settings;
              replaceSettings({
                ...parsed.settings,
                webdav: {
                  ...parsed.settings.webdav,
                  password: current.webdav.password || '',
                },
              });
              toast.success(tr("设置已导入"));
            },
          },
        ]
      );
    } catch (error) {
      toast.error(
        tr("导入失败：{message}", {
          message: error instanceof Error ? error.message : String(error),
        })
      );
    }
  };

  const exportSettings = async () => {
    const safe = JSON.parse(JSON.stringify(settings));
    if (safe.webdav) {
      delete safe.webdav.password;
    }
    await shareText(
      'kissly-settings.json',
      JSON.stringify(
        {
          app: 'Kissly',
          exportedAt: new Date().toISOString(),
          settings: safe,
        },
        null,
        2
      ),
      'application/json'
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader title={tr("导出与导入")} subtitle={tr("导出为 CSV / JSON，或从 JSON 备份导入设置")} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ gap: 10 }}>
          <ExportRow
            icon="time-outline"
            title={tr("历史记录")}
            subtitle={tr("视频、频道、进度与时间")}
            count={tr("{count} 条", { count: history.length })}
            onPress={() => exportHistory().catch(reportExportError)}
          />
          <ExportRow
            icon="heart-outline"
            title={tr("收藏")}
            subtitle={tr("收藏的视频与保存时间")}
            count={tr("{count} 个", { count: favorites.length })}
            onPress={() => exportFavorites().catch(reportExportError)}
          />
          <ExportRow
            icon="albums-outline"
            title={tr("订阅")}
            subtitle={tr("频道 ID、名称与主页地址")}
            count={tr("{count} 个", { count: subscriptions.length })}
            onPress={() => exportSubscriptions().catch(reportExportError)}
          />
          <ExportRow
            icon="book-outline"
            title={tr("生词本")}
            subtitle={tr("单词、释义、例句与复习进度（CSV / Anki）")}
            count={tr("{count} 个", { count: vocabulary.length })}
            onPress={chooseVocabularyExport}
          />
          <ExportRow
            icon="chatbox-ellipses-outline"
            title={tr("句子收藏")}
            subtitle={tr("句子原文、译文与时间")}
            count={tr("{count} 条", { count: sentenceFavorites.length })}
            onPress={() => exportSentenceFavorites().catch(reportExportError)}
          />
          <ExportRow
            icon="options-outline"
            title={tr("应用设置")}
            subtitle={tr("不含 WebDAV 密码")}
            count="JSON"
            onPress={() => exportSettings().catch(reportExportError)}
          />
          <ExportRow
            icon="cloud-download-outline"
            title={tr("导入应用设置")}
            subtitle={tr("从 kissly-settings.json 恢复，API Key 与 WebDAV 密码保持不变")}
            count="JSON"
            trailingIcon="download-outline"
            onPress={() => {
              importSettings().catch(() => {});
            }}
          />
        </View>
        {showExplainer ? (
          <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, lineHeight: 18, marginTop: 18 }}>
            {tr("CSV 使用 UTF-8 BOM 编码，可直接用 Excel 打开。订阅导入仍可在“订阅管理”里选择 CSV 文件。")}</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 68,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.control,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
});
