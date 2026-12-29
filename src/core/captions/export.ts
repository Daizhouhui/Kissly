import type { Cue, SubtitleExportFormat, SubtitleExportMode } from './types';

export function formatSrtTime(seconds: number): string {
  const clamped = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(clamped * 1000);
  const ms = totalMs % 1000;
  const totalSeconds = Math.floor(totalMs / 1000);
  const s = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const m = totalMinutes % 60;
  const h = Math.floor(totalMinutes / 60);
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
}

export function formatVttTime(seconds: number): string {
  return formatSrtTime(seconds).replace(',', '.');
}

function cleanText(value: string | undefined): string {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ');
}

/** Escape VTT cue text so angle brackets and ampersands are not parsed as VTT tags. */
function escapeVttText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function cueExportLines(cue: Cue, mode: SubtitleExportMode): string[] {
  const original = cleanText(cue.text);
  const translation = cleanText(cue.translation);
  if (mode === 'original') return original ? [original] : [];
  if (mode === 'translation') return translation ? [translation] : [];
  return [original, translation].filter(Boolean);
}

export function toSrt(cues: Cue[], mode: SubtitleExportMode = 'bilingual'): string {
  const blocks: string[] = [];
  cues.forEach((cue) => {
    const lines = cueExportLines(cue, mode);
    if (!lines.length) return;
    blocks.push(
      `${blocks.length + 1}\r\n${formatSrtTime(cue.start)} --> ${formatSrtTime(
        Math.max(cue.end, cue.start + 0.001),
      )}\r\n${lines.join('\r\n')}`,
    );
  });
  return blocks.length ? `${blocks.join('\r\n\r\n')}\r\n` : '';
}

export function toVtt(cues: Cue[], mode: SubtitleExportMode = 'bilingual'): string {
  const blocks: string[] = [];
  cues.forEach((cue) => {
    const lines = cueExportLines(cue, mode).map(escapeVttText);
    if (!lines.length) return;
    blocks.push(
      `${formatVttTime(cue.start)} --> ${formatVttTime(
        Math.max(cue.end, cue.start + 0.001),
      )}\n${lines.join('\n')}`,
    );
  });
  return `WEBVTT\n\n${blocks.length ? `${blocks.join('\n\n')}\n` : ''}`;
}

export function buildSubtitleExport(
  cues: Cue[],
  format: SubtitleExportFormat,
  mode: SubtitleExportMode,
): string {
  return format === 'srt' ? toSrt(cues, mode) : toVtt(cues, mode);
}

export function sanitizeFilename(name: string, fallback = 'subtitle'): string {
  const cleaned = String(name ?? '')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

export function subtitleExportFilename(
  videoTitle: string,
  targetLang: string,
  format: SubtitleExportFormat,
  mode: SubtitleExportMode,
): string {
  const base = sanitizeFilename(videoTitle || 'kissly-subtitle', 'kissly-subtitle');
  const lang = sanitizeFilename(targetLang || 'zh-CN', 'zh-CN');
  return `${base}.${lang}.${mode}.${format}`;
}

/** Count cues that will actually be exported (translation mode may be partial). */
export function countExportableCues(
  cues: Cue[],
  mode: SubtitleExportMode,
): { total: number; translated: number; missingTranslation: number } {
  let translated = 0;
  let missingTranslation = 0;
  let emptyOriginal = 0;
  for (const cue of cues) {
    const hasOriginal = Boolean(cleanText(cue.text));
    if (!hasOriginal) emptyOriginal += 1;
    if (cleanText(cue.translation)) translated += 1;
    else if (hasOriginal) missingTranslation += 1;
  }
  const total =
    mode === 'original'
      ? cues.length - emptyOriginal
      : mode === 'translation'
        ? translated
        : cues.filter((cue) => cleanText(cue.text) || cleanText(cue.translation)).length;
  return { total, translated, missingTranslation };
}
