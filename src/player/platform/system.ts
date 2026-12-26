import * as KeepAwake from 'expo-keep-awake';
import * as NavigationBar from 'expo-navigation-bar';
import * as Print from 'expo-print';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Sharing from 'expo-sharing';
import { Alert, Linking, Platform, Share, StatusBar } from 'react-native';
import { File, Paths } from 'expo-file-system';

import type { Cue } from '../../core/captions';
import type { Logger } from '../../core/foundation';
import { playerT } from '../i18n';
import type {
  ExternalSettingsTarget,
  PdfExportInput,
  ShareInput,
  ShareTextFileInput,
} from '../state/platform';
import type { LoadErrorKind } from '../state/types';

const KEEP_AWAKE_TAG = 'kissly-player';
const PROBE_TIMEOUT_MS = 1500;
const PROBE_CACHE_TTL_MS = 6000;

let probeCache: { kind: LoadErrorKind; at: number } | null = null;
let probeInflight: Promise<LoadErrorKind> | null = null;

async function probeUrl(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
      signal: controller.signal,
    });
    return response.status > 0;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function runProbe(): Promise<LoadErrorKind> {
  const stamp = Date.now();
  const [youtubeOk, qqOk, baiduOk] = await Promise.all([
    probeUrl(`https://www.youtube.com/generate_204?kiss_probe=${stamp}`),
    probeUrl(`https://www.qq.com/?kiss_probe=${stamp}`),
    probeUrl(`https://www.baidu.com/favicon.ico?kiss_probe=${stamp}`),
  ]);
  if (youtubeOk) return 'slow';
  if (qqOk || baiduOk) return 'blocked';
  return 'offline';
}

export async function probeNetwork(): Promise<LoadErrorKind> {
  if (Platform.OS === 'web') return 'slow';
  const now = Date.now();
  if (probeCache && now - probeCache.at < PROBE_CACHE_TTL_MS) return probeCache.kind;
  if (probeInflight) return probeInflight;
  const task = runProbe()
    .then((kind) => {
      probeCache = { kind, at: Date.now() };
      if (probeInflight === task) probeInflight = null;
      return kind;
    })
    .catch(() => {
      if (probeInflight === task) probeInflight = null;
      return 'slow' as const;
    });
  probeInflight = task;
  return task;
}

export async function lockOrientation(orientation: 'portrait' | 'landscape'): Promise<boolean> {
  try {
    await ScreenOrientation.lockAsync(
      orientation === 'landscape'
        ? ScreenOrientation.OrientationLock.LANDSCAPE
        : ScreenOrientation.OrientationLock.PORTRAIT_UP,
    );
    return true;
  } catch {
    return false;
  }
}

export async function setSystemBarsHidden(hidden: boolean): Promise<void> {
  StatusBar.setHidden(hidden, 'fade');
  if (Platform.OS !== 'android') return;
  await NavigationBar.setVisibilityAsync(hidden ? 'hidden' : 'visible');
}

export async function setKeepAwake(enabled: boolean): Promise<void> {
  if (enabled) {
    await KeepAwake.activateKeepAwakeAsync(KEEP_AWAKE_TAG);
    return;
  }
  await KeepAwake.deactivateKeepAwake(KEEP_AWAKE_TAG);
}

export async function shareVideo(input: ShareInput): Promise<boolean> {
  try {
    const url = `https://youtu.be/${encodeURIComponent(input.videoId)}`;
    const message = input.title ? `${input.title}\n${url}` : url;
    await Share.share({ message, url });
    return true;
  } catch {
    return false;
  }
}

export async function shareTextFile(input: ShareTextFileInput): Promise<boolean> {
  try {
    if (!(await Sharing.isAvailableAsync())) return false;
    const file = new File(Paths.cache, input.filename);
    if (file.exists) file.delete();
    file.create({ overwrite: true });
    await file.write(input.content);
    await Sharing.shareAsync(file.uri, {
      mimeType: input.mimeType,
      dialogTitle: input.dialogTitle,
      UTI: input.uti,
    });
    return true;
  } catch {
    return false;
  }
}

export async function openExternal(url: string): Promise<void> {
  await Linking.openURL(url);
}

export function externalSettingsUrl(target: ExternalSettingsTarget, author: string): string {
  switch (target) {
    case 'translation':
      return 'kissly://settings/translation';
    case 'vocabulary':
      return 'kissly://vocabulary';
    case 'youtubeAccount':
      return 'kissly://youtube-account';
    case 'channel':
      return `kissly://channel?title=${encodeURIComponent(author)}`;
  }
}

export async function openExternalSettings(
  target: ExternalSettingsTarget,
  author: string,
): Promise<void> {
  await Linking.openURL(externalSettingsUrl(target, author));
}

export function confirmPaidFallback(providerName: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    Alert.alert(
      playerT('notices.paidFallbackTitle'),
      playerT('notices.paidFallbackMessage', { provider: providerName }),
      [
        {
          text: playerT('notices.paidFallbackCancel'),
          style: 'cancel',
          onPress: () => resolve(false),
        },
        {
          text: playerT('notices.paidFallbackConfirm'),
          onPress: () => resolve(true),
        },
      ],
      { cancelable: false },
    );
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  const hours = Math.floor(minutes / 60);
  const mm = String(minutes % 60).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

function cueSection(cue: Cue, bilingual: boolean): string {
  const original = `<p class="original">${escapeHtml(cue.text)}</p>`;
  const translation =
    bilingual && cue.translation ? `<p class="translation">${escapeHtml(cue.translation)}</p>` : '';
  return `<section><time>${formatClock(cue.start)} – ${formatClock(cue.end)}</time>${original}${translation}</section>`;
}

export async function exportPdf(input: PdfExportInput, logger?: Logger): Promise<boolean> {
  try {
    const sections: string[] = [];
    for await (const cue of input.store.iterate()) {
      sections.push(cueSection(cue, input.bilingual));
    }
    if (!sections.length) return false;
    const title = input.title || playerT('more.exportPdfDefaultTitle');
    const html = `<!doctype html><html><head><meta charset="utf-8"/>
<style>
body{font-family:-apple-system,BlinkMacSystemFont,"Noto Sans SC",sans-serif;color:#27251f;margin:34px 40px;line-height:1.55;}
h1{font-size:22px;margin:0 0 4px;} .meta{color:#7a766a;font-size:12px;margin-bottom:24px;}
section{page-break-inside:avoid;border-bottom:1px solid #e8e3d8;padding:10px 0;}
time{display:block;color:#9b968a;font-size:10px;margin-bottom:5px;}
.original{font-size:15px;font-weight:600;margin:0;} .translation{font-size:13px;color:#4d6658;margin:4px 0 0;}
</style></head><body>
<h1>${escapeHtml(title)}</h1>
<div class="meta">${escapeHtml(input.author || 'YouTube')} · https://youtu.be/${escapeHtml(input.videoId)}</div>
${sections.join('')}
</body></html>`;
    const result = await Print.printToFileAsync({ html });
    if (!(await Sharing.isAvailableAsync())) return false;
    await Sharing.shareAsync(result.uri, {
      mimeType: 'application/pdf',
      dialogTitle: playerT('more.exportPdfTitle'),
      UTI: 'com.adobe.pdf',
    });
    return true;
  } catch (error) {
    logger?.warn('pdf export failed', undefined, error);
    return false;
  }
}
