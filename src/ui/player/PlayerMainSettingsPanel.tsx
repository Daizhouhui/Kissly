import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { View } from 'react-native';

import { useAppStore } from '../../core/store';
import { providerDisplayName } from '../../core/translate';
import { tr } from '../../core/i18n';
import { useAppTheme } from '../theme';
import { sentenceModeLabel } from '../playerHelpers';
import { styles } from '../playerStyles';
import { SheetRow, SwitchPill } from '../playerSheets';
import { SheetBatch, SheetEntranceProvider } from '../sheet-entrance';
import { ORIGINAL_FONT_OPTIONS, subtitleFontLabel } from '../subtitleOptions';

/**
 * 播放页主设置面板（竖屏 / 横屏两套分组）。
 * 只负责把当前设置渲染成 SheetRow，动作经 onAction 回传给页面，不直接操作播放器。
 *
 * 分批挂载：面板一次 commit 要挂二十多行 + 四十多个图标，实测首帧 78% 掉帧。
 * 所以按分组拆成三批（0ms / 32ms / 96ms）先后挂载，每批自带 40ms 错峰的
 * 位置上浮（见 `sheet-entrance.tsx`，只动位移、不做整块淡入），未到点的批次用同形状骨架占位。
 * 拆批只影响"什么时候挂"，不改任何一行设置项的渲染结果。
 */
