import { useMemo, useState } from 'react';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';

import { tr } from '@/src/core/i18n';
import {
  buildSubtitleExport,
  countExportableCues,
  subtitleExportFilename,
  type SubtitleExportFormat,
  type SubtitleExportMode,
} from '@/src/core/subtitleExport';
import type { Cue } from '@/src/core/types';
import { formatTime, playerToast } from '@/src/ui/playerHelpers';

type SubtitleExportHost = {
  cues: Cue[];
  metaTitle: string;
  metaAuthor: string;
  initialTitle: string;
  videoId: string;
  showOriginal: boolean;
  showTranslation: boolean;
  targetLang: string;
  ensureAllTranslated?: () => Promise<Cue[]>;
};

/**
 * Subtitle export state and actions for SRT/VTT sharing and printable PDF.
 */
export function useSubtitleExport({
  cues,
  metaTitle,
  metaAuthor,
  initialTitle,
  videoId,
  showOriginal,
  showTranslation,
  targetLang,
  ensureAllTranslated,
}: SubtitleExportHost) {
  const [exportFormat, setExportFormat] = useState<SubtitleExportFormat>('srt');
  const [exportMode, setExportMode] = useState<SubtitleExportMode>('bilingual');
  const [exporting, setExporting] = useState(false);
  const exportCounts = useMemo(
    () => countExportableCues(cues, exportMode),
    [cues, exportMode]
  );

  const exportSubtitlePdf = async () => {
    if (!cues.length) {
      playerToast.info(tr("还没有可导出的字幕"));
      return;
    }
    try {
      const exportCues =
        showTranslation && ensureAllTranslated
          ? await ensureAllTranslated()
          : cues;
      if (showTranslation) {
        const counts = countExportableCues(
          exportCues,
          showOriginal ? 'bilingual' : 'translation'
        );
        if (counts.missingTranslation > 0) {
          playerToast.error(
            tr("仍有 {count} 句字幕未翻译完成，请稍后重试", {
              count: counts.missingTranslation,
            })
          );
          return;
        }
      }
      const escapeHtml = (value: string) =>
        value
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      const rows = exportCues
        .map(
          (cue) => `<section>
            <time>${formatTime(cue.start)} – ${formatTime(cue.end)}</time>
            ${showOriginal ? `<p class="original">${escapeHtml(cue.text)}</p>` : ''}
            ${showTranslation && cue.translation ? `<p class="translation">${escapeHtml(cue.translation)}</p>` : ''}
          </section>`
        )
        .join('');
      const html = `<!doctype html><html><head><meta charset="utf-8"/>
        <style>
          body{font-family:-apple-system,BlinkMacSystemFont,"Noto Sans SC",sans-serif;color:#27251f;margin:34px 40px;line-height:1.55;}
          h1{font-size:22px;margin:0 0 4px;} .meta{color:#7a766a;font-size:12px;margin-bottom:24px;}
          section{page-break-inside:avoid;border-bottom:1px solid #e8e3d8;padding:10px 0;}
          time{display:block;color:#9b968a;font-size:10px;margin-bottom:5px;}
          .original{font-size:15px;font-weight:600;margin:0;} .translation{font-size:13px;color:#4d6658;margin:4px 0 0;}
        </style></head><body>
        <h1>${escapeHtml(metaTitle || tr('YouTube 字幕'))}</h1>
        <div class="meta">${escapeHtml(metaAuthor || 'YouTube')} · https://youtu.be/${videoId}</div>
        ${rows}
        </body></html>`;
      const result = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(result.uri, {
          mimeType: 'application/pdf',
          dialogTitle: tr("导出字幕 PDF"),
          UTI: 'com.adobe.pdf',
        });
      } else {
        playerToast.error(tr("文件已生成，但当前设备不支持分享"));
      }
    } catch (error) {
      playerToast.error(
        tr("导出失败：{message}", {
          message: error instanceof Error ? error.message : String(error),
        })
      );
    }
  };

  const exportSubtitleFile = async () => {
    if (!cues.length) {
      playerToast.info(tr("当前没有可导出的字幕"));
      return;
    }
    if (exporting) return;
    setExporting(true);
    try {
      const exportCues =
        exportMode !== 'original' && ensureAllTranslated
          ? await ensureAllTranslated()
          : cues;
      const counts = countExportableCues(exportCues, exportMode);
      if (exportMode !== 'original' && counts.missingTranslation > 0) {
        playerToast.error(
          tr("仍有 {count} 句字幕未翻译完成，请稍后重试", {
            count: counts.missingTranslation,
          })
        );
        return;
      }
      const content = buildSubtitleExport(exportCues, exportFormat, exportMode);
      if (!content.trim() || counts.total === 0) {
        playerToast.info(tr("所选模式下暂无可导出的内容"));
        return;
      }
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        playerToast.error(tr("当前设备不支持系统分享"));
        return;
      }
      const filename = subtitleExportFilename(
        metaTitle || initialTitle || 'kissly-subtitle',
        targetLang,
        exportFormat,
        exportMode
      );
      const path = `${FileSystem.cacheDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(path, content);
      await Sharing.shareAsync(path, {
        mimeType: exportFormat === 'srt' ? 'text/plain' : 'text/vtt',
        dialogTitle: tr("导出字幕"),
        UTI: 'public.plain-text',
      });
    } catch (error) {
      playerToast.error(
        tr("导出失败：{message}", {
          message: error instanceof Error ? error.message : String(error),
        })
      );
    } finally {
      setExporting(false);
    }
  };

  return {
    exportFormat,
    setExportFormat,
    exportMode,
    setExportMode,
    exporting,
    exportCounts,
    exportSubtitlePdf,
    exportSubtitleFile,
  };
}