export const PlayerMainSettingsPanel = memo(function PlayerMainSettingsPanel(props: {
  realFs: boolean;
  interfaceLang: string;
  settings: ReturnType<typeof useAppStore.getState>['settings'];
  fontSize: number;
  landscapeFontSize: number;
  subtitlePosition: number;
  showTranslation: boolean;
  hideVideo: boolean;
  hideTitle: boolean;
  karaokeHasTokens: boolean;
  cueCount: number;
  sleepLabel: string;
  vocabularyCount: number;
  isFavorite: boolean;
  metaAuthor: string;
  /**
   * true = 直接落位，不播分批入场。
   * 从子面板返回主面板时会重新挂载这一整块，重播一次骨架+上浮会读成"又加载了一遍"，
   * 所以只在本轮弹层的第一次出现时播入场。
   */
  instant?: boolean;
  openSheetPanel: (panel: any, back?: any) => void;
  onAction: (id: string) => void;
}) {
  const {
    realFs,
    interfaceLang,
    settings,
    fontSize,
    landscapeFontSize,
    subtitlePosition,
    showTranslation,
    hideVideo,
    hideTitle,
    karaokeHasTokens,
    cueCount,
    sleepLabel,
    vocabularyCount,
    isFavorite,
    metaAuthor,
    instant,
    openSheetPanel,
    onAction,
  } = props;
  const showExplainerCopy = settings.showExplainerCopy === true;
  // interfaceLang 作为 memo 浅比较键：切换界面语言时强制刷新面板内的 tr() 文案。
  void interfaceLang;
  const theme = useAppTheme();
  const patchSettings = useAppStore((state) => state.patchSettings);
  const groupStyle = [styles.sheetGroup, { backgroundColor: theme.colors.surfaceAlt }];

  if (realFs) {
    return (
      <SheetEntranceProvider instant={instant}>
        <SheetBatch delayMs={0} rows={1}>
          <View style={groupStyle}>
            <SheetRow
              icon="color-wand-outline"
              title={tr("翻译引擎")}
              value={providerDisplayName(settings.provider)}
              onPress={() => onAction('openTranslationSettings')}
            />
          </View>
        </SheetBatch>

        <SheetBatch delayMs={0} rows={3}>
          <View style={groupStyle}>
            <SheetRow
              icon="cut-outline"
              title={tr("断句模式")}
              value={sentenceModeLabel(settings.subtitle.sentenceMode)}
              onPress={() => openSheetPanel('sentence', 'main')}
            />
            <SheetRow
              icon="text-outline"
              title={tr("字体大小")}
              subtitle={tr("仅横屏全屏字幕")}
              value={`${landscapeFontSize}px`}
              onPress={() => openSheetPanel('fontSize', 'main')}
            />
            <SheetRow
              icon="swap-vertical-outline"
              title={tr("横屏字幕位置")}
              value={`${Math.round(subtitlePosition * 100)}%`}
              onPress={() => onAction('adjustLandSubPosition')}
            />
          </View>
        </SheetBatch>

        <SheetBatch delayMs={32} rows={1}>
          <View style={groupStyle}>
            <SheetRow
              icon="sunny-outline"
              title={tr("播放时屏幕常亮")}
              subtitle={tr("播放页不会自动变暗或锁屏")}
              right={
                <SwitchPill
                  value={settings.keepAwake}
                  onPress={() => patchSettings({ keepAwake: !settings.keepAwake })}
                />
              }
            />
          </View>
        </SheetBatch>

        <SheetBatch delayMs={32} rows={2}>
          <View style={groupStyle}>
            <SheetRow
              icon="share-social-outline"
              title={tr("分享视频")}
              onPress={() => onAction('shareVideo')}
            />
            <SheetRow
              icon="bookmark-outline"
              title={isFavorite ? tr("取消收藏") : tr("收藏视频")}
              hideChevron
              right={
                <Ionicons
                  name={isFavorite ? 'bookmark' : 'bookmark-outline'}
                  size={19}
                  color={theme.colors.textSecondary}
                />
              }
              onPress={() => onAction('saveFavorite')}
            />
          </View>
        </SheetBatch>
      </SheetEntranceProvider>
    );
  }
  return (
    <SheetEntranceProvider instant={instant}>
      <SheetBatch delayMs={0} rows={2}>
        <View style={groupStyle}>
          <SheetRow
            icon="language-outline"
            title={tr("显示翻译")}
            right={<SwitchPill value={showTranslation} onPress={() => onAction('toggleTranslation')} />}
          />
          <SheetRow
            icon="color-wand-outline"
            title={tr("翻译引擎")}
            value={providerDisplayName(settings.provider)}
            onPress={() => onAction('openTranslationSettings')}
          />
        </View>
      </SheetBatch>

      <SheetBatch delayMs={0} rows={3}>
        <View style={groupStyle}>
          <SheetRow
            icon="text-outline"
            title={tr("逐词高亮")}
            subtitle={
              karaokeHasTokens
                ? tr("按词级时间轴着色当前词")
                : tr("这个视频没有词级时间轴，逐词着色用不了")
            }
            keepSubtitle
            right={
              <SwitchPill
                value={settings.karaokeHighlight}
                onPress={() =>
                  patchSettings({
                    karaokeHighlight: !settings.karaokeHighlight,
                  })
                }
              />
            }
          />
          <SheetRow
            icon="book-outline"
            title={tr("生词高亮")}
            subtitle={tr("字幕里标注已收藏的单词")}
            keepSubtitle
            right={
              <SwitchPill
                value={settings.vocabularyHighlight}
                onPress={() =>
                  patchSettings({
                    vocabularyHighlight: !settings.vocabularyHighlight,
                  })
                }
              />
            }
          />
          <SheetRow
            icon="flash-outline"
            title={tr("播放手势")}
            subtitle={tr("长按 2 倍速 · 双击两侧 ±10 秒")}
            keepSubtitle
            right={
              <SwitchPill
                value={settings.playerGestures}
                onPress={() =>
                  patchSettings({
                    playerGestures: !settings.playerGestures,
                  })
                }
              />
            }
          />
        </View>
      </SheetBatch>

      <SheetBatch delayMs={0} rows={4}>
        <View style={groupStyle}>
          <SheetRow
            icon="swap-vertical-outline"
            title={tr("字幕滚动")}
            value={settings.subtitle.scrollMode === 'top' ? tr("置顶") : tr("翻页")}
            onPress={() => openSheetPanel('scroll', 'main')}
          />
          <SheetRow
            icon="cut-outline"
            title={tr("断句模式")}
            value={sentenceModeLabel(settings.subtitle.sentenceMode)}
            onPress={() => openSheetPanel('sentence', 'main')}
          />
          <SheetRow
            icon="text-outline"
            title={tr("字体大小")}
            subtitle={tr("仅竖屏逐句稿")}
            value={`${fontSize}px`}
            onPress={() => openSheetPanel('fontSize', 'main')}
          />
          <SheetRow
            icon="brush-outline"
            title={tr("字体")}
            value={tr(subtitleFontLabel(ORIGINAL_FONT_OPTIONS, settings.subtitle.originalFont))}
            onPress={() => openSheetPanel('font', 'main')}
          />
        </View>
      </SheetBatch>

      <SheetBatch delayMs={32} rows={5}>
        <View style={groupStyle}>
          <SheetRow
            icon="search-outline"
            title={tr("搜索字幕")}
            subtitle={cueCount ? tr("共 {count} 句，可搜原文和译文", { count: cueCount }) : tr("当前没有字幕")}
            keepSubtitle
            onPress={() => openSheetPanel('search', 'main')}
          />
          <SheetRow
            icon="document-text-outline"
            title={tr("导出字幕")}
            subtitle={tr("SRT / VTT，原文 / 译文 / 双语")}
            keepSubtitle
            onPress={() => openSheetPanel('export', 'main')}
          />
          <SheetRow
            icon="timer-outline"
            title={tr("定时关闭")}
            value={sleepLabel}
            onPress={() => openSheetPanel('sleep', 'main')}
          />
          <SheetRow
            icon="mic-outline"
            title={tr("跟读录音")}
            subtitle={tr("录音回放，对比自己的发音")}
            keepSubtitle
            onPress={() => openSheetPanel('record', 'main')}
          />
          <SheetRow
            icon="book-outline"
            title={tr("生词本")}
            subtitle={tr("{count} 个生词", { count: vocabularyCount })}
            keepSubtitle
            onPress={() => onAction('openVocabulary')}
          />
        </View>
      </SheetBatch>

      <SheetBatch delayMs={32} rows={3}>
        <View style={groupStyle}>
          <SheetRow
            icon="eye-off-outline"
            title={tr("隐藏视频")}
            right={
              <SwitchPill
                value={hideVideo}
                onPress={() =>
                  patchSettings({
                    subtitle: { ...settings.subtitle, hideVideo: !hideVideo },
                  })
                }
              />
            }
          />
          <SheetRow
            icon="text-outline"
            title={tr("隐藏标题")}
            right={
              <SwitchPill
                value={hideTitle}
                onPress={() =>
                  patchSettings({
                    subtitle: { ...settings.subtitle, hideTitle: !hideTitle },
                  })
                }
              />
            }
          />
          <SheetRow
            icon="sunny-outline"
            title={tr("播放时屏幕常亮")}
            subtitle={tr("播放页不会自动变暗或锁屏")}
            right={
              <SwitchPill
                value={settings.keepAwake}
                onPress={() => patchSettings({ keepAwake: !settings.keepAwake })}
              />
            }
          />
        </View>
      </SheetBatch>

      <SheetBatch delayMs={96} rows={5}>
        <View style={groupStyle}>
          <SheetRow
            icon="share-social-outline"
            title={tr("分享视频")}
            onPress={() => onAction('shareVideo')}
          />
          <SheetRow
            icon="bookmark-outline"
            title={isFavorite ? tr("取消收藏") : tr("收藏视频")}
            hideChevron
            right={
              <Ionicons
                name={isFavorite ? 'bookmark' : 'bookmark-outline'}
                size={19}
                color={theme.colors.textSecondary}
              />
            }
            onPress={() => onAction('saveFavorite')}
          />
          <SheetRow
            icon="document-text-outline"
            title={tr("导出字幕 PDF")}
            subtitle={
              cueCount
                ? tr("{count} 句{suffix}", {
                    count: cueCount,
                    suffix: showExplainerCopy ? tr(" · 含双语对照") : '',
                  })
                : tr("当前没有字幕")
            }
            keepSubtitle
            onPress={() => onAction('exportPdf')}
          />
          <SheetRow
            icon="albums-outline"
            title={tr("频道详情")}
            value={metaAuthor || 'YouTube'}
            onPress={() => onAction('openChannel')}
          />
          <SheetRow
            icon="person-circle-outline"
            title={tr("登录 YouTube")}
            subtitle={tr("同步订阅与账号播放权限")}
            onPress={() => onAction('openYoutubeAccount')}
          />
        </View>
      </SheetBatch>

      <SheetBatch delayMs={96} rows={1}>
        <View style={groupStyle}>
          <SheetRow
            icon="refresh-outline"
            title={tr("重新翻译字幕")}
            subtitle={tr("清除本地字幕缓存，重新加载并逐段翻译")}
            onPress={() => onAction('retranslate')}
          />
        </View>
      </SheetBatch>
    </SheetEntranceProvider>
  );
